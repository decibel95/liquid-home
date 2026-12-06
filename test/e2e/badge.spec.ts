import { expect, test, type Page } from 'playwright/test';
import { addTile, openTiles, tileCalls, tileEvents } from './support/tiles';

/**
 * Liquid Home 0.7 badge additions in the built bundle (plan 2.3.1, 2.8): a header row of badges that scrolls sideways under
 * a finger without firing a tap, the name-only badge and its accessible name, and the entity picture. The existing
 * long-name rows live in badge-overflow.spec.ts.
 */
const BADGE = 'liquid-home-badge';
const SENSOR = 'sensor.outside_temperature';

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = await openTiles(page);
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const pill = (page: Page, id: string) => page.locator(`#${id} .badge`);

test.describe('a header row that scrolls', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 800 } });

  /** Six badges in a 200 px row that scrolls sideways, as HA's header row does when the badges do not fit. */
  async function row(page: Page) {
    const entities = ['sensor.outside_temperature', 'sensor.humidity_hall', 'select.speed', 'number.temperature_setting', 'input_select.lh_fixture_program', 'person.lh_fixture_person'];
    for (const [i, entity] of entities.entries()) await addTile(page, { id: `b${i}`, entity, tag: BADGE, config: { tap_action: { action: 'more-info' } } });
    await page.evaluate(() => {
      const r = document.createElement('div');
      r.id = 'row';
      r.style.cssText = 'display:flex;gap:8px;width:200px;overflow-x:auto;overflow-y:hidden;touch-action:pan-x';
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('#stage > liquid-home-badge'))) {
        el.style.width = 'auto';
        r.append(el);
      }
      document.getElementById('stage')!.append(r);
    });
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => document.getElementById('row')!.scrollWidth - document.getElementById('row')!.clientWidth), 'the row really overflows').toBeGreaterThan(40);
  }

  async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 }] });
      await page.waitForTimeout(20);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  test('a swipe that starts on a badge scrolls the row and does not open more-info', async ({ page }) => {
    await row(page);
    const b = (await pill(page, 'b0').boundingBox())!;
    const start = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await swipe(page, start, { x: start.x - 120, y: start.y });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.getElementById('row')!.scrollLeft), 'the row scrolled').toBeGreaterThan(20);
    expect(await tileEvents(page, 'hass-more-info')).toEqual([]);
    expect(await tileCalls(page)).toEqual([]);
  });

  test('a tap on the same badge opens more-info for its entity', async ({ page }) => {
    await row(page);
    const b = (await pill(page, 'b0').boundingBox())!;
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await expect.poll(async () => (await tileEvents(page, 'hass-more-info')).length).toBe(1);
    expect((await tileEvents(page, 'hass-more-info'))[0]!.detail).toEqual({ entityId: SENSOR });
  });
});

test.describe('the name-only badge', () => {
  test('show_state false leaves the name; the accessible name is the name alone and the badge is still one button', async ({ page }) => {
    await addTile(page, { id: 'b', entity: SENSOR, tag: BADGE, config: { show_state: false, show_icon: false } });
    const p = pill(page, 'b');
    await expect(p).toHaveAttribute('aria-label', 'Outside Temperature');
    await expect(page.locator('#b button.badge')).toHaveCount(1);
    await expect(p.locator('.v')).toHaveText('Outside Temperature');
  });

  test('the default badge is named "{name}: {value}"', async ({ page }) => {
    await addTile(page, { id: 'b', entity: SENSOR, tag: BADGE });
    await expect(pill(page, 'b')).toHaveAttribute('aria-label', /^Outside Temperature: .+/);
  });

  test('a name-only badge without any action is an img with the name', async ({ page }) => {
    await addTile(page, { id: 'b', entity: SENSOR, tag: BADGE, config: { show_state: false, tap_action: { action: 'none' } } });
    const p = pill(page, 'b');
    await expect(p).toHaveAttribute('role', 'img');
    await expect(p).toHaveAttribute('aria-label', 'Outside Temperature');
  });

  test('a click on a name-only badge runs its tap action', async ({ page }) => {
    await addTile(page, { id: 'b', entity: SENSOR, tag: BADGE, config: { show_state: false } });
    await page.locator('#b button.badge').click();
    await expect.poll(async () => (await tileEvents(page, 'hass-more-info')).length).toBe(1);
  });
});

