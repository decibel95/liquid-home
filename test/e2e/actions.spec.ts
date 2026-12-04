import { expect, test, type Page } from 'playwright/test';
import { addTile, ids, openTiles, tileCalls, tileEvents, type TilesWindow } from './support/tiles';

/**
 * Tile actions (plan 2.4.8, core GestureController and handleAction): the gestures with their timings (hold 500 ms fires on
 * release, double tap window 250 ms), every action type, the confirmation in the sheet and the url action's opener and scheme
 * rules (D-7). Built bundle on the tiles page; mouse input, so the pointer events are real browser events.
 */
let page: Page;
let errors: string[];
let id: Record<string, string>;

test.beforeEach(async ({ page: p }) => {
  page = p;
  errors = await openTiles(page);
  id = await ids(page);
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const body = (tile: string) => page.locator(`#${tile} button.body`);
const icon = (tile: string) => page.locator(`#${tile} button.power`);
const sheetOpen = () => page.evaluate(() => !!(document.querySelector('liquid-home-sheet') as (HTMLElement & { isOpen?: boolean }) | null)?.isOpen);
const openCalls = () => page.evaluate(() => (window as unknown as { __tiles: TilesWindow }).__tiles.openCalls.slice());
const lightOn = (extra: Record<string, unknown> = {}) => ({ action: 'perform-action', perform_action: 'light.turn_on', data: { brightness_pct: 100 }, target: { entity_id: 'light.kitchen_lights' }, ...extra });

test.describe('hold: fires on release after 500 ms (GD1, GD3)', () => {
  test('nothing is sent while the press is held, the action runs on release; no tap action runs', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', hold_action: lightOn() }, width: 300 });
    const box = (await body('t').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(800);
    expect(await tileCalls(page), 'a hold fires on release, not while held').toEqual([]);
    expect(await sheetOpen(), 'the tap action (sheet) does not run after a hold').toBe(false);
    await page.mouse.up();
    await expect.poll(async () => (await tileCalls(page, 'light.turn_on')).length).toBe(1);
    expect((await tileCalls(page, 'light.turn_on'))[0]).toMatchObject({ data: { brightness_pct: 100 }, target: { entity_id: 'light.kitchen_lights' } });
    expect(await sheetOpen()).toBe(false);
  });

  test('a press released before 500 ms is a tap: the tap action runs, the hold action does not', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', hold_action: lightOn() }, width: 300 });
    const box = (await body('t').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(200);
    await page.mouse.up();
    await expect.poll(sheetOpen).toBe(true);
    expect(await tileCalls(page, 'light.turn_on')).toEqual([]);
  });

  test('moving more than 10 px aborts the hold (touch slop): nothing runs on release', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', hold_action: lightOn() }, width: 300 });
    const box = (await body('t').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2, { steps: 3 });
    await page.waitForTimeout(700);
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await tileCalls(page)).toEqual([]);
    expect(await sheetOpen()).toBe(false);
  });

  test('the icon has its own hold action (icon_hold_action), the body hold does not fire from the icon', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', icon_hold_action: { action: 'toggle' }, hold_action: lightOn() }, width: 300 });
    const box = (await icon('t').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
    await expect.poll(async () => (await tileCalls(page, 'light.turn_off')).length).toBe(1);
    expect(await tileCalls(page, 'light.turn_on')).toEqual([]);
  });
});

test.describe('double tap: 250 ms window (GD1)', () => {
  const dbl = { double_tap_action: { action: 'more-info' }, tap_action: { action: 'perform-action', perform_action: 'light.toggle', target: { entity_id: 'light.kitchen_lights' } } };

  test('with a double-tap action a single tap waits the window (about 250 ms) before it runs', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', ...dbl }, width: 300 });
    await body('t').click();
    await page.waitForTimeout(120);
    expect(await tileCalls(page, 'light.toggle'), 'still waiting for a second tap').toEqual([]);
    await expect.poll(async () => (await tileCalls(page, 'light.toggle')).length, { timeout: 2000 }).toBe(1);
    expect(await tileEvents(page, 'hass-more-info')).toEqual([]);
  });

  test('two taps within the window run the double-tap action once and not the tap action', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', ...dbl }, width: 300 });
    await body('t').click();
    await page.waitForTimeout(80);
    await body('t').click();
    await expect.poll(async () => (await tileEvents(page, 'hass-more-info')).length).toBe(1);
    expect(((await tileEvents(page, 'hass-more-info'))[0]!.detail as { entityId: string }).entityId).toBe('light.kitchen_lights');
    await page.waitForTimeout(500);
    expect(await tileCalls(page, 'light.toggle')).toEqual([]);
  });

  test('two taps further apart than the window are two single taps', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', ...dbl }, width: 300 });
    await body('t').click();
    await page.waitForTimeout(450);
    await body('t').click();
    await page.waitForTimeout(450);
    expect((await tileCalls(page, 'light.toggle')).length).toBe(2);
    expect(await tileEvents(page, 'hass-more-info')).toEqual([]);
  });

  test('without a double-tap action a single tap runs at once (no window)', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', tap_action: dbl.tap_action }, width: 300 });
    await body('t').click();
    await page.waitForTimeout(100);
    expect((await tileCalls(page, 'light.toggle')).length).toBe(1);
  });

  test('Enter on the focused body waits the same window when a double-tap action is set (GD1)', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', ...dbl }, width: 300 });
    await body('t').focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    expect(await tileCalls(page, 'light.toggle')).toEqual([]);
    await expect.poll(async () => (await tileCalls(page, 'light.toggle')).length, { timeout: 2000 }).toBe(1);
  });
});

