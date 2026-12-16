import { html, LitElement, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  bandMotion,
  CHOICE,
  ChoiceListController,
  focusRing,
  GestureController,
  glassTokens,
  handleAction,
  hasAction,
  hassNeedsRender,
  ICONS,
  popoverStyles,
  renderChoiceList,
  resolveAction,
  resolveGlass,
  rgba,
  tileChrome,
  TILE,
  TINT,
  type ActionConfig,
  type ActionKey,
  type ActionKeys,
  type ActionValue,
  type HassEntity,
  type HomeAssistant,
} from '@decibel95/liquid-core';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import { withUnit } from '../../sensors/format';
import type { TintKind } from '../../generic';
import { tintColour } from '../../generic';
import { stateWord, type PartsHass } from '../../toggles';
import { batteryCandidates, batteryLevel, currentFanSpeed, fanLabel, fanSpeeds, robotSubParts, type RobotControls, type RobotHass } from '../../vacuums/model';
import type { ServiceHass } from '../../vacuums/writer';
import { actionHost, moreInfo } from '../tile/host';
import type { RobotSize } from './config';
import { robotStyles } from './styles';

/** What the vacuum and the mower card read from their normalized config. */
export interface RobotConfig {
  entity: string;
  name?: string;
  size: RobotSize;
  dock: boolean;
  fan?: boolean;
  fan_labels?: Record<string, string>;
  battery: boolean;
  battery_entity?: string;
  tap_action?: ActionValue;
  hold_action?: ActionValue;
  look: { glass: 'theme' | 'dark' | 'light'; blur: number; motion: 'rich' | 'subtle' | 'minimal' };
}

/** What differs between the vacuum card and the mower card: the i18n namespace, the glyph, the model and the writer. */
/** The first-button actions of a card; Return to dock is `dock` on top of them. */
export type RobotPrimary = 'start' | 'pause' | 'stop';

export interface RobotAdapter<A extends RobotPrimary = RobotPrimary> {
  /** The card's i18n namespace and docs key. */
  key: 'vacuum' | 'mower';
  glyph: string;
  isEntity(id: unknown): boolean;
  kind(state: string): TintKind;
  controls(stateObj: HassEntity, cfg: RobotConfig): RobotControls<A>;
  send(hass: ServiceHass, entityId: string, action: A | 'dock'): Promise<boolean>;
  sendFan?(hass: ServiceHass, entityId: string, speed: string): Promise<boolean>;
}

/** The glyph of each first-button action and of the dock button (core ICONS). */
const ACTION_GLYPH: Record<RobotPrimary | 'dock', string> = { start: ICONS.play, pause: ICONS.pause, stop: ICONS.stop, dock: ICONS.house };

/**
 * The vacuum and lawn mower card (P7-COL-2, P7-COL-3, P7-TOK-5, P7-TOK-6, P7-CHO-6 A, P7-CHO-7 A, P7-CHO-8 A, P7-CON-4): the
 * Liquid tile frame (`article.tile.rim`), compact (56, the slot starts or pauses) or default (120, row 2 holds the
 * buttons and the fan speed chip). The state is in the glyph tint and the sub line, an error is the word Error in the
 * warn text style, unavailable dims the card. The body opens more-info. The fan speed chip opens the core choice list.
 */
