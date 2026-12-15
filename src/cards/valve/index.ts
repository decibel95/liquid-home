import { TAGS } from '../../const';
import { LiquidHomeValveCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type ValveCardConfig } from './config';
export { LiquidHomeValveCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.valve)) customElements.define(TAGS.valve, LiquidHomeValveCard);
