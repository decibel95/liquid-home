import { describe, expect, it } from 'vitest';
import { areaOf, childDevices, deviceArea, deviceMembers, entityName, isHiddenEntity, type DeviceHass } from '../../src/devices';
import * as room from '../../src/cards/room/members';
import { makeDeviceHass, multisensor, MULTISENSOR_ROWS } from './fixtures';

describe('device members', () => {
  it('lists the entities with this device_id, hidden ones included, in registry order', () => {
    const ids = deviceMembers(multisensor(), 'multisensor').map((m) => m.entityId);
    expect(ids).toEqual(MULTISENSOR_ROWS.filter((r) => r.device_id === 'multisensor').map((r) => r.id));
    expect(ids).toContain('sensor.multisensor_raw_value');
    expect(ids).not.toContain('switch.socket_switch');
  });

  it('carries the registry row of each member', () => {
    const m = deviceMembers(multisensor(), 'multisensor').find((x) => x.entityId === 'sensor.multisensor_temperature')!;
    expect(m.entry.name).toBe('Temperature');
  });

  it('is empty for an unknown device, and when registries are missing', () => {
    expect(deviceMembers(multisensor(), 'nope')).toEqual([]);
    const bare = { states: {} } as unknown as DeviceHass;
    expect(() => deviceMembers(bare, 'x')).not.toThrow();
    expect(deviceMembers(bare, 'x')).toEqual([]);
    expect(childDevices(bare, 'x')).toEqual([]);
  });

  it('returns a frozen list (shared by the memo)', () => {
    expect(Object.isFrozen(deviceMembers(multisensor(), 'multisensor'))).toBe(true);
  });
});

describe('child devices', () => {
  it('finds children by parent_device_id (HA 2026.9 and newer)', () => {
    expect(childDevices(multisensor(), 'multisensor')).toEqual(['socket']);
    expect(deviceMembers(multisensor(), 'socket').map((m) => m.entityId)).toEqual(['switch.socket_switch']);
  });

  it('skips disabled child devices', () => {
    const h = multisensor();
    const devices = { ...h.devices, socket: { ...h.devices!.socket, disabled_by: 'user' } };
    expect(childDevices({ ...h, devices } as DeviceHass, 'multisensor')).toEqual([]);
  });

  it('ignores via_device_id (connectivity, not composition)', () => {
    expect(childDevices(multisensor(), 'multisensor')).not.toContain('remote');
    expect(deviceMembers(multisensor(), 'multisensor').map((m) => m.entityId)).not.toContain('sensor.remote_battery');
  });

  it('skips a device that is its own parent (DV-1)', () => {
    const h = makeDeviceHass([{ id: 'loop', name: 'Loop', parent_device_id: 'loop' }], []);
    expect(childDevices(h, 'loop')).toEqual([]);
  });

  it('finds none before HA 2026.9 (no parent_device_id field at all)', () => {
    const old = makeDeviceHass(
      [
        { id: 'hub', name: 'Hub' },
        { id: 'node', name: 'Node', via_device_id: 'hub' },
      ],
      [{ id: 'sensor.node', state: '1', device_id: 'node' }],
    );
    expect(childDevices(old, 'hub')).toEqual([]);
    expect(childDevices(old, 'node')).toEqual([]);
  });

  it('has no children for a child device', () => {
    expect(childDevices(multisensor(), 'socket')).toEqual([]);
  });
});

describe('memo on registry identities', () => {
  it('returns the same members for the same hass.entities object, also on a new hass', () => {
    const a = multisensor();
    const first = deviceMembers(a, 'multisensor');
    expect(deviceMembers(a, 'multisensor')).toBe(first);
    expect(deviceMembers({ ...a, states: {} }, 'multisensor')).toBe(first);
  });

  it('rebuilds when hass.entities is replaced', () => {
    const a = multisensor();
    const first = deviceMembers(a, 'multisensor');
    const entities = { ...a.entities, 'sensor.multisensor_new': { entity_id: 'sensor.multisensor_new', platform: 'x', device_id: 'multisensor' } };
    const next = deviceMembers({ ...a, entities }, 'multisensor');
    expect(next).not.toBe(first);
    expect(next.map((m) => m.entityId)).toContain('sensor.multisensor_new');
  });

  it('keys children on hass.devices', () => {
    const a = multisensor();
    const first = childDevices(a, 'multisensor');
    expect(childDevices({ ...a, entities: {} }, 'multisensor')).toBe(first);
    const devices = { ...a.devices, plug: { id: 'plug', name: 'Plug', parent_device_id: 'multisensor' } };
    const next = childDevices({ ...a, devices }, 'multisensor');
    expect(next).not.toBe(first);
    expect(next).toEqual(['socket', 'plug']);
  });

  it('reads states live: a state change keeps the members', () => {
    const a = multisensor();
    const members = deviceMembers(a, 'multisensor');
    const b = { ...a, states: { ...a.states, 'sensor.multisensor_temperature': { entity_id: 'sensor.multisensor_temperature', state: '22.0', attributes: {} } } };
    expect(deviceMembers(b, 'multisensor')).toBe(members);
  });
});

