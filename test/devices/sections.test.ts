import { describe, expect, it } from 'vitest';
import { deviceBattery, deviceRows, deviceSections, memberState, primaryEntity, type DeviceHass, type DeviceViewOptions } from '../../src/devices';
import { makeDeviceHass, multisensor, outsideTemperature } from './fixtures';

const ALL: DeviceViewOptions = { showDiagnostic: true, showHidden: false };
const ids = (hass: DeviceHass, device: string, options: DeviceViewOptions = ALL) =>
  Object.fromEntries(deviceSections(hass, device, options).map((s) => [s.key, s.members.map((m) => m.entityId)]));

const CONTROLS = ['switch.multisensor_child_lock', 'switch.multisensor_indicator_led', 'light.multisensor_light'];
const SENSORS = [
  'sensor.multisensor_temperature',
  'sensor.multisensor_humidity',
  'sensor.multisensor_pressure',
  'sensor.multisensor_illuminance',
  'sensor.multisensor_carbon_dioxide',
  'sensor.multisensor_power',
  'sensor.multisensor_energy',
  'sensor.multisensor_voltage',
  'binary_sensor.multisensor_door',
  'binary_sensor.multisensor_moisture',
  'binary_sensor.multisensor_motion',
];
const CONFIG = ['number.multisensor_humidity_offset', 'number.multisensor_reporting_interval', 'select.multisensor_sensitivity', 'number.multisensor_temperature_offset'];
const DIAGNOSTIC = ['update.multisensor_firmware', 'sensor.multisensor_last_seen', 'sensor.multisensor_link_quality', 'sensor.multisensor_signal_strength'];

describe('sections of the Multisensor (HA device page rule, P4-CHO-24 option 1, P4-CHO-25)', () => {
  it('draws Controls, Sensors, Configuration and Diagnostic in that order', () => {
    const sections = deviceSections(multisensor(), 'multisensor', ALL);
    expect(sections.map((s) => [s.key, s.collapsed])).toEqual([
      ['controls', false],
      ['sensors', false],
      ['config', true],
      ['diagnostic', true],
    ]);
  });

  it('orders Sensors by class priority, binary sensors after, then by name', () => {
    expect(ids(multisensor(), 'multisensor')).toEqual({ controls: CONTROLS, sensors: SENSORS, config: CONFIG, diagnostic: DIAGNOSTIC });
  });

  it('leaves Diagnostic out without show_diagnostic', () => {
    expect(deviceSections(multisensor(), 'multisensor', { showDiagnostic: false, showHidden: false }).map((s) => s.key)).toEqual(['controls', 'sensors', 'config']);
  });

  it('never shows event, notify or the assist domains (P4-CHO-34)', () => {
    const all = Object.values(ids(multisensor(), 'multisensor', { showDiagnostic: true, showHidden: true })).flat();
    expect(all).not.toContain('event.multisensor_button');
    expect(all).not.toContain('notify.multisensor_display');
    const assist = makeDeviceHass(
      [{ id: 'voice', name: 'Voice' }],
      ['assist_satellite.v', 'conversation.v', 'stt.v', 'tts.v', 'event.v', 'notify.v', 'media_player.v'].map((id) => ({ id, state: 'idle', device_id: 'voice', name: id })),
    );
    expect(ids(assist, 'voice')).toEqual({ controls: ['media_player.v'] });
  });

  it('shows hidden entities only with show_hidden (P4-CHO-34)', () => {
    expect(Object.values(ids(multisensor(), 'multisensor')).flat()).not.toContain('sensor.multisensor_raw_value');
    expect(ids(multisensor(), 'multisensor', { showDiagnostic: true, showHidden: true }).sensors).toEqual([...SENSORS, 'sensor.multisensor_raw_value']);
    const hiddenBy = makeDeviceHass([{ id: 'd', name: 'D' }], [{ id: 'sensor.a', state: '1', device_id: 'd', name: 'A', hidden_by: 'integration' }]);
    expect(deviceSections(hiddenBy, 'd', ALL)).toEqual([]);
    expect(ids(hiddenBy, 'd', { showDiagnostic: true, showHidden: true })).toEqual({ sensors: ['sensor.a'] });
  });

  it('puts sensor-like domains in Sensors and every other domain in Controls', () => {
    const mixed = makeDeviceHass(
      [{ id: 'd', name: 'D' }],
      ['calendar.d', 'camera.d', 'device_tracker.d', 'image.d', 'weather.d', 'button.d', 'cover.d', 'fan.d'].map((id) => ({ id, state: 'x', device_id: 'd', name: id })),
    );
    expect(ids(mixed, 'd')).toEqual({
      controls: ['button.d', 'cover.d', 'fan.d'],
      sensors: ['calendar.d', 'camera.d', 'device_tracker.d', 'image.d', 'weather.d'],
    });
  });

  it('orders a section without classes by main entity first, then by name (HA device page)', () => {
    const hass = makeDeviceHass(
      [{ id: 'd', name: 'Plug' }],
      [
        { id: 'switch.b', state: 'on', device_id: 'd', name: 'Beta' },
        { id: 'switch.a', state: 'on', device_id: 'd', name: 'Alpha' },
        { id: 'switch.main', state: 'on', device_id: 'd' },
        { id: 'sensor.z', state: '1', device_id: 'd', name: 'Zeta' },
        { id: 'sensor.main', state: '1', device_id: 'd', attributes: { friendly_name: 'Plug' } },
        { id: 'sensor.y', state: '1', device_id: 'd', name: 'Item 10' },
        { id: 'sensor.x', state: '1', device_id: 'd', name: 'Item 9' },
      ],
    );
    expect(ids(hass, 'd')).toEqual({ controls: ['switch.main', 'switch.a', 'switch.b'], sensors: ['sensor.main', 'sensor.x', 'sensor.y', 'sensor.z'] });
  });

  it('ranks class before main entity inside Sensors', () => {
    const hass = makeDeviceHass(
      [{ id: 'd', name: 'Meter' }],
      [
        { id: 'sensor.main', state: '1', device_id: 'd', attributes: { device_class: 'energy' } },
        { id: 'sensor.t', state: '1', device_id: 'd', name: 'Temperature', attributes: { device_class: 'temperature' } },
        { id: 'binary_sensor.p', state: 'off', device_id: 'd', name: 'Problem', attributes: { device_class: 'problem' } },
        { id: 'sensor.u', state: '1', device_id: 'd', name: 'Uptime', attributes: { device_class: 'uptime' } },
        { id: 'sensor.c', state: '1', device_id: 'd', name: 'Current', attributes: { device_class: 'current' } },
        { id: 'sensor.pm', state: '1', device_id: 'd', name: 'PM2.5', attributes: { device_class: 'pm25' } },
        { id: 'sensor.nostate', state: '', device_id: 'd', name: 'Arrives later' },
      ],
    );
    expect(ids(hass, 'd').sensors).toEqual(['sensor.t', 'sensor.pm', 'sensor.main', 'sensor.c', 'binary_sensor.p', 'sensor.nostate', 'sensor.u']);
  });
});

