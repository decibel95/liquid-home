import { describe, expect, it } from 'vitest';
import { ICONS, thresholdColour, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { isNumberEntity, numberBadgeParts, numberGlyph, numberParts, numberTileParts } from '../../src/numbers';
import { FIXTURES, createSim } from './helpers';

const hassOf = (e: HassEntity, language = 'en', entities: HomeAssistant['entities'] = {}) => createSim([e], { language, entities }).hass;
const parts = (e: HassEntity, size: 'default' | 'compact', width: number, options = {}, language = 'en') => numberParts(hassOf(e, language), e, size, width, options);
const withState = (e: HassEntity, state: string): HassEntity => ({ ...e, state });

describe('number model: range and display rounding', () => {
  it('reads min, max, step, mode and unit from the attributes', () => {
    const p = parts(FIXTURES.comfort(), 'default', 384);
    expect(p.range).toEqual({ min: 15, max: 25, step: 0.5, unit: '°C', mode: 'slider' });
    expect(parts(FIXTURES.volume(), 'default', 384).range).toMatchObject({ min: 0, max: 100, step: 1, mode: 'auto' });
  });

  it('shows the step decimals with the unit after a space (P6-CHO-10 A)', () => {
    const p = parts(FIXTURES.comfort(), 'default', 384);
    expect(p.text).toBe('19.5 °C');
    expect(p.number).toBe('19.5');
    expect(p.unit).toBe('°C');
    expect(parts(FIXTURES.pwm(), 'default', 384).number).toBe('0.42');
  });

  it('follows the user number format', () => {
    expect(parts(FIXTURES.comfort(), 'default', 384, {}, 'nl').text).toBe('19,5 °C');
  });

  it('the registry display_precision wins when set', () => {
    const e = FIXTURES.setpoint();
    const hass = hassOf(e, 'en', { [e.entity_id]: { entity_id: e.entity_id, platform: 'x', display_precision: 2 } });
    expect(numberParts(hass, e, 'default', 384).text).toBe('21.50 °C');
    const none = hassOf(e, 'en', { [e.entity_id]: { entity_id: e.entity_id, platform: 'x', display_precision: 0 } });
    expect(numberParts(none, e, 'default', 384).text).toBe('22 °C');
  });

  it('never shows fewer decimals than the state carries (an off-step 19.25), and no trailing zero of a step-1 number (gate 1: 42.0 prints 42)', () => {
    expect(parts(withState(FIXTURES.volume(), '42.25'), 'default', 384).number).toBe('42.25');
    expect(parts(FIXTURES.volume(), 'default', 384).number).toBe('42');
    expect(parts(withState(FIXTURES.comfort(), '20.0'), 'default', 384).number).toBe('20.0');
    expect(numberBadgeParts(hassOf(FIXTURES.volume()), FIXTURES.volume(), 'dark').value).toBe('42');
  });

  it('trailing zeros of the state follow the step, not the string (dev.4 decimals rule)', () => {
    const num = (step: number, state: string) =>
      parts({ entity_id: 'number.lh_fixture_dec', state, attributes: { min: 0, max: 100, step } }, 'default', 384).number;
    expect(num(0.1, '42.10')).toBe('42.1');
    expect(num(0.5, '42.0')).toBe('42.0');
    expect(num(1, '42.0')).toBe('42');
    expect(num(1, '19.25')).toBe('19.25');
  });

  it('a shown value (the writer pending or held value) replaces the state', () => {
    const p = parts(FIXTURES.comfort(), 'default', 384, { shown: 21 });
    expect(p.value).toBe(21);
    expect(p.steps?.value).toBe('21.0 °C');
  });

  it('huge range: a slider renders steps (GD7-5, D-36), the flag is set', () => {
    const e = FIXTURES.huge();
    const p = parts(e, 'default', 384, { controls: 'slider' });
    expect(p.huge).toBe(true);
    expect(p.controls).toBe('steps');
    expect(p.slider).toBeNull();
    expect(p.steps).not.toBeNull();
    const ok = parts(FIXTURES.comfort(), 'default', 384, { controls: 'slider' });
    expect(ok.huge).toBe(false);
    expect(ok.controls).toBe('slider');
  });
});

describe('number model: default tile (P6-TOK-7, P6-CHO-17 A)', () => {
  it('steps: the readout carries the value and the unit, the subline is empty', () => {
    const p = parts(FIXTURES.comfort(), 'default', 384);
    expect(p.steps?.value).toBe('19.5 °C');
    expect(p.sub).toBe('');
    expect(p.hiddenUnit).toBe('');
    expect(p.side).toBeNull();
  });

  it('below 250 px the unit moves to the subline and the readout shows the number alone', () => {
    const narrow = parts(FIXTURES.comfort(), 'default', 188);
    expect(narrow.steps?.value).toBe('19.5');
    expect(narrow.sub).toBe('°C');
    expect(narrow.hiddenUnit).toBe('\u00A0°C');
    expect(parts(FIXTURES.comfort(), 'default', 249).sub).toBe('°C');
    expect(parts(FIXTURES.comfort(), 'default', 250).sub).toBe('');
  });

  it('a number without a unit keeps an empty subline at any width', () => {
    const p = parts(FIXTURES.volume(), 'default', 188);
    expect(p.sub).toBe('');
    expect(p.hiddenUnit).toBe('');
    expect(p.steps?.value).toBe('42');
  });

  it('slider and none put the value with its unit in the subline', () => {
    const slider = parts(FIXTURES.comfort(), 'default', 384, { controls: 'slider' });
    expect(slider.sub).toBe('19.5 °C');
    expect(slider.steps).toBeNull();
    expect(slider.slider).toEqual({ min: 15, max: 25, step: 0.5, value: 19.5, valueText: '19.5 °C', disabled: false });
    const none = parts(FIXTURES.comfort(), 'default', 384, { controls: 'none' });
    expect(none.sub).toBe('19.5 °C');
    expect(none.steps).toBeNull();
    expect(none.slider).toBeNull();
  });

  it('an unmeasured width counts as wide', () => {
    expect(parts(FIXTURES.comfort(), 'default', 0).steps?.value).toBe('19.5 °C');
  });
});

describe('number model: compact tile (P5-CHO-9, P6-CHO-18 A)', () => {
  it('steps from 300 px, the subline and the right-side value empty', () => {
    const p = parts(FIXTURES.comfort(), 'compact', 300);
    expect(p.steps?.value).toBe('19.5 °C');
    expect(p.sub).toBe('');
    expect(p.side).toBeNull();
  });

  it('at 299 px the steps are gone and the value sits on the right (from 250 px)', () => {
    const p = parts(FIXTURES.comfort(), 'compact', 299);
    expect(p.steps).toBeNull();
    expect(p.side).toBe('19.5 °C');
    expect(p.sub).toBe('');
    expect(parts(FIXTURES.comfort(), 'compact', 250).side).toBe('19.5 °C');
  });

  it('below 250 px the value folds into the subline', () => {
    for (const w of [249, 188]) {
      const p = parts(FIXTURES.comfort(), 'compact', w);
      expect(p.sub).toBe('19.5 °C');
      expect(p.side).toBeNull();
    }
  });

  it('controls none behaves like the steps below 300 px, at every width', () => {
    expect(parts(FIXTURES.comfort(), 'compact', 384, { controls: 'none' }).side).toBe('19.5 °C');
    expect(parts(FIXTURES.comfort(), 'compact', 188, { controls: 'none' }).sub).toBe('19.5 °C');
  });

  it('the thin bar (slider) keeps the value in the subline at any width', () => {
    const p = parts(FIXTURES.pwm(), 'compact', 384, { controls: 'slider' });
    expect(p.slider).toMatchObject({ min: 0, max: 1, step: 0.01, value: 0.42 });
    expect(p.sub).toBe('0.42');
    expect(p.steps).toBeNull();
  });
});

describe('number model: steps names and edges (GD7-4)', () => {
  it('names the buttons Decrease and Increase with the tile name', () => {
    const p = parts(FIXTURES.comfort(), 'default', 384);
    expect(p.steps?.minus.label).toBe('Decrease Comfort temperature');
    expect(p.steps?.plus.label).toBe('Increase Comfort temperature');
    expect(parts(FIXTURES.comfort(), 'default', 384, { name: 'Living' }).steps?.plus.label).toBe('Increase Living');
  });

  it('disables minus at min and plus at max, nothing in between', () => {
    expect(parts(withState(FIXTURES.comfort(), '15'), 'default', 384).steps).toMatchObject({ minus: { disabled: true }, plus: { disabled: false } });
    expect(parts(withState(FIXTURES.comfort(), '25'), 'default', 384).steps).toMatchObject({ minus: { disabled: false }, plus: { disabled: true } });
    expect(parts(FIXTURES.comfort(), 'default', 384).steps).toMatchObject({ minus: { disabled: false }, plus: { disabled: false } });
    expect(parts(FIXTURES.comfort(), 'default', 384, { shown: 25 }).steps?.plus.disabled).toBe(true);
  });

  it('a compact tile with steps shows only the -- readout while unavailable (empty subline)', () => {
    const p = parts(withState(FIXTURES.comfort(), 'unavailable'), 'compact', 300);
    expect(p.sub).toBe('');
    expect(p.steps).toMatchObject({ value: '--', readout: 'muted', minus: { disabled: true }, plus: { disabled: true } });
    // Below 300 px there are no steps: the state word stays in the subline.
    expect(parts(withState(FIXTURES.comfort(), 'unavailable'), 'compact', 299).sub).toBe('Unavailable');
  });

  it('unavailable and unknown: HA word in the subline, -- in the readout, both steps disabled, muted', () => {
    for (const state of ['unavailable', 'unknown']) {
      const p = parts(withState(FIXTURES.comfort(), state), 'default', 384);
      expect(p.unavailable).toBe(true);
      expect(p.value).toBeNull();
      expect(p.sub).toBe(state === 'unavailable' ? 'Unavailable' : 'Unknown');
      expect(p.steps).toMatchObject({ value: '--', readout: 'muted', minus: { disabled: true }, plus: { disabled: true } });
      expect(p.slider).toBeNull();
    }
    const s = parts(withState(FIXTURES.pwm(), 'unavailable'), 'default', 384, { controls: 'slider' });
    expect(s.slider).toMatchObject({ disabled: true, valueText: '--' });
  });

  it('a state that is not a number counts as unavailable', () => {
    expect(parts(withState(FIXTURES.volume(), 'abc'), 'default', 384).unavailable).toBe(true);
    expect(parts(withState(FIXTURES.volume(), ''), 'default', 384).unavailable).toBe(true);
  });
});

describe('number producers (H0 signatures)', () => {
  it('recognises number and input_number ids', () => {
    expect(isNumberEntity('number.a')).toBe(true);
    expect(isNumberEntity('input_number.a')).toBe(true);
    expect(isNumberEntity('select.a')).toBe(false);
    expect(isNumberEntity(undefined)).toBe(false);
  });

  it('glyph: gauge, the class icon for a number with a device class (P6-TOK-5)', () => {
    expect(numberGlyph(FIXTURES.volume())).toBe(ICONS.gauge);
    expect(numberGlyph(FIXTURES.comfort())).toBe(ICONS.gauge);
    expect(numberGlyph(FIXTURES.setpoint())).toBe(ICONS.thermometer);
    // An input_number has no device class.
    expect(numberGlyph({ ...FIXTURES.comfort(), attributes: { device_class: 'temperature' } })).toBe(ICONS.gauge);
  });

  it('tile parts: neutral tint with a value on either glass, plain icon, plain when unavailable (P6-COL-3)', () => {
    const e = FIXTURES.setpoint();
    const hass = hassOf(e);
    const dark = numberTileParts(hass, e, undefined, { glass: 'dark' });
    expect(dark.tint).toBe(thresholdColour('normal', 'dark'));
    expect(numberTileParts(hass, e, undefined, { glass: 'light' }).tint).toBe(thresholdColour('normal', 'light'));
    expect(dark.glyph).toBe(ICONS.thermometer);
    expect(dark.icon).toEqual({ button: false, label: 'Setpoint', disabled: false });
    const off = numberTileParts(hass, withState(e, 'unavailable'));
    expect(off).toMatchObject({ tint: null, unavailable: true, sub: 'Unavailable' });
    expect(numberTileParts(hass, withState(e, 'unknown'))).toMatchObject({ tint: null, unavailable: true });
  });

  it('badge parts: value with unit and decimals, neutral tint, plain state word when unusable', () => {
    const e = FIXTURES.comfort();
    const hass = hassOf(e);
    expect(numberBadgeParts(hass, e, 'dark')).toEqual({ glyph: ICONS.gauge, tint: thresholdColour('normal', 'dark'), value: '19.5 °C', unavailable: false });
    expect(numberBadgeParts(hassOf(e, 'nl'), e, 'light').value).toBe('19,5 °C');
    expect(numberBadgeParts(hass, withState(e, 'unavailable'), 'dark')).toEqual({ glyph: ICONS.gauge, tint: null, value: 'Unavailable', unavailable: true });
    // A state that is not a number is unavailable too, as in the tile producer.
    expect(numberBadgeParts(hass, withState(e, 'abc'), 'dark')).toMatchObject({ tint: null, value: 'Abc', unavailable: true });
    expect(numberTileParts(hass, withState(e, 'abc')).unavailable).toBe(true);
  });
});
