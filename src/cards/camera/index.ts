import { TAGS } from '../../const';
import { LiquidHomeCameraCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type CameraCardConfig } from './config';
export { LiquidHomeCameraCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.camera)) customElements.define(TAGS.camera, LiquidHomeCameraCard);
