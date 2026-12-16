import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { focusRing, glassTokens, GestureController, hassNeedsRender, resolveGlass, rgba, thresholdColour, ICONS, TILE, TINT, type ActionKey, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import { withUnit } from '../../sensors';
import { tintColour } from '../../generic';
import { personKind } from '../../people';
import { isUnusablePerson, personBattery, personPicture, personSub, type PersonHass } from '../../people/model';
import { bindBody, runBodyAction } from '../entity/body-actions';
import { tileSvg } from '../entity/frame';
import { normalizeConfig, isPersonEntity, type NormalizedPersonConfig } from './config';
import { personCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home person card: set `entity` to a person entity (person.*).';

/**
 * The Liquid Home person card (P7-TOK-1, P7-COL-1, P7-CHO-1 A, P7-CHO-2 A): the tile frame at the compact 56 (default) or
 * the default 120 with the battery pill. The picture fills the slot as a circle; without one the `user` glyph takes the
 * neutral tint at home or in a zone and stays plain when away. The sub line is the state word and "since" from
 * `last_changed`. Tap opens more-info. Unknown and unavailable draw at the unavailable opacity.
 */
export class LiquidHomePersonCard extends LitElement {
  static override styles = [glassTokens, focusRing, personCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: NormalizedPersonConfig;
  /** A picture that failed to load: the slot draws the glyph instead. */
  @state() private _brokenPicture?: string;
  private readonly _gestures = new GestureController(this);

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isPersonEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    this._config = normalizeConfig(raw);
    this._brokenPicture = undefined;
  }

  /** The size drawn: default only while a battery is found (otherwise the compact row is drawn). */
  private _drawsDefault(): boolean {
    const cfg = this._config;
    const s = cfg && this.hass?.states[cfg.entity];
    return !!cfg && cfg.size === 'default' && !!s && !!personBattery(this.hass as unknown as PersonHass, s, cfg.battery_entity);
  }

  getCardSize(): number {
    return this._drawsDefault() ? 2 : 1;
  }

  /** The grid options: compact is one row of 6 columns (min 4), default is two rows of the full width (P5-TOK-5). */
  getGridOptions() {
    return this._drawsDefault() ? { columns: 12, rows: 2, min_columns: 6 } : { columns: 6, rows: 1, min_columns: 4 };
  }

  /** The visual editor (`liquid-home-person-card-editor`, src/editor/person.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.personEditor);
  }

  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const pick = Object.keys(hass?.states ?? {}).find(isPersonEntity);
    return { type: CARD_TYPES.person, entity: pick ?? 'person.example', config_version: 1 };
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    if (!changed.has('hass') || changed.size > 1 || !this._config || !this.hass) return true;
    return hassNeedsRender(changed.get('hass') as HomeAssistant | undefined, this.hass, [this._config.entity, ...this._batteryIds()]);
  }

  /** The battery sensor the pill reads (the configured one, or the one found on the tracker device): its changes redraw the card too. */
  private _batteryIds(): string[] {
    const cfg = this._config;
    const s = cfg && this.hass?.states[cfg.entity];
    const battery = cfg?.size === 'default' && s ? personBattery(this.hass as unknown as PersonHass, s, cfg.battery_entity) : undefined;
    return battery ? [battery.entityId] : [];
  }

  protected override updated(): void {
    const cfg = this._config;
    const body = this.renderRoot.querySelector<HTMLElement>('button.body');
    if (!cfg || !body) return bindBody(this._gestures, null, {}, () => undefined);
    bindBody(this._gestures, body, cfg, (key, el) => void this._run(key, el));
  }

  private async _run(key: ActionKey, el: HTMLElement): Promise<void> {
    const cfg = this._config;
    if (cfg && this.hass) await runBodyAction(this, this.hass, cfg.entity, cfg.look, cfg, key, el);
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) {
      return html`<article class="tile compact g-dark"><span class="sub">${t(this.hass, 'person.card.loading')}</span></article>`;
    }
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur ?? defaultLook.blur}px` };
    const s = hass.states[cfg.entity];
    if (!s) {
      const name = cfg.name || cfg.entity;
      return html`<article class="tile compact rim g-${glass}" style=${styleMap(vars)} aria-label=${name}>
        <div class="hd"><span class="power round un" aria-hidden="true">${tileSvg(ICONS.user, TILE.compact.glyph.size, TILE.compact.glyph.stroke)}</span>
          <div class="body static"><span class="name">${name}</span><span class="sub">${t(hass, 'person.card.entityNotFound', { entity: cfg.entity })}</span></div></div>
      </article>`;
    }
    const ph = hass as unknown as PersonHass;
    const name = cfg.name || String(s.attributes.friendly_name ?? '') || cfg.entity;
    const sub = personSub(ph, s);
    const unusable = isUnusablePerson(s.state);
    const picture = cfg.show_picture ? personPicture(hass as { hassUrl?: (p: string) => string }, s) : undefined;
    const shown = picture && picture !== this._brokenPicture && !unusable ? picture : undefined;
    // The picture hides the tint: the word carries the state (P7-COL-1). Unknown and unavailable are plain.
    const tint = shown || unusable ? null : tintColour(personKind(s.state), glass);
    const battery = cfg.size === 'default' ? personBattery(ph, s, cfg.battery_entity) : undefined;
    // No battery reading: the default size falls back to the compact row (the pill is what the second row is for).
    const compact = !battery;
    const size = compact ? TILE.compact.glyph.size : 22;
    const stroke = compact ? TILE.compact.glyph.stroke : 1.9;
    const slot = html`<span
      class="power round${shown ? ' has-pic' : ''}${tint ? ' band-motion' : ''}${unusable ? ' un' : ''} m-${cfg.look.motion}"
      aria-hidden="true"
      style=${styleMap({
        background: tint ? rgba(tint, TINT.tile) : undefined,
        borderColor: tint ? rgba(tint, TINT.tileEdge) : undefined,
        color: tint ? 'var(--lc-bright)' : undefined,
      })}
      >${shown ? html`<img class="pic" src=${shown} alt="" draggable="false" @error=${() => (this._brokenPicture = shown)} />` : tileSvg(ICONS.user, size, stroke)}</span
    >`;
    const row2 = battery
      ? html`<div class="r2">
          <span class="pill" role="img" aria-label=${t(hass, 'person.card.batteryLabel', { percent: withUnit(hass, battery.percent, '%') })}
            ><span style=${styleMap({ color: battery.band === 'plain' ? 'var(--lc-fg2)' : thresholdColour(battery.band, glass), display: 'flex' })}>${tileSvg(ICONS.battery, 18, 2)}</span
            ><span>${withUnit(hass, battery.percent, '%')}</span></span
          ><span class="pp">${battery.label}</span>
        </div>`
      : nothing;
    return html`<article
      class="tile rim g-${glass} ${compact ? 'compact' : 'default'}"
      style=${styleMap(vars)}
      aria-label=${`${name}, ${sub}`}
    >
      <div class="hd">${slot}<button class="body" type="button"><span class="name">${name}</span> <span class="sub">${sub}</span></button></div>
      ${row2}
    </article>`;
  }
}
