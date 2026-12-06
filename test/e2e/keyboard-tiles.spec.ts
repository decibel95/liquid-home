import { expect, test, type Locator, type Page } from 'playwright/test';
import { focusedElement, stubFavicon, watchErrors } from './support/helpers';
import { addTile, ids, openTiles, tileCalls } from './support/tiles';
import { logCalls, randomCode } from './support/secure';

/**
 * Keyboard-only runs (plan 2.16): the compact slider tile, the action editors, the keypad and the lock open flow. Every step is a
 * key press (Tab, Shift+Tab, arrows, Enter, Space, Escape, Home, End, PageUp, PageDown, digits): no click, no focus() call after the
 * first entry point. The focus lands where the plan says it must, and a focused element always has a visible outline.
 */
const sheetOpen = (page: Page) => page.evaluate(() => !!(document.querySelector('liquid-home-sheet') as (HTMLElement & { isOpen?: boolean }) | null)?.isOpen);

/** Presses Tab until `match` is true for the focused element (at most `max` presses); returns the labels passed on the way. */
async function tabTo(page: Page, match: (f: NonNullable<Awaited<ReturnType<typeof focusedElement>>>) => boolean, max = 60): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const f = await focusedElement(page);
    if (!f) continue;
    seen.push(`${f.tag}${f.label ? `:${f.label}` : ''}`);
    if (match(f)) return seen;
  }
  throw new Error(`Tab did not reach the target in ${max} presses: ${seen.join(' > ')}`);
}

const outline = (page: Page) =>
  page.evaluate(() => {
    let el = document.activeElement as HTMLElement | null;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement as HTMLElement;
    const cs = getComputedStyle(el!);
    return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) };
  });

test('compact slider tile: Tab reaches one stop, arrows and Page keys set the level, Enter opens the sheet, Escape closes it and returns focus to the tile', async ({ page }) => {
  const errors = await openTiles(page);
  const id = await ids(page);
  await addTile(page, { id: 'before', entity: id.swon!, config: { size: 'compact' }, width: 300 });
  await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', controls: 'slider' }, width: 300 });
  await addTile(page, { id: 'after', entity: id.swon!, config: { size: 'compact' }, width: 300 });
  // The first Tab goes to the first tile's buttons (icon, body), the slider tile has exactly one stop.
  const path = await tabTo(page, (f) => f.role === 'slider');
  expect(path.at(-1)).toContain('Kitchen Lights level');
  expect((await outline(page)).style, 'a visible focus ring').not.toBe('none');
  const slider = page.locator('#t [role="slider"]');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  expect(Number(await slider.getAttribute('aria-valuenow'))).toBe(73);
  await page.keyboard.press('PageDown');
  expect(Number(await slider.getAttribute('aria-valuenow'))).toBe(63);
  await page.waitForTimeout(700);
  expect((await tileCalls(page, 'light.turn_on')).length, 'a burst is one write').toBe(1);
  // One Tab leaves the tile: the next stop is the tile after it, not a second stop inside this tile.
  await page.keyboard.press('Tab');
  const next = await focusedElement(page);
  expect(next?.tag).toBe('button');
  expect(next?.label).not.toContain('level');
  await page.keyboard.press('Shift+Tab');
  expect((await focusedElement(page))?.role).toBe('slider');
  // Enter runs the tap action: the sheet opens; Escape closes it and the focus is back on the tile.
  await page.keyboard.press('Enter');
  await expect.poll(() => sheetOpen(page)).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => sheetOpen(page)).toBe(false);
  await expect.poll(async () => (await focusedElement(page))?.role).toBe('slider');
  expect(errors).toEqual([]);
});