describe('helpers moved from the room card (behaviour unchanged)', () => {
  const hass = makeDeviceHass(
    [{ id: 'dev', name: 'Lamp', area_id: 'kitchen' }],
    [
      { id: 'light.own', state: 'on', device_id: 'dev', area_id: 'living_room', attributes: { friendly_name: 'Own area' } },
      { id: 'light.dev', state: 'on', device_id: 'dev', name: 'Registry name' },
      { id: 'light.hidden', state: 'on', hidden: true },
      { id: 'light.hidden_by', state: 'on', hidden_by: 'user' },
      { id: 'light.disabled', state: '', disabled_by: 'user' },
    ],
  );

  it('areaOf: own area, else the device area', () => {
    expect(areaOf(hass, 'light.own')).toBe('living_room');
    expect(areaOf(hass, 'light.dev')).toBe('kitchen');
    expect(areaOf(hass, 'light.none')).toBeUndefined();
  });

  it('areaOf: a child device without an area takes the parent area (HA 2026.9, DV area)', () => {
    const h = makeDeviceHass(
      [
        { id: 'parent', name: 'Parent', area_id: 'kitchen' },
        { id: 'child', name: 'Child', parent_device_id: 'parent' },
        { id: 'placed', name: 'Placed', parent_device_id: 'parent', area_id: 'living_room' },
        { id: 'orphan', name: 'Orphan', parent_device_id: 'nobody' },
        { id: 'self', name: 'Self', parent_device_id: 'self' },
      ],
      [
        { id: 'sensor.child', state: '1', device_id: 'child' },
        { id: 'sensor.placed', state: '1', device_id: 'placed' },
        { id: 'sensor.own', state: '1', device_id: 'child', area_id: 'bedroom' },
        { id: 'sensor.orphan', state: '1', device_id: 'orphan' },
        { id: 'sensor.self', state: '1', device_id: 'self' },
      ],
    );
    expect(areaOf(h, 'sensor.child')).toBe('kitchen');
    expect(areaOf(h, 'sensor.placed')).toBe('living_room');
    expect(areaOf(h, 'sensor.own')).toBe('bedroom');
    expect(areaOf(h, 'sensor.orphan')).toBeUndefined();
    expect(areaOf(h, 'sensor.self')).toBeUndefined();
    expect(deviceArea(h, 'child')).toBe('kitchen');
    expect(deviceArea(h, 'parent')).toBe('kitchen');
    expect(deviceArea(h, 'missing')).toBeUndefined();
  });

  it('isHiddenEntity: hidden, hidden_by or disabled_by', () => {
    expect(isHiddenEntity(hass, 'light.hidden')).toBe(true);
    expect(isHiddenEntity(hass, 'light.hidden_by')).toBe(true);
    expect(isHiddenEntity(hass, 'light.disabled')).toBe(true);
    expect(isHiddenEntity(hass, 'light.dev')).toBe(false);
    expect(isHiddenEntity(hass, 'light.none')).toBe(false);
  });

  it('entityName: friendly name, then registry name, then id', () => {
    expect(entityName(hass, 'light.own')).toBe('Own area');
    expect(entityName(hass, 'light.dev')).toBe('Registry name');
    expect(entityName(hass, 'light.none')).toBe('light.none');
  });

  it('are the same functions the room card exports', () => {
    expect(room.areaOf).toBe(areaOf);
    expect(room.isHiddenEntity).toBe(isHiddenEntity);
    expect(room.entityName).toBe(entityName);
  });
});
