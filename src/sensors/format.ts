import type { HassEntity, SeriesPoint } from '@decibel95/liquid-core';
import { isUnusable, sensorKind, type SensorHass } from './model';

/**
 * Sensor value text, the displayed number and times in HA's zone (plan 2.4 "Value text", "Timestamp sensors",
 * "Displayed number"; D-9, D-27). The value text always comes from `hass` at call time, never from a cached function
 * (research-ha 1.6).
 */

/** The readout split: the number (or word) and the unit, either may be empty. */
export interface ValueParts {
  value: string;
  unit: string;
}

/** The subline under the readout: its text, and which day word it is when it is one (P4-CHO-15). */
export interface Subline {
  text: string;
  day?: 'today' | 'tomorrow' | 'yesterday' | 'date';
  /**
   * Numeric, text and binary sensors: when the state last changed, in HA's zone and hour format. `time` is the clock
   * only ("14:02"); `date` ("28 Nov") is set only when the change was not today. The card puts them into its own
   * "Updated {time}" or "Updated {date}, {time}" strings; `text` is empty then.
   */
  time?: string;
  date?: string;
}

/** The readout of an unavailable or unknown sensor (P4-CHO-33). */
export const NO_VALUE = '--';

/**
 * "-0.0" never shows (CS-F3): a leading minus on a text that is only zeros ("-0.0 °C", "-0,00", "-0%") is dropped; a
 * text with any other digit ("-0.04", "-0.5") keeps it.
 */
export const noNegativeZero = (text: string): string => text.replace(/^([\u200e\u200f\u061c]*)[-\u2212](?=0+(?:[.,]0+)?(?![\d.,]))/, '$1');

/** What a unit join reads from `hass`: HA's language. */
export type LangHass = { locale?: { language?: string }; language?: string };

/** HA's language: `locale.language`, else `language`, else English. */
export function haLanguage(hass: LangHass | null | undefined): string {
  return hass?.locale?.language || hass?.language || 'en';
}

/** Languages whose "%" follows a blank (HA frontend `blank_before_percent.ts`). */
const BLANK_BEFORE_PERCENT = new Set(['cs', 'de', 'fi', 'fr', 'sk', 'sv']);

/**
 * The blank HA puts between a value and its unit (frontend `blank_before_unit.ts`, `blank_before_percent.ts`): none
 * before "°"; before "%" a no-break space for cs, de, fi, fr, sk and sv, else none; a no-break space before any other
 * unit. HA's language decides; the text of `hass.formatEntityState` follows the same rule.
 */
export function blankBeforeUnit(hass: LangHass | null | undefined, unit: string): string {
  if (unit === '°') return '';
  if (unit === '%') return BLANK_BEFORE_PERCENT.has(haLanguage(hass)) ? '\u00A0' : '';
  return '\u00A0';
}

/** A value and its unit as one text, with HA's blank between them; no unit gives the value alone. */
export function withUnit(hass: LangHass | null | undefined, value: string | number, unit: string): string {
  return unit ? `${value}${blankBeforeUnit(hass, unit)}${unit}` : String(value);
}

/** `display_precision` of an entity registry entry when it is a usable fraction digit count (an integer 0..20), else undefined. */
export function displayPrecision(hass: Partial<Pick<SensorHass, 'entities'>>, entityId: string): number | undefined {
  const dp = hass.entities?.[entityId]?.display_precision;
  return typeof dp === 'number' && Number.isInteger(dp) && dp >= 0 && dp <= 20 ? dp : undefined;
}

function precisionOf(hass: SensorHass, stateObj: HassEntity): number | undefined {
  return displayPrecision(hass, stateObj.entity_id);
}

function finiteNumber(state: string): number | undefined {
  const n = Number(state);
  return state.trim() !== '' && Number.isFinite(n) ? n : undefined;
}

/**
 * The number the readout shows (GD9, D-9): the raw state rounded to `display_precision` by the en formatter without
 * grouping, `Number()` of that; without a precision the raw number. No locale parsing. Undefined for a sensor that is
 * not numeric (P4-CHO-13) and for a state that is not a number (unavailable, unknown).
 */
export function displayedNumber(hass: SensorHass, stateObj: HassEntity): number | undefined {
  if (sensorKind(stateObj) !== 'numeric') return undefined;
  const raw = finiteNumber(stateObj.state);
  if (raw === undefined) return undefined;
  const dp = precisionOf(hass, stateObj);
  if (dp === undefined) return raw;
  // + 0: a rounded -0 is 0 (CS-F3).
  return Number(new Intl.NumberFormat('en', { minimumFractionDigits: dp, maximumFractionDigits: dp, useGrouping: false }).format(raw)) + 0;
}

