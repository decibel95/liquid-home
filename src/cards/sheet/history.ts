/**
 * Browser back closes the sheet (LV-2, plan 2.10, D-14). Each open layer of the sheet (the hosted card, or a confirm,
 * also one stacked on a card) owns one history entry for the same URL, marked with a private state key. Never HA's
 * keys `dialog`, `dialogData` or `opensDialog`: HA's dialog manager reads those on every popstate (facts V0 (d)).
 *
 * - Opening pushes the entry (the page's state is kept, minus HA's dialog keys).
 * - A popstate that leaves the entry closes that layer (onBack); one that lands on it again (HA's more-info closed on
 *   top of the sheet, which marks our entry `opensDialog`) keeps it.
 * - Closing by the sheet's own controls pops the entry with one history.go(), decided a task later: a close followed
 *   by a navigation in the same task (core's History button pushes /history right after close; an action host that
 *   awaits confirmInSheet and then navigates) leaves the entry where it is instead, because a history.back() still in
 *   flight would undo that push. Such a left-behind entry, and any entry of a sheet that is no longer open (a reload,
 *   a forward step), is stale: arriving on it goes back once more.
 * - history.back() is asynchronous: an entry opened while our own back is in flight is pushed when that back lands.
 *   Only a popstate that lands where our own step was going counts as that step.
 *
 * Known limits:
 * - The marker entry left behind by a close followed by a navigation stays in the session history: Back from the
 *   target skips it in one press, but Forward from the dashboard lands on it and bounces back, so Forward cannot reach
 *   the target again (HA's own dialog entries behave the same way).
 * - A sheet opened while the current entry is an HA dialog entry (`{ dialog }`) sits on top of it: one Back closes
 *   both, because HA's urlSyncMixin goes back again from a dialog entry with no dialog open. Inherent to HA.
 */

/** The state key of our entries. Its value is a token unique to one layer of one page load. */
export const SHEET_STATE_KEY = 'lhSheet';

/** HA's own dialog keys: dropped from the copied state, and an entry of HA's dialog manager is left to HA. */
const HA_DIALOG_KEYS = ['dialog', 'dialogData', 'opensDialog'] as const;

/** How long an own history step may take before the bookkeeping stops waiting for its popstate. */
const POP_WAIT_MS = 1000;

/** One layer's history entry. */
export interface SheetEntry {
  readonly token: string;
}

interface Layer extends SheetEntry {
  token: string;
  /** Our token on the entry this one was pushed over (undefined: a page entry): where popping it lands. */
  below?: string;
  onBack: () => void;
  closing: boolean;
}

const page = Math.random().toString(36).slice(2, 10);
let seq = 0;
/** Layers whose entry is in the history, oldest first. */
let layers: Layer[] = [];
/** Layers opened while an own step was in flight: pushed when it lands. */
let queued: Layer[] = [];
/** Our own history steps in flight, oldest first: each says whether a landed state is where it was going. */
let waits: ((state: unknown) => boolean)[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let deciding = false;
let installed = false;

/** Our token in a history state, if any. */
export function sheetToken(state: unknown): string | undefined {
  const v = state && typeof state === 'object' ? (state as Record<string, unknown>)[SHEET_STATE_KEY] : undefined;
  return typeof v === 'string' ? v : undefined;
}

const isHaDialogState = (state: unknown): boolean =>
  !!state && typeof state === 'object' && ('dialog' in (state as object) || 'dialogData' in (state as object));

function cleanState(state: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = state && typeof state === 'object' ? { ...(state as Record<string, unknown>) } : {};
  for (const k of HA_DIALOG_KEYS) delete out[k];
  delete out[SHEET_STATE_KEY];
  return out;
}

/** Take one own history step and count it until its popstate (or the safety wait) arrives. */
function step(delta: number, lands: (state: unknown) => boolean): void {
  waits.push(lands);
  clearTimeout(timer);
  timer = setTimeout(() => {
    waits = [];
    flush();
  }, POP_WAIT_MS);
  window.history.go(delta);
}

function push(layer: Layer): void {
  layer.below = sheetToken(window.history.state);
  window.history.pushState({ ...cleanState(window.history.state), [SHEET_STATE_KEY]: layer.token }, '');
  layers.push(layer);
}

function flush(): void {
  if (waits.length) return;
  clearTimeout(timer);
  timer = undefined;
  const next = queued;
  queued = [];
  for (const layer of next) push(layer);
}

/** Pop the closed layers on top of the history in one step; closed layers elsewhere are dropped and become stale. */
function decide(): void {
  deciding = false;
  const at = layers.findIndex((l) => l.token === sheetToken(window.history.state));
  let n = 0;
  if (at >= 0) for (let i = at; i >= 0 && layers[i].closing; i--) n++;
  const below = n ? layers[at - n + 1].below : undefined;
  layers = layers.filter((l) => !l.closing);
  // Popping to a page entry lands on a state without our token that is not an HA dialog entry either.
  if (n) step(-n, (s) => sheetToken(s) === below && (below !== undefined || !isHaDialogState(s)));
}

function onPopState(e: PopStateEvent): void {
  const state = e.state ?? window.history.state;
  const token = sheetToken(state);
  if (waits.length && waits[0](state)) waits.shift();
  const at = layers.findIndex((l) => l.token === token);
  let left: Layer[] = [];
  if (at >= 0) left = layers.splice(at + 1);
  else if (token === undefined && isHaDialogState(state)) left = [];
  else {
    left = layers.splice(0);
    // A stale entry (closed sheet, reload, forward step): go on to the page's own entry.
    if (token !== undefined) step(-1, (s) => sheetToken(s) !== token);
  }
  for (const layer of left.reverse()) if (!layer.closing) layer.onBack();
  flush();
}

/**
 * Listen for popstate, once per document (the first bundle copy that defines the sheet). An entry still marked from
 * before a reload is stale: HA does not clean it, so this goes back from it.
 */
export function installSheetHistory(): void {
  if (installed) return;
  installed = true;
  window.addEventListener('popstate', onPopState);
  const stale = sheetToken(window.history.state);
  if (stale !== undefined) step(-1, (s) => sheetToken(s) !== stale);
}

/** Give a newly opened layer its history entry; `onBack` runs when a browser back (or forward) leaves it. */
export function enterSheetHistory(onBack: () => void): SheetEntry {
  // Closed and opened again before the pop is decided: the entry is still on top, so it is reused and the history does not change.
  const top = layers[layers.length - 1];
  if (top?.closing && top.token === sheetToken(window.history.state)) {
    top.closing = false;
    top.onBack = onBack;
    return top;
  }
  const layer: Layer = { token: `${page}-${++seq}`, onBack, closing: false };
  if (waits.length) queued.push(layer);
  else push(layer);
  return layer;
}

/** The layer closed by the sheet's own controls (Close, Escape, backdrop, an answer, owner removal): drop its entry. */
export function leaveSheetHistory(entry: SheetEntry): void {
  const q = queued.indexOf(entry as Layer);
  if (q >= 0) {
    queued.splice(q, 1);
    return;
  }
  const layer = layers.find((l) => l === entry);
  if (!layer || layer.closing) return;
  layer.closing = true;
  if (!deciding) {
    deciding = true;
    // A task later, not a microtask: a navigation that follows the close after a few awaits must land first.
    setTimeout(decide, 0);
  }
}

/** Forget all bookkeeping (tests). */
export function resetSheetHistory(): void {
  layers = [];
  queued = [];
  waits = [];
  clearTimeout(timer);
  timer = undefined;
  deciding = false;
}
