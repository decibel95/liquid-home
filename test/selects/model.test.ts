import { describe, expect, it } from 'vitest';
import { ICONS, thresholdColour, type HassEntity } from '@decibel95/liquid-core';
import { isSelectEntity, selectBadgeParts, selectChoices, selectLabel, selectOptions, selectParts, selectTileParts, selectedOption } from '../../src/selects';
import { FIXTURES, createSim } from '../numbers/helpers';

/** HA's translated state of a `select`: "Label <option>" for an option, "Label state <state>" for the state itself. */
const format = (s: HassEntity, state?: string) => (state !== undefined ? `Label ${state}` : `Label state ${s.state}`);
const hassOf = (e: HassEntity, withFormat = false) => createSim([e], withFormat ? { format } : {}).hass;
const withState = (e: HassEntity, state: string): HassEntity => ({ ...e, state });

describe('select model: options and labels (P6-TOK-19)', () => {
  it('recognises select and input_select ids', () => {
    expect(isSelectEntity('select.a')).toBe(true);
    expect(isSelectEntity('input_select.a')).toBe(true);
    expect(isSelectEntity('number.a')).toBe(false);
    expect(isSelectEntity(3)).toBe(false);
  });

  it('options are the attribute strings only', () => {
    expect(selectOptions(FIXTURES.speed())).toEqual(['low', 'medium', 'high']);
    expect(selectOptions({ ...FIXTURES.speed(), attributes: { options: ['a', 3, null, 'b'] } })).toEqual(['a', 'b']);
    expect(selectOptions({ ...FIXTURES.speed(), attributes: {} })).toEqual([]);
    expect(selectOptions(undefined)).toEqual([]);
  });

  it('select: the label goes through formatEntityState(stateObj, option), the value stays the raw option', () => {
    const e = FIXTURES.speed();
    expect(selectChoices(hassOf(e, true), e)).toEqual([
      { value: 'low', label: 'Label low' },
      { value: 'medium', label: 'Label medium' },
      { value: 'high', label: 'Label high' },
    ]);
  });

  it('input_select: the raw option text, even when HA has a formatter', () => {
    const e = FIXTURES.program();
    expect(selectChoices(hassOf(e, true), e).map((o) => [o.value, o.label])).toEqual([
      ['Eco', 'Eco'],
      ['Comfort', 'Comfort'],
      ['Boost', 'Boost'],
      ['Away', 'Away'],
    ]);
  });

  it('the chosen option is the state or the shown pick, only when the entity lists it', () => {
    const e = FIXTURES.speed();
    expect(selectedOption(e)).toBe('medium');
    expect(selectedOption(e, 'high')).toBe('high');
    expect(selectedOption(e, 'turbo')).toBeUndefined();
    expect(selectedOption(withState(e, 'unknown'))).toBeUndefined();
  });

  it('label: the option label; HA state word while unavailable, unknown or not an option', () => {
    const e = FIXTURES.speed();
    const hass = hassOf(e, true);
    expect(selectLabel(hass, e)).toBe('Label medium');
    expect(selectLabel(hass, e, 'high')).toBe('Label high');
    expect(selectLabel(hassOf(e), withState(e, 'unavailable'))).toBe('Unavailable');
    expect(selectLabel(hassOf(e), withState(e, 'unknown'))).toBe('Unknown');
  });
});

describe('select model: tile parts by size and width (P6-TOK-10, 11)', () => {
  it('default tile: the chip carries the label, the subline is empty, no chevron', () => {
    const e = FIXTURES.program();
    const p = selectParts(hassOf(e), e, 'default', 384);
    expect(p).toMatchObject({ label: 'Eco', chip: 'Eco', sub: '', chevron: false, selected: 'Eco', unavailable: false, disabled: false });
    expect(p.options).toHaveLength(4);
  });

  it('compact tile: the label in the subline, the chevron from 250 px, no chip', () => {
    const e = FIXTURES.program();
    expect(selectParts(hassOf(e), e, 'compact', 250)).toMatchObject({ sub: 'Eco', chip: null, chevron: true });
    expect(selectParts(hassOf(e), e, 'compact', 249)).toMatchObject({ sub: 'Eco', chevron: false });
    expect(selectParts(hassOf(e), e, 'compact', 188).chevron).toBe(false);
    expect(selectParts(hassOf(e), e, 'compact', 0).chevron).toBe(false);
  });

  it('a shown pick (the writer option) replaces the state', () => {
    const e = FIXTURES.program();
    const p = selectParts(hassOf(e), e, 'default', 384, { shown: 'Boost' });
    expect(p).toMatchObject({ chip: 'Boost', selected: 'Boost' });
  });

  it('unavailable: -- in the chip, HA word in the subline, disabled; unknown keeps the list available', () => {
    const e = FIXTURES.program();
    const off = selectParts(hassOf(e), withState(e, 'unavailable'), 'default', 384);
    expect(off).toMatchObject({ unavailable: true, disabled: true, chip: '--', sub: 'Unavailable', selected: undefined });
    expect(selectParts(hassOf(e), withState(e, 'unavailable'), 'compact', 384).chevron).toBe(false);
    const unknown = selectParts(hassOf(e), withState(e, 'unknown'), 'default', 384);
    expect(unknown).toMatchObject({ unavailable: true, disabled: false, chip: 'Unknown' });
  });

  it('an entity without options cannot open a list', () => {
    const e = { ...FIXTURES.program(), attributes: { friendly_name: 'Program' } };
    expect(selectParts(hassOf(e), e, 'default', 384).disabled).toBe(true);
  });
});

describe('select producers (H0 signatures)', () => {
  it('tile parts: gauge, neutral tint while there is an option (P6-COL-3), plain icon, label as the subline', () => {
    const e = FIXTURES.speed();
    const hass = hassOf(e, true);
    const p = selectTileParts(hass, e, undefined, { glass: 'dark' });
    expect(p).toMatchObject({ glyph: ICONS.gauge, tint: thresholdColour('normal', 'dark'), unavailable: false, sub: 'Label medium', steps: null });
    expect(p.icon).toEqual({ button: false, label: 'Speed', disabled: false });
    expect(selectTileParts(hass, e, undefined, { glass: 'light' }).tint).toBe(thresholdColour('normal', 'light'));
    expect(selectTileParts(hass, withState(e, 'unavailable'))).toMatchObject({ tint: null, unavailable: true, sub: 'Label state unavailable' });
    expect(selectTileParts(hass, withState(e, 'unknown'))).toMatchObject({ tint: null, unavailable: true });
  });

  it('badge parts: option label, gauge, neutral tint, plain when unusable', () => {
    const e = FIXTURES.speed();
    const hass = hassOf(e, true);
    expect(selectBadgeParts(hass, e, 'dark')).toEqual({ glyph: ICONS.gauge, tint: thresholdColour('normal', 'dark'), value: 'Label medium', unavailable: false });
    expect(selectBadgeParts(hass, withState(e, 'unavailable'), 'light')).toEqual({ glyph: ICONS.gauge, tint: null, value: 'Label state unavailable', unavailable: true });
  });
});
