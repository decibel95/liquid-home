import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { isChipEntity, normalizeItems, type ChipItem } from '../chips/config';

/** `title` is 22 / 600, `subtitle` 15 / 600 (P7-TOK-3). */
export type HeadingStyle = 'title' | 'subtitle';
export const HEADING_STYLES: readonly HeadingStyle[] = ['title', 'subtitle'];

/** What sits on the right of the title: nothing, a text from an entity, the figures of sensors, or badges. */
export type HeadingRight = 'none' | 'text' | 'figures' | 'badges';
export const HEADING_RIGHTS: readonly HeadingRight[] = ['none', 'text', 'figures', 'badges'];

/** The heading card config (Liquid Home 1.0): type on the dashboard background, no glass (P7-CHO-4 A). */
export interface HeadingCardConfig {
  type: string;
  title?: string;
  style?: HeadingStyle;
  /** A Liquid icon key or a mapped `mdi:` name, drawn before the title (18 / 2). */
  icon?: string;
  /** A path in Home Assistant: the whole title becomes the link, with a chevron. */
  navigation_path?: string;
  right?: HeadingRight;
  /** `right: text`: the entity whose state is the text, or "x of y on" for a group. */
  text_entity?: string;
  /** `right: figures`: the sensors shown as a glyph and a value. */
  figures?: string[];
  /** `right: badges`: Liquid badges, entity ids or badge configs. */
  badges?: ChipItem[];
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedHeadingConfig = Omit<HeadingCardConfig, 'title' | 'style' | 'right'> & {
  type: string;
  title: string;
  style: HeadingStyle;
  right: HeadingRight;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.heading,
  title: '',
  style: 'title' as HeadingStyle,
  right: 'none' as HeadingRight,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** Migrated config with every default filled in (unknown keys are kept). An option of the wrong type falls back to its default or is dropped. */
export function normalizeConfig(raw: RawConfig): NormalizedHeadingConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  const { icon, navigation_path, text_entity, figures, badges, ...rest } = cfg;
  const list = Array.isArray(figures) ? figures.filter(isChipEntity) : undefined;
  const chips = Array.isArray(badges) ? normalizeItems(badges) : undefined;
  return {
    ...rest,
    type: cfg.type,
    title: typeof cfg.title === 'string' ? cfg.title : '',
    style: HEADING_STYLES.includes(cfg.style) ? cfg.style : defaultConfig.style,
    right: HEADING_RIGHTS.includes(cfg.right) ? cfg.right : defaultConfig.right,
    ...(text(icon) ? { icon: text(icon) } : {}),
    ...(text(navigation_path) ? { navigation_path: text(navigation_path) } : {}),
    ...(isChipEntity(text_entity) ? { text_entity: text(text_entity) } : {}),
    ...(list ? { figures: list } : {}),
    ...(chips ? { badges: chips } : {}),
    look: withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** What an editor writes: only non-default options. An empty list is not written. */
export function pruneConfig(config: HeadingCardConfig): Partial<HeadingCardConfig> {
  const out = pruneDefaults(config, defaultConfig);
  for (const key of ['figures', 'badges'] as const) if (Array.isArray(out[key]) && out[key]!.length === 0) delete out[key];
  return out;
}
