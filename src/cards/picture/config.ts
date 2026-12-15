import type { ActionValue } from '@decibel95/liquid-core';
import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { actionValue } from '../tile/config';
import { normalizeRatio, type PictureRatio } from '../../cameras/picture';

/** An entity id (`domain.object_id`); the picture takes an image or camera entity. */
export const isPictureEntity = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(id);

/** The picture card config. */
export interface PictureCardConfig {
  type: string;
  /** Optional: an image or camera entity. */
  entity?: string;
  /** Optional: an image URL; it wins over the picture of the entity. */
  image?: string;
  /** Names the picture for screen readers. */
  name?: string;
  /** `auto` (the image's own shape), `4:3`, `16:9` or `1:1`. */
  aspect_ratio?: PictureRatio;
  /** The state badge of the entity, bottom left. */
  show_state?: boolean;
  /** Tap on the picture: HA's action object or a bare action name. Default `more-info` of the entity (none without one). */
  tap_action?: ActionValue;
  /** Hold on the picture. Default none. */
  hold_action?: ActionValue;
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedPictureConfig = Required<Pick<PictureCardConfig, 'type'>> & Omit<PictureCardConfig, 'entity' | 'image' | 'aspect_ratio' | 'show_state'> & {
  entity: string;
  image: string;
  aspect_ratio: PictureRatio;
  show_state: boolean;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.picture,
  entity: '',
  image: '',
  aspect_ratio: 'auto' as PictureRatio,
  show_state: true,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/** Migrated config with every default filled in (unknown keys are kept). */
export function normalizeConfig(raw: RawConfig): NormalizedPictureConfig {
  const migrated = migrateConfig({ type: defaultConfig.type, ...raw });
  // The actions are read again below: an invalid raw value is dropped, not passed through.
  const { tap_action: _tap, hold_action: _hold, ...cfg } = migrated;
  const tap = actionValue(migrated.tap_action);
  const hold = actionValue(migrated.hold_action);
  return {
    ...cfg,
    ...(tap !== undefined ? { tap_action: tap } : {}),
    ...(hold !== undefined ? { hold_action: hold } : {}),
    type: cfg.type,
    entity: isPictureEntity(cfg.entity) ? cfg.entity : '',
    image: typeof cfg.image === 'string' ? cfg.image.trim() : '',
    ...(typeof cfg.name === 'string' && cfg.name.trim() ? { name: cfg.name } : { name: undefined }),
    aspect_ratio: normalizeRatio(cfg.aspect_ratio),
    show_state: cfg.show_state !== false,
    look: withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** What an editor writes: only non-default options; an empty entity is not written. */
export function pruneConfig(config: PictureCardConfig): Partial<PictureCardConfig> {
  const out = pruneDefaults(config, defaultConfig);
  if (!out.entity) delete out.entity;
  return out;
}
