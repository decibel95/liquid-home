import { TAGS } from '../../const';
import { LiquidHomeDeviceCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type DeviceCardConfig } from './config';
export { LiquidHomeDeviceCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts (H7).
if (!customElements.get(TAGS.device)) customElements.define(TAGS.device, LiquidHomeDeviceCard);
