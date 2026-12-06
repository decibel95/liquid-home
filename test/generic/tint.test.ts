import { describe, expect, it } from 'vitest';
import { ICONS, PALETTE, STATUS_COLORS, thresholdColour, tone } from '@decibel95/liquid-core';
import { badgeTint, genericBadgeParts, iconOverride, plainColour, tintColour, type TintKind } from '../../src/generic';
import type { PartsHass } from '../../src/toggles';

const entity = (id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: id, state, attributes, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as never;
const hass = (entities: Record<string, unknown> = {}): PartsHass => ({ entities, formatEntityState: (s: { state: string }) => `word:${s.state}` }) as unknown as PartsHass;

describe('badgeTint: the one function of the color option (P6-CHO-3 A, P6-COL-4)', () => {
  const kinds: TintKind[] = ['plain', 'neutral', 'warn', 'alert', 'entity'];

  it('color unset, empty or `state` is the domain mapping, whatever the activity', () => {
    for (const kind of kinds) for (const color of [undefined, '', '  ', 'state', 'State']) for (const active of [true, false]) expect(badgeTint(kind, color, active)).toBe(kind);
  });

  it('any other color: neutral while active, plain while inactive', () => {
    for (const color of ['primary', 'accent', 'red', '#ff0000', 'rgb(1,2,3)']) {
      expect(badgeTint('plain', color, true)).toBe('neutral');
      expect(badgeTint('plain', color, false)).toBe('plain');
      expect(badgeTint('neutral', color, true)).toBe('neutral');
      expect(badgeTint('neutral', color, false)).toBe('plain');
    }
  });

  it('warn, alert and an entity colour always win over a custom color', () => {
    for (const kind of ['warn', 'alert', 'entity'] as const) for (const active of [true, false]) expect(badgeTint(kind, 'primary', active)).toBe(kind);
  });

  it('every kind resolves to an existing colour: the neutral, the fault bands (thresholdColour) or none', () => {
    expect(tintColour('neutral', 'dark')).toBe(PALETTE.neutral);
    expect(tintColour('neutral', 'light')).toBe(tone(PALETTE.neutral, 'light'));
    expect(tintColour('warn', 'dark')).toBe(thresholdColour('warn', 'dark'));
    expect(tintColour('alert', 'dark')).toBe(STATUS_COLORS.error);
    expect(tintColour('alert', 'light')).toBe(tone(STATUS_COLORS.error, 'light'));
    expect(tintColour('plain', 'dark')).toBeNull();
    expect(tintColour('entity', 'dark')).toBeNull();
    expect(plainColour('dark')).toBe(tone(STATUS_COLORS.off, 'dark'));
  });
});

describe('genericBadgeParts (D-15)', () => {
  it('no glyph without an icon, registry icon or attribute icon in the table; HA state word', () => {
    const p = genericBadgeParts(hass(), entity('valve.orchard', 'closed'), 'dark');
    expect(p).toEqual({ glyph: null, tint: null, value: 'word:closed', unavailable: false });
  });

  it('the glyph comes from the registry icon, then the attribute icon, through the table only', () => {
    const registry = genericBadgeParts(hass({ 'climate.a': { icon: 'mdi:power-sleep' } }), entity('climate.a', 'heat', { icon: 'mdi:account' }), 'dark').glyph;
    const attribute = genericBadgeParts(hass(), entity('climate.a', 'heat', { icon: 'mdi:account' }), 'dark').glyph;
    expect(registry).toBe(ICONS.moon);
    expect(attribute).toBe(ICONS.user);
    expect(genericBadgeParts(hass(), entity('date.date', '2020-01-01', { icon: 'mdi:calendar' }), 'dark').glyph).toBeNull();
    expect(iconOverride(hass(), 'climate.a', entity('climate.a', 'heat'), 'cat')).toBeTruthy();
    expect(iconOverride(hass(), 'climate.a', entity('climate.a', 'heat'), 'mdi:not-in-the-table')).toBeUndefined();
  });

  it('without color the circle is plain; with color it is neutral while genericActive and plain otherwise', () => {
    expect(genericBadgeParts(hass(), entity('climate.a', 'heat'), 'dark').tint).toBeNull();
    expect(genericBadgeParts(hass(), entity('climate.a', 'heat'), 'dark', { color: 'state' }).tint).toBeNull();
    expect(genericBadgeParts(hass(), entity('climate.a', 'heat'), 'dark', { color: 'primary' }).tint).toBe(PALETTE.neutral);
    expect(genericBadgeParts(hass(), entity('climate.a', 'heat'), 'light', { color: 'primary' }).tint).toBe(tone(PALETTE.neutral, 'light'));
    expect(genericBadgeParts(hass(), entity('climate.a', 'off'), 'dark', { color: 'primary' }).tint).toBeNull();
    expect(genericBadgeParts(hass(), entity('valve.a', 'closed'), 'dark', { color: 'primary' }).tint).toBeNull();
    expect(genericBadgeParts(hass(), entity('valve.a', 'open'), 'dark', { color: 'primary' }).tint).toBe(PALETTE.neutral);
    expect(genericBadgeParts(hass(), entity('timer.a', 'idle'), 'dark', { color: 'primary' }).tint).toBeNull();
    expect(genericBadgeParts(hass(), entity('lawn_mower.a', 'returning'), 'dark', { color: 'primary' }).tint).toBe(PALETTE.neutral);
  });

  it('unavailable and unknown stay plain first, also for the timestamp domains whose unknown is active in HA', () => {
    for (const [id, state] of [['climate.a', 'unavailable'], ['climate.a', 'unknown'], ['conversation.a', 'unknown'], ['event.a', 'unknown'], ['datetime.a', 'unknown']] as const) {
      const p = genericBadgeParts(hass(), entity(id, state), 'dark', { color: 'primary' });
      expect(p.tint, `${id} ${state}`).toBeNull();
      expect(p.unavailable).toBe(true);
    }
  });
});
