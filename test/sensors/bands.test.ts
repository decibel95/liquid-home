import { ALERT_CLASSES, THRESHOLD } from '@decibel95/liquid-core';
import { describe, expect, it, vi } from 'vitest';
import { displayedNumber, parseThresholds, sensorBand, valueParts, type SensorHass, type Threshold } from '../../src/sensors';
import { DEMO_BINARY, DEMO_SENSORS, FIXTURES, numeric, parseLocal, sensorHass, type SensorCase } from './fixtures';

const hassOf = (cases: SensorCase[], extra: Record<string, unknown> = {}) => sensorHass(cases, extra) as unknown as SensorHass;
const band = (x: SensorCase, rules?: Threshold[], extra?: Record<string, unknown>) => sensorBand(hassOf([x], extra), x.stateObj, rules);
const byId = (id: string) => [...DEMO_SENSORS, ...DEMO_BINARY, ...FIXTURES].find((x) => x.stateObj.entity_id === id)!;
const battery = (state: string, dp?: number) => numeric(state, dp, { unit_of_measurement: '%', device_class: 'battery', state_class: 'measurement' });
const bin = (device_class: string, state: string): SensorCase => ({ stateObj: { entity_id: 'binary_sensor.x', state, attributes: { device_class } }, kind: 'binary' });

describe('threshold rules (P4-CHO-31)', () => {
  const rules: Threshold[] = [{ below: 19, colour: 'cool' }, { above: 22, colour: 'warn' }];

  it('bands the three threshold fixture states with the gate 1 example rules', () => {
    expect(band(numeric('22.5', 1), rules)).toBe('warn');
    expect(band(numeric('17.5', 1), rules)).toBe('cool');
    expect(band(numeric('20.0', 1), rules)).toBe('normal');
  });

  it('takes the first rule that matches', () => {
    expect(band(numeric('23', 1), [{ above: 20, colour: 'warn' }, { above: 22, colour: 'alert' }])).toBe('warn');
    expect(band(numeric('23', 1), [{ above: 22, colour: 'alert' }, { above: 20, colour: 'warn' }])).toBe('alert');
  });

  it('includes the edge (at or below, at or above)', () => {
    expect(band(numeric('19.0', 1), rules)).toBe('cool');
    expect(band(numeric('19.1', 1), rules)).toBe('normal');
    expect(band(numeric('22.0', 1), rules)).toBe('warn');
    expect(band(numeric('21.9', 1), rules)).toBe('normal');
  });

  it('works for negative numbers', () => {
    expect(band(byId('sensor.lh_fixture_negative'), [{ below: -100, colour: 'cool' }])).toBe('cool');
  });

  it('wins over the battery defaults', () => {
    expect(band(battery('12'), [{ below: 5, colour: 'alert' }])).toBe('normal');
  });

  it('never bands text, timestamp or binary sensors', () => {
    expect(band(byId('sensor.lh_fixture_no_unit'), [{ above: 0, colour: 'alert' }])).toBe('normal');
    expect(band(byId('sensor.sun_next_dawn'), [{ above: 0, colour: 'alert' }])).toBe('normal');
    expect(band(bin('motion', 'on'), [{ above: 0, colour: 'alert' }])).toBe('normal');
  });
});

describe('battery defaults (P4-CHO-10)', () => {
  it('is alert at or below 10 and warn at or below 30, inclusive', () => {
    expect(THRESHOLD.battery).toEqual({ alert: 10, warn: 30 });
    expect(band(battery('8'))).toBe('alert');
    expect(band(battery('10'))).toBe('alert');
    expect(band(battery('11'))).toBe('warn');
    expect(band(battery('30'))).toBe('warn');
    expect(band(battery('31'))).toBe('normal');
  });

  it('bands the demo batteries: 12 % warn, 99 % normal', () => {
    expect(band(byId('sensor.outside_temperature_battery'))).toBe('warn');
    expect(band(byId('sensor.carbon_dioxide_battery'))).toBe('normal');
  });

  it('uses the displayed number at the edges', () => {
    expect(band(battery('10.4', 0))).toBe('alert');
    expect(band(battery('10.6', 0))).toBe('warn');
    expect(band(battery('30.4', 0))).toBe('warn');
    expect(band(battery('30.6', 0))).toBe('normal');
  });

  it('leaves other numeric sensors normal without rules', () => {
    expect(band(byId('sensor.outside_temperature'))).toBe('normal');
    expect(band(byId('sensor.lh_fixture_negative'))).toBe('normal');
  });
});

