import type { HassEntity } from '@decibel95/liquid-core';
import { deviceMembers, type DeviceHass, type DeviceMember } from './family';
import { isMainEntity, rowName } from './names';

/**
 * Sections, battery and primary entity of the device card (plan 2.5; P4-CHO-24 option 1, P4-CHO-25, P4-CHO-27,
 * P4-CHO-34, D-13).
 */

/** The four sections of the device card, in drawing order (P4-CHO-24 option 1). */
export type DeviceSectionKey = 'controls' | 'sensors' | 'config' | 'diagnostic';

/**
 * One drawn section: its members in order and whether it starts collapsed. `collapsed` is forced to `false` for a
 * lone non-empty section (it opens itself, there is nothing else to show).
 */
export interface DeviceSection {
  key: DeviceSectionKey;
  members: DeviceMember[];
  collapsed: boolean;
}

/** The entity pinned in the header pill (P4-CHO-27): the battery class sensor, else the battery class binary sensor. */
export interface DeviceBattery {
  entityId: string;
  kind: 'sensor' | 'binary';
}

/** The options of the device card that change which members are shown. */
export interface DeviceViewOptions {
  showDiagnostic: boolean;
  showHidden: boolean;
}

const ORDER: readonly DeviceSectionKey[] = ['controls', 'sensors', 'config', 'diagnostic'];

/** Domains the HA device page puts in Assist (`common/const.ts:44-49`); with event and notify never shown here (P4-CHO-34). */
const NOT_SHOWN = new Set(['assist_satellite', 'conversation', 'stt', 'tts', 'event', 'notify']);

/** `SENSOR_ENTITIES` of the HA frontend (`common/const.ts:34-42`): these domains go to Sensors. */
const SENSOR_DOMAINS = new Set(['sensor', 'binary_sensor', 'calendar', 'camera', 'device_tracker', 'image', 'weather']);

/**
 * Class priority inside Sensors (P4-CHO-25): temperature, humidity, pressure, illuminance, air quality, power,
 * energy, voltage, current; then binary sensors; then every other entity.
 */
const CLASS_PRIORITY: readonly (readonly string[])[] = [
  ['temperature'],
  ['humidity', 'absolute_humidity'],
  ['pressure', 'atmospheric_pressure'],
  ['illuminance'],
  [
    'aqi', 'carbon_dioxide', 'carbon_monoxide', 'nitrogen_dioxide', 'nitrogen_monoxide', 'nitrous_oxide', 'ozone', 'pm1', 'pm10',
    'pm25', 'pm4', 'radon', 'sulphur_dioxide', 'volatile_organic_compounds', 'volatile_organic_compounds_parts',
  ],
  ['power'],
  ['energy'],
  ['voltage'],
  ['current'],
];
const BINARY_RANK = CLASS_PRIORITY.length;
const OTHER_RANK = BINARY_RANK + 1;

const domainOf = (entityId: string): string => entityId.slice(0, entityId.indexOf('.'));

function classOf(hass: DeviceHass, member: DeviceMember): unknown {
  return hass.states?.[member.entityId]?.attributes.device_class;
}

/** The HA device page section of a member (`device_entity_category.ts:17-40`), or undefined when it is never shown. */
function sectionOf(member: DeviceMember): DeviceSectionKey | undefined {
  const domain = domainOf(member.entityId);
  if (NOT_SHOWN.has(domain)) return undefined;
  if (member.entry.entity_category === 'config') return 'config';
  if (member.entry.entity_category === 'diagnostic') return 'diagnostic';
  return SENSOR_DOMAINS.has(domain) ? 'sensors' : 'controls';
}

/** Shown under the hidden rule: disabled never; hidden (`hidden` or `hidden_by`) only with `showHidden` (P4-CHO-34). */
function shown(member: DeviceMember, showHidden: boolean): boolean {
  const e = member.entry;
  if (e.disabled_by) return false;
  return showHidden || !(e.hidden === true || !!e.hidden_by);
}

/**
 * The battery entity of the device, or undefined; it is pinned in the header and not repeated as a row. The first
 * `sensor` with device class battery, else the first such `binary_sensor` (HA `findBatteryEntity`, research-ha 6.3).
 * As in HA the entity category does not matter (a diagnostic battery is still pinned); a hidden one counts only with
 * `options.showHidden` (the same hidden rule as `deviceSections`). battery_charging is never the battery.
 */
export function deviceBattery(hass: DeviceHass, deviceId: string, options?: DeviceViewOptions): DeviceBattery | undefined {
  const members = deviceMembers(hass, deviceId).filter((m) => shown(m, options?.showHidden ?? false) && classOf(hass, m) === 'battery');
  const sensor = members.find((m) => domainOf(m.entityId) === 'sensor');
  if (sensor) return { entityId: sensor.entityId, kind: 'sensor' };
  const binary = members.find((m) => domainOf(m.entityId) === 'binary_sensor');
  return binary ? { entityId: binary.entityId, kind: 'binary' } : undefined;
}

