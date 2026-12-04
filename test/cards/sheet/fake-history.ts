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
