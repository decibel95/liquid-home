import { TAGS } from '../../const';
import { LiquidHomeChipsCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type ChipsCardConfig } from './config';
export { LiquidHomeChipsCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.chips)) customElements.define(TAGS.chips, LiquidHomeChipsCard);
