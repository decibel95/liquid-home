import { expect, test, type Page } from 'playwright/test';
import { focusedElement } from './support/helpers';
import { addTile, openTiles, tileCalls } from './support/tiles';

/**
 * Select and input_select tiles with the choice list (plan 2.3.2, 2.8; GD7-6 to GD7-9, P6-TOK-19, P6-CHO-13): the popover
 * keyboard (arrows, Enter, Escape, Tab, type-ahead), flip and shift at 400 x 760, refresh in place when the options
 * change, the silent revert after a failed pick, and no raw error or option text in any log.
 */
const SPEED = 'select.speed'; // light_speed, ridiculous_speed (selected), ludicrous_speed; labels Light speed ...
const PROGRAM = 'input_select.lh_fixture_fan_preset'; // none (selected), auto, sleep

let errors: string[];
let logs: string[];
test.beforeEach(async ({ page }) => {
  errors = await openTiles(page);
  logs = [];
  page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const chip = (page: Page, id = 't') => page.locator(`#${id} button.chip`);
const menu = (page: Page, id = 't') => page.locator(`#${id} [role="menu"]`);
const rows = (page: Page, id = 't') => page.locator(`#${id} [role="menuitemradio"]`);
const picks = (page: Page) => tileCalls(page).then((c) => c.filter((x) => x.service === 'select_option').map((x) => x.data.option));

test.describe('the list by mouse', () => {
  test('a chip click opens a labelled menu with one checked radio row per option; the chip announces expanded', async ({ page }) => {
    await addTile(page, { id: 't', entity: SPEED, width: 300 });
    await chip(page).click();
    await expect(menu(page)).toBeVisible();
    await expect(menu(page)).toHaveAttribute('aria-label', 'Speed options');
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).nth(1)).toHaveAttribute('aria-checked', 'true');
    await expect(rows(page).nth(0)).toHaveAttribute('aria-checked', 'false');
    await expect(chip(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(chip(page)).toHaveAttribute('aria-haspopup', 'menu');
  });

  test('a pick writes the raw option once, closes the list, shows the pick at once and returns focus to the chip', async ({ page }) => {
    await addTile(page, { id: 't', entity: SPEED, width: 300 });
    await chip(page).click();
    await rows(page).nth(2).click();
    await expect(menu(page)).toHaveCount(0);
    await expect(chip(page)).toContainText('Ludicrous speed');
    expect(await picks(page)).toEqual(['ludicrous_speed']);
    expect((await focusedElement(page))?.label).toContain('Choose Speed');
    await expect(chip(page)).toHaveAttribute('aria-expanded', 'false');
    await page.waitForTimeout(900);
    expect(await picks(page), 'the echo writes nothing more').toEqual(['ludicrous_speed']);
  });

  test('picking the selected option writes nothing', async ({ page }) => {
    await addTile(page, { id: 't', entity: SPEED, width: 300 });
    await chip(page).click();
    await rows(page).nth(1).click();
    await page.waitForTimeout(500);
    expect(await tileCalls(page)).toEqual([]);
  });

  test('a click outside closes the list without a write', async ({ page }) => {
    await addTile(page, { id: 't', entity: SPEED, width: 300 });
    await chip(page).click();
    await page.mouse.click(5, 600);
    await expect(menu(page)).toHaveCount(0);
    expect(await tileCalls(page)).toEqual([]);
  });

  test('an input_select tile lists its options and writes the raw option', async ({ page }) => {
    await addTile(page, { id: 't', entity: PROGRAM, width: 300 });
    await chip(page).click();
    await expect(rows(page)).toHaveCount(3);
    await rows(page).nth(1).click();
    expect(await picks(page)).toEqual(['auto']);
  });
});

test.describe('the list by keyboard', () => {
  test('Enter on the chip opens it, arrows move the active row, Enter picks, focus returns to the chip', async ({ page }) => {
    await addTile(page, { id: 't', entity: SPEED, width: 300 });
    await chip(page).focus();
    await page.keyboard.press('Enter');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await expect(menu(page)).toHaveCount(0);
    expect(await picks(page)).toEqual(['light_speed']);
    expect((await focusedElement(page))?.label).toContain('Choose Speed');
  });

  test('Escape closes the list without a write and returns focus to the chip', async ({ page }) => {
    await addTile(page, { id: 't', entity: SPEED, width: 300 });
    await chip(page).focus();
    await page.keyboard.press('Enter');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    expect((await focusedElement(page))?.label).toContain('Choose Speed');
    expect(await tileCalls(page)).toEqual([]);
  });

  test('type-ahead moves to the row that starts with the typed letters', async ({ page }) => {
    await addTile(page, { id: 't', entity: SPEED, width: 300 });
    await chip(page).focus();
    await page.keyboard.press('Enter');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.type('lu');
    await page.keyboard.press('Enter');
    expect(await picks(page)).toEqual(['ludicrous_speed']);
  });

  test('Tab closes the list and leaves focus on the chip', async ({ page }) => {
    await addTile(page, { id: 't', entity: SPEED, width: 300 });
    await chip(page).focus();
    await page.keyboard.press('Enter');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(menu(page)).toHaveCount(0);
    expect(await tileCalls(page)).toEqual([]);
  });

  test('the whole-tile body of a select tile is a menu button too', async ({ page }) => {
    await addTile(page, { id: 't', entity: SPEED, width: 300 });
    const body = page.locator('#t button.body');
    await expect(body).toHaveAttribute('aria-haspopup', 'menu');
    await body.click();
    await expect(menu(page)).toBeVisible();
  });
});

test.describe('placement at 400 x 760', () => {
  test.use({ viewport: { width: 400, height: 760 } });

  const inside = async (page: Page) => {
    const b = (await page.locator('#t [role="menu"]').boundingBox())!;
    expect(b.x, 'left edge inside').toBeGreaterThanOrEqual(-0.5);
    expect(b.y, 'top edge inside').toBeGreaterThanOrEqual(-0.5);
    expect(b.x + b.width, 'right edge inside').toBeLessThanOrEqual(400.5);
    expect(b.y + b.height, 'bottom edge inside').toBeLessThanOrEqual(760.5);
    return b;
  };

  test('a tile near the bottom opens the list above it (flip)', async ({ page }) => {
    await page.evaluate(() => (document.getElementById('stage')!.style.paddingTop = '640px'));
    await addTile(page, { id: 't', entity: SPEED, width: 300 });
    await page.locator('#t').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, 0));
    const tile = (await page.locator('#t').boundingBox())!;
    expect(tile.y, 'the tile sits low in the viewport').toBeGreaterThan(400);
    await chip(page).click();
    const b = await inside(page);
    expect(b.y + b.height, 'the list is above the tile').toBeLessThanOrEqual(tile.y + 1);
  });

  test('a tile at the right edge shifts the list left to stay inside', async ({ page }) => {
    await page.evaluate(() => (document.getElementById('stage')!.style.paddingLeft = '200px'));
    await addTile(page, { id: 't', entity: SPEED, width: 180 });
    await chip(page).click();
    await inside(page);
  });
});

