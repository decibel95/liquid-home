import en from './locales/en.json';
import nl from './locales/nl.json';
import de from './locales/de.json';
import fr from './locales/fr.json';
import es from './locales/es.json';
import it from './locales/it.json';
import { CARD_LOCALES as light } from '../cards/light/i18n';
import { CARD_LOCALES as tile } from '../cards/tile/i18n';
import { CARD_LOCALES as badge } from '../cards/badge/i18n';
import { CARD_LOCALES as room } from '../cards/room/i18n';
import { CARD_LOCALES as cover } from '../cards/cover/i18n';
import { CARD_LOCALES as fan } from '../cards/fan/i18n';
import { CARD_LOCALES as media } from '../cards/media/i18n';
import { CARD_LOCALES as sensor } from '../cards/sensor/i18n';
import { CARD_LOCALES as device } from '../cards/device/i18n';
import { CARD_LOCALES as lock } from '../cards/lock/i18n';
import { CARD_LOCALES as alarm } from '../cards/alarm/i18n';
import { CARD_LOCALES as person } from '../cards/person/i18n';
import { CARD_LOCALES as chips } from '../cards/chips/i18n';
import { CARD_LOCALES as heading } from '../cards/heading/i18n';
import { CARD_LOCALES as entity } from '../cards/entity/i18n';
import { CARD_LOCALES as vacuum } from '../cards/vacuum/i18n';
import { CARD_LOCALES as mower } from '../cards/mower/i18n';
import { CARD_LOCALES as valve } from '../cards/valve/i18n';
import { CARD_LOCALES as update } from '../cards/update/i18n';
import { CARD_LOCALES as weather } from '../cards/weather/i18n';
import { CARD_LOCALES as camera } from '../cards/camera/i18n';
import { CARD_LOCALES as picture } from '../cards/picture/i18n';
import { CARD_LOCALES as todo } from '../cards/todo/i18n';
import { CLIMATE_LOCALES as climate } from '../climate/i18n/locales';
import { CARD_LOCALES as climateDial } from '../cards/climate-dial/i18n';
import { CARD_LOCALES as climateTile } from '../cards/climate-tile/i18n';
import { CARD_LOCALES as climateBadge } from '../cards/climate-badge/i18n';
import { CARD_LOCALES as climateCluster } from '../cards/climate-cluster/i18n';
import { createI18n, flatten, type I18nHass, type I18nLayer } from '@decibel95/liquid-core';

/** The six languages of every card (see CONTRIBUTING-translations.md). */
export const LANGUAGES = ['en', 'nl', 'de', 'fr', 'es', 'it'] as const;
export type Language = (typeof LANGUAGES)[number];

/**
 * The climate cards (dial, tile, badge, cluster, from Liquid Climate) also speak Polish. The other cards have no pl
 * strings, so in Polish they fall back to English key by key (core's `core.*` strings are Polish since liquid-core 0.10).
 */
export const CLIMATE_LANGUAGES = [...LANGUAGES, 'pl'] as const;
export type ClimateLanguage = (typeof CLIMATE_LANGUAGES)[number];

type Tree = { [key: string]: string | Tree };

/** Product strings: shared by all cards. */
const PRODUCT: Record<Language, Tree> = { en, nl, de, fr, es, it };

/** One layer per language from nested JSON trees, flattened to dotted keys by core. */
function layer(trees: Record<string, Tree>, prefix = '', languages: readonly string[] = LANGUAGES): I18nLayer {
  return Object.fromEntries(languages.map((l) => [l, flatten(trees[l], prefix)]));
}

/** Card strings live under their card name: `light.card.name`, `tile.card.name`. */
const CARDS = { light, tile, badge, room, cover, fan, media, sensor, device, lock, alarm, person, chips, heading, entity, vacuum, mower, valve, update, weather, camera, picture, todo } as const;

/**
 * The climate strings, in CLIMATE_LANGUAGES: the shared tree under `climate.` (modes, options, menu, editor), each
 * climate card's own tree under `climate.<card>.` (`climate.dial.sending`). src/climate/i18n adds the `climate.` prefix
 * for the climate code, so its keys read as in Liquid Climate (`dial.sending`).
 */
const CLIMATE_CARDS = { climate, 'climate.dial': climateDial, 'climate.tile': climateTile, 'climate.badge': climateBadge, 'climate.cluster': climateCluster } as const;

/**
 * Core createI18n prepends the core layer (`core.*`); later layers win, so product wins over core and a card
 * over product. Card keys are namespaced by card name, so cards never clash with each other.
 */
const I18N = createI18n([
  layer(PRODUCT),
  ...Object.entries(CARDS).map(([name, c]) => layer(c as Record<Language, Tree>, `${name}.`)),
  ...Object.entries(CLIMATE_CARDS).map(([name, c]) => layer(c as Record<ClimateLanguage, Tree>, `${name}.`, CLIMATE_LANGUAGES)),
]);

/** The merged strings per language, flat keys (core, product, cards, climate). Mutable: a test may add a key. */
export const LOCALES = I18N.locales;
/** The language of our strings: the tag, else its base (nl-BE becomes nl), else en. Polish only has core and climate strings. */
export const resolveLanguage = I18N.resolveLanguage;

/** The string for `key` in the hass language (tag, base tag, then en), the key itself when missing. {name} placeholders are filled from vars. */
export function t(hass: { locale?: { language?: string }; language?: string } | null | undefined, key: string, vars?: Record<string, string | number>): string {
  return I18N.t(hass as I18nHass, key, vars);
}

/** The tile icon words HA itself ships (hui-tile-card, 2026.11); older versions know none, scripts keep ours. */
const HA_TILE_ICON: Readonly<Record<string, string>> = {
  'tile.iconToggle': 'ui.card.tile.icon_toggle',
  'tile.iconPress': 'ui.card.tile.icon_press',
  'tile.iconActivate': 'ui.card.tile.icon_activate',
};

/**
 * An icon label for `name`: HA's own word first (hass.localize, when it returns a filled string), else our `tile.icon*`
 * word. A result that still holds the placeholder (a localize that ignores the object form) counts as no word.
 */
export function tileIconLabel(hass: ({ localize?: (key: string, vars?: Record<string, string>) => string } & Parameters<typeof t>[0]) | null | undefined, key: string, name: string): string {
  const haKey = HA_TILE_ICON[key];
  if (haKey) {
    try {
      const word = hass?.localize?.(haKey, { name });
      if (typeof word === 'string' && word && !word.includes('{')) return word;
    } catch {
      // fall through to our word
    }
  }
  return t(hass, key, { name });
}
