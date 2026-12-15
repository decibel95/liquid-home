import { TAGS } from '../../const';
import { LiquidHomePersonCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type PersonCardConfig } from './config';
export { LiquidHomePersonCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.person)) customElements.define(TAGS.person, LiquidHomePersonCard);
