import { describe, expect, it } from 'vitest';
import { CARD_TYPES, CONFIG_VERSION, configVersion } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import {
  defaultConfig,
  isSensorId,
  isSunEntity,
  isWeatherEntity,
  MAX_DAYS,
  MAX_HOURS,
  MAX_RAIN_WINDOW,
  MIN_RAIN_WINDOW,
  normalizeConfig,
  pruneConfig,
  rainOn,
} from '../../../src/cards/weather/config';
import { STEPS } from '../../../src/cards/weather/migrate';

const E = { entity: 'weather.home' };

describe('weather config', () => {
  it('has the documented defaults', () => {
    expect(defaultConfig).toEqual({
      type: CARD_TYPES.weather,
      entity: '',
      show_clock: true,
      show_date: true,
      show_current: true,
      show_rain: true,
      show_hourly: true,
      show_daily: true,
      forecast_hours: 6,
      forecast_days: 7,
      rain_window: 60,
      sun_entity: 'sun.sun',
      look: { glass: 'theme', blur: 30, motion: 'rich' },
      config_version: 2,
    });
    expect([MAX_HOURS, MAX_DAYS, MIN_RAIN_WINDOW, MAX_RAIN_WINDOW]).toEqual([12, 10, 5, 120]);
  });

  it('entity id checks', () => {
    expect([isWeatherEntity('weather.home'), isWeatherEntity('weather.'), isWeatherEntity('sensor.home'), isWeatherEntity('weather.Home'), isWeatherEntity(1)]).toEqual([true, false, false, false, false]);
    expect([isSunEntity('sun.sun'), isSunEntity('sensor.sun'), isSunEntity('sun.sun x')]).toEqual([true, false, false]);
    expect([isSensorId('sensor.rain'), isSensorId('weather.rain'), isSensorId(' sensor.rain'), isSensorId(undefined)]).toEqual([true, false, false, false]);
  });

  it('fills every default and stamps the version', () => {
    expect(normalizeConfig(E)).toEqual({
      type: CARD_TYPES.weather,
      entity: 'weather.home',
      name: undefined,
      show_clock: true,
      show_date: true,
      show_current: true,
      show_rain: true,
      show_hourly: true,
      show_daily: true,
      forecast_hours: 6,
      forecast_days: 7,
      sun_entity: 'sun.sun',
      temperature_entity: undefined,
      rain_entity: undefined,
      rain_rate_entity: undefined,
      rain_window: 60,
      look: { glass: 'theme', blur: 30, motion: 'rich' },
      config_version: 2,
    });
  });

  it('keeps valid values', () => {
    const cfg = normalizeConfig({
      ...E,
      name: 'Garden',
      show_clock: false,
      show_date: false,
      show_current: false,
      show_rain: false,
      show_hourly: false,
      show_daily: true,
      forecast_hours: 12,
      forecast_days: 3,
      sun_entity: 'sun.other',
      temperature_entity: 'sensor.outside',
      rain_entity: 'sensor.rain_total',
      rain_rate_entity: 'sensor.rain_rate',
      rain_window: 120,
      tap_action: { action: 'none' },
      hold_action: 'more-info',
      look: { glass: 'light', blur: 12, motion: 'minimal' },
      config_version: 2,
    });
    expect(cfg).toMatchObject({
      name: 'Garden',
      show_clock: false,
      show_date: false,
      show_current: false,
      show_rain: false,
      show_hourly: false,
      show_daily: true,
      forecast_hours: 12,
      forecast_days: 3,
      sun_entity: 'sun.other',
      temperature_entity: 'sensor.outside',
      rain_entity: 'sensor.rain_total',
      rain_rate_entity: 'sensor.rain_rate',
      rain_window: 120,
      tap_action: { action: 'none' },
      hold_action: 'more-info',
      look: { glass: 'light', blur: 12, motion: 'minimal' },
    });
  });

  it('drops a tap_action or hold_action that is not an action', () => {
    const cfg = normalizeConfig({ entity: 'weather.home', tap_action: 'fly', hold_action: 5 });
    expect(cfg).not.toHaveProperty('tap_action');
    expect(cfg).not.toHaveProperty('hold_action');
    expect(normalizeConfig({ entity: 'weather.home', hold_action: { action: 'url', url_path: 'https://x.test' } }).hold_action).toEqual({ action: 'url', url_path: 'https://x.test' });
  });

  it('falls back to the default for anything invalid', () => {
    const cfg = normalizeConfig({
      entity: 'light.a',
      name: '  ',
      show_clock: 'no',
      show_date: 0,
      show_current: 'yes',
      show_rain: 1,
      show_hourly: null,
      show_daily: 'false',
      forecast_hours: 'many',
      forecast_days: null,
      sun_entity: 'binary_sensor.day',
      temperature_entity: 'weather.home',
      rain_entity: 42,
      rain_rate_entity: 'sensor.Rain',
      rain_window: 'soon',
      look: { glass: 'pink', blur: -1, motion: 'fast' },
      config_version: 2,
    });
    expect(cfg).toMatchObject({
      entity: '',
      name: undefined,
      show_clock: true,
      show_date: true,
      show_current: true,
      show_rain: true,
      show_hourly: true,
      show_daily: true,
      forecast_hours: 6,
      forecast_days: 7,
      sun_entity: 'sun.sun',
      temperature_entity: undefined,
      rain_entity: undefined,
      rain_rate_entity: undefined,
      rain_window: 60,
      look: { glass: 'theme', blur: 30, motion: 'rich' },
    });
  });

  it('rounds and caps the counts at 1 to 12 and 1 to 10; below 1 is the default (config_version 2); numeric strings count', () => {
    const n = (forecast_hours: unknown, forecast_days: unknown) => {
      const c = normalizeConfig({ ...E, forecast_hours, forecast_days, config_version: 2 });
      return [c.forecast_hours, c.forecast_days];
    };
    expect(n(0, 0)).toEqual([6, 7]);
    expect(n(1, 1)).toEqual([1, 1]);
    expect(n(20, 20)).toEqual([12, 10]);
    expect(n(12, 10)).toEqual([12, 10]);
    expect(n(13, 11)).toEqual([12, 10]);
    expect(n(4.6, 2.4)).toEqual([5, 2]);
    expect(n('8', '5')).toEqual([8, 5]);
    expect(n(-3, '-2')).toEqual([6, 7]);
    expect(n(Infinity, NaN)).toEqual([6, 7]);
    expect(n(0.4, 0.5)).toEqual([6, 1]);
    expect(n(1.4, '0')).toEqual([1, 7]);
  });

  it('rain_window: whole minutes kept within 5 to 120; anything else 60', () => {
    const w = (rain_window: unknown) => normalizeConfig({ ...E, rain_window, config_version: 2 }).rain_window;
    expect([w(45), w(5), w(120), w(4), w(121), w(0), w(500), w(44.5), w(44.4), w('90'), w('x'), w(null), w(Infinity)]).toEqual([45, 5, 120, 5, 120, 5, 120, 45, 44, 90, 60, 60, 60]);
  });

  it('version 2: a pasted precipitation_entity is the rain_entity when that is absent; view is ignored', () => {
    const v2 = { ...E, config_version: 2 };
    const pasted = normalizeConfig({ ...v2, precipitation_entity: 'sensor.rain', view: 'hourly' });
    expect(pasted.rain_entity).toBe('sensor.rain');
    expect(pasted).not.toHaveProperty('precipitation_entity');
    expect(pasted).not.toHaveProperty('view');
    expect([pasted.show_hourly, pasted.show_daily]).toEqual([true, true]);
    expect(normalizeConfig({ ...v2, precipitation_entity: 'sensor.old', rain_entity: 'sensor.new' }).rain_entity).toBe('sensor.new');
    // An invalid rain_entity is not replaced by the old option.
    expect(normalizeConfig({ ...v2, precipitation_entity: 'sensor.old', rain_entity: 'light.x' }).rain_entity).toBeUndefined();
    expect(normalizeConfig({ ...v2, precipitation_entity: 42 }).rain_entity).toBeUndefined();
    expect(pruneConfig(normalizeConfig({ ...v2, precipitation_entity: 'sensor.rain' }))).toEqual({ type: CARD_TYPES.weather, entity: 'weather.home', rain_entity: 'sensor.rain', config_version: 2 });
  });

  it('rain is on with the switch and a rain entity', () => {
    expect(rainOn(normalizeConfig({ ...E, rain_entity: 'sensor.rain' }))).toBe(true);
    expect(rainOn(normalizeConfig({ ...E, rain_entity: 'sensor.rain', show_rain: false }))).toBe(false);
    expect(rainOn(normalizeConfig(E))).toBe(false);
  });

  it('everything off: the conditions come back on, no error (the Weather board)', () => {
    const off = { ...E, show_clock: false, show_current: false, show_rain: false, show_hourly: false, show_daily: false, config_version: 2 };
    expect(normalizeConfig(off).show_current).toBe(true);
    // Rain without a rain entity is not on: still forced.
    expect(normalizeConfig({ ...off, show_rain: true }).show_current).toBe(true);
    // Any one part on keeps the conditions off.
    expect(normalizeConfig({ ...off, show_clock: true }).show_current).toBe(false);
    expect(normalizeConfig({ ...off, show_rain: true, rain_entity: 'sensor.rain' }).show_current).toBe(false);
    expect(normalizeConfig({ ...off, show_hourly: true }).show_current).toBe(false);
    expect(normalizeConfig({ ...off, show_daily: true }).show_current).toBe(false);
    // The date alone does not count (it needs the clock).
    expect(normalizeConfig({ ...off, show_date: true }).show_current).toBe(true);
  });

  it('a numeric string blur counts; unknown keys and a newer version are kept', () => {
    const cfg = normalizeConfig({ ...E, look: { blur: '12', future: 1 }, extra: 'x', view: 'daily', config_version: 6 });
    expect(cfg.look).toEqual({ glass: 'theme', blur: 12, motion: 'rich', future: 1 });
    expect((cfg as unknown as Record<string, unknown>).extra).toBe('x');
    expect(cfg.config_version).toBe(6);
    // The retired 1.0 view is dropped at any version, never read.
    expect(cfg).not.toHaveProperty('view');
    expect(cfg.show_hourly).toBe(true);
  });

  it('prunes to what differs from the default; a 1.0 config comes out as its 2 equivalent', () => {
    expect(pruneConfig(normalizeConfig(E))).toEqual({ type: CARD_TYPES.weather, entity: 'weather.home', config_version: 2 });
    expect(pruneConfig(normalizeConfig({ ...E, forecast_hours: 0, view: 'hourly', precipitation_entity: 'sensor.rain', sun_entity: 'sun.sun', look: { glass: 'dark' } }))).toEqual({
      type: CARD_TYPES.weather,
      entity: 'weather.home',
      show_hourly: false,
      show_daily: false,
      rain_entity: 'sensor.rain',
      look: { glass: 'dark' },
      config_version: 2,
    });
    expect(pruneConfig(normalizeConfig({ ...E, rain_window: 60, forecast_hours: 6, show_rain: true, config_version: 2 }))).toEqual({ type: CARD_TYPES.weather, entity: 'weather.home', config_version: 2 });
  });

  it('per-card version: weather is at 2, every other card at CONFIG_VERSION', () => {
    expect(configVersion(CARD_TYPES.weather)).toBe(2);
    expect(CONFIG_VERSION).toBe(1);
    for (const [key, type] of Object.entries(CARD_TYPES)) if (key !== 'weather') expect(configVersion(type), key).toBe(1);
    expect([configVersion('custom:other'), configVersion(undefined)]).toEqual([1, 1]);
  });

  it('migrates 0 -> 1 -> 2 through its own steps', () => {
    expect(Object.keys(STEPS)).toEqual(['0', '1']);
    expect(STEPS[0]({ a: 1 })).toEqual({ a: 1, config_version: 1 });
    expect(migrateConfig({ type: CARD_TYPES.weather, ...E })).toEqual({ type: CARD_TYPES.weather, ...E, config_version: 2 });
    expect(migrateConfig({ type: CARD_TYPES.weather, ...E, config_version: 1 })).toEqual({ type: CARD_TYPES.weather, ...E, config_version: 2 });
    expect(normalizeConfig({ ...E, config_version: 1 }).config_version).toBe(2);
    expect(normalizeConfig(E).config_version).toBe(2);
    // Another card stays at 1.
    expect(migrateConfig({ type: CARD_TYPES.light, entity: 'light.a' })).toEqual({ type: CARD_TYPES.light, entity: 'light.a', config_version: 1 });
  });
});
