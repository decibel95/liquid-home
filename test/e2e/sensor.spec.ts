import { expect, test, type CDPSession, type Page } from 'playwright/test';
import { focusedElement, focusedOutline } from './support/helpers';
import { api, big, card, live, minutesBefore, mountSensor, openSensors, pathOf, report, reveal, SCRUB_SUB, spark, sparkAt, sub } from './support/sensors';

/**
 * The sensor card in Chromium (plan 2.6, 2.13; GD1 to GD7, GD9): the built bundle on test/e2e/pages/sensors.html over a
 * scriptable connection. Scrub by mouse, by touch over CDP and by keyboard, the keyboard-only live region, the old line
 * that stays while a window loads, the statistics envelope at 168 h, the reserved empty block when the history fetch
 * fails, and the band computed on the displayed number.
 */
const RAMP = 'ramp';

test.describe('scrub by mouse (GD1 to GD3)', () => {
  test('hover draws the 1 px hairline and the 8 px dot, the readout and the subline follow, leaving returns to live', async ({ page }) => {
    const errors = await openSensors(page);
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    await expect(spark(page, id)).toBeVisible();
    await expect(big(page, id)).toHaveText('14.0');
    const live0 = await sub(page, id).textContent();
    const at = await sparkAt(page, id, 0.48);
    await page.mouse.move(at.x, at.y);
    await expect(sub(page, id)).toHaveText(SCRUB_SUB);
    // The whole-window min and max of the fixture ramp (GD3).
    await expect(sub(page, id)).toHaveText(/min 14\.0, max 17\.9$/);
    expect(Number(await big(page, id).textContent()), 'the value near the peak of the ramp').toBeGreaterThanOrEqual(17.7);
    const marks = await card(page, id).locator('.lc-spark-hair, .lc-spark-dot').evaluateAll((els) =>
      els.map((e) => {
        const cs = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        return { cls: e.getAttribute('class'), display: e.getAttribute('display'), stroke: cs.stroke, strokeWidth: cs.strokeWidth, fill: cs.fill, width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10 };
      }),
    );
    const hair = marks.find((m) => m.cls === 'lc-spark-hair')!;
    const dot = marks.find((m) => m.cls === 'lc-spark-dot')!;
    expect(hair.display, 'hairline shown').toBeNull();
    expect(hair.strokeWidth).toBe('1px');
    expect(hair.height, 'hairline spans the full 64 px').toBe(64);
    expect(dot.display, 'dot shown').toBeNull();
    expect(dot.width, 'dot diameter 8 (GD2)').toBe(8);
    await page.mouse.move(at.x, at.y - 200);
    await expect(sub(page, id)).toHaveText(live0!);
    await expect(big(page, id)).toHaveText('14.0');
    await expect(card(page, id).locator('.lc-spark-hair')).toHaveAttribute('display', 'none');
    expect(errors).toEqual([]);
  });

  test('the value follows the line: the oldest end reads about 14.3, the newest about 14.0', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    const left = await sparkAt(page, id, 0.01);
    await page.mouse.move(left.x, left.y);
    await expect(sub(page, id)).toHaveText(SCRUB_SUB);
    const first = Number(await big(page, id).textContent());
    expect(first).toBeGreaterThanOrEqual(14.2);
    expect(first).toBeLessThanOrEqual(14.5);
    const right = await sparkAt(page, id, 0.995);
    await page.mouse.move(right.x, right.y);
    const last = Number(await big(page, id).textContent());
    expect(last).toBeGreaterThanOrEqual(13.9);
    expect(last).toBeLessThanOrEqual(14.2);
  });

  test('press and drag scrubs; the readout stays on the scrub while the button is down and returns to live after leaving', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    const a = await sparkAt(page, id, 0.2);
    const b = await sparkAt(page, id, 0.7);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await expect(sub(page, id)).toHaveText(SCRUB_SUB);
    const during = await big(page, id).textContent();
    // Drag out of the host: the captured pointer keeps scrubbing until release.
    await page.mouse.move(b.x, b.y + 150, { steps: 4 });
    await expect(sub(page, id)).toHaveText(SCRUB_SUB);
    await page.mouse.up();
    await expect(sub(page, id)).not.toHaveText(SCRUB_SUB);
    await expect(big(page, id)).toHaveText('14.0');
    expect(during).not.toBe('14.0');
  });

  test('the live region stays empty for a mouse scrub (it speaks on keyboard moves only)', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    const at = await sparkAt(page, id, 0.4);
    await page.mouse.move(at.x, at.y);
    await expect(sub(page, id)).toHaveText(SCRUB_SUB);
    await expect(live(page, id)).toHaveText('');
  });

  test('tiles and device rows never scrub: a tile sparkline has no tabindex and no hairline', async ({ page }) => {
    await openSensors(page);
    await page.evaluate(() => (window as unknown as { __s: { mountTile(o: unknown): Promise<string> } }).__s.mountTile({ entity: 'sensor.lh_fixture_ramp', width: 300, id: 't1' }));
    await expect(page.locator('[data-id="t1"] .lc-spark')).toBeVisible();
    expect(await page.locator('[data-id="t1"] .lc-spark').evaluate((e) => ({ tabindex: e.getAttribute('tabindex'), hair: e.querySelector('.lc-spark-hair') !== null }))).toEqual({ tabindex: null, hair: false });
  });
});