test('action editors: Tab and arrow keys pick an action, fill its field and switch on the confirmation; the card follows', async ({ page }) => {
  const errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto('/dev/');
  const editor = page.locator('#slot-editors [data-editor="liquid-home-tile-editor"]').nth(1);
  // The Tap control is core's action block (D-9): a native select labelled "Tap", on the Actions tab (P6-CHO-21 A).
  await expect(editor.locator('select[aria-label="Tap"]')).toBeAttached();
  const yaml = editor.locator('pre');
  const focusedTab = () =>
    page.evaluate(() => {
      let el = document.activeElement as HTMLElement | null;
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement as HTMLElement;
      return el?.getAttribute('role') === 'tab' ? el.textContent!.trim() : null;
    });
  // Entry point: the first control of this editor, its first tab (Setup). From here only keys.
  await editor.locator('[role="tab"]').first().focus();
  expect(await focusedTab()).toBe('Setup');
  // The tab list: every tab is a native button and a Tab stop, Enter opens the focused one (the keys the tablist implements).
  const walked = ['Setup'];
  while (walked.length < 6 && walked[walked.length - 1] !== 'Actions') {
    await page.keyboard.press('Tab');
    walked.push((await focusedTab()) ?? '(not a tab)');
  }
  expect(walked, 'Tab walks the tab list to Actions').toEqual(['Setup', 'Display', 'Controls', 'Actions']);
  expect((await outline(page)).style, 'visible focus on the Actions tab').not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(editor.locator('[role="tab"][aria-selected="true"]')).toHaveText('Actions');
  const stops = await tabTo(page, (f) => f.tag === 'select' && f.label === 'Tap', 20);
  expect(stops, 'the stops between the Actions tab and the Tap select').toEqual(['button', 'a:Help: Actions', 'a:Help: Tap', 'select:Tap']);
  expect((await outline(page)).style).not.toBe('none');
  // Native select: arrow keys change the value (sheet -> more-info -> toggle -> navigate -> url).
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(editor.locator('select[aria-label="Tap"]')).toHaveValue('url');
  // The URL field appears right after the select; Tab goes to it and a typed URL is saved.
  await page.keyboard.press('Tab');
  expect((await focusedElement(page))?.tag).toBe('input');
  await page.keyboard.type('https://example.com/docs');
  // The field commits on change: Tab leaves it, which is also the way to the next stop, the confirmation switch.
  await page.keyboard.press('Tab');
  await expect(yaml).toContainText('url_path: https://example.com/docs');
  await expect(yaml).toContainText('action: url');
  const sw = await focusedElement(page);
  expect(sw?.label).toBe('Tap confirmation');
  await page.keyboard.press('Space');
  await expect(yaml).toContainText('confirmation');
  await page.keyboard.press('Tab');
  expect((await focusedElement(page))?.tag, 'the confirmation text field').toBe('input');
  await page.keyboard.type('Open the docs?');
  await page.keyboard.press('Tab');
  await expect(yaml).toContainText('Open the docs?');
  // Shift+Tab goes back through the text field to the switch (the two users who are not asked come after the field).
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  expect((await focusedElement(page))?.label).toBe('Tap confirmation');
  await page.keyboard.press('Space');
  await expect(yaml).not.toContainText('Open the docs?');
  expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
});

/**
 * Moves focus to a key of the open keypad by Tab and Shift+Tab only: the number of presses is the distance, in the DOM order of
 * the enabled keys (a disabled button is no tab stop), from the focused key to the wanted one.
 */
async function focusKey(page: Page, card: Locator, label: string): Promise<void> {
  const order = await card.locator('.lc-keypad-keys button:not([disabled])').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const at = order.indexOf((await focusedElement(page))?.label ?? '');
  const to = order.indexOf(label);
  if (at < 0 || to < 0) throw new Error(`key ${label} or the focused key is not a tab stop of ${order.join(' ')}`);
  for (let i = 0; i < Math.abs(to - at); i++) await page.keyboard.press(to > at ? 'Tab' : 'Shift+Tab');
  expect((await focusedElement(page))?.label).toBe(label);
}

test('keypad: Tab to the keys, Enter on a key enters its digit, Space on Clear code, Enter sends; the mouse is never used', async ({ page }) => {
  const errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto('/dev/?alarm=armed_away-keypad&glass=dark&latency=100');
  const card = page.locator('liquid-home-alarm-card').first();
  await expect(card.locator('.lc-keypad')).toBeVisible();
  // The harness hands the page focus back once the keypads have focused their hidden fields: let it settle, then the one entry
  // point, the card's History button; from there only keys.
  await page.waitForTimeout(700);
  await card.locator('button.history').focus();
  await tabTo(page, (f) => f.label === '1' && f.tag === 'button');
  expect((await outline(page)).style, 'visible focus on a key').not.toBe('none');
  const code = randomCode(3);
  for (const d of code) {
    await focusKey(page, card, d);
    await page.keyboard.press('Enter');
  }
  await expect(card.locator('.lc-keypad-well')).toHaveAttribute('aria-label', 'Digits entered: 3');
  // Clear and Disarm are enabled now and are tab stops: Clear code by Space, then the code again by hardware digits.
  await focusKey(page, card, 'Clear code');
  await page.keyboard.press('Space');
  await expect(card.locator('.lc-keypad-well')).toHaveAttribute('aria-label', 'Digits entered: 0');
  await page.keyboard.type(code);
  await expect(card.locator('.lc-keypad-well')).toHaveAttribute('aria-label', 'Digits entered: 3');
  await page.keyboard.press('Enter');
  await expect.poll(() => logCalls(page, 'alarm_control_panel.alarm_disarm').then((l) => l.length)).toBe(1);
  expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
});

