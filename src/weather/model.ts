import type { HassEntity } from '@decibel95/liquid-core';
import type { LhIconKey } from '../icons';
import { noNegativeZero } from '../sensors/format';

/**
 * The weather card model (P7-ICO-1 to 7, P7-TOK-9, P7-CHO-13): the condition and its icon by day and night, the
 * forecast types an entity offers, and the number, day and date formatting the card shows. Pure: no hass, no clock;
 * the caller passes the language, the zone and the time.
 */

/** HA's weather conditions (the weather entity docs, 15 conditions). */
export const CONDITIONS = [
  'clear-night',
  'cloudy',
  'exceptional',
  'fog',
  'hail',
  'lightning',
  'lightning-rainy',
  'partlycloudy',
  'pouring',
  'rainy',
  'snowy',
  'snowy-rainy',
  'sunny',
  'windy',
  'windy-variant',
] as const;
export type WeatherCondition = (typeof CONDITIONS)[number];

/** The condition map of the Additions board: 15 conditions, 11 icons. partlycloudy turns cloudMoon at night. */
const ICON: Readonly<Record<WeatherCondition, LhIconKey>> = {
  'clear-night': 'moon',
  cloudy: 'cloud',
  exceptional: 'alert',
  fog: 'cloudFog',
  hail: 'cloudSnow',
  lightning: 'cloudLightning',
  'lightning-rainy': 'cloudLightning',
  partlycloudy: 'cloudSun',
  pouring: 'cloudRain',
  rainy: 'cloudRain',
  snowy: 'cloudSnow',
  'snowy-rainy': 'cloudSnow',
  sunny: 'sun',
  windy: 'wind',
  'windy-variant': 'wind',
};

/** Is `c` one of HA's weather conditions? */
export const isCondition = (c: unknown): c is WeatherCondition => typeof c === 'string' && (CONDITIONS as readonly string[]).includes(c);

/** The icon of a condition: partlycloudy is cloudMoon at night; an unknown condition draws the cloud (the gate 2 prototype). */
export function conditionIcon(condition: unknown, night: boolean): LhIconKey {
  if (!isCondition(condition)) return 'cloud';
  if (condition === 'partlycloudy' && night) return 'cloudMoon';
  return ICON[condition];
}

/** HA's translation key of a condition word (the weather entity component state). */
export const conditionKey = (condition: string): string => `component.weather.entity_component._.state.${condition}`;

/** A weather entity without a usable state: unavailable, unknown or no state object. */
export const weatherUnavailable = (stateObj: HassEntity | undefined): boolean => !stateObj || stateObj.state === 'unavailable' || stateObj.state === 'unknown';

// ---- Day and night --------------------------------------------------------------------------------------------

/** The part of sun.sun the card reads: its state and the next rising and setting (ISO strings). */
export type SunState = Pick<HassEntity, 'state' | 'attributes'> | undefined;

/** Night now: sun.sun below the horizon. Without a sun entity it is day. */
export const isNight = (sun: SunState): boolean => sun?.state === 'below_horizon';

const parseTime = (v: unknown): number | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : undefined;
};

/**
 * Night at time `t` from sun.sun at `now`: the state now, then each of next_rising (day after it) and next_setting
 * (night after it) that lies between now and `t`, in time order. Good for the next 24 hours, the hourly strip's range.
 * A time before now, or a sun without the attributes, keeps the state now; without a sun entity it is day.
 */
export function nightAt(t: number, sun: SunState, now: number): boolean {
  if (!sun) return false;
  let night = isNight(sun);
  const rise = parseTime(sun.attributes?.next_rising);
  const set = parseTime(sun.attributes?.next_setting);
  const events: [number, boolean][] = [];
  if (rise !== undefined && rise > now && rise <= t) events.push([rise, false]);
  if (set !== undefined && set > now && set <= t) events.push([set, true]);
  events.sort((a, b) => a[0] - b[0]);
  for (const [, n] of events) night = n;
  return night;
}

// ---- Forecast types ----------------------------------------------------------------------------------------

/** HA's WeatherEntityFeature bits. */
export const FORECAST_DAILY = 1;
export const FORECAST_HOURLY = 2;
export const FORECAST_TWICE_DAILY = 4;

export type ForecastType = 'hourly' | 'daily' | 'twice_daily';

/** Which subscriptions a card needs: the hourly strip's type and the daily rows' type, each undefined when not drawn. */
export interface ForecastPlan {
  /** The strip is wanted (show_hourly). */
  hourlyWanted: boolean;
  /** The rows are wanted (show_daily). */
  dailyWanted: boolean;
  /** 'hourly' when wanted and offered. */
  hourly?: 'hourly';
  /** 'daily' when offered, else 'twice_daily' when offered (merged into days), when wanted. */
  daily?: 'daily' | 'twice_daily';
}

