/**
 * Device model (plan 2.5, D-5): registry reads and members (family.ts), names (names.ts), sections, battery and the
 * primary entity (sections.ts). Shaped like the future core `registry.ts` so a later Liquid Climate migration can
 * lift it into core unchanged.
 */
export {
  areaOf,
  deviceArea,
  childDevices,
  deviceMembers,
  entityName,
  isHiddenEntity,
  type DeviceEntry,
  type DeviceHass,
  type DeviceMember,
} from './family';
export { deviceName, isMainEntity, rowName, stripPrefixFromEntityName } from './names';
export {
  deviceBattery,
  deviceRows,
  deviceSections,
  memberState,
  primaryEntity,
  type DeviceBattery,
  type DeviceSection,
  type DeviceSectionKey,
  type DeviceViewOptions,
} from './sections';
