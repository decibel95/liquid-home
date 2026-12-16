import type { HassEntity } from '@decibel95/liquid-core';
import type { TintKind } from '../generic';

/** `vacuum.*` entity ids (plan 2.3.1). */
export const isVacuumEntity = (id: unknown): id is string => typeof id === 'string' && /^vacuum\.[a-z0-9_]+$/.test(id);

/**
 * The tint kind of a vacuum state (P6-COL-2, P6-CHO-5 A, P7-COL-2): cleaning and returning neutral, docked, idle and
 * paused plain (HA's inactive set), error alert, unavailable and unknown plain. A state outside the list is plain
 * (never a colour of its own).
 */
export const vacuumKind = (state: string): TintKind => (state === 'cleaning' || state === 'returning' ? 'neutral' : state === 'error' ? 'alert' : 'plain');

/** HA's `VacuumEntityFeature` bits this card reads (PAUSE 4, STOP 8, RETURN_HOME 16, FAN_SPEED 32, STATE 4096, START 8192). */
export const VACUUM_FEATURE = { PAUSE: 4, STOP: 8, RETURN_HOME: 16, FAN_SPEED: 32, STATE: 4096, START: 8192 } as const;

/** What a button of the vacuum and mower cards does. `dock` is `return_to_base` or `dock`. */
export type RobotAction = 'start' | 'pause' | 'stop' | 'dock';

/** The buttons of a robot card (P7-CHO-6 A, P7-CON-4): which show and which are enabled. */
export interface RobotControls<P extends 'start' | 'pause' | 'stop' = 'start' | 'pause' | 'stop'> {
  /** The slot of the compact tile and the first button of row 2: what it does, or null when the entity cannot do it. */
  primary: P | null;
  primaryEnabled: boolean;
  /** The return to dock button shows (the option is on and the entity has the feature). */
  dock: boolean;
  /** Dimmed 0.3 and disabled while docked, returning or unavailable. */
  dockEnabled: boolean;
  /** The fan speed chip shows (vacuum only). */
  fan: boolean;
  fanEnabled: boolean;
}

/** True when `supported_features` has the bit set (a missing or non-numeric attribute has none). */
export function hasFeature(stateObj: HassEntity, bit: number): boolean {
  const features = Number(stateObj.attributes.supported_features);
  return Number.isFinite(features) && (features & bit) !== 0;
}

/** The `fan_speed_list` of a vacuum: its strings in HA's order, empty when the attribute is not a list. */
export function fanSpeeds(stateObj: HassEntity): string[] {
  const list = stateObj.attributes.fan_speed_list;
  return Array.isArray(list) ? list.filter((v): v is string => typeof v === 'string' && v !== '') : [];
}

/** The current `fan_speed`, or undefined when the entity reports none. */
export function currentFanSpeed(stateObj: HassEntity): string | undefined {
  const speed = stateObj.attributes.fan_speed;
  return typeof speed === 'string' && speed !== '' ? speed : undefined;
}

