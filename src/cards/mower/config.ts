import type { ActionValue } from '@decibel95/liquid-core';
import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { isMowerEntity } from '../../mowers/model';
import { defaultConfig as vacuumDefaults, normalizeRobotOptions, type RobotSize } from '../vacuum/config';

export { isMowerEntity };

/** The lawn mower card config: the vacuum card without the fan speed chip. */
export interface MowerCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** `compact` or `default` (default `default`). */
  size?: RobotSize;
  /** The Dock button (default on). */
  dock?: boolean;
  /** "battery N%" in the sub line (default on); the level comes from `battery_entity`, else the battery sensor of the device. */
  battery?: boolean;
  /** The sensor to read the battery from; empty finds the device's battery sensor. */
  battery_entity?: string;
  /** Tap on the name (default `more-info`). */
  tap_action?: ActionValue;
  /** Hold on the name (default `none`). */
  hold_action?: ActionValue;
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedMowerConfig = Required<Pick<MowerCardConfig, 'type'>> &
  Omit<MowerCardConfig, 'entity' | 'size' | 'dock' | 'battery' | 'look'> & {
    entity: string;
    size: RobotSize;
    dock: boolean;
    battery: boolean;
    look: Required<LookConfig>;
    config_version: number;
  };

export const defaultConfig = {
  type: CARD_TYPES.mower,
  entity: '',
  size: vacuumDefaults.size,
  dock: vacuumDefaults.dock,
  battery: vacuumDefaults.battery,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/** Migrated config with every default filled in (unknown keys are kept). */
export function normalizeConfig(raw: RawConfig): NormalizedMowerConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  // The actions are read again below: an invalid raw value is dropped, not passed through.
  const { tap_action: _tap, hold_action: _hold, ...rest } = cfg;
  return {
    ...rest,
    type: cfg.type,
    entity: isMowerEntity(cfg.entity) ? cfg.entity : '',
    ...(typeof cfg.name === 'string' && cfg.name.trim() ? { name: cfg.name } : { name: undefined }),
    ...normalizeRobotOptions(cfg),
    look: withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

export const pruneConfig = (config: MowerCardConfig): Partial<MowerCardConfig> => pruneDefaults(config, defaultConfig);
