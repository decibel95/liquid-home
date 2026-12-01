import { describe, expect, it } from 'vitest';
import { deviceName, isMainEntity, rowName, stripPrefixFromEntityName } from '../../src/devices';
import { makeDeviceHass } from './fixtures';

describe('stripPrefixFromEntityName (frontend 20250103.0 strip_prefix_from_entity_name.ts:1-33, facts 4b)', () => {
  it('strips "Multisensor " from "Multisensor Temperature"', () => {
    expect(stripPrefixFromEntityName('Multisensor Temperature', 'multisensor')).toBe('Temperature');
  });

  it('strips "multisensor: " and capitalises "battery level"', () => {
    expect(stripPrefixFromEntityName('multisensor: battery level', 'multisensor')).toBe('Battery level');
  });

  it('keeps a first word with an upper case letter as is ("iPhone battery")', () => {
    expect(stripPrefixFromEntityName('Multisensor iPhone battery', 'multisensor')).toBe('iPhone battery');
  });

  it('always capitalises a remainder without a space (substr(0, -1) quirk)', () => {
    expect(stripPrefixFromEntityName('Multisensor temperature', 'multisensor')).toBe('Temperature');
    expect(stripPrefixFromEntityName('Multisensor tEMP', 'multisensor')).toBe('TEMP');
  });

  it('cuts by the original prefix length when lower casing changes the length (DV-2)', () => {
    expect(stripPrefixFromEntityName('İstanbul Temperature', 'İstanbul'.toLowerCase())).toBe('Temperature');
    expect(stripPrefixFromEntityName('İstanbul: battery level', 'İstanbul'.toLowerCase())).toBe('Battery level');
  });

  it('gives undefined for "Multisensor" alone, an empty remainder, or no match', () => {
    expect(stripPrefixFromEntityName('Multisensor', 'multisensor')).toBeUndefined();
    expect(stripPrefixFromEntityName('Multisensor ', 'multisensor')).toBeUndefined();
    expect(stripPrefixFromEntityName('Multisensortemp', 'multisensor')).toBeUndefined();
    expect(stripPrefixFromEntityName('Temperature', 'multisensor')).toBeUndefined();
  });

  it('matches the prefix case-insensitively', () => {
    expect(stripPrefixFromEntityName('MULTISENSOR humidity', 'multisensor')).toBe('Humidity');
  });
});

describe('deviceName (research-ha 5.3)', () => {
  it('is name_by_user, else name, else model, else manufacturer, never the raw id (DV-6)', () => {
    const hass = makeDeviceHass(
      [
        { id: 'a', name: 'Multisensor', name_by_user: 'Kitchen sensor' },
        { id: 'b', name: 'Multisensor' },
        { id: 'c', name: null, model: 'MS-1', manufacturer: 'Acme' },
        { id: 'd', name: null, manufacturer: 'Acme' },
        { id: 'e', name: null },
      ],
      [],
    );
    expect(deviceName(hass, 'a')).toBe('Kitchen sensor');
    expect(deviceName(hass, 'b')).toBe('Multisensor');
    expect(deviceName(hass, 'c')).toBe('MS-1');
    expect(deviceName(hass, 'd')).toBe('Acme');
    expect(deviceName(hass, 'e')).toBe('Unnamed device');
    expect(deviceName(hass, 'missing')).toBe('missing');
  });

  it('uses the HA word for an unnamed device when hass can translate it (DV-6)', () => {
    const hass = { ...makeDeviceHass([{ id: 'e', name: null }], []), localize: (key: string) => (key === 'ui.components.device-picker.unnamed_device' ? 'Apparaat zonder naam' : '') };
    expect(deviceName(hass, 'e')).toBe('Apparaat zonder naam');
    expect(deviceName({ ...hass, localize: () => '' }, 'e')).toBe('Unnamed device');
  });
});

describe('rowName (D-12, strip branch)', () => {
  const hass = makeDeviceHass(
    [
      { id: 'm', name: 'Multisensor' },
      { id: 'u', name: 'Multisensor', name_by_user: 'Kitchen sensor' },
    ],
    [
      { id: 'sensor.new', state: '1', device_id: 'm', name: 'Temperature' },
      { id: 'sensor.main', state: '1', device_id: 'm', attributes: { friendly_name: 'Multisensor' } },
      { id: 'sensor.main_nostate', state: '', device_id: 'm' },
      { id: 'sensor.equal', state: '1', device_id: 'm', name: 'Multisensor' },
      { id: 'sensor.legacy', state: '1', device_id: 'm', name: 'Multisensor Humidity' },
      { id: 'sensor.colon', state: '1', device_id: 'm', name: 'multisensor: battery level' },
      { id: 'sensor.brand', state: '1', device_id: 'm', name: 'Multisensor iPhone battery' },
      { id: 'sensor.lower', state: '1', device_id: 'm', name: 'multisensor' },
      { id: 'sensor.friendly', state: '1', device_id: 'm', attributes: { friendly_name: 'Multisensor Pressure' } },
      { id: 'sensor.user', state: '1', device_id: 'u', name: 'Kitchen sensor Temperature' },
      { id: 'sensor.user_main', state: '1', device_id: 'u' },
    ],
  );
  const name = (id: string, device = 'm') => rowName(hass, hass.entities[id], device);

  it('passes an unprefixed name (HA 2026.4 and newer) unchanged', () => {
    expect(name('sensor.new')).toBe('Temperature');
  });

  it('shows the device name for the main entity: no name, or the device name', () => {
    expect(name('sensor.main')).toBe('Multisensor');
    expect(name('sensor.main_nostate')).toBe('Multisensor');
    expect(name('sensor.equal')).toBe('Multisensor');
    expect(isMainEntity(hass, hass.entities['sensor.main'], 'm')).toBe(true);
    expect(isMainEntity(hass, hass.entities['sensor.equal'], 'm')).toBe(true);
    expect(isMainEntity(hass, hass.entities['sensor.new'], 'm')).toBe(false);
  });

  it('strips a device prefix sent by older HA, with the cited rule', () => {
    expect(name('sensor.legacy')).toBe('Humidity');
    expect(name('sensor.colon')).toBe('Battery level');
    expect(name('sensor.brand')).toBe('iPhone battery');
  });

  it('falls back to the unstripped name when nothing remains', () => {
    expect(name('sensor.lower')).toBe('multisensor');
  });

  it('strips from the friendly name without a registry name (2025.1 has no has_entity_name)', () => {
    expect(name('sensor.friendly')).toBe('Pressure');
  });

  it("strips the user's device name", () => {
    expect(name('sensor.user', 'u')).toBe('Temperature');
    expect(name('sensor.user_main', 'u')).toBe('Kitchen sensor');
  });

  it('shows the device name for a bare registry row without name or state', () => {
    expect(rowName(hass, { entity_id: 'sensor.unknown', platform: 'x' }, 'm')).toBe('Multisensor');
  });
});
