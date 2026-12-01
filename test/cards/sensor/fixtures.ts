import type { HassEntity, HomeAssistant, StatisticsRow } from '@decibel95/liquid-core';
import { FakeHistoryConnection, type RawRow } from './fake-connection';

/**
 * The sensor card states of the gate 1 boards SensorCardDark, SensorCardLight (cells 1 to 24) and SensorVariants
 * (binary cells O to V, the 7 d cells B2), with the gate 1 "Fixture data" series (49 points, one per 30 minutes, the
 * last point is the current value) and research-demo section 7. Times are relative to `now`, so the "Updated" times
 * follow the clock; the demo sensors keep HA's start time (28 Nov 09:57 in Europe/Amsterdam). Entity ids that the test
 * HA has once but the boards draw in several states get a suffix (derived, marked so). Shared by the card tests and
 * the dev harness slot.
 */

const MIN = 60_000;
const HOUR = 60 * MIN;
/** research-demo 2: last_changed of the demo sensors is the HA start. */
export const HA_START = Date.parse('2026-11-28T08:57:00Z');

export const RAMP = [
  14.3, 14.4, 14.4, 14.5, 14.4, 14.3, 14.3, 14.3, 14.5, 14.8, 15.1, 15.5, 15.8, 16.0, 16.1, 16.2, 16.3, 16.5, 16.7, 16.9, 17.3, 17.6, 17.8,
  17.9, 17.9, 17.8, 17.7, 17.5, 17.5, 17.5, 17.6, 17.6, 17.5, 17.3, 17.0, 16.7, 16.3, 16.0, 15.8, 15.6, 15.5, 15.5, 15.3, 15.1, 14.9, 14.6,
  14.3, 14.1, 14.0,
];
export const THRESHOLD = [
  22.5, 22.5, 22.4, 22.3, 22.2, 22.0, 21.8, 21.5, 21.2, 21.0, 20.6, 20.3, 20.0, 19.7, 19.4, 19.0, 18.8, 18.5, 18.2, 18.0, 17.8, 17.7, 17.6,
  17.5, 17.5, 17.5, 17.6, 17.7, 17.8, 18.0, 18.2, 18.5, 18.8, 19.0, 19.4, 19.7, 20.0, 20.3, 20.6, 21.0, 21.2, 21.5, 21.8, 22.0, 22.2, 22.3,
  22.4, 22.5, 22.5,
];
export const NEGATIVE = [
  -350, -348, -343, -335, -323, -309, -291, -272, -250, -227, -202, -176, -150, -124, -98, -73, -50, -28, -9, 9, 23, 35, 43, 48, 50, 48, 43,
  35, 23, 9, -9, -28, -50, -73, -98, -124, -150, -176, -202, -227, -250, -272, -291, -309, -323, -335, -343, -348, -350,
];

/** The THRESHOLD curve as the 24 h window ending `k` half hours later (gate 1: k 24 ends at 17.5, k 12 at 20.0). */
export const rotate = (list: number[], k: number): number[] => list.map((_, i) => list[(i + k) % 48]);

/** One expected rendering of a state (the boards' values in English). */
export interface Expect {
  value: string;
  unit?: string;
  /** The sparkline: `line` drawn, `empty` the reserved block with nothing drawn, `none` no sparkline. */
  spark: 'line' | 'empty' | 'none';
  /** The header icon band (sensorBand). */
  band: 'plain' | 'normal' | 'cool' | 'warn' | 'alert';
  /** The readout is dimmed (unavailable, unknown). */
  dim?: boolean;
}

export interface CardState {
  /** Short name: the board cell. */
  key: string;
  board: string;
  stateObj: HassEntity;
  dp?: number;
  config?: Record<string, unknown>;
  raw?: RawRow[];
  stats?: StatisticsRow[];
  /** Drawn at 320 px on the board. */
  narrow?: boolean;
  expect: Expect;
}