/** A fan speed as a word: hyphens and underscores become spaces, the first letter is a capital, the rest stays as given. */
export function prettyFan(raw: string): string {
  const words = raw.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The i18n key of a fan speed (`vacuum.fanSpeeds.<name>`): lower case, spaces, hyphens and underscores as one underscore; null when nothing usable is left. */
export function fanKey(raw: string): string | null {
  const name = raw.trim().toLowerCase().replace(/[\s_-]+/g, '_');
  return /^[a-z0-9_]+$/.test(name) ? `vacuum.fanSpeeds.${name}` : null;
}

/**
 * The label of a fan speed: `labels[raw]` (the `fan_labels` option) first, then the translation of a common value
 * (`translate` returns undefined for a key it has no string for), else the prettified raw value. The raw value is what
 * goes to the service; this is only what is shown.
 */
export function fanLabel(raw: string, labels?: Readonly<Record<string, string>>, translate?: (key: string) => string | undefined): string {
  const custom = labels && Object.prototype.hasOwnProperty.call(labels, raw) ? labels[raw] : undefined;
  if (typeof custom === 'string' && custom.trim() !== '') return custom;
  const key = fanKey(raw);
  const translated = key ? translate?.(key) : undefined;
  if (translated) return translated;
  return prettyFan(raw) || raw;
}

/**
 * Which buttons the vacuum card shows and which are enabled (P7-CHO-6 A, P7-CHO-7 A, P7-CON-4). While cleaning the first
 * button is Pause (the PAUSE feature), or Stop when the entity has STOP and lacks PAUSE (there is no option that forces
 * stop); in every other state it is Start (the START feature). A button the entity cannot do is not shown. Unavailable
 * disables everything; Return to dock is also disabled while docked or returning.
 */
export function vacuumControls(stateObj: HassEntity, options: { dock: boolean; fan: boolean }): RobotControls {
  const state = stateObj.state;
  const unavailable = state === 'unavailable';
  let primary: RobotControls['primary'] = null;
  if (state === 'cleaning') {
    if (hasFeature(stateObj, VACUUM_FEATURE.PAUSE)) primary = 'pause';
    else if (hasFeature(stateObj, VACUUM_FEATURE.STOP)) primary = 'stop';
  } else if (hasFeature(stateObj, VACUUM_FEATURE.START)) {
    primary = 'start';
  }
  return {
    primary,
    primaryEnabled: !unavailable,
    dock: options.dock && hasFeature(stateObj, VACUUM_FEATURE.RETURN_HOME),
    dockEnabled: !unavailable && state !== 'docked' && state !== 'returning',
    fan: options.fan && hasFeature(stateObj, VACUUM_FEATURE.FAN_SPEED) && fanSpeeds(stateObj).length > 0,
    fanEnabled: !unavailable,
  };
}

/** What the sub line is made of: the state word is HA's, the battery is a percentage or null, `alert` styles the word. */
export interface RobotSub {
  battery: number | null;
  /** An error: the word is drawn in the warn text style (the prototype `w` class). */
  alert: boolean;
}

/**
 * The parts of the sub line (prototype robotSub). The battery follows the word only while it means something: not for
 * unavailable, unknown, error (the word alone) or returning (the word alone), and only with the option on and a level.
 */
export function robotSubParts(state: string, battery: number | null, showBattery: boolean): RobotSub {
  const bare = state === 'unavailable' || state === 'unknown' || state === 'error' || state === 'returning';
  return { battery: showBattery && !bare ? battery : null, alert: state === 'error' };
}

/** The slice of hass the battery lookup reads. */
export interface RobotHass {
  states: Record<string, HassEntity | undefined>;
  entities?: Record<string, { device_id?: string | null } | undefined>;
}

/** The sensors of each device, per `hass.entities` object (HA replaces it when the registry changes), so a hass tick does not scan it again. */
const SENSORS_BY_DEVICE = new WeakMap<object, Map<string, string[]>>();

/** The sorted ids of the sensors that belong to `device` in `entities`, remembered per entities object and device. */
function deviceSensors(entities: NonNullable<RobotHass['entities']>, device: string): string[] {
  let byDevice = SENSORS_BY_DEVICE.get(entities);
  if (!byDevice) SENSORS_BY_DEVICE.set(entities, (byDevice = new Map()));
  let ids = byDevice.get(device);
  if (!ids) byDevice.set(device, (ids = Object.keys(entities).filter((id) => id.startsWith('sensor.') && entities[id]?.device_id === device).sort()));
  return ids;
}

/**
 * The entities that may hold the battery of `entityId`, in the order they are tried: the configured `battery_entity`
 * alone, else the sensors with `device_class: battery` on the same device (hass.entities), sorted by id. Neither
 * vacuum nor lawn_mower has a battery attribute, so there is nothing else to read. The device's sensors are looked up
 * once per `hass.entities` object; only the device class is read from the states on each call.
 */
export function batteryCandidates(hass: RobotHass, entityId: string, configured?: string): string[] {
  if (configured) return [configured];
  const device = hass.entities?.[entityId]?.device_id;
  if (!device || !hass.entities) return [];
  return deviceSensors(hass.entities, device).filter((id) => hass.states[id]?.attributes.device_class === 'battery');
}

/** A battery state as a whole percentage clamped to 0 to 100, or null when it is not a number. */
function percent(stateObj: HassEntity | undefined): number | null {
  const raw = stateObj?.state;
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n))) : null;
}

/** The battery level in percent of a vacuum or mower: the first candidate with a numeric state, else null (nothing is shown). */
export function batteryLevel(hass: RobotHass, entityId: string, configured?: string): number | null {
  for (const id of batteryCandidates(hass, entityId, configured)) {
    const level = percent(hass.states[id]);
    if (level !== null) return level;
  }
  return null;
}
