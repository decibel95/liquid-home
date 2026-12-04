import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { ALARM_MODES, isAlarmEntity, type AlarmMode } from '../../alarms';

/** The alarm card config of plan section 4. No option holds a code (plan 2.15). */
export interface AlarmCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** Optional subset of the supported modes; absent means every supported mode. */
  modes?: AlarmMode[];
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedAlarmConfig = AlarmCardConfig & {
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.alarm,
  entity: '',
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/**
 * Migrated config with every default filled in. `modes` keeps the known arm modes in the given list (unknown ones and
 * `trigger` are dropped); an empty result counts as absent, so the card offers every supported mode. A `code` key is
 * never kept (plan 2.15: no option holds a code); the shared normaliser's warning is H7's addition to src/config.ts.
 */
export function normalizeConfig(raw: RawConfig): NormalizedAlarmConfig {
  const { code: _dropped, ...cfg } = migrateConfig({ type: defaultConfig.type, ...raw });
  const known = ALARM_MODES.map((m) => m.mode);
  const listed = Array.isArray(cfg.modes) ? (cfg.modes.filter((m: unknown) => known.includes(m as AlarmMode)) as AlarmMode[]) : [];
  const modes = listed.length ? [...new Set(listed)] : undefined;
  return {
    ...cfg,
    type: cfg.type,
    entity: isAlarmEntity(cfg.entity) ? cfg.entity : '',
    ...(typeof cfg.name === 'string' && cfg.name.trim() ? { name: cfg.name } : { name: undefined }),
    ...(modes ? { modes } : { modes: undefined }),
    look: withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** What an editor writes: only non-default options. */
export const pruneConfig = (config: AlarmCardConfig): Partial<AlarmCardConfig> => pruneDefaults(config, defaultConfig);
