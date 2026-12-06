import { describe, expect, it } from 'vitest';
import { ICONS, PALETTE, tone } from '@decibel95/liquid-core';
import { isPersonEntity, personBadgeParts, personKind } from '../../src/people';
import type { PartsHass } from '../../src/toggles';

const WORDS: Record<string, string> = { home: 'Home', not_home: 'Away', unknown: 'Unknown', unavailable: 'Unavailable' };
const hass = { formatEntityState: (s: { state: string }) => WORDS[s.state] ?? s.state } as unknown as PartsHass;
const person = (state: string) => ({ entity_id: 'person.lh_fixture_person', state, attributes: {}, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as never;

describe('person badge parts (P6-COL-1, P6-TOK-5)', () => {
  it('id check', () => {
    expect(isPersonEntity('person.thom')).toBe(true);
    expect(isPersonEntity('device_tracker.thom')).toBe(false);
    expect(isPersonEntity(undefined)).toBe(false);
  });

  for (const glass of ['dark', 'light'] as const) {
    const neutral = glass === 'dark' ? PALETTE.neutral : tone(PALETTE.neutral, 'light');
    it(`${glass}: home and any zone name are the neutral tint with the user glyph and HA's word`, () => {
      for (const [state, word] of [['home', 'Home'], ['Work', 'Work'], ['Nursery school', 'Nursery school']] as const) {
        expect(personBadgeParts(hass, person(state), glass)).toEqual({ glyph: ICONS.user, tint: neutral, value: word, unavailable: false });
      }
    });

    it(`${glass}: not_home is plain and says Away; unknown and unavailable are plain and unavailable`, () => {
      expect(personBadgeParts(hass, person('not_home'), glass)).toEqual({ glyph: ICONS.user, tint: null, value: 'Away', unavailable: false });
      for (const state of ['unknown', 'unavailable']) expect(personBadgeParts(hass, person(state), glass)).toMatchObject({ tint: null, unavailable: true, glyph: ICONS.user });
    });
  }

  it('color can only restate the mapping: it never tints an away person', () => {
    expect(personKind('home')).toBe('neutral');
    expect(personKind('not_home')).toBe('plain');
    expect(personBadgeParts(hass, person('not_home'), 'dark', { color: 'primary' }).tint).toBeNull();
    expect(personBadgeParts(hass, person('home'), 'dark', { color: 'primary' }).tint).toBe(PALETTE.neutral);
  });
});
