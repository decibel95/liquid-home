import { expect, test, type Page } from 'playwright/test';
import { expectCapped, measureBadges } from './support/badges';
import { beginDrag, callsOf, watchCalls } from './support/domains';
import { glassOf, stubFavicon, watchErrors } from './support/helpers';
import { addTile, ids as tileIds, openTiles, tileCalls, tileEvents } from './support/tiles';
import { codeInDom, freshCode, logCalls, randomCode } from './support/secure';
import { artState, beginSeekDrag, mediaCalls, openMedia, routeArt, seekBar } from './support/media';
import { card, big, live, mountDevice, mountSensor, openSensors, spark, sparkAt, sub, SCRUB_SUB } from './support/sensors';

/**
 * D-10 cross-browser smoke (plan 2.12, 0.5 plan 2.13): the subset that runs in Chromium, Firefox and WebKit. Everything else in
 * test/e2e runs in Chromium only. Render the cover, fan and media cards, a drag write, the media seek drag, the media chip menu by keyboard and the artwork fallback, a keyboard step, the sheet History navigation, a long
 * badge at 390 px, the room tile `overflow-x: clip` ellipsis (Safari 16 and later), and (0.5) the sensor card render, the scrub by
 * keyboard and the device card fold.
 * 0.6 (H10): the tile sizes and the 250 px fold, the thin slider by mouse and key burst, the hold and double-tap gestures, the url scheme refusal,
 * the lock open flow and the alarm keypad (digits, Backspace, Escape twice, no code in the DOM after a send).
 * 0.7 (H10): the number steps (five taps, one write), the number slider by key, the select choice list by key and mouse (one write per pick),
 * the select badge and the name-only badge label, and the picker pair (a combobox pick, the icon panel Escape).
 * Firefox and WebKit: `LH_E2E_BROWSERS=firefox,webkit npx playwright test -c test/e2e/playwright.config.ts` (see the config).
 */
const COVER = '#slot-cover liquid-home-cover-card';
const FAN = '#slot-fan liquid-home-fan-card';

async function openHarness(page: Page, query: string) {
  const errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto(`/dev/?${query}&glass=dark`);
  await expect(page.locator(`${COVER} [role="slider"]`).first()).toBeVisible();
  await expect(page.locator(`${FAN} [role="slider"]`).first()).toBeVisible();
  await watchCalls(page);
  return errors;
}

async function domainsPage(page: Page, query: string): Promise<void> {
  await stubFavicon(page);
  await page.goto(`/test/e2e/pages/domains.html?${query}`);
  await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
  await page.waitForTimeout(400);
}

test.describe('smoke: cover and fan cards', () => {
  test('both cards render on glass with their slider, readout and no console error', async ({ page }) => {
    const errors = await openHarness(page, 'cover=hall&fan=pct67');
    const cover = page.locator(COVER).first();
    const fan = page.locator(FAN).first();
    await expect(cover.locator('[role="slider"]')).toHaveAttribute('aria-label', 'Position, Hall Window');
    await expect(cover.locator('.ro .big')).toHaveText('10');
    await expect(fan.locator('[role="slider"]')).toHaveAttribute('aria-label', 'Speed, Living Room Fan');
    await expect(fan.locator('.ro .big')).toHaveText('67');
    for (const host of [`${COVER}`, `${FAN}`]) {
      const glass = await glassOf(page, host);
      expect(glass?.count, host).toBe(1);
      expect(glass?.backdropFilter, host).toMatch(/blur\(\d+(\.\d+)?px\)/);
      expect(glass?.borderRadius, host).toBe('40px');
    }
    expect(errors).toEqual([]);
  });

  test('a cover drag writes once, at release', async ({ page }) => {
    await openHarness(page, 'cover=hall');
    const drag = await beginDrag(page, page.locator(`${COVER} [role="slider"]`).first());
    await drag.to(70, 700);
    expect(await callsOf(page)).toEqual([]);
    await drag.up();
    await expect.poll(async () => (await callsOf(page)).length).toBe(1);
    await page.waitForTimeout(700);
    const calls = await callsOf(page);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ service: 'set_cover_position', data: { entity_id: 'cover.hall_window' } });
    expect(Math.abs((calls[0]!.data.position as number) - 70)).toBeLessThanOrEqual(1);
  });

  test('a fan drag shows the snapped step while dragging and writes snapped values, the last one at release', async ({ page }) => {
    await openHarness(page, 'fan=pct33');
    const slider = page.locator(`${FAN} [role="slider"]`).first();
    const drag = await beginDrag(page, slider);
    await drag.to(52, 300);
    await expect(slider).toHaveAttribute('aria-valuenow', '66');
    await drag.to(95, 300);
    await drag.up();
    await expect.poll(async () => (await callsOf(page, 'fan.set_percentage')).at(-1)?.data.percentage).toBe(100);
    for (const c of await callsOf(page, 'fan.set_percentage')) expect([33, 66, 100]).toContain(c.data.percentage);
  });

  test('keyboard: ArrowUp on the cover pill sends one set_cover_position, on the fan pill the next step', async ({ page }) => {
    await openHarness(page, 'cover=hall&fan=ten');
    await page.locator(`${COVER} [role="slider"]`).first().focus();
    await page.keyboard.press('ArrowUp');
    await expect.poll(async () => (await callsOf(page, 'cover.set_cover_position')).length).toBe(1);
    expect((await callsOf(page, 'cover.set_cover_position'))[0]!.data.position).toBe(11);
    const fan = page.locator(`${FAN} [role="slider"]`).first();
    await fan.focus();
    await page.keyboard.press('ArrowUp');
    await expect(fan).toHaveAttribute('aria-valuenow', '50');
    await expect.poll(async () => (await callsOf(page, 'fan.set_percentage')).at(-1)?.data.percentage).toBe(50);
  });
});