/** A phone-like context: touch events reach the page as real touch pointers. */
async function touchPage(browser: import('playwright/test').Browser): Promise<{ page: Page; cdp: CDPSession; errors: string[]; close: () => Promise<void> }> {
  const context = await browser.newContext({ viewport: { width: 420, height: 700 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = await openSensors(page);
  const cdp = await context.newCDPSession(page);
  return { page, cdp, errors, close: () => context.close() };
}

const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x!, y: y! }] });

test.describe('scrub by touch over CDP (GD1: 8 px horizontal move, vertical gives up)', () => {
  test('a horizontal drag of 12 px starts the scrub, a move below 8 px does not, lifting the finger returns to live', async ({ browser }) => {
    const t = await touchPage(browser);
    try {
      const id = await mountSensor(t.page, { key: RAMP });
      await t.page.evaluate(() => (window as unknown as { __s: { spacer(): void } }).__s.spacer());
      await reveal(t.page, id);
      const at = await sparkAt(t.page, id, 0.3);
      await touch(t.cdp, 'touchStart', at.x, at.y);
      await touch(t.cdp, 'touchMove', at.x + 4, at.y);
      await t.page.waitForTimeout(150);
      await expect(sub(t.page, id)).not.toHaveText(SCRUB_SUB);
      await touch(t.cdp, 'touchMove', at.x + 12, at.y);
      await touch(t.cdp, 'touchMove', at.x + 60, at.y);
      await expect(sub(t.page, id)).toHaveText(SCRUB_SUB);
      const during = await big(t.page, id).textContent();
      await touch(t.cdp, 'touchMove', at.x + 140, at.y);
      await expect.poll(() => big(t.page, id).textContent()).not.toBe(during);
      await touch(t.cdp, 'touchEnd');
      await expect(sub(t.page, id)).not.toHaveText(SCRUB_SUB);
      await expect(big(t.page, id)).toHaveText('14.0');
      expect(t.errors).toEqual([]);
    } finally {
      await t.close();
    }
  });

  test('a vertical move of 8 px or more gives up: no scrub, even when the finger then moves sideways, and the page scrolls', async ({ browser }) => {
    const t = await touchPage(browser);
    try {
      const id = await mountSensor(t.page, { key: RAMP });
      await t.page.evaluate(() => (window as unknown as { __s: { spacer(): void } }).__s.spacer());
      await reveal(t.page, id);
      const before = await t.page.evaluate(() => scrollY);
      const at = await sparkAt(t.page, id, 0.3);
      await touch(t.cdp, 'touchStart', at.x, at.y);
      for (let i = 1; i <= 8; i++) await touch(t.cdp, 'touchMove', at.x, at.y - i * 6);
      for (let i = 1; i <= 6; i++) await touch(t.cdp, 'touchMove', at.x + i * 12, at.y - 48);
      await touch(t.cdp, 'touchEnd');
      await t.page.waitForTimeout(250);
      await expect(sub(t.page, id)).not.toHaveText(SCRUB_SUB);
      await expect(big(t.page, id)).toHaveText('14.0');
      expect(await t.page.evaluate(() => scrollY), 'the vertical gesture scrolled the page').toBeGreaterThan(before);
      expect(t.errors).toEqual([]);
    } finally {
      await t.close();
    }
  });

  test('the sparkline host declares touch-action pan-y', async ({ browser }) => {
    const t = await touchPage(browser);
    try {
      const id = await mountSensor(t.page, { key: RAMP });
      expect(await spark(t.page, id).evaluate((e) => getComputedStyle(e).touchAction)).toBe('pan-y');
    } finally {
      await t.close();
    }
  });
});

