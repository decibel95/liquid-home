import type { HassEntity } from '@decibel95/liquid-core';
import { makeDeviceHass, multisensor, outsideTemperature } from '../../devices/fixtures';
/**
 * Device card test helpers: the device fixtures of test/devices/fixtures.ts (Multisensor with its child Socket,
 * Outside Temperature) plus the live test HA devices Sun, Backup and Bridge (read from hass on the test HA,
 * lh05-exec/t1-fixtures.md), a stand-in for `hass.formatEntityState` and a fake connection.
 */

const WORDS: Record<string, string> = { unavailable: 'Unavailable', unknown: 'Unknown', on: 'On', off: 'Off' };
/** HA's English binary sensor words of the classes in the fixtures ([off, on]). */
const BINARY: Record<string, [string, string]> = {
  motion: ['Clear', 'Detected'],
  door: ['Closed', 'Open'],
  moisture: ['Dry', 'Wet'],
  battery_charging: ['Not charging', 'Charging'],
  connectivity: ['Disconnected', 'Connected'],
};

/** HA's formatted state as far as the tests need it: the HA words, a number with its unit ("48%", "21.4 °C"). */
export function formatEntityState(stateObj: HassEntity, state?: string): string {
  const s = state ?? stateObj.state;
  const words = stateObj.entity_id.startsWith('binary_sensor.') ? BINARY[String(stateObj.attributes.device_class)] : undefined;
  if (words && (s === 'on' || s === 'off')) return words[s === 'on' ? 1 : 0];
  if (stateObj.entity_id.startsWith('update.') && (s === 'on' || s === 'off')) return s === 'on' ? 'Update available' : 'Up-to-date';
  if (WORDS[s]) return WORDS[s];
  const unit = stateObj.attributes.unit_of_measurement;
  if (typeof unit !== 'string' || !unit || Number.isNaN(Number(s))) return s;
  return unit === '%' ? `${s}%` : `${s} ${unit}`;
}

const diag = { entity_category: 'diagnostic' as const };
const ts = (id: string, name: string, state: string, device: string) => ({ id, state, attributes: { device_class: 'timestamp' }, device_id: device, name, ...diag });

/** The Sun device of the test HA: six timestamp sensors, all diagnostic, no area, no model. */
export const sun = () =>
  makeDeviceHass(
    [{ id: 'sun', name: 'Sun' }],
    [
      ts('sensor.sun_next_dawn', 'Next dawn', '2026-12-02T06:38:51+00:00', 'sun'),
      ts('sensor.sun_next_dusk', 'Next dusk', '2026-12-01T16:11:56+00:00', 'sun'),
      ts('sensor.sun_next_midnight', 'Next midnight', '2026-12-01T23:25:21+00:00', 'sun'),
      ts('sensor.sun_next_noon', 'Next noon', '2026-12-01T11:24:46+00:00', 'sun'),
      ts('sensor.sun_next_rising', 'Next rising', '2026-12-02T07:18:04+00:00', 'sun'),
      ts('sensor.sun_next_setting', 'Next setting', '2026-12-01T15:32:51+00:00', 'sun'),
    ],
  );

/** The Backup device of the test HA: an event entity (never shown, P4-CHO-34) and five sensors; model, no area. */
export const backup = () =>
  makeDeviceHass(
    [{ id: 'backup', name: 'Backup', model: 'Home Assistant Backup' }],
    [
      { id: 'event.backup_automatic_backup', state: 'unknown', device_id: 'backup', name: 'Automatic backup' },
      { id: 'sensor.backup_backup_manager_state', state: 'idle', attributes: { device_class: 'enum', options: ['idle', 'create_backup'] }, device_id: 'backup', name: 'Backup Manager state' },
      { id: 'sensor.backup_next_scheduled_automatic_backup', state: 'unknown', attributes: { device_class: 'timestamp' }, device_id: 'backup', name: 'Next scheduled automatic backup' },
      { id: 'sensor.backup_last_successful_automatic_backup', state: 'unknown', attributes: { device_class: 'timestamp' }, device_id: 'backup', name: 'Last successful automatic backup' },
      { id: 'sensor.backup_last_attempted_automatic_backup', state: 'unknown', attributes: { device_class: 'timestamp' }, device_id: 'backup', name: 'Last attempted automatic backup' },
      {
        id: 'sensor.backup_last_successful_automatic_backup_size',
        state: 'unknown',
        attributes: { device_class: 'data_size', state_class: 'measurement', unit_of_measurement: 'MiB' },
        device_id: 'backup',
        name: 'Last successful automatic backup size',
      },
    ],
  );

/** The Bridge device of the test HA (lh_fixture_diag_only): area Hall, every entity diagnostic. */
export const bridge = () =>
  makeDeviceHass(
    [{ id: 'bridge', name: 'Bridge', area_id: 'hall' }],
    [
      { id: 'sensor.bridge_signal_strength', state: '-62', attributes: { device_class: 'signal_strength', state_class: 'measurement', unit_of_measurement: 'dBm' }, device_id: 'bridge', name: 'Signal strength', ...diag },
      { id: 'binary_sensor.bridge_connectivity', state: 'on', attributes: { device_class: 'connectivity' }, device_id: 'bridge', name: 'Connectivity', ...diag },
      { id: 'sensor.bridge_last_seen', state: '2026-12-01T07:22:00+00:00', attributes: { device_class: 'timestamp' }, device_id: 'bridge', name: 'Last seen', ...diag },
      { id: 'update.bridge_firmware', state: 'off', device_id: 'bridge', name: 'Firmware', ...diag },
    ],
    { areas: { hall: { area_id: 'hall', name: 'Hall' } } },
  );

/**
 * Outside Temperature as the live test HA has it: the device sits in the area Living Room, and the charging binary sensor
 * is entity_category diagnostic, so it is a collapsed Diagnostic section, not a Sensors row (the board card 1 has none).
 */
export const outsideLive = () =>
  makeDeviceHass(
    [{ id: 'outside', name: 'Outside Temperature', area_id: 'living_room', via_device_id: null }],
    [
      { id: 'sensor.outside_temperature', state: '15.6', attributes: { device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement', friendly_name: 'Outside Temperature' }, device_id: 'outside', platform: 'demo' },
      { id: 'sensor.outside_temperature_battery', state: '12', attributes: { device_class: 'battery', unit_of_measurement: '%', state_class: 'measurement' }, device_id: 'outside', name: 'Battery', platform: 'demo' },
      { id: 'binary_sensor.outside_temperature_battery_charging', state: 'off', attributes: { device_class: 'battery_charging' }, device_id: 'outside', name: 'Battery charging', platform: 'demo', ...diag },
    ],
    { areas: { living_room: { area_id: 'living_room', name: 'Living Room' } } },
  );

/** Outside Temperature with every entity unavailable (board card 9). */
export const outsideUnavailable = () => {
  const h = outsideTemperature();
  for (const id of Object.keys(h.states)) h.states[id] = { ...h.states[id], state: 'unavailable' };
  return h;
};

export { multisensor, outsideTemperature };