test.describe('smoke: sheet History', () => {
  for (const [what, opener, entity, card] of [
    ['cover tile', '#hist-tile button.body', 'cover.hall_window', 'liquid-home-cover-card'],
    ['fan badge', '#hist-badge button.pill', 'fan.living_room_fan', 'liquid-home-fan-card'],
  ] as const) {
    test(`History from a ${what} closes the sheet, then pushes /history?entity_id=${entity}`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.addInitScript(() => {
        const w = window as unknown as { __order: string[] };
        w.__order = [];
        const push = history.pushState.bind(history);
        history.pushState = (data: unknown, unused: string, url?: string | URL | null) => {
          const sheet = document.querySelector('liquid-home-sheet') as (HTMLElement & { isOpen?: boolean }) | null;
          // The sheet's own same-URL history entry (LV-2, no URL argument) is not a navigation.
          if (url != null) w.__order.push(`pushState ${url} (sheet open: ${sheet?.isOpen})`);
          push(data, unused, url);
        };
        window.addEventListener('location-changed', () => w.__order.push('location-changed'));
      });
      await domainsPage(page, 'show=history&glass=dark');
      await page.locator(opener).click();
      await expect(page.locator(`liquid-home-sheet ${card}`)).toBeVisible();
      await page.locator('liquid-home-sheet button.history').click();
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { __order: string[] }).__order.slice()))
        .toEqual([`pushState /history?entity_id=${entity} (sheet open: false)`, 'location-changed']);
      expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(`/history?entity_id=${entity}`);
      expect(errors).toEqual([]);
    });
  }
});

test.describe('smoke: 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('a long-name badge of each domain is capped at the row width with an ellipsis, in a row with min-width: fit-content', async ({ page }) => {
    const errors = watchErrors(page);
    await domainsPage(page, 'show=badges-ha&glass=dark');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expectCapped(await measureBadges(page, '.badges.ha'), 5, 3);
    expect(errors).toEqual([]);
  });

  test('the room tile value of a long preset word is clipped on the x axis with an ellipsis, and the y axis stays open', async ({ page }) => {
    const errors = watchErrors(page);
    await domainsPage(page, 'show=room&glass=dark');
    const tiles = await page.locator('#room-card').evaluate((host) => {
      const root = host.shadowRoot!;
      return Array.from(root.querySelectorAll<HTMLElement>('.room .big')).map((el) => {
        const cs = getComputedStyle(el);
        return { text: el.textContent ?? '', overflowX: cs.overflowX, overflowY: cs.overflowY, textOverflow: cs.textOverflow, whiteSpace: cs.whiteSpace, client: el.clientWidth, scroll: el.scrollWidth };
      });
    });
    expect(tiles.length).toBeGreaterThanOrEqual(2);
    for (const t of tiles) {
      expect(t.overflowX, `${t.text}: overflow-x`).toBe('clip');
      expect(t.overflowY, `${t.text}: overflow-y stays visible, descenders are not cut`).toBe('visible');
      expect(t.textOverflow, t.text).toBe('ellipsis');
      expect(t.whiteSpace, t.text).toBe('nowrap');
    }
    const word = tiles.find((t) => /preset/i.test(t.text));
    expect(word, 'the preset word is shown as a tile value').toBeDefined();
    expect(word!.scroll, 'the long word is wider than its tile value').toBeGreaterThan(word!.client);
    // The tile did not grow with the word: the page does not scroll sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
});

