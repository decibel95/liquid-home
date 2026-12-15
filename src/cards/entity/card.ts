import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { focusRing, glassTokens, GestureController, hassNeedsRender, ICONS, TILE, TINT, rgba, resolveGlass, tileGridOptions, type ActionKey, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t, tileIconLabel } from '../../i18n';
import { tintColour, domainOfId } from '../../generic';
import { entityBehaviour, entityView, hasRowControls, pressLabelKey, type EntityView } from '../../generic/entity';
import { counterCall, pressCall, sendCall, timerCall, toggleCall, type EntityCall } from '../../generic/entity-writer';
import type { PartsHass } from '../../toggles';
import { bindBody, runBodyAction } from './body-actions';
import { tileSvg } from './frame';
import { normalizeConfig, isAnyEntity, type NormalizedEntityConfig } from './config';
import { entityCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home entity card: set `entity` to an entity id (domain.name).';

/** How long a failed call's "Command failed" line stays when no new state clears it (as the tile). */
export const ERROR_CLEAR_MS = 6000;

/**
 * The Liquid Home entity card (P7-COL-6, P7-TOK-4, P7-CHO-5 A): one tile for any domain without a Liquid card. The
 * behaviour follows the domain (src/generic/entity.ts): a toggle (the slot is the switch), a press (a chip without
 * chevron) or a value (the state on the right). A timer counts down and, at the default size, has pause or resume and
 * cancel; a counter has minus and plus. Tap on the text opens more-info. Every service call is in
 * src/generic/entity-writer.ts.
 */
export class LiquidHomeEntityCard extends LitElement {
  static override styles = [glassTokens, focusRing, entityCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: NormalizedEntityConfig;
  /** A call is on its way: the controls are disabled until HA answers. */
  @state() private _pending = false;
  /** The last call failed: the sub line says so until the next state or ERROR_CLEAR_MS. */
  @state() private _failed = false;
  private _failTimer?: ReturnType<typeof setTimeout>;
  private _tick?: ReturnType<typeof setInterval>;
  private readonly _gestures = new GestureController(this);

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isAnyEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    this._config = normalizeConfig(raw);
  }

  getCardSize(): number {
    return this._config && this._isDefault(this._config) ? 2 : 1;
  }

  getGridOptions() {
    const cfg = this._config;
    const domain = domainOfId(cfg?.entity);
    const grid = tileGridOptions(cfg && this._isDefault(cfg) ? 'default' : 'compact', domain);
    // A press chip or a value on the right leaves a 175 px tile (4 columns) one or two letters of name: they need 6 columns.
    if (!cfg || entityBehaviour(domain) === 'toggle') return grid;
    // Rows by content: below 200 px the chip or value sits under the name and the tile is taller than one row.
    return this._isDefault(cfg) ? { ...grid, min_columns: Math.max(grid.min_columns, 6) } : { ...grid, rows: 'auto', min_columns: Math.max(grid.min_columns, 6) };
  }

  /** The visual editor (`liquid-home-entity-card-editor`, src/editor/entity.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.entityEditor);
  }

  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const pick = Object.keys(hass?.states ?? {}).find((id) => /^(input_boolean|switch|button|timer|counter)\./.test(id));
    return { type: CARD_TYPES.entity, entity: pick ?? 'input_boolean.example', config_version: 1 };
  }

  /** The default size only where the domain has row 2 controls; every other domain draws the compact row. */
  private _isDefault(cfg: NormalizedEntityConfig): boolean {
    return cfg.size === 'default' && hasRowControls(domainOfId(cfg.entity));
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // The tick stopped on disconnect: draw again so a running timer starts it again.
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._stopTick();
    clearTimeout(this._failTimer);
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    if (!changed.has('hass') || changed.size > 1 || !this._config || !this.hass) return true;
    // A new state of the entity is the answer to a call: the failure line goes.
    if (this._failed && this.hass.states[this._config.entity] !== (changed.get('hass') as HomeAssistant | undefined)?.states[this._config.entity]) this._failed = false;
    return hassNeedsRender(changed.get('hass') as HomeAssistant | undefined, this.hass, [this._config.entity]);
  }

  protected override updated(): void {
    const cfg = this._config;
    const body = this.renderRoot.querySelector<HTMLElement>('button.body');
    if (!cfg || !body) bindBody(this._gestures, null, {}, () => undefined);
    else bindBody(this._gestures, body, cfg, (key, el) => void this._run(key, el));
    // A running timer redraws every second (the countdown).
    const s = cfg && this.hass?.states[cfg.entity];
    if (s && s.state === 'active' && domainOfId(s.entity_id) === 'timer' && this.isConnected) this._startTick();
    else this._stopTick();
  }

  private _startTick(): void {
    if (this._tick === undefined) this._tick = setInterval(() => this.requestUpdate(), 1000);
  }

  private _stopTick(): void {
    if (this._tick !== undefined) clearInterval(this._tick);
    this._tick = undefined;
  }

  private async _run(key: ActionKey, el: HTMLElement): Promise<void> {
    const cfg = this._config;
    if (cfg && this.hass) await runBodyAction(this, this.hass, cfg.entity, cfg.look, cfg, key, el);
  }

  /** Send a call; the controls stay disabled while it is pending and a refusal shows "Command failed". */
  private async _send(call: EntityCall | undefined): Promise<void> {
    if (!call || !this.hass || this._pending) return;
    this._pending = true;
    this._failed = false;
    const ok = await sendCall(this.hass, call);
    this._pending = false;
    if (!ok) {
      this._failed = true;
      clearTimeout(this._failTimer);
      this._failTimer = setTimeout(() => (this._failed = false), ERROR_CLEAR_MS);
    }
  }

  private _button(icon: string, label: string, disabled: boolean, onClick: () => void): TemplateResult {
    return html`<button class="press step" type="button" aria-label=${label} ?disabled=${disabled} @click=${onClick}>${tileSvg(icon, 16, 2.2)}</button>`;
  }

  /** The default size's row 2: the timer's pause or resume and cancel with the countdown, or the counter's minus and plus around the value. */
  private _row2(cfg: NormalizedEntityConfig, view: EntityView, name: string): TemplateResult {
    const hass = this.hass!;
    const named = (action: string) => t(hass, 'entity.actionName', { action, name });
    const off = view.unavailable || this._pending;
    if (view.domain === 'timer') {
      const phase = view.timer?.phase ?? 'idle';
      const paused = phase === 'paused';
      return html`<div class="r2">
        ${this._button(paused ? ICONS.play : ICONS.pause, named(t(hass, paused ? 'entity.resume' : 'entity.pause')), off || phase === 'idle', () => void this._send(timerCall(cfg.entity, paused ? 'resume' : 'pause')))}
        ${this._button(ICONS.close, named(t(hass, 'entity.cancel')), off || phase === 'idle', () => void this._send(timerCall(cfg.entity, 'cancel')))}
        <span class="val big" aria-hidden="true">${view.value ?? ''}</span>
      </div>`;
    }
    const c = view.counter ?? { value: null, canDecrement: false, canIncrement: false };
    return html`<div class="r2">
      ${this._button(ICONS.minus, named(t(hass, 'entity.decrement')), off || !c.canDecrement, () => void this._send(counterCall(cfg.entity, 'decrement')))}
      <span class="mid val big" aria-hidden="true">${c.value ?? ''}</span>
      ${this._button(ICONS.plus, named(t(hass, 'entity.increment')), off || !c.canIncrement, () => void this._send(counterCall(cfg.entity, 'increment')))}
    </div>`;
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html`<article class="tile compact g-dark"><span class="sub">${t(this.hass, 'entity.card.loading')}</span></article>`;
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur ?? defaultLook.blur}px` };
    const s = hass.states[cfg.entity];
    if (!s) {
      const name = cfg.name || cfg.entity;
      return html`<article class="tile compact rim g-${glass}" style=${styleMap(vars)} aria-label=${name}>
        <div class="hd"><span class="power un" aria-hidden="true">${tileSvg(ICONS.none, TILE.compact.glyph.size, TILE.compact.glyph.stroke)}</span>
          <div class="body static"><span class="name">${name}</span><span class="sub">${t(hass, 'entity.card.entityNotFound', { entity: cfg.entity })}</span></div></div>
      </article>`;
    }
    const name = cfg.name || String(s.attributes.friendly_name ?? '') || cfg.entity;
    const view = entityView(hass as unknown as PartsHass, s, Date.now(), cfg.icon);
    const compact = !this._isDefault(cfg);
    const sub = this._failed ? t(hass, 'common.commandFailed') : view.sub;
    const tint = view.tint === 'neutral' ? tintColour('neutral', glass) : null;
    const style = styleMap({
      background: tint ? rgba(tint, TINT.tile) : undefined,
      borderColor: tint ? rgba(tint, TINT.tileEdge) : undefined,
      color: tint ? 'var(--lc-bright)' : undefined,
    });
    const glyph = tileSvg(view.glyph, compact ? TILE.compact.glyph.size : 22, compact ? TILE.compact.glyph.stroke : 1.9);
    const cls = `power${view.unavailable ? ' un' : ''}${tint ? ' band-motion' : ''} m-${cfg.look.motion}`;
    const off = view.unavailable || this._pending;
    const slot =
      view.behaviour === 'toggle'
        ? html`<button
            class="press ${cls}"
            type="button"
            style=${style}
            aria-label=${tileIconLabel(hass, 'tile.iconToggle', name)}
            aria-pressed=${view.on ? 'true' : 'false'}
            ?disabled=${off}
            @click=${() => void this._send(toggleCall(cfg.entity, view.on))}
          >
            ${glyph}
          </button>`
        : html`<span class=${cls} style=${style} aria-hidden="true">${glyph}</span>`;
    let right: TemplateResult | typeof nothing = nothing;
    if (view.behaviour === 'press') {
      const label = t(hass, pressLabelKey(view.domain));
      right = html`<button class="press chip" type="button" aria-label=${t(hass, 'entity.actionName', { action: label, name })} ?disabled=${off} @click=${() => void this._send(pressCall(cfg.entity))}><span class="lbl">${label}</span></button>`;
    } else if (compact && view.value !== null) {
      right = html`<span class="val" aria-hidden="true">${view.value}</span>`;
    }
    // The value rides in the body's accessible name, so the text of the card reads "Laundry Active, ends 15:44, 12:40".
    const valueSr = view.behaviour === 'value' && view.value !== null ? html`<span class="sr">, ${view.value}</span>` : nothing;
    return html`<article
        class="tile rim g-${glass} ${compact ? 'compact' : 'default'}${compact && right !== nothing ? ' wraps' : ''}"
        style=${styleMap(vars)}
        aria-label=${t(hass, 'entity.aria', { name })}
      >
        <div class="hd">
          ${slot}<button class="body" type="button"><span class="name">${name}</span> <span class="sub ${this._failed ? 'err' : ''}">${sub}${valueSr}</span></button>${right}
        </div>
        ${compact ? nothing : this._row2(cfg, view, name)}
      </article>
      <span class="sr" aria-live="polite">${this._failed ? `${name}: ${sub}` : ''}</span>`;
  }
}
