import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';

/** The device card config of plan section 4. */
export interface DeviceCardConfig {
  type: string;
  /** The device registry id. */
  device: string;
  name?: string;
  show_diagnostic?: boolean;
  show_hidden?: boolean;
  sparklines?: boolean;
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedDeviceConfig = DeviceCardConfig & {
  show_diagnostic: boolean;
  show_hidden: boolean;
  sparklines: boolean;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.device,
  device: '',
  show_diagnostic: true,
  show_hidden: false,
  sparklines: true,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

const GLASSES = ['theme', 'dark', 'light'] as const;
const MOTIONS = ['rich', 'subtle', 'minimal'] as const;

const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

/** A finite number, or a numeric string such as "12" or "1.5"; anything else is NaN (as the media card). */
function strictNumber(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'string' && /^\s*\d+(?:\.\d+)?\s*$/.test(v)) return Number(v);
  return NaN;
}

/** Migrated config with every default filled in and every option checked; unknown values fall back to the default. */
export function normalizeConfig(raw: RawConfig): NormalizedDeviceConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  const look = withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined);
  const blur = strictNumber(look.blur);
  return {
    ...cfg,
    type: cfg.type,
    device: typeof cfg.device === 'string' ? cfg.device : '',
    ...(typeof cfg.name === 'string' && cfg.name.trim() ? { name: cfg.name } : { name: undefined }),
    show_diagnostic: bool(cfg.show_diagnostic, defaultConfig.show_diagnostic),
    show_hidden: bool(cfg.show_hidden, defaultConfig.show_hidden),
    sparklines: bool(cfg.sparklines, defaultConfig.sparklines),
    look: {
      ...look,
      glass: (GLASSES as readonly string[]).includes(look.glass) ? look.glass : defaultLook.glass,
      blur: Number.isFinite(blur) && blur >= 0 ? blur : defaultLook.blur,
      motion: (MOTIONS as readonly string[]).includes(look.motion) ? look.motion : defaultLook.motion,
    },
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/** What an editor writes: only non-default options. */
export const pruneConfig = (config: DeviceCardConfig): Partial<DeviceCardConfig> => pruneDefaults(config, defaultConfig);
