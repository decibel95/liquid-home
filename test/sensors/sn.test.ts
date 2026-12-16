import { describe, expect, it } from 'vitest';
import type { SeriesPoint } from '@decibel95/liquid-core';
import { lineValueText, noNegativeZero, relativeTime, relativeTimeTick, sensorDp, stateText, valueParts, type SensorHass } from '../../src/sensors';
import { numeric, sensorHass, type SensorCase } from './fixtures';

const hassOf = (cases: SensorCase[] = [], extra: Record<string, unknown> = {}) => sensorHass(cases, extra) as unknown as SensorHass;
const NOW = new Date('2026-12-01T12:00:00Z');
const at = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

describe('relativeTime as HA shows a timestamp sensor (SN-1)', () => {
  it.each([
    [0, 'now'],
    [-30, '30 seconds ago'],
    [45, 'in 45 seconds'],
    [-90, '2 minutes ago'],
    [59 * 60, 'in 59 minutes'],
    [-3570, '1 hour ago'],
    [5 * 3600, 'in 5 hours'],
    [21 * 3600, 'in 21 hours'],
    [-22 * 3600, 'yesterday'],
    [-23 * 3600, 'yesterday'],
    [86400, 'tomorrow'],
    [-86400, 'yesterday'],
    [3 * 86400, 'in 3 days'],
    [-4 * 86400, '4 days ago'],
    [-5 * 86400, 'last week'],
    [7 * 86400, 'next week'],
    [-14 * 86400, '2 weeks ago'],
    [24 * 86400, 'in 3 weeks'],
    [25 * 86400, 'next month'],
    [45 * 86400, 'next month'],
    [-200 * 86400, '7 months ago'],
    [300 * 86400, 'in 10 months'],
    [330 * 86400, 'next year'],
    [400 * 86400, 'next year'],
    [-800 * 86400, '2 years ago'],
  ])('%is from now reads "%s"', (seconds, text) => {
    expect(relativeTime(hassOf(), at(seconds), NOW)).toBe(text);
  });

  it('follows HA language', () => {
    expect(relativeTime(hassOf([], { language: 'nl', locale: { language: 'nl' } }), at(3 * 86400), NOW)).toBe('over 3 dagen');
    expect(relativeTime(hassOf([], { language: 'nl', locale: { language: 'nl' } }), at(-5 * 86400), NOW)).toBe('vorige week');
    expect(relativeTime(hassOf([], { language: 'nl', locale: { language: 'nl' } }), at(-4 * 86400), NOW)).toBe('4 dagen geleden');
  });

  it('ticks every second under a minute away, else every minute', () => {
    expect([relativeTimeTick(at(30), NOW), relativeTimeTick(at(-59), NOW), relativeTimeTick(at(60), NOW), relativeTimeTick(at(-3 * 86400), NOW)]).toEqual([1000, 1000, 60000, 60000]);
  });
});

describe('never "-0.0" (CS-F3)', () => {
  it.each([
    ['-0.0 °C', '0.0 °C'],
    ['-0', '0'],
    ['-0,00', '0,00'],
    ['-0.04', '-0.04'],
    ['-0.5 °C', '-0.5 °C'],
    ['-10', '-10'],
    ['-350 W', '-350 W'],
    ['0.0', '0.0'],
    ['\u200e-0.0', '\u200e0.0'],
    ['\u200f\u22120', '\u200f0'],
    ['\u200e-0.5', '\u200e-0.5'],
  ])('%s shows as %s', (input, shown) => {
    expect(noNegativeZero(input)).toBe(shown);
  });

  it('the line value and the readout round -0.04 to 0.0, with and without HA formatting', () => {
    const x = numeric('-0.04', 1);
    const plain = hassOf([x]);
    expect(lineValueText(plain, x.stateObj, -0.04, 1)).toBe('0.0\u00A0°C');
    expect(lineValueText(plain, x.stateObj, 0.03, 1)).toBe('0.0\u00A0°C');
    expect(lineValueText(plain, x.stateObj, -0.06, 1)).toBe('-0.1\u00A0°C');
    expect(valueParts(plain, x.stateObj)).toEqual({ value: '0.0', unit: '°C' });
    const own = { ...plain, formatEntityState: (s: { state: string }, state?: string) => `${state ?? s.state} °C` } as SensorHass;
    expect(lineValueText(own, x.stateObj, -0.04, 1)).toBe('0.0 °C');
    expect(stateText({ ...own, formatEntityState: () => '-0.0 °C' } as SensorHass, x.stateObj)).toBe('0.0 °C');
  });

  it('a bidi mark before the minus (he, ar) does not keep a negative zero', () => {
    const x = numeric('-0.04', 1);
    const he = hassOf([x], { language: 'he', locale: { language: 'he' } });
    const shown = lineValueText(he, x.stateObj, -0.04, 1);
    expect(shown).toMatch(/^[\u200e\u200f]*0\.0\u00A0°C$/);
    expect(valueParts(he, x.stateObj).value).toMatch(/^[\u200e\u200f]*0\.0$/);
    expect(lineValueText(he, x.stateObj, -0.5, 1)).toContain('-0.5');
  });

  it('the parts API value is cleaned too', () => {
    const x = numeric('-0.04', 1);
    const h = { ...hassOf([x]), formatEntityStateToParts: () => [{ type: 'value', value: '-0.0' }, { type: 'literal', value: ' ' }, { type: 'unit', value: '°C' }] } as SensorHass;
    expect(valueParts(h, x.stateObj)).toEqual({ value: '0.0', unit: '°C' });
  });
});

describe('sensorDp without display_precision (SN-4)', () => {
  const pts = (...s: string[]): Pick<SeriesPoint, 's'>[] => s.map((v) => ({ s: v }));
  it('is the most decimals among the state and the drawn points', () => {
    const x = numeric('21.5', undefined);
    expect(sensorDp(hassOf([x]), x.stateObj, pts('21', '21.53', '21.5'))).toBe(2);
    expect(sensorDp(hassOf([x]), x.stateObj, pts('21', '22'))).toBe(1);
    expect(sensorDp(hassOf([x]), x.stateObj, [])).toBe(1);
  });

  it('skips text points and falls back to 0; a registry precision wins', () => {
    const u = numeric('unknown', undefined);
    expect(sensorDp(hassOf([u]), u.stateObj, pts('unknown', '3.25', 'unavailable'))).toBe(2);
    expect(sensorDp(hassOf([u]), u.stateObj, pts('unknown'))).toBe(0);
    const p = numeric('21.5', 0);
    expect(sensorDp(hassOf([p]), p.stateObj, pts('21.53'))).toBe(0);
  });
});
