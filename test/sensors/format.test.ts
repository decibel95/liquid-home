import { describe, expect, it, vi } from 'vitest';
import { NO_VALUE, displayedNumber, stateText, valueParts, type SensorHass } from '../../src/sensors';
import { DEMO_SENSORS, FIXTURES, haParts, numeric, parseLocal, sensorHass, type SensorCase } from './fixtures';

const byId = (id: string) => [...DEMO_SENSORS, ...FIXTURES].find((x) => x.stateObj.entity_id === id)!;
const hassOf = (cases: SensorCase[], extra: Record<string, unknown> = {}) => sensorHass(cases, extra) as unknown as SensorHass;

describe('valueParts without the parts API (HA before 2026.3)', () => {
  it.each([
    ['sensor.outside_temperature', '15.6', '°C'],
    ['sensor.outside_humidity', '54', '%'],
    ['sensor.power_consumption', '100', 'W'],
    ['sensor.total_energy_kwh', '1,876.00', 'kWh'],
    ['sensor.total_energy_mwh', '0.94', 'MWh'],
    ['sensor.total_gas_ft3', '106.24', 'm³'],
    ['sensor.lh_fixture_ramp', '14.0', '°C'],
    ['sensor.lh_fixture_negative', '-350', 'W'],
  ])('%s shows %s %s', (id, value, unit) => {
    const x = byId(id);
    expect(valueParts(hassOf([x]), x.stateObj)).toEqual({ value, unit });
  });

  it('follows the number format and language as HA maps them', () => {
    const x = byId('sensor.total_energy_kwh');
    const fmt = (language: string, number_format: string) => valueParts(hassOf([x], { locale: { language, number_format } }), x.stateObj).value;
    expect(fmt('nl', 'language')).toBe('1.876,00');
    expect(fmt('de', 'language')).toBe('1.876,00');
    expect(fmt('nl', 'comma_decimal')).toBe('1,876.00');
    expect(fmt('en', 'decimal_comma')).toBe('1.876,00');
    expect(fmt('en', 'none')).toBe('1876.00');
  });

  it('keeps the decimals of a string state without precision, and drops them for an integer step', () => {
    const x = numeric('21.50', undefined);
    expect(valueParts(hassOf([x]), x.stateObj).value).toBe('21.50');
    const step = numeric('5', undefined, { unit_of_measurement: 'min', step: 1 });
    expect(valueParts(hassOf([step]), step.stateObj).value).toBe('5');
  });

  it('uses formatEntityState for text and enum sensors, humanizing an untranslated enum option', () => {
    const text = byId('sensor.lh_fixture_text');
    const hass = hassOf([text], { formatEntityState: (s: { state: string }) => s.state });
    expect(valueParts(hass, text.stateObj)).toEqual({ value: 'Washing cycle done', unit: '' });
    const eco = byId('sensor.thermostat');
    expect(valueParts(hassOf([eco], { formatEntityState: (s: { state: string }) => s.state }), eco.stateObj)).toEqual({ value: 'Eco', unit: '' });
    const idle = byId('sensor.backup_backup_manager_state');
    expect(valueParts(hassOf([idle], { formatEntityState: () => 'Idle' }), idle.stateObj).value).toBe('Idle');
    expect(stateText(hassOf([eco]), { ...eco.stateObj, state: 'heating_up' })).toBe('Heating up');
  });

  it('shows a number without unit as text through formatEntityState (P4-CHO-13)', () => {
    const x = byId('sensor.lh_fixture_no_unit');
    expect(valueParts(hassOf([x], { formatEntityState: () => '42' }), x.stateObj)).toEqual({ value: '42', unit: '' });
  });

  it('formats a date sensor itself (HA returns the raw ISO date)', () => {
    const x = numeric('2026-11-28', undefined, { device_class: 'date' });
    expect(valueParts(hassOf([x]), x.stateObj).value).toBe('Nov 28, 2026');
    expect(valueParts(hassOf([x], { locale: { language: 'nl' } }), x.stateObj).value).toBe('28 nov 2026');
  });

  it('shows a timestamp as the clock time in HA zone (P4-CHO-15)', () => {
    const x = byId('sensor.sun_next_setting');
    expect(valueParts(hassOf([x]), x.stateObj)).toEqual({ value: '16:33', unit: '' });
  });
});