/** Tab until the sparkline of `id` has focus (the History button comes first). */
async function tabToSpark(page: Page, id: string): Promise<void> {
  await card(page, id).locator('h2').click();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    const f = await focusedElement(page);
    if (f?.role === 'img') return;
  }
  throw new Error('Tab did not reach the sparkline');
}

test.describe('scrub by keyboard and the live region (GD1, GD4)', () => {
  test('the sparkline is one focusable role="img" with the P4-CHO-6 label; the live region is a polite sibling, not inside it', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    const host = spark(page, id);
    await expect(host).toHaveAttribute('role', 'img');
    await expect(host).toHaveAttribute('tabindex', '0');
    await expect(host).toHaveAttribute('aria-label', 'Ramp, last 24 hours, from 14.0 to 17.9 °C');
    await expect(live(page, id)).toHaveAttribute('aria-live', 'polite');
    expect(await host.locator('.lc-spark-live').count(), 'the live region is outside the image').toBe(0);
  });

  test('the first ArrowLeft starts at the newest step, ArrowLeft goes older, ArrowRight newer; each move is announced', async ({ page }) => {
    const errors = await openSensors(page);
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    await tabToSpark(page, id);
    await page.keyboard.press('ArrowLeft');
    await expect(sub(page, id)).toHaveText(SCRUB_SUB);
    await expect(live(page, id)).toHaveText(/^1[34]\.\d °C, \d{2}:\d{2}$/);
    const newest = await sub(page, id).textContent();
    const newestValue = await live(page, id).textContent();
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => sub(page, id).textContent()).not.toBe(newest);
    const older = await sub(page, id).textContent();
    const back = minutesBefore(older!, newest!);
    expect(back, `older ${older} before newest ${newest}`).toBeGreaterThan(0);
    expect(back, `older ${older} is one step before newest ${newest}`).toBeLessThan(720);
    await page.keyboard.press('ArrowRight');
    await expect(sub(page, id)).toHaveText(newest!);
    await expect(live(page, id)).toHaveText(newestValue!);
    expect(errors).toEqual([]);
  });

  test('Home goes to the oldest step and End to the newest; Escape returns to live and empties the live region', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    await tabToSpark(page, id);
    await page.keyboard.press('Home');
    await expect(live(page, id)).toHaveText(/^14\.[2-5] °C, \d{2}:\d{2}$/);
    const home = await live(page, id).textContent();
    await page.keyboard.press('End');
    await expect(live(page, id)).toHaveText(/^1[34]\.\d °C, \d{2}:\d{2}$/);
    expect(await live(page, id).textContent()).not.toBe(home);
    await page.keyboard.press('Escape');
    await expect(sub(page, id)).not.toHaveText(SCRUB_SUB);
    await expect(big(page, id)).toHaveText('14.0');
    await expect(live(page, id)).toHaveText('');
    // Still focused: the next press starts again at the newest step.
    expect((await focusedElement(page))?.role).toBe('img');
  });

  test('blur returns to live', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    await tabToSpark(page, id);
    await page.keyboard.press('ArrowLeft');
    await expect(sub(page, id)).toHaveText(SCRUB_SUB);
    await page.keyboard.press('Tab');
    await expect(sub(page, id)).not.toHaveText(SCRUB_SUB);
    await expect(big(page, id)).toHaveText('14.0');
  });

  test('keyboard focus draws the 2 px ring at offset 2 with the 12 px radius (GD4)', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    await tabToSpark(page, id);
    const ring = await focusedOutline(page);
    expect(ring.style).toBe('solid');
    expect(ring.width).toBe('2px');
    expect(ring.offset).toBe('2px');
    expect(await spark(page, id).evaluate((e) => getComputedStyle(e).borderTopLeftRadius)).toBe('12px');
  });
});

