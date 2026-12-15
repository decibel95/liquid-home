import type { ActionValue } from '@decibel95/liquid-core';
import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { isVacuumEntity } from '../../vacuums/model';
import { actionValue } from '../tile/config';

export { isVacuumEntity };

/** The tile size (P7-CHO-6): `compact` is one 56 px row where the slot starts or pauses, `default` is 120 px with a button row. */
export type RobotSize = 'compact' | 'default';
export const ROBOT_SIZES: readonly RobotSize[] = ['compact', 'default'];

/** The vacuum card config (decisions: size, dock button, fan speed chip, battery in the sub line). */
export interface VacuumCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** `compact` or `default` (default `default`). */
  size?: RobotSize;
  /** The Return to dock button (default on). */
  dock?: boolean;
  /** The fan speed chip, shown only when the vacuum has FAN_SPEED and a `fan_speed_list` (default on). */
  fan?: boolean;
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
export type NormalizedVacuumConfig = Required<Pick<VacuumCardConfig, 'type'>> &
  Omit<VacuumCardConfig, 'entity' | 'size' | 'dock' | 'fan' | 'battery' | 'look'> & {
    entity: string;
    size: RobotSize;
    dock: boolean;
    fan: boolean;
    battery: boolean;
    look: Required<LookConfig>;
    config_version: number;
  };

export const defaultConfig = {
  type: CARD_TYPES.vacuum,
  entity: '',
  size: 'default' as RobotSize,
  dock: true,
  fan: true,
  battery: true,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/** `domain.object_id`, the shape of a `battery_entity`. */
const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;

/** The options the vacuum and the mower card share, each checked; a wrong value is the default. */
export function normalizeRobotOptions(cfg: RawConfig): { size: RobotSize; dock: boolean; battery: boolean; battery_entity: string | undefined; tap_action?: ActionValue; hold_action?: ActionValue } {
  const tap = actionValue(cfg.tap_action);
  const hold = actionValue(cfg.hold_action);
  return {
    ...(tap !== undefined ? { tap_action: tap } : {}),
    ...(hold !== undefined ? { hold_action: hold } : {}),
    size: ROBOT_SIZES.includes(cfg.size) ? cfg.size : defaultConfig.size,
    dock: typeof cfg.dock === 'boolean' ? cfg.dock : defaultConfig.dock,
    battery: typeof cfg.battery === 'boolean' ? cfg.battery : defaultConfig.battery,
    battery_entity: typeof cfg.battery_entity === 'string' && ENTITY_ID.test(cfg.battery_entity.trim()) ? cfg.battery_entity.trim() : undefined,
  };
}

/** Migrated config with every default filled in (unknown keys are kept). */
export function normalizeConfig(raw: RawConfig): NormalizedVacuumConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  // The actions are read again below: an invalid raw value is dropped, not passed through.
  const { tap_action: _tap, hold_action: _hold, ...rest } = cfg;
  return {
    ...rest,
    type: cfg.type,
    entity: isVacuumEntity(cfg.entity) ? cfg.entity : '',
    ...(typeof cfg.name === 'string' && cfg.name.trim() ? { name: cfg.name } : { name: undefined }),
    ...normalizeRobotOptions(cfg),
    fan: typeof cfg.fan === 'boolean' ? cfg.fan : defaultConfig.fan,
    look: withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

export const pruneConfig = (config: VacuumCardConfig): Partial<VacuumCardConfig> => pruneDefaults(config, defaultConfig);
