import { describe, expect, it } from 'vitest';
import { hasRowSparkline, hasSparkline, isSensorEntity, isUnusable, sensorKind } from '../../src/sensors';
import { ALL_CASES, DEMO_BINARY, DEMO_SENSORS, FIXTURES } from './fixtures';

const s = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });

describe('sensor entity ids', () => {
  it('knows sensor and binary sensor ids only', () => {
    expect(isSensorEntity('sensor.a')).toBe(true);
    expect(isSensorEntity('binary_sensor.a')).toBe(true);
    expect(isSensorEntity('light.a')).toBe(false);
    expect(isSensorEntity('sensor.a.b')).toBe(false);
    expect(isSensorEntity(undefined)).toBe(false);
  });
});

describe('sensorKind', () => {
  it('covers the whole test HA set', () => {
    expect(DEMO_SENSORS).toHaveLength(23);
    expect(DEMO_BINARY).toHaveLength(3);
    expect(FIXTURES).toHaveLength(14);
  });

  it.each(ALL_CASES.map((x) => [x.stateObj.entity_id, x.kind, x] as const))('%s is %s', (_id, kind, x) => {
    expect(sensorKind(x.stateObj)).toBe(kind);
  });

  it('makes a number without unit, state class or class a text sensor (P4-CHO-13)', () => {
    expect(sensorKind(s('sensor.lh_fixture_no_unit', '42'))).toBe('text');
  });

  it('makes a numeric class numeric without a unit, and non-numeric classes never numeric', () => {
    expect(sensorKind(s('sensor.a', '7', { device_class: 'aqi' }))).toBe('numeric');
    expect(sensorKind(s('sensor.a', '7', { device_class: 'ph' }))).toBe('numeric');
    expect(sensorKind(s('sensor.a', '2026-11-28', { device_class: 'date' }))).toBe('text');
    expect(sensorKind(s('sensor.a', 'eco', { device_class: 'enum' }))).toBe('text');
    expect(sensorKind(s('sensor.a', '2026-11-28T08:57:00+00:00', { device_class: 'uptime' }))).toBe('timestamp');
  });

  it('tolerates custom and unknown classes: numeric only with a unit or a state class', () => {
    expect(sensorKind(s('sensor.a', 'x', { device_class: 'my_custom' }))).toBe('text');
    expect(sensorKind(s('sensor.a', '3', { device_class: 'my_custom', unit_of_measurement: 'u' }))).toBe('numeric');
    expect(sensorKind(s('sensor.a', '3', { state_class: 'measurement' }))).toBe('numeric');
  });

  it('keeps the kind of an unavailable or unknown sensor from its attributes', () => {
    expect(sensorKind(s('sensor.a', 'unavailable', { unit_of_measurement: '°C', device_class: 'temperature' }))).toBe('numeric');
    expect(isUnusable(s('sensor.a', 'unavailable'))).toBe(true);
    expect(isUnusable(s('sensor.a', 'unknown'))).toBe(true);
    expect(isUnusable(s('sensor.a', '0'))).toBe(false);
  });
});

describe('sparkline eligibility', () => {
  it('draws card and tile lines for numeric sensors only (D-24)', () => {
    const numeric = ALL_CASES.filter((x) => hasSparkline(x.stateObj)).map((x) => x.stateObj.entity_id);
    expect(numeric).toEqual(ALL_CASES.filter((x) => x.kind === 'numeric').map((x) => x.stateObj.entity_id));
    expect(numeric).not.toContain('sensor.lh_fixture_no_unit');
    expect(numeric).not.toContain('binary_sensor.movement_backyard');
  });

  it('draws row lines for measurement sensors only (P4-CHO-23 A)', () => {
    expect(hasRowSparkline(s('sensor.t', '21.4', { unit_of_measurement: '°C', device_class: 'temperature', state_class: 'measurement' }))).toBe(true);
    expect(hasRowSparkline(s('sensor.e', '4.82', { unit_of_measurement: 'kWh', device_class: 'energy', state_class: 'total' }))).toBe(false);
    expect(hasRowSparkline(s('sensor.e', '4.82', { unit_of_measurement: 'kWh', device_class: 'energy', state_class: 'total_increasing' }))).toBe(false);
    expect(hasRowSparkline(s('sensor.n', '42'))).toBe(false);
    expect(hasRowSparkline(s('binary_sensor.m', 'on', { device_class: 'motion' }))).toBe(false);
  });
});