describe('valueParts with the parts API (HA 2026.3 and newer)', () => {
  it('takes the value and unit parts and drops literals', () => {
    const x = byId('sensor.total_energy_kwh');
    const parts = vi.fn(() => [
      { type: 'value' as const, value: '1.876,00' },
      { type: 'literal' as const, value: ' ' },
      { type: 'unit' as const, value: 'kWh' },
    ]);
    const format = vi.fn(() => 'unused');
    expect(valueParts(hassOf([x], { formatEntityStateToParts: parts, formatEntityState: format }), x.stateObj)).toEqual({ value: '1.876,00', unit: 'kWh' });
    expect(parts).toHaveBeenCalledWith(x.stateObj);
    expect(format).not.toHaveBeenCalled();
  });

  it('humanizes an untranslated enum value part', () => {
    const eco = byId('sensor.thermostat');
    const hass = hassOf([eco], { formatEntityStateToParts: () => [{ type: 'value', value: 'eco' }] });
    expect(valueParts(hass, eco.stateObj)).toEqual({ value: 'Eco', unit: '' });
  });

  it('falls back when the parts API returns nothing', () => {
    const x = byId('sensor.outside_temperature');
    expect(valueParts(hassOf([x], { formatEntityStateToParts: () => [] }), x.stateObj)).toEqual({ value: '15.6', unit: '°C' });
  });

  it('agrees with the fallback for the demo sensors in en, nl and de', () => {
    for (const language of ['en', 'nl', 'de']) {
      for (const id of ['sensor.outside_temperature', 'sensor.total_energy_kwh', 'sensor.total_gas_ft3', 'sensor.power_consumption']) {
        const x = byId(id);
        const locale = { language, number_format: 'language' };
        const withParts = valueParts(hassOf([x], { locale, formatEntityStateToParts: haParts(language, x.dp) }), x.stateObj);
        expect(valueParts(hassOf([x], { locale }), x.stateObj)).toEqual(withParts);
      }
    }
  });
});

describe('value text at render time (research-ha 1.6)', () => {
  it('calls the formatter of the hass it is given, never a cached one', () => {
    const x = byId('sensor.lh_fixture_text');
    expect(valueParts(hassOf([x], { formatEntityState: () => 'raw' }), x.stateObj).value).toBe('raw');
    expect(valueParts(hassOf([x], { formatEntityState: () => 'Wasprogramma klaar' }), x.stateObj).value).toBe('Wasprogramma klaar');
  });
});

describe('unavailable and unknown', () => {
  it('show "--" and give no number', () => {
    for (const x of [byId('sensor.lh_fixture_unavailable'), byId('sensor.backup_last_successful_automatic_backup_size'), byId('sensor.backup_next_scheduled_automatic_backup')]) {
      const hass = hassOf([x], { formatEntityState: () => 'Unknown', formatEntityStateToParts: () => [{ type: 'value', value: 'Unknown' }] });
      expect(valueParts(hass, x.stateObj)).toEqual({ value: NO_VALUE, unit: '' });
      expect(displayedNumber(hass, x.stateObj)).toBeUndefined();
    }
  });
});

describe('displayedNumber (GD9, D-9)', () => {
  it.each([
    ['21.98', 1, 22],
    ['22.02', 1, 22],
    ['22.06', 1, 22.1],
    ['1876.0', 2, 1876],
    ['0.937999999999924', 2, 0.94],
    ['106.244808413184', 2, 106.24],
    ['100', 0, 100],
    ['10.4', 0, 10],
    ['-350', undefined, -350],
    ['15.6', undefined, 15.6],
    ['93.8000000000042', undefined, 93.8000000000042],
  ])('raw %s at precision %s shows %s', (state, dp, shown) => {
    const x = numeric(state, dp);
    expect(displayedNumber(hassOf([x]), x.stateObj)).toBe(shown);
  });

  it('is undefined for text, timestamp and binary sensors', () => {
    for (const id of ['sensor.lh_fixture_no_unit', 'sensor.lh_fixture_text', 'sensor.sun_next_dawn']) {
      const x = byId(id);
      expect(displayedNumber(hassOf([x]), x.stateObj)).toBeUndefined();
    }
  });

  it('is the number the readout and the parts API show, in en, nl and de', () => {
    const cases = [numeric('21.98', 1), numeric('22.02', 1), numeric('1876.0', 2, { unit_of_measurement: 'kWh', device_class: 'energy', state_class: 'total' }), numeric('0.937999999999924', 2, { unit_of_measurement: 'MWh', device_class: 'energy', state_class: 'total' }), numeric('12', undefined, { unit_of_measurement: '%', device_class: 'battery', state_class: 'measurement' }), numeric('-350', 0, { unit_of_measurement: 'W', device_class: 'power', state_class: 'measurement' })];
    for (const language of ['en', 'nl', 'de']) {
      for (const x of cases) {
        const locale = { language, number_format: 'language' };
        const shown = displayedNumber(hassOf([x], { locale }), x.stateObj);
        const fromParts = parseLocal(haParts(language, x.dp)(x.stateObj)[0].value, language);
        const readout = parseLocal(valueParts(hassOf([x], { locale }), x.stateObj).value, language);
        expect(shown).toBe(fromParts);
        expect(shown).toBe(readout);
      }
    }
  });
});
