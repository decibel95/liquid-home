import type { HassEntity } from '@decibel95/liquid-core';

/**
 * Rain in the next hour (P7-CHO-15 decided, P7-TOK-19): one documented format, anything else hides the block. The
 * `precipitation_entity` has its state in mm/h (unit_of_measurement `mm/h`, or `in/h` as HA converts it on a US
 * customary system; a number of 0 or more) and an attribute `forecast`: a list of `{ datetime, precipitation }`,
 * datetime an ISO 8601 string with a time zone, precipitation in mm/h (a number of 0 or more), exactly 5 minutes apart,
 * with 12 or more entries from the slot that holds now. The card draws those 12 (one hour). No guessing from the
 * weather forecast.
 */

/** One 5 minute step. */
export const RAIN_STEP_MS = 300000;
/** The bars drawn: one hour. */
export const RAIN_BARS = 12;
/** The block height (P7-TOK-9: 44 high in MENU.panel). */
export const RAIN_HEIGHT = 44;
/** An empty step: a 2 px track tick. */
export const RAIN_TICK = 2;
/** The lowest bar of a step with rain, so light rain never looks like the empty tick. */
export const RAIN_MIN_BAR = 4;
/** The intensity that fills the block (mm/h); the bar height is logarithmic below it. */
export const RAIN_FULL = 10;
/** Intensity words (mm/h): light below 2.5, moderate from 2.5, heavy from 10. */
export const RAIN_MODERATE = 2.5;
export const RAIN_HEAVY = 10;

/** One step of the hour: its start and its intensity in mm/h. */
export interface RainSlot {
  t: number;
  mm: number;
}

export type RainIntensity = 'light' | 'moderate' | 'heavy';

/** The headline of the block. */
export type RainSummary =
  | { kind: 'dry' }
  /** Dry now, rain from `at`. */
  | { kind: 'from'; at: number; intensity: RainIntensity; peak: number }
  /** Rain now, dry from `at`. */
  | { kind: 'until'; at: number; intensity: RainIntensity; peak: number }
  /** Rain all hour. */
  | { kind: 'hour'; intensity: RainIntensity; peak: number };

/** One bar: its height in px and whether the step is dry (drawn as the track tick). */
export interface RainBar {
  t: number;
  mm: number;
  height: number;
  dry: boolean;
}

/** What the card draws: the bars, the headline and the four axis times (start, +20, +40, +60 minutes). */
export interface RainBlock {
  bars: RainBar[];
  summary: RainSummary;
  axis: [number, number, number, number];
}

/** An ISO 8601 date-time with a time zone (Z or an offset), as `datetime` must be; T and Z upper case, as HA writes them. */
const ISO_ZONED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;

/** A number of 0 or more (mm/h); strings and anything else do not count. */
const amount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Millimetres in an inch: HA shows a precipitation intensity sensor in in/h on a US customary system. */
export const MM_PER_INCH = 25.4;

/**
 * The state now in mm/h, or undefined: a number of 0 or more in `mm/h`, or in `in/h` (HA's US customary conversion of
 * the state, times 25.4). The `forecast` attribute is not converted by HA and stays in mm/h.
 */
export function rainNow(stateObj: Pick<HassEntity, 'state' | 'attributes'>): number | undefined {
  const state = stateObj.state;
  if (typeof state !== 'string' || state.trim() === '') return undefined;
  const n = Number(state);
  if (!amount(n)) return undefined;
  const unit = stateObj.attributes?.unit_of_measurement;
  if (unit === 'mm/h') return n;
  return unit === 'in/h' ? n * MM_PER_INCH : undefined;
}

/**
 * The hour to draw from `stateObj` at `now`, or undefined when anything is not the documented format: the unit, the
 * state, the list, any entry, any step that is not 5 minutes, a list that starts more than 5 minutes after now, or
 * fewer than 12 steps left from the slot that holds now (a stale list hides the block too).
 */
export function rainForecast(stateObj: Pick<HassEntity, 'state' | 'attributes'> | undefined, now: number): RainSlot[] | undefined {
  if (!stateObj || rainNow(stateObj) === undefined) return undefined;
  const list: unknown = stateObj.attributes?.forecast;
  if (!Array.isArray(list)) return undefined;
  const slots: RainSlot[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return undefined;
    const { datetime, precipitation } = item as Record<string, unknown>;
    if (typeof datetime !== 'string' || !ISO_ZONED.test(datetime) || !amount(precipitation)) return undefined;
    const t = Date.parse(datetime);
    if (!Number.isFinite(t)) return undefined;
    if (slots.length && t - slots[slots.length - 1].t !== RAIN_STEP_MS) return undefined;
    slots.push({ t, mm: precipitation });
  }
  const start = slots.findIndex((s) => s.t + RAIN_STEP_MS > now);
  if (start < 0 || slots[start].t > now + RAIN_STEP_MS) return undefined;
  if (slots.length - start < RAIN_BARS) return undefined;
  return slots.slice(start, start + RAIN_BARS);
}

/** The word for an intensity in mm/h. */
export const rainIntensity = (mm: number): RainIntensity => (mm >= RAIN_HEAVY ? 'heavy' : mm >= RAIN_MODERATE ? 'moderate' : 'light');

/** A bar's height: the 2 px tick when dry, else logarithmic up to RAIN_FULL (full block), at least RAIN_MIN_BAR. */
export function rainHeight(mm: number): number {
  if (!(mm > 0)) return RAIN_TICK;
  const share = Math.min(1, Math.log10(1 + mm) / Math.log10(1 + RAIN_FULL));
  return Math.max(RAIN_MIN_BAR, Math.round(share * RAIN_HEIGHT));
}

/** The headline of an hour: dry, rain from a time, rain until a time, or rain all hour; with the peak and its word. */
export function rainSummary(slots: readonly RainSlot[]): RainSummary {
  let peak = -1;
  for (let i = 0; i < slots.length; i++) if (slots[i].mm > 0 && (peak < 0 || slots[i].mm > slots[peak].mm)) peak = i;
  if (peak < 0) return { kind: 'dry' };
  const intensity = rainIntensity(slots[peak].mm);
  const at = slots[peak].t;
  if (slots[0].mm > 0) {
    const stop = slots.findIndex((s) => !(s.mm > 0));
    return stop < 0 ? { kind: 'hour', intensity, peak: at } : { kind: 'until', at: slots[stop].t, intensity, peak: at };
  }
  const from = slots.findIndex((s) => s.mm > 0);
  return { kind: 'from', at: slots[from].t, intensity, peak: at };
}

/** The block of `stateObj` at `now`, or undefined when the block stays hidden. */
export function rainBlock(stateObj: Pick<HassEntity, 'state' | 'attributes'> | undefined, now: number): RainBlock | undefined {
  const slots = rainForecast(stateObj, now);
  if (!slots) return undefined;
  const t0 = slots[0].t;
  return {
    bars: slots.map((s) => ({ t: s.t, mm: s.mm, height: rainHeight(s.mm), dry: !(s.mm > 0) })),
    summary: rainSummary(slots),
    axis: [t0, t0 + 4 * RAIN_STEP_MS, t0 + 8 * RAIN_STEP_MS, t0 + RAIN_BARS * RAIN_STEP_MS],
  };
}
