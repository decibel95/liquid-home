import { ICONS } from '@decibel95/liquid-core';
import { badgeTint, tintColour, type BadgeProducer, type TintKind } from '../generic';
import { stateWord } from '../toggles';

/** `vacuum.*` entity ids (plan 2.3.1). */
export const isVacuumEntity = (id: unknown): id is string => typeof id === 'string' && /^vacuum\.[a-z0-9_]+$/.test(id);

/**
 * The tint kind of a vacuum state (P6-COL-2, P6-CHO-5 A): cleaning and returning neutral, docked, idle and paused plain
 * (HA's inactive set), error alert, unavailable and unknown plain. A state outside the list is plain (never a colour of
 * its own).
 */
export const vacuumKind = (state: string): TintKind => (state === 'cleaning' || state === 'returning' ? 'neutral' : state === 'error' ? 'alert' : 'plain');

/**
 * The vacuum badge parts (P6-COL-2, P6-TOK-5): the `vacuum` glyph and HA's state word only (no battery, research-verify
 * caution 6). `color` replaces nothing here: an error stays alert (P6-COL-4) and a docked vacuum is inactive in HA.
 */
export const vacuumBadgeParts: BadgeProducer = (hass, stateObj, glass, options) => {
  const unavailable = stateObj.state === 'unavailable' || stateObj.state === 'unknown';
  const base = vacuumKind(stateObj.state);
  const kind = unavailable ? 'plain' : badgeTint(base, options?.color, base !== 'plain');
  return { glyph: ICONS.vacuum, tint: tintColour(kind, glass), value: stateWord(hass, stateObj), unavailable };
};
