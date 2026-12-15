import type { ActionValue } from '@decibel95/liquid-core';
import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { actionValue } from '../tile/config';
import { normalizeView, type CameraView } from '../../cameras/model';

/** `camera.*` entity ids. */
export const isCameraEntity = (id: unknown): id is string => typeof id === 'string' && /^camera\.[a-z0-9_]+$/.test(id);

/** The camera card config. */
export interface CameraCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** `live` (HA's stream when the camera supports it, else a snapshot every 10 s) or `snapshot` only. */
  view?: CameraView;
  /** The name and state line under the image; the full screen button stays. */
  show_name?: boolean;
  /** Tap on the image: HA's action object or a bare action name. Default `more-info`. */
  tap_action?: ActionValue;
  /** Hold on the image. Default none. */
  hold_action?: ActionValue;
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedCameraConfig = Required<Pick<CameraCardConfig, 'type'>> & Omit<CameraCardConfig, 'entity' | 'view' | 'show_name'> & {
  entity: string;
  view: CameraView;
  show_name: boolean;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.camera,
  entity: '',
  view: 'live' as CameraView,
  show_name: true,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/** Migrated config with every default filled in (unknown keys are kept). */
export function normalizeConfig(raw: RawConfig): NormalizedCameraConfig {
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
    entity: isCameraEntity(cfg.entity) ? cfg.entity : '',
    ...(typeof cfg.name === 'string' && cfg.name.trim() ? { name: cfg.name } : { name: undefined }),
    view: normalizeView(cfg.view),
    show_name: cfg.show_name !== false,
    look: withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

export const pruneConfig = (config: CameraCardConfig): Partial<CameraCardConfig> => pruneDefaults(config, defaultConfig);
