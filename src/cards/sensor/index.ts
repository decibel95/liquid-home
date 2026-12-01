import { TAGS } from '../../const';
import { LiquidHomeSensorCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type SensorCardConfig } from './config';
export { LiquidHomeSensorCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts (H7).
if (!customElements.get(TAGS.sensor)) customElements.define(TAGS.sensor, LiquidHomeSensorCard);
