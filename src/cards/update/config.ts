import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';

/** `update.*` entity ids. */
export const isUpdateEntity = (id: unknown): id is string => typeof id === 'string' && /^update\.[a-z0-9_]+$/.test(id);

/** The update card config. */
export interface UpdateCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** Ask first when Install is pressed (the confirm dialog). Default true. */
  ask?: boolean;
  /** The "Back up first" switch starts on, for entities that support backups. Default true. */
  backup?: boolean;
  /** The Skip button next to Install. Default true. */
  skip?: boolean;
  /** Draw nothing while the entity is up to date. Default false. */
  hide_up_to_date?: boolean;
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedUpdateConfig = Omit<UpdateCardConfig, 'ask' | 'backup' | 'skip' | 'hide_up_to_date' | 'look' | 'config_version'> & {
  ask: boolean;
  backup: boolean;
  skip: boolean;
  hide_up_to_date: boolean;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.update,
  entity: '',
  ask: true,
  backup: true,
  skip: true,
  hide_up_to_date: false,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

const GLASSES = ['theme', 'dark', 'light'] as const;
const MOTIONS = ['rich', 'subtle', 'minimal'] as const;

/** The value when it is one of `allowed`, else undefined. */
const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined => ((allowed as readonly unknown[]).includes(v) ? (v as T) : undefined);

/** A boolean option: the value when it is a boolean, else the default. */
const flag = (v: unknown, def: boolean): boolean => (typeof v === 'boolean' ? v : def);

/** A finite number, or a numeric string such as "12" or "1.5"; anything else is NaN. */
function strictNumber(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'string' && /^\s*\d+(?:\.\d+)?\s*$/.test(v)) return Number(v);
  return NaN;
}

/** Migrated config with every default filled in and every option checked; a value outside its set falls back to the default. */
export function normalizeConfig(raw: RawConfig): NormalizedUpdateConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  const look = withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined);
  const blur = strictNumber(look.blur);
  return {
    ...cfg,
    type: cfg.type,
    entity: isUpdateEntity(cfg.entity) ? cfg.entity : '',
    ...(typeof cfg.name === 'string' && cfg.name.trim() ? { name: cfg.name } : { name: undefined }),
    ask: flag(cfg.ask, defaultConfig.ask),
    backup: flag(cfg.backup, defaultConfig.backup),
    skip: flag(cfg.skip, defaultConfig.skip),
    hide_up_to_date: flag(cfg.hide_up_to_date, defaultConfig.hide_up_to_date),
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
export const pruneConfig = (config: UpdateCardConfig): Partial<UpdateCardConfig> => pruneDefaults(config, defaultConfig);
