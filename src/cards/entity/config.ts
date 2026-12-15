import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { actionValue, type ActionValue } from '../tile/config';

/** An entity id of any domain (`domain.object_id`). */
export const isAnyEntity = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(id);

/** The sizes of the entity card: compact 56 (default), or default 120 where the domain has controls for row 2 (timer, counter). */
export type EntitySize = 'compact' | 'default';
export const ENTITY_SIZES: readonly EntitySize[] = ['compact', 'default'];

/** The generic entity card config (Liquid Home 1.0): one tile for any domain without a Liquid card. */
export interface EntityCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** A Liquid icon key or a mapped `mdi:` name; unset uses the entity's own icon, then the domain's. */
  icon?: string;
  size?: EntitySize;
  /** Tap: HA's more-info (default). Hold and double tap: none by default. */
  tap_action?: ActionValue;
  hold_action?: ActionValue;
  double_tap_action?: ActionValue;
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedEntityConfig = EntityCardConfig & {
  size: EntitySize;
  tap_action: ActionValue;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.entity,
  entity: '',
  size: 'compact' as EntitySize,
  tap_action: 'more-info' as ActionValue,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/** Migrated config with every default filled in (unknown keys are kept). An option of the wrong type falls back to its default. */
export function normalizeConfig(raw: RawConfig): NormalizedEntityConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  const { icon, hold_action, double_tap_action, ...rest } = cfg;
  return {
    ...rest,
    type: cfg.type,
    entity: isAnyEntity(cfg.entity) ? cfg.entity : '',
    name: typeof cfg.name === 'string' && cfg.name.trim() ? cfg.name : undefined,
    ...(typeof icon === 'string' && icon.trim() ? { icon: icon.trim() } : {}),
    size: ENTITY_SIZES.includes(cfg.size) ? cfg.size : defaultConfig.size,
    tap_action: actionValue(cfg.tap_action) ?? defaultConfig.tap_action,
    ...(actionValue(hold_action) === undefined ? {} : { hold_action: actionValue(hold_action) }),
    ...(actionValue(double_tap_action) === undefined ? {} : { double_tap_action: actionValue(double_tap_action) }),
    look: withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** What an editor writes: only non-default options. */
export const pruneConfig = (config: EntityCardConfig): Partial<EntityCardConfig> => pruneDefaults(config, defaultConfig);