const iso = (ms: number) => new Date(ms).toISOString();
const ent = (entity_id: string, state: string, attributes: Record<string, unknown>, changed: number): HassEntity => ({
  entity_id,
  state,
  attributes,
  last_changed: iso(changed),
  last_updated: iso(changed),
});
const meas = (name: string, unit: string, device_class: string) => ({ friendly_name: name, unit_of_measurement: unit, device_class, state_class: 'measurement' });
const total = (name: string, unit: string, device_class: string) => ({ friendly_name: name, unit_of_measurement: unit, device_class, state_class: 'total' });

/** 49 half-hourly rows ending at `now` (the gate 1 series). */
const halfHourly = (list: (number | string)[], now: number): RawRow[] => list.map((v, i) => ({ t: now - (list.length - 1 - i) * 30 * MIN, s: String(v) }));

/** Hourly statistics over 7 days: `measurement` rows with mean, min and max of the half-hourly curve, else `state`. */
function weekStats(list: number[], now: number, measurement: boolean, base = 0, step = 0): StatisticsRow[] {
  const hour0 = Math.floor(now / HOUR) * HOUR - 168 * HOUR;
  return Array.from({ length: 168 }, (_, h) => {
    const start = hour0 + h * HOUR;
    if (!measurement) return { start, end: start + HOUR, state: Math.round((base + step * h) * 10) / 10 };
    const a = list[(h * 2) % 48];
    const b = list[(h * 2 + 1) % 48];
    const c = list[(h * 2 + 2) % 48];
    return { start, end: start + HOUR, mean: Math.round(((a + b + c) / 3) * 100) / 100, min: Math.min(a, b, c), max: Math.max(a, b, c) };
  });
}

