import { expect, test, type Page } from 'playwright/test';
import { stubFavicon, watchErrors } from './support/helpers';
import { lhDevForwardMoreInfo } from '../../src/cards/sheet/dev-forward';

/**
 * LV-2 (Liquid Home 0.6 plan 2.10, D-14): browser back closes the sheet, in a real browser (history.back() is
 * asynchronous there, unlike in the unit tests' fake history). Built bundle on the domains page (fake hass) with the
 * cover tile (#hist-tile) that opens the sheet. The page is opened after blank.html, so one back too many leaves it:
 * every test ends by checking that exactly one more back lands on blank.html (no stray entry, no double back).
 *
 * The HA test emulates HA's dialog manager with the same history calls as make-dialog-manager (showDialog with
 * addHistory: replaceState with `opensDialog`, then push `{ dialog }`) and urlSyncMixin's popstate listener (added
 * before any card's, as HA does). The forwarded more-info tests (0.7 H4, 0.6 V9 finding 1) add HA's side of the forward
 * (facts V0 (d)): a `<home-assistant>` element that opens the dialog on `hass-more-info` (no second dialog while one is
 * open, as showDialog with the same tag), HA's own close (`_handleClosed`: back when the current entry is the dialog's),
 * and the "Show more" plain link handled by HA's window click listener and navigate (with a dialog entry current: close
 * all dialogs, wait `setTimeout(0)` until it is gone, then push `{ from }`). The more-info is fired from the hosted card
 * by the dev-only hook src/cards/sheet/dev-forward.ts (no shipped hosted card forwards more-info), which never reaches
 * the bundle (checked below).
 */
const OPENER = '#hist-tile button.body';
const PAGE = '/test/e2e/pages/domains.html?show=history&glass=dark';
const SHOTS = process.env.LH_E2E_SHOTS;

async function open(page: Page, withHa = false): Promise<string[]> {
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
  if (withHa) await page.addInitScript(haSide);
  await page.goto('/test/e2e/pages/blank.html');
  await page.goto(PAGE);
  await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
  return errors;
}

