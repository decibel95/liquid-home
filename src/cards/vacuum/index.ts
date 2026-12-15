import { TAGS } from '../../const';
import { LiquidHomeVacuumCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type VacuumCardConfig } from './config';
export { LiquidHomeVacuumCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.vacuum)) customElements.define(TAGS.vacuum, LiquidHomeVacuumCard);
