import { HISTORY_HOURS } from '@decibel95/liquid-core';
import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { isSensorEntity, parseThresholds, type Threshold } from '../../sensors';

/** The sensor card config of plan section 4. */
export interface SensorCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** 1 to 168; above 48 needs long-term statistics (D-8). */
  hours_to_show?: number;
  /** First match wins, numbers in the shown unit (P4-CHO-31). */
  thresholds?: Threshold[];
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedSensorConfig = SensorCardConfig & {
  hours_to_show: number;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.sensor,
  entity: '',
  hours_to_show: HISTORY_HOURS.default,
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

/**
 * `hours_to_show` (D-8): a whole number of hours from 1 to 168. A number outside the range is clamped to it, a
 * fraction rounded; anything that is not a number is the default 24.
 */
export function hoursToShow(v: unknown): number {
  const n = strictNumber(v);
  if (!Number.isFinite(n)) return HISTORY_HOURS.default;
  return Math.min(HISTORY_HOURS.max, Math.max(HISTORY_HOURS.min, Math.round(n)));
}

/** The shared look options checked: an unknown glass or motion, or a blur that is not a number of 0 or more, is the default. The badge uses it too (SN-7). */
export function normalizeLook(raw: unknown): Required<LookConfig> {
  const look = withLook(raw && typeof raw === 'object' ? (raw as LookConfig) : undefined);
  const blur = strictNumber(look.blur);
  return {
    ...look,
    glass: (GLASSES as readonly string[]).includes(look.glass) ? look.glass : defaultLook.glass,
    blur: Number.isFinite(blur) && blur >= 0 ? blur : defaultLook.blur,
    motion: (MOTIONS as readonly string[]).includes(look.motion) ? look.motion : defaultLook.motion,
  };
}

/**
 * Migrated config with every default filled in and every option checked; unknown values fall back to the default.
 * `thresholds` goes through parseThresholds() (an invalid rule is dropped with a console warning, never a throw) and is
 * kept only when the config has the option.
 */
export function normalizeConfig(raw: RawConfig): NormalizedSensorConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  const { thresholds, ...rest } = cfg;
  return {
    ...rest,
    type: cfg.type,
    entity: isSensorEntity(cfg.entity) ? cfg.entity : '',
    ...(typeof cfg.name === 'string' && cfg.name.trim() ? { name: cfg.name } : { name: undefined }),
    hours_to_show: hoursToShow(cfg.hours_to_show ?? defaultConfig.hours_to_show),
    ...(thresholds === undefined ? {} : { thresholds: parseThresholds(thresholds) }),
    look: normalizeLook(cfg.look),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** What an editor writes: only non-default options. */
export const pruneConfig = (config: SensorCardConfig): Partial<SensorCardConfig> => pruneDefaults(config, defaultConfig);