/** HA's `numberFormatToLocale` (frontend `format_number.ts`): the locale for `hass.locale.number_format`. */
export function numberLocale(hass: SensorHass): string | string[] | undefined {
  switch (hass.locale?.number_format) {
    case 'comma_decimal':
      return ['en-US', 'en'];
    case 'decimal_comma':
      return ['de', 'es', 'it'];
    case 'space_comma':
      return ['fr', 'sv', 'cs'];
    case 'quote_decimal':
      return ['de-CH'];
    case 'system':
      return undefined;
    case 'none':
      return 'en-US';
    default:
      return haLanguage(hass);
  }
}

/**
 * The number as HA's frontend formats a sensor state without the parts API: `display_precision` as min and max
 * fraction digits; an integer step and state give no fraction; else a string state keeps its own decimals
 * (`getNumberFormatOptions`, `getDefaultFormatOptions`); `number_format: none` turns grouping off.
 */
function formatNumber(hass: SensorHass, stateObj: HassEntity, raw: number): string {
  const dp = precisionOf(hass, stateObj);
  const options: Intl.NumberFormatOptions = { maximumFractionDigits: 2 };
  if (dp !== undefined) {
    options.minimumFractionDigits = options.maximumFractionDigits = dp;
  } else if (Number.isInteger(Number(stateObj.attributes.step)) && Number.isInteger(raw)) {
    options.maximumFractionDigits = 0;
  } else {
    const dot = stateObj.state.indexOf('.');
    const digits = dot > -1 ? Math.min(stateObj.state.length - dot - 1, 20) : 0;
    options.minimumFractionDigits = options.maximumFractionDigits = digits;
  }
  if (hass.locale?.number_format === 'none') options.useGrouping = false;
  return noNegativeZero(new Intl.NumberFormat(numberLocale(hass), options).format(raw));
}

/** A raw enum option as text when HA has no translation for it: underscores to spaces, first letter upper case. */
function humanize(state: string): string {
  const text = state.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function isRawEnum(stateObj: HassEntity, text: string): boolean {
  const options = stateObj.attributes.options;
  const isEnum = stateObj.attributes.device_class === 'enum' || (Array.isArray(options) && options.includes(stateObj.state));
  return isEnum && text === stateObj.state;
}

/** `hass.formatEntityState` on the current hass (the raw state when it is missing); an untranslated enum option humanized. */
export function stateText(hass: SensorHass, stateObj: HassEntity): string {
  const text = hass.formatEntityState?.(stateObj) ?? stateObj.state;
  if (isRawEnum(stateObj, text)) return humanize(text);
  return sensorKind(stateObj) === 'numeric' ? noNegativeZero(text) : text;
}

function validDate(state: string): Date | undefined {
  const d = new Date(state);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** A `date` sensor's `YYYY-MM-DD` as a short date in HA's language; HA itself returns the raw ISO date (research-ha 1.3). */
function calendarDate(hass: SensorHass, state: string): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(state);
  if (!m) return undefined;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return new Intl.DateTimeFormat(haLanguage(hass), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
}

/**
 * The value and unit of the readout. Unavailable and unknown: "--" (P4-CHO-33). Timestamp sensors: the clock time
 * in HA's zone (P4-CHO-15). Else `hass.formatEntityStateToParts` when it is a function (HA 2026.3 and newer): the
 * value parts and the unit parts, literals dropped; without it a numeric sensor is formatted as HA does (number
 * format, `display_precision`) with the unit from the attribute (D-9), and any other sensor is
 * `hass.formatEntityState`. An enum option without a translation is humanized; a `date` sensor is formatted here.
 */
export function valueParts(hass: SensorHass, stateObj: HassEntity): ValueParts {
  if (isUnusable(stateObj)) return { value: NO_VALUE, unit: '' };
  const kind = sensorKind(stateObj);
  if (kind === 'timestamp') {
    const d = validDate(stateObj.state);
    return { value: d ? zoneTime(hass, d) : stateText(hass, stateObj), unit: '' };
  }
  if (stateObj.attributes.device_class === 'date') {
    const date = calendarDate(hass, stateObj.state);
    if (date) return { value: date, unit: '' };
  }
  if (typeof hass.formatEntityStateToParts === 'function') {
    const parts = hass.formatEntityStateToParts(stateObj);
    if (Array.isArray(parts) && parts.length) {
      const value = parts.filter((p) => p.type === 'value').map((p) => p.value).join('');
      const unit = parts.filter((p) => p.type === 'unit').map((p) => p.value).join('');
      return { value: isRawEnum(stateObj, value) ? humanize(value) : kind === 'numeric' ? noNegativeZero(value) : value, unit };
    }
  }
  const raw = kind === 'numeric' ? finiteNumber(stateObj.state) : undefined;
  if (raw !== undefined) return { value: formatNumber(hass, stateObj, raw), unit: String(stateObj.attributes.unit_of_measurement ?? '') };
  return { value: stateText(hass, stateObj), unit: '' };
}

/** HA's zone (D-27): `locale.time_zone` `'server'` uses `config.time_zone`; `'local'` or missing is the browser zone. */
export function haZone(hass: SensorHass): string | undefined {
  return hass.locale?.time_zone === 'server' ? hass.config?.time_zone : undefined;
}

/** The hour cycle a locale uses by default, as HA reduces it: 12 hours or 24 hours. */
function localeCycle(locale: string | undefined): 'h12' | 'h23' {
  const cycle = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hourCycle;
  return cycle === 'h11' || cycle === 'h12' ? 'h12' : 'h23';
}

/**
 * HA's hour cycle (frontend `useAmPm`): `time_format` '12' or '24' forces it; 'system' takes the browser's default locale
 * (`undefined`, as HA's `useAmPm`); 'language' or missing takes HA's language.
 */
export function hourCycle(hass: SensorHass): 'h12' | 'h23' {
  const fmt = hass.locale?.time_format;
  if (fmt === '12') return 'h12';
  if (fmt === '24') return 'h23';
  if (fmt === 'system') return localeCycle(undefined);
  return localeCycle(haLanguage(hass));
}

/** The clock time of `date` in HA's zone and language, in HA's hour cycle ("09:57" or "9:57 AM"). */
export function zoneTime(hass: SensorHass, date: Date): string {
  return new Intl.DateTimeFormat(haLanguage(hass), {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: hourCycle(hass),
    timeZone: haZone(hass),
  }).format(date);
}

/**
 * The date and time of a scrub position beyond a 24 hour window, in one Intl format (month short, day, hour, minute)
 * in HA's zone, language and hour cycle (D-27), so the locale orders the parts ("Nov 28, 14:05", "28. Nov., 14:05").
 */
export function zoneDateTime(hass: SensorHass, date: Date): string {
  return new Intl.DateTimeFormat(haLanguage(hass), {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: hourCycle(hass),
    timeZone: haZone(hass),
  }).format(date);
}

/** The calendar day of `date` in HA's zone as `YYYY-MM-DD`. */
function zoneDayKey(hass: SensorHass, date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: haZone(hass) }).format(date);
}

