import { expect, test, type Page } from 'playwright/test';
import { stubFavicon, watchErrors } from './support/helpers';

/**
 * LV-2 (Liquid Home 0.6 plan 2.10, D-14): browser back closes the sheet, in a real browser (history.back() is
 * asynchronous there, unlike in the unit tests' fake history). Built bundle on the domains page (fake hass) with the
 * cover tile (#hist-tile) that opens the sheet. The page is opened after blank.html, so one back too many leaves it:
 * every test ends by checking that exactly one more back lands on blank.html (no stray entry, no double back).
 *
 * The HA test emulates HA's dialog manager with the same history calls as make-dialog-manager (showDialog with
 * addHistory: replaceState with `opensDialog`, then push `{ dialog }`) and urlSyncMixin's popstate listener (added
 * before any card's, as HA does).
 */
const OPENER = '#hist-tile button.body';
const PAGE = '/test/e2e/pages/domains.html?show=history&glass=dark';
const SHOTS = process.env.LH_E2E_SHOTS;

async function open(page: Page): Promise<string[]> {
  const errors = watchErrors(page);
  await stubFavicon(page);
  await page.addInitScript(() => {
    const w = window as unknown as { __ha: { open: () => void; isOpen: () => boolean }; __pops: string[] };
    w.__pops = [];
    let dlg: HTMLDialogElement | undefined;
    // HA's urlSyncMixin popstate listener (both versions): opensDialog closes the last dialog, a `dialog` state goes back.
    window.addEventListener('popstate', (ev) => {
      w.__pops.push(JSON.stringify(ev.state));
      if (!ev.state) return;
      if (ev.state.opensDialog && dlg?.open) dlg.close();
      if ('dialog' in ev.state) history.back();
    });
    w.__ha = {
      open: () => {
        dlg = document.createElement('dialog');
        dlg.id = 'fake-more-info';
        dlg.textContent = 'more-info';
        document.body.append(dlg);
        dlg.showModal();
        if (history.state?.dialog) history.replaceState({ dialog: 'ha-more-info-dialog' }, '');
        else {
          history.replaceState({ ...history.state, opensDialog: true }, '');
          history.pushState({ dialog: 'ha-more-info-dialog' }, '');
        }
      },
      isOpen: () => !!dlg?.open,
    };
  });
  await page.goto('/test/e2e/pages/blank.html');
  await page.goto(PAGE);
  await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
  return errors;
}

const sheetOpen = (page: Page) => page.evaluate(() => !!(document.querySelector('liquid-home-sheet') as (HTMLElement & { isOpen?: boolean }) | null)?.isOpen);
const marker = (page: Page) => page.evaluate(() => (history.state as Record<string, unknown> | null)?.lhSheet ?? null);
const len = (page: Page) => page.evaluate(() => history.length);
const back = (page: Page) => page.evaluate(() => history.back());
const path = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search;

async function openSheet(page: Page): Promise<void> {
  await page.locator(OPENER).click();
  await expect(page.locator('liquid-home-sheet liquid-home-cover-card')).toBeVisible();
}

/** One more back leaves the page for blank.html: nothing of ours is left behind. */
async function leavesInOneBack(page: Page): Promise<void> {
  await Promise.all([page.waitForURL('**/blank.html'), back(page)]);
}

