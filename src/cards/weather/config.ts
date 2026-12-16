import type { ActionValue } from '@decibel95/liquid-core';
import { CARD_TYPES, configVersion } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { actionValue } from '../tile/config';
import { strictNumber } from '../../weather/model';
import { RAIN_WINDOW_MAX, RAIN_WINDOW_MIN, rainWindow } from '../../weather/rain';

/** `weather.*` entity ids. */
export const isWeatherEntity = (id: unknown): id is string => typeof id === 'string' && /^weather\.[a-z0-9_]+$/.test(id);
/** `sun.*` entity ids (sun_entity). */
export const isSunEntity = (id: unknown): id is string => typeof id === 'string' && /^sun\.[a-z0-9_]+$/.test(id);
/** `sensor.*` entity ids (temperature_entity, rain_entity, rain_rate_entity). */
export const isSensorId = (id: unknown): id is string => typeof id === 'string' && /^sensor\.[a-z0-9_]+$/.test(id);

/** forecast_hours: 1 to 12; above 6 the strip scrolls. show_hourly: false hides it (1.0's 0 migrates to that). */
export const MAX_HOURS = 12;
/** forecast_days: 1 to 10. show_daily: false hides the rows (1.0's 0 migrates to that). */
export const MAX_DAYS = 10;
/** rain_window: whole minutes, 5 to 120 (R-2 A), as long as the Buienradar integration's time frame. */
export const MIN_RAIN_WINDOW = RAIN_WINDOW_MIN;
export const MAX_RAIN_WINDOW = RAIN_WINDOW_MAX;

/**
 * The weather card config (P7-TOK-9, P7-CHO-13, P7-CHO-15; Liquid Home 1.1 config_version 2: a switch per part, the
 * rain options). 1.0's `view`, `precipitation_entity` and a count of 0 migrate (./migrate.ts).
 */
export interface WeatherCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** The clock in the head (P7-CHO-13 A: on). Off turns the head into the card header. */
  show_clock?: boolean;
  /** The date under the clock. */
  show_date?: boolean;
  /** The conditions now (icon, temperature, condition line, high and low). */
  show_current?: boolean;
  /** The rain block or line; it shows only with a `rain_entity`. */
  show_rain?: boolean;
  /** The hourly strip. */
  show_hourly?: boolean;
  /** The daily rows. */
  show_daily?: boolean;
  /** Hourly columns, 1 to 12; above 6 the strip scrolls. */
  forecast_hours?: number;
  /** Daily rows, 1 to 10. */
  forecast_days?: number;
  /** Night icons follow this sun entity. */
  sun_entity?: string;
  /** A sensor whose state replaces the weather entity's temperature. */
  temperature_entity?: string;
  /** The rain: a total in mm over `rain_window`, or a sensor with a 5 minute `forecast` attribute (bars). */
  rain_entity?: string;
  /** Optional: the average rain in mm/h over the window (the word, the meter and the figure on the right). */
  rain_rate_entity?: string;
  /** The window of a total in whole minutes, 5 to 120 (default 60). */
  rain_window?: number;
  /** Tap on the conditions (default `more-info`). */
  tap_action?: ActionValue;
  /** Hold on the conditions (default `none`). */
  hold_action?: ActionValue;
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedWeatherConfig = WeatherCardConfig & {
  entity: string;
  show_clock: boolean;
  show_date: boolean;
  show_current: boolean;
  show_rain: boolean;
  show_hourly: boolean;
  show_daily: boolean;
  forecast_hours: number;
  forecast_days: number;
  rain_window: number;
  sun_entity: string;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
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
  look: defaultLook,
  config_version: configVersion(CARD_TYPES.weather),
};

const GLASSES = ['theme', 'dark', 'light'] as const;
const MOTIONS = ['rich', 'subtle', 'minimal'] as const;

/**
 * A whole number option: rounded and capped at `max`; below `min` after rounding, or anything that is not a number, is
 * the default (a count of 0 is not valid in config_version 2: show_hourly / show_daily hide a section).
 */
