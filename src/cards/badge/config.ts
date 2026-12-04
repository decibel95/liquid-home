import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { actionValue, sheetConfig as tileSheetConfig, type ActionValue, type TileSheetConfig } from '../tile/config';
import { parseThresholds, type Threshold } from '../../sensors';
import { normalizeLook } from '../sensor/config';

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
  /** Only the round icon, without name and value (as the Liquid Climate badge). */
  icon_only?: boolean;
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
  return {
    ...rest,
    ...(thresholds === undefined ? {} : { thresholds: parseThresholds(thresholds) }),
    type: cfg.type,
    entity: typeof cfg.entity === 'string' ? cfg.entity : '',
    name: typeof cfg.name === 'string' && cfg.name ? cfg.name : undefined,
    tap_action: actionValue(cfg.tap_action) ?? defaultConfig.tap_action,
    icon_only: cfg.icon_only === true,
    look: normalizeLook(cfg.look),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** The card config a badge opens as a sheet (light, cover, fan, media or sensor card by the entity's domain): its options without the badge's own keys. */
export function sheetConfig(cfg: BadgeConfig): TileSheetConfig {
  const { icon_only: _icon, hold_action: _hold, double_tap_action: _double, ...rest } = cfg;
  return tileSheetConfig(rest);
}

/** What an editor writes: only non-default options. */
export const pruneConfig = (config: BadgeConfig): Partial<BadgeConfig> => pruneDefaults(config, defaultConfig);