/** The supported_features number of an entity; anything that is not a whole number is 0. */
export const featuresOf = (stateObj: HassEntity | undefined): number => {
  const f = stateObj?.attributes?.supported_features;
  return typeof f === 'number' && Number.isInteger(f) && f > 0 ? f : 0;
};

/** The forecast types to subscribe to for the switches and the entity's features (no polling, no forecast attribute). */
export function forecastPlan(features: number, hourlyWanted: boolean, dailyWanted: boolean): ForecastPlan {
  const plan: ForecastPlan = { hourlyWanted, dailyWanted };
  if (hourlyWanted && (features & FORECAST_HOURLY) !== 0) plan.hourly = 'hourly';
  if (dailyWanted) {
    if ((features & FORECAST_DAILY) !== 0) plan.daily = 'daily';
    else if ((features & FORECAST_TWICE_DAILY) !== 0) plan.daily = 'twice_daily';
  }
  return plan;
}

/** The types of a plan, hourly first: what the card subscribes to. */
export const planTypes = (plan: ForecastPlan): ForecastType[] => [plan.hourly, plan.daily].filter((x): x is ForecastType => x !== undefined);

/**
 * How one forecast section stands: `off` not wanted, `unsupported` wanted but the entity offers no type for it,
 * `loading` subscribed with no answer yet, `missing` the subscription failed or sent no entries, `ok` entries to draw.
 */
export type SectionStatus = 'off' | 'unsupported' | 'loading' | 'missing' | 'ok';

/** The status of a section from what is wanted, the type subscribed and what arrived (undefined: nothing yet, null: failed). */
export function sectionStatus(wanted: boolean, type: ForecastType | undefined, data: readonly unknown[] | null | undefined): SectionStatus {
  if (!wanted) return 'off';
  if (!type) return 'unsupported';
  if (data === undefined) return 'loading';
  return data && data.length > 0 ? 'ok' : 'missing';
}

/**
 * The "Forecast unavailable" row (Weather board): a wanted section whose subscription sent nothing, or every wanted
 * section unsupported by the entity. A section the entity does not offer next to one it does is left out quietly.
 */
export function forecastMissing(hourly: SectionStatus, daily: SectionStatus): boolean {
  if (hourly === 'missing' || daily === 'missing') return true;
  const wanted = [hourly, daily].filter((s) => s !== 'off');
  return wanted.length > 0 && wanted.every((s) => s === 'unsupported');
}

// ---- Numbers and times -----------------------------------------------------------------------------------------

/**
 * A config number: a finite number, or a plain numeric string of 0 or more ("12", "1.5", " 3 "); anything else
 * (a sign, "1e3", text) is NaN. The one parser of the weather options (counts, rain_window) and the 1 to 2 migration.
 */
export function strictNumber(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'string' && /^\s*\d+(?:\.\d+)?\s*$/.test(v)) return Number(v);
  return NaN;
}

/** A finite number from a number or a numeric string; anything else is undefined. */
export function finite(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/**
 * A temperature as the card shows it: the number in the locale with at most `digits` decimals and a degree sign
 * ("7.2°", "-3°", "7,2°"); never "-0°".
 */
export function formatTemp(value: number, locale: string | string[] | undefined, digits: number): string {
  const text = new Intl.NumberFormat(locale, { maximumFractionDigits: digits, useGrouping: false }).format(value);
  return `${noNegativeZero(text)}°`;
}

/** A chance of precipitation as the card shows it: whole percent ("80%"), only above 0 (a dry hour shows nothing). */
export function formatChance(value: number | undefined, locale: string | string[] | undefined): string {
  if (value === undefined || !(value > 0)) return '';
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(Math.min(100, Math.round(value)) / 100);
}

/** The calendar day of `t` in `zone` (undefined: the browser zone) as `YYYY-MM-DD`. */
export function dayKey(t: number, zone: string | undefined): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone }).format(t);
}

/** The short weekday of `t` in `lang` and `zone` ("Wed", "wo"). */
export function weekdayShort(t: number, lang: string, zone: string | undefined): string {
  return new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: zone }).format(t);
}

/** The date line under the clock: weekday, day and month in `lang` and `zone` ("Tuesday 15 December"). */
export function longDate(t: number, lang: string, zone: string | undefined): string {
  return new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone }).format(t);
}

/** Milliseconds from `now` to the start of the next minute (the clock tick), at least 1. */
export const msToNextMinute = (now: number): number => 60000 - (((now % 60000) + 60000) % 60000);
