import type { HassDevice, HassEntityRegistryEntry, HomeAssistant } from '@decibel95/liquid-core';

/**
 * Registry reads of the device model (plan 2.5, D-5), shaped like the future core `registry.ts` (research-code 1.7):
 * `areaOf`, `isHiddenEntity` and `entityName` (moved from the room card, behaviour unchanged), the members and the
 * child devices of a device, memoised on the identities of `hass.entities` and `hass.devices`.
 */

/** A device in `hass.devices`; `parent_device_id` exists from HA 2026.9 (undefined before). */
export type DeviceEntry = HassDevice;

/** What the device model reads: the states and the three registries. */
export type DeviceHass = Pick<HomeAssistant, 'states' | 'entities' | 'devices' | 'areas' | 'language' | 'locale'>;

/** One entity of a device: its id and its registry row. */
export interface DeviceMember {
  entityId: string;
  entry: HassEntityRegistryEntry;
}

/** The registries the room card reads: the same ones the Liquid Climate cluster groups its rooms by. */
type Registries = Pick<HomeAssistant, 'states' | 'entities' | 'devices' | 'areas'>;

/**
 * The area of a device as HA 2026.9 and newer resolve it (`async_get_effective_area_id`): its own area, else the
 * area of its parent device (one level; a self-parent counts as no parent).
 */
export function deviceArea(hass: Partial<Registries>, deviceId: string): string | undefined {
  const device = hass.devices?.[deviceId];
  if (!device) return undefined;
  if (device.area_id) return device.area_id;
  const parent = device.parent_device_id && device.parent_device_id !== deviceId ? hass.devices?.[device.parent_device_id] : undefined;
  return parent?.area_id || undefined;
}

/** The entity's own area, else its device's effective area (own, else the parent device's). */
export function areaOf(hass: Partial<Registries>, entityId: string): string | undefined {
  const e = hass.entities?.[entityId];
  if (e?.area_id) return e.area_id;
  return e?.device_id ? deviceArea(hass, e.device_id) : undefined;
}

/** Hidden or disabled in the entity registry. */
export function isHiddenEntity(hass: Partial<Registries>, entityId: string): boolean {
  const e = hass.entities?.[entityId];
  return !!e && (e.hidden === true || !!e.hidden_by || !!e.disabled_by);
}

/** The room card's name of an entity: the friendly name, else the registry name, else the entity id. Not used for device rows (`rowName`). */
export function entityName(hass: Partial<Registries>, entityId: string): string {
  return hass.states?.[entityId]?.attributes.friendly_name || hass.entities?.[entityId]?.name || entityId;
}

const NONE: readonly never[] = Object.freeze([]);

/** Members per device id, one scan per `hass.entities` object. */
const MEMBERS = new WeakMap<object, Map<string, DeviceMember[]>>();
/** Child device ids per parent id, one scan per `hass.devices` object. */
const CHILDREN = new WeakMap<object, Map<string, string[]>>();

/**
 * The registry rows of the entities of `deviceId`, in registry order (disabled never present; hidden ones are,
 * research-ha 5.2). Memoised on the identity of `hass.entities`: the same object gives the same (frozen) array.
 */
export function deviceMembers(hass: DeviceHass, deviceId: string): readonly DeviceMember[] {
  const entities = hass.entities;
  if (!entities) return NONE;
  let index = MEMBERS.get(entities);
  if (!index) {
    index = new Map();
    for (const entry of Object.values(entities)) {
      if (!entry?.device_id) continue;
      const list = index.get(entry.device_id) ?? [];
      list.push({ entityId: entry.entity_id, entry });
      index.set(entry.device_id, list);
    }
    index.forEach((list) => Object.freeze(list));
    MEMBERS.set(entities, index);
  }
  return index.get(deviceId) ?? NONE;
}

/**
 * The ids of the child devices (`parent_device_id`, HA 2026.9 and newer; none before), in registry order.
 * `via_device_id` is connectivity, not composition, and is ignored (research-ha 6.1). Memoised on the identity of
 * `hass.devices`.
 */
export function childDevices(hass: DeviceHass, deviceId: string): readonly string[] {
  const devices = hass.devices;
  if (!devices) return NONE;
  let index = CHILDREN.get(devices);
  if (!index) {
    index = new Map();
    for (const d of Object.values(devices)) {
      if (!d?.parent_device_id || d.parent_device_id === d.id || d.disabled_by) continue;
      const list = index.get(d.parent_device_id) ?? [];
      list.push(d.id);
      index.set(d.parent_device_id, list);
    }
    index.forEach((list) => Object.freeze(list));
    CHILDREN.set(devices, index);
  }
  return index.get(deviceId) ?? NONE;
}