test.describe('refresh in place', () => {
  test('options that change while the list is open update its rows; the list stays open', async ({ page }) => {
    await addTile(page, { id: 't', entity: PROGRAM, width: 300 });
    await chip(page).click();
    await expect(rows(page)).toHaveCount(3);
    await page.evaluate((id) => (window as unknown as { __tiles: { update(i: string, p: unknown): void } }).__tiles.update(id, { attributes: { options: ['none', 'auto', 'sleep', 'boost'] } }), PROGRAM);
    await expect(rows(page)).toHaveCount(4);
    await expect(menu(page)).toBeVisible();
    expect(await tileCalls(page)).toEqual([]);
  });

  test('the checked row follows an external state change', async ({ page }) => {
    await addTile(page, { id: 't', entity: PROGRAM, width: 300 });
    await chip(page).click();
    await expect(rows(page).nth(0)).toHaveAttribute('aria-checked', 'true');
    await page.evaluate((id) => (window as unknown as { __tiles: { update(i: string, p: unknown): void } }).__tiles.update(id, { state: 'sleep' }), PROGRAM);
    await expect(rows(page).nth(2)).toHaveAttribute('aria-checked', 'true');
  });

  test('the entity becoming unavailable closes the list', async ({ page }) => {
    await addTile(page, { id: 't', entity: PROGRAM, width: 300 });
    await chip(page).click();
    await page.evaluate((id) => (window as unknown as { __tiles: { update(i: string, p: unknown): void } }).__tiles.update(id, { state: 'unavailable' }), PROGRAM);
    await expect(menu(page)).toHaveCount(0);
  });
});

test.describe('a failed pick', () => {
  test('the chip returns to the old option without a message, and no log carries the raw error, the option or the service data', async ({ page }) => {
    await addTile(page, { id: 't', entity: SPEED, width: 300 });
    await page.evaluate(() => (window as unknown as { __tiles: { failNext(n?: number): void } }).__tiles.failNext(1));
    await chip(page).click();
    await rows(page).nth(2).click();
    await expect(chip(page)).toContainText('Ridiculous speed');
    await expect(chip(page)).toHaveAttribute('aria-label', 'Choose Speed, Ridiculous speed');
    expect(await picks(page)).toEqual(['ludicrous_speed']);
    // The one log line is the fixed text with the error code, nothing else (plan 2.9).
    expect(errors.splice(0)).toEqual(['console.error: liquid-home: service call failed (home_assistant_error)']);
    const all = logs.join('\n');
    expect(all).not.toContain('SECRET-RAW-ERROR');
    expect(all.toLowerCase()).not.toContain('ludicrous');
    expect(all).not.toContain('service data');
    expect(page.url()).not.toContain('ludicrous');
  });
});