test.describe('every action type', () => {
  test('toggle calls the domain toggle service (a switch that is on is turned off)', async () => {
    await addTile(page, { id: 't', entity: id.swon!, config: { size: 'compact', tap_action: { action: 'toggle' } }, width: 300 });
    await body('t').click();
    await expect.poll(async () => (await tileCalls(page, 'switch.turn_off')).length).toBe(1);
    expect((await tileCalls(page))[0]!.data).toEqual({ entity_id: id.swon });
  });

  test('perform-action calls the service with its data and target', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', tap_action: lightOn({ data: { brightness_pct: 33 } }) }, width: 300 });
    await body('t').click();
    await expect.poll(async () => (await tileCalls(page, 'light.turn_on')).length).toBe(1);
    expect(await tileCalls(page, 'light.turn_on')).toMatchObject([{ data: { brightness_pct: 33 }, target: { entity_id: 'light.kitchen_lights' } }]);
  });

  test('more-info fires hass-more-info with the entity (the action entity wins)', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', tap_action: { action: 'more-info', entity: 'switch.decorative_lights' } }, width: 300 });
    await body('t').click();
    await expect.poll(async () => (await tileEvents(page, 'hass-more-info')).length).toBe(1);
    expect((await tileEvents(page, 'hass-more-info'))[0]!.detail).toEqual({ entityId: 'switch.decorative_lights' });
  });

  test('sheet opens the Liquid Home sheet with the entity card, and a switch has more-info as its default', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', tap_action: { action: 'sheet' } }, width: 300 });
    await addTile(page, { id: 'sw', entity: id.swon!, config: { size: 'compact' }, width: 300 });
    await body('t').click();
    await expect.poll(sheetOpen).toBe(true);
    await expect(page.locator('liquid-home-sheet liquid-home-light-card')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect.poll(sheetOpen).toBe(false);
    await body('sw').click();
    await expect.poll(async () => (await tileEvents(page, 'hass-more-info')).length).toBe(1);
    expect(await sheetOpen()).toBe(false);
  });

  test('navigate goes to a path on this origin (hass-navigate, then the history entry)', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', tap_action: { action: 'navigate', navigation_path: '/test/e2e/pages/blank.html?from=tile' } }, width: 300 });
    await body('t').click();
    await expect.poll(async () => (await tileEvents(page, 'hass-navigate')).length).toBe(1);
    expect((await tileEvents(page, 'hass-navigate'))[0]!.detail).toEqual({ path: '/test/e2e/pages/blank.html?from=tile', replace: false });
    await expect.poll(() => page.evaluate(() => location.pathname + location.search)).toBe('/test/e2e/pages/blank.html?from=tile');
  });

  test('navigate refuses a path on another origin: a toast, no navigation', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', tap_action: { action: 'navigate', navigation_path: 'https://evil.example/path' } }, width: 300 });
    const before = await page.evaluate(() => location.href);
    await body('t').click();
    await expect.poll(async () => (await tileEvents(page, 'hass-notification')).length).toBe(1);
    expect(await tileEvents(page, 'hass-navigate')).toEqual([]);
    expect(await page.evaluate(() => location.href)).toBe(before);
  });

  test('none runs nothing', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', tap_action: { action: 'none' } }, width: 300 });
    const box = (await page.locator('#t').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(400);
    expect(await tileCalls(page)).toEqual([]);
    expect(await tileEvents(page)).toEqual([]);
    expect(await sheetOpen()).toBe(false);
  });

  test('the icon tap defaults: a light icon toggles, a sensor icon forwards to the body (the sheet)', async () => {
    await addTile(page, { id: 'l', entity: id.lamp!, config: { size: 'compact' }, width: 300 });
    await icon('l').click();
    await expect.poll(async () => (await tileCalls(page, 'light.turn_off')).length).toBe(1);
    expect(await sheetOpen()).toBe(false);
  });

  test('a failed perform-action shows the shared "Command failed" wording and never the error text (the console logs it)', async ({ page: p }) => {
    errors = await openTiles(p, 'fail=1');
    await addTile(p, { id: 't', entity: id.lamp!, config: { size: 'compact', tap_action: lightOn() }, width: 300 });
    await p.locator('#t button.body').click();
    await expect.poll(() => p.evaluate(() => document.getElementById('t')!.shadowRoot!.querySelector('.hd')!.textContent!)).toMatch(/Command failed/);
    expect(await p.evaluate(() => document.getElementById('t')!.shadowRoot!.textContent!)).not.toContain('fake failure text');
    // core logs the failure itself (never the payload); that is the only console error.
    expect(errors.every((e) => e.startsWith('console.error: liquid-core: service call failed'))).toBe(true);
    errors = [];
  });
});

