import type { HassEntity } from '@decibel95/liquid-core';
import { strictNumber } from './model';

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

// ---- 1.1: rain without a recipe (rain_entity, rain_rate_entity, rain_window) --------------------------------------

/** The window in minutes when `rain_window` is not set or not a number (R-2 A). */
export const RAIN_WINDOW_DEFAULT = 60;
export const RAIN_WINDOW_MIN = 5;
export const RAIN_WINDOW_MAX = 120;

/** What the rain view reads of the config. */
export interface RainOptions {
  rain_entity?: string;
  rain_rate_entity?: string;
  rain_window?: number;
}

/** What the rain view reads of hass: the states. */
export interface RainHass {
  states: Record<string, Pick<HassEntity, 'state' | 'attributes'> | undefined>;
}

/** Rain drawn as bars: the entity has a 5 minute `forecast` (the 1.0 block). The window is always one hour. */
export interface RainBarsView {
  mode: 'bars';
  block: RainBlock;
}

/** Rain as a headline: a total over the window, with a rate for the word and the meter. */
export interface RainHeadlineView {
  mode: 'headline';
  /** The window in minutes, 5 to 120. */
  window: number;
  /** No rain: the rate (or the total) is 0. */
  dry: boolean;
  /** The word for the rate; undefined when dry. */
  intensity?: RainIntensity;
  /** The rate in mm/h, from the rate entity or the total over the window. */
  rate: number;
  /** The meter fill, 0 to 1. */
  meter: number;
  /** The total as the sensor reports it, with the sensor's own unit (`mm` or `in`). */
  total: number;
  totalUnit: 'mm' | 'in';
  /**
   * The average of `rain_rate_entity` as it reports it (own unit `mm/h` or `in/h`); undefined without a usable rate
   * entity, and when it says 0 next to a total above 0 (no "avg. 0 mm/h" next to a rain word).
   */
  average?: { value: number; unit: 'mm/h' | 'in/h' };
}

export type RainView = RainBarsView | RainHeadlineView;

/**
 * The window in whole minutes, the one clamp of `rain_window` (config, editor and view): a number or a numeric string
 * ("90") is rounded and kept within 5 to 120; anything else is 60.
 */
export function rainWindow(value: unknown): number {
  const n = Math.round(strictNumber(value));
  return Number.isFinite(n) ? Math.min(RAIN_WINDOW_MAX, Math.max(RAIN_WINDOW_MIN, n)) : RAIN_WINDOW_DEFAULT;
}

/** The meter fill 0 to 1 for a rate in mm/h: log10(1 + rate) / log10(11), the bar height function; 0 when dry. */
export function rainMeter(rate: number): number {
  if (!(rate > 0)) return 0;
  return Math.min(1, Math.log10(1 + rate) / Math.log10(1 + RAIN_FULL));
}

/** A usable sensor number of 0 or more in one of the given units (a state string), else undefined. */
function reading(state: Pick<HassEntity, 'state' | 'attributes'> | undefined, units: readonly string[]): { n: number; unit: string } | undefined {
  if (!state || typeof state.state !== 'string' || state.state.trim() === '') return undefined;
  const n = Number(state.state);
  const unit = state.attributes?.unit_of_measurement;
  if (!amount(n) || typeof unit !== 'string' || !units.includes(unit)) return undefined;
  return { n, unit };
}

/**
 * The rain to show, or undefined (the block stays hidden): the `rain_entity` with a valid 5 minute `forecast` gives
 * bars (R-4 A); else a state in mm or in (the total over `rain_window`) gives the headline. Dry is a total of 0. The
 * rate for the word and the meter is `rain_rate_entity` (mm/h or in/h) when it is usable and above 0, else the total
 * over the window in hours. Inches
 * are converted to mm for the thresholds; the figures keep the sensor's own unit. Another unit, an unavailable or an
 * unknown entity hides the block.
 */
export function rainView(hass: RainHass, options: RainOptions, now: number): RainView | undefined {
  const entity = options.rain_entity ? hass.states[options.rain_entity] : undefined;
  if (!entity) return undefined;
  const block = rainBlock(entity, now);
  if (block) return { mode: 'bars', block };
  const total = reading(entity, ['mm', 'in']);
  if (!total) return undefined;
  const totalUnit = total.unit === 'in' ? 'in' : 'mm';
  const window = rainWindow(options.rain_window);
  const rateEntity = options.rain_rate_entity ? reading(hass.states[options.rain_rate_entity], ['mm/h', 'in/h']) : undefined;
  // Dry comes from the total alone. A rate entity at 0 next to a total above 0 (the sensors update apart) is no rate:
  // the word and the meter then come from the total over the window, as without a rate entity.
  const byTotal = ((total.n * (totalUnit === 'in' ? MM_PER_INCH : 1)) / window) * 60;
  const rateMm = rateEntity && rateEntity.n > 0 ? (rateEntity.unit === 'in/h' ? rateEntity.n * MM_PER_INCH : rateEntity.n) : byTotal;
  const dry = !(total.n > 0);
  return {
    mode: 'headline',
    window,
    dry,
    intensity: dry ? undefined : rainIntensity(rateMm),
    rate: rateMm,
    meter: dry ? 0 : rainMeter(rateMm),
    total: total.n,
    totalUnit,
    average: rateEntity && (rateEntity.n > 0 || dry) ? { value: rateEntity.n, unit: rateEntity.unit === 'in/h' ? 'in/h' : 'mm/h' } : undefined,
  };
}

/**
 * A rain figure as text in `locale`: 0 is "0"; inches have 2 decimals; millimetres 1 decimal below 10 (after rounding)
 * and none from 10. No grouping.
 */
export function formatRainAmount(value: number, unit: string, locale: string | string[] | undefined): string {
  if (value === 0) return '0';
  const digits = unit.startsWith('in') ? 2 : Math.round(value * 10) / 10 < 10 ? 1 : 0;
  return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false }).format(value);
}

/** The i18n key (under `rain.`) and count of a window text: 60 is one hour, whole hours are "{n} hours", the rest minutes. */
export function rainWindowText(minutes: number, long: boolean): { key: string; n: number } {
  if (minutes === 60) return { key: long ? 'windowHour' : 'shortHour', n: 1 };
  if (minutes % 60 === 0) return { key: long ? 'windowHours' : 'shortHours', n: minutes / 60 };
  return { key: long ? 'windowMinutes' : 'shortMinutes', n: minutes };
}
