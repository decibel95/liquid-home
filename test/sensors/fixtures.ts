import type { HassEntity } from '@decibel95/liquid-core';
import type { SensorKind } from '../../src/sensors';

/** One sensor of the test HA: its state object, its registry `display_precision` and the kind plan 2.4 gives it. */
export interface SensorCase {
  stateObj: HassEntity;
  dp?: number;
  kind: SensorKind;
}

const LAST = '2026-11-28T08:57:00+00:00';

function c(entity_id: string, state: string, attributes: Record<string, unknown>, kind: SensorKind, dp?: number): SensorCase {
  return { stateObj: { entity_id, state, attributes, last_changed: LAST, last_updated: LAST }, dp, kind };
}

const m = (unit: string, device_class: string, extra: Record<string, unknown> = {}) => ({ unit_of_measurement: unit, device_class, state_class: 'measurement', ...extra });
const tot = (unit: string, device_class: string) => ({ unit_of_measurement: unit, device_class, state_class: 'total' });
const ts = { device_class: 'timestamp' };

/** research-demo 2a to 2e: the 23 demo sensors of the test HA (2026.11.2). */
export const DEMO_SENSORS: SensorCase[] = [
  c('sensor.outside_temperature', '15.6', m('°C', 'temperature'), 'numeric', 1),
  c('sensor.outside_humidity', '54', m('%', 'humidity'), 'numeric'),
  c('sensor.outside_temperature_battery', '12', m('%', 'battery'), 'numeric'),
  c('sensor.carbon_dioxide_battery', '99', m('%', 'battery'), 'numeric'),
  c('sensor.power_consumption', '100', m('W', 'power'), 'numeric', 0),
  c('sensor.carbon_dioxide', '54', m('ppm', 'carbon_dioxide'), 'numeric'),
  c('sensor.carbon_monoxide', '54', m('ppm', 'carbon_monoxide'), 'numeric'),
  c('sensor.total_energy_kwh', '1876.0', tot('kWh', 'energy'), 'numeric', 2),
  c('sensor.total_energy_mwh', '0.937999999999924', tot('MWh', 'energy'), 'numeric', 2),
  c('sensor.total_gas_m3', '93.8000000000042', tot('m³', 'gas'), 'numeric', 2),
  c('sensor.total_gas_ft3', '106.244808413184', tot('m³', 'gas'), 'numeric', 2),
  c('sensor.sun_next_dawn', '2026-12-01T06:37:37+00:00', ts, 'timestamp'),
  c('sensor.sun_next_dusk', '2026-11-30T16:12:26+00:00', ts, 'timestamp'),
  c('sensor.sun_next_midnight', '2026-11-30T23:24:58+00:00', ts, 'timestamp'),
  c('sensor.sun_next_noon', '2026-12-01T11:24:46+00:00', ts, 'timestamp'),
  c('sensor.sun_next_rising', '2026-12-01T07:16:42+00:00', ts, 'timestamp'),
  c('sensor.sun_next_setting', '2026-11-30T15:33:29+00:00', ts, 'timestamp'),
  c('sensor.backup_last_attempted_automatic_backup', 'unknown', ts, 'timestamp'),
  c('sensor.backup_last_successful_automatic_backup', 'unknown', ts, 'timestamp'),
  c('sensor.backup_next_scheduled_automatic_backup', 'unknown', ts, 'timestamp'),
  c('sensor.thermostat', 'eco', { device_class: 'enum', options: ['away', 'comfort', 'eco', 'sleep'] }, 'text'),
  c('sensor.backup_backup_manager_state', 'idle', { device_class: 'enum', options: ['idle', 'create_backup', 'blocked', 'receive_backup', 'restore_backup'] }, 'text'),
  c('sensor.backup_last_successful_automatic_backup_size', 'unknown', m('MiB', 'data_size'), 'numeric', 0),
];

/** research-demo section 3: the three demo binary sensors. */
export const DEMO_BINARY: SensorCase[] = [
  c('binary_sensor.basement_floor_wet', 'off', { device_class: 'moisture' }, 'binary'),
  c('binary_sensor.movement_backyard', 'on', { device_class: 'motion' }, 'binary'),
  c('binary_sensor.outside_temperature_battery_charging', 'off', { device_class: 'battery_charging' }, 'binary'),
];

