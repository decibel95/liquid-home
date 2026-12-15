import { TAGS } from '../../const';
import { LiquidHomePictureCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type PictureCardConfig } from './config';
export { LiquidHomePictureCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.picture)) customElements.define(TAGS.picture, LiquidHomePictureCard);
