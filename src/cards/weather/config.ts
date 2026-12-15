import type { ActionValue } from '@decibel95/liquid-core';
import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { actionValue } from '../tile/config';
import type { WeatherView } from '../../weather/model';

/** `weather.*` entity ids. */
export const isWeatherEntity = (id: unknown): id is string => typeof id === 'string' && /^weather\.[a-z0-9_]+$/.test(id);
/** `sun.*` entity ids (sun_entity). */
export const isSunEntity = (id: unknown): id is string => typeof id === 'string' && /^sun\.[a-z0-9_]+$/.test(id);
/** `sensor.*` entity ids (temperature_entity, precipitation_entity). */
export const isSensorId = (id: unknown): id is string => typeof id === 'string' && /^sensor\.[a-z0-9_]+$/.test(id);

/** The forecast views (both, hourly strip only, daily rows only). */
export const VIEWS: readonly WeatherView[] = ['both', 'hourly', 'daily'];
/** forecast_hours: 0 hides the strip; above 6 the strip scrolls. */
export const MAX_HOURS = 12;
/** forecast_days: 0 hides the rows. */
export const MAX_DAYS = 10;

/** The weather card config (P7-TOK-9, P7-CHO-13, P7-CHO-15). */
export interface WeatherCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** The clock in the head (P7-CHO-13 A: on). Off turns the head into the card header. */
  show_clock?: boolean;
  /** The date under the clock. */
  show_date?: boolean;
  /** Which forecast sections show. */
  view?: WeatherView;
  /** Hourly columns, 0 to 12; 0 hides the strip. */
  forecast_hours?: number;
  /** Daily rows, 0 to 10; 0 hides the rows. */
  forecast_days?: number;
  /** Night icons follow this sun entity. */
  sun_entity?: string;
  /** A sensor whose state replaces the weather entity's temperature. */
  temperature_entity?: string;
  /** Rain in the next hour: a sensor in the documented format (P7-TOK-19). */
  precipitation_entity?: string;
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
  view: WeatherView;
  forecast_hours: number;
  forecast_days: number;
  sun_entity: string;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.weather,
  entity: '',
  show_clock: true,
  show_date: true,
  view: 'both' as WeatherView,
  forecast_hours: 6,
  forecast_days: 7,
  sun_entity: 'sun.sun',
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

const GLASSES = ['theme', 'dark', 'light'] as const;
const MOTIONS = ['rich', 'subtle', 'minimal'] as const;

/** A finite number, or a numeric string such as "12" or "1.5"; anything else is NaN (as the media card). */
function strictNumber(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'string' && /^\s*\d+(?:\.\d+)?\s*$/.test(v)) return Number(v);
  return NaN;
}

/** A count option: rounded and capped at `max`; a negative value or anything that is not a number is the default. */
function count(v: unknown, max: number, fallback: number): number {
  const n = strictNumber(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n)) : fallback;
}

/** Migrated config with every default filled in and every option checked; unknown values fall back to the default. */
export function normalizeConfig(raw: RawConfig): NormalizedWeatherConfig {
  const migrated = migrateConfig({ type: defaultConfig.type, ...raw });
  // The actions are read again below: an invalid raw value is dropped, not passed through.
  const { tap_action: _tap, hold_action: _hold, ...cfg } = migrated;
  const tap = actionValue(migrated.tap_action);
  const hold = actionValue(migrated.hold_action);
  const look = withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined);
  const blur = strictNumber(look.blur);
  const out: NormalizedWeatherConfig = {
    ...cfg,
    type: cfg.type,
    entity: isWeatherEntity(cfg.entity) ? cfg.entity : '',
    name: typeof cfg.name === 'string' && cfg.name.trim() ? cfg.name : undefined,
    show_clock: typeof cfg.show_clock === 'boolean' ? cfg.show_clock : defaultConfig.show_clock,
    show_date: typeof cfg.show_date === 'boolean' ? cfg.show_date : defaultConfig.show_date,
    view: VIEWS.includes(cfg.view) ? cfg.view : defaultConfig.view,
    forecast_hours: count(cfg.forecast_hours, MAX_HOURS, defaultConfig.forecast_hours),
    forecast_days: count(cfg.forecast_days, MAX_DAYS, defaultConfig.forecast_days),
    sun_entity: isSunEntity(cfg.sun_entity) ? cfg.sun_entity : defaultConfig.sun_entity,
    temperature_entity: isSensorId(cfg.temperature_entity) ? cfg.temperature_entity : undefined,
    precipitation_entity: isSensorId(cfg.precipitation_entity) ? cfg.precipitation_entity : undefined,
    ...(tap !== undefined ? { tap_action: tap } : {}),
    ...(hold !== undefined ? { hold_action: hold } : {}),
    look: {
      ...look,
      glass: (GLASSES as readonly string[]).includes(look.glass) ? look.glass : defaultLook.glass,
      blur: Number.isFinite(blur) && blur >= 0 ? blur : defaultLook.blur,
      motion: (MOTIONS as readonly string[]).includes(look.motion) ? look.motion : defaultLook.motion,
    },
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
  return out;
}

/** What an editor writes: only non-default options (type, entity and config_version always). */
export const pruneConfig = (config: WeatherCardConfig): Partial<WeatherCardConfig> => pruneDefaults(config, defaultConfig);
