/**
 * An in-memory session history for the sheet's LV-2 tests (happy-dom's history.back() neither moves nor fires
 * popstate). Like a browser: pushState drops the forward entries, go() is asynchronous (a task later) and fires
 * popstate with the landed entry's state, a step out of range does nothing.
 */
export class FakeHistory {
  entries: { state: unknown; url: string }[];
  index = 0;
  /** Every pushState, replaceState and go, in order. */
  log: string[] = [];

  constructor(url = '/lovelace/0', state: unknown = null) {
    this.entries = [{ state, url }];
  }

  get state(): unknown {
    return this.entries[this.index].state;
  }

  get length(): number {
    return this.entries.length;
  }

  get url(): string {
    return this.entries[this.index].url;
  }

  pushState(state: unknown, _unused: string, url?: string | URL | null): void {
    this.entries.splice(this.index + 1);
    this.entries.push({ state: structuredClone(state), url: url ? String(url) : this.url });
    this.index++;
    this.log.push(`push ${url ? String(url) : 'same'}`);
  }

  replaceState(state: unknown, _unused: string, url?: string | URL | null): void {
    this.entries[this.index] = { state: structuredClone(state), url: url ? String(url) : this.url };
    this.log.push(`replace ${url ? String(url) : 'same'}`);
  }

  go(delta = 0): void {
    this.log.push(`go ${delta}`);
    setTimeout(() => {
      const to = this.index + delta;
      if (!delta || to < 0 || to >= this.entries.length) return;
      this.index = to;
      window.dispatchEvent(new PopStateEvent('popstate', { state: this.state }));
    }, 0);
  }

  back(): void {
    this.go(-1);
  }

  forward(): void {
    this.go(1);
  }

  /** Every entry's url and state, the current one marked with `*` (traces for the tests and the H4 report). */
  trace(): string {
    return this.entries.map((e, i) => `${i === this.index ? '*' : ''}${e.url} ${JSON.stringify(e.state)}`).join(' | ');
  }

  /** What HA's dialog manager does when it opens more-info over the page (make-dialog-manager showDialog, addHistory). */
  haOpenDialog(tag = 'ha-more-info-dialog'): void {
    const s = this.state as Record<string, unknown> | null;
    if (s && 'dialog' in s) this.replaceState({ dialog: tag }, '');
    else {
      this.replaceState({ ...(s ?? {}), opensDialog: true }, '');
      this.pushState({ dialog: tag }, '');
    }
  }
}

const isDialogEntry = (state: unknown): boolean => !!state && typeof state === 'object' && 'dialog' in state;

/**
 * HA's side of a more-info, as V0 (d) reads it in HA's frontend (2025.1 and 2026.11: make-dialog-manager, url-sync-mixin,
 * navigate), on top of a FakeHistory:
 * - `<home-assistant>` takes `hass-more-info` and opens the dialog (showDialog with history: haOpenDialog).
 * - close(): the dialog's own close; `_handleClosed` goes back when the current entry is its dialog entry.
 * - navigate(path): the "Show more" link (a plain link, HA's window click listener calls navigate): with a dialog entry
 *   current it closes all dialogs and waits `setTimeout(0)` until that entry is gone, then pushes `{ from }` with the path.
 * - its popstate listener (urlSyncMixin): an `opensDialog` entry closes the open dialog; a `dialog` entry goes back.
 */
export class FakeHa {
  readonly el: HTMLElement;
  open = false;
  /** The detail of every more-info HA received, in order. */
  opened: unknown[] = [];

  constructor(private readonly fake: FakeHistory) {
    this.el = document.createElement('home-assistant');
    this.el.addEventListener('hass-more-info', this.onMoreInfo);
    window.addEventListener('popstate', this.onPop);
    document.body.append(this.el);
  }

  private readonly onMoreInfo = (e: Event): void => {
    this.opened.push((e as CustomEvent).detail);
    this.fake.haOpenDialog();
    this.open = true;
  };

  private readonly onPop = (e: PopStateEvent): void => {
    const state = (e.state ?? this.fake.state) as Record<string, unknown> | null;
    if (!state) return;
    if (state.opensDialog && this.open) this.open = false;
    if (isDialogEntry(state)) this.fake.back();
  };

  close(): void {
    if (!this.open) return;
    this.open = false;
    if (isDialogEntry(this.fake.state)) this.fake.back();
  }

  async navigate(path: string): Promise<void> {
    for (let i = 0; isDialogEntry(this.fake.state) && i < 10; i++) {
      this.close();
      await new Promise((r) => setTimeout(r, 0));
    }
    this.fake.pushState({ from: this.fake.url }, '', path);
  }

  remove(): void {
    window.removeEventListener('popstate', this.onPop);
    this.el.remove();
  }
}

/** Put `fake` in place of window.history; returns the undo. */
export function installFakeHistory(fake: FakeHistory): () => void {
  const own = Object.getOwnPropertyDescriptor(window, 'history');
  Object.defineProperty(window, 'history', { configurable: true, get: () => fake });
  return () => {
    if (own) Object.defineProperty(window, 'history', own);
    else delete (window as unknown as Record<string, unknown>).history;
  };
}

/** Let queued history steps (a task each) and their popstate handlers run. */
export const tasks = async (n = 4): Promise<void> => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};
