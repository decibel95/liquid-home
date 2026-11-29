import { expect, test, type CDPSession, type Locator, type Page } from 'playwright/test';
import { stubFavicon, watchErrors } from './support/helpers';

/**
 * D-1 (0.4.1) on a phone: the member chips of a light group. A tap switches that member (exactly one light call); a
 * long press opens the member's own card (the sheet swaps to it, or opens it from a dashboard card) and calls nothing.
 * Built bundle on the domains page (`show=light-group`), an Android phone in the Home Assistant app's WebView: touch,
 * mobile viewport, real touch events through CDP for the long press and the scroll.
 */
const ANDROID_WEBVIEW =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.200 Mobile Safari/537.36 Home Assistant/2024.12.1-full';
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: ANDROID_WEBVIEW });

const GROUP = 'light.lh_fixture_living_room_lights';
const CEILING = 'light.ceiling_lights';

type Win = { __domains: { ready: boolean; calls: { domain: string; service: string; data: Record<string, unknown> }[] }; __sheetOps: string[] };

async function open(page: Page): Promise<{ errors: string[]; cdp: CDPSession }> {
  const errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto('/test/e2e/pages/domains.html?show=light-group&glass=dark');
  await page.waitForFunction(() => (window as unknown as Win).__domains.ready);
  // Count what the sheet is asked to do from here on (opens and swaps), by the entity asked for.
  await page.evaluate(() => {
    const w = window as unknown as Win;
    w.__sheetOps = [];
    const proto = customElements.get('liquid-home-sheet')!.prototype as Record<string, (...a: unknown[]) => unknown>;
    for (const name of ['openFor', 'reconfigureFor']) {
      const original = proto[name]!;
      proto[name] = function (this: unknown, ...args: unknown[]) {
        w.__sheetOps.push(`${name} ${(args[1] as { entity?: string } | undefined)?.entity}`);
        return original.apply(this, args);
      };
    }
  });
  return { errors, cdp: await page.context().newCDPSession(page) };
}

const lightCalls = (page: Page) => page.evaluate(() => (window as unknown as Win).__domains.calls.filter((c) => c.domain === 'light'));
const sheetOps = (page: Page) => page.evaluate(() => (window as unknown as Win).__sheetOps.slice());
const sheetEntity = (page: Page) => page.evaluate(() => (document.querySelector('liquid-home-sheet') as (HTMLElement & { entity?: string }) | null)?.entity);
const sheetCard = (page: Page) => page.locator('liquid-home-sheet liquid-home-light-card');
const firstChip = (card: Locator) => card.locator('button.chip.member').first();