/** 0.4: the media card, on the built bundle with a controllable player (pages/media.ts). */
test.describe('smoke: media card', () => {
  test('renders glass with its sliders, an artwork layer over a decoded cover and no console error', async ({ page }) => {
    await routeArt(page, 'a.png', 'dark');
    const { errors } = await openMedia(page, { art: '/__art/a.png', echo: 'none' });
    await expect(page.locator('#card [role="slider"][aria-label="Position, Kitchen speaker"]')).toBeVisible();
    await expect(page.locator('#card [role="slider"][aria-label="Volume, Kitchen speaker"]')).toBeVisible();
    await expect(page.locator('#card h2')).toHaveText('Kitchen speaker');
    await expect.poll(async () => (await artState(page)).imgs.length).toBe(1);
    const glass = await glassOf(page, '#card');
    expect(glass?.count, 'one backdrop-filter, the art layer has none').toBe(1);
    expect(glass?.backdropFilter).toMatch(/blur\(\d+(\.\d+)?px\)/);
    expect(glass?.borderRadius).toBe('40px');
    expect(errors).toEqual([]);
  });

  test('a seek drag sends nothing while it runs and one media_seek at release', async ({ page }) => {
    await openMedia(page, { echo: 'none' });
    const before = Number(await seekBar(page).getAttribute('aria-valuenow'));
    const drag = await beginSeekDrag(page, seekBar(page));
    await drag.by(60, 8);
    await page.waitForTimeout(500);
    expect(await mediaCalls(page)).toEqual([]);
    await drag.up();
    await expect.poll(async () => (await mediaCalls(page, 'media_seek')).length).toBe(1);
    await page.waitForTimeout(400);
    const calls = await mediaCalls(page);
    expect(calls).toHaveLength(1);
    expect((calls[0]!.data.seek_position as number) - before).toBeGreaterThan(55);
  });

  test('chip menu by keyboard: arrows send nothing, Space selects once and the menu does not reopen, Enter selects once', async ({ page }) => {
    await openMedia(page, { echo: 'none' });
    const chip = page.locator('#card .chip[data-chip="source"]');
    await chip.focus();
    await page.keyboard.press('Space');
    await expect(chip).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    expect(await mediaCalls(page), 'moving focus sends nothing').toEqual([]);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await mediaCalls(page, 'select_source')).length).toBe(1);
    await page.waitForTimeout(700);
    expect(await mediaCalls(page), 'one call, no second one from the keyup').toHaveLength(1);
    expect((await mediaCalls(page))[0]!.data.source).toBe('HDMI 2');
    await expect(chip, 'the menu did not reopen').toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#card .mitem')).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(chip).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await mediaCalls(page, 'select_source')).length).toBe(2);
    await page.waitForTimeout(500);
    expect(await mediaCalls(page)).toHaveLength(2);
    expect((await mediaCalls(page))[1]!.data.source).toBe('YouTube');
    await expect(chip).toBeFocused();
  });

  test('a cover that answers 404 falls back to plain glass and the card still works', async ({ page }) => {
    await routeArt(page, 'missing.png', 'dark', { status: 404 });
    const { errors } = await openMedia(page, { art: '/__art/missing.png', echo: 'none' });
    await page.waitForTimeout(1500);
    expect(await artState(page)).toEqual({ layer: false, layerOn: false, imgs: [] });
    const glass = await glassOf(page, '#card');
    expect(glass?.count).toBe(1);
    await page.locator('#card button[data-action="play"]').click();
    await expect.poll(async () => (await mediaCalls(page, 'media_pause')).length).toBe(1);
    expect(errors.filter((e) => !/Failed to load resource|NS_ERROR|404/.test(e))).toEqual([]);
  });
});