/** Init script, after the one in open(): HA's side of a forwarded more-info (see the file comment). */
function haSide(): void {
  const w = window as unknown as { __ha: { open: (id?: string) => void; isOpen: () => boolean; close: () => void }; __opened: string[] };
  const base = w.__ha;
  w.__opened = [];
  const dialog = () => document.getElementById('fake-more-info') as HTMLDialogElement | null;
  const close = () => {
    const dlg = dialog();
    if (!dlg?.open) return;
    dlg.close();
    if (history.state?.dialog) history.back();
  };
  w.__ha = {
    open: (id = '') => {
      w.__opened.push(id);
      if (dialog()?.open) {
        history.replaceState({ dialog: 'ha-more-info-dialog' }, '');
        return;
      }
      dialog()?.remove();
      base.open();
      const link = document.createElement('a');
      link.href = `/history?entity_id=${encodeURIComponent(id)}`;
      link.textContent = 'Show more';
      link.dataset.haNav = '';
      dialog()!.append(link);
    },
    isOpen: base.isOpen,
    close,
  };
  window.addEventListener('click', (ev) => {
    const a = (ev.composedPath()[0] as Element | null)?.closest?.('a[data-ha-nav]') as HTMLAnchorElement | null;
    if (!a || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    const href = a.getAttribute('href')!;
    void (async () => {
      for (let i = 0; history.state?.dialog && i < 10; i++) {
        close();
        await new Promise((r) => setTimeout(r, 0));
      }
      history.pushState({ from: location.pathname }, '', href);
    })();
  });
  document.addEventListener('DOMContentLoaded', () => {
    const ha = document.createElement('home-assistant');
    ha.addEventListener('hass-more-info', (e) => w.__ha.open((e as CustomEvent<{ entityId?: string }>).detail?.entityId));
    document.body.append(ha);
  });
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

const haOpen = (page: Page) => page.evaluate(() => (window as unknown as { __ha: { isOpen(): boolean } }).__ha.isOpen());
const opened = (page: Page) => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened.slice());

/** Open the sheet and forward a more-info from its card (the dev hook); HA's dialog opens once our entry is popped. */
async function forwardFromSheet(page: Page): Promise<number> {
  const before = await len(page);
  await openSheet(page);
  expect(await len(page)).toBe(before + 1);
  expect(await page.evaluate(lhDevForwardMoreInfo, 'cover.hall_window')).toBe(true);
  await expect.poll(() => haOpen(page)).toBe(true);
  expect(await sheetOpen(page)).toBe(false);
  expect(await opened(page)).toEqual(['cover.hall_window']);
  // HA's dialog entry replaced our marker entry as the top one: the length is the same as with the sheet open.
  expect(await len(page)).toBe(before + 1);
  expect(await page.evaluate(() => history.state)).toEqual({ dialog: 'ha-more-info-dialog' });
  return before;
}

test.describe('a more-info forwarded from the sheet (0.7 H4, 0.6 V9 finding 1)', () => {
  test('forward, back, back again: more-info closes on the dashboard entry (no marker under it), then the page is left', async ({ page }) => {
    const errors = await open(page, true);
    await forwardFromSheet(page);
    await back(page);
    await expect.poll(() => haOpen(page)).toBe(false);
    // The entry HA marked is the dashboard's own, not our sheet marker.
    expect(await page.evaluate(() => history.state)).toEqual({ opensDialog: true });
    await page.waitForTimeout(300);
    expect(path(page)).toBe(PAGE);
    expect(await marker(page)).toBeNull();
    expect(await sheetOpen(page)).toBe(false);
    await leavesInOneBack(page);
    expect(errors).toEqual([]);
  });

  test('forward, then the "Show more" history link: lands on /history and stays; back returns to the dashboard; one more back leaves', async ({ page }) => {
    const errors = await open(page, true);
    await forwardFromSheet(page);
    await page.locator('#fake-more-info a').click();
    await expect.poll(() => path(page)).toBe('/history?entity_id=cover.hall_window');
    // Give a stray history step every chance to land: the URL must still be /history.
    await page.waitForTimeout(400);
    expect(path(page)).toBe('/history?entity_id=cover.hall_window');
    expect(await haOpen(page)).toBe(false);
    expect(await page.evaluate(() => history.state)).toEqual({ from: '/test/e2e/pages/domains.html' });
    await back(page);
    await expect.poll(() => path(page)).toBe(PAGE);
    await page.waitForTimeout(300);
    expect(path(page)).toBe(PAGE);
    expect(await marker(page)).toBeNull();
    expect(await sheetOpen(page)).toBe(false);
    await leavesInOneBack(page);
    expect(errors).toEqual([]);
  });

  test("forward, then HA's own close: no extra entry, one back leaves the page", async ({ page }) => {
    const errors = await open(page, true);
    await forwardFromSheet(page);
    await page.evaluate(() => (window as unknown as { __ha: { close(): void } }).__ha.close());
    await expect.poll(() => page.evaluate(() => history.state)).toEqual({ opensDialog: true });
    await page.waitForTimeout(300);
    expect(path(page)).toBe(PAGE);
    expect(await marker(page)).toBeNull();
    await leavesInOneBack(page);
    expect(errors).toEqual([]);
  });

  test('two quick forwards: one more-info entry, both reach HA in order, back twice leaves the page', async ({ page }) => {
    const errors = await open(page, true);
    const before = await len(page);
    await openSheet(page);
    await page.evaluate(() => {
      const card = (document.querySelector('liquid-home-sheet') as HTMLElement).shadowRoot!.querySelector('dialog > .frame')!.firstElementChild!;
      for (const entityId of ['cover.hall_window', 'fan.living_room_fan'])
        card.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
    });
    await expect.poll(() => opened(page)).toEqual(['cover.hall_window', 'fan.living_room_fan']);
    expect(await haOpen(page)).toBe(true);
    expect(await len(page)).toBe(before + 1);
    await back(page);
    await expect.poll(() => haOpen(page)).toBe(false);
    await page.waitForTimeout(300);
    expect(path(page)).toBe(PAGE);
    expect(await marker(page)).toBeNull();
    await leavesInOneBack(page);
    expect(errors).toEqual([]);
  });

  test('the dev hook is not in the built bundle', async ({ page }) => {
    const res = await page.request.get('/__bundles/liquid-home.js');
    expect(res.ok()).toBe(true);
    const bundle = await res.text();
    expect(bundle.length).toBeGreaterThan(100_000);
    for (const needle of ['lhDevForwardMoreInfo', 'dialog > .frame', 'div.confirm']) expect(bundle.includes(needle), needle).toBe(false);
  });
});

/** Mount a tile or badge inside <home-assistant> (as in HA, where every card is a descendant of it), with the hass of #hist-tile. */
async function mountInHa(page: Page, tag: 'liquid-home-tile' | 'liquid-home-badge', config: Record<string, unknown>): Promise<void> {
  await page.evaluate(
    ({ tag, config }) => {
      const src = document.querySelector('#hist-tile') as HTMLElement & { hass: unknown };
      const el = document.createElement(tag) as HTMLElement & { hass: unknown; setConfig(c: unknown): void };
      el.id = 'bhs-host';
      el.setConfig({ type: `custom:${tag}`, look: { glass: 'dark' }, ...config });
      el.hass = src.hass;
      document.querySelector('home-assistant')!.append(el);
    },
    { tag, config },
  );
}

const confirmOk = 'liquid-home-sheet div.confirm button.ok';

/**
 * BH-S 1, 2: the confirmed action runs from the tile or badge in HA's DOM (not through the sheet's forward), so the answer
 * comes only once the confirm's entry is popped: HA's more-info marks the page's entry, a navigation_replace replaces it.
 */
test.describe('an action confirmed in the sheet (BH-S 1, 2)', () => {
  const moreInfo = { entity: 'cover.hall_window', tap_action: { action: 'more-info', confirmation: { text: 'Sure?' } } };

  test('tile more-info after OK, then "Show more": lands on /history and stays; back returns to the dashboard; one more back leaves', async ({ page }) => {
    const errors = await open(page, true);
    await mountInHa(page, 'liquid-home-tile', moreInfo);
    const before = await len(page);
    await page.locator('#bhs-host button.body').click();
    await page.locator(confirmOk).click();
    await expect.poll(() => haOpen(page)).toBe(true);
    expect(await sheetOpen(page)).toBe(false);
    expect(await len(page)).toBe(before + 1);
    await page.locator('#fake-more-info a').click();
    await expect.poll(() => path(page)).toBe('/history?entity_id=cover.hall_window');
    await page.waitForTimeout(400);
    expect(path(page)).toBe('/history?entity_id=cover.hall_window');
    expect(await page.evaluate(() => history.state)).toEqual({ from: '/test/e2e/pages/domains.html' });
    await back(page);
    await expect.poll(() => path(page)).toBe(PAGE);
    await page.waitForTimeout(300);
    expect(path(page)).toBe(PAGE);
    expect(await marker(page)).toBeNull();
    await leavesInOneBack(page);
    expect(errors).toEqual([]);
  });

  test("tile more-info after OK, then HA's own close: the dashboard entry was marked, one back leaves the page", async ({ page }) => {
    const errors = await open(page, true);
    await mountInHa(page, 'liquid-home-tile', moreInfo);
    await page.locator('#bhs-host button.body').click();
    await page.locator(confirmOk).click();
    await expect.poll(() => haOpen(page)).toBe(true);
    await page.evaluate(() => (window as unknown as { __ha: { close(): void } }).__ha.close());
    await expect.poll(() => page.evaluate(() => history.state)).toEqual({ opensDialog: true });
    await page.waitForTimeout(300);
    expect(path(page)).toBe(PAGE);
    expect(await marker(page)).toBeNull();
    await leavesInOneBack(page);
    expect(errors).toEqual([]);
  });

  test('badge more-info after OK, then "Show more": lands on /history and stays', async ({ page }) => {
    const errors = await open(page, true);
    await mountInHa(page, 'liquid-home-badge', { entity: 'fan.living_room_fan', tap_action: { action: 'more-info', confirmation: true } });
    await page.locator('#bhs-host').click();
    await page.locator(confirmOk).click();
    await expect.poll(() => haOpen(page)).toBe(true);
    expect(await opened(page)).toEqual(['fan.living_room_fan']);
    await page.locator('#fake-more-info a').click();
    await expect.poll(() => path(page)).toBe('/history?entity_id=fan.living_room_fan');
    await page.waitForTimeout(400);
    expect(path(page)).toBe('/history?entity_id=fan.living_room_fan');
    await back(page);
    await expect.poll(() => path(page)).toBe(PAGE);
    await page.waitForTimeout(300);
    expect(await marker(page)).toBeNull();
    await leavesInOneBack(page);
    expect(errors).toEqual([]);
  });

  test('navigate with navigation_replace after OK: replaces the dashboard entry, so one back leaves the page (as without a confirmation)', async ({ page }) => {
    const errors = await open(page, true);
    await mountInHa(page, 'liquid-home-tile', {
      entity: 'cover.hall_window',
      tap_action: { action: 'navigate', navigation_path: '/target-x', navigation_replace: true, confirmation: { text: 'Go?' } },
    });
    await page.locator('#bhs-host button.body').click();
    await page.locator(confirmOk).click();
    await expect.poll(() => path(page)).toBe('/target-x');
    await page.waitForTimeout(400);
    expect(path(page)).toBe('/target-x');
    expect(await marker(page)).toBeNull();
    await leavesInOneBack(page);
    expect(errors).toEqual([]);
  });

  test('a more-info after OK on a confirm stacked on the card: it opens over the card, back closes it and keeps the card, back again closes the card', async ({ page }) => {
    const errors = await open(page, true);
    const before = await len(page);
    await openSheet(page);
    await page.evaluate(() => {
      const tile = document.querySelector('#hist-tile') as HTMLElement;
      const sheet = document.querySelector('liquid-home-sheet') as HTMLElement & { confirm(o: HTMLElement, opts: unknown): Promise<boolean> };
      // An action host as core's: the confirmed more-info is fired from the host in HA's DOM, not through the sheet.
      void sheet.confirm(tile, { title: 'Are you sure?', text: 'Show it?', confirmText: 'OK', dismissText: 'Cancel' }).then((ok) => {
        if (ok) document.querySelector('home-assistant')!.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: 'cover.hall_window' }, bubbles: true, composed: true }));
      });
    });
    expect(await len(page)).toBe(before + 2);
    await page.locator(confirmOk).click();
    await expect.poll(() => haOpen(page)).toBe(true);
    await expect(page.locator('liquid-home-sheet liquid-home-cover-card')).toBeAttached();
    expect(await sheetOpen(page)).toBe(true);
    // The confirm's entry was popped first: HA's dialog entry sits on the card's entry.
    expect(await len(page)).toBe(before + 2);
    await back(page);
    await expect.poll(() => haOpen(page)).toBe(false);
    await page.waitForTimeout(300);
    expect(await sheetOpen(page)).toBe(true);
    expect(await page.evaluate(() => history.state)).toMatchObject({ opensDialog: true });
    expect(await marker(page)).not.toBeNull();
    await back(page);
    await expect.poll(() => sheetOpen(page)).toBe(false);
    await page.waitForTimeout(300);
    expect(path(page)).toBe(PAGE);
    expect(await marker(page)).toBeNull();
    await leavesInOneBack(page);
    expect(errors).toEqual([]);
  });
});
