import { TAGS } from '../../const';
import { LiquidHomeUpdateCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type UpdateCardConfig } from './config';
export { LiquidHomeUpdateCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.update)) customElements.define(TAGS.update, LiquidHomeUpdateCard);
