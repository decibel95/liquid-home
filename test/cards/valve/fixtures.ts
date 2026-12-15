import type { HassEntity } from '@decibel95/liquid-core';

/** The clock of the fixtures. */
export const FIXTURE_NOW = '2026-12-15T14:32:05.000Z';

/** ValveEntityFeature as numbers, independent of src: OPEN 1, CLOSE 2, SET_POSITION 4, STOP 8. */
export const OPEN_CLOSE = 3;
export const WITH_POSITION = 15;

/** A valve entity state. */
export function valveEntity(id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  return {
    entity_id: id,
    state,
    attributes: { friendly_name: id.slice('valve.'.length).replace(/_/g, ' '), ...attributes },
    last_changed: FIXTURE_NOW,
    last_updated: FIXTURE_NOW,
    context: { id: '', parent_id: null, user_id: null },
  } as HassEntity;
}

/**
 * The gate 2 demo valves (HA demo names): Front Garden has no position (the pair), Back Garden reports a 40 % position
 * and supports stop, the gas main is a gas valve, Orchard is unavailable.
 */
export const valveFixtures = {
  noPosition: valveEntity('valve.front_garden', 'open', { friendly_name: 'Front Garden', supported_features: OPEN_CLOSE, reports_position: false, device_class: 'water' }),
  noPositionClosed: valveEntity('valve.front_garden', 'closed', { friendly_name: 'Front Garden', supported_features: OPEN_CLOSE, reports_position: false, device_class: 'water' }),
  position: valveEntity('valve.back_garden', 'open', { friendly_name: 'Back Garden', supported_features: WITH_POSITION, reports_position: true, current_position: 40, device_class: 'water' }),
  moving: valveEntity('valve.back_garden', 'opening', { friendly_name: 'Back Garden', supported_features: WITH_POSITION, reports_position: true, current_position: 40, device_class: 'water' }),
  gas: valveEntity('valve.gas_main', 'open', { friendly_name: 'Gas main', supported_features: OPEN_CLOSE, reports_position: false, device_class: 'gas' }),
  unavailable: valveEntity('valve.orchard', 'unavailable', { friendly_name: 'Orchard' }),
} as const;
