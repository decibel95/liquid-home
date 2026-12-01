import type { HassDevice, HassEntity, HassEntityRegistryEntry } from '@decibel95/liquid-core';
import type { DeviceHass } from '../../src/devices';

type Row = { id: string; state: string; attributes?: Record<string, unknown> } & Partial<HassEntityRegistryEntry>;

/** A device hass from devices and rows (`name` undefined = no own name). Registry order = row order; state '' = no state yet. */
export function makeDeviceHass(devices: HassDevice[], rows: Row[], extra: Record<string, unknown> = {}): DeviceHass {
  const states: Record<string, HassEntity> = {};
  const entities: Record<string, HassEntityRegistryEntry> = {};
  for (const { id, state, attributes, ...entry } of rows) {
    entities[id] = { entity_id: id, platform: 'lh_fixture_device', ...entry };
    if (state !== '') states[id] = { entity_id: id, state, attributes: attributes ?? {} };
  }
  return {
    states,
    entities,
    devices: Object.fromEntries(devices.map((d) => [d.id, d])),
    areas: { kitchen: { area_id: 'kitchen', name: 'Kitchen' } },
    language: 'en',
    locale: { language: 'en' },
    ...extra,
  } as DeviceHass;
}

const meas = (device_class: string, unit: string) => ({ device_class, unit_of_measurement: unit, state_class: 'measurement' });
const D = 'multisensor';

/**
 * The Multisensor fixture: items-D (16 entities, child device Socket) completed with the plan 2.12 prototype set
 * (Indicator LED, voltage, carbon dioxide, configuration and diagnostic rows, the hidden Raw value) plus an event and
 * a notify entity (never shown, P4-CHO-34). Rows are in a scrambled registry order on purpose. Names are as HA 2026.4
 * and newer send them (unprefixed).
 */
export const MULTISENSOR_ROWS: Row[] = [
  { id: 'sensor.multisensor_voltage', state: '230.1', attributes: meas('voltage', 'V'), device_id: D, name: 'Voltage' },
  { id: 'select.multisensor_sensitivity', state: 'medium', device_id: D, name: 'Sensitivity', entity_category: 'config' },
  { id: 'binary_sensor.multisensor_motion', state: 'on', attributes: { device_class: 'motion' }, device_id: D, name: 'Motion' },
  { id: 'sensor.multisensor_energy', state: '4.82', attributes: { device_class: 'energy', unit_of_measurement: 'kWh', state_class: 'total' }, device_id: D, name: 'Energy' },
  { id: 'switch.multisensor_indicator_led', state: 'on', device_id: D, name: 'Indicator LED' },
  { id: 'sensor.multisensor_signal_strength', state: '-62', attributes: meas('signal_strength', 'dBm'), device_id: D, name: 'Signal strength', entity_category: 'diagnostic' },
  { id: 'sensor.multisensor_power', state: '12.5', attributes: meas('power', 'W'), device_id: D, name: 'Power' },
  { id: 'sensor.multisensor_battery', state: '87', attributes: meas('battery', '%'), device_id: D, name: 'Battery', entity_category: 'diagnostic' },
  { id: 'number.multisensor_temperature_offset', state: '0.5', attributes: { unit_of_measurement: '°C' }, device_id: D, name: 'Temperature offset', entity_category: 'config' },
  { id: 'binary_sensor.multisensor_door', state: 'off', attributes: { device_class: 'door' }, device_id: D, name: 'Door' },
  { id: 'sensor.multisensor_illuminance', state: '320', attributes: meas('illuminance', 'lx'), device_id: D, name: 'Illuminance' },
  { id: 'switch.multisensor_child_lock', state: 'off', device_id: D, name: 'Child lock' },
  { id: 'sensor.multisensor_last_seen', state: '2026-11-28T13:02:00+00:00', attributes: { device_class: 'timestamp' }, device_id: D, name: 'Last seen', entity_category: 'diagnostic' },
  { id: 'sensor.multisensor_carbon_dioxide', state: '640', attributes: meas('carbon_dioxide', 'ppm'), device_id: D, name: 'Carbon dioxide' },
  { id: 'number.multisensor_humidity_offset', state: '0', attributes: { unit_of_measurement: '%' }, device_id: D, name: 'Humidity offset', entity_category: 'config' },
  { id: 'sensor.multisensor_pressure', state: '1013', attributes: meas('pressure', 'hPa'), device_id: D, name: 'Pressure' },
  { id: 'event.multisensor_button', state: 'unknown', attributes: { device_class: 'button' }, device_id: D, name: 'Button' },
  { id: 'light.multisensor_light', state: 'on', device_id: D, name: 'Light' },
  { id: 'sensor.multisensor_raw_value', state: '511', attributes: { state_class: 'measurement' }, device_id: D, name: 'Raw value', hidden: true },
  { id: 'binary_sensor.multisensor_moisture', state: 'off', attributes: { device_class: 'moisture' }, device_id: D, name: 'Moisture' },
  { id: 'sensor.multisensor_link_quality', state: '180', attributes: { unit_of_measurement: 'lqi', state_class: 'measurement' }, device_id: D, name: 'Link quality', entity_category: 'diagnostic' },
  { id: 'sensor.multisensor_humidity', state: '48', attributes: meas('humidity', '%'), device_id: D, name: 'Humidity' },
  { id: 'notify.multisensor_display', state: 'unknown', device_id: D, name: 'Display' },
  { id: 'number.multisensor_reporting_interval', state: '10', attributes: { unit_of_measurement: 'min' }, device_id: D, name: 'Reporting interval', entity_category: 'config' },
  { id: 'sensor.multisensor_temperature', state: '21.4', attributes: meas('temperature', '°C'), device_id: D, name: 'Temperature' },
  { id: 'update.multisensor_firmware', state: 'off', device_id: D, name: 'Firmware', entity_category: 'diagnostic' },
  { id: 'switch.socket_switch', state: 'on', device_id: 'socket' },
  { id: 'sensor.remote_battery', state: '55', attributes: meas('battery', '%'), device_id: 'remote', name: 'Battery' },
];

export const MULTISENSOR_DEVICES: HassDevice[] = [
  { id: D, name: 'Multisensor', area_id: 'kitchen', model: 'MS-1', parent_device_id: null },
  { id: 'socket', name: 'Socket', parent_device_id: D },
  // Reached through the Multisensor (connectivity): not a child (research-ha 6.1).
  { id: 'remote', name: 'Remote', via_device_id: D, parent_device_id: null },
];

export const multisensor = (extra?: Record<string, unknown>) => makeDeviceHass(MULTISENSOR_DEVICES, MULTISENSOR_ROWS, extra);

/** research-demo section 4: Outside Temperature (main temperature entity, battery 12 %, battery charging). */
export const outsideTemperature = () =>
  makeDeviceHass(
    [{ id: 'outside', name: 'Outside Temperature', via_device_id: null }],
    [
      { id: 'sensor.outside_temperature', state: '15.6', attributes: { ...meas('temperature', '°C'), friendly_name: 'Outside Temperature' }, device_id: 'outside', platform: 'demo' },
      { id: 'sensor.outside_temperature_battery', state: '12', attributes: meas('battery', '%'), device_id: 'outside', name: 'Battery', platform: 'demo' },
      { id: 'binary_sensor.outside_temperature_battery_charging', state: 'off', attributes: { device_class: 'battery_charging' }, device_id: 'outside', name: 'Battery charging', platform: 'demo' },
    ],
  );
