import { html, LitElement, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { withUnit } from '../../sensors/format';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  DISABLED_OPACITY,
  focusRing,
  GestureController,
  handleAction,
  hasAction,
  resolveAction,
  glassTokens,
  hassNeedsRender,
  ICONS,
  renderSlider,
  resolveGlass,
  rgba,
  SliderController,
  sliderStyles,
  thresholdColour,
  tileChrome,
  tileGridOptions,
  TILE,
  TINT,
  UNAVAILABLE_POWER_OPACITY,
  type ActionConfig,
  type ActionKey,
  type ActionKeys,
  type HassEntity,
  type HomeAssistant,
  type SliderView,
} from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import { LH_ICONS } from '../../icons';
import { stateWord } from '../../toggles';
import type { SensorHass } from '../../sensors';
import {
  pairChips,
  showStop,
  slotToggle,
  sliderValue,
  valveCommand,
  valveGlyph,
  valveLayout,
  valveSub,
  valveTint,
  valveView,
  type ValveView,
} from '../../valves/model';
import { sendValve, type ValveService } from '../../valves/writer';
import { actionHost, moreInfo } from '../tile/host';
import { isValveEntity, normalizeConfig, type NormalizedValveConfig } from './config';
import { tileRowStyles, valveCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home valve card: set `entity` to a valve entity (valve.*).';

/** How long a position the user set is drawn while HA has not reported it back, and how long "Command failed" stays. */
export const HOLD_MS = 10_000;
export const ERROR_MS = 6_000;

/**
 * The Liquid Home valve card (gate 2 prototype 0.9 valve; P7-COL-4, P7-TOK-7, P7-CHO-9 A, P7-CHO-10 A): the tile frame
 * (`section.lc.rim.tile`, one backdrop-filter) with the drop (or gauge) slot, the name and the state word.
 * The default size has row 2: the Close and Open pair (only Open tinted while open) or, for a valve with a position, the
 * core horizontal slider with a round Stop button while it moves. The compact size is one row where the slot opens and
 * closes the valve. Tapping the name opens HA's more-info.
 */
export class LiquidHomeValveCard extends LitElement {
  static override styles = [glassTokens, focusRing, sliderStyles, tileChrome, tileRowStyles, valveCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: NormalizedValveConfig;
  /** The position the user set, drawn until HA reports it (or HOLD_MS passes). */
  @state() private _target?: number;
  /** The last call failed: the sub line says so for ERROR_MS. */
  @state() private _failed = false;

  /** Tap and hold on the name (tap_action, hold_action) through core's gesture recogniser and handleAction. */
  private readonly _bodyGestures = new GestureController(this);
  private _holdTimer?: ReturnType<typeof setTimeout>;
  private _errorTimer?: ReturnType<typeof setTimeout>;

  /** The position slider: a drag previews, the end of the gesture sends one `valve.set_valve_position`. */
  readonly slider = new SliderController(this, {
    onEnd: (value) => {
      if (value !== null) void this._setPosition(value);
    },
  });

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isValveEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    const next = normalizeConfig(raw);
    if (next.entity !== this._config?.entity) this._reset();
    this._config = next;
  }

  getCardSize(): number {
    return this._config?.size === 'compact' ? 1 : 2;
  }

  getGridOptions() {
    return tileGridOptions(this._config?.size ?? 'default', 'valve');
  }

  /** The visual editor (`liquid-home-valve-card-editor`, src/editor/valve.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.valveEditor);
  }

  /** The first valve of the instance, one with a position first. */
  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const ids = Object.keys(hass?.states ?? {}).filter(isValveEntity);
    const pick = ids.find((id) => (Number(hass?.states[id]?.attributes?.supported_features) & 4) !== 0) ?? ids[0];
    return { type: CARD_TYPES.valve, entity: pick ?? 'valve.example', config_version: 1 };
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._reset();
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    const cfg = this._config;
    if (!changed.has('hass') || changed.size > 1 || !cfg || !this.hass) return true;
    return hassNeedsRender(changed.get('hass') as HomeAssistant | undefined, this.hass, [cfg.entity]);
  }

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
    if (!res.ok) this._fail();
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

  protected override willUpdate(): void {
    // The held position is dropped once HA reports it.
    const s = this._state();
    if (this._target !== undefined && s) {
      const pos = valveView(s).position;
      if (pos !== null && Math.abs(pos - this._target) < 0.5) this._clearHold();
    }
  }

  // ---- State -----------------------------------------------------------

  private _state(): HassEntity | undefined {
    const cfg = this._config;
    return cfg ? this.hass?.states[cfg.entity] : undefined;
  }

  private _reset(): void {
    this._clearHold();
    clearTimeout(this._errorTimer);
    this._errorTimer = undefined;
    this._failed = false;
  }

  private _clearHold(): void {
    clearTimeout(this._holdTimer);
    this._holdTimer = undefined;
    this._target = undefined;
  }

  private _fail(): void {
    this._failed = true;
    clearTimeout(this._errorTimer);
    this._errorTimer = setTimeout(() => {
      this._errorTimer = undefined;
      this._failed = false;
    }, ERROR_MS);
  }

  /** One service call; a refusal shows "Command failed" and takes back the held position. */
  private async _send(service: ValveService, position?: number): Promise<void> {
    const hass = this.hass;
    const entity = this._config?.entity;
    if (!hass || !entity) return;
    this._failed = false;
    try {
      await sendValve(hass, service, entity, position);
    } catch {
      // A fixed string only: HA's error text is never shown.
      if (this._config?.entity === entity && this.isConnected) {
        this._clearHold();
        this._fail();
      }
    }
  }

  private _setPosition(value: number): Promise<void> {
    const position = Math.round(value);
    this._target = position;
    clearTimeout(this._holdTimer);
    this._holdTimer = setTimeout(() => this._clearHold(), HOLD_MS);
    return this._send('set_valve_position', position);
  }

  private _press(view: ValveView, which: 'open' | 'close'): void {
    const command = valveCommand(view, which);
    if (command) void this._send(command);
  }

  // ---- Render ----------------------------------------------------------

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) {
      return html`<section class="lc tile default g-dark" style=${styleMap({ '--_blur': `${cfg?.look.blur ?? defaultLook.blur}px` })}>
        <span class="sub">${t(this.hass, 'valve.card.loading')}</span>
      </section>`;
    }
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur}px` };
    const s = this._state();
    if (!s) {
      const name = cfg.name || cfg.entity;
      return html`<section class="lc rim tile default g-${glass}" style=${styleMap(vars)} aria-label=${name}>
        <div class="hd"><div class="body"><span class="name">${name}</span><span class="sub">${t(hass, 'valve.card.entityNotFound', { entity: cfg.entity })}</span></div></div>
      </section>`;
    }
    const view = valveView(s);
    const name = cfg.name || view.name;
    const compact = cfg.size === 'compact';
    const layout = valveLayout(view, cfg.controls);
    const dragging = this.slider.dragging && this.slider.preview !== undefined && layout === 'slider' && !compact;
    const sub = this._failed
      ? t(hass, 'common.commandFailed')
      : valveSub(
          view,
          compact ? 'pair' : layout,
          {
            state: stateWord(hass as SensorHass, s),
            open: t(hass, 'valve.state.open'),
            closed: t(hass, 'valve.state.closed'),
            percent: (value) => withUnit(hass, value, '%'),
          },
          dragging ? this.slider.preview : undefined,
        );
    const colour = thresholdColour('normal', glass);
    const sizeClass = compact ? 'compact' : 'default';
    return html`<section
        class="lc rim tile ${sizeClass} g-${glass} m-${cfg.look.motion}"
        style=${styleMap(vars)}
        aria-label=${t(hass, 'valve.aria.card', { name })}
      >
        <div class="hd">
          ${this._renderSlot(view, name, compact, colour)}
          <button class="body" type="button">
            <span class="name">${name}</span><span class="sr">, </span><span class="sub ${this._failed ? 'err' : ''}">${sub}</span>
          </button>
        </div>
        ${compact ? nothing : this._renderRow(view, layout, name, colour)}
      </section>
      <span class="sr" aria-live="polite">${this._failed ? `${name}: ${sub}` : ''}</span>`;
  }

  private _glyph(path: string, size: number, stroke: number) {
    return svg`<svg class="i" width=${size} height=${size} viewBox="0 0 24 24" stroke-width=${stroke} aria-hidden="true"><path d=${path}></path></svg>`;
  }

  /** The slot: a plain icon at the default size, the open and close toggle at the compact one (P7-COL-4 tint). */
  private _renderSlot(view: ValveView, name: string, compact: boolean, colour: string) {
    const cfg = this._config!;
    const tinted = valveTint(view.state) === 'neutral';
    const path = LH_ICONS[valveGlyph(view, cfg.icon)];
    const glyph = compact ? this._glyph(path, TILE.compact.glyph.size, TILE.compact.glyph.stroke) : this._glyph(path, 22, 1.9);
    const tone = {
      background: tinted ? rgba(colour, TINT.tile) : undefined,
      borderColor: tinted ? rgba(colour, TINT.tileEdge) : undefined,
      color: tinted ? 'var(--lc-bright)' : undefined,
    };
    if (!compact) return html`<span class="power ${view.available ? '' : 'una'}" aria-hidden="true" style=${styleMap(tone)}>${glyph}</span>`;
    const toggle = slotToggle(view);
    return html`<button
      class="press power ${view.available ? '' : 'una'}"
      type="button"
      aria-label=${t(this.hass, toggle.pressed ? 'valve.aria.close' : 'valve.aria.open', { name })}
      aria-pressed=${toggle.pressed ? 'true' : 'false'}
      ?disabled=${toggle.disabled}
      style=${styleMap({ ...tone, opacity: !view.available ? undefined : toggle.disabled ? String(DISABLED_OPACITY) : undefined })}
      @click=${() => !toggle.disabled && void this._send(toggle.command)}
    >
      ${glyph}
    </button>`;
  }

  private _renderRow(view: ValveView, layout: 'pair' | 'slider', name: string, colour: string) {
    return layout === 'slider' ? this._renderSliderRow(view, name, colour) : this._renderPair(view, name, colour);
  }

  /** P7-CHO-10 A: Close and Open in the chip shape; only Open carries the tint, while the valve is open; both aria-pressed. */
  private _renderPair(view: ValveView, name: string, colour: string) {
    const chips = pairChips(view);
    const chip = (which: 'close' | 'open') => {
      const c = chips[which];
      return html`<button
        class="press chip grow"
        type="button"
        data-action=${which}
        aria-pressed=${c.pressed ? 'true' : 'false'}
        ?disabled=${c.disabled}
        style=${styleMap({
          background: c.tinted ? rgba(colour, TINT.tile) : undefined,
          borderColor: c.tinted ? rgba(colour, TINT.tileEdge) : undefined,
          opacity: c.disabled && !view.available ? String(UNAVAILABLE_POWER_OPACITY) : undefined,
        })}
        @click=${() => this._press(view, which)}
      >
        <span class="cv">${t(this.hass, `valve.action.${which}`)}</span>
      </button>`;
    };
    return html`<div class="r2 pair" role="group" aria-label=${t(this.hass, 'valve.aria.group', { name })}>${chip('close')}${chip('open')}</div>`;
  }

  /** P7-TOK-7: the core horizontal slider; the round Stop only while the valve opens or closes. */
  private _renderSliderRow(view: ValveView, name: string, colour: string) {
    const cfg = this._config!;
    const hass = this.hass!;
    const value = this._target ?? sliderValue(view);
    const sliderView: SliderView = {
      kind: 'position',
      orientation: 'horizontal',
      value,
      on: true,
      available: view.available,
      color: colour,
      label: t(hass, 'valve.aria.position', { name }),
      valueText: (n) => (n === 0 ? t(hass, 'valve.state.closed') : withUnit(hass, n, '%')),
      motion: cfg.look.motion,
      ticker: view.moving,
      hass,
      i18n: { t },
    };
    return html`<div class="r2">
      ${renderSlider(this.slider, sliderView)}
      ${showStop(view, 'slider', cfg.stop)
        ? html`<button class="press rbtn" type="button" data-action="stop" aria-label=${t(hass, 'valve.aria.stop', { name })} @click=${() => void this._send('stop_valve')}>
            ${this._glyph(ICONS.stop, 16, 2)}
          </button>`
        : nothing}
    </div>`;
  }
}
