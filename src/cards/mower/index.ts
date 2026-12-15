import { TAGS } from '../../const';
import { LiquidHomeMowerCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type MowerCardConfig } from './config';
export { LiquidHomeMowerCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.mower)) customElements.define(TAGS.mower, LiquidHomeMowerCard);
