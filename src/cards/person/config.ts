import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { actionValue, type ActionValue } from '../tile/config';
import { isPersonEntity } from '../../people';

export { isPersonEntity };

/** The sizes of the person card (P7-CHO-2 A): the compact 56 row, or the default 120 with the battery pill. */
export type PersonSize = 'compact' | 'default';
export const PERSON_SIZES: readonly PersonSize[] = ['compact', 'default'];

/** The person card config (Liquid Home 1.0). */
export interface PersonCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** `compact` (default, one grid row of 56) or `default` (120, with the battery pill when the person's phone reports one). */
  size?: PersonSize;
  /** Draw the person's picture in the slot (default true); false or no picture draws the user glyph. */
  show_picture?: boolean;
  /** The battery sensor of the pill; unset finds the battery sensor of the person's device tracker device. */
  battery_entity?: string;
  /** Tap: HA's more-info (default); hold and double tap: none by default. */
  tap_action?: ActionValue;
  hold_action?: ActionValue;
  double_tap_action?: ActionValue;
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedPersonConfig = PersonCardConfig & {
  size: PersonSize;
  show_picture: boolean;
  tap_action: ActionValue;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.person,
  entity: '',
  size: 'compact' as PersonSize,
  show_picture: true,
  tap_action: 'more-info' as ActionValue,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/** Migrated config with every default filled in (unknown keys are kept). An option of the wrong type falls back to its default. */
export function normalizeConfig(raw: RawConfig): NormalizedPersonConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  const { battery_entity, hold_action, double_tap_action, ...rest } = cfg;
  return {
    ...rest,
    type: cfg.type,
    entity: isPersonEntity(cfg.entity) ? cfg.entity : '',
    name: typeof cfg.name === 'string' && cfg.name.trim() ? cfg.name : undefined,
    size: PERSON_SIZES.includes(cfg.size) ? cfg.size : defaultConfig.size,
    show_picture: typeof cfg.show_picture === 'boolean' ? cfg.show_picture : defaultConfig.show_picture,
    ...(typeof battery_entity === 'string' && battery_entity.trim() ? { battery_entity: battery_entity.trim() } : {}),
    tap_action: actionValue(cfg.tap_action) ?? defaultConfig.tap_action,
    ...(actionValue(hold_action) === undefined ? {} : { hold_action: actionValue(hold_action) }),
    ...(actionValue(double_tap_action) === undefined ? {} : { double_tap_action: actionValue(double_tap_action) }),
    look: withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** What an editor writes: only non-default options. */
export const pruneConfig = (config: PersonCardConfig): Partial<PersonCardConfig> => pruneDefaults(config, defaultConfig);
