import type { HassEntity } from '@decibel95/liquid-core';

/** The clock of the fixtures. */
export const FIXTURE_NOW = '2026-12-15T14:32:05.000Z';

/** UpdateEntityFeature as numbers, independent of src: INSTALL 1, SPECIFIC_VERSION 2, PROGRESS 4, BACKUP 8, RELEASE_NOTES 16. */
export const F = { INSTALL: 1, SPECIFIC: 2, PROGRESS: 4, BACKUP: 8, NOTES: 16 } as const;

/** An update entity state. */
export function updateEntity(id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  return {
    entity_id: id,
    state,
    attributes: { friendly_name: id.slice('update.'.length).replace(/_/g, ' '), installed_version: '1.0.0', latest_version: '1.0.1', in_progress: false, skipped_version: null, release_summary: null, supported_features: 0, ...attributes },
    last_changed: FIXTURE_NOW,
    last_updated: FIXTURE_NOW,
    context: { id: '', parent_id: null, user_id: null },
  } as HassEntity;
}

/**
 * The gate 2 demo updates (HA demo names): Core has every feature, the bulb firmware installs without progress or backup,
 * the Zigbee router is unavailable, "No Install" cannot install.
 */
export const updateFixtures = {
  available: updateEntity('update.home_assistant_core', 'on', {
    friendly_name: 'Home Assistant Core',
    installed_version: '2026.12.1',
    latest_version: '2026.12.2',
    supported_features: F.INSTALL | F.PROGRESS | F.BACKUP | F.NOTES,
  }),
  installingProgress: updateEntity('update.home_assistant_core', 'on', {
    friendly_name: 'Home Assistant Core',
    installed_version: '2026.12.1',
    latest_version: '2026.12.2',
    in_progress: true,
    update_percentage: 40,
    supported_features: F.INSTALL | F.PROGRESS | F.BACKUP | F.NOTES,
  }),
  installingNoProgress: updateEntity('update.living_room_bulb', 'on', {
    friendly_name: 'Living Room Bulb firmware',
    installed_version: '1.0.2',
    latest_version: '1.0.3',
    in_progress: true,
    supported_features: F.INSTALL,
  }),
  bulb: updateEntity('update.living_room_bulb', 'on', { friendly_name: 'Living Room Bulb firmware', installed_version: '1.0.2', latest_version: '1.0.3', supported_features: F.INSTALL }),
  upToDate: updateEntity('update.home_assistant_core', 'off', { friendly_name: 'Home Assistant Core', installed_version: '2026.12.2', latest_version: '2026.12.2', supported_features: F.INSTALL | F.PROGRESS | F.BACKUP | F.NOTES }),
  skipped: updateEntity('update.living_room_bulb', 'off', { friendly_name: 'Living Room Bulb firmware', installed_version: '1.0.2', latest_version: '1.0.3', skipped_version: '1.0.3', supported_features: F.INSTALL }),
  unavailable: updateEntity('update.zigbee_router', 'unavailable', { friendly_name: 'Zigbee router firmware' }),
  noInstall: updateEntity('update.demo_no_install', 'on', { friendly_name: 'Demo Update No Install', installed_version: '1.94.1', latest_version: '1.94.2', supported_features: 0 }),
} as const;