describe('binary sensors (P4-CHO-32)', () => {
  it.each(ALERT_CLASSES.map((c) => [c]))('%s on is alert, off is plain', (c) => {
    expect(band(bin(c, 'on'))).toBe('alert');
    expect(band(bin(c, 'off'))).toBe('plain');
  });

  it('is normal when another class is on, plain when off', () => {
    expect(band(byId('binary_sensor.movement_backyard'))).toBe('normal');
    expect(band(byId('binary_sensor.basement_floor_wet'))).toBe('plain');
    expect(band(byId('binary_sensor.lh_fixture_moisture_wet'))).toBe('alert');
    expect(band(byId('binary_sensor.lh_fixture_smoke'))).toBe('alert');
    expect(band(byId('binary_sensor.lh_fixture_battery_low'))).toBe('alert');
    expect(band(byId('binary_sensor.lh_fixture_door'))).toBe('normal');
    expect(band(byId('binary_sensor.lh_fixture_connectivity'))).toBe('plain');
    expect(band(bin('battery_charging', 'on'))).toBe('normal');
  });
});

describe('unavailable and unknown are plain (P4-CHO-33, P4-CHO-T2)', () => {
  it('is plain whatever the class or rules', () => {
    expect(band(battery('unavailable'))).toBe('plain');
    expect(band(battery('unknown'), [{ below: 50, colour: 'alert' }])).toBe('plain');
    expect(band(bin('smoke', 'unavailable'))).toBe('plain');
    expect(band(byId('binary_sensor.lh_fixture_unavailable'))).toBe('plain');
  });
});

describe('banding on the displayed number (GD9, prototype section 4 jitter)', () => {
  const RAW = ['21.98', '21.99', '22.00', '22.01', '22.02', '22.01', '21.99', '21.98', '22.02', '21.98'];
  const rules: Threshold[] = [{ above: 22, colour: 'warn' }];
  const changes = (bands: string[]) => bands.filter((b, i) => i > 0 && b !== bands[i - 1]).length;

  it.each([['en'], ['nl'], ['de']])('gives at most one band change in %s, on exactly the number shown', (language) => {
    const locale = { language, number_format: 'language' };
    const bands = RAW.map((raw) => {
      const x = numeric(raw, 1);
      const hass = hassOf([x], { locale });
      expect(displayedNumber(hass, x.stateObj)).toBe(22);
      expect(parseLocal(valueParts(hass, x.stateObj).value, language)).toBe(22);
      return sensorBand(hass, x.stateObj, rules);
    });
    expect(changes(bands)).toBeLessThanOrEqual(1);
    expect(new Set(bands)).toEqual(new Set(['warn']));
  });

  it('changes band exactly once when the shown number crosses a display step', () => {
    const before = numeric('21.94', 1);
    const after = numeric('21.96', 1);
    const hass = hassOf([before]);
    expect(valueParts(hass, before.stateObj).value).toBe('21.9');
    expect(valueParts(hass, after.stateObj).value).toBe('22.0');
    const bands = [before, after].map((x) => sensorBand(hass, x.stateObj, rules));
    expect(bands).toEqual(['normal', 'warn']);
    expect(changes(bands)).toBe(1);
  });
});

describe('parseThresholds', () => {
  it('keeps valid rules and drops invalid ones with a warning each', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const out = parseThresholds([
      { below: 10, colour: 'alert' },
      { above: 30, colour: 'warn' },
      { below: 1, above: 2, colour: 'cool' },
      { below: 'x', colour: 'cool' },
      { below: 5, colour: 'red' },
      { colour: 'cool' },
      { above: Infinity, colour: 'cool' },
      null,
    ]);
    expect(out).toEqual([{ below: 10, colour: 'alert' }, { above: 30, colour: 'warn' }]);
    expect(warn).toHaveBeenCalledTimes(6);
    expect(parseThresholds('nope')).toEqual([]);
    expect(parseThresholds(undefined)).toEqual([]);
    warn.mockRestore();
  });
});

describe('invalid rule log line', () => {
  it('names the rule index and does not carry the rule object', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    parseThresholds([{ below: 1, colour: 'cool' }, { below: 'x', secret: 'hidden', colour: 'cool' }]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]).toEqual(['liquid-home: threshold rule 1 is invalid and was ignored']);
    warn.mockRestore();
  });
});
