import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { isLockEntity } from '../../locks';

/** The lock card config of plan section 4. No option holds a code (plan 2.15). */
export interface LockCardConfig {
  type: string;
  entity: string;
  name?: string;
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedLockConfig = LockCardConfig & {
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.lock,
  entity: '',
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/**
 * Migrated config with every default filled in. A `code` key is never kept (plan 2.15: no option holds a code). This card
 * drops it silently; the shared normaliser drop with its one fixed warning is H7's addition to src/config.ts.
 */
export function normalizeConfig(raw: RawConfig): NormalizedLockConfig {
  const { code: _dropped, ...cfg } = migrateConfig({ type: defaultConfig.type, ...raw });
  return {
    ...cfg,
    type: cfg.type,
    entity: isLockEntity(cfg.entity) ? cfg.entity : '',
    ...(typeof cfg.name === 'string' && cfg.name.trim() ? { name: cfg.name } : { name: undefined }),
    look: withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** What an editor writes: only non-default options. */
export const pruneConfig = (config: LockCardConfig): Partial<LockCardConfig> => pruneDefaults(config, defaultConfig);