test.describe('the old line stays while a window loads (GD6)', () => {
  test('changing hours_to_show keeps the drawn line and its label until the new window answers', async ({ page }) => {
    const errors = await openSensors(page);
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    await expect(spark(page, id)).toHaveAttribute('aria-label', /last 24 hours/);
    const before = await pathOf(page, id);
    expect(before.length).toBeGreaterThan(40);
    await api(page, (s) => {
      s.conn.hold = true;
    });
    await api(page, (s, id) => s.setConfig(id, { hours_to_show: 12 }), id);
    await expect.poll(async () => (await report(page)).subs.filter((s) => s.entity === 'sensor.lh_fixture_ramp').length).toBe(2);
    await page.waitForTimeout(300);
    expect(await pathOf(page, id), 'the line did not change while the new window loads').toBe(before);
    await expect(spark(page, id)).toHaveAttribute('aria-label', /last 24 hours/);
    await api(page, (s) => s.conn.release());
    await expect(spark(page, id)).toHaveAttribute('aria-label', /last 12 hours/);
    expect(await pathOf(page, id)).not.toBe(before);
    expect(errors).toEqual([]);
  });

  test('the first load draws the reserved empty block (64 px, nothing drawn) and the "no history" label', async ({ page }) => {
    await openSensors(page, 'hold=1');
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    const host = spark(page, id);
    expect((await host.boundingBox())!.height).toBe(64);
    expect(await pathOf(page, id)).toBe('');
    await expect(host).toHaveAttribute('aria-label', 'Ramp, no history in the last 24 hours');
    await api(page, (s) => s.conn.release());
    await expect(host).toHaveAttribute('aria-label', /from 14\.0 to 17\.9/);
    expect((await host.boundingBox())!.height).toBe(64);
  });
});

test.describe('statistics above 48 hours (GD5)', () => {
  const ID = 'ramp7';
  test('168 h asks for hourly statistics, opens no raw stream and draws the min and max envelope', async ({ page }) => {
    const errors = await openSensors(page);
    const id = await mountSensor(page, { key: 'ramp_7d', config: { hours_to_show: 168 }, width: 400, id: ID });
    await expect(spark(page, id)).toHaveAttribute('aria-label', /last 7 days, from 14\.0 to 17\.9 °C/);
    const r = await report(page);
    const stats = r.commands.filter((c) => c.entity === 'sensor.lh_fixture_ramp_7d');
    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ type: 'recorder/statistics_during_period', period: 'hour', types: ['mean', 'min', 'max'] });
    expect(Date.now() - stats[0]!.start, 'the window starts 168 h back').toBeGreaterThan(167.9 * 3_600_000);
    expect(r.subs.filter((s) => s.entity === 'sensor.lh_fixture_ramp_7d'), 'no raw stream for a window above 48 h').toEqual([]);
    // An envelope draws a min and a max per frame: clearly more vertices than the one-per-bucket mean line (88 buckets at 354 px).
    const d = await pathOf(page, id);
    expect(d.split('L').length, d.slice(0, 120)).toBeGreaterThan(120);
    expect(errors).toEqual([]);
  });

  test('scrubbing statistics shows the hour mean as the value and that hour min and max in the subline, with the date', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { key: 'ramp_7d', config: { hours_to_show: 168 }, width: 400, id: ID });
    await expect(spark(page, id)).toHaveAttribute('aria-label', /last 7 days/);
    await card(page, id).locator('h2').click();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Home');
    // The oldest row HA returns is the first whole hour after the window start (the fixture's hour 0 starts before it): hour 1
    // of the fixture covers the half hours 2 to 4 of the ramp, 14.4, 14.5, 14.4 (the whole window is 14.0 to 17.9).
    await expect(sub(page, id)).toHaveText(/^[A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}, min 14\.4, max 14\.5$/);
    await expect(big(page, id)).toHaveText('14.4');
    await expect(live(page, id)).toHaveText(/^14\.4 °C, [A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}$/);
  });
});

