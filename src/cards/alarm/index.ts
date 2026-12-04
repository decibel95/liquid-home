import { TAGS } from '../../const';
import { LiquidHomeAlarmCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type AlarmCardConfig } from './config';
export { LiquidHomeAlarmCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts (H7).
if (!customElements.get(TAGS.alarm)) customElements.define(TAGS.alarm, LiquidHomeAlarmCard);
