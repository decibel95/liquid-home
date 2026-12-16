import { describe, expect, it } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { displayPrecision } from '../../src/sensors/format';
import { blankBeforeUnit, lineValueText, withUnit, type SensorHass } from '../../src/sensors';
import { percentText } from '../../src/cards/tile/text';
import { coverBadge } from '../../src/covers';
import { numberParts } from '../../src/numbers';
import { batteryText } from '../../src/climate/shared/status';
import { formatState, statusTitle } from '../../src/climate/ui/status';
import { numeric, sensorHass } from './fixtures';

/** One rule for the blank between a value and its unit, as HA's frontend has it (blank_before_unit.ts, blank_before_percent.ts). */

const NB = ' ';
const lang = (language: string) => ({ language, locale: { language } });

describe('blankBeforeUnit', () => {
  it.each(['cs', 'de', 'fi', 'fr', 'sk', 'sv'])('"%" takes a no-break space in %s', (language) => {
    expect(blankBeforeUnit(lang(language), '%')).toBe(NB);
  });

  it.each(['en', 'nl', 'es', 'it', 'pl', 'da'])('"%" takes no blank in %s', (language) => {
    expect(blankBeforeUnit(lang(language), '%')).toBe('');
  });

  it('"°" takes no blank in any language', () => {
    expect(blankBeforeUnit(lang('en'), '°')).toBe('');
    expect(blankBeforeUnit(lang('de'), '°')).toBe('');
  });

  it('any other unit takes a no-break space, also "°C"', () => {
    expect(blankBeforeUnit(lang('en'), 'W')).toBe(NB);
    expect(blankBeforeUnit(lang('nl'), '°C')).toBe(NB);
    expect(blankBeforeUnit(lang('de'), 'kWh')).toBe(NB);
  });

  it('follows the locale language before the UI language, and falls back to English', () => {
    expect(blankBeforeUnit({ language: 'nl', locale: { language: 'de' } }, '%')).toBe(NB);
    expect(blankBeforeUnit({ language: 'de' }, '%')).toBe(NB);
    expect(blankBeforeUnit({}, '%')).toBe('');
    expect(blankBeforeUnit(undefined, '%')).toBe('');
    expect(blankBeforeUnit(null, 'W')).toBe(NB);
  });
});

describe('withUnit', () => {
  it('joins value and unit with HA\'s blank', () => {
    expect(withUnit(lang('nl'), 18, '%')).toBe('18%');
    expect(withUnit(lang('de'), 18, '%')).toBe(`18${NB}%`);
    expect(withUnit(lang('en'), '21.5', '°')).toBe('21.5°');
    expect(withUnit(lang('en'), '21.5', '°C')).toBe(`21.5${NB}°C`);
    expect(withUnit(lang('fr'), 230, 'V')).toBe(`230${NB}V`);
  });

  it('gives the value alone for an empty unit', () => {
    expect(withUnit(lang('de'), 18, '')).toBe('18');
    expect(withUnit(lang('de'), '--', '')).toBe('--');
  });
});

describe('the places that join a value with a unit follow the rule', () => {
  const full = (language: string) => lang(language) as unknown as HomeAssistant;

  it('tile percent text', () => {
    expect(percentText(full('nl'), 18)).toBe('18%');
    expect(percentText(full('de'), 18)).toBe(`18${NB}%`);
  });

  it('cover badge', () => {
    const s = { entity_id: 'cover.a', state: 'open', attributes: { supported_features: 15, current_position: 70 } } as unknown as HassEntity;
    expect(coverBadge(lang('nl') as never, s)).toBe('70%');
    expect(coverBadge(lang('de') as never, s)).toBe(`70${NB}%`);
  });

  it('line value without HA formatting', () => {
    const x = numeric('21', 0, { unit_of_measurement: '%', state_class: 'measurement' });
    expect(lineValueText(sensorHass([x], lang('nl')) as unknown as SensorHass, x.stateObj, 45, 0)).toBe('45%');
    expect(lineValueText(sensorHass([x], lang('de')) as unknown as SensorHass, x.stateObj, 45, 0)).toBe(`45${NB}%`);
    const w = numeric('21', 0, { unit_of_measurement: 'W', state_class: 'measurement' });
    expect(lineValueText(sensorHass([w], lang('nl')) as unknown as SensorHass, w.stateObj, 45, 0)).toBe(`45${NB}W`);
  });

  it('number tile unit for a screen reader', () => {
    const e = { entity_id: 'number.a', state: '50', attributes: { min: 0, max: 100, step: 1, unit_of_measurement: '%' } } as unknown as HassEntity;
    const parts = (language: string) => numberParts(lang(language) as never, e, 'default', 188);
    expect(parts('nl').hiddenUnit).toBe('%');
    expect(parts('de').hiddenUnit).toBe(`${NB}%`);
  });

  it('climate low battery text', () => {
    const battery = { percent: 12 } as never;
    expect(batteryText(lang('nl') as never, battery)).toBe('Batterij laag, 12%');
    expect(batteryText(lang('de') as never, battery)).toBe(`Batterie schwach, 12${NB}%`);
  });

  it('climate status row text and title', () => {
    const e = { entity_id: 'sensor.h', state: '54', attributes: { unit_of_measurement: '%' } } as unknown as HassEntity;
    expect(formatState(lang('nl') as never, e)).toBe('54%');
    expect(formatState(lang('de') as never, e)).toBe(`54${NB}%`);
    expect(statusTitle(lang('nl') as never, { kind: 'unit', number: '54', unit: '%' })).toBe('54%');
    expect(statusTitle(lang('de') as never, { kind: 'unit', number: '54', unit: '%' })).toBe(`54${NB}%`);
    expect(statusTitle(lang('de') as never, { kind: 'unit', number: '5', unit: 'W' })).toBe(`5${NB}W`);
    expect(statusTitle(lang('de') as never, { kind: 'text', text: 'On' })).toBe('On');
    expect(statusTitle(lang('de') as never, { kind: 'none' })).toBe('');
  });
});

describe('displayPrecision', () => {
  const at = (dp: unknown) => displayPrecision({ entities: { 'sensor.a': { entity_id: 'sensor.a', display_precision: dp } } } as never, 'sensor.a');
  it('returns an integer from 0 to 20', () => {
    expect(at(0)).toBe(0);
    expect(at(1)).toBe(1);
    expect(at(20)).toBe(20);
  });
  it('returns undefined outside that range, for a fraction, null, a string and a missing value', () => {
    expect(at(21)).toBeUndefined();
    expect(at(-1)).toBeUndefined();
    expect(at(1.5)).toBeUndefined();
    expect(at(null)).toBeUndefined();
    expect(at('2')).toBeUndefined();
    expect(at(undefined)).toBeUndefined();
  });
  it('returns undefined for an unknown entity and for no registry', () => {
    expect(displayPrecision({ entities: {} } as never, 'sensor.a')).toBeUndefined();
    expect(displayPrecision({} as never, 'sensor.a')).toBeUndefined();
  });
});