/** Which day word `date` is relative to `now` (default the current time) on HA's calendar; else `'date'`. */
export function zoneDay(hass: SensorHass, date: Date, now: Date = new Date()): 'today' | 'tomorrow' | 'yesterday' | 'date' {
  const day = Date.parse(`${zoneDayKey(hass, date)}T00:00:00Z`);
  const diff = Math.round((day - Date.parse(`${zoneDayKey(hass, now)}T00:00:00Z`)) / 86400000);
  return diff === 0 ? 'today' : diff === 1 ? 'tomorrow' : diff === -1 ? 'yesterday' : 'date';
}

/** The short date of `date` in HA's zone and language ("28 Nov" in en-GB, "Nov 28" in en-US). */
export function zoneDate(hass: SensorHass, date: Date): string {
  return new Intl.DateTimeFormat(haLanguage(hass), { day: 'numeric', month: 'short', timeZone: haZone(hass) }).format(date);
}

/**
 * The subline under the readout. Unavailable and unknown: HA's word from `formatEntityState` (P4-CHO-33).
 * Timestamp sensors: the day key of the value on HA's calendar (the card translates today, tomorrow and yesterday,
 * `text` is empty for them), for `date` the short date as `text` (P4-CHO-15). Other sensors: empty `text` and `time` (and `date` when not today) = when the state last changed (P4-CHO-8 A, P4-CHO-12).
 */
export function sensorSubline(hass: SensorHass, stateObj: HassEntity, now: Date = new Date()): Subline {
  if (isUnusable(stateObj)) {
    const text = hass.formatEntityState?.(stateObj) ?? stateObj.state;
    return { text: text === stateObj.state ? humanize(text) : text };
  }
  if (sensorKind(stateObj) === 'timestamp') {
    const d = validDate(stateObj.state);
    if (!d) return { text: '' };
    const day = zoneDay(hass, d, now);
    return { text: day === 'date' ? zoneDate(hass, d) : '', day };
  }
  const changed = stateObj.last_changed ? validDate(stateObj.last_changed) : undefined;
  if (!changed) return { text: '' };
  const time = zoneTime(hass, changed);
  return zoneDay(hass, changed, now) === 'today' ? { text: '', time } : { text: '', time, date: zoneDate(hass, changed) };
}

