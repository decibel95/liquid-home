import { describe, expect, it } from 'vitest';
import { CARD_TYPES } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import { defaultConfig, isSensorId, isSunEntity, isWeatherEntity, MAX_DAYS, MAX_HOURS, normalizeConfig, pruneConfig, VIEWS } from '../../../src/cards/weather/config';
import { STEPS } from '../../../src/cards/weather/migrate';

const E = { entity: 'weather.home' };

describe('weather config', () => {
  it('has the documented defaults', () => {
    expect(defaultConfig).toEqual({
      type: CARD_TYPES.weather,
      entity: '',
      show_clock: true,
      show_date: true,
      view: 'both',
      forecast_hours: 6,
      forecast_days: 7,
      sun_entity: 'sun.sun',
      look: { glass: 'theme', blur: 30, motion: 'rich' },
      config_version: 1,
    });
    expect([VIEWS, MAX_HOURS, MAX_DAYS]).toEqual([['both', 'hourly', 'daily'], 12, 10]);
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
      view: 'both',
      forecast_hours: 6,
      forecast_days: 7,
      sun_entity: 'sun.sun',
      temperature_entity: undefined,
      precipitation_entity: undefined,
      look: { glass: 'theme', blur: 30, motion: 'rich' },
      config_version: 1,
    });
  });

  it('keeps valid values', () => {
    const cfg = normalizeConfig({
      ...E,
      name: 'Garden',
      show_clock: false,
      show_date: false,
      view: 'daily',
      forecast_hours: 12,
      forecast_days: 3,
      sun_entity: 'sun.other',
      temperature_entity: 'sensor.outside',
      precipitation_entity: 'sensor.rain_forecast',
      tap_action: { action: 'none' },
      hold_action: 'more-info',
      look: { glass: 'light', blur: 12, motion: 'minimal' },
    });
    expect(cfg).toMatchObject({
      name: 'Garden',
      show_clock: false,
      show_date: false,
      view: 'daily',
      forecast_hours: 12,
      forecast_days: 3,
      sun_entity: 'sun.other',
      temperature_entity: 'sensor.outside',
      precipitation_entity: 'sensor.rain_forecast',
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
      view: 'weekly',
      forecast_hours: 'many',
      forecast_days: null,
      sun_entity: 'binary_sensor.day',
      temperature_entity: 'weather.home',
      precipitation_entity: 42,
      look: { glass: 'pink', blur: -1, motion: 'fast' },
    });
    expect(cfg).toMatchObject({
      entity: '',
      name: undefined,
      show_clock: true,
      show_date: true,
      view: 'both',
      forecast_hours: 6,
      forecast_days: 7,
      sun_entity: 'sun.sun',
      temperature_entity: undefined,
      precipitation_entity: undefined,
      look: { glass: 'theme', blur: 30, motion: 'rich' },
    });
  });

  it('rounds and caps the counts, a negative is the default; numeric strings count', () => {
    const n = (forecast_hours: unknown, forecast_days: unknown) => {
      const c = normalizeConfig({ ...E, forecast_hours, forecast_days });
      return [c.forecast_hours, c.forecast_days];
    };
    expect(n(0, 0)).toEqual([0, 0]);
    expect(n(20, 20)).toEqual([12, 10]);
    expect(n(12, 10)).toEqual([12, 10]);
    expect(n(4.6, 2.4)).toEqual([5, 2]);
    expect(n('8', '5')).toEqual([8, 5]);
    expect(n(-3, '-2')).toEqual([6, 7]);
    expect(n(Infinity, NaN)).toEqual([6, 7]);
    expect(n(-0.4, 0.5)).toEqual([6, 1]);
    expect(n(0.4, '0')).toEqual([0, 0]);
  });

  it('a numeric string blur counts; unknown keys and a newer version are kept', () => {
    const cfg = normalizeConfig({ ...E, look: { blur: '12', future: 1 }, extra: 'x', config_version: 6 });
    expect(cfg.look).toEqual({ glass: 'theme', blur: 12, motion: 'rich', future: 1 });
    expect((cfg as unknown as Record<string, unknown>).extra).toBe('x');
    expect(cfg.config_version).toBe(6);
  });

  it('prunes to what differs from the default', () => {
    expect(pruneConfig(normalizeConfig(E))).toEqual({ type: CARD_TYPES.weather, entity: 'weather.home', config_version: 1 });
    expect(pruneConfig(normalizeConfig({ ...E, forecast_hours: 0, view: 'hourly', precipitation_entity: 'sensor.rain', sun_entity: 'sun.sun', look: { glass: 'dark' } }))).toEqual({
      type: CARD_TYPES.weather,
      entity: 'weather.home',
      view: 'hourly',
      forecast_hours: 0,
      precipitation_entity: 'sensor.rain',
      look: { glass: 'dark' },
      config_version: 1,
    });
  });

  it('migrates by stamping config_version 1 (the first schema)', () => {
    expect(Object.keys(STEPS)).toEqual(['0']);
    expect(STEPS[0]({ a: 1 })).toEqual({ a: 1, config_version: 1 });
    expect(migrateConfig({ type: CARD_TYPES.weather, ...E })).toEqual({ type: CARD_TYPES.weather, ...E, config_version: 1 });
    expect(normalizeConfig({ ...E, config_version: 1 }).config_version).toBe(1);
  });
});
