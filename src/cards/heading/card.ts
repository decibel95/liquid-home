import { html, LitElement, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { focusRing, glassTokens, handleAction, hassNeedsRender, iconFor, ICONS, resolveGlass, type HomeAssistant } from '@decibel95/liquid-core';
import { lhIconPath } from '../../generic';
import { CARD_TYPES, TAGS } from '../../const';
import type { PartsHass } from '../../toggles';
import { renderBadges } from '../chips/badges';
import { actionHost } from '../tile/host';
import { normalizeConfig, type NormalizedHeadingConfig } from './config';
import { groupMembers, headingFigures, headingText } from './model';
import { headingCardStyles } from './styles';

const glyph = (path: string) => svg`<svg class="i" viewBox="0 0 24 24" stroke-width="2" aria-hidden="true"><path d=${path}></path></svg>`;

/**
 * The Liquid Home heading card (P7-TOK-3, P7-CHO-4 A): a heading on the dashboard background with no glass. Title 22 / 600
 * (`style: title`) or 15 / 600 (`subtitle`), an optional icon, an optional `navigation_path` that makes the whole title the
 * link (with a chevron, a 44 px target), and on the right nothing, a text from an entity, the figures of sensors, or badges.
 */
export class LiquidHomeHeadingCard extends LitElement {
  static override styles = [glassTokens, focusRing, headingCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: NormalizedHeadingConfig;

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    this._config = normalizeConfig(raw ?? {});
  }

  getCardSize(): number {
    return 1;
  }

  /** The grid options: the full width, one row. */
  getGridOptions() {
    return { columns: 12, rows: 1, min_columns: 4 };
  }

  /** The visual editor (`liquid-home-heading-editor`, src/editor/heading.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.headingEditor);
  }

  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    void hass;
    return { type: CARD_TYPES.heading, title: 'Heading', config_version: 1 };
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    const cfg = this._config;
    if (!changed.has('hass') || changed.size > 1 || !cfg || !this.hass) return true;
    const ids = [...(cfg.text_entity ? [cfg.text_entity] : []), ...(cfg.figures ?? [])];
    for (const id of cfg.text_entity ? [cfg.text_entity] : []) ids.push(...groupMembers(this.hass.states[id] ?? ({ attributes: {} } as never)));
    // Badges follow hass on their own, but they need it handed on.
    if (cfg.right === 'badges') return true;
    return hassNeedsRender(changed.get('hass') as HomeAssistant | undefined, this.hass, ids);
  }

  /** The title is the link: core's navigate action (same-origin paths only; the `hass-navigate` event first, then HA's own navigate). */
  private async _go(el: HTMLElement): Promise<void> {
    const cfg = this._config;
    if (!cfg?.navigation_path || !this.hass) return;
    await handleAction(el, this.hass, '', { action: 'navigate', navigation_path: cfg.navigation_path }, actionHost(this, () => undefined, cfg.look));
  }

  private _right(cfg: NormalizedHeadingConfig, hass: HomeAssistant): TemplateResult | typeof nothing {
    const ph = hass as unknown as PartsHass;
    if (cfg.right === 'text') {
      const text = cfg.text_entity ? headingText(ph, cfg.text_entity) : '';
      return text ? html`<span class="text">${text}</span>` : nothing;
    }
    if (cfg.right === 'figures') {
      return html`${headingFigures(ph, cfg.figures ?? []).map(
        (f) => html`<span class="fig">${glyph(f.glyph)}<span class="sr">${f.name}: </span>${f.text}</span>`,
      )}`;
    }
    if (cfg.right === 'badges') return html`${renderBadges(hass, cfg.badges ?? [], cfg.look)}`;
    return nothing;
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html``;
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const key = cfg.icon && cfg.icon !== 'none' ? iconFor(cfg.icon) : undefined;
    const path = cfg.icon === 'none' ? undefined : (lhIconPath(cfg.icon) ?? (key ? ICONS[key] : undefined));
    const icon = path ? html`<span class="gl" aria-hidden="true">${glyph(path)}</span>` : nothing;
    const content = html`${icon}<span class="label">${cfg.title}</span>${cfg.navigation_path ? html`<span class="gl chev" aria-hidden="true">${glyph(ICONS.chevronDown)}</span>` : nothing}`;
    const title = cfg.navigation_path
      ? html`<h2 class="t"><button class="hdl" type="button" @click=${(e: Event) => void this._go(e.currentTarget as HTMLElement)}>${content}</button></h2>`
      : html`<h2 class="t hdl static">${content}</h2>`;
    return html`<div class="heading g-${glass} ${cfg.style}">
      <div class="row">${title}<div class="side">${this._right(cfg, hass)}</div></div>
    </div>`;
  }
}