test.describe('a failed history fetch draws the empty block (GD6)', () => {
  test('a statistics fetch that fails: the box is reserved, nothing is drawn, the readout still shows the value', async ({ page }) => {
    await openSensors(page);
    await api(page, (s) => {
      s.conn.statsError = { code: 'unknown_error', message: 'boom' };
    });
    const id = await mountSensor(page, { key: 'ramp_7d', config: { hours_to_show: 168 }, width: 400 });
    await expect(spark(page, id)).toHaveAttribute('aria-label', /no history in the last 7 days/);
    expect((await spark(page, id).boundingBox())!.height).toBe(64);
    expect(await pathOf(page, id)).toBe('');
    await expect(big(page, id)).toHaveText('14.0');
  });

  test('history not loaded yet (unknown_command): the empty block, then the line when it works', async ({ page }) => {
    await openSensors(page);
    await api(page, (s) => {
      s.conn.historyError = { code: 'unknown_command', message: 'Unknown command.' };
    });
    const id = await mountSensor(page, { key: RAMP, width: 400 });
    await expect(spark(page, id)).toHaveAttribute('aria-label', /no history in the last 24 hours/);
    expect(await pathOf(page, id)).toBe('');
    expect((await spark(page, id).boundingBox())!.height).toBe(64);
    await expect(big(page, id)).toHaveText('14.0');
  });

  test('an unavailable sensor draws no sparkline at all', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { key: 'unavailable', width: 400 });
    await expect(big(page, id)).toHaveText('--');
    await expect(card(page, id).locator('.lc-spark')).toHaveCount(0);
  });
});

test.describe('banding follows the displayed number (GD9)', () => {
  const ENTITY = 'sensor.lh_fixture_threshold_normal';
  const rules = [
    { below: 19, colour: 'cool' },
    { above: 22, colour: 'warn' },
  ];
  const band = async (page: Page, id: string) => card(page, id).locator('.hband').getAttribute('data-band');

  // The edges are inclusive (at or below, at or above) and decided on the shown number, not on the raw state.
  for (const [raw, shown, expected] of [
    ['21.96', '22.0', 'warn'],
    ['21.94', '21.9', 'normal'],
    ['22.04', '22.0', 'warn'],
    ['22.0', '22.0', 'warn'],
    ['19.04', '19.0', 'cool'],
    ['19.06', '19.1', 'normal'],
    ['18.96', '19.0', 'cool'],
    ['19.0', '19.0', 'cool'],
  ] as const) {
    test(`${raw} is shown as ${shown} and sits in the ${expected} band`, async ({ page }) => {
      await openSensors(page);
      const id = await mountSensor(page, { entity: ENTITY, config: { thresholds: rules }, width: 400 });
      await api(page, (s, a) => s.setState(a.entity, a.raw), { entity: ENTITY, raw });
      await expect(big(page, id)).toHaveText(shown);
      await expect.poll(() => band(page, id)).toBe(expected);
    });
  }

  test('the value text never takes a band colour; the header icon does', async ({ page }) => {
    await openSensors(page);
    const id = await mountSensor(page, { entity: ENTITY, config: { thresholds: rules }, width: 400 });
    await api(page, (s, a) => s.setState(a.entity, '23'), { entity: ENTITY });
    await expect.poll(() => band(page, id)).toBe('warn');
    // The icon colour fades in 0.8 s (GD8): wait for it to settle.
    await page.waitForTimeout(1000);
    const colours = await card(page, id).evaluate((host) => {
      const root = host.shadowRoot!;
      return { icon: getComputedStyle(root.querySelector('.hband')!).color, value: getComputedStyle(root.querySelector('.big')!).color };
    });
    expect(colours.icon).not.toBe(colours.value);
    await api(page, (s, a) => s.setState(a.entity, '20'), { entity: ENTITY });
    await expect.poll(() => band(page, id)).toBe('normal');
    await page.waitForTimeout(1000);
    const normal = await card(page, id).evaluate((host) => getComputedStyle(host.shadowRoot!.querySelector('.big')!).color);
    expect(normal, 'the value colour is the same in every band').toBe(colours.value);
  });
});