/** Every sensor card state of the boards, at `now`. */
export function cardStates(now: number = Date.now()): CardState[] {
  // The calendar day in HA's zone, so 15:33:29 UTC is "Today, 16:33" there.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const flat = (v: string): RawRow[] => [{ t: HA_START, s: v }];
  const energy: RawRow[] = Array.from({ length: 289 }, (_, i) => ({ t: now - (288 - i) * 5 * MIN, s: (1732 + i * 0.5).toFixed(1) }));
  const gas: RawRow[] = Array.from({ length: 25 }, (_, i) => ({ t: now - (24 - i) * HOUR, s: (101.44 + i * 0.2).toFixed(2) }));
  const rules = [
    { below: 19, colour: 'cool' },
    { above: 22, colour: 'warn' },
  ];
  const unknownAt = now - 6 * HOUR;
  const binary = (key: string, board: string, id: string, state: string, cls: string | undefined, name: string, changed: number, value: string, band: Expect['band']): CardState => ({
    key,
    board,
    stateObj: ent(`binary_sensor.${id}`, state, { friendly_name: name, ...(cls ? { device_class: cls } : {}) }, changed),
    expect: { value, spark: 'none', band, ...(state === 'unavailable' ? { dim: true } : {}) },
  });
  return [
    { key: 'temperature', board: '1', stateObj: ent('sensor.outside_temperature', '15.6', meas('Outside Temperature', '°C', 'temperature'), HA_START), dp: 1, raw: flat('15.6'), expect: { value: '15.6', unit: '°C', spark: 'line', band: 'normal' } },
    { key: 'humidity', board: '2', stateObj: ent('sensor.outside_humidity', '54', meas('Outside Humidity', '%', 'humidity'), HA_START), raw: flat('54'), expect: { value: '54', unit: '%', spark: 'line', band: 'normal' } },
    { key: 'power', board: '3', stateObj: ent('sensor.power_consumption', '100', meas('Power consumption', 'W', 'power'), HA_START), dp: 0, raw: flat('100'), expect: { value: '100', unit: 'W', spark: 'line', band: 'normal' } },
    { key: 'energy', board: '4', stateObj: ent('sensor.total_energy_kwh', '1876.0', total('Total energy 1', 'kWh', 'energy'), now), dp: 2, raw: energy, expect: { value: '1,876.00', unit: 'kWh', spark: 'line', band: 'normal' } },
    { key: 'gas', board: '5', stateObj: ent('sensor.total_gas_ft3', '106.244808413184', total('Total gas 2', 'm³', 'gas'), now), dp: 2, raw: gas, expect: { value: '106.24', unit: 'm³', spark: 'line', band: 'normal' } },
    { key: 'negative', board: '6', stateObj: ent('sensor.lh_fixture_negative', '-350', meas('Grid power', 'W', 'power'), now), raw: halfHourly(NEGATIVE, now), expect: { value: '-350', unit: 'W', spark: 'line', band: 'normal' } },
    { key: 'ramp', board: '7', stateObj: ent('sensor.lh_fixture_ramp', '14.0', meas('Ramp', '°C', 'temperature'), now), dp: 1, raw: halfHourly(RAMP, now), expect: { value: '14.0', unit: '°C', spark: 'line', band: 'normal' } },
    { key: 'no_unit', board: '8', stateObj: ent('sensor.lh_fixture_no_unit', '42', { friendly_name: 'No unit sensor' }, now), expect: { value: '42', spark: 'none', band: 'normal' } },
    { key: 'threshold_cool', board: '9 (derived id)', stateObj: ent('sensor.lh_fixture_threshold_cool', '17.5', meas('Threshold sensor', '°C', 'temperature'), now), dp: 1, config: { thresholds: rules }, raw: halfHourly(rotate(THRESHOLD, 24), now), expect: { value: '17.5', unit: '°C', spark: 'line', band: 'cool' } },
    { key: 'threshold_normal', board: '10 (derived id)', stateObj: ent('sensor.lh_fixture_threshold_normal', '20.0', meas('Threshold sensor', '°C', 'temperature'), now), dp: 1, config: { thresholds: rules }, raw: halfHourly(rotate(THRESHOLD, 12), now), expect: { value: '20.0', unit: '°C', spark: 'line', band: 'normal' } },
    { key: 'threshold_warn', board: '11', stateObj: ent('sensor.lh_fixture_threshold', '22.5', meas('Threshold sensor', '°C', 'temperature'), now), dp: 1, config: { thresholds: rules }, raw: halfHourly(THRESHOLD, now), expect: { value: '22.5', unit: '°C', spark: 'line', band: 'warn' } },
    { key: 'battery_12', board: '12', stateObj: ent('sensor.outside_temperature_battery', '12', meas('Outside Temperature Battery', '%', 'battery'), HA_START), raw: flat('12'), expect: { value: '12', unit: '%', spark: 'line', band: 'warn' } },
    { key: 'battery_99', board: '13', stateObj: ent('sensor.carbon_dioxide_battery', '99', meas('Carbon dioxide Battery', '%', 'battery'), HA_START), raw: flat('99'), expect: { value: '99', unit: '%', spark: 'line', band: 'normal' } },
    { key: 'battery_8', board: '14 (derived id)', stateObj: ent('sensor.outside_temperature_battery_8', '8', meas('Outside Temperature Battery', '%', 'battery'), HA_START), raw: flat('8'), expect: { value: '8', unit: '%', spark: 'line', band: 'alert' } },
    { key: 'enum', board: '15', stateObj: ent('sensor.thermostat', 'eco', { friendly_name: 'Thermostat', device_class: 'enum', options: ['away', 'comfort', 'eco', 'sleep'] }, HA_START), expect: { value: 'Eco', spark: 'none', band: 'normal' } },
    { key: 'timestamp', board: '16', stateObj: ent('sensor.sun_next_setting', `${today}T15:33:29+00:00`, { friendly_name: 'Sun Next setting', device_class: 'timestamp' }, HA_START), expect: { value: '16:33', spark: 'none', band: 'normal' } },
    { key: 'text', board: '17', stateObj: ent('sensor.lh_fixture_text', 'Washing cycle done', { friendly_name: 'Washing machine' }, now), expect: { value: 'Washing cycle done', spark: 'none', band: 'normal' } },
    { key: 'long_value', board: '18', stateObj: ent('sensor.lh_fixture_long_value', 'Dishwasher finished the eco program, please empty the racks.', { friendly_name: 'Dishwasher' }, now), expect: { value: 'Dishwasher finished the eco program, please empty the racks.', spark: 'none', band: 'normal' } },
    { key: 'unavailable', board: '19', stateObj: ent('sensor.lh_fixture_unavailable', 'unavailable', { friendly_name: 'Unavailable sensor' }, now), expect: { value: '--', spark: 'none', band: 'plain', dim: true } },
    { key: 'unknown_empty', board: '20', stateObj: ent('sensor.backup_last_successful_automatic_backup_size', 'unknown', meas('Backup Last successful automatic backup size', 'MiB', 'data_size'), HA_START), dp: 0, raw: [{ t: HA_START, s: 'unknown' }], expect: { value: '--', spark: 'empty', band: 'plain', dim: true } },
    { key: 'unknown_past', board: '21 (derived id)', stateObj: ent('sensor.lh_fixture_ramp_unknown', 'unknown', meas('Ramp', '°C', 'temperature'), unknownAt), dp: 1, raw: [...halfHourly(RAMP, now).filter((r) => r.t < unknownAt), { t: unknownAt, s: 'unknown' }], expect: { value: '--', spark: 'line', band: 'plain', dim: true } },
    { key: 'no_history', board: '22', stateObj: ent('sensor.lh_fixture_no_history', '19.0', meas('No history sensor', '°C', 'temperature'), now), dp: 1, raw: [], expect: { value: '19.0', unit: '°C', spark: 'empty', band: 'normal' } },
    { key: 'temperature_320', board: '23', stateObj: ent('sensor.outside_temperature', '15.6', meas('Outside Temperature', '°C', 'temperature'), HA_START), dp: 1, raw: flat('15.6'), narrow: true, expect: { value: '15.6', unit: '°C', spark: 'line', band: 'normal' } },
    { key: 'energy_320', board: '24', stateObj: ent('sensor.total_energy_kwh', '1876.0', total('Total energy 1', 'kWh', 'energy'), now), dp: 2, raw: energy, narrow: true, expect: { value: '1,876.00', unit: 'kWh', spark: 'line', band: 'normal' } },
    { key: 'energy_7d', board: 'B2 (derived statistics)', stateObj: ent('sensor.total_energy_kwh_7d', '1876.0', total('Total energy 1', 'kWh', 'energy'), now), dp: 2, config: { hours_to_show: 168 }, stats: weekStats([], now, false, 1876 - 6 * 167, 6), expect: { value: '1,876.00', unit: 'kWh', spark: 'line', band: 'normal' } },
    { key: 'ramp_7d', board: 'GD5 (derived statistics)', stateObj: ent('sensor.lh_fixture_ramp_7d', '14.0', meas('Ramp', '°C', 'temperature'), now), dp: 1, config: { hours_to_show: 168 }, stats: weekStats(RAMP, now, true), expect: { value: '14.0', unit: '°C', spark: 'line', band: 'normal' } },
    binary('motion_on', 'O', 'movement_backyard', 'on', 'motion', 'Movement Backyard', HA_START, 'Detected', 'normal'),
    binary('moisture_off', 'P', 'basement_floor_wet', 'off', 'moisture', 'Basement Floor Wet', HA_START, 'Dry', 'plain'),
    binary('moisture_on', 'Q', 'lh_fixture_moisture_wet', 'on', 'moisture', 'Basement Floor Wet', now, 'Wet', 'alert'),
    binary('door_open', 'R', 'lh_fixture_door', 'on', 'door', 'Front Door', now, 'Open', 'normal'),
    binary('smoke', 'S', 'lh_fixture_smoke', 'on', 'smoke', 'Hallway Smoke', now, 'Detected', 'alert'),
    binary('battery_low', 'T', 'lh_fixture_battery_low', 'on', 'battery', 'Smoke detector battery', now, 'Low', 'alert'),
    binary('connectivity_off', 'U', 'lh_fixture_connectivity', 'off', 'connectivity', 'Router', now, 'Disconnected', 'plain'),
    binary('charging_off', 'V', 'outside_temperature_battery_charging', 'off', 'battery_charging', 'Outside Temperature Battery Charging', HA_START, 'Not charging', 'plain'),
    binary('binary_unavailable', '19 (binary)', 'lh_fixture_unavailable', 'unavailable', undefined, 'Unavailable binary sensor', now, '--', 'plain'),
  ];
}

