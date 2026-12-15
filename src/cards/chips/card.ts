import { html, LitElement, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { t } from '../../i18n';
import { renderBadges } from './badges';
import { normalizeConfig, isChipEntity, type NormalizedChipsConfig } from './config';
import { chipsCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home chips: `entities` must be a list of entity ids or badge configs.';

/**
 * The Liquid Home chips card (P7-TOK-2, P7-CHO-3 A): a row of the shipped Liquid badges, no glass behind the row, gap 8,
 * wrapping to the next line. `entities` lists entity ids or badge configs; each one is a `liquid-home-badge` and keeps
 * its own look and actions, so every badge option works.
 */
export class LiquidHomeChipsCard extends LitElement {
  static override styles = [chipsCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: NormalizedChipsConfig;

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (raw?.entities !== undefined && !Array.isArray(raw.entities)) throw new Error(ENTITY_ERROR);
    this._config = normalizeConfig(raw ?? {});
  }

  getCardSize(): number {
    return 1;
  }

  /** The grid options: the full width, one row (the row grows when the chips wrap). */
  getGridOptions() {
    return { columns: 12, rows: 1, min_columns: 4 };
  }

  /** The visual editor (`liquid-home-chips-editor`, src/editor/chips.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.chipsEditor);
  }

  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const picks = Object.keys(hass?.states ?? {}).filter(isChipEntity).slice(0, 3);
    return { type: CARD_TYPES.chips, entities: picks.length ? picks : ['sensor.example'], config_version: 1 };
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    // The badges follow hass on their own; the row only needs it handed on.
    return changed.has('hass') || changed.has('_config');
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html``;
    return html`<div class="chips" role="group" aria-label=${t(this.hass, 'chips.card.name')}>${renderBadges(this.hass, cfg.entities, cfg.look)}</div>`;
  }
}
