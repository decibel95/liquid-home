import { expect, test, type Locator, type Page } from 'playwright/test';
import { mediaCalls, openMedia } from './support/media';

/**
 * 0.4.1: the Source and Sound mode menu of the media card in the centred sheet, on a phone. The menu closes on a tap
 * outside it. When it closed at the touch start, the panel went away under the finger, the centred card moved down
 * (119 px on this page) and the tap landed beside the control that was under the finger: no call at all. The menu now
 * closes on the click, so the control under the finger gets the tap. Real touch through Playwright's touchscreen.
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const sheetCard = (page: Page) => page.locator('liquid-home-sheet liquid-home-media-card');

async function centre(el: Locator): Promise<{ x: number; y: number }> {
  const b = (await el.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** The media card in the sheet (opened from the tile) with the Source menu open, after the open animation. */
async function sheetWithMenu(page: Page): Promise<Locator> {
  await openMedia(page, { echo: 'none' });
  await page.locator('#tile button.body').tap();
  const card = sheetCard(page);
  await expect(card.locator('.chip[data-chip="source"]')).toBeVisible();
  await page.waitForTimeout(600);
  await card.locator('.chip[data-chip="source"]').tap();
  await expect(card.locator('.mpanel')).toBeVisible();
  await page.waitForTimeout(300);
  return card;
}

/** Taps where `el` is while the menu is open (where the finger is), as a person does. */
async function tapWhereItIs(page: Page, el: Locator): Promise<void> {
  const at = await centre(el);
  await page.touchscreen.tap(at.x, at.y);
  await page.waitForTimeout(500);
}

for (const [action, service] of [
  ['next', 'media_next_track'],
  ['previous', 'media_previous_track'],
  ['mute', 'volume_mute'],
] as const) {
  test(`with the Source menu open in the sheet, a tap on ${action} closes the menu and sends exactly one ${service}`, async ({ page }) => {
    const card = await sheetWithMenu(page);
    await tapWhereItIs(page, card.locator(`[data-action="${action}"]`));
    expect((await mediaCalls(page)).map((c) => c.service)).toEqual([service]);
    await expect(card.locator('.mpanel')).toHaveCount(0);
  });
}

test('with the Source menu open in the sheet, a tap on the Sound mode chip opens the Sound mode menu and sends nothing', async ({ page }) => {
  const card = await sheetWithMenu(page);
  await tapWhereItIs(page, card.locator('.chip[data-chip="soundMode"]'));
  await expect(card.locator('.chip[data-chip="soundMode"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(card.locator('.chip[data-chip="source"]')).toHaveAttribute('aria-expanded', 'false');
  expect(await mediaCalls(page)).toEqual([]);
});

test('a tap on a menu row still selects once, and a tap on empty card space closes the menu without a call', async ({ page }) => {
  const card = await sheetWithMenu(page);
  await tapWhereItIs(page, card.locator('.mitem[data-value="Netflix"]'));
  expect((await mediaCalls(page)).map((c) => `${c.service} ${c.data.source}`)).toEqual(['select_source Netflix']);
  await card.locator('.chip[data-chip="source"]').tap();
  await expect(card.locator('.mpanel')).toBeVisible();
  const title = card.locator('h2');
  await tapWhereItIs(page, title);
  await expect(card.locator('.mpanel')).toHaveCount(0);
  expect(await mediaCalls(page)).toHaveLength(1);
});

test('F3: a tap on a card that cancels touchend (as Home Assistant cards do, so no click comes) still closes the menu, a moment later', async ({ page }) => {
  await openMedia(page, { echo: 'none' });
  // The tile stands in for a Home Assistant card: its touchend is cancelled, so the browser sends no click.
  await page.locator('#tile').evaluate((el) => el.addEventListener('touchend', (e) => e.preventDefault(), { passive: false }));
  const card = page.locator('#card');
  await card.locator('.chip[data-chip="source"]').tap();
  await expect(card.locator('.mpanel')).toBeVisible();
  await page.locator('#tile button.body').tap();
  // No click reached the tile (no sheet), and the menu still closed.
  await expect(card.locator('.mpanel')).toHaveCount(0, { timeout: 2000 });
  expect(await page.evaluate(() => (document.querySelector('liquid-home-sheet') as (HTMLElement & { isOpen?: boolean }) | null)?.isOpen ?? false)).toBe(false);
  expect(await mediaCalls(page)).toEqual([]);
});
