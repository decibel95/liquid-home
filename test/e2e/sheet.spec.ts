import { expect, test, type Page } from 'playwright/test';
import { stubFavicon, watchErrors } from './support/helpers';

/**
 * Sheet additions of Liquid Home 0.6 (plan 2.10, D-14): browser back closes the sheet that holds the lock card and the alarm card
 * (the sheet-back spec covers the light and cover cards), and the known History deviation stays as documented in the execution
 * log (H5): the History link leaves one marker entry behind, so Forward from the dashboard to /history bounces back to the dashboard.
 * Built bundle on the domains page (fake hass); the page is opened after blank.html so one back too many leaves it.
 */
const PAGE = '/test/e2e/pages/domains.html?show=lock-sheet&glass=dark';

async function open(page: Page): Promise<string[]> {
  const errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto('/test/e2e/pages/blank.html');
  await page.goto(PAGE);
  await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
  return errors;
}
const sheetOpen = (page: Page) => page.evaluate(() => !!(document.querySelector('liquid-home-sheet') as (HTMLElement & { isOpen?: boolean }) | null)?.isOpen);
const marker = (page: Page) => page.evaluate(() => (history.state as Record<string, unknown> | null)?.lhSheet ?? null);
const path = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search;
const back = (page: Page) => page.evaluate(() => history.back());
const leavesInOneBack = async (page: Page) => Promise.all([page.waitForURL('**/blank.html'), back(page)]);

for (const [name, tile, card] of [
  ['lock', '#lock-tile', 'liquid-home-lock-card'],
  ['alarm', '#alarm-tile', 'liquid-home-alarm-card'],
] as const) {
  test.describe(`the ${name} card in the sheet`, () => {
    test('a tap on the tile opens the sheet with the card, one history entry is added', async ({ page }) => {
      const errors = await open(page);
      const before = await page.evaluate(() => history.length);
      await page.locator(`${tile} button.body`).click();
      await expect(page.locator(`liquid-home-sheet ${card}`)).toBeVisible();
      expect(await page.evaluate(() => history.length)).toBe(before + 1);
      expect(await marker(page)).not.toBeNull();
      expect(errors).toEqual([]);
    });

    test('browser back closes the sheet, the page stays, one more back leaves the page', async ({ page }) => {
      const errors = await open(page);
      await page.locator(`${tile} button.body`).click();
      await expect(page.locator(`liquid-home-sheet ${card}`)).toBeVisible();
      await back(page);
      await expect.poll(() => sheetOpen(page)).toBe(false);
      expect(await marker(page)).toBeNull();
      expect(path(page)).toBe(PAGE);
      await leavesInOneBack(page);
      expect(errors).toEqual([]);
    });

    test('Close pops the entry (no double back) and Escape does the same', async ({ page }) => {
      const errors = await open(page);
      await page.locator(`${tile} button.body`).click();
      await expect(page.locator(`liquid-home-sheet ${card}`)).toBeVisible();
      await page.locator('liquid-home-sheet').getByRole('button', { name: /close/i }).first().click();
      await expect.poll(() => sheetOpen(page)).toBe(false);
      await expect.poll(() => marker(page)).toBeNull();
      await page.locator(`${tile} button.body`).click();
      await expect.poll(() => sheetOpen(page)).toBe(true);
      await page.keyboard.press('Escape');
      await expect.poll(() => sheetOpen(page)).toBe(false);
      await expect.poll(() => marker(page)).toBeNull();
      await leavesInOneBack(page);
      expect(errors).toEqual([]);
    });
  });
}

test.describe('the known History deviation (execution log, H5)', () => {
  test('History from the lock sheet leaves /history in place; back lands on the dashboard in one press; a Forward does not reach /history again (it bounces on the dashboard)', async ({ page }) => {
    const errors = await open(page);
    await page.locator('#lock-tile button.body').click();
    await expect(page.locator('liquid-home-sheet liquid-home-lock-card')).toBeVisible();
    await page.locator('liquid-home-sheet button.history').click();
    await expect.poll(() => path(page)).toBe('/history?entity_id=lock.sheet_door');
    await page.waitForTimeout(400);
    expect(path(page), 'no step in flight undoes the navigation').toBe('/history?entity_id=lock.sheet_door');
    expect(await sheetOpen(page)).toBe(false);
    const lengthAtHistory = await page.evaluate(() => history.length);
    await back(page);
    await expect.poll(() => path(page)).toBe(PAGE);
    expect(await marker(page)).toBeNull();
    // The documented deviation: one marker entry stays behind the dashboard entry, so Forward does not land on /history.
    expect(await page.evaluate(() => history.length), 'history keeps its length: the marker entry is still there').toBe(lengthAtHistory);
    await page.evaluate(() => history.forward());
    await page.waitForTimeout(600);
    expect(path(page), 'Forward bounces: the page stays on the dashboard').toBe(PAGE);
    await page.evaluate(() => history.forward());
    await page.waitForTimeout(600);
    expect(path(page), 'a second Forward bounces as well').toBe(PAGE);
    expect(errors).toEqual([]);
  });

  test('the same deviation holds for the alarm sheet (History, back, Forward)', async ({ page }) => {
    const errors = await open(page);
    await page.locator('#alarm-tile button.body').click();
    await expect(page.locator('liquid-home-sheet liquid-home-alarm-card')).toBeVisible();
    await page.locator('liquid-home-sheet button.history').click();
    await expect.poll(() => path(page)).toBe('/history?entity_id=alarm_control_panel.sheet_panel');
    await back(page);
    await expect.poll(() => path(page)).toBe(PAGE);
    await page.evaluate(() => history.forward());
    await page.waitForTimeout(600);
    expect(path(page)).toBe(PAGE);
    expect(errors).toEqual([]);
  });
});
