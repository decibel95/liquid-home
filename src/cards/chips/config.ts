import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';

/** An entity id (`domain.object_id`). */
export const isChipEntity = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(id);

/**
 * One chip: an entity id, or a Liquid badge config (`entity` plus any option of the badge card, which passes through
 * to `liquid-home-badge` untouched).
 */
export type ChipItem = string | ({ entity: string } & Record<string, unknown>);

/** The entity id of a chip. */
export const chipEntity = (item: ChipItem): string => (typeof item === 'string' ? item : item.entity);

/**
 * The valid chips of a list, in order: a string that is an entity id stays a string, an object with an entity id stays an
 * object (copied, every other key kept as written), anything else is dropped. Not a list: no chips.
 */
export function normalizeItems(list: unknown): ChipItem[] {
  if (!Array.isArray(list)) return [];
  const out: ChipItem[] = [];
  for (const item of list) {
    if (isChipEntity(item)) out.push(item);
    else if (item && typeof item === 'object' && !Array.isArray(item) && isChipEntity((item as { entity?: unknown }).entity)) out.push({ ...(item as { entity: string }) });
  }
  return out;
}

/** The chips card config (Liquid Home 1.0): a row of Liquid badges, no glass behind them. */
export interface ChipsCardConfig {
  type: string;
  entities?: ChipItem[];
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedChipsConfig = Omit<ChipsCardConfig, 'entities'> & {
  type: string;
  entities: ChipItem[];
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.chips,
  entities: [] as ChipItem[],
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/** Migrated config with every default filled in (unknown keys are kept). */
export function normalizeConfig(raw: RawConfig): NormalizedChipsConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  return {
    ...cfg,
    type: cfg.type,
    entities: normalizeItems(cfg.entities),
    look: withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** What an editor writes: only non-default options. */
export const pruneConfig = (config: ChipsCardConfig): Partial<ChipsCardConfig> => pruneDefaults(config, defaultConfig);
