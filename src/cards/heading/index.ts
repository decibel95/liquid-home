import { TAGS } from '../../const';
import { LiquidHomeHeadingCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type HeadingCardConfig } from './config';
export { LiquidHomeHeadingCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.heading)) customElements.define(TAGS.heading, LiquidHomeHeadingCard);
