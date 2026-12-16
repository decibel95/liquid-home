import { describe, expect, it } from 'vitest';
import {
  CONDITIONS,
  conditionIcon,
  conditionKey,
  dayKey,
  featuresOf,
  finite,
  FORECAST_DAILY,
  FORECAST_HOURLY,
  FORECAST_TWICE_DAILY,
  forecastMissing,
  forecastPlan,
  strictNumber,
  formatChance,
  formatTemp,
  isCondition,
  isNight,
  longDate,
  msToNextMinute,
  nightAt,
  planTypes,
  sectionStatus,
  weatherUnavailable,
  weekdayShort,
} from '../../src/weather/model';

const entity = (state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: 'weather.home', state, attributes }) as never;
const H = 3600000;
const T0 = Date.parse('2026-12-15T14:32:00Z');

describe('condition map (Additions board, P7-ICO-1 to 7)', () => {
  it('maps every HA condition by day', () => {
    const day = Object.fromEntries(CONDITIONS.map((c) => [c, conditionIcon(c, false)]));
    expect(day).toEqual({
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
    });
  });

  it('at night only partlycloudy changes (cloudMoon); sunny stays sun', () => {
    const changed = CONDITIONS.filter((c) => conditionIcon(c, true) !== conditionIcon(c, false));
    expect(changed).toEqual(['partlycloudy']);
    expect(conditionIcon('partlycloudy', true)).toBe('cloudMoon');
    expect(conditionIcon('sunny', true)).toBe('sun');
  });

  it('an unknown or missing condition draws the cloud', () => {
    expect(conditionIcon('drizzle', false)).toBe('cloud');
    expect(conditionIcon(undefined, true)).toBe('cloud');
    expect(conditionIcon(42, false)).toBe('cloud');
  });

  it('knows exactly the 15 conditions', () => {
    expect(CONDITIONS).toHaveLength(15);
    expect(isCondition('rainy')).toBe(true);
    expect(isCondition('Rainy')).toBe(false);
    expect(isCondition('unavailable')).toBe(false);
    expect(isCondition(undefined)).toBe(false);
  });

  it('builds the HA translation key of a condition', () => {
    expect(conditionKey('clear-night')).toBe('component.weather.entity_component._.state.clear-night');
  });

  it('an entity is unavailable when missing, unavailable or unknown', () => {
    expect(weatherUnavailable(undefined)).toBe(true);
    expect(weatherUnavailable(entity('unavailable'))).toBe(true);
    expect(weatherUnavailable(entity('unknown'))).toBe(true);
    expect(weatherUnavailable(entity('cloudy'))).toBe(false);
  });
});

describe('day and night', () => {
  const sun = (state: string, rise?: string, set?: string) => ({ state, attributes: { next_rising: rise, next_setting: set } });

  it('isNight is sun.sun below the horizon; no sun is day', () => {
    expect(isNight(sun('below_horizon'))).toBe(true);
    expect(isNight(sun('above_horizon'))).toBe(false);
    expect(isNight(undefined)).toBe(false);
  });

  it('nightAt walks the next setting and rising from now', () => {
    // Day now, sets at 16:00, rises at 08:00 the next day.
    const s = sun('above_horizon', '2026-12-16T08:00:00Z', '2026-12-15T16:00:00Z');
    expect(nightAt(Date.parse('2026-12-15T15:00:00Z'), s, T0)).toBe(false);
    expect(nightAt(Date.parse('2026-12-15T16:00:00Z'), s, T0)).toBe(true);
    expect(nightAt(Date.parse('2026-12-15T15:59:59Z'), s, T0)).toBe(false);
    expect(nightAt(Date.parse('2026-12-16T02:00:00Z'), s, T0)).toBe(true);
    expect(nightAt(Date.parse('2026-12-16T08:00:00Z'), s, T0)).toBe(false);
    expect(nightAt(Date.parse('2026-12-16T09:00:00Z'), s, T0)).toBe(false);
  });

  it('nightAt from a night: day after the rising, night again after the setting', () => {
    const s = sun('below_horizon', '2026-12-15T16:00:00Z', '2026-12-15T20:00:00Z');
    expect(nightAt(Date.parse('2026-12-15T15:00:00Z'), s, T0)).toBe(true);
    expect(nightAt(Date.parse('2026-12-15T17:00:00Z'), s, T0)).toBe(false);
    expect(nightAt(Date.parse('2026-12-15T21:00:00Z'), s, T0)).toBe(true);
  });

  it('nightAt ignores events at or before now and unparseable times', () => {
    expect(nightAt(T0 + 5 * H, sun('above_horizon', 'soon', 42 as never), T0)).toBe(false);
    expect(nightAt(T0 + 5 * H, sun('below_horizon', new Date(T0).toISOString()), T0)).toBe(true);
    expect(nightAt(T0 + 5 * H, sun('above_horizon', undefined, new Date(T0 - H).toISOString()), T0)).toBe(false);
    expect(nightAt(T0 + 5 * H, undefined, T0)).toBe(false);
    expect(nightAt(T0 + H, { state: 'below_horizon', attributes: undefined } as never, T0)).toBe(true);
  });
});