/** The decimals of a number string ("15.60" gives 2), 0 for a whole number, undefined for text. */
function decimalsOf(s: string | undefined): number | undefined {
  if (s === undefined || s.trim() === '' || !Number.isFinite(Number(s))) return undefined;
  const dot = s.indexOf('.');
  return dot > -1 ? Math.min(s.length - dot - 1, 20) : 0;
}

/**
 * The display precision of a sensor's line (sensor card and tile sparkline): the registry `display_precision`, else
 * the most decimals among the state and the raw points drawn (SN-4, so a sensor that reports "21.5" now and "21.53"
 * before does not round its own history), else 0.
 */
export function sensorDp(hass: SensorHass, stateObj: HassEntity, points: readonly Pick<SeriesPoint, 's'>[]): number {
  const dp = precisionOf(hass, stateObj);
  if (dp !== undefined) return dp;
  let most: number | undefined = decimalsOf(stateObj.state);
  for (const p of points) {
    const d = decimalsOf(p.s);
    if (d !== undefined && (most === undefined || d > most)) most = d;
  }
  return most ?? 0;
}

/** `v` fixed to `dp` decimals, never "-0.0" (CS-F3). */
const fixed = (v: number, dp: number): string => {
  const text = v.toFixed(dp);
  return Number(text) === 0 ? (0).toFixed(dp) : text;
};

/** A number of the line as the readout shows it (value and unit), rounded to the display precision first. */
export function lineValueParts(hass: SensorHass, stateObj: HassEntity, v: number, dp: number): ValueParts {
  return valueParts(hass, { ...stateObj, state: fixed(v, dp) });
}

/**
 * A number of the line with its unit, as HA formats a state (`hass.formatEntityState(stateObj, value)`); without it the
 * readout parts joined ("14.0 °C", "45%").
 */
export function lineValueText(hass: SensorHass, stateObj: HassEntity, v: number, dp: number): string {
  const own = hass.formatEntityState?.(stateObj, fixed(v, dp));
  if (own) return noNegativeZero(own);
  const p = lineValueParts(hass, stateObj, v, dp);
  return withUnit(hass, p.value, p.unit);
}

/**
 * "in 3 days", "4 days ago", "now", in HA's language with `numeric: 'auto'` (SN-1). The unit follows HA's `selectUnit`
 * (frontend 20261028.6, thresholds second 59, minute 59, hour 22, day 5, week 4, month 11): seconds under a minute,
 * minutes under an hour, hours under 22 h, days under 5, weeks under 4, months under 11, then years; the value is
 * rounded, so a unit is left before it reaches its own limit ("in 60 minutes" never shows).
 */
export function relativeTime(hass: SensorHass, date: Date, now: Date = new Date()): string {
  // Half away from zero, so 90 s ago and in 90 s are both 2 minutes.
  const round = (n: number) => Math.sign(n) * Math.round(Math.abs(n));
  const seconds = round((date.getTime() - now.getTime()) / 1000);
  const days = round(seconds / 86400);
  const months = round(days / 30.44);
  const pick = (): [number, Intl.RelativeTimeFormatUnit] => {
    if (Math.abs(seconds) < 60) return [seconds, 'second'];
    const minutes = round(seconds / 60);
    if (Math.abs(minutes) < 60) return [minutes, 'minute'];
    const hours = round(seconds / 3600);
    if (Math.abs(hours) < 22) return [hours, 'hour'];
    if (Math.abs(days) < 5) return [days, 'day'];
    const weeks = round(days / 7);
    if (Math.abs(weeks) < 4) return [weeks, 'week'];
    if (Math.abs(months) < 11) return [months, 'month'];
    return [round(days / 365.25), 'year'];
  };
  const [value, unit] = pick();
  return new Intl.RelativeTimeFormat(haLanguage(hass), { numeric: 'auto' }).format(value, unit);
}

/** How long a shown relative time stays right: a second under a minute away, else a minute (SN-1). */
export const relativeTimeTick = (date: Date, now: Date = new Date()): number => (Math.abs(date.getTime() - now.getTime()) < 60000 ? 1000 : 60000);

/**
 * Milliseconds from `now` to the next midnight in HA's zone (D-27, SN-2), plus one second so a timer never fires before
 * it. Counted from the zone's clock, so a 23 or 25 hour day fires early or late once; the caller schedules again each time.
 */
export function msUntilZoneMidnight(hass: SensorHass, now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: haZone(hass) }).formatToParts(now);
  const at = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const intoDay = ((at('hour') * 60 + at('minute')) * 60 + at('second')) * 1000 + now.getMilliseconds();
  return 86400000 - intoDay + 1000;
}
