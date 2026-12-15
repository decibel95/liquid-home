import { ICONS } from '@decibel95/liquid-core';
import { badgeTint, tintColour, type BadgeProducer } from '../generic';
import { stateWord } from '../toggles';
import { vacuumKind } from './model';

export * from './model';
export * from './writer';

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