test.describe('a select badge', () => {
  test('the button is aria-expanded false when closed, true while the list is open, false again after Escape (BH-D 4)', async ({ page }) => {
    await addTile(page, { id: 'b', entity: 'select.speed', tag: BADGE });
    const btn = page.locator('#b button.badge');
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await btn.click();
    await expect(page.locator('#b [role="menu"]')).toBeVisible();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('#b [role="menu"]')).toHaveCount(0);
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
  });
});

test.describe('the entity picture', () => {
  const PERSON = 'person.lh_fixture_person';

  test('show_entity_picture draws the picture in the circle with an empty alt (the label carries the name)', async ({ page }) => {
    await addTile(page, { id: 'b', entity: PERSON, tag: BADGE, config: { show_entity_picture: true } });
    const img = page.locator('#b .ic.pic img');
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute('alt', '');
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    await expect(pill(page, 'b')).toHaveAttribute('aria-label', /^Person fixture: /);
  });

  test('a mouse press on the picture that moves 6 or 8 px still taps; the picture is not draggable (BH-C 1)', async ({ page }) => {
    await addTile(page, { id: 'b', entity: PERSON, tag: BADGE, config: { show_entity_picture: true, tap_action: { action: 'more-info' } } });
    const img = page.locator('#b .ic.pic img');
    await expect(img).toHaveAttribute('draggable', 'false');
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    const box = (await page.locator('#b .ic.pic').boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    for (const [n, d] of [6, 8].entries()) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + d, y, { steps: 3 });
      await page.mouse.up();
      await expect.poll(async () => (await tileEvents(page, 'hass-more-info')).length, `jitter ${d} px`).toBe(n + 1);
    }
  });

  test('a 30 px mouse drag from the picture is no image drag and fires no tap (the row can scroll)', async ({ page }) => {
    await addTile(page, { id: 'b', entity: PERSON, tag: BADGE, config: { show_entity_picture: true, tap_action: { action: 'more-info' } } });
    await expect.poll(() => page.locator('#b .ic.pic img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    await page.evaluate(() => {
      (window as unknown as { __drag: number }).__drag = 0;
      document.addEventListener('dragstart', () => ((window as unknown as { __drag: number }).__drag += 1), true);
    });
    const box = (await page.locator('#b .ic.pic').boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 30, y, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => (window as unknown as { __drag: number }).__drag), 'no native drag started').toBe(0);
    expect((await tileEvents(page, 'hass-more-info')).length, 'a 30 px drag is no tap').toBe(0);
  });

  test('without the switch the picture is not shown, the icon is', async ({ page }) => {
    await addTile(page, { id: 'b', entity: PERSON, tag: BADGE });
    await expect(page.locator('#b .ic img')).toHaveCount(0);
    await expect(page.locator('#b .ic svg')).toHaveCount(1);
  });

  test('a picture that fails to load falls back to the icon', async ({ page }) => {
    await page.evaluate((id) => (window as unknown as { __tiles: { update(i: string, p: unknown): void } }).__tiles.update(id, { attributes: { entity_picture: 'data:image/png;base64,AAAA' } }), PERSON);
    await addTile(page, { id: 'b', entity: PERSON, tag: BADGE, config: { show_entity_picture: true } });
    await expect(page.locator('#b .ic svg')).toHaveCount(1);
    await expect(page.locator('#b .ic img')).toHaveCount(0);
  });

  test('the picture does not change the badge size', async ({ page }) => {
    await addTile(page, { id: 'a', entity: PERSON, tag: BADGE });
    await addTile(page, { id: 'b', entity: PERSON, tag: BADGE, config: { show_entity_picture: true } });
    const [a, b] = await Promise.all([page.locator('#a').boundingBox(), page.locator('#b').boundingBox()]);
    expect(Math.abs(a!.height - b!.height)).toBeLessThanOrEqual(0.5);
  });
});
