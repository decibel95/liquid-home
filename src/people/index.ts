import { ICONS } from '@decibel95/liquid-core';
import { badgeTint, tintColour, type BadgeProducer, type TintKind } from '../generic';
import { stateWord } from '../toggles';

/** `person.*` entity ids (plan 2.3.1). */
export const isPersonEntity = (id: unknown): id is string => typeof id === 'string' && /^person\.[a-z0-9_]+$/.test(id);

/** The tint kind of a person state (P6-COL-1): home and any zone name neutral, not_home plain, unknown and unavailable plain. */
export const personKind = (state: string): TintKind => (state === 'not_home' || state === 'unknown' || state === 'unavailable' ? 'plain' : 'neutral');

/**
 * The person badge parts (P6-COL-1, P6-TOK-5): the `user` glyph, HA's state word through `formatEntityState` (Home, a
 * zone name, Away), neutral while home or in a zone, plain when away (the state word carries the state), unknown and
 * unavailable plain. The card hides the tint behind a picture. `color` can only restate the mapping (P6-COL-4).
 */
export const personBadgeParts: BadgeProducer = (hass, stateObj, glass, options) => {
  const unavailable = stateObj.state === 'unavailable' || stateObj.state === 'unknown';
  const base = personKind(stateObj.state);
  const kind = unavailable ? 'plain' : badgeTint(base, options?.color, base !== 'plain');
  return { glyph: ICONS.user, tint: tintColour(kind, glass), value: stateWord(hass, stateObj), unavailable };
};