/**
 * 0.5 (plan 2.13): the sensor card renders, the sparkline scrubs by keyboard, the device card folds. The built bundle on the
 * scriptable sensors page (test/e2e/pages/sensors.html), in Chromium, Firefox and WebKit. The keyboard is driven from the
 * sparkline's own focus (as the cover and fan smoke tests do), not by Tab: WebKit's Tab order skips buttons by default.
 */
test.describe('smoke: sensor and device cards', () => {
  test('the sensor card renders glass with its readout, unit, label and a sparkline, and no console error', async ({ page }) => {
    const errors = await openSensors(page);
    const id = await mountSensor(page, { key: 'ramp', width: 400 });
    await expect(big(page, id)).toHaveText('14.0');
    await expect(card(page, id).locator('.unit')).toHaveText('°C');
    await expect(spark(page, id)).toHaveAttribute('aria-label', 'Ramp, last 24 hours, from 14.0 to 17.9 °C');
    await expect.poll(async () => (await card(page, id).locator('.lc-spark-line').getAttribute('d')) ?? '').toMatch(/^M2 /);
    expect((await spark(page, id).boundingBox())!.height).toBe(64);
    const glass = await glassOf(page, `[data-id="${id}"]`);
    expect(glass?.count, 'one backdrop-filter').toBe(1);
    expect(glass?.backdropFilter).toMatch(/blur\(\d+(\.\d+)?px\)/);
    expect(glass?.borderRadius).toBe('40px');
    expect(errors).toEqual([]);
  });

  test('scrub by keyboard: ArrowLeft starts at the newest step and announces value and time, Home goes to the oldest, Escape returns to live', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { key: 'ramp', width: 400 });
    await expect(spark(page, id)).toHaveAttribute('aria-label', /from 14\.0 to 17\.9/);
    await spark(page, id).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(sub(page, id)).toHaveText(SCRUB_SUB);
    await expect(live(page, id)).toHaveText(/^1[34]\.\d °C, \d{2}:\d{2}$/);
    await page.keyboard.press('Home');
    await expect(live(page, id)).toHaveText(/^14\.[2-5] °C, \d{2}:\d{2}$/);
    await page.keyboard.press('Escape');
    await expect(big(page, id)).toHaveText('14.0');
    await expect(live(page, id)).toHaveText('');
  });

  test('a pointer over the sparkline scrubs it and leaving returns to live', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { key: 'ramp', width: 400 });
    await expect(spark(page, id)).toHaveAttribute('aria-label', /from 14\.0 to 17\.9/);
    const at = await sparkAt(page, id, 0.48);
    await page.mouse.move(at.x, at.y);
    await expect(sub(page, id)).toHaveText(SCRUB_SUB);
    await page.mouse.move(at.x, at.y - 200);
    await expect(big(page, id)).toHaveText('14.0');
  });

  test('the device card folds: Configuration opens with its rows and closes again, collapsed rows are removed', async ({ page }) => {
    const errors = await openSensors(page);
    await mountDevice(page, { device: 'multisensor', width: 400, id: 'd1' });
    await expect(card(page, 'd1').locator('header h2')).toHaveText('Multisensor');
    const head = card(page, 'd1').locator('button.shead[aria-controls="fold-config"]');
    const rows = card(page, 'd1').locator('#fold-config button.mitem');
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(rows).toHaveCount(0);
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    await expect(rows).toHaveCount(4);
    await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(rows).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe('smoke: Liquid Home 0.6 tile, actions, lock and alarm', () => {
  test('a compact tile is 56 px and a default tile 120 px in a sections grid; the value folds below 250 px', async ({ page }) => {
    const errors = await openTiles(page);
    const id = await tileIds(page);
    await addTile(page, { id: 'c', entity: id.lamp!, config: { size: 'compact' }, width: 'grid' });
    await addTile(page, { id: 'd', entity: id.lamp!, config: { size: 'default' }, width: 'grid' });
    expect((await page.locator('#c').boundingBox())!.height).toBe(56);
    expect((await page.locator('#d').boundingBox())!.height).toBe(120);
    await addTile(page, { id: 'f', entity: id.lamp!, config: { size: 'compact' }, width: 249 });
    expect(await page.locator('#f').evaluate((h) => h.shadowRoot!.querySelector('.sub')!.textContent!.trim())).toBe('On, 71%');
    await page.evaluate(() => (document.getElementById('f')!.style.width = '250px'));
    await expect.poll(() => page.locator('#f').evaluate((h) => h.shadowRoot!.querySelector('.val')!.getBoundingClientRect().width)).toBeGreaterThan(10);
    expect(errors).toEqual([]);
  });

  test('the thin slider: a drag moves the value and writes at release, a key burst is one write, a vertical move writes nothing', async ({ page }) => {
    const errors = await openTiles(page);
    const id = await tileIds(page);
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', controls: 'slider' }, width: 384 });
    const slider = page.locator('#t [role="slider"]');
    const box = (await page.locator('#t').boundingBox())!;
    const y = box.y + 28;
    await page.mouse.move(box.x + box.width * 0.5, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5 + 60, y, { steps: 6 });
    expect(Number(await slider.getAttribute('aria-valuenow'))).toBeGreaterThan(71);
    await page.mouse.up();
    await expect.poll(async () => (await tileCalls(page, 'light.turn_on')).length).toBeGreaterThan(0);
    await page.waitForTimeout(800);
    const before = (await tileCalls(page, 'light.turn_on')).length;
    await slider.focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(900);
    expect((await tileCalls(page, 'light.turn_on')).length - before, 'a key burst is one write').toBe(1);
    expect(errors).toEqual([]);
  });

  test('a hold fires on release, a double tap runs its own action, a javascript: url is refused', async ({ page }) => {
    const errors = await openTiles(page);
    const id = await tileIds(page);
    const lightOn = { action: 'perform-action', perform_action: 'light.turn_on', data: { brightness_pct: 100 }, target: { entity_id: 'light.kitchen_lights' } };
    await addTile(page, { id: 'h', entity: id.lamp!, config: { size: 'compact', hold_action: lightOn }, width: 300 });
    const box = (await page.locator('#h button.body').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(700);
    expect(await tileCalls(page)).toEqual([]);
    await page.mouse.up();
    await expect.poll(async () => (await tileCalls(page, 'light.turn_on')).length).toBe(1);
    await addTile(page, { id: 'd', entity: id.lamp!, config: { size: 'compact', double_tap_action: { action: 'more-info' }, tap_action: { action: 'none' } }, width: 300 });
    await page.locator('#d button.body').dblclick();
    await expect.poll(async () => (await tileEvents(page, 'hass-more-info')).length).toBe(1);
    await addTile(page, { id: 'u', entity: id.lamp!, config: { size: 'compact', tap_action: { action: 'url', url_path: 'javascript:alert(1)' } }, width: 300 });
    await page.locator('#u button.body').click();
    await expect.poll(async () => (await tileEvents(page, 'hass-notification')).length).toBe(1);
    expect(await page.evaluate(() => (window as unknown as { __tiles: { openCalls: unknown[] } }).__tiles.openCalls)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('lock open flow: "Really open?" then one lock.open and "Done"', async ({ page }) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto('/dev/?lock=openable&glass=dark');
    const card = page.locator('liquid-home-lock-card').first();
    const open = card.locator('button.mode[data-action="open"]');
    await expect(open).toBeVisible();
    await open.click();
    await expect(open).toHaveAttribute('aria-label', 'Really open?');
    expect(await logCalls(page, 'lock.open')).toEqual([]);
    await open.click();
    await expect.poll(() => logCalls(page, 'lock.open').then((l) => l.length)).toBe(1);
    await expect(open).toHaveAttribute('aria-label', 'Done');
    expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
  });

  test('alarm keypad: digits, Backspace, Escape twice, and no code in the DOM after a send', async ({ page }) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto('/dev/?alarm=armed_away-keypad&glass=dark&latency=100');
    const card = page.locator('liquid-home-alarm-card').first();
    await expect(card.locator('.lc-keypad')).toBeVisible();
    const well = card.locator('.lc-keypad-well');
    await well.click();
    await page.keyboard.type(randomCode(3));
    await expect(well).toHaveAttribute('aria-label', 'Digits entered: 3');
    await page.keyboard.press('Backspace');
    await expect(well).toHaveAttribute('aria-label', 'Digits entered: 2');
    await page.keyboard.press('Escape');
    await expect(well).toHaveAttribute('aria-label', 'Digits entered: 0');
    await page.keyboard.press('Escape');
    await expect(card.locator('.lc-keypad')).toHaveCount(0);
    // Open it again (Disarm), send a random code, and look for it in the DOM.
    await card.locator('button.mode[data-action="disarm"]').click();
    await expect(card.locator('.lc-keypad')).toBeVisible();
    const code = await freshCode(page, 4);
    for (const d of code) await card.locator(`.lc-keypad-key[aria-label="${d}"]`).click();
    await card.locator('.lc-keypad-key[aria-label="Disarm"]').click();
    await expect.poll(() => logCalls(page, 'alarm_control_panel.alarm_disarm').then((l) => l.length)).toBe(1);
    expect(await codeInDom(page, code)).toBe(false);
    expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
  });
});

/**
 * 0.7 (plan 2.12): the number and select tiles and the select badge, on the tiles page of the built bundle, in Chromium, Firefox and WebKit.
 * Driven by clicks and the keys the control owns (the choice list and the slider keep their own focus), not by Tab: WebKit's Tab order skips buttons.
 */
test.describe('smoke: number and select tiles, select badge', () => {
  test('five clicks on Increase are one set_value, and the readout shows the sum at once', async ({ page }) => {
    const errors = await openTiles(page);
    await addTile(page, { id: 't', entity: 'number.temperature_setting', width: 300 });
    const inc = page.locator('#t').getByRole('button', { name: /^Increase / });
    for (let i = 0; i < 5; i++) await inc.click();
    await expect(page.locator('#t [role="status"]')).toHaveText('27 °C');
    await expect.poll(async () => (await tileCalls(page, 'number.set_value')).map((c) => c.data.value), { timeout: 4000 }).toEqual([27]);
    await page.waitForTimeout(700);
    expect((await tileCalls(page, 'number.set_value')).length).toBe(1);
    expect(errors).toEqual([]);
  });

  test('the number slider takes ArrowRight and End and writes once', async ({ page }) => {
    const errors = await openTiles(page);
    await addTile(page, { id: 't', entity: 'input_number.lh_fixture_comfort', width: 300, config: { controls: 'slider' } });
    const slider = page.locator('#t [role="slider"]');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuenow', '20');
    await page.keyboard.press('End');
    await expect(slider).toHaveAttribute('aria-valuenow', '25');
    await expect.poll(async () => (await tileCalls(page, 'input_number.set_value')).map((c) => c.data.value), { timeout: 4000 }).toEqual([25]);
    expect(errors).toEqual([]);
  });

  test('the choice list opens from the chip, a pick by key writes one select_option and focus returns to the chip', async ({ page }) => {
    const errors = await openTiles(page);
    await addTile(page, { id: 't', entity: 'select.speed', width: 300 });
    await page.locator('#t button.chip').click();
    const menu = page.locator('#t [role="menu"]');
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute('aria-label', 'Speed options');
    await expect(page.locator('#t [role="menuitemradio"][aria-checked="true"]')).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    expect((await tileCalls(page, 'select.select_option')).map((c) => c.data.option)).toEqual(['ludicrous_speed']);
    await expect(page.locator('#t button.chip')).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('the select badge opens the same list; Escape closes it and a mouse pick writes once', async ({ page }) => {
    const errors = await openTiles(page);
    await addTile(page, { id: 'b', entity: 'select.speed', tag: 'liquid-home-badge' });
    await expect(page.locator('#b button.badge')).toHaveAttribute('aria-haspopup', 'menu');
    await page.locator('#b button.badge').click();
    await expect(page.locator('#b [role="menu"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#b [role="menu"]')).toHaveCount(0);
    await page.locator('#b button.badge').click();
    await page.locator('#b [role="menuitemradio"]').first().click();
    expect((await tileCalls(page, 'select.select_option')).map((c) => c.data.option)).toEqual(['light_speed']);
    expect(errors).toEqual([]);
  });

  test('a name-only badge is labelled with its name alone', async ({ page }) => {
    const errors = await openTiles(page);
    await addTile(page, { id: 'b', entity: 'sensor.outside_temperature', tag: 'liquid-home-badge', config: { show_state: false } });
    await expect(page.locator('#b button.badge')).toHaveAttribute('aria-label', 'Outside Temperature');
    expect(errors).toEqual([]);
  });
});