const BINARY_WORDS: Record<string, [on: string, off: string]> = {
  motion: ['Detected', 'Clear'],
  moisture: ['Wet', 'Dry'],
  door: ['Open', 'Closed'],
  smoke: ['Detected', 'Clear'],
  battery: ['Low', 'Normal'],
  connectivity: ['Connected', 'Disconnected'],
  battery_charging: ['Charging', 'Not charging'],
};

/**
 * A stand-in for `hass.formatEntityState` in English, as HA 2026.11 formats these states: the unavailable and unknown
 * words, binary words per class, a raw enum option (no translation in the demo), numbers with `display_precision`
 * (else the decimals of the state) and the unit with a space (none before %).
 */
export function fakeFormat(entities: Record<string, { display_precision?: number }>) {
  return (stateObj: HassEntity, state?: string): string => {
    const s = state ?? stateObj.state;
    if (s === 'unavailable') return 'Unavailable';
    if (s === 'unknown') return 'Unknown';
    const a = stateObj.attributes;
    if (stateObj.entity_id.startsWith('binary_sensor.')) {
      const words = BINARY_WORDS[String(a.device_class)] ?? ['On', 'Off'];
      return s === 'on' ? words[0] : words[1];
    }
    const unit = a.unit_of_measurement as string | undefined;
    const n = Number(s);
    if (!unit && !a.state_class) return s;
    if (!Number.isFinite(n)) return s;
    const dp = entities[stateObj.entity_id]?.display_precision;
    const dot = s.indexOf('.');
    const digits = dp ?? (dot > -1 ? s.length - dot - 1 : 0);
    const value = new Intl.NumberFormat('en', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
    return unit ? `${value}${unit === '%' ? '' : ' '}${unit}` : value;
  };
}

/** A hass with the given states over a FakeHistoryConnection that holds their series. `base` fields are kept. */
export function sensorCardHass(states: CardState[], base: Partial<HomeAssistant> = {}, connection?: FakeHistoryConnection) {
  const raw: Record<string, RawRow[]> = {};
  const stats: Record<string, StatisticsRow[]> = {};
  for (const c of states) {
    if (c.raw) raw[c.stateObj.entity_id] = c.raw;
    if (c.stats) stats[c.stateObj.entity_id] = c.stats;
  }
  const conn = connection ?? new FakeHistoryConnection({ raw, stats });
  const entities: Record<string, { entity_id: string; platform: string; display_precision?: number }> = {};
  for (const c of states) entities[c.stateObj.entity_id] = { entity_id: c.stateObj.entity_id, platform: 'template', ...(c.dp === undefined ? {} : { display_precision: c.dp }) };
  const hass = {
    entities: {},
    devices: {},
    areas: {},
    language: 'en',
    themes: { darkMode: true },
    callService: async () => undefined,
    ...base,
    states: { ...(base.states ?? {}), ...Object.fromEntries(states.map((c) => [c.stateObj.entity_id, c.stateObj])) },
    connection: conn,
    locale: { ...(base.locale ?? {}), language: base.language ?? 'en', number_format: 'language', time_zone: 'server', time_format: '24' },
    config: { ...(base.config ?? {}), time_zone: 'Europe/Amsterdam', components: ['history', 'recorder'] },
  } as unknown as HomeAssistant;
  hass.entities = { ...(base.entities ?? {}), ...entities } as HomeAssistant['entities'];
  hass.formatEntityState = fakeFormat(entities);
  return { hass, connection: conn };
}
