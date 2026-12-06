import { ICONS } from '@decibel95/liquid-core';
import type { BadgeProducer } from '../generic';
import { isUnusable } from '../sensors';
import type { TilePartsProducer } from '../toggles';
import { choiceTint, selectLabel, selectTileProducer } from './model';

/**
 * Select and input_select (plan 2.3.2): the model (`selectParts`, option labels), the shared writers (`selectWriters`),
 * the choice list (`openChoice`) and the tile and badge producers. H3 draws the tile from `selectParts`, H1 the badge
 * from `selectBadgeParts`.
 */
export {
  choiceTint,
  isSelectEntity,
  selectChoices,
  selectLabel,
  selectOptions,
  selectParts,
  selectedOption,
  type SelectParts,
  type SelectPartsOptions,
} from './model';
export { createSelectWriter, selectWriters, type SelectWriter } from './writer';
export { closeChoice, openChoice } from './choice';

/**
 * The select tile parts (P6-TOK-10, 11, 19): the `gauge` glyph, the neutral tint while the entity has an option
 * (P6-COL-3: unavailable and unknown plain), a plain icon (the icon tap forwards to the body tap, P6-CHO-11), the chosen option's label
 * as the subline. A tile that knows its size, width and its writer's pick calls `selectParts` instead.
 */
export const selectTileParts: TilePartsProducer = (hass, stateObj, _now, options) => selectTileProducer(hass, stateObj, options);

/** The select badge parts (P6-COL-3, P6-TOK-19): the chosen option's label, `gauge`, the neutral tint while there is an option, plain while unavailable or unknown. */
export const selectBadgeParts: BadgeProducer = (hass, stateObj, glass) => {
  const unavailable = isUnusable(stateObj);
  return { glyph: ICONS.gauge, tint: unavailable ? null : choiceTint(glass), value: selectLabel(hass, stateObj), unavailable };
};
