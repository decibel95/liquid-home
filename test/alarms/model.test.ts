import { ICONS, thresholdColour } from '@decibel95/liquid-core';
import { describe, expect, it } from 'vitest';
import { ALARM_MODES, ALARM_STATES, alarmModes, alarmNeedsCode, alarmState, alarmTileParts, isAlarmEntity, MODE_GLYPH } from '../../src/alarms';
import type { PartsHass } from '../../src/toggles';

const WORDS: Record<string, string> = { disarmed: 'Disarmed', armed_home: 'Armed home', armed_away: 'Armed away', armed_night: 'Armed night', armed_vacation: 'Armed vacation', armed_custom_bypass: 'Armed custom bypass', pending: 'Pending', arming: 'Arming', disarming: 'Disarming', triggered: 'Triggered', unavailable: 'Unavailable', unknown: 'Unknown' };
const hass = { language: 'en', formatEntityState: (s: { state: string }) => WORDS[s.state] ?? s.state } as unknown as PartsHass;
const panel = (state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: 'alarm_control_panel.security', state, attributes: { friendly_name: 'Security', ...attributes } }) as never;

describe('alarm model', () => {
  it('ids and states', () => {
    expect(isAlarmEntity('alarm_control_panel.security')).toBe(true);
    expect(isAlarmEntity('lock.x')).toBe(false);
    for (const s of ALARM_STATES) expect(alarmState(panel(s))).toBe(s);
    expect(alarmState(panel('on'))).toBe('unknown');
  });

  it('modes per feature bitmask, in HA order', () => {
    expect(alarmModes(panel('disarmed', { supported_features: 63 }))).toEqual(['armed_home', 'armed_away', 'armed_night', 'armed_vacation', 'armed_custom_bypass']);
    expect(alarmModes(panel('disarmed', { supported_features: 3 }))).toEqual(['armed_home', 'armed_away']);
    expect(alarmModes(panel('disarmed', { supported_features: 0 }))).toEqual([]);
    expect(alarmModes(panel('disarmed'))).toEqual([]);
    expect(alarmModes(panel('disarmed', { supported_features: 8 }))).toEqual([]);
    expect(alarmModes(panel('disarmed', { supported_features: 16 | 32 }))).toEqual(['armed_vacation', 'armed_custom_bypass']);
    expect(alarmModes(panel('disarmed', { supported_features: 'x' }))).toEqual([]);
    expect(ALARM_MODES.map((m) => m.service)).toEqual(['alarm_arm_home', 'alarm_arm_away', 'alarm_arm_night', 'alarm_arm_vacation', 'alarm_arm_custom_bypass']);
  });

  describe('code rule (D-16)', () => {
    const modes = ALARM_MODES.map((m) => m.mode);
    const cases: [string, Record<string, unknown>, boolean, boolean][] = [
      // label, attributes, default_code, arm needs code (disarm in the next column set below)
      ['number, arm required', { code_format: 'number', code_arm_required: true }, false, true],
      ['number, arm not required', { code_format: 'number', code_arm_required: false }, false, false],
      ['text, arm required', { code_format: 'text', code_arm_required: true }, false, true],
      ['null format, arm required', { code_format: null, code_arm_required: true }, false, false],
      ['no format attribute', {}, false, false],
      ['number, arm required, default_code', { code_format: 'number', code_arm_required: true }, true, false],
    ];
    it.each(cases)('arm: %s', (_l, attrs, def, expected) => {
      for (const m of modes) expect(alarmNeedsCode(panel('disarmed', attrs), m, def)).toBe(expected);
    });

    it('disarm needs a code whenever code_format is set, whatever code_arm_required says', () => {
      expect(alarmNeedsCode(panel('armed_home', { code_format: 'number', code_arm_required: false }), 'disarm', false)).toBe(true);
      expect(alarmNeedsCode(panel('armed_home', { code_format: 'text', code_arm_required: true }), 'disarm', false)).toBe(true);
      expect(alarmNeedsCode(panel('armed_home', { code_format: null }), 'disarm', false)).toBe(false);
      expect(alarmNeedsCode(panel('armed_home', {}), 'disarm', false)).toBe(false);
      expect(alarmNeedsCode(panel('armed_home', { code_format: 'number' }), 'disarm', true)).toBe(false);
    });
  });

  it('mode glyphs: house, away, moon, plane, shield (P5-ICO-7)', () => {
    expect(MODE_GLYPH).toEqual({ armed_home: ICONS.house, armed_night: ICONS.moon, armed_away: ICONS.away, armed_vacation: ICONS.plane, armed_custom_bypass: ICONS.shield });
  });
});

describe('alarm tile parts (P5-COL-3)', () => {
  const dark = (k: 'normal' | 'warn' | 'alert') => thresholdColour(k, 'dark');
  const tints: Record<string, string | null> = {
    disarmed: null,
    armed_home: dark('normal'),
    armed_away: dark('normal'),
    armed_night: dark('normal'),
    armed_vacation: dark('normal'),
    armed_custom_bypass: dark('normal'),
    arming: dark('warn'),
    pending: dark('warn'),
    triggered: dark('alert'),
    disarming: null,
    unavailable: null,
    unknown: null,
  };
  it.each(ALARM_STATES)('%s', (s) => {
    const p = alarmTileParts(hass, panel(s), new Date());
    expect(p.glyph).toBe(ICONS.shield);
    expect(p.tint).toBe(tints[s]);
    expect(p.sub).toBe(WORDS[s]);
    expect(p.steps).toBeNull();
    expect(p.unavailable).toBe(s === 'unavailable' || s === 'unknown');
    expect(p.icon).toEqual({ button: true, label: 'Show Security', disabled: s === 'unavailable' });
  });

  it('light glass uses the light tones', () => {
    expect(alarmTileParts(hass, panel('triggered'), undefined, { glass: 'light' }).tint).toBe(thresholdColour('alert', 'light'));
  });
});

describe('no console in the model folders (2.15)', () => {
  it('every file of src/toggles, src/locks and src/alarms is free of console calls', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    for (const f of ['toggles', 'locks', 'alarms']) {
      for (const file of readdirSync(`src/${f}`, { recursive: true, encoding: 'utf8' }).filter((n) => /\.ts$/.test(n))) expect(readFileSync(`src/${f}/${file}`, 'utf8')).not.toMatch(/console\./);
    }
  });
});