describe('empty and lone sections', () => {
  it('draws no section for a device without entities or an unknown device', () => {
    expect(deviceSections(multisensor(), 'nope', ALL)).toEqual([]);
    expect(deviceRows(multisensor(), 'nope', ALL)).toEqual([]);
  });

  it('opens a lone section, also a collapsed kind (diagnostic-only Bridge)', () => {
    const bridge = makeDeviceHass(
      [{ id: 'bridge', name: 'Bridge' }],
      [
        { id: 'sensor.bridge_signal_strength', state: '-62', device_id: 'bridge', name: 'Signal strength', entity_category: 'diagnostic', attributes: { device_class: 'signal_strength', unit_of_measurement: 'dBm', state_class: 'measurement' } },
        { id: 'binary_sensor.bridge_connectivity', state: 'on', device_id: 'bridge', name: 'Connectivity', entity_category: 'diagnostic', attributes: { device_class: 'connectivity' } },
        { id: 'sensor.bridge_last_seen', state: '2026-11-28T13:02:00+00:00', device_id: 'bridge', name: 'Last seen', entity_category: 'diagnostic', attributes: { device_class: 'timestamp' } },
        { id: 'update.bridge_firmware', state: 'off', device_id: 'bridge', name: 'Firmware', entity_category: 'diagnostic' },
      ],
    );
    expect(deviceSections(bridge, 'bridge', ALL).map((s) => [s.key, s.collapsed, s.members.length])).toEqual([['diagnostic', false, 4]]);
    expect(deviceSections(bridge, 'bridge', { showDiagnostic: false, showHidden: false })).toEqual([]);
    expect(primaryEntity(bridge, 'bridge', ALL)).toBeUndefined();
  });

  it('opens the lone Sensors section of Outside Temperature', () => {
    expect(deviceSections(outsideTemperature(), 'outside', ALL).map((s) => [s.key, s.collapsed])).toEqual([['sensors', false]]);
  });

  it('keeps Configuration collapsed when Controls exist', () => {
    const hass = makeDeviceHass(
      [{ id: 'd', name: 'D' }],
      [
        { id: 'switch.d', state: 'on', device_id: 'd', name: 'Switch' },
        { id: 'number.d', state: '1', device_id: 'd', name: 'Offset', entity_category: 'config' },
      ],
    );
    expect(deviceSections(hass, 'd', ALL).map((s) => [s.key, s.collapsed])).toEqual([
      ['controls', false],
      ['config', true],
    ]);
  });
});

