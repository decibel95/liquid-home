import type { ActionValue } from '@decibel95/liquid-core';
import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { actionValue } from '../tile/config';
import type { ValveControls, ValveGlyph } from '../../valves/model';

/** `valve.*` entity ids. */
export const isValveEntity = (id: unknown): id is string => typeof id === 'string' && /^valve\.[a-z0-9_]+$/.test(id);

/** The card sizes of a tile: one grid row (compact, the slot toggles) or two (default, with row 2). */
export const VALVE_SIZES = ['default', 'compact'] as const;
export type ValveSize = (typeof VALVE_SIZES)[number];
export const VALVE_CONTROLS: readonly ValveControls[] = ['auto', 'pair', 'position'];
export const VALVE_ICONS: readonly ValveGlyph[] = ['drop', 'gauge'];

/** The valve card config. */
export interface ValveCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** `compact`: one row, the slot opens and closes. Default `default`. */
  size?: ValveSize;
  /** `auto` (slider when the valve supports a position, else Close and Open), `pair` or `position`. Default `auto`. */
  controls?: ValveControls;
  /** The Stop button while the valve opens or closes (only with the STOP feature and the slider). Default true. */
  stop?: boolean;
  /** `drop` or `gauge`; absent: gauge for gas valves, else drop. */
  icon?: ValveGlyph;
  /** Tap on the name (default `more-info`). */
  tap_action?: ActionValue;
  /** Hold on the name (default `none`). */
  hold_action?: ActionValue;
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedValveConfig = Omit<ValveCardConfig, 'size' | 'controls' | 'stop' | 'look' | 'config_version'> & {
  size: ValveSize;
  controls: ValveControls;
  stop: boolean;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.valve,
  entity: '',
  size: 'default' as ValveSize,
  controls: 'auto' as ValveControls,
  stop: true,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

const GLASSES = ['theme', 'dark', 'light'] as const;
const MOTIONS = ['rich', 'subtle', 'minimal'] as const;

/** The value when it is one of `allowed`, else undefined. */
const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined => (allowed as readonly unknown[]).includes(v) ? (v as T) : undefined;

/** A finite number, or a numeric string such as "12" or "1.5"; anything else is NaN. */
function strictNumber(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'string' && /^\s*\d+(?:\.\d+)?\s*$/.test(v)) return Number(v);
  return NaN;
}

/** Migrated config with every default filled in and every option checked; a value outside its set falls back to the default. */
export function normalizeConfig(raw: RawConfig): NormalizedValveConfig {
  const migrated = migrateConfig({ type: defaultConfig.type, ...raw });
  // The actions are read again below: an invalid raw value is dropped, not passed through.
  const { tap_action: _tap, hold_action: _hold, ...cfg } = migrated;
  const tap = actionValue(migrated.tap_action);
  const hold = actionValue(migrated.hold_action);
  const look = withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined);
  const blur = strictNumber(look.blur);
  return {
    ...cfg,
    type: cfg.type,
    ...(tap !== undefined ? { tap_action: tap } : {}),
    ...(hold !== undefined ? { hold_action: hold } : {}),
    entity: isValveEntity(cfg.entity) ? cfg.entity : '',
    ...(typeof cfg.name === 'string' && cfg.name.trim() ? { name: cfg.name } : { name: undefined }),
    size: pick(cfg.size, VALVE_SIZES) ?? defaultConfig.size,
    controls: pick(cfg.controls, VALVE_CONTROLS) ?? defaultConfig.controls,
    stop: typeof cfg.stop === 'boolean' ? cfg.stop : defaultConfig.stop,
    icon: pick(cfg.icon, VALVE_ICONS),
    look: {
      ...look,
      glass: pick(look.glass, GLASSES) ?? defaultLook.glass,
      blur: Number.isFinite(blur) && blur >= 0 ? blur : defaultLook.blur,
      motion: pick(look.motion, MOTIONS) ?? defaultLook.motion,
    },
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** What an editor writes: only non-default options. */
export const pruneConfig = (config: ValveCardConfig): Partial<ValveCardConfig> => pruneDefaults(config, defaultConfig);