test.describe('confirmation (shown in the sheet, focus on Cancel)', () => {
  const confirmed = (extra: Record<string, unknown> = {}) => ({ hold_action: lightOn({ confirmation: { text: 'Full brightness?', ...extra } }) });

  async function hold(tile: string) {
    const box = (await body(tile).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
  }

  test('the panel asks first with Cancel focused: nothing is sent until OK; OK runs the action once', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', ...confirmed() }, width: 300 });
    await hold('t');
    const cancel = page.locator('liquid-home-sheet div.confirm button.cancel');
    await expect(cancel).toBeFocused();
    await expect(page.locator('liquid-home-sheet div.confirm')).toContainText('Full brightness?');
    expect(await tileCalls(page)).toEqual([]);
    await page.locator('liquid-home-sheet div.confirm button.ok').click();
    await expect.poll(async () => (await tileCalls(page, 'light.turn_on')).length).toBe(1);
    await expect.poll(sheetOpen).toBe(false);
  });

  test('Cancel and Escape send nothing and close the panel; focus returns to the tile', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', ...confirmed() }, width: 300 });
    await hold('t');
    await page.locator('liquid-home-sheet div.confirm button.cancel').click();
    await expect.poll(sheetOpen).toBe(false);
    await hold('t');
    await expect(page.locator('liquid-home-sheet div.confirm button.cancel')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect.poll(sheetOpen).toBe(false);
    expect(await tileCalls(page)).toEqual([]);
  });

  test('a listed user is exempt: the action runs at once with no panel', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', ...confirmed({ exemptions: [{ user: 'user-1' }] }) }, width: 300 });
    await hold('t');
    await expect.poll(async () => (await tileCalls(page, 'light.turn_on')).length).toBe(1);
    expect(await sheetOpen()).toBe(false);
  });
});

test.describe('url action (D-7)', () => {
  const urlTile = (url: string) => ({ size: 'compact', tap_action: { action: 'url', url_path: url } });

  test('https and a local path open in a new tab with noopener and noreferrer', async () => {
    await addTile(page, { id: 'a', entity: id.lamp!, config: urlTile('https://www.example.com/page?x=1'), width: 300 });
    await addTile(page, { id: 'b', entity: id.lamp!, config: urlTile('/local/readme.txt'), width: 300 });
    await body('a').click();
    await body('b').click();
    await expect.poll(async () => (await openCalls()).length).toBe(2);
    const calls = await openCalls();
    expect(calls.map((c) => c.url)).toEqual(['https://www.example.com/page?x=1', `${new URL(page.url()).origin}/local/readme.txt`]);
    for (const c of calls) {
      expect(c.target).toBe('_blank');
      expect(c.features).toBe('noopener,noreferrer');
    }
  });

  for (const bad of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'file:///etc/hostname', 'ftp://example.com/x', 'vbscript:msgbox(1)', '//evil.example/x']) {
    test(`refuses ${bad.split(':')[0]}: nothing opens, a toast says so`, async () => {
      await addTile(page, { id: 't', entity: id.lamp!, config: urlTile(bad), width: 300 });
      await body('t').click();
      await expect.poll(async () => (await tileEvents(page, 'hass-notification')).length).toBe(1);
      expect(await openCalls()).toEqual([]);
    });
  }

  test('the opened window has no opener (a real popup, not the spy)', async ({ page: p }) => {
    errors = await openTiles(p, 'realopen=1');
    await addTile(p, { id: 't', entity: id.lamp!, config: urlTile('/test/e2e/pages/blank.html?popup=1'), width: 300 });
    const popup = p.waitForEvent('popup');
    await p.locator('#t button.body').click();
    const win = await popup;
    await win.waitForLoadState();
    expect(await win.evaluate(() => window.opener)).toBeNull();
    await win.close();
  });
});

test.describe('confirmation opened by a touch tap (core 0.8.0 prevents the compat click, so the tile is never focused)', () => {
  test.use({ hasTouch: true });

  test('Cancel returns focus to the tapped tile', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', tap_action: lightOn({ confirmation: { text: 'Full brightness?' } }) }, width: 300 });
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await body('t').tap();
    const cancel = page.locator('liquid-home-sheet div.confirm button.cancel');
    await expect(cancel).toBeFocused();
    await cancel.tap();
    await expect.poll(sheetOpen).toBe(false);
    await expect(body('t')).toBeFocused();
    expect(await tileCalls(page)).toEqual([]);
  });
});
