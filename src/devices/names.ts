import type { HassEntityRegistryEntry, HomeAssistant } from '@decibel95/liquid-core';
import type { DeviceHass } from './family';

/** Names of the device card (plan 2.5 "Names", D-12 strip branch, facts 4b). */

/** HA's word for a device without a name (`ui.components.device-picker.unnamed_device`), the fallback when hass has no translation. */
const UNNAMED_DEVICE = 'Unnamed device';

/**
 * The device name: the user's name, else the registry name, else the model, else the manufacturer, else HA's
 * unnamed-device word (research-ha 5.3); never the raw id. An id with no device in the registry is returned as is.
 */
export function deviceName(hass: Pick<DeviceHass, 'devices'> & Partial<Pick<HomeAssistant, 'localize'>>, deviceId: string): string {
  const d = hass.devices?.[deviceId];
  if (!d) return deviceId;
  return d.name_by_user || d.name || d.model || d.manufacturer || hass.localize?.('ui.components.device-picker.unnamed_device') || UNNAMED_DEVICE;
}

const SUFFIXES = [' ', ': '];

const hasUpperCase = (str: string): boolean => str.toLowerCase() !== str;

/**
 * The length of the start of `name` whose lower case is `lowerPrefix`. Lower casing can change the length ("İ" gives
 * two characters), so cutting by the lower case prefix length would cut the wrong place.
 */
function originalLength(name: string, lowerPrefix: string): number {
  for (let n = 1; n <= name.length; n++) if (name.slice(0, n).toLowerCase() === lowerPrefix) return n;
  return lowerPrefix.length;
}

/**
 * The HA frontend rule `stripPrefixFromEntityName` (`src/common/entity/strip_prefix_from_entity_name.ts:1-33` at
 * frontend 20250103.0), exactly except that the remainder is cut by the original (not lower cased) prefix length: `prefix` (already lower case) followed by " " or ": " at the start of the name,
 * case-insensitive; a non-empty remainder is returned as is when its first word has an upper case letter, else with
 * its first character upper-cased. The first word is `substr(0, indexOf(" "))`, so a remainder without a space is
 * always capitalised. No match or an empty remainder gives undefined.
 */
export function stripPrefixFromEntityName(entityName: string, prefix: string): string | undefined {
  const lowerCasedEntityName = entityName.toLowerCase();
  for (const suffix of SUFFIXES) {
    const lowerCasedPrefixWithSuffix = `${prefix}${suffix}`;
    if (lowerCasedEntityName.startsWith(lowerCasedPrefixWithSuffix)) {
      const newName = entityName.substring(originalLength(entityName, lowerCasedPrefixWithSuffix));
      if (newName.length) {
        return hasUpperCase(newName.substr(0, newName.indexOf(' '))) ? newName : newName[0].toUpperCase() + newName.slice(1);
      }
    }
  }
  return undefined;
}

/** The name a row starts from: the registry name, else the friendly name (facts 4b: 2025.1 has no `has_entity_name`). */
function ownName(hass: DeviceHass, entry: HassEntityRegistryEntry): string | undefined {
  return entry.name || hass.states?.[entry.entity_id]?.attributes.friendly_name || undefined;
}

/** The device's main entity: no name of its own, or a name equal to the device name (HA device page, research-ha 6.4). */
export function isMainEntity(hass: DeviceHass, entry: HassEntityRegistryEntry, deviceId: string): boolean {
  const name = ownName(hass, entry);
  return !name || name === deviceName(hass, deviceId);
}

/**
 * The name of a device row (D-12, resolved to the strip branch, facts 4b). The main entity (no name, or the device
 * name) shows the device name. Else the device name prefix is stripped with the frontend rule
 * (`stripPrefixFromEntityName` with the lower-cased device name, as `ha-device-entities-card.ts:174-185` at
 * 20250103.0), falling back to the unstripped own name (newer frontend rule, research-ha 6.4 step 4; not `friendly_name` as
 * `ha-device-entities-card` does). HA 2026.4 and newer send unprefixed names, which pass unchanged.
 */
export function rowName(hass: DeviceHass, entry: HassEntityRegistryEntry, deviceId: string): string {
  const device = deviceName(hass, deviceId);
  const name = ownName(hass, entry);
  if (!name || name === device) return device;
  return stripPrefixFromEntityName(name, device.toLowerCase()) || name;
}
