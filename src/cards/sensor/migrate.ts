import type { RawConfig } from '../../config';

/**
 * Upgrade steps of the sensor card, keyed by the version they upgrade FROM. No upgrade steps yet: config_version 1 is the first
 * schema of this card, so only the stamp.
 */
export const STEPS: Record<number, (c: RawConfig) => RawConfig> = {
  // 0 -> 1: configs without a version only get stamped (as every card).
  0: (c) => ({ ...c, config_version: 1 }),
};