function sensorRank(hass: DeviceHass, member: DeviceMember): number {
  const domain = domainOf(member.entityId);
  if (domain === 'binary_sensor') return BINARY_RANK;
  const cls = domain === 'sensor' ? classOf(hass, member) : undefined;
  const rank = typeof cls === 'string' ? CLASS_PRIORITY.findIndex((group) => group.includes(cls)) : -1;
  return rank >= 0 ? rank : OTHER_RANK;
}

/** One collator per language: constructing one per comparison is slow, and a section sorts many rows. */
const COLLATORS = new Map<string, Intl.Collator>();

function collatorFor(lang: string | undefined): Intl.Collator {
  const key = lang ?? '';
  let collator = COLLATORS.get(key);
  if (!collator) {
    collator = new Intl.Collator(lang, { sensitivity: 'base', numeric: true });
    COLLATORS.set(key, collator);
  }
  return collator;
}

/**
 * Sorts a section in place: Sensors by class priority first; then main entities first (HA device page); then by row
 * name in HA's language; the entity id breaks ties.
 */
function sortSection(hass: DeviceHass, deviceId: string, key: DeviceSectionKey, members: DeviceMember[]): void {
  const lang = hass.locale?.language || hass.language || undefined;
  const collator = collatorFor(lang);
  const rows = members.map((m) => ({
    m,
    rank: key === 'sensors' ? sensorRank(hass, m) : 0,
    main: isMainEntity(hass, m.entry, deviceId) ? 0 : 1,
    name: rowName(hass, m.entry, deviceId),
  }));
  rows.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.main - b.main ||
      collator.compare(a.name, b.name) ||
      (a.m.entityId < b.m.entityId ? -1 : a.m.entityId > b.m.entityId ? 1 : 0),
  );
  rows.forEach((r, i) => (members[i] = r.m));
}

/**
 * The sections to draw: Controls, Sensors, Configuration (collapsed), Diagnostic (collapsed, only with
 * `showDiagnostic`); empty sections are left out, and a lone section opens itself. The assist domains, event and
 * notify are never shown; hidden entities only with `showHidden`. The battery entity (`deviceBattery`) is excluded
 * from every section: it is pinned in the header, not a row.
 */
export function deviceSections(hass: DeviceHass, deviceId: string, options: DeviceViewOptions, keepBattery = false): DeviceSection[] {
  const battery = keepBattery ? undefined : deviceBattery(hass, deviceId, options)?.entityId;
  const groups: Record<DeviceSectionKey, DeviceMember[]> = { controls: [], sensors: [], config: [], diagnostic: [] };
  for (const m of deviceMembers(hass, deviceId)) {
    if (m.entityId === battery || !shown(m, options.showHidden)) continue;
    const key = sectionOf(m);
    if (!key || (key === 'diagnostic' && !options.showDiagnostic)) continue;
    groups[key].push(m);
  }
  const sections = ORDER.filter((key) => groups[key].length).map((key) => {
    sortSection(hass, deviceId, key, groups[key]);
    return { key, members: groups[key], collapsed: key === 'config' || key === 'diagnostic' };
  });
  if (sections.length === 1) sections[0].collapsed = false;
  return sections;
}

/**
 * The flat member list of a device for the child panel (P4-CHO-29): the same members and filter as `deviceSections`
 * (battery excluded unless `keepBattery`), ranked by the section order of plan 2.5 (controls, sensors, config, diagnostic) and the order
 * inside each section, no sub-sections.
 * A child device has no pill, so `keepBattery` (the child panel) keeps its battery entity as a row (RH3 decision 10).
 */
export function deviceRows(hass: DeviceHass, deviceId: string, options: DeviceViewOptions, keepBattery = false): DeviceMember[] {
  return deviceSections(hass, deviceId, options, keepBattery).flatMap((s) => s.members);
}

/**
 * The primary entity (D-13): the first Sensors row, else the first Controls row, else undefined (the card draws
 * `gauge`). Its class icon is the header icon. The battery entity is never a row, so never primary. A caller that
 * already holds the `deviceSections` of this device passes them, so they are not computed twice.
 */
export function primaryEntity(
  hass: DeviceHass,
  deviceId: string,
  options: DeviceViewOptions,
  sections: readonly DeviceSection[] = deviceSections(hass, deviceId, options),
): string | undefined {
  const first = (key: DeviceSectionKey) => sections.find((s) => s.key === key)?.members[0]?.entityId;
  return first('sensors') ?? first('controls');
}

/** The state object of a member, undefined while it has no state yet. */
export function memberState(hass: DeviceHass, member: DeviceMember): HassEntity | undefined {
  return hass.states?.[member.entityId];
}