/** Gate 1 "Fixture data" and plan 2.12: the template fixtures (states as on the boards). */
export const FIXTURES: SensorCase[] = [
  c('sensor.lh_fixture_ramp', '14.0', m('°C', 'temperature'), 'numeric', 1),
  c('sensor.lh_fixture_threshold', '22.5', m('°C', 'temperature'), 'numeric', 1),
  c('sensor.lh_fixture_negative', '-350', m('W', 'power'), 'numeric'),
  c('sensor.lh_fixture_text', 'Washing cycle done', {}, 'text'),
  c('sensor.lh_fixture_long_value', 'Dishwasher finished the eco program, please empty the racks.', {}, 'text'),
  c('sensor.lh_fixture_no_unit', '42', {}, 'text'),
  c('sensor.lh_fixture_no_history', '19.0', m('°C', 'temperature'), 'numeric', 1),
  c('sensor.lh_fixture_unavailable', 'unavailable', {}, 'text'),
  c('binary_sensor.lh_fixture_unavailable', 'unavailable', {}, 'binary'),
  c('binary_sensor.lh_fixture_door', 'on', { device_class: 'door' }, 'binary'),
  c('binary_sensor.lh_fixture_smoke', 'on', { device_class: 'smoke' }, 'binary'),
  c('binary_sensor.lh_fixture_battery_low', 'on', { device_class: 'battery' }, 'binary'),
  c('binary_sensor.lh_fixture_connectivity', 'off', { device_class: 'connectivity' }, 'binary'),
  c('binary_sensor.lh_fixture_moisture_wet', 'on', { device_class: 'moisture' }, 'binary'),
];

export const ALL_CASES = [...DEMO_SENSORS, ...DEMO_BINARY, ...FIXTURES];

/** A sensor hass with the cases' states and precisions; `extra` overrides any field. */
export function sensorHass(cases: SensorCase[], extra: Record<string, unknown> = {}) {
  return {
    states: Object.fromEntries(cases.map((x) => [x.stateObj.entity_id, x.stateObj])),
    entities: Object.fromEntries(
      cases.map((x) => [x.stateObj.entity_id, { entity_id: x.stateObj.entity_id, platform: 'demo', ...(x.dp === undefined ? {} : { display_precision: x.dp }) }]),
    ),
    language: 'en',
    locale: { language: 'en', number_format: 'language', time_zone: 'server', time_format: '24' },
    config: { time_zone: 'Europe/Amsterdam' },
    ...extra,
  };
}

/** A numeric state with a precision, for the displayed number and band tests. */
export function numeric(state: string, dp: number | undefined, attributes: Record<string, unknown> = m('°C', 'temperature')): SensorCase {
  return c('sensor.x', state, attributes, 'numeric', dp);
}

/** HA's frontend parts formatter for a numeric state (`compute_state_display.ts` numeric branch), for the cross-check. */
export function haParts(language: string, dp: number | undefined) {
  return (stateObj: HassEntity) => {
    const unit = stateObj.attributes.unit_of_measurement as string | undefined;
    const n = Number(stateObj.state);
    const opts = dp === undefined ? { maximumFractionDigits: 2 } : { minimumFractionDigits: dp, maximumFractionDigits: dp };
    const value = new Intl.NumberFormat(language, opts).format(n);
    return [{ type: 'value' as const, value }, ...(unit ? [{ type: 'literal' as const, value: unit === '%' ? '' : ' ' }, { type: 'unit' as const, value: unit }] : [])];
  };
}

/** Parses a number written in `language` (test only; the product never parses locale text, D-9). */
export function parseLocal(text: string, language: string): number {
  const parts = new Intl.NumberFormat(language).formatToParts(12345.6);
  const group = parts.find((p) => p.type === 'group')?.value ?? ',';
  const decimal = parts.find((p) => p.type === 'decimal')?.value ?? '.';
  return Number(text.split(group).join('').replace(decimal, '.').replace('−', '-'));
}
