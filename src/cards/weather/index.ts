import { TAGS } from '../../const';
import { LiquidHomeWeatherCard } from './card';

export { defaultConfig, normalizeConfig, pruneConfig, type WeatherCardConfig } from './config';
export { LiquidHomeWeatherCard } from './card';

// Guarded: a second copy of the bundle on the page must not throw. The picker entry is in src/register.ts.
if (!customElements.get(TAGS.weather)) customElements.define(TAGS.weather, LiquidHomeWeatherCard);