describe('forecast types (WeatherEntityFeature 1, 2, 4)', () => {
  it('has HA feature bits', () => {
    expect([FORECAST_DAILY, FORECAST_HOURLY, FORECAST_TWICE_DAILY]).toEqual([1, 2, 4]);
  });

  it('featuresOf reads a positive whole number only', () => {
    expect(featuresOf(entity('cloudy', { supported_features: 3 }))).toBe(3);
    expect(featuresOf(entity('cloudy', { supported_features: 0 }))).toBe(0);
    expect(featuresOf(entity('cloudy', { supported_features: -1 }))).toBe(0);
    expect(featuresOf(entity('cloudy', { supported_features: 1.5 }))).toBe(0);
    expect(featuresOf(entity('cloudy', { supported_features: '3' }))).toBe(0);
    expect(featuresOf(undefined)).toBe(0);
  });

  it('both switches on: hourly and daily when offered', () => {
    expect(forecastPlan(3, true, true)).toEqual({ hourlyWanted: true, dailyWanted: true, hourly: 'hourly', daily: 'daily' });
    expect(planTypes(forecastPlan(3, true, true))).toEqual(['hourly', 'daily']);
  });

  it('daily falls back to twice_daily; daily wins when both are offered', () => {
    expect(forecastPlan(4, false, true)).toEqual({ hourlyWanted: false, dailyWanted: true, daily: 'twice_daily' });
    expect(forecastPlan(5, false, true).daily).toBe('daily');
    expect(forecastPlan(7, true, true)).toEqual({ hourlyWanted: true, dailyWanted: true, hourly: 'hourly', daily: 'daily' });
  });

  it('a switch that is off leaves its type out', () => {
    expect(forecastPlan(7, true, false)).toEqual({ hourlyWanted: true, dailyWanted: false, hourly: 'hourly' });
    expect(forecastPlan(7, false, true)).toEqual({ hourlyWanted: false, dailyWanted: true, daily: 'daily' });
    expect(planTypes(forecastPlan(7, false, false))).toEqual([]);
  });

  it('an entity without the bit is wanted but unsupported', () => {
    expect(forecastPlan(1, true, true)).toEqual({ hourlyWanted: true, dailyWanted: true, daily: 'daily' });
    expect(forecastPlan(2, true, true)).toEqual({ hourlyWanted: true, dailyWanted: true, hourly: 'hourly' });
    expect(forecastPlan(0, true, true)).toEqual({ hourlyWanted: true, dailyWanted: true });
    expect(planTypes(forecastPlan(4, true, true))).toEqual(['twice_daily']);
  });

  it('strictNumber: a finite number or a plain numeric string of 0 or more; anything else NaN', () => {
    expect([strictNumber(3), strictNumber(-2.5), strictNumber(0), strictNumber('12'), strictNumber(' 1.5 '), strictNumber('0')]).toEqual([3, -2.5, 0, 12, 1.5, 0]);
    for (const v of [Infinity, NaN, '-1', '1e3', '1.', '.5', '', ' ', 'x', '1 2', null, undefined, {}, true]) expect(strictNumber(v), String(v)).toBeNaN();
  });

  it('sectionStatus', () => {
    expect(sectionStatus(false, 'hourly', [{}])).toBe('off');
    expect(sectionStatus(true, undefined, [{}])).toBe('unsupported');
    expect(sectionStatus(true, 'daily', undefined)).toBe('loading');
    expect(sectionStatus(true, 'daily', null)).toBe('missing');
    expect(sectionStatus(true, 'daily', [])).toBe('missing');
    expect(sectionStatus(true, 'daily', [{}])).toBe('ok');
  });

  it('forecastMissing: a missing section, or every wanted section unsupported', () => {
    expect(forecastMissing('missing', 'ok')).toBe(true);
    expect(forecastMissing('ok', 'missing')).toBe(true);
    expect(forecastMissing('unsupported', 'unsupported')).toBe(true);
    expect(forecastMissing('unsupported', 'off')).toBe(true);
    expect(forecastMissing('off', 'unsupported')).toBe(true);
    expect(forecastMissing('unsupported', 'ok')).toBe(false);
    expect(forecastMissing('ok', 'unsupported')).toBe(false);
    expect(forecastMissing('unsupported', 'loading')).toBe(false);
    expect(forecastMissing('loading', 'loading')).toBe(false);
    expect(forecastMissing('off', 'off')).toBe(false);
    expect(forecastMissing('ok', 'ok')).toBe(false);
  });
});

