// @vitest-environment happy-dom
import { afterAll, describe, expect, it, vi } from 'vitest';
import { FakeHistory, installFakeHistory, tasks } from './fake-history';

// A page reloaded while the sheet was open (or while HA's more-info was open over it): HA does not clean our marker,
// so the sheet module does, once, when it defines the sheet. Its own file: the module must load after the fake history.
const fake = new FakeHistory('/lovelace/0', { from: '/lovelace/home' });
fake.pushState({ from: '/lovelace/home', lhSheet: 'old-page-1', opensDialog: true }, '');
fake.pushState({ dialog: 'ha-more-info-dialog' }, '');
fake.log = [];
const undo = installFakeHistory(fake);

afterAll(() => undo());

// The modules load here at module level, after the fake history and not inside a test: a module graph evaluated during
// a test counts as that test's coverage, so Stryker would run every module-level (static) mutant of the sheet and its
// models instead of ignoring it.
const { lightSheet } = await import('../../../src/cards/sheet/open');
await import('../../../src/cards/sheet');
const logAtLoad = [...fake.log];
const { installSheetHistory, resetSheetHistory } = await import('../../../src/cards/sheet/history');
// A fresh module instance (another page load); loading it does nothing, its installSheetHistory below cleans the marker.
vi.resetModules();
const fresh = await import('../../../src/cards/sheet/history');

describe('stale sheet marker after a reload', () => {
  it('HA goes back from its dialog entry, then the sheet module goes back from the stale marker to the page entry', async () => {
    // On load the current entry is HA's dialog entry (HA's urlSyncMixin goes back from it); ours is not touched yet.
    expect(logAtLoad).toEqual([]);
    expect(fake.log).toEqual([]);
    fake.back();
    await tasks(6);
    expect(fake.log).toEqual(['go -1', 'go -1']);
    expect(fake.index).toBe(0);
    expect(fake.state).toEqual({ from: '/lovelace/home' });
    expect(lightSheet()).toBeUndefined();
  });

  it('a marker on the current entry at load goes back at once (installSheetHistory once per page)', async () => {
    // installSheetHistory ran when the sheet was defined; a second call is a no-op.
    fake.pushState({ lhSheet: 'old-page-2' }, '');
    fake.log = [];
    installSheetHistory();
    expect(fake.log).toEqual([]);
    resetSheetHistory();
    // A fresh module instance (another page load) cleans the current marker on install.
    fresh.installSheetHistory();
    expect(fake.log).toEqual(['go -1']);
    await tasks(6);
    expect(fake.index).toBe(0);
  });
});
