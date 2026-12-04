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
import { createI18n, flatten, type I18nHass, type I18nLayer } from '@decibel95/liquid-core';

/** The six shipped languages (see CONTRIBUTING-translations.md). */
export const LANGUAGES = ['en', 'nl', 'de', 'fr', 'es', 'it'] as const;
export type Language = (typeof LANGUAGES)[number];

type Tree = { [key: string]: string | Tree };

/** Product strings: shared by all cards. */
const PRODUCT: Record<Language, Tree> = { en, nl, de, fr, es, it };

/** One layer per language from nested JSON trees, flattened to dotted keys by core. */
function layer(trees: Record<Language, Tree>, prefix = ''): I18nLayer {
  return Object.fromEntries(LANGUAGES.map((l) => [l, flatten(trees[l], prefix)]));
}

/** Card strings live under their card name: `light.card.name`, `tile.card.name`. */
const CARDS = { light, tile, badge, room, cover, fan, media, sensor, device, lock, alarm } as const;

/**
 * Core createI18n prepends the core layer (`core.*`); later layers win, so product wins over core and a card
 * over product. Card keys are namespaced by card name, so cards never clash with each other.
 */
const I18N = createI18n([layer(PRODUCT), ...Object.entries(CARDS).map(([name, c]) => layer(c as Record<Language, Tree>, `${name}.`))]);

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
