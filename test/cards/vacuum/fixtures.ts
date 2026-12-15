import type { HassEntity } from '@decibel95/liquid-core';

/**
 * Vacuum and mower card fixtures: the HA demo vacuum and lawn mower in each state of the gate 2 prototype (docked,
 * cleaning, error, unavailable), with their feature bits and a battery sensor on the same device. Names are never
 * production names.
 */
export interface RobotCell {
  key: string;
  stateObj: HassEntity;
}

export const FIXTURE_NOW = '2026-12-03T14:02:00Z';

/** HA's VacuumEntityFeature of the demo vacuum: PAUSE 4, STOP 8, RETURN_HOME 16, FAN_SPEED 32, STATE 4096, START 8192. */
export const DEMO_VACUUM_FEATURES = 4 + 8 + 16 + 32 + 4096 + 8192;
/** HA's LawnMowerEntityFeature of the demo mower: START_MOWING 1, PAUSE 2, DOCK 4. */
export const DEMO_MOWER_FEATURES = 1 + 2 + 4;

export const FAN_SPEEDS = ['Silent', 'Standard', 'Medium', 'Turbo'];

export function robotEntity(entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  return { entity_id, state, attributes, last_changed: FIXTURE_NOW, last_updated: FIXTURE_NOW } as unknown as HassEntity;
}

export const VACUUM_ID = 'vacuum.lh_fixture_vacuum';
export const MOWER_ID = 'lawn_mower.lh_fixture_mower';
export const VACUUM_BATTERY_ID = 'sensor.lh_fixture_vacuum_battery';
export const MOWER_BATTERY_ID = 'sensor.lh_fixture_mower_battery';

/** The demo vacuum in `state` (its own fixture id), with the demo feature set and fan speeds. */
export const vacuumIn = (state: string, attributes: Record<string, unknown> = {}, id = VACUUM_ID): HassEntity =>
  robotEntity(id, state, { friendly_name: 'Demo vacuum', supported_features: DEMO_VACUUM_FEATURES, fan_speed_list: FAN_SPEEDS, fan_speed: 'Medium', ...attributes });

/** The demo lawn mower in `state`. */
export const mowerIn = (state: string, attributes: Record<string, unknown> = {}, id = MOWER_ID): HassEntity =>
  robotEntity(id, state, { friendly_name: 'Demo lawn mower', supported_features: DEMO_MOWER_FEATURES, ...attributes });

/** A battery sensor (device_class battery, percent). */
export const batterySensor = (id: string, level: string): HassEntity => robotEntity(id, level, { device_class: 'battery', unit_of_measurement: '%', friendly_name: 'Battery' });

/** The registry slice of the fixtures: each robot and its battery sensor on one device. */
export const FIXTURE_ENTITIES = {
  [VACUUM_ID]: { entity_id: VACUUM_ID, device_id: 'dev_vacuum' },
  [VACUUM_BATTERY_ID]: { entity_id: VACUUM_BATTERY_ID, device_id: 'dev_vacuum' },
  [MOWER_ID]: { entity_id: MOWER_ID, device_id: 'dev_mower' },
  [MOWER_BATTERY_ID]: { entity_id: MOWER_BATTERY_ID, device_id: 'dev_mower' },
};

export function vacuumCells(): RobotCell[] {
  return [
    { key: 'docked', stateObj: vacuumIn('docked') },
    { key: 'cleaning', stateObj: vacuumIn('cleaning') },
    { key: 'returning', stateObj: vacuumIn('returning') },
    { key: 'paused', stateObj: vacuumIn('paused') },
    { key: 'error', stateObj: vacuumIn('error') },
    { key: 'unavailable', stateObj: vacuumIn('unavailable') },
  ];
}

export function mowerCells(): RobotCell[] {
  return [
    { key: 'docked', stateObj: mowerIn('docked') },
    { key: 'mowing', stateObj: mowerIn('mowing') },
    { key: 'returning', stateObj: mowerIn('returning') },
    { key: 'paused', stateObj: mowerIn('paused') },
    { key: 'error', stateObj: mowerIn('error') },
    { key: 'unavailable', stateObj: mowerIn('unavailable') },
  ];
}
