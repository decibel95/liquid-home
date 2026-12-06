import { formatNumber, type HomeAssistant } from '@decibel95/liquid-core';
import type { BadgeProducer } from '../generic';
import { stateWord, type TilePartsProducer } from '../toggles';
import { numberGlyph, numberTileProducer, stateNumber, valueTint } from './model';

/**
 * Number and input_number (plan 2.3.2): the model (`numberParts`, `numberGlyph`), the shared writers
 * (`numberWriters`) and the tile and badge producers. H3 draws the tile from `numberParts`, H1 the badge from
 * `numberBadgeParts`.
 */
export { isNumberEntity, numberGlyph, numberParts, stateNumber, valueTint, type NumberControls, type NumberParts, type NumberPartsOptions } from './model';
export { createNumberWriter, numberWriters, type NumberWriter } from './writer';

/**
 * The number tile parts (P6-TOK-7, P6-CHO-9 to 18): the `gauge` or class glyph, the neutral tint while the entity has a
 * value (P6-COL-3: unavailable and unknown plain), a plain icon, the subline and the steps of a default tile at full
 * width. A tile that knows its width and its writer's shown value calls `numberParts` instead.
 */
export const numberTileParts: TilePartsProducer = (hass, stateObj, _now, options) => numberTileProducer(hass, stateObj, options);

/**
 * The number badge parts (P6-COL-3, P6-CHO-10): the value with its unit after a space and HA's decimals, the `gauge` or
 * class glyph, the neutral tint while there is a value; unavailable and unknown show HA's state word, plain.
 */
export const numberBadgeParts: BadgeProducer = (hass, stateObj, glass) => {
  const v = stateNumber(stateObj);
  return {
    glyph: numberGlyph(stateObj),
    tint: v === null ? null : valueTint(glass),
    value: v === null ? stateWord(hass, stateObj) : formatNumber(hass as unknown as HomeAssistant, stateObj, v),
    unavailable: v === null,
  };
};
