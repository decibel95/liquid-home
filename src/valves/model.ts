import type { HassEntity } from '@decibel95/liquid-core';

/** ValveEntityFeature of Home Assistant: the bits of `supported_features`. */
export const VALVE_FEATURE = { OPEN: 1, CLOSE: 2, SET_POSITION: 4, STOP: 8 } as const;

/** The states of a valve entity; any other state word reads as `unknown`. */
export type ValveState = 'open' | 'opening' | 'closing' | 'closed' | 'unavailable' | 'unknown';

/** The `controls` option: Automatic, the Close and Open pair, or the position slider. */
export type ValveControls = 'auto' | 'pair' | 'position';

/** What row 2 of the default size draws. */
export type ValveLayout = 'pair' | 'slider';

/** The glyph of the slot: `drop` for water and anything else, `gauge` for gas (P7-CHO-9 A, no new icon). */
export type ValveGlyph = 'drop' | 'gauge';

/** The tint of the slot: open, opening and closing neutral, everything else plain (P7-COL-4). */
export type ValveTint = 'neutral' | 'plain';

/** What the card reads of a valve entity. */
export interface ValveView {
  entityId: string;
  name: string;
  state: ValveState;
  available: boolean;
  features: { open: boolean; close: boolean; setPosition: boolean; stop: boolean };
  /** The `reports_position` attribute: the valve knows its own position. */
  reportsPosition: boolean;
  /** `current_position`, 0 to 100, or null when the valve reports none. */
  position: number | null;
  deviceClass: string | null;
  /** Opening or closing. */
  moving: boolean;
}

const STATES: readonly ValveState[] = ['open', 'opening', 'closing', 'closed', 'unavailable'];

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** A finite number, or a numeric string such as "40"; anything else is NaN. */
function numeric(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'string' && /^\s*-?\d+(?:\.\d+)?\s*$/.test(v)) return Number(v);
  return NaN;
}

/** The valve model of one entity state. */
export function valveView(stateObj: HassEntity): ValveView {
  const attrs = stateObj.attributes ?? {};
  const bits = numeric(attrs.supported_features);
  const has = (bit: number): boolean => Number.isFinite(bits) && (bits & bit) !== 0;
  const state = (STATES as readonly string[]).includes(stateObj.state) ? (stateObj.state as ValveState) : 'unknown';
  const pos = numeric(attrs.current_position);
  const friendly = typeof attrs.friendly_name === 'string' ? attrs.friendly_name : '';
  return {
    entityId: stateObj.entity_id,
    name: friendly || stateObj.entity_id,
    state,
    available: state !== 'unavailable',
    features: { open: has(VALVE_FEATURE.OPEN), close: has(VALVE_FEATURE.CLOSE), setPosition: has(VALVE_FEATURE.SET_POSITION), stop: has(VALVE_FEATURE.STOP) },
    reportsPosition: attrs.reports_position === true,
    position: Number.isNaN(pos) ? null : clamp(pos, 0, 100),
    deviceClass: typeof attrs.device_class === 'string' ? attrs.device_class : null,
    moving: state === 'opening' || state === 'closing',
  };
}

/**
 * Row 2 of the default size. Automatic is the slider when the valve can be set to a position and reports its position,
 * else the pair; `position` asks for the slider whenever the valve can be set to a position; `pair` always the pair.
 */
export function valveLayout(view: ValveView, controls: ValveControls): ValveLayout {
  if (controls === 'pair') return 'pair';
  if (!view.features.setPosition) return 'pair';
  if (controls === 'position') return 'slider';
  return view.reportsPosition ? 'slider' : 'pair';
}

/** The slot tint (P7-COL-4). */
export const valveTint = (state: ValveState): ValveTint => (state === 'open' || state === 'opening' || state === 'closing' ? 'neutral' : 'plain');

/** The slot glyph: the `icon` option when set, else gauge for `device_class: gas`, else drop (P7-CHO-9 A). */
export function valveGlyph(view: ValveView, icon?: ValveGlyph): ValveGlyph {
  if (icon === 'drop' || icon === 'gauge') return icon;
  return view.deviceClass === 'gas' ? 'gauge' : 'drop';
}

/**
 * The slider fill, 0 to 100: the reported position, else what the state says (open full, anything else empty), since a
 * valve that reports no position still has a slider when `controls: position` asks for it.
 */
export function sliderValue(view: ValveView): number {
  if (view.position !== null) return view.position;
  return view.state === 'open' ? 100 : 0;
}

/** The words of the sub line: HA's word for the state, ours for a previewed open or closed, and a percent formatter. */
export interface ValveWords {
  state: string;
  open: string;
  closed: string;
  percent: (n: number) => string;
}

/**
 * The sub line. The slider layout adds the position to an open, opening or closing valve ("Open, 40%"); closed, unknown
 * and unavailable show the word alone. While the slider is dragged the preview decides: 0 reads closed, anything else open
 * with its percentage (prototype `valve.slide`).
 */
export function valveSub(view: ValveView, layout: ValveLayout, words: ValveWords, preview?: number): string {
  if (preview !== undefined) {
    const p = Math.round(clamp(preview, 0, 100));
    return p === 0 ? words.closed : `${words.open}, ${words.percent(p)}`;
  }
  const shows = layout === 'slider' && view.position !== null && valveTint(view.state) === 'neutral';
  return shows ? `${words.state}, ${words.percent(Math.round(view.position as number))}` : words.state;
}

/** The stop button shows only on the slider layout, only while the valve moves, only with STOP and the `stop` option on. */
export const showStop = (view: ValveView, layout: ValveLayout, stop: boolean): boolean =>
  stop && layout === 'slider' && view.features.stop && view.moving && view.available;

export type ValveCommand = 'open_valve' | 'close_valve';

/**
 * The service a Close or Open press sends, or null when nothing should go out: the valve is unavailable, lacks the
 * feature, or is already open (Open) or closed (Close). Opening and closing can be reversed, so they stay pressable.
 */
export function valveCommand(view: ValveView, which: 'open' | 'close'): ValveCommand | null {
  if (!view.available || !view.features[which]) return null;
  if (which === 'open') return view.state === 'open' ? null : 'open_valve';
  return view.state === 'closed' ? null : 'close_valve';
}

/** One chip of the Close and Open pair. */
export interface PairChip {
  disabled: boolean;
  pressed: boolean;
  /** Only the Open chip, only while the valve is open (P7-CHO-10 A). */
  tinted: boolean;
}

/** The pair: Close pressed while closed, Open pressed and tinted while open; a chip is disabled without its feature or when unavailable. */
export function pairChips(view: ValveView): { close: PairChip; open: PairChip } {
  return {
    close: { disabled: !view.available || !view.features.close, pressed: view.state === 'closed', tinted: false },
    open: { disabled: !view.available || !view.features.open, pressed: view.state === 'open', tinted: view.state === 'open' },
  };
}

/**
 * The slot of the compact size: a toggle. An open or opening valve is closed; a closed, closing or unknown one is opened.
 * `pressed` is true while the valve is open or opening; `disabled` when it is unavailable or lacks that feature.
 */
export function slotToggle(view: ValveView): { command: ValveCommand; pressed: boolean; disabled: boolean } {
  const pressed = view.state === 'open' || view.state === 'opening';
  const which = pressed ? 'close' : 'open';
  return { command: pressed ? 'close_valve' : 'open_valve', pressed, disabled: !view.available || !view.features[which] };
}