describe('battery (P4-CHO-27)', () => {
  it('pins the battery sensor, also a diagnostic one, and leaves it out of every section', () => {
    expect(deviceBattery(multisensor(), 'multisensor', ALL)).toEqual({ entityId: 'sensor.multisensor_battery', kind: 'sensor' });
    expect(deviceBattery(multisensor(), 'multisensor', { showDiagnostic: false, showHidden: false })).toEqual({ entityId: 'sensor.multisensor_battery', kind: 'sensor' });
    expect(Object.values(ids(multisensor(), 'multisensor', { showDiagnostic: true, showHidden: true })).flat()).not.toContain('sensor.multisensor_battery');
  });

  it('keeps battery charging as a row (Outside Temperature)', () => {
    expect(deviceBattery(outsideTemperature(), 'outside')).toEqual({ entityId: 'sensor.outside_temperature_battery', kind: 'sensor' });
    expect(ids(outsideTemperature(), 'outside')).toEqual({ sensors: ['sensor.outside_temperature', 'binary_sensor.outside_temperature_battery_charging'] });
  });

  it('falls back to the battery binary sensor, and prefers the sensor when both exist', () => {
    const smoke = (withSensor: boolean) =>
      makeDeviceHass(
        [{ id: 'smoke', name: 'Smoke detector' }],
        [
          { id: 'binary_sensor.smoke', state: 'off', device_id: 'smoke', attributes: { device_class: 'smoke' } },
          { id: 'binary_sensor.smoke_battery_low', state: 'on', device_id: 'smoke', name: 'Battery', attributes: { device_class: 'battery' } },
          ...(withSensor ? [{ id: 'sensor.smoke_battery', state: '9', device_id: 'smoke', name: 'Battery level', attributes: { device_class: 'battery', unit_of_measurement: '%' } }] : []),
        ],
      );
    expect(deviceBattery(smoke(false), 'smoke', ALL)).toEqual({ entityId: 'binary_sensor.smoke_battery_low', kind: 'binary' });
    expect(ids(smoke(false), 'smoke')).toEqual({ sensors: ['binary_sensor.smoke'] });
    expect(deviceBattery(smoke(true), 'smoke', ALL)).toEqual({ entityId: 'sensor.smoke_battery', kind: 'sensor' });
    expect(ids(smoke(true), 'smoke')).toEqual({ sensors: ['binary_sensor.smoke', 'binary_sensor.smoke_battery_low'] });
  });

  it('counts a hidden battery only with show_hidden', () => {
    const hass = makeDeviceHass(
      [{ id: 'd', name: 'D' }],
      [
        { id: 'sensor.t', state: '20', device_id: 'd', attributes: { device_class: 'temperature', unit_of_measurement: '°C' } },
        { id: 'sensor.b', state: '50', device_id: 'd', name: 'Battery', hidden: true, attributes: { device_class: 'battery', unit_of_measurement: '%' } },
      ],
    );
    expect(deviceBattery(hass, 'd', ALL)).toBeUndefined();
    expect(deviceBattery(hass, 'd')).toBeUndefined();
    expect(deviceBattery(hass, 'd', { showDiagnostic: true, showHidden: true })).toEqual({ entityId: 'sensor.b', kind: 'sensor' });
    expect(ids(hass, 'd', { showDiagnostic: true, showHidden: true })).toEqual({ sensors: ['sensor.t'] });
  });

  it('has none without a battery class entity (class read from the state)', () => {
    const hass = makeDeviceHass([{ id: 'd', name: 'D' }], [{ id: 'sensor.b', state: '', device_id: 'd', name: 'Battery' }]);
    expect(deviceBattery(hass, 'd', ALL)).toBeUndefined();
  });
});

describe('primary entity (D-13)', () => {
  it('is the first Sensors row', () => {
    expect(primaryEntity(multisensor(), 'multisensor', ALL)).toBe('sensor.multisensor_temperature');
    expect(primaryEntity(outsideTemperature(), 'outside', ALL)).toBe('sensor.outside_temperature');
  });

  it('is the first Controls row without sensors, else none', () => {
    const plug = makeDeviceHass(
      [{ id: 'd', name: 'Plug' }],
      [
        { id: 'switch.led', state: 'on', device_id: 'd', name: 'LED' },
        { id: 'switch.main', state: 'on', device_id: 'd' },
        { id: 'number.x', state: '1', device_id: 'd', name: 'Offset', entity_category: 'config' },
      ],
    );
    expect(primaryEntity(plug, 'd', ALL)).toBe('switch.main');
    expect(primaryEntity(multisensor(), 'nope', ALL)).toBeUndefined();
  });

  it('is never the battery', () => {
    const hass = makeDeviceHass([{ id: 'd', name: 'D' }], [{ id: 'sensor.b', state: '50', device_id: 'd', attributes: { device_class: 'battery', unit_of_measurement: '%' } }]);
    expect(primaryEntity(hass, 'd', ALL)).toBeUndefined();
  });
});

