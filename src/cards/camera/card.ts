import { html, LitElement, nothing, svg, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  dialChrome,
  focusRing,
  GestureController,
  glassTokens,
  handleAction,
  hasAction,
  ICONS,
  resolveAction,
  resolveGlass,
  type ActionConfig,
  type ActionKey,
  type ActionKeys,
  type HomeAssistant,
} from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import { LH_ICONS } from '../../icons';
import { cameraMode, entityPicture, SNAPSHOT_MS, snapshotUrl, stateLine, supportsStream, type CameraMode } from '../../cameras/model';
import { zoneTime, type SensorHass } from '../../sensors';
import { stateWord } from '../../toggles';
import { actionHost, moreInfo } from '../tile/host';
import { lightCardStyles } from '../light/styles';
import { sensorCardStyles } from '../sensor/styles';
import { normalizeConfig, isCameraEntity, type NormalizedCameraConfig } from './config';
import { cameraCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home camera card: set `entity` to a camera entity (camera.*).';

/** HA's own stream element (live view, CHO-16 A). */
const STREAM_TAG = 'ha-camera-stream';

/** A 24 px glyph drawn like the other cards (stroke 1.9, lucide style). */
const glyph = (path: string, size: number): TemplateResult =>
  svg`<svg class="i" width=${size} height=${size} viewBox="0 0 24 24" stroke-width="1.9" aria-hidden="true"><path d=${path}></path></svg>`;

/**
 * The Liquid Home camera card (P7-COL-9, P7-TOK-10, P7-CHO-16 A): one glass card (`section.lc.rim`, radius 40, padding 8)
 * with the image at radius 32 and a footer with the name, the state line and the full screen button. Live view uses HA's
 * own `ha-camera-stream` when it is defined and the camera supports a stream; otherwise a snapshot from the entity
 * picture, refreshed every 10 s with a cache buster. Without an image (unavailable, or idle without a picture) the cctv
 * glyph shows. Full screen opens HA's more-info of the camera.
 */
export class LiquidHomeCameraCard extends LitElement {
  static override styles = [glassTokens, focusRing, dialChrome, lightCardStyles, sensorCardStyles, cameraCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: NormalizedCameraConfig;
  /** The time of the last snapshot refresh (ms): the cache buster and the time shown. */
  @state() private _tick = Date.now();
  /** Whether `ha-camera-stream` is defined (it loads lazily in HA). */
  @state() private _streamDefined = false;
  /** The current snapshot failed to load. */
  @state() private _broken = false;
  private _timer?: ReturnType<typeof setInterval>;
  /** HA was asked to load its stream element (once per card). */
  private _loadAsked = false;
  /** Tap and hold on the image (tap_action, hold_action) through core's gesture recogniser and handleAction. */
  private readonly _gestures = new GestureController(this);

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isCameraEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    this._config = normalizeConfig(raw);
  }

  getCardSize(): number {
    return 3;
  }

  /** The visual editor (`liquid-home-camera-card-editor`, src/editor/camera.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.cameraEditor);
  }

  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const pick = Object.keys(hass?.states ?? {}).find(isCameraEntity);
    return { type: CARD_TYPES.camera, entity: pick ?? 'camera.example', config_version: 1 };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener('visibilitychange', this._onVisible);
    // A card put back on the page (HA re-parents cards) starts its snapshot timer again.
    this.requestUpdate();
    this._streamDefined = !!customElements.get(STREAM_TAG);
    if (!this._streamDefined) void customElements.whenDefined(STREAM_TAG).then(() => (this._streamDefined = true));
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener('visibilitychange', this._onVisible);
    this._stopTimer();
  }

  protected override updated(): void {
    if (this._mode() === 'snapshot' && this.isConnected) this._startTimer();
    else this._stopTimer();
    this._loadStream();
    const tap = this.renderRoot.querySelector<HTMLElement>('button.tap');
    this._gestures.bind(tap, {
      hasHold: hasAction(this._action('hold_action')),
      hasDoubleTap: false,
      onTap: () => tap && void this._run('tap_action', tap),
      onHold: () => tap && void this._run('hold_action', tap),
      onDoubleTap: () => undefined,
    });
  }

  // ---- Actions -----------------------------------------------------------

  /** The action of `key`: the tap defaults to more-info, the hold to none. */
  private _action(key: ActionKey): ActionConfig {
    return resolveAction(this._config as unknown as ActionKeys, key, { tap_action: { action: 'more-info' } });
  }

  private async _run(key: ActionKey, el: HTMLElement): Promise<void> {
    const cfg = this._config;
    const action = this._action(key);
    if (!cfg || !this.hass || action.action === 'none') return;
    const host = actionHost(this, () => moreInfo(this, cfg.entity), cfg.look, () => cfg.name || undefined);
    const res = await handleAction(el, this.hass, cfg.entity, action, host);
    if (!res.ok) this.dispatchEvent(new CustomEvent('hass-notification', { detail: { message: t(this.hass, 'common.commandFailed') }, bubbles: true, composed: true }));
  }

  // ---- Live view -----------------------------------------------------------

  /**
   * HA loads `ha-camera-stream` lazily, with the first camera card that streams. When the view is live, the camera can
   * stream and the element is not defined yet, ask HA's card helpers to make a picture-entity card in live view once and
   * drop it: that loads the element. The snapshot shows until the element exists (whenDefined sets `_streamDefined`).
   */
  private _loadStream(): void {
    const cfg = this._config;
    if (this._loadAsked || this._streamDefined || !cfg || cfg.view !== 'live' || !this.hass) return;
    if (!supportsStream(this.hass.states[cfg.entity])) return;
    const helpers = (window as unknown as { loadCardHelpers?: () => Promise<{ createCardElement: (config: Record<string, unknown>) => unknown }> }).loadCardHelpers;
    if (typeof helpers !== 'function') return;
    this._loadAsked = true;
    void helpers()
      .then((h) => h.createCardElement({ type: 'picture-entity', entity: cfg.entity, camera_image: cfg.entity, camera_view: 'live' }))
      .catch(() => undefined);
  }

  // ---- Snapshot refresh --------------------------------------------------

  private _startTimer(): void {
    if (this._timer) return;
    this._tick = Date.now();
    this._timer = setInterval(() => this._refresh(), SNAPSHOT_MS);
  }

  /** A new snapshot now, unless the page is hidden. */
  private _refresh(): void {
    if (document.hidden) return;
    this._broken = false;
    this._tick = Date.now();
  }

  /** Back on a visible page: the snapshot is stale, load a new one at once. */
  private readonly _onVisible = (): void => {
    if (this._timer) this._refresh();
  };

  private _stopTimer(): void {
    if (this._timer) clearInterval(this._timer);
    this._timer = undefined;
  }

  private _mode(): CameraMode {
    const cfg = this._config;
    if (!cfg || !this.hass) return 'none';
    return cameraMode({ view: cfg.view, stateObj: this.hass.states[cfg.entity], streamDefined: this._streamDefined });
  }

  private _fullScreen(): void {
    const entityId = this._config?.entity;
    if (entityId) this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
  }

  // ---- Render ------------------------------------------------------------

  private _image(mode: CameraMode, unavailable: boolean, name: string): TemplateResult {
    const hass = this.hass!;
    const cfg = this._config!;
    const stateObj = hass.states[cfg.entity]!;
    if (mode === 'live') {
      return html`<ha-camera-stream .hass=${hass} .stateObj=${stateObj} .controls=${false} muted></ha-camera-stream>`;
    }
    if (mode === 'snapshot' && !this._broken) {
      const hassUrl = (hass as { hassUrl?: (path?: string) => string }).hassUrl;
      const src = snapshotUrl(entityPicture(stateObj), this._tick);
      return html`<img src=${typeof hassUrl === 'function' && src.startsWith('/') ? hassUrl(src) : src} alt=${name} @error=${() => (this._broken = true)} />`;
    }
    return html`${glyph(LH_ICONS.cctv, 28)}${unavailable ? html`<span>${t(hass, 'camera.card.unavailable')}</span>` : nothing}`;
  }

  private _line(mode: CameraMode, stateObj: NonNullable<HomeAssistant['states'][string]>): TemplateResult | string {
    const hass = this.hass!;
    const line = stateLine(mode, stateObj, zoneTime(hass as SensorHass, new Date(this._tick)));
    switch (line.kind) {
      case 'unavailable':
        return t(hass, 'camera.unavailable');
      case 'live':
        return html`<span class="live"><span class="live-dot" aria-hidden="true"></span>${t(hass, 'camera.live')}</span>`;
      case 'snapshot':
        return t(hass, 'camera.snapshot', { time: line.time });
      default:
        return stateWord(hass as SensorHass, stateObj);
    }
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) {
      return html`<div class="lc g-dark unavailable" style=${styleMap({ '--_blur': `${cfg?.look.blur ?? defaultLook.blur}px` })}>
        ${t(this.hass, 'camera.card.loading')}
      </div>`;
    }
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur}px` };
    const stateObj = hass.states[cfg.entity];
    if (!stateObj) {
      const name = cfg.name || cfg.entity;
      return html`<section class="lc rim g-${glass}" style=${styleMap(vars)} aria-label=${name}>
        <h2>${name}</h2>
        <div class="unavailable">${t(hass, 'camera.card.entityNotFound', { entity: cfg.entity })}</div>
      </section>`;
    }
    const name = cfg.name || String(stateObj.attributes.friendly_name ?? '') || cfg.entity;
    const unavailable = stateObj.state === 'unavailable';
    const mode = this._mode();
    const full = html`<button class="power press" type="button" aria-label=${t(hass, 'camera.fullScreen')} ?disabled=${unavailable} @click=${() => this._fullScreen()}>
      ${glyph(ICONS.moveDiagonal, 20)}
    </button>`;
    return html`<section class="lc rim cam g-${glass} m-${cfg.look.motion}" style=${styleMap(vars)} aria-label=${t(hass, 'camera.aria', { name })}>
      <div class="shot">
        ${this._image(mode, unavailable, name)}
        ${hasAction(this._action('tap_action')) || hasAction(this._action('hold_action')) ? html`<button class="tap" type="button" aria-label=${name}></button>` : nothing}
      </div>
      ${cfg.show_name
        ? html`<div class="hd">
            <span class="tx"><span class="nm">${name}</span><span class="sb">${this._line(mode, stateObj)}</span></span>${full}
          </div>`
        : html`<div class="hd end">${full}</div>`}
    </section>`;
  }
}