function whole(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(strictNumber(v));
  return Number.isFinite(n) && n >= min ? Math.min(max, n) : fallback;
}

/** A boolean option, else its default. */
const flag = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

/**
 * The rain is on: the switch and a rain entity (the Weather board's table: "regen aan is show_rain en rain_entity
 * allebei gezet").
 */
export const rainOn = (c: Pick<NormalizedWeatherConfig, 'show_rain' | 'rain_entity'>): boolean => c.show_rain && !!c.rain_entity;

/** Migrated config with every default filled in and every option checked; unknown values fall back to the default. */
export function normalizeConfig(raw: RawConfig): NormalizedWeatherConfig {
  const migrated = migrateConfig({ type: defaultConfig.type, ...raw });
  // The actions are read again below: an invalid raw value is dropped, not passed through. The 1.0 `view` is ignored
  // and a 1.0 `precipitation_entity` pasted into a version 2 config is read as rain_entity (when that is absent); the
  // migration already moved both out of a version 1 config.
  const { tap_action: _tap, hold_action: _hold, view: _view, precipitation_entity: precipitation, ...cfg } = migrated;
  const tap = actionValue(migrated.tap_action);
  const hold = actionValue(migrated.hold_action);
  const look = withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined);
  const blur = strictNumber(look.blur);
  const show_clock = flag(cfg.show_clock, defaultConfig.show_clock);
  const show_rain = flag(cfg.show_rain, defaultConfig.show_rain);
  const show_hourly = flag(cfg.show_hourly, defaultConfig.show_hourly);
  const show_daily = flag(cfg.show_daily, defaultConfig.show_daily);
  const rainRaw = cfg.rain_entity === undefined ? precipitation : cfg.rain_entity;
  const rain_entity = isSensorId(rainRaw) ? rainRaw : undefined;
  // Everything off (clock, current, rain, hours, days): the conditions come back on, no error (the Weather board).
  const nothingElse = !show_clock && !(show_rain && rain_entity) && !show_hourly && !show_daily;
  const out: NormalizedWeatherConfig = {
    ...cfg,
    type: cfg.type,
    entity: isWeatherEntity(cfg.entity) ? cfg.entity : '',
    name: typeof cfg.name === 'string' && cfg.name.trim() ? cfg.name : undefined,
    show_clock,
    show_date: flag(cfg.show_date, defaultConfig.show_date),
    show_current: nothingElse || flag(cfg.show_current, defaultConfig.show_current),
    show_rain,
    show_hourly,
    show_daily,
    forecast_hours: whole(cfg.forecast_hours, 1, MAX_HOURS, defaultConfig.forecast_hours),
    forecast_days: whole(cfg.forecast_days, 1, MAX_DAYS, defaultConfig.forecast_days),
    sun_entity: isSunEntity(cfg.sun_entity) ? cfg.sun_entity : defaultConfig.sun_entity,
    temperature_entity: isSensorId(cfg.temperature_entity) ? cfg.temperature_entity : undefined,
    rain_entity,
    rain_rate_entity: isSensorId(cfg.rain_rate_entity) ? cfg.rain_rate_entity : undefined,
    rain_window: rainWindow(cfg.rain_window),
    ...(tap !== undefined ? { tap_action: tap } : {}),
    ...(hold !== undefined ? { hold_action: hold } : {}),
    look: {
      ...look,
      glass: (GLASSES as readonly string[]).includes(look.glass) ? look.glass : defaultLook.glass,
      blur: Number.isFinite(blur) && blur >= 0 ? blur : defaultLook.blur,
      motion: (MOTIONS as readonly string[]).includes(look.motion) ? look.motion : defaultLook.motion,
    },
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : defaultConfig.config_version,
  };
  return out;
}

/** What an editor writes: only non-default options (type, entity and config_version always). */
export const pruneConfig = (config: WeatherCardConfig): Partial<WeatherCardConfig> => pruneDefaults(config, defaultConfig);