test('lock open flow: Tab to "Open door", Enter asks "Really open?", Enter again sends lock.open once; a Tab away changes nothing (GD13)', async ({ page }) => {
  const errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto('/dev/?lock=openable&glass=dark');
  const card = page.locator('liquid-home-lock-card').first();
  await expect(card.locator('button.mode[data-action="open"]')).toBeVisible();
  const label = () => card.locator('button.mode[data-action="open"]').getAttribute('aria-label');
  // The one entry point: the card's History button; from there only keys.
  await card.locator('button.history').focus();
  await tabTo(page, (f) => f.tag === 'button' && f.label === 'Open door');
  expect((await outline(page)).style).not.toBe('none');
  await page.keyboard.press('Enter');
  expect(await label()).toBe('Really open?');
  // Moving the focus away (a key, not a tap outside) changes nothing; the button keeps the question.
  await page.keyboard.press('Shift+Tab');
  await page.waitForTimeout(250);
  expect(await label()).toBe('Really open?');
  await page.keyboard.press('Tab');
  expect((await focusedElement(page))?.label).toBe('Really open?');
  await page.keyboard.press('Space');
  await expect.poll(() => logCalls(page, 'lock.open').then((l) => l.length)).toBe(1);
  await expect.poll(() => label()).toBe('Done');
  expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
});

/**
 * Liquid Home 0.7 (plan 2.8): a keyboard-only run over a steps tile, a slider tile and a choice list. The entry point is the
 * first control of the first tile; from there only keys.
 */
test('number and select tiles, keyboard only: one stop per control, steps by Enter and Space, the slider by arrows, the choice list by Enter, arrows and Escape', async ({ page }) => {
  const errors = await openTiles(page);
  await addTile(page, { id: 'steps', entity: 'number.temperature_setting', width: 300 });
  await addTile(page, { id: 'slide', entity: 'input_number.lh_fixture_comfort', width: 300, config: { controls: 'slider' } });
  await addTile(page, { id: 'sel', entity: 'select.speed', width: 300 });
  await page.locator('#steps button.body').focus();
  // The exact Tab path: the steps tile has its body and two steps, the slider tile its body and the slider, the select tile its body and its chip.
  const path: string[] = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const f = await focusedElement(page);
    path.push(`${f?.tag}:${f?.role ?? ''}:${f?.label ?? ''}`);
  }
  expect(path).toEqual([
    'button::Decrease Temperature setting',
    'button::Increase Temperature setting',
    'button::Comfort temperature, 19.5 °C',
    'div:slider:Comfort temperature',
    'button::Speed, Ridiculous speed',
    'button::Choose Speed, Ridiculous speed',
  ]);
  expect((await outline(page)).style, 'a visible focus ring on the chip').not.toBe('none');
  // The chip opens the list; arrows move, Escape closes and the focus is back on the chip.
  await page.keyboard.press('Enter');
  await expect(page.locator('#sel [role="menu"]')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(page.locator('#sel [role="menu"]')).toHaveCount(0);
  expect((await focusedElement(page))?.label).toBe('Choose Speed, Ridiculous speed');
  // Back to the slider: a key moves it by one step and writes once.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  expect((await focusedElement(page))?.role).toBe('slider');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#slide [role="slider"]')).toHaveAttribute('aria-valuenow', '20');
  await expect.poll(async () => (await tileCalls(page, 'input_number.set_value')).length, { timeout: 3000 }).toBe(1);
  expect(errors).toEqual([]);
});
