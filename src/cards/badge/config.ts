import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { actionValue, sheetConfig as tileSheetConfig, type ActionValue, type TileSheetConfig } from '../tile/config';
import { parseThresholds, type Threshold } from '../../sensors';
import { normalizeLook } from '../sensor/config';
import { isSelectEntity } from '../../selects';

export interface BadgeConfig {
  type: string;
  entity: string;
  name?: string;
  /**
   * Tap: HA's more-info dialog (default, as the Liquid Climate badge), the entity's card as a sheet with History, or
   * nothing; since 0.6 any action of the tile (D-29). Never a toggle by default (Q9 a).
   */
  tap_action?: ActionValue;
  /** Hold and double tap (D-29): one target, no icon keys; none by default (GD14). */
  hold_action?: ActionValue;
  double_tap_action?: ActionValue;
  /** Deprecated, still read (P6-CHO-2 A): the same as `show_name: false` and `show_state: false`; an explicit `show_*` wins. */
  icon_only?: boolean;
  /** A Liquid icon key or a mapped `mdi:` name; unset uses the entity's own icon (P6-TOK-4). */
  icon?: string;
  /** What the badge shows (P6-CHO-1 A, P6-TOK-1): name and state by default, the icon by default, the entity picture only on request. */
  show_name?: boolean;
  show_state?: boolean;
  show_icon?: boolean;
  show_entity_picture?: boolean;
  /** Unset or `state`: the domain's own mapping; any other value: the neutral tint while active (P6-CHO-3 A). */
  color?: string;
  /** Sensors: the tint bands, as the sensor card's option (P4-CHO-31, D-15); passed on to the sensor card in the sheet. */
  thresholds?: Threshold[];
  look?: LookConfig;
  config_version?: number;
}

export const defaultConfig = {
  type: CARD_TYPES.badge,
  entity: '',
  tap_action: 'more-info' as ActionValue,
  icon_only: false,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/**
 * A config after normalizeConfig(): every option the badge reads is filled in. `tap_action` keeps the user's value (a
 * bare name or an object, D-28).
 */
export type NormalizedBadgeConfig = BadgeConfig & { tap_action: ActionValue; look: Required<LookConfig> };

/** The tap default: the choice list for a select or input_select (D-17), HA's more-info for every other entity (never a toggle, Q9 a). */
const defaultTap = (entity: unknown): ActionValue => (isSelectEntity(entity) ? 'choice' : defaultConfig.tap_action);

/** What the badge shows, from the four switches and the deprecated alias (P6-CHO-1 A, P6-CHO-2 A). */
export interface BadgeShow {
  name: boolean;
  state: boolean;
  icon: boolean;
  picture: boolean;
}

/**
 * The show switches with their defaults: name, state and icon shown, the entity picture only on request (P6-CHO-1 A).
 * `icon_only: true` reads as `show_name: false` and `show_state: false` (P6-CHO-2 A); an explicit `show_*` wins.
 */
export function badgeShow(cfg: Pick<BadgeConfig, 'icon_only' | 'show_name' | 'show_state' | 'show_icon' | 'show_entity_picture'>): BadgeShow {
  const alias = cfg.icon_only === true;
  return {
    name: cfg.show_name ?? !alias,
    state: cfg.show_state ?? !alias,
    icon: cfg.show_icon ?? true,
    picture: cfg.show_entity_picture ?? false,
  };
}

/** The four show switches, kept as written when boolean (P6-CHO-6 A); a value that is not a boolean is dropped. */
const SHOW_KEYS = ['show_name', 'show_state', 'show_icon', 'show_entity_picture'] as const;

/**
 * Migrated config with every default filled in. Unknown values fall back to their default (`look` as the sensor card, SN-7). `thresholds` goes through
 * parseThresholds() (an invalid rule is dropped with a console warning) and is kept only when the config has it.
 */
export function normalizeConfig(raw: RawConfig): NormalizedBadgeConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  const { thresholds, ...rest } = cfg;
  // Hold and double tap keep their place in the config (a byte-stable prune); an action we do not take is dropped.
  for (const key of ['hold_action', 'double_tap_action'] as const) {
    const v = actionValue(rest[key]);
    if (v === undefined) delete rest[key];
    else rest[key] = v;
  }
  // The new keys stay as written when valid and are dropped otherwise (P6-CHO-1 A: absent keys stay absent).
  for (const key of SHOW_KEYS) if (typeof rest[key] !== 'boolean') delete rest[key];
  for (const key of ['icon', 'color'] as const) if (typeof rest[key] !== 'string' || !rest[key]) delete rest[key];
  return {
    ...rest,
    ...(thresholds === undefined ? {} : { thresholds: parseThresholds(thresholds) }),
    type: cfg.type,
    entity: typeof cfg.entity === 'string' ? cfg.entity : '',
    name: typeof cfg.name === 'string' && cfg.name ? cfg.name : undefined,
    tap_action: actionValue(cfg.tap_action) ?? defaultTap(cfg.entity),
    icon_only: cfg.icon_only === true,
    look: normalizeLook(cfg.look),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** The card config a badge opens as a sheet (light, cover, fan, media or sensor card by the entity's domain): its options without the badge's own keys. */
export function sheetConfig(cfg: BadgeConfig): TileSheetConfig {
  const { icon_only: _iconOnly, icon: _icon, show_name: _n, show_state: _s, show_icon: _i, show_entity_picture: _p, color: _c, hold_action: _hold, double_tap_action: _double, ...rest } = cfg;
  return tileSheetConfig(rest);
}

/** What an editor writes: only non-default options. */
export const pruneConfig = (config: BadgeConfig): Partial<BadgeConfig> =>
  pruneDefaults(config, isSelectEntity(config.entity) ? { ...defaultConfig, tap_action: 'choice' as ActionValue } : defaultConfig);
