import { describe, expect, it } from 'vitest';
import { CARD_TYPES } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import { normalizeConfig, pruneConfig } from '../../../src/cards/weather/config';
import { STEPS, weatherV2 } from '../../../src/cards/weather/migrate';

const T = CARD_TYPES.weather;
const E = { type: T, entity: 'weather.home', config_version: 1 };

describe('weather migration 1 -> 2 (the Weather board table)', () => {
  it('is the step from 1', () => {
    expect(STEPS[1]).toBe(weatherV2);
  });

  it('only stamps a 1.0 config without the moved options', () => {
    expect(weatherV2(E)).toEqual({ ...E, config_version: 2 });
    expect(weatherV2({ ...E, show_clock: false, forecast_hours: 12, forecast_days: 3 })).toEqual({ ...E, show_clock: false, forecast_hours: 12, forecast_days: 3, config_version: 2 });
  });

  it('precipitation_entity is always renamed to rain_entity', () => {
    expect(weatherV2({ ...E, precipitation_entity: 'sensor.rain_forecast' })).toEqual({ ...E, rain_entity: 'sensor.rain_forecast', config_version: 2 });
    // Whatever it holds: the step never reads the entity.
    expect(weatherV2({ ...E, precipitation_entity: 'sensor.total' })).toEqual({ ...E, rain_entity: 'sensor.total', config_version: 2 });
  });

  it('an existing rain_entity wins; the old option goes', () => {
    expect(weatherV2({ ...E, precipitation_entity: 'sensor.old', rain_entity: 'sensor.new' })).toEqual({ ...E, rain_entity: 'sensor.new', config_version: 2 });
  });

  it('view: hourly turns the days off, daily the hours, both nothing; view goes', () => {
    expect(weatherV2({ ...E, view: 'hourly' })).toEqual({ ...E, show_daily: false, config_version: 2 });
    expect(weatherV2({ ...E, view: 'daily' })).toEqual({ ...E, show_hourly: false, config_version: 2 });
    expect(weatherV2({ ...E, view: 'both' })).toEqual({ ...E, config_version: 2 });
    expect(weatherV2({ ...E, view: 'weekly' })).toEqual({ ...E, config_version: 2 });
  });

  it('a count of 0 turns its section off and goes back to the default count', () => {
    expect(weatherV2({ ...E, forecast_hours: 0 })).toEqual({ ...E, show_hourly: false, config_version: 2 });
    expect(weatherV2({ ...E, forecast_days: 0 })).toEqual({ ...E, show_daily: false, config_version: 2 });
    expect(weatherV2({ ...E, forecast_hours: 0, forecast_days: 0 })).toEqual({ ...E, show_hourly: false, show_daily: false, config_version: 2 });
  });

  it('a count 1.0 drew as 0 (0.4, "0") hides; one it drew (0.5, a negative, text) stays', () => {
    expect(weatherV2({ ...E, forecast_hours: 0.4 })).toEqual({ ...E, show_hourly: false, config_version: 2 });
    expect(weatherV2({ ...E, forecast_days: '0' })).toEqual({ ...E, show_daily: false, config_version: 2 });
    expect(weatherV2({ ...E, forecast_hours: 0.5 })).toEqual({ ...E, forecast_hours: 0.5, config_version: 2 });
    expect(weatherV2({ ...E, forecast_hours: -1 })).toEqual({ ...E, forecast_hours: -1, config_version: 2 });
    expect(weatherV2({ ...E, forecast_days: 'none' })).toEqual({ ...E, forecast_days: 'none', config_version: 2 });
    expect(weatherV2({ ...E, forecast_days: ' 0 ' })).toEqual({ ...E, show_daily: false, config_version: 2 });
    expect(weatherV2({ ...E, forecast_days: '-0' })).toEqual({ ...E, forecast_days: '-0', config_version: 2 });
    expect(weatherV2({ ...E, forecast_days: Infinity })).toEqual({ ...E, forecast_days: Infinity, config_version: 2 });
  });

  it('view and a count together', () => {
    expect(weatherV2({ ...E, view: 'hourly', forecast_hours: 0 })).toEqual({ ...E, show_daily: false, show_hourly: false, config_version: 2 });
  });

  it('is pure and idempotent', () => {
    const raw = { ...E, view: 'daily', forecast_days: 0, precipitation_entity: 'sensor.rain' };
    const copy = structuredClone(raw);
    const once = weatherV2(raw);
    expect(raw).toEqual(copy);
    expect(weatherV2(once)).toEqual(once);
    expect(once).toEqual({ ...E, show_hourly: false, show_daily: false, rain_entity: 'sensor.rain', config_version: 2 });
  });

  it('1.0 docs examples: the plain card, the Buienradar recipe and the options table', () => {
    expect(migrateConfig({ type: T, entity: 'weather.forecast_home' })).toEqual({ type: T, entity: 'weather.forecast_home', config_version: 2 });
    expect(migrateConfig({ type: T, entity: 'weather.forecast_home', precipitation_entity: 'sensor.rain_forecast' })).toEqual({
      type: T,
      entity: 'weather.forecast_home',
      rain_entity: 'sensor.rain_forecast',
      config_version: 2,
    });
    // What the 1.0 editor saved for Off hours and the daily view.
    const saved = { type: T, entity: 'weather.home', view: 'daily', forecast_hours: 0, forecast_days: 3, show_date: false, config_version: 1 };
    expect(pruneConfig(normalizeConfig(saved))).toEqual({ type: T, entity: 'weather.home', show_date: false, show_hourly: false, forecast_days: 3, config_version: 2 });
  });

  it('a migrated 1.0 config with nothing left on keeps the conditions (normalize)', () => {
    const cfg = normalizeConfig({ type: T, entity: 'weather.home', show_clock: false, view: 'daily', forecast_days: 0, config_version: 1 });
    expect([cfg.show_hourly, cfg.show_daily, cfg.show_current]).toEqual([false, false, true]);
  });
});
