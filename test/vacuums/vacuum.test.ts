import { describe, expect, it } from 'vitest';
import { ICONS, PALETTE, STATUS_COLORS, tone } from '@decibel95/liquid-core';
import { isVacuumEntity, vacuumBadgeParts, vacuumKind } from '../../src/vacuums';
import type { PartsHass } from '../../src/toggles';

const WORDS: Record<string, string> = { docked: 'Docked', cleaning: 'Cleaning', returning: 'Returning to dock', paused: 'Paused', idle: 'Idle', error: 'Error', unavailable: 'Unavailable', unknown: 'Unknown' };
const hass = { formatEntityState: (s: { state: string }) => WORDS[s.state] ?? s.state } as unknown as PartsHass;
const vacuum = (state: string) => ({ entity_id: 'vacuum.demo_vacuum_0_ground_floor', state, attributes: { battery_level: 80 }, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as never;

describe('vacuum badge parts (P6-COL-2, P6-CHO-5 A)', () => {
  it('id check', () => {
    expect(isVacuumEntity('vacuum.robo')).toBe(true);
    expect(isVacuumEntity('light.robo')).toBe(false);
  });

  for (const glass of ['dark', 'light'] as const) {
    const neutral = glass === 'dark' ? PALETTE.neutral : tone(PALETTE.neutral, 'light');
    const alert = glass === 'dark' ? STATUS_COLORS.error : tone(STATUS_COLORS.error, 'light');
    const rows: [string, string | null][] = [['cleaning', neutral], ['returning', neutral], ['docked', null], ['idle', null], ['paused', null], ['error', alert]];
    for (const [state, tint] of rows) {
      it(`${glass}: ${state} is ${tint === null ? 'plain' : tint === alert ? 'alert' : 'neutral'}, the word is HA's, the glyph is vacuum`, () => {
        expect(vacuumBadgeParts(hass, vacuum(state), glass)).toEqual({ glyph: ICONS.vacuum, tint, value: WORDS[state], unavailable: false });
      });
    }
    it(`${glass}: unavailable and unknown are plain and unavailable`, () => {
      for (const state of ['unavailable', 'unknown']) expect(vacuumBadgeParts(hass, vacuum(state), glass)).toMatchObject({ tint: null, unavailable: true });
    });
  }

  it('shows the state only: no battery text, and an unknown state is plain', () => {
    expect(vacuumBadgeParts(hass, vacuum('cleaning'), 'dark').value).toBe('Cleaning');
    expect(vacuumKind('mopping')).toBe('plain');
  });

  it('color replaces nothing: an error stays alert, a docked vacuum stays plain (P6-COL-4)', () => {
    expect(vacuumBadgeParts(hass, vacuum('error'), 'dark', { color: 'primary' }).tint).toBe(STATUS_COLORS.error);
    expect(vacuumBadgeParts(hass, vacuum('docked'), 'dark', { color: 'primary' }).tint).toBeNull();
    expect(vacuumBadgeParts(hass, vacuum('cleaning'), 'dark', { color: 'primary' }).tint).toBe(PALETTE.neutral);
  });
});
