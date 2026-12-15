import { TAGS } from '../../const';
import { LiquidHomeEntityCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type EntityCardConfig } from './config';
export { LiquidHomeEntityCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.entity)) customElements.define(TAGS.entity, LiquidHomeEntityCard);