describe('numbers', () => {
  it('finite reads numbers and numeric strings', () => {
    expect(finite(7.2)).toBe(7.2);
    expect(finite('-3.5')).toBe(-3.5);
    expect(finite(' 4 ')).toBe(4);
    expect(finite('')).toBeUndefined();
    expect(finite('  ')).toBeUndefined();
    expect(finite('warm')).toBeUndefined();
    expect(finite(NaN)).toBeUndefined();
    expect(finite(Infinity)).toBeUndefined();
    expect(finite(null)).toBeUndefined();
    expect(finite(undefined)).toBeUndefined();
  });

  it('formatTemp: locale decimals, degree sign, no -0', () => {
    expect(formatTemp(7.2, 'en', 1)).toBe('7.2°');
    expect(formatTemp(7.25, 'en', 1)).toBe('7.3°');
    expect(formatTemp(7, 'en', 1)).toBe('7°');
    expect(formatTemp(7.2, 'nl', 1)).toBe('7,2°');
    expect(formatTemp(7.6, 'en', 0)).toBe('8°');
    expect(formatTemp(-3, 'en', 0)).toBe('-3°');
    expect(formatTemp(-0.2, 'en', 0)).toBe('0°');
    expect(formatTemp(1234.5, 'en', 1)).toBe('1234.5°');
  });

  it('formatChance: whole percent above 0, capped at 100', () => {
    expect(formatChance(80, 'en')).toBe('80%');
    expect(formatChance(12.6, 'en')).toBe('13%');
    expect(formatChance(130, 'en')).toBe('100%');
    expect(formatChance(0.4, 'en')).toBe('0%');
    expect(formatChance(0, 'en')).toBe('');
    expect(formatChance(-5, 'en')).toBe('');
    expect(formatChance(undefined, 'en')).toBe('');
    expect(formatChance(NaN, 'en')).toBe('');
    expect(formatChance(80, 'fr')).toBe('80 %');
  });
});

describe('days and times', () => {
  it('dayKey is the calendar day in the zone', () => {
    const late = Date.parse('2026-12-15T23:30:00Z');
    expect(dayKey(late, 'UTC')).toBe('2026-12-15');
    expect(dayKey(late, 'Europe/Amsterdam')).toBe('2026-12-16');
    expect(dayKey(late, 'America/New_York')).toBe('2026-12-15');
  });

  it('weekdayShort and longDate follow the language and zone', () => {
    const late = Date.parse('2026-12-15T23:30:00Z');
    expect(weekdayShort(late, 'en', 'UTC')).toBe('Tue');
    expect(weekdayShort(late, 'en', 'Europe/Amsterdam')).toBe('Wed');
    expect(weekdayShort(late, 'nl', 'Europe/Amsterdam')).toBe('wo');
    expect(longDate(late, 'en-GB', 'UTC')).toBe('Tuesday 15 December');
    expect(longDate(late, 'en-GB', 'Europe/Amsterdam')).toBe('Wednesday 16 December');
    expect(longDate(late, 'nl', 'UTC')).toBe('dinsdag 15 december');
  });

  it('msToNextMinute counts to the start of the next minute', () => {
    expect(msToNextMinute(Date.parse('2026-12-15T14:32:00.000Z'))).toBe(60000);
    expect(msToNextMinute(Date.parse('2026-12-15T14:32:59.000Z'))).toBe(1000);
    expect(msToNextMinute(Date.parse('2026-12-15T14:32:15.250Z'))).toBe(44750);
    expect(msToNextMinute(-1000)).toBe(1000);
  });
});
