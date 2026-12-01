import type { HassEntity, HomeAssistant, ThresholdBand } from '@decibel95/liquid-core';

/**
 * Sensor kinds and eligibility (plan 2.4 "Kind", "Sparkline eligibility"). Reads only the state object; never names
 * (research-ha "Implications" 1).
 */

/** HA's hour setting (frontend `TimeFormat`): follow the language, follow the browser, or force 12 or 24 hours. */
export type HaTimeFormat = 'language' | 'system' | '12' | '24';

/**
 * What the sensor model reads from `hass`: the core `HomeAssistant` fields (the parts API exists from HA 2026.3,
 * `config.time_zone` and `locale.time_zone` per D-27) plus HA's hour setting `locale.time_format`.
 */
export type SensorHass = Pick<HomeAssistant, 'states' | 'entities' | 'language' | 'formatEntityState' | 'formatEntityStateToParts'> & {
  config?: Pick<HomeAssistant['config'], 'time_zone'>;
  /** `time_zone` is `'server'` (use `config.time_zone`) or `'local'` (the browser zone); `time_format` is HA's hour setting. */
  locale?: NonNullable<HomeAssistant['locale']> & { time_format?: HaTimeFormat };
};

/** `binary` for `binary_sensor`; `numeric` with a unit, a state class or a numeric class; `timestamp`; else `text`. */
export type SensorKind = 'binary' | 'numeric' | 'timestamp' | 'text';

/** The colour names a threshold rule may use (`colour`, British spelling like every Liquid option). */
export type ThresholdColour = Exclude<ThresholdBand, 'normal'>;

/** One threshold rule: first match wins, numbers in the displayed unit (P4-CHO-31). */
export type Threshold = { below: number; colour: ThresholdColour } | { above: number; colour: ThresholdColour };

/**
 * The band of a sensor: `normal` is the neutral, `cool`, `warn` and `alert` come from a threshold, the battery
 * default or an alert class that is on; `plain` is a binary sensor that is off, or any sensor that is unavailable or unknown (P4-CHO-32, P4-CHO-T2).
 */
export type SensorBand = 'plain' | 'normal' | ThresholdColour;

/**
 * The numeric sensor device classes of HA core (`SensorDeviceClass` minus `NON_NUMERIC_DEVICE_CLASSES` date, enum,
 * timestamp, uptime; research-ha 1.1, 2026.11). A custom or unknown class is not numeric by itself (core treats it as
 * no class); a unit or a state class still makes such a sensor numeric.
 */
const NUMERIC_CLASSES = new Set([
  'absolute_humidity', 'apparent_power', 'aqi', 'area', 'atmospheric_pressure', 'battery', 'blood_glucose_concentration',
  'carbon_dioxide', 'carbon_monoxide', 'conductivity', 'current', 'data_rate', 'data_size', 'distance', 'duration', 'energy',
  'energy_distance', 'energy_storage', 'frequency', 'gas', 'humidity', 'illuminance', 'irradiance', 'moisture', 'monetary',
  'nitrogen_dioxide', 'nitrogen_monoxide', 'nitrous_oxide', 'ozone', 'ph', 'pm1', 'pm10', 'pm25', 'pm4', 'power', 'power_factor',
  'precipitation', 'precipitation_intensity', 'pressure', 'radon', 'reactive_energy', 'reactive_power', 'signal_strength',
  'sound_pressure', 'speed', 'sulphur_dioxide', 'temperature', 'temperature_delta', 'volatile_organic_compounds',
  'volatile_organic_compounds_parts', 'voltage', 'volume', 'volume_flow_rate', 'volume_storage', 'water', 'weight',
  'wind_direction', 'wind_speed',
]);

/** True for `sensor.*` and `binary_sensor.*` entity ids. */
export function isSensorEntity(id: unknown): id is string {
  return typeof id === 'string' && /^(binary_)?sensor\.[^.]+$/.test(id);
}

/** `unavailable` or `unknown`: the readout shows "--", the subline HA's word, and the band is `plain` (P4-CHO-33, P4-CHO-T2). */
export function isUnusable(stateObj: HassEntity): boolean {
  return stateObj.state === 'unavailable' || stateObj.state === 'unknown';
}

/**
 * The kind of a sensor state object (plan 2.4 "Kind"): `binary` for the binary_sensor domain; `timestamp` for the
 * classes timestamp and uptime; `numeric` with a unit, a state class or a numeric class (research-ha 1.3); else
 * `text` (enum, date, strings without a class, and `lh_fixture_no_unit`: a number without unit, state class or class,
 * P4-CHO-13).
 */
export function sensorKind(stateObj: HassEntity): SensorKind {
  if (stateObj.entity_id.startsWith('binary_sensor.')) return 'binary';
  const a = stateObj.attributes;
  const cls = a.device_class;
  if (cls === 'timestamp' || cls === 'uptime') return 'timestamp';
  if (cls === 'date' || cls === 'enum') return 'text';
  if (a.unit_of_measurement || a.state_class || NUMERIC_CLASSES.has(cls)) return 'numeric';
  return 'text';
}

/** A sparkline on the sensor card and the tile: numeric sensors only (D-24). The card decides per state (unavailable draws none). */
export function hasSparkline(stateObj: HassEntity): boolean {
  return sensorKind(stateObj) === 'numeric';
}

/** A sparkline on a device row: numeric sensors with `state_class: measurement` only (P4-CHO-23 A, GD13). */
export function hasRowSparkline(stateObj: HassEntity): boolean {
  return sensorKind(stateObj) === 'numeric' && stateObj.attributes.state_class === 'measurement';
}