export abstract class LiquidHomeRobotCard<C extends RobotConfig, A extends RobotPrimary = RobotPrimary> extends LitElement {
  static override styles = [glassTokens, focusRing, tileChrome, bandMotion, popoverStyles, robotStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() protected _config?: C;
  /** A fan speed picked and sent: shown until the entity reports a different speed (or the call fails). */
  @state() private _fanSent?: { value: string; from: string | undefined };
  private _busy = false;

  /** The fan speed list under the chip (core ChoiceListController): the card renders it, the host stays here. */
  readonly choice = new ChoiceListController(this);

  /** Tap and hold on the name (tap_action, hold_action) through core's gesture recogniser and handleAction. */
  private readonly _bodyGestures = new GestureController(this);

  protected abstract readonly _robot: RobotAdapter<A>;
  protected abstract _normalize(raw: Record<string, unknown>): C;

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !this._robot.isEntity(raw.entity)) throw new Error(this._entityError());
    const next = this._normalize(raw);
    if (this._config && this._config.entity !== next.entity) {
      this.choice.close('edit');
      this._fanSent = undefined;
    }
    this._config = next;
  }

  /** The error of setConfig stays English (no hass yet when HA validates a config). */
  protected abstract _entityError(): string;

  getCardSize(): number {
    return this._config?.size === 'compact' ? 1 : 2;
  }

  /** Compact is one grid row of 56, default two (120), as the tile; 6 columns at the least. */
  getGridOptions() {
    return { columns: 12, rows: this._config?.size === 'compact' ? 1 : 2, min_columns: 6, min_rows: 1 };
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    const cfg = this._config;
    if (!changed.has('hass') || changed.size > 1 || !cfg || !this.hass) return true;
    const prev = changed.get('hass') as HomeAssistant | undefined;
    const watch = [cfg.entity, ...batteryCandidates(this.hass as unknown as RobotHass, cfg.entity, cfg.battery_entity)];
    return hassNeedsRender(prev, this.hass, watch);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.choice.close('disconnect');
  }

  // ---- Actions ---------------------------------------------------------

  /** The action of `key`: the tap defaults to more-info, the hold to none. */
  private _bodyAction(key: ActionKey): ActionConfig {
    return resolveAction(this._config as unknown as ActionKeys, key, { tap_action: { action: 'more-info' } });
  }

  private async _runBody(key: ActionKey, el: HTMLElement): Promise<void> {
    const cfg = this._config;
    const action = this._bodyAction(key);
    if (!cfg || !this.hass || action.action === 'none') return;
    const host = actionHost(this, () => moreInfo(this, cfg.entity), cfg.look, () => cfg.name || undefined);
    const res = await handleAction(el, this.hass, cfg.entity, action, host);
    if (!res.ok) this._notifyFailed();
  }

  protected override updated(): void {
    const body = this.renderRoot.querySelector<HTMLElement>('button.body');
    this._bodyGestures.bind(body, {
      hasHold: hasAction(this._bodyAction('hold_action')),
      hasDoubleTap: false,
      onTap: () => body && void this._runBody('tap_action', body),
      onHold: () => body && void this._runBody('hold_action', body),
      onDoubleTap: () => undefined,
    });
  }

  private _notifyFailed(): void {
    this.dispatchEvent(new CustomEvent('hass-notification', { detail: { message: t(this.hass, 'common.commandFailed') }, bubbles: true, composed: true }));
  }

  /** One service call at a time: a second tap while a call is out is ignored. A failure is a toast, never a thrown error. */
  private async _act(action: A | 'dock'): Promise<void> {
    const hass = this.hass;
    const cfg = this._config;
    if (!hass || !cfg || this._busy) return;
    this._busy = true;
    try {
      if (!(await this._robot.send(hass, cfg.entity, action))) this._notifyFailed();
    } finally {
      this._busy = false;
    }
  }

  private _fan(stateObj: HassEntity): string | undefined {
    const current = currentFanSpeed(stateObj);
    return this._fanSent && this._fanSent.from === current ? this._fanSent.value : current;
  }

  /** What a fan speed is called on the card: the `fan_labels` entry, a translation, else the prettified value. */
  private _fanLabel(raw: string): string {
    return fanLabel(raw, this._config?.fan_labels, (key) => {
      const word = t(this.hass, key);
      return word === key ? undefined : word;
    });
  }

  private _toggleFan(chip: HTMLElement): void {
    const stateObj = this.hass && this._config ? this.hass.states[this._config.entity] : undefined;
    if (!stateObj) return;
    if (this.choice.isOpen) {
      this.choice.close('outside');
      return;
    }
    const options = fanSpeeds(stateObj).map((value) => ({ value, label: this._fanLabel(value) }));
    this.choice.open(chip, options, this._fan(stateObj), (value) => void this._pickFan(value));
  }

  private async _pickFan(value: string): Promise<void> {
    const hass = this.hass;
    const cfg = this._config;
    const stateObj = cfg ? hass?.states[cfg.entity] : undefined;
    if (!hass || !cfg || !stateObj || !this._robot.sendFan || value === currentFanSpeed(stateObj)) return;
    this._fanSent = { value, from: currentFanSpeed(stateObj) };
    const ok = await this._robot.sendFan(hass, cfg.entity, value);
    if (!ok) {
      this._fanSent = undefined;
      this._notifyFailed();
    }
  }

  // ---- Render ----------------------------------------------------------

  private _icon(path: string, size: number, stroke: number) {
    return svg`<svg class="i" width=${size} height=${size} viewBox="0 0 24 24" stroke-width=${stroke} aria-hidden="true"><path d=${path}></path></svg>`;
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    const key = this._robot.key;
    if (!cfg || !this.hass) {
      return html`<article class="tile rim g-dark compact una" style=${styleMap({ '--_blur': `${cfg?.look.blur ?? defaultLook.blur}px` })}>
        <div class="hd"><div class="body"><span class="name">${t(this.hass, `${key}.card.loading`)}</span></div></div>
      </article>`;
    }
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur}px` };
    const stateObj = hass.states[cfg.entity];
    if (!stateObj) {
      const name = cfg.name || cfg.entity;
      return html`<article class="tile rim g-${glass} compact una" style=${styleMap(vars)} aria-label=${name}>
        <div class="hd"><div class="body"><span class="name">${name}</span><span class="sub">${t(hass, `${key}.card.entityNotFound`, { entity: cfg.entity })}</span></div></div>
      </article>`;
    }
    const name = cfg.name || String(stateObj.attributes.friendly_name ?? '') || cfg.entity;
    const compact = cfg.size === 'compact';
    const unavailable = stateObj.state === 'unavailable';
    const controls = this._robot.controls(stateObj, cfg);
    const tint = unavailable ? null : tintColour(this._robot.kind(stateObj.state), glass);
    const battery = cfg.battery ? batteryLevel(hass as unknown as RobotHass, cfg.entity, cfg.battery_entity) : null;
    const parts = robotSubParts(stateObj.state, battery, cfg.battery);
    const word = stateWord(hass as PartsHass, stateObj);
    const sub = parts.battery === null ? word : t(hass, compact ? `${key}.subCompact` : `${key}.sub`, { word, battery: withUnit(hass, parts.battery, '%') });
    const row2 = compact ? nothing : this._renderRow(stateObj, name, controls);
    const single = !compact && row2 === nothing;
    const cls = `tile rim g-${glass} m-${cfg.look.motion} ${compact ? 'compact' : 'default'}${single ? ' single' : ''}${unavailable ? ' una' : ''}`;
    const iconStyle = styleMap({
      background: tint ? rgba(tint, TINT.tile) : undefined,
      borderColor: tint ? rgba(tint, TINT.tileEdge) : undefined,
      color: tint ? 'var(--lc-bright)' : 'var(--lc-fg2)',
    });
    const glyph = this._icon(this._robot.glyph, compact ? TILE.compact.glyph.size : 22, compact ? TILE.compact.glyph.stroke : 1.9);
    // Compact: the slot is the first button (start or pause). Default: a plain glyph, the buttons are in row 2.
    const slot =
      compact && controls.primary
        ? html`<button class="press power band-motion" type="button" aria-label=${this._label(controls.primary, name)} ?disabled=${!controls.primaryEnabled} style=${iconStyle} @click=${() => void this._act(controls.primary!)}>${glyph}</button>`
        : html`<span class="power band-motion static" aria-hidden="true" style=${iconStyle}>${glyph}</span>`;
    return html`<article class=${cls} style=${styleMap(vars)}>
        <div class="hd">
          ${slot}
          <button class="body" type="button" aria-label=${`${name}, ${sub}`}>
            <span class="name">${name}</span> <span class="sub${parts.alert ? ' err' : ''}">${sub}</span>
          </button>
        </div>
        ${compact || single ? nothing : html`<div class="r2">${row2}</div>`}
      </article>
      <div class="g-${glass}">${renderChoiceList(this.choice, { label: t(hass, 'vacuum.fanSpeed'), t: (k, v) => t(hass, k, v), motion: cfg.look.motion === 'minimal' ? 'minimal' : undefined })}</div>`;
  }

  /** The aria label of an icon button: "Start Demo vacuum", "Return Demo vacuum to dock". */
  private _label(action: A | 'dock', name: string): string {
    return t(this.hass, `${this._robot.key}.aria.${action}`, { name });
  }

  /** Row 2 of the default tile: the first button, Return to dock, and the fan speed chip, each only when it applies. */
  private _renderRow(stateObj: HassEntity, name: string, c: RobotControls<A>): TemplateResult | typeof nothing {
    const parts: TemplateResult[] = [];
    if (c.primary) {
      const action = c.primary;
      parts.push(this._r44(action, name, c.primaryEnabled, 16));
    }
    if (c.dock) parts.push(this._r44('dock', name, c.dockEnabled, 18));
    if (c.fan) parts.push(this._chip(stateObj, name, c.fanEnabled));
    return parts.length ? html`${parts}` : nothing;
  }

  private _r44(action: A | 'dock', name: string, enabled: boolean, size: number): TemplateResult {
    return html`<button
      class="press r44"
      type="button"
      data-action=${action}
      aria-label=${this._label(action, name)}
      ?disabled=${!enabled}
      @click=${() => void this._act(action)}
    >
      ${this._icon(ACTION_GLYPH[action], size, 2)}
    </button>`;
  }

  /** P6-TOK-10: the fan speed chip, one 44 px button with the key "Fan", the speed and the chevron (CHOICE-6 A). */
  private _chip(stateObj: HassEntity, name: string, enabled: boolean): TemplateResult {
    const raw = this._fan(stateObj);
    const speed = raw === undefined ? '' : this._fanLabel(raw);
    return html`<button
      class="press chip"
      type="button"
      aria-haspopup="menu"
      aria-expanded=${this.choice.isOpen ? 'true' : 'false'}
      aria-label=${t(this.hass, 'vacuum.aria.fan', { name, value: speed })}
      ?disabled=${!enabled}
      @click=${(e: Event) => this._toggleFan(e.currentTarget as HTMLElement)}
    >
      <span class="cv"><span class="ck">${t(this.hass, 'vacuum.fan')}</span> ${speed}</span>${this._icon(ICONS.chevronDown, CHOICE.chip.chevron.size, CHOICE.chip.chevron.stroke)}
    </button>`;
  }
}