test('open, then browser back: the sheet closes, the page stays, one more back leaves the page', async ({ page }) => {
  const errors = await open(page);
  const before = await len(page);
  await openSheet(page);
  expect(await len(page)).toBe(before + 1);
  expect(await marker(page)).not.toBeNull();
  expect(path(page)).toBe(PAGE);
  await back(page);
  await expect.poll(() => sheetOpen(page)).toBe(false);
  expect(await marker(page)).toBeNull();
  expect(path(page)).toBe(PAGE);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/back-closed.png` });
  await leavesInOneBack(page);
  expect(errors).toEqual([]);
});

test('open, Close: the entry is popped, so one back leaves the page (no double back)', async ({ page }) => {
  const errors = await open(page);
  await openSheet(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/sheet-open.png` });
  await page.locator('liquid-home-sheet').getByRole('button', { name: /close/i }).first().click();
  await expect.poll(() => sheetOpen(page)).toBe(false);
  await expect.poll(() => marker(page)).toBeNull();
  // Escape takes the same path.
  await openSheet(page);
  await page.keyboard.press('Escape');
  await expect.poll(() => sheetOpen(page)).toBe(false);
  await expect.poll(() => marker(page)).toBeNull();
  expect(path(page)).toBe(PAGE);
  await leavesInOneBack(page);
  expect(errors).toEqual([]);
});

test('open, close and open again at once: the sheet stays open with one entry', async ({ page }) => {
  const errors = await open(page);
  const before = await len(page);
  await openSheet(page);
  await page.evaluate(async () => {
    const sheet = document.querySelector('liquid-home-sheet') as HTMLElement & { close(): void };
    sheet.close();
    await new Promise((r) => setTimeout(r, 0));
    (document.querySelector('#hist-tile') as HTMLElement).shadowRoot!.querySelector<HTMLButtonElement>('button.body')!.click();
  });
  await expect.poll(() => sheetOpen(page)).toBe(true);
  await expect.poll(() => marker(page)).not.toBeNull();
  expect(await len(page)).toBe(before + 1);
  await back(page);
  await expect.poll(() => sheetOpen(page)).toBe(false);
  await leavesInOneBack(page);
  expect(errors).toEqual([]);
});

test('History: close, then /history stays (no back in flight undoes it); HA back arrow lands on the dashboard in one press', async ({ page }) => {
  const errors = await open(page);
  await openSheet(page);
  await page.locator('liquid-home-sheet button.history').click();
  await expect.poll(() => path(page)).toBe('/history?entity_id=cover.hall_window');
  // Give an asynchronous history.back() every chance to land: the URL must still be /history.
  await page.waitForTimeout(400);
  expect(path(page)).toBe('/history?entity_id=cover.hall_window');
  expect(await sheetOpen(page)).toBe(false);
  const state = await page.evaluate(() => history.state as { from?: string } | null);
  expect(state?.from).toBe('/test/e2e/pages/domains.html');
  // HA's back arrow is history.back() when `from` is set: one press, back on the dashboard entry.
  await back(page);
  await expect.poll(() => path(page)).toBe(PAGE);
  await expect.poll(() => marker(page)).toBeNull();
  await page.waitForTimeout(200);
  expect(path(page)).toBe(PAGE);
  expect(await sheetOpen(page)).toBe(false);
  await leavesInOneBack(page);
  expect(errors).toEqual([]);
});

test('open the sheet, then HA more-info over it, then back twice: more-info closes, then the sheet', async ({ page }) => {
  const errors = await open(page);
  const before = await len(page);
  await openSheet(page);
  await page.evaluate(() => (window as unknown as { __ha: { open(): void } }).__ha.open());
  expect(await len(page)).toBe(before + 2);
  await back(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ha: { isOpen(): boolean } }).__ha.isOpen())).toBe(false);
  await page.waitForTimeout(200);
  expect(await sheetOpen(page)).toBe(true);
  // Our entry now carries HA's inherited opensDialog next to the marker.
  expect(await page.evaluate(() => history.state)).toMatchObject({ opensDialog: true });
  expect(await marker(page)).not.toBeNull();
  await back(page);
  await expect.poll(() => sheetOpen(page)).toBe(false);
  expect(path(page)).toBe(PAGE);
  await leavesInOneBack(page);
  expect(errors).toEqual([]);
});