describe('deviceRows (child panel, P4-CHO-29)', () => {
  it('is one flat list ranked by section, then by the order inside each section', () => {
    expect(deviceRows(multisensor(), 'multisensor', ALL).map((m) => m.entityId)).toEqual([...CONTROLS, ...SENSORS, ...CONFIG, ...DIAGNOSTIC]);
    expect(deviceRows(multisensor(), 'multisensor', { showDiagnostic: false, showHidden: false }).map((m) => m.entityId)).toEqual([...CONTROLS, ...SENSORS, ...CONFIG]);
  });

  it('keepBattery (child panel) keeps the battery entity as a row; the default and the parent sections still drop it', () => {
    const hass = makeDeviceHass(
      [{ id: 'p', name: 'P' }, { id: 'c', name: 'C', parent_device_id: 'p' }],
      [
        { id: 'sensor.c_temp', state: '20', attributes: { device_class: 'temperature', unit_of_measurement: '°C' }, device_id: 'c', name: 'Temp' },
        { id: 'sensor.c_battery', state: '80', attributes: { device_class: 'battery', unit_of_measurement: '%' }, device_id: 'c', name: 'Battery' },
      ],
    );
    expect(deviceRows(hass, 'c', ALL).map((m) => m.entityId)).toEqual(['sensor.c_temp']);
    expect(deviceRows(hass, 'c', ALL, true).map((m) => m.entityId)).toEqual(['sensor.c_temp', 'sensor.c_battery']);
    expect(deviceSections(hass, 'c', ALL).flatMap((s) => s.members.map((m) => m.entityId))).toEqual(['sensor.c_temp']);
  });

  it('lists the child device Socket', () => {
    expect(deviceRows(multisensor(), 'socket', ALL).map((m) => m.entityId)).toEqual(['switch.socket_switch']);
  });
});

describe('memberState', () => {
  it('reads the live state, undefined before it exists', () => {
    const hass = makeDeviceHass([{ id: 'd', name: 'D' }], [{ id: 'sensor.later', state: '', device_id: 'd', name: 'Later' }]);
    const [member] = deviceRows(hass, 'd', ALL);
    expect(memberState(hass, member)).toBeUndefined();
    const next = { ...hass, states: { 'sensor.later': { entity_id: 'sensor.later', state: '1', attributes: {} } } };
    expect(memberState(next, member)?.state).toBe('1');
  });
});

describe('sorting (DV-3)', () => {
  const rows = (lang: string) =>
    makeDeviceHass(
      [{ id: 'd', name: 'D' }],
      [
        { id: 'switch.a10', state: 'on', device_id: 'd', name: 'Relay 10' },
        { id: 'switch.a2', state: 'on', device_id: 'd', name: 'Relay 2' },
        { id: 'switch.a1', state: 'on', device_id: 'd', name: 'relay 1' },
      ],
      { language: lang, locale: { language: lang } },
    );

  it('builds one collator per language, whatever the number of sections and rows', () => {
    const Original = Intl.Collator;
    let built = 0;
    Intl.Collator = function (...args: ConstructorParameters<typeof Intl.Collator>) {
      built++;
      return new Original(...args);
    } as unknown as typeof Intl.Collator;
    try {
      for (let i = 0; i < 5; i++) deviceSections(rows('sv'), 'd', ALL);
      deviceSections(rows('fi'), 'd', ALL);
      expect(built).toBe(2);
    } finally {
      Intl.Collator = Original;
    }
  });

  it('sorts as before: case-insensitive and numeric', () => {
    expect(ids(rows('en'), 'd').controls).toEqual(['switch.a1', 'switch.a2', 'switch.a10']);
  });

  it('primaryEntity gives the same answer from sections that were already computed', () => {
    const hass = multisensor();
    expect(primaryEntity(hass, 'multisensor', ALL, deviceSections(hass, 'multisensor', ALL))).toBe(primaryEntity(hass, 'multisensor', ALL));
    expect(primaryEntity(hass, 'multisensor', ALL)).toBe('sensor.multisensor_temperature');
  });
});
