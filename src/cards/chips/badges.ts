import { html, type TemplateResult } from 'lit';
import { ref } from 'lit/directives/ref.js';
import type { HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES } from '../../const';
import type { LookConfig } from '../../config';
import '../badge';
import { chipEntity, type ChipItem } from './config';

/** What the badge element offers: its hass and its setConfig. */
type BadgeEl = HTMLElement & { setConfig(raw: Record<string, unknown>): void };

/** The config each badge element got last, so a redraw does not set an unchanged config again. */
const applied = new WeakMap<Element, { item: ChipItem; look: LookConfig | undefined }>();

/**
 * The badge config of a chip: the chip's own options on top of the row's `look`, always of the badge type. A string chip
 * is `{ entity }`. Every option of the badge card passes through as written.
 */
export function badgeConfig(item: ChipItem, look?: LookConfig): Record<string, unknown> {
  const own = typeof item === 'string' ? { entity: item } : item;
  return { type: CARD_TYPES.badge, ...(look ? { look } : {}), ...own, entity: chipEntity(item) };
}

function configure(el: Element | undefined, item: ChipItem, look: LookConfig | undefined): void {
  const last = el && applied.get(el);
  if (!el || (last && last.item === item && last.look === look)) return;
  applied.set(el, { item, look });
  try {
    (el as BadgeEl).setConfig(badgeConfig(item, look));
  } catch {
    // A badge config the badge refuses draws nothing; the others still draw.
  }
}

/**
 * One `liquid-home-badge` per chip, each with its own look and actions (the badge draws its own glass; a row has none).
 * `look` is the row's look, which a chip may override with its own `look`.
 */
export function renderBadges(hass: HomeAssistant, items: readonly ChipItem[], look?: LookConfig): TemplateResult[] {
  return items.map((item) => html`<liquid-home-badge .hass=${hass} ${ref((el) => configure(el, item, look))}></liquid-home-badge>`);
}