test('a reload with the sheet open: the stale marker is cleaned, one more back leaves the page', async ({ page }) => {
  const errors = await open(page);
  await openSheet(page);
  expect(await marker(page)).not.toBeNull();
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __domains?: { ready: boolean } }).__domains?.ready === true);
  await expect.poll(() => marker(page)).toBeNull();
  await page.waitForFunction(() => (window as unknown as { __domains?: { ready: boolean } }).__domains?.ready === true);
  expect(await sheetOpen(page)).toBe(false);
  expect(path(page)).toBe(PAGE);
  await leavesInOneBack(page);
  expect(errors).toEqual([]);
});

test('confirm mode in a real browser: focus on Cancel, back answers false, focus returns to the tile', async ({ page }) => {
  const errors = await open(page);
  // The sheet element exists after a first open; its confirm() is what confirmInSheet calls.
  await openSheet(page);
  await back(page);
  await expect.poll(() => sheetOpen(page)).toBe(false);
  await page.locator(OPENER).focus();
  await page.evaluate(() => {
    const w = window as unknown as { __answer?: boolean | string };
    w.__answer = 'pending';
    const tile = document.querySelector('#hist-tile') as HTMLElement;
    const opener = tile.shadowRoot!.querySelector<HTMLElement>('button.body')!;
    const sheet = document.querySelector('liquid-home-sheet') as HTMLElement & { confirm(o: HTMLElement, opts: unknown, r: HTMLElement): Promise<boolean> };
    void sheet
      .confirm(tile, { title: 'Are you sure?', text: 'Unlock the front door?', confirmText: 'OK', dismissText: 'Cancel', closeLabel: 'Close' }, opener)
      .then((ok) => (w.__answer = ok));
  });
  const cancel = page.locator('liquid-home-sheet div.confirm button.cancel');
  await expect(cancel).toBeFocused();
  await expect(page.locator('liquid-home-sheet dialog')).toHaveAttribute('aria-label', 'Are you sure?');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/confirm-dark.png` });
  expect(await marker(page)).not.toBeNull();
  await back(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __answer?: unknown }).__answer)).toBe(false);
  expect(await sheetOpen(page)).toBe(false);
  await expect(page.locator(OPENER)).toBeFocused();
  await leavesInOneBack(page);
  expect(errors).toEqual([]);
});

test('confirm OK through a wrapped (async) confirm, then a navigate action: ends on the target, one back to the dashboard', async ({ page }) => {
  const errors = await open(page);
  // The sheet element exists after a first open; its confirm() is what confirmInSheet calls.
  await openSheet(page);
  await back(page);
  await expect.poll(() => sheetOpen(page)).toBe(false);
  await page.evaluate(() => {
    const tile = document.querySelector('#hist-tile') as HTMLElement;
    const sheet = document.querySelector('liquid-home-sheet') as HTMLElement & { confirm(o: HTMLElement, opts: unknown): Promise<boolean> };
    // An ActionHost that wraps the confirm in async functions, then navigates like core navigate() a few awaits later.
    const confirm = async (opts: unknown) => await sheet.confirm(tile, opts);
    void (async () => {
      const ok = await (async () => await confirm({ title: 'Are you sure?', text: 'Go to the target?', confirmText: 'OK', dismissText: 'Cancel' }))();
      await Promise.resolve();
      await Promise.resolve();
      if (!ok) return;
      history.pushState({ from: location.pathname }, '', '/test/e2e/pages/target');
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false }, bubbles: true, composed: true }));
    })();
  });
  await page.locator('liquid-home-sheet div.confirm button.ok').click();
  await expect.poll(() => path(page)).toBe('/test/e2e/pages/target');
  // Give a history step every chance to land: the navigation must stay.
  await page.waitForTimeout(400);
  expect(path(page)).toBe('/test/e2e/pages/target');
  expect(await sheetOpen(page)).toBe(false);
  await back(page);
  await expect.poll(() => path(page)).toBe(PAGE);
  await expect.poll(() => marker(page)).toBeNull();
  await page.waitForTimeout(200);
  expect(path(page)).toBe(PAGE);
  await leavesInOneBack(page);
  expect(errors).toEqual([]);
});
