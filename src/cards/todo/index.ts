import { TAGS } from '../../const';
import { LiquidHomeTodoCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type TodoCardConfig } from './config';
export { LiquidHomeTodoCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.todo)) customElements.define(TAGS.todo, LiquidHomeTodoCard);
