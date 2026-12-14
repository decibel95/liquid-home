import type { RawConfig } from '../../config';

/**
 * Upgrade steps of the climate badge, keyed by the version they upgrade FROM (Liquid Climate's config_version steps,
 * shared in Liquid Climate by the dial, tile and badge). Add an entry here whenever the config
 * schema changes in a way old configs cannot satisfy.
 */
export const STEPS: Record<number, (c: RawConfig) => RawConfig> = {
  // 0 -> 1: configs written before versioning existed only get stamped.
  0: (c) => ({ ...c, config_version: 1 }),
};
