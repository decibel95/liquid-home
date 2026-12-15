import { THRESHOLD, type HassEntity } from '@decibel95/liquid-core';
import { deviceBattery, deviceName, type DeviceHass } from '../devices';
import { t } from '../i18n';
import { zoneTime, type SensorHass } from '../sensors';
import { stateWord } from '../toggles';

/**
 * The person card model (1.0, P7-TOK-1, P7-CHO-1, P7-CHO-2): the sub line ("Home, since 08:12"), the battery of the
 * person's phone and its band. Pure: the card draws what these return.
 */

/** The hass slice the model reads: the sensor model's one plus the device registries. */
export type PersonHass = SensorHass & Partial<Pick<DeviceHass, 'devices'>> & { localize?: (key: string, ...args: unknown[]) => string };

/** The band of a battery pill glyph (P4-TOK-8): `plain` is the foreground, `warn` at 30 % or less, `alert` at 10 % or less. */
export type BatteryBand = 'plain' | 'warn' | 'alert';

/** The pill: the sensor, its whole percent, the band and the label drawn after it (the device name, else the sensor's name). */
export interface PersonBattery {
  entityId: string;
  percent: number;
  band: BatteryBand;
  label: string;
}

/** The band of a battery percentage, with core's default battery bands (at or below, P4-CHO-10). */
export const batteryBand = (percent: number): BatteryBand =>
  percent <= THRESHOLD.battery.alert ? 'alert' : percent <= THRESHOLD.battery.warn ? 'warn' : 'plain';

/** Unknown and unavailable: no "since" and the card draws at the unavailable opacity. */
export const isUnusablePerson = (state: string): boolean => state === 'unknown' || state === 'unavailable';

/**
 * The sub line: HA's state word (Home, a zone name, Away) and, from `last_changed`, "since HH:MM" in HA's zone and hour
 * cycle. Unknown, unavailable and a missing or unreadable `last_changed` give the word alone.
 */
export function personSub(hass: PersonHass, stateObj: HassEntity): string {
  const word = stateWord(hass, stateObj);
  if (isUnusablePerson(stateObj.state)) return word;
  const changed = Date.parse(stateObj.last_changed ?? '');
  if (Number.isNaN(changed)) return word;
  return t(hass, 'person.card.since', { state: word, time: zoneTime(hass, new Date(changed)) });
}

/** The `device_trackers` attribute of a person: the entity ids in it, in order. */
export function personTrackers(stateObj: HassEntity): string[] {
  const list = stateObj.attributes.device_trackers;
  return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string' && id !== '') : [];
}

/** A battery percentage from a state: a finite number from 0 to 100, rounded; anything else undefined. */
export function batteryPercent(stateObj: HassEntity | undefined): number | undefined {
  if (!stateObj || stateObj.state.trim() === '') return undefined;
  const n = Number(stateObj.state);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n) : undefined;
}

function batteryOf(hass: PersonHass, entityId: string): PersonBattery | undefined {
  const s = hass.states[entityId];
  const percent = batteryPercent(s);
  if (!s || percent === undefined) return undefined;
  const deviceId = hass.entities?.[entityId]?.device_id;
  const label = deviceId && hass.devices?.[deviceId] ? deviceName(hass as DeviceHass, deviceId) : String(s.attributes.friendly_name ?? '') || entityId;
  return { entityId, percent, band: batteryBand(percent), label };
}

/**
 * The battery of the person (P7-TOK-1): the configured `battery_entity` when it reads as a percentage, else the first
 * battery sensor (device class battery) of the device of a device tracker of the person, in tracker order. A binary
 * battery (low or normal) has no percentage and is skipped. Undefined when none reports one.
 */
export function personBattery(hass: PersonHass, stateObj: HassEntity, configured?: string): PersonBattery | undefined {
  if (configured) return batteryOf(hass, configured);
  for (const tracker of personTrackers(stateObj)) {
    const deviceId = hass.entities?.[tracker]?.device_id;
    if (!deviceId) continue;
    const found = deviceBattery(hass as unknown as DeviceHass, deviceId);
    if (found?.kind !== 'sensor') continue;
    const battery = batteryOf(hass, found.entityId);
    if (battery) return battery;
  }
  return undefined;
}

/** The picture of the person: `entity_picture_local`, then `entity_picture`, through `hassUrl`; undefined without one. */
export function personPicture(hass: { hassUrl?: (path: string) => string }, stateObj: HassEntity | undefined): string | undefined {
  const raw = stateObj?.attributes.entity_picture_local ?? stateObj?.attributes.entity_picture;
  if (typeof raw !== 'string' || raw === '') return undefined;
  return hass.hassUrl ? hass.hassUrl(raw) : raw;
}