async function center(el: Locator): Promise<{ x: number; y: number }> {
  const box = (await el.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A finger held still on `el` for `ms`, then lifted. */
async function longPress(page: Page, cdp: CDPSession, el: Locator, ms = 800): Promise<void> {
  const { x, y } = await center(el);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await page.waitForTimeout(ms);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
}

/** Opens the group from its tile and waits until the sheet's open animation is over. */
async function openGroupSheet(page: Page): Promise<Locator> {
  await page.locator('#group-tile button.body').tap();
  const card = sheetCard(page);
  await expect(card.locator('h2')).toHaveText('Living Room Lights');
  await page.waitForTimeout(600);
  return card;
}

test('in the sheet, a tap on a member chip switches that light: exactly one call, the sheet keeps the group', async ({ page }) => {
  const { errors } = await open(page);
  const card = await openGroupSheet(page);
  const chip = firstChip(card);
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await chip.tap();
  await page.waitForTimeout(500);
  expect(await lightCalls(page)).toEqual([{ domain: 'light', service: 'turn_off', data: { entity_id: CEILING } }]);
  expect(await sheetEntity(page)).toBe(GROUP);
  await expect(card.locator('h2')).toHaveText('Living Room Lights');
  expect(errors).toEqual([]);
});

test('in the sheet, a long press on a member chip swaps the sheet to that light and calls nothing', async ({ page }) => {
  const { errors, cdp } = await open(page);
  const card = await openGroupSheet(page);
  const before = (await sheetOps(page)).length;
  await longPress(page, cdp, firstChip(card));
  await expect(card.locator('h2')).toHaveText('Ceiling Lights');
  expect(await sheetEntity(page)).toBe(CEILING);
  expect((await sheetOps(page)).slice(before), 'one swap for one long press').toEqual([`reconfigureFor ${CEILING}`]);
  expect(await lightCalls(page)).toEqual([]);
  // History now goes to the member.
  await expect(page.locator('liquid-home-sheet button.history')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('on the dashboard card, a long press opens the member in the sheet and calls nothing; a tap switches it', async ({ page }) => {
  const { errors, cdp } = await open(page);
  const dash = page.locator('#group-card');
  await longPress(page, cdp, firstChip(dash));
  await expect(sheetCard(page).locator('h2')).toHaveText('Ceiling Lights');
  expect(await sheetOps(page)).toEqual([`openFor ${CEILING}`]);
  expect(await lightCalls(page)).toEqual([]);
  await page.locator('liquid-home-sheet button.close').tap();
  await expect(page.locator('liquid-home-sheet dialog[open]')).toHaveCount(0);
  await firstChip(dash).tap();
  await page.waitForTimeout(500);
  expect(await lightCalls(page)).toEqual([{ domain: 'light', service: 'turn_off', data: { entity_id: CEILING } }]);
  expect(errors).toEqual([]);
});

test('a vertical swipe that starts on a member chip scrolls the page: no call, nothing opens', async ({ page }) => {
  const { cdp } = await open(page);
  const { x, y } = await center(firstChip(page.locator('#group-card')));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  for (let i = 1; i <= 20; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 10, id: 1 }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.scrollY), 'the page scrolled').toBeGreaterThan(50);
  expect(await lightCalls(page)).toEqual([]);
  expect(await sheetOps(page)).toEqual([]);
});

test('keyboard: Enter on a member chip switches that light once', async ({ page }) => {
  await open(page);
  const chip = firstChip(page.locator('#group-card'));
  await chip.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  expect(await lightCalls(page)).toEqual([{ domain: 'light', service: 'turn_off', data: { entity_id: CEILING } }]);
  expect(await sheetOps(page)).toEqual([]);
});

// ---- Review fix F1: the release click of a long press hit-tests into whatever is there now ----

const sheetOpen = (page: Page) => page.evaluate(() => (document.querySelector('liquid-home-sheet') as (HTMLElement & { isOpen?: boolean }) | null)?.isOpen ?? false);
/** What a click at the chip's centre would hit right now (through shadow roots), for the log. */
const hitAt = (page: Page, at: { x: number; y: number }) =>
  page.evaluate(({ x, y }) => {
    let el = document.elementFromPoint(x, y);
    while (el?.shadowRoot?.elementFromPoint(x, y) && el.shadowRoot.elementFromPoint(x, y) !== el) el = el.shadowRoot.elementFromPoint(x, y);
    return el ? `${el.tagName}.${(el as HTMLElement).className}` : 'nothing';
  }, at);

test('F1: a long press on a dashboard chip that lies over the pill of the opened sheet switches nothing', async ({ page }) => {
  const { errors, cdp } = await open(page);
  const chip = page.locator('#group-card button.chip.member').nth(2);
  await chip.scrollIntoViewIfNeeded();
  const at = await center(chip);
  await longPress(page, cdp, chip);
  await expect(sheetCard(page).locator('h2')).toHaveText('Entrance Color + White Lights');
  console.log(`[F1] chip at y ${Math.round(at.y)}, under the finger after the open: ${await hitAt(page, at)}`);
  await page.waitForTimeout(500);
  expect(await lightCalls(page)).toEqual([]);
  expect(await sheetOpen(page)).toBe(true);
  expect(errors).toEqual([]);
});

test('F1: a long press on a dashboard chip outside the area of the opened sheet does not close the sheet', async ({ page }) => {
  const { errors, cdp } = await open(page);
  const chip = firstChip(page.locator('#group-card'));
  // The chip near the top of the screen, above where the centred sheet ends up (the backdrop).
  const top = await chip.evaluate((el) => el.getBoundingClientRect().top + scrollY);
  await page.evaluate((y) => window.scrollTo(0, y - 24), top);
  const at = await center(chip);
  await longPress(page, cdp, chip);
  await expect(sheetCard(page).locator('h2')).toHaveText('Ceiling Lights');
  console.log(`[F1] chip at y ${Math.round(at.y)}, under the finger after the open: ${await hitAt(page, at)}`);
  await page.waitForTimeout(500);
  expect(await sheetOpen(page)).toBe(true);
  expect(await lightCalls(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('F1: in the sheet, a long press that swaps a two-row group to an on/off light (the card shrinks) keeps the sheet open and calls nothing', async ({ page }) => {
  const { errors, cdp } = await open(page);
  await page.locator('#big-group-tile button.body').tap();
  const card = sheetCard(page);
  await expect(card.locator('h2')).toHaveText('Whole House');
  await page.waitForTimeout(600);
  await expect(card.locator('button.chip.member')).toHaveCount(5);
  const chip = card.locator('button.chip.member').nth(2);
  const before = (await card.boundingBox())!;
  const at = await center(chip);
  await longPress(page, cdp, chip);
  await expect(card.locator('h2')).toHaveText('Entrance Color + White Lights');
  const after = (await card.boundingBox())!;
  console.log(`[F1] card ${Math.round(before.height)} px -> ${Math.round(after.height)} px; under the finger: ${await hitAt(page, at)}`);
  expect(after.height, 'the card shrank').toBeLessThan(before.height);
  await page.waitForTimeout(500);
  expect(await sheetOpen(page)).toBe(true);
  expect(await lightCalls(page)).toEqual([]);
  expect(errors).toEqual([]);
});

// ---- Core 0.6.0: no square tap highlight on Android ----

test('no tap highlight box on a member chip, the card power button and the sheet Close button', async ({ page }) => {
  await open(page);
  const card = await openGroupSheet(page);
  const highlight = (el: Locator) => el.evaluate((e) => getComputedStyle(e).getPropertyValue('-webkit-tap-highlight-color'));
  expect(await highlight(firstChip(page.locator('#group-card')))).toBe('rgba(0, 0, 0, 0)');
  expect(await highlight(page.locator('#group-card button.power'))).toBe('rgba(0, 0, 0, 0)');
  expect(await highlight(page.locator('liquid-home-sheet button.close'))).toBe('rgba(0, 0, 0, 0)');
  expect(await highlight(firstChip(card))).toBe('rgba(0, 0, 0, 0)');
});
