import { LitElement, css, html, nothing, svg, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  ArtworkController,
  DISABLED_OPACITY,
  GestureController,
  HISTORY_HOURS,
  ICONS,
  PALETTE,
  SPARKLINE,
  SliderController,
  SparklineController,
  THEME_VARS,
  TILE,
  TINT,
  UNAVAILABLE_POWER_OPACITY,
  WriterLease,
  artworkStyles,
  bandMotion,
  classIcon,
  focusRing,
  glassTokens,
  handleAction,
  hasAction,
  hassNeedsRender,
  iconFor,
  renderArtwork,
  renderSlider,
  renderSparkline,
  resolveAction,
  resolveGlass,
  rgba,
  sliderStyles,
  sparklineStyles,
  tileChrome,
  throttleWrites,
  tileGridOptions,
  tone,
  type ActionConfig,
  type ActionKey,
  type ActionKeys,
  type HassEntity,
  type HomeAssistant,
  type SliderView,
} from '@decibel95/liquid-core';
import { TAGS } from '../../const';
import { t, tileIconLabel } from '../../i18n';
import { openEntitySheet, reconfigureLightSheet } from '../sheet/open';
import type { LightCardConfig } from '../light/config';
import { hasSheetCard, normalizeConfig, sheetConfig, tileControls, tileSize, type InfoValue, type NormalizedTileConfig, type TileSize } from './config';
import { LIGHT_THROTTLE_MS, brightnessPatch, colourOf, groupMembers, lightView, lightWriters, powerPatch, stepLevel, type LightWriter } from '../../lights';
import { coverColour, coverGlyph, coverTileSub, coverWriters, iconAction, isCoverActive, isCoverUnavailable, stepState as coverStepState, type CoverWriter } from '../../covers';
import { fanColour, fanIconAction, fanSub, fanView, fanWriters, powerPatch as fanPowerPatch, stepFan, stepState as fanStepState, type FanWriter } from '../../fans';
import { isMediaLit, mediaTileSub, mediaView, mediaWriters, type MediaState, type MediaView, type MediaWriter } from '../../media';
import { hasSparkline, isUnusable, relativeTime, sensorBand, sensorDp, sensorKind, type SensorHass } from '../../sensors';
import { isTimestampDomain, pressedAt, toggleDomain, toggleTileParts, type TileParts } from '../../toggles';
import { lockState, lockTileParts, needsCode } from '../../locks';
import { alarmTileParts } from '../../alarms';
import { ENTITY_ERROR, percentText, statusText, tileDomain, type TileDomain } from './text';
import { bandTint, RelativeTicker, sensorValueText, shownTimestamp, tileSparkLabel } from './sensor';
import { actionHost, moreInfo } from './host';

type Glass = 'dark' | 'light';
type AnyWriter = LightWriter | CoverWriter | FanWriter | MediaWriter;
type Target = 'body' | 'icon';
type Gesture = 'tap' | 'hold' | 'double_tap';

/** Media states where power sends turn_on (H1 writer): the icon taps power there, drawn not pressed (RH1 L6). */
const MEDIA_POWER_OFF: readonly MediaState[] = ['off', 'standby', 'unknown'];
/** How long a failed action's "Command failed" line stays when no new state clears it (as the writers' 6 s). */
const ERROR_CLEAR_MS = 6000;
/** The gap of core .steps (liquid-core chrome.js, the `.steps` rule), in px: the tile's steps row fit adds it twice. */
const STEPS_GAP = 2;

/** What the media tile's icon does (P3-CHO-14): play or pause, power, or nothing (disabled, still a button, D-15). */
export interface MediaIconAction {
  action: 'play' | 'pause' | 'power';
  /** The media card string of the label: "Play, <name>", "Pause, <name>", "Switch <name>". */
  label: 'media.aria.play' | 'media.aria.pause' | 'media.aria.power';
  /** Power only: pressed while the player is on. */
  pressed?: boolean;
  disabled: boolean;
}

/**
 * The media tile icon (P3-CHO-14, GD4): play or pause by state (the label follows the action, no aria-pressed);
 * disabled while buffering. Without PLAY and PAUSE but with TURN_ON or TURN_OFF it is the power ("Switch <name>",
 * aria-pressed); an off, standby or unknown player with TURN_ON taps turn on. Neither bit: disabled. Unavailable:
 * disabled, the label of what it would do. An off, standby or unknown player with transport or power bits but no
 * TURN_ON gets a disabled Power ("Switch <name>"), not a disabled Play.
 */
export function mediaIconAction(v: MediaView): MediaIconAction {
  const transport = v.can.play || v.can.pause;
  const power = v.can.turnOn || v.can.turnOff;
  const pausing = v.state === 'playing' || v.state === 'buffering';
  const playPause = (disabled: boolean): MediaIconAction =>
    pausing ? { action: 'pause', label: 'media.aria.pause', disabled } : { action: 'play', label: 'media.aria.play', disabled };
  const powerAct = (disabled: boolean, pressed: boolean): MediaIconAction => ({ action: 'power', label: 'media.aria.power', pressed, disabled });
  if (!v.available) return transport || !power ? playPause(true) : powerAct(true, false);
  if (MEDIA_POWER_OFF.includes(v.state)) {
    if (v.can.turnOn) return powerAct(false, false);
    return transport || power ? powerAct(true, false) : playPause(true);
  }
  if (transport) return playPause(v.state === 'buffering' || (pausing ? !v.can.pause : !v.can.play));
  if (power) return powerAct(!v.can.turnOff, true);
  return playPause(true);
}

/** The tile's aria label per domain ("Kitchen Lights light", "Hall Window cover", "Front Door lock"). */
const ARIA: Record<Exclude<TileDomain, 'toggle'>, string> = {
  light: 'tile.ariaTile',
  cover: 'tile.ariaCover',
  fan: 'tile.ariaFan',
  media: 'tile.ariaMedia',
  sensor: 'tile.ariaSensor',
  lock: 'tile.ariaLock',
  alarm: 'tile.ariaAlarm',
};
const TOGGLE_ARIA: Record<string, string> = {
  switch: 'tile.ariaSwitch',
  input_boolean: 'tile.ariaSwitch',
  automation: 'tile.ariaAutomation',
  script: 'tile.ariaScript',
  scene: 'tile.ariaScene',
  button: 'tile.ariaButton',
  input_button: 'tile.ariaButton',
};

/** The domains whose icon has its own built-in tap (0.5 writers, the lock rule of P5-CHO-26); an explicit key overrides it. */
const BUILTIN_ICON: readonly TileDomain[] = ['light', 'cover', 'fan', 'media', 'lock'];

/** The thin bar or the row 2 slider of a domain (P5-CHO-9): brightness, position and volume only. */
type SliderKind = 'light' | 'cover' | 'media';

/** The value a compact tile shows to the right from 250 px, or folds into the subline below it (P5-TOK-3). */
interface Value {
  text: string;
  /** Folds into the subline below 250 px (light, cover, fan); a media volume only shows from 250 px (MediaCompact board). */
  fold: boolean;
}

/**
 * Glass tile for a light, a cover, a fan, a media player, a sensor or binary sensor, a toggle domain (switch,
 * input_boolean, automation, script, button, input_button, scene), a lock or an alarm control panel (plan 2.4; the tag
 * stays generic). Two sizes (P5-CHO-2 A): compact, one 56 px row (P5-TOK-1), and default, 120 px with the head over
 * its own control row (P5-TOK-2). The icon slot carries the state colour at the TINT levels; the name wraps to two
 * lines; the value folds into the subline below 250 px; a numeric sensor draws its sparkline; `controls` picks the thin
 * bar or the row 2 slider, the steps or nothing. The six action keys run through core GestureController and
 * handleAction (P5-TOK-14) with the P5-CHO-17 defaults. Sizes, radius, fonts and spacing come from liquid-core.
 */
export class LiquidHomeTile extends LitElement {
  @property({ attribute: false }) hass!: HomeAssistant;
  /** HA's sections grid sets the property `layout = "grid"`; reflected so the tile fills its cell (facts g). */
  @property({ reflect: true }) layout?: string;
  @state() private _config?: NormalizedTileConfig;
  /** The tile's border-box width, measured (the forced compact sparkline and the fluid row 2 sparkline need numbers). */
  @state() private _width = 0;
  /** The rendered width of the value text in the subline (the forced compact sparkline fits it, P5-CHO-15 A). */
  @state() private _valueWidth = 0;
  /** Decision 25: the state word does not fit, so the name clamps to one line first. */
  @state() private _clamp = false;
  /** The shared "Command failed" line after a failed action, until the entity changes (plan 2.4.8). */
  @state() private _actionError?: string;
  /** The picture URL that failed to load (icon_type entity-picture): the icon is drawn instead. */
  @state() private _brokenPicture?: string;

  private _domain: TileDomain = 'light';
  /**
   * The product-wide writer of this entity, shared with the domain's card, the room card and the sheet: the light,
   * cover, fan or media registry by the entity's domain (a new lease when a config changes the domain).
   */
  private _lease: WriterLease<AnyWriter> = this._leaseFor('light');
  private _watched: string[] = [];
  /** The artwork-backdrop of a media tile (P3-CHO-16, GD5), created when a config first names a media player. */
  private _art?: ArtworkController;
  /** The media view of this update, computed once in willUpdate and read by render. */
  private _view?: MediaView;
  /** The tile sparkline of a numeric sensor (plan 2.1.2, P4-TOK-2), created when a config first names a sensor. */
  private _spark?: SparklineController;
  /** Relative times (timestamp sensors, button and scene presses, last-changed info lines) through the shared ticker (D-22). */
  private readonly _ticker = new RelativeTicker(this);
  private readonly _iconGestures = new GestureController(this);
  private readonly _bodyGestures = new GestureController(this);
  /** The state the action error belongs to: a new state object clears the line. */
  private _errorState?: HassEntity;
  /** Clears the action error line after ERROR_CLEAR_MS. */
  private _failTimer?: ReturnType<typeof setTimeout>;
  private _resize?: ResizeObserver;
  /** Compact slider tile: the press started over the icon slot (its tap runs the icon action, as the prototype). */
  private _pressOnIcon = false;
  /** Compact slider tile: the press turned into a drag; the click that ends it is not a tap. */
  private _dragged = false;
  /** Compact slider tile: no hold and no double tap are set, so the plain click drives the tap and Enter or Space here. */
  private _plainSlider = true;

  /** A keyboard burst on the slider: the value shown until the burst ends, then written once (GD5, prototype section 2). */
  private _keyValue?: number;
  private _keyTimer?: ReturnType<typeof setTimeout>;

  /**
   * The thin bar and the row 2 slider (core): the tile holds its writer queue for the gesture (GD5, D-24). A drag
   * writes through the writer's throttle (300 ms, leading and final write); a key burst writes once, 300 ms after its
   * last key, as the prototype.
   */
  readonly slider = new SliderController(this, {
    onStart: (source) => {
      if (source === 'key') {
        clearTimeout(this._keyTimer);
        if (this._keyTimer !== undefined) return;
        this._keyTimer = undefined;
      } else {
        // A pointer press ends a key burst still waiting for its write: its value would land mid-drag (BH-C 5).
        clearTimeout(this._keyTimer);
        this._keyTimer = undefined;
        this._keyValue = undefined;
      }
      this._throttleCover();
      this._interacting();
      this._lease.hold();
    },
    onPreview: (value, source) => {
      if (source === 'key') {
        this._keyValue = value;
        this.requestUpdate();
      } else this._setLevel(value);
    },
    onEnd: (value, source) => {
      if (source === 'key') {
        clearTimeout(this._keyTimer);
        this._keyTimer = setTimeout(() => this._endKeys(), LIGHT_THROTTLE_MS);
        return;
      }
      this._endGesture(value);
    },
    // GD4: the drag took the press, so the pending tap or hold of the gesture recogniser is dropped.
    onDragStart: () => {
      this._dragged = true;
      this._pressOnIcon = false;
      this._bodyGestures.cancel();
    },
  });

  /** The key burst ended: one write with the last value, then the hold ends. */
  private _endKeys(): void {
    this._keyTimer = undefined;
    const v = this._keyValue;
    this._keyValue = undefined;
    if (v !== undefined) this._setLevel(v);
    this._endGesture(v ?? null);
  }

  /** A gesture ends: the hold ends and the throttle sends the final value (GD5); a cover's own schedule comes back. */
  private _endGesture(value: number | null): void {
    // A cover: a discard by another card during the gesture dropped the value, so set it again before the release.
    if (this._domain === 'cover' && value !== null) this._setLevel(value);
    this._lease.endHold();
    this._restoreCover();
  }

  /** The cover writer's own schedule (debounce 500, Q2 a) while a tile slider gesture runs on throttle (GD5). */
  private _coverSchedule?: CoverWriter['schedule'];

  /**
   * GD5 (gate 2 Q5 A) for every slider write of the tile, covers included: the shared cover writer runs on
   * throttleWrites(300) for the gesture (leading write, final write on release, the sent value held until the echo)
   * and gets its own schedule back at the end, so the cover card and the step buttons keep the 0.4 debounce.
   */
  private _throttleCover(): void {
    if (this._domain !== 'cover' || this._coverSchedule !== undefined) return;
    const w = this._interacting() as CoverWriter | undefined;
    if (!w) return;
    this._coverSchedule = w.schedule;
    w.schedule = throttleWrites(LIGHT_THROTTLE_MS);
  }

  private _restoreCover(): void {
    const w = this._lease.current as CoverWriter | undefined;
    if (this._coverSchedule !== undefined && w) w.schedule = this._coverSchedule;
    this._coverSchedule = undefined;
  }

  private _leaseFor(domain: TileDomain): WriterLease<AnyWriter> {
    const onChange = () => this.requestUpdate();
    if (domain === 'media') return new WriterLease<MediaWriter>(mediaWriters, onChange) as unknown as WriterLease<AnyWriter>;
    if (domain === 'cover') return new WriterLease<CoverWriter>(coverWriters, onChange) as unknown as WriterLease<AnyWriter>;
    if (domain === 'fan') return new WriterLease<FanWriter>(fanWriters, onChange) as unknown as WriterLease<AnyWriter>;
    return new WriterLease<LightWriter>(lightWriters, onChange) as unknown as WriterLease<AnyWriter>;
  }

  /** Whether the domain writes through a shared writer (light, cover, fan, media). */
  private _writes(): boolean {
    return this._domain === 'light' || this._domain === 'cover' || this._domain === 'fan' || this._domain === 'media';
  }

  /**
   * The shared writer of this tile's entity. A disconnected tile never acquires: an update queued while it is off the
   * page would otherwise take the writer again after disconnectedCallback released it, and hold it for good.
   */
  private _writer(): AnyWriter | undefined {
    const cfg = this._config;
    if (!this._writes()) return undefined;
    if (!cfg?.entity || !this.isConnected) return this._lease.current;
    const w = this._lease.get(cfg.entity);
    if (this.hass && !w.hass) w.hass = this.hass;
    return w;
  }

  /** The writer for an interaction, with this tile's hold time (the card that interacts sets it, as Liquid Climate). */
  private _interacting(): AnyWriter | undefined {
    const w = this._writer();
    if (w && this._config) w.hold = this._config.write_hold;
    // A media call reads the writer's hass (H1 writer notes): always the latest.
    if (w && this._domain === 'media' && this.hass) w.hass = this.hass;
    return w;
  }

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    const domain = raw ? tileDomain(raw.entity) : undefined;
    if (!domain) throw new Error(ENTITY_ERROR);
    const next = normalizeConfig(raw);
    // Pending writes belong to the old entity: releasing its writer sends them.
    if (this._config && this._config.entity !== next.entity) {
      // A key burst waiting for its write and a cover's own schedule belong to the old entity (BH-C 4).
      clearTimeout(this._keyTimer);
      this._keyTimer = undefined;
      this._keyValue = undefined;
      this._restoreCover();
      this._lease.release();
      this._watched = [];
    }
    if (domain !== this._domain) {
      this._lease.release();
      this._lease = this._leaseFor(domain);
      this._domain = domain;
    }
    if (domain === 'media') this._art ??= new ArtworkController(this);
    else if (this._art) {
      this._art.set(undefined);
      if (this.isConnected) this._art.hostDisconnected();
      this.removeController(this._art);
      this._art = undefined;
    }
    if (domain === 'sensor') {
      this._spark ??= new SparklineController(this, {
        hass: () => this.hass,
        entityId: () => this._sparkEntity(),
        hours: () => this._config?.hours_to_show ?? HISTORY_HOURS.default,
      });
    } else if (this._spark) {
      // Releases the history key of the sensor this tile showed.
      if (this.isConnected) this._spark.hostDisconnected();
      this.removeController(this._spark);
      this._spark = undefined;
    }
    this._config = next;
    this._actionError = undefined;
    reconfigureLightSheet(this, sheetConfig(next) as unknown as LightCardConfig);
  }

  /** P5-TOK-5 per size and domain (GD15, GD17); a user `grid_options` still wins, HA merges it per key. */
  getGridOptions() {
    const cfg = this._config;
    return tileGridOptions(cfg ? tileSize(cfg) : 'default', cfg ? cfg.entity.split('.')[0] : 'light');
  }

  /** Masonry rows of 50 px: compact 1, default 2 (research-ha 4.1). */
  getCardSize(): number {
    return this._config && tileSize(this._config) === 'compact' ? 1 : 2;
  }

  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.tileEditor);
  }

  static getStubConfig(hass: HomeAssistant): Record<string, unknown> {
    const entity = Object.keys(hass?.states ?? {}).find((id) => id.startsWith('light.')) ?? 'light.example';
    return { type: `custom:${TAGS.tile}`, entity, config_version: 1 };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver !== 'undefined') {
      this._resize ??= new ResizeObserver((entries) => {
        const e = entries[entries.length - 1];
        const w = e.borderBoxSize?.[0]?.inlineSize ?? e.contentRect.width;
        if (Math.abs(w - this._width) >= 0.5) this._width = w;
      });
      this._resize.observe(this);
    }
    // Re-attached (a dashboard edit, a view switch): render again, so the lease released on disconnect comes back.
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    this._clearFail();
    if (this._keyTimer !== undefined) {
      clearTimeout(this._keyTimer);
      this._endKeys();
    }
    this._restoreCover();
    // Do not lose a change the user already made: releasing the writer sends it.
    this._lease.release();
    // An open sheet closes itself when this tile leaves the page (core openFor), and stays on a synchronous move.
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    if (changed.has('hass') && this._config && this.hass) this._writer()?.observe(this.hass);
    if (!changed.has('hass') || changed.size > 1 || !this._config) return true;
    const prev = changed.get('hass') as HomeAssistant | undefined;
    // A sensor tile, as the sensor card: after an HA restart only the loaded components or the connection change, and
    // the sparkline controller must still see them.
    if (this._domain === 'sensor' && prev && this.hass && (prev.config?.components !== this.hass.config?.components || prev.connection !== this.hass.connection)) return true;
    const ids = this._watched.length ? this._watched : [this._config.entity];
    return hassNeedsRender(prev, this.hass, ids);
  }

  protected override updated(): void {
    const cfg = this._config;
    if (!cfg) return;
    const s = this._entity();
    const lines = [cfg.primary_info ?? 'name', cfg.secondary_info ?? 'state'];
    const times: (Date | undefined)[] = [];
    if (this._domain === 'sensor') times.push(shownTimestamp(s));
    const toggle = toggleDomain(cfg.entity);
    if (s && toggle && isTimestampDomain(toggle)) times.push(pressedAt(s));
    if (s && lines.includes('last-changed')) times.push(dateOf(s.last_changed));
    if (s && lines.includes('last-updated')) times.push(dateOf(s.last_updated));
    this._ticker.show(...times);
    this._bindGestures();
    // Measure only when what is measured changed (text, width, size), once per frame, outside the update (no layout
    // per tile in a hass burst, no second render from inside updated()).
    if (this._measureKey !== this._measuredKey && this._frame === undefined) {
      const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn: FrameRequestCallback) => setTimeout(() => fn(0), 16);
      this._frame = raf(() => {
        this._frame = undefined;
        if (this.isConnected) this._measureNow();
      }) as unknown as number;
    }
  }

  // ---- Measuring ---------------------------------------------------------

  /** What the measurements depend on: the second line, the name, the width, the size and the sparkline mode. */
  private _measureKey = '';
  /** The key of the last measurement. */
  private _measuredKey = '';
  /** The animation frame a measurement waits for. */
  private _frame?: number;

  /** Decision 25 (the state word does not fit: the name clamps to one line) and the value width of the forced sparkline. */
  private _measureNow(): void {
    this._measuredKey = this._measureKey;
    const sub = this.renderRoot.querySelector<HTMLElement>('.sub');
    // Without layout (not rendered yet, display: none, a test DOM) there is nothing to measure.
    if (!sub || sub.clientWidth === 0) return;
    const word = sub.querySelector<HTMLElement>('.w');
    if (word && !this._sliderTile()) {
      const clipped = textWidth(word) > sub.clientWidth + 0.5;
      if (clipped !== this._clamp) this._clamp = clipped;
    }
    if (this._forcedSpark()) {
      const w = textWidth(sub);
      if (Math.abs(w - this._valueWidth) >= 0.5) this._valueWidth = w;
    }
  }

  /** `show_sparkline: true` on a compact numeric sensor tile. */
  private _forcedSpark(): boolean {
    const cfg = this._config;
    return !!cfg && this._domain === 'sensor' && cfg.show_sparkline === true && tileSize(cfg) === 'compact';
  }

  /**
   * P5-CHO-15 A: the forced compact sparkline shows from 206 px only while the name keeps 60 px and the whole value
   * fits in the text column (tile width minus 146: border, padding, slot, gaps and the 64 px sparkline); else it hides.
   */
  forcedSparkShows(width = this._width, valueWidth = this._valueWidth): boolean {
    // 2 border + 24 padding + 36 slot + 12 gap + 8 gap (12 less the 4 the sparkline gives back) + 64 sparkline = 146;
    // without the icon (icon_type none) the slot and its gap are not there (BH-C 8).
    const icon = this._config?.icon_type === 'none' ? 0 : TILE.compact.slot + TILE.compact.gap;
    const col = width - (2 + padX(TILE.compact.padding) + icon + (TILE.compact.gap - TILE.compact.touchInset) + SPARKLINE.row.width);
    return width >= TILE.sparkForced && col >= TILE.sparkNameMin && valueWidth <= col;
  }

  // ---- Actions -------------------------------------------------------------

  private _entity(): HassEntity | undefined {
    const cfg = this._config;
    return cfg ? this.hass?.states[cfg.entity] : undefined;
  }

  private _sliderTile(): boolean {
    const cfg = this._config;
    return !!cfg && tileSize(cfg) === 'compact' && tileControls(cfg) === 'slider' && this._sliderKind() !== undefined;
  }

  /** The action of `key`, with the body tap default of P5-CHO-17; every other key defaults to none (GD14). */
  private _action(key: ActionKey): ActionConfig {
    const cfg = this._config!;
    const defaults: Partial<Record<ActionKey, ActionConfig>> = { tap_action: { action: hasSheetCard(this._domain) ? 'sheet' : 'more-info' } };
    if (this._domain === 'toggle') defaults.icon_tap_action = { action: 'toggle' };
    if (this._domain === 'alarm') defaults.icon_tap_action = { action: 'sheet' };
    return resolveAction(cfg as unknown as ActionKeys, key, defaults);
  }

  private _keyOf(target: Target, gesture: Gesture): ActionKey {
    return `${target === 'icon' ? 'icon_' : ''}${gesture}_action` as ActionKey;
  }

  /** Whether the icon tap is the domain's built-in one (0.5 writers, the lock rule): no explicit `icon_tap_action`. */
  private _builtinIcon(): boolean {
    return BUILTIN_ICON.includes(this._domain) && this._config?.icon_tap_action === undefined;
  }

  /** Whether a tap on the icon goes to the body: the sensor default (none) and an explicit `none` (HA, research-ha 3.4). */
  private _iconForwards(): boolean {
    return !this._builtinIcon() && this._action('icon_tap_action').action === 'none';
  }

  /** The host core handleAction() uses: Home's sheet (or more-info, D-13), the confirm seam and HA's toast. */
  private _host() {
    return actionHost(this, (_entityId, returnTo) => this._openSheet(returnTo), this._config?.look);
  }

  private _openSheet(returnTo?: HTMLElement): void {
    const cfg = this._config;
    if (!cfg) return;
    if (!hasSheetCard(this._domain)) {
      moreInfo(this, cfg.entity);
      return;
    }
    // Focus the control first (Safari does not focus a clicked button), so focus returns to it on close.
    returnTo?.focus?.({ preventScroll: true });
    // The card of the entity's domain, with History for the entity (plan 2.9).
    openEntitySheet(this, sheetConfig(cfg));
  }

  /** One gesture on the body or the icon (plan 2.4.8): the icon tap may be built in, or forward to the body tap. */
  private async _run(target: Target, gesture: Gesture, el: HTMLElement): Promise<void> {
    const cfg = this._config;
    if (!cfg || !this.hass) return;
    this._clearFail();
    if (target === 'icon' && gesture === 'tap') {
      if (this._builtinIcon()) return this._icon(el);
      if (this._iconForwards()) return this._run('body', 'tap', el);
    }
    const action = this._action(this._keyOf(target, gesture));
    if (action.action === 'none') return;
    const s = this._entity();
    // P5-CHO-26: a one-tap unlock only with an explicit toggle, and a lock that needs a code still opens its card.
    if (this._domain === 'lock' && action.action === 'toggle' && s && (await needsCode(this.hass, s))) return this._openSheet(el);
    // An explicit toggle on a light or fan goes through the shared writer, so the tile and its card agree on it.
    if (action.action === 'toggle' && !action.confirmation && !action.entity && (this._domain === 'light' || this._domain === 'fan')) return this._icon(el);
    const res = await handleAction(el, this.hass, cfg.entity, action, this._host());
    if (!res.ok) this._fail();
  }

  private _fail(): void {
    this._errorState = this._entity();
    this._actionError = t(this.hass, 'common.commandFailed');
    // Like a writer error: the line goes after 6 s even when the entity never changes (a missing entity).
    clearTimeout(this._failTimer);
    this._failTimer = setTimeout(() => this._clearFail(), ERROR_CLEAR_MS);
  }

  /** A new action starts (or the line timed out): the last failure's line goes. */
  private _clearFail(): void {
    clearTimeout(this._failTimer);
    this._failTimer = undefined;
    this._actionError = undefined;
  }

  /**
   * The built-in icon tap, sent at once: light and fan power (deduped and serialised with a step in flight), the
   * cover's toggle, toggle tilt or Stop, the media player's play, pause or power, and the lock rule (P5-CHO-26: an
   * unlocked lock locks in one tap unless it needs a code; every other state opens the lock card; unavailable nothing).
   */
  private async _icon(el: HTMLElement): Promise<void> {
    this._clearFail();
    const s = this._entity();
    if (!s) return;
    if (this._domain === 'lock') {
      const st = lockState(s);
      if (st === 'unavailable') return;
      if (st === 'unlocked' && !(await needsCode(this.hass, s))) {
        const res = await handleAction(el, this.hass, s.entity_id, { action: 'perform-action', perform_action: 'lock.lock', data: { entity_id: s.entity_id } }, this._host());
        if (!res.ok) this._fail();
        return;
      }
      return this._openSheet(el);
    }
    if (this._domain === 'media') {
      const a = mediaIconAction(this._mediaView(s));
      if (a.disabled) return;
      const w = this._interacting() as MediaWriter | undefined;
      if (a.action === 'power') w?.power();
      else w?.playPause();
    } else if (this._domain === 'cover') {
      const a = iconAction(s);
      if (a.action) (this._interacting() as CoverWriter | undefined)?.act(a.action);
    } else if (this._domain === 'fan') {
      const w = this._writer() as FanWriter | undefined;
      const a = fanIconAction(fanView(s, w?.local));
      if (a.button && !a.disabled) (this._interacting() as FanWriter | undefined)?.sendNow(fanPowerPatch(a.next));
    } else if (this._domain === 'light') {
      const v = lightView(s, (this._writer() as LightWriter | undefined)?.local);
      if (v.available) (this._interacting() as LightWriter | undefined)?.sendNow(powerPatch(!v.on));
    }
  }

  /**
   * Binds the gesture recogniser to the rendered targets (D-23: pointer listeners only where a hold or double tap is
   * set, else the plain click). A compact slider tile has one target, the thin bar host over the whole tile: a press
   * that starts over the icon slot runs the icon actions, any other press and Enter or Space the body actions (GD7).
   */
  private _bindGestures(): void {
    const has = (target: Target, g: Gesture) => hasAction(this._action(this._keyOf(target, g)));
    const options = (target: Target, el: HTMLElement) => ({
      hasHold: has(target, 'hold'),
      hasDoubleTap: has(target, 'double_tap'),
      onTap: () => void this._run(target, 'tap', el),
      onHold: () => void this._run(target, 'hold', el),
      onDoubleTap: () => void this._run(target, 'double_tap', el),
    });
    const thin = this.renderRoot.querySelector<HTMLElement>('.lc-slider-thin');
    if (thin) {
      // The press that started over the icon slot is read once; a key, an assistive click or a drag never reuses it.
      const target = (): Target => {
        const t = this._pressOnIcon ? 'icon' : 'body';
        this._pressOnIcon = false;
        return t;
      };
      const hold = has('body', 'hold') || has('icon', 'hold');
      const dbl = has('body', 'double_tap') || has('icon', 'double_tap');
      this._plainSlider = !hold && !dbl;
      this._iconGestures.bind(undefined, { onTap: () => undefined });
      this._bodyGestures.bind(thin, {
        hasHold: hold,
        hasDoubleTap: dbl,
        onTap: () => {
          if (this._dragged) {
            this._dragged = false;
            this._pressOnIcon = false;
            return;
          }
          void this._run(target(), 'tap', thin);
        },
        onHold: () => void this._run(target(), 'hold', thin),
        onDoubleTap: () => void this._run(target(), 'double_tap', thin),
      });
      return;
    }
    const icon = this.renderRoot.querySelector<HTMLElement>('button.power');
    const body = this.renderRoot.querySelector<HTMLElement>('button.body');
    this._iconGestures.bind(icon, icon ? options('icon', icon) : { onTap: () => undefined });
    this._bodyGestures.bind(body, body ? options('body', body) : { onTap: () => undefined });
  }

  /** Compact slider tile: where the press starts (icon slot or not), and a new press is never a drag yet. */
  private _onPointerDown(e: PointerEvent): void {
    if (!this._sliderTile()) return;
    this._dragged = false;
    const slot = this.renderRoot.querySelector<HTMLElement>('.power');
    const r = slot?.getBoundingClientRect();
    const inset = TILE.compact.touchInset;
    this._pressOnIcon = !!r && r.width > 0 && e.clientX >= r.left - inset && e.clientX <= r.right + inset && e.clientY >= r.top - inset && e.clientY <= r.bottom + inset;
  }

  /** Capture phase, before the recogniser on the thin bar: an assistive click (detail 0) is never an icon press. */
  private readonly _onClickCapture = {
    handleEvent: (e: MouseEvent) => {
      if (e.detail === 0) {
        this._pressOnIcon = false;
        this._dragged = false;
      }
    },
    capture: true,
  };

  /**
   * Capture phase, before the recogniser on the thin bar: a key is never an icon press (GD7). Without hold and double
   * tap Enter and Space run the body tap here; with them the recogniser does it.
   */
  private readonly _onKeyCapture = { handleEvent: (e: KeyboardEvent) => this._onKeyDown(e), capture: true };

  private _onKeyDown(e: KeyboardEvent): void {
    if (!this._sliderTile()) return;
    this._pressOnIcon = false;
    this._dragged = false;
    if (!this._plainSlider || (e.key !== 'Enter' && e.key !== ' ') || e.repeat) return;
    const thin = this.renderRoot.querySelector<HTMLElement>('.lc-slider-thin');
    if (!thin || e.composedPath()[0] !== thin) return;
    e.preventDefault();
    void this._run('body', 'tap', thin);
  }

  // ---- Writes --------------------------------------------------------------

  /**
   * Steps through the shared writer of the entity: lights and fans throttle (the first tap at once, then at most one
   * write per 300 ms, Q7 b `set_percentage` for a fan); covers coalesce into one write 500 ms after the last tap (Q2 a),
   * 10 % from the baseline; media through its throttle writer or volume_up and volume_down.
   */
  private _step(dir: 1 | -1) {
    const s = this._entity();
    if (!s || !this._writes()) return;
    if (this._domain === 'media') {
      (this._interacting() as MediaWriter | undefined)?.step(dir);
    } else if (this._domain === 'cover') {
      (this._interacting() as CoverWriter | undefined)?.step(dir);
    } else if (this._domain === 'fan') {
      const w = this._interacting() as FanWriter | undefined;
      if (w) stepFan(w, fanView(s, w.local), dir);
    } else {
      const v = lightView(s, (this._writer() as LightWriter | undefined)?.local);
      const next = stepLevel(v, dir);
      if (next) (this._interacting() as LightWriter | undefined)?.set(brightnessPatch(next));
    }
  }

  /**
   * A slider value through the writer of the domain (GD5, D-24): a light's brightness (0 % turns it off on release), a
   * cover's position or tilt, a media player's volume. The writers throttle (light and media 300 ms with a leading and a
   * final write) or send at the gesture end (cover), and hold the sent value until HA reports it.
   */
  private _setLevel(value: number): void {
    const s = this._entity();
    if (!s) return;
    const v = Math.max(0, Math.min(100, Math.round(value)));
    if (this._domain === 'light') (this._interacting() as LightWriter | undefined)?.set(brightnessPatch(value));
    else if (this._domain === 'media') (this._interacting() as MediaWriter | undefined)?.setVolume(v);
    else if (this._domain === 'cover') {
      const key = coverStepState(s).key;
      (this._interacting() as CoverWriter | undefined)?.set({ [key]: v });
    }
  }

  /** The slider a domain offers (P5-CHO-9): brightness of a dimmable light, position of a position cover, volume. */
  private _sliderKind(s = this._entity()): SliderKind | undefined {
    if (!s) return undefined;
    if (this._domain === 'light') return lightView(s).onoff || lightView(s).group ? undefined : 'light';
    if (this._domain === 'cover') return coverStepState(s).show ? 'cover' : undefined;
    if (this._domain === 'media') return this._mediaView(s).kind === 'volume' ? 'media' : undefined;
    return undefined;
  }

  /** What the slider draws (thin bar or row 2): value and colour from the writer's held value, so the echo never snaps back. */
  private _sliderView(kind: SliderKind, s: HassEntity, name: string, glass: Glass, thin: boolean): SliderView {
    const base = { label: t(this.hass, 'tile.sliderLabel', { name }), orientation: 'horizontal' as const, variant: thin ? ('thin' as const) : ('default' as const), motion: this._config!.look.motion, hass: this.hass, i18n: { t } };
    if (kind === 'light') {
      const v = lightView(s, (this._writer() as LightWriter | undefined)?.local);
      const k = this._keyValue;
      if (k !== undefined) return { ...base, kind: 'level', value: k, on: k >= 0.5, available: v.available, color: colourOf({ ...v, on: true }, glass) };
      return { ...base, kind: 'level', value: v.on ? (v.level ?? 0) : 0, on: v.on, available: v.available, color: colourOf(v, glass) };
    }
    if (kind === 'cover') {
      const st = coverStepState(s, (this._writer() as CoverWriter | undefined)?.queue.pending);
      return { ...base, kind: 'position', value: this._keyValue ?? st.value ?? 0, on: true, available: !isCoverUnavailable(s), color: coverColour(glass), valueText: (p) => percentText(this.hass, p) };
    }
    const v = this._view ?? this._mediaView(s);
    // Volume as a position (0 % reads "0%", not "Off"): the level rules (never 0 while on) are brightness rules.
    return { ...base, kind: 'position', value: this._keyValue ?? v.volume ?? 0, on: true, available: v.available, color: tone(PALETTE.neutral, glass), valueText: (p) => percentText(this.hass, p) };
  }

  // ---- Domain parts ----------------------------------------------------

  /** The media view with the shared writer's pending values (read fresh, H1 writer notes). */
  private _mediaView(s: HassEntity | undefined): MediaView {
    const w = this._writer() as MediaWriter | undefined;
    return mediaView(s, { entityId: this._config?.entity, hass: this.hass as { hassUrl?: (path?: string) => string }, pending: w?.pending });
  }

  /** GD5: the art layer follows the view's URL (playing, paused or buffering with a picture); none for other domains. */
  protected override willUpdate(): void {
    const cfg = this._config;
    this._view = this._domain === 'media' && cfg && this.hass ? this._mediaView(this.hass.states[cfg.entity]) : undefined;
    this._art?.set(this._view?.artwork ?? undefined);
    // The action error belongs to the state it failed in: a new state object clears it.
    if (this._actionError && this._entity() !== this._errorState) this._actionError = undefined;
  }

  private _missing(hass: HomeAssistant): string {
    return t(hass, 'tile.entityNotFound', { entity: this._config!.entity });
  }

  private _lightParts(hass: HomeAssistant, s: HassEntity | undefined, name: string, glass: Glass): TileParts {
    const cfg = this._config!;
    const v = s ? lightView(s, (this._writer() as LightWriter | undefined)?.local) : undefined;
    this._watched = [cfg.entity, ...groupMembers(s)];
    const level = v?.on ? v.level : null;
    return {
      glyph: ICONS.bulb,
      // COL-1: the lamp colour while on, no tint while off or unavailable.
      tint: v?.on ? colourOf(v, glass) : null,
      icon: { button: true, label: t(hass, 'tile.power', { name }), pressed: !!v?.on, disabled: !v?.available },
      unavailable: !v?.available,
      sub: statusText(hass, s, v, cfg.entity),
      steps: v?.onoff
        ? null
        : {
            value: level !== null ? percentText(hass, level) : null,
            minus: { label: t(hass, 'tile.stepDown'), disabled: level === null || level <= 1 },
            plus: { label: t(hass, 'tile.stepUp'), disabled: level === null || level >= 100 },
          },
    };
  }

  private _coverParts(hass: HomeAssistant, s: HassEntity | undefined, name: string, glass: Glass): TileParts {
    const w = this._writer() as CoverWriter | undefined;
    const icon = iconAction(s);
    const st = coverStepState(s, w?.queue.pending);
    return {
      glyph: ICONS[coverGlyph(s)],
      // P2-COL-1 and P2-CHO-10: open, opening and closing in the fan_only neutral; closed plain.
      tint: isCoverActive(s) ? coverColour(glass) : null,
      // P2-CHO-8 and D-15: always a button (toggle, toggle tilt or Stop), no aria-pressed.
      icon: { button: true, label: t(hass, icon.label, { name }), disabled: icon.disabled },
      unavailable: isCoverUnavailable(s),
      sub: s ? coverTileSub(hass, s) : this._missing(hass),
      steps: st.show
        ? {
            value: st.value !== null && !isCoverUnavailable(s) ? percentText(hass, st.value) : null,
            minus: { label: t(hass, st.minusLabel), disabled: st.minusDisabled },
            plus: { label: t(hass, st.plusLabel), disabled: st.plusDisabled },
          }
        : null,
    };
  }

  private _fanParts(hass: HomeAssistant, s: HassEntity | undefined, name: string, glass: Glass): TileParts {
    const w = this._writer() as FanWriter | undefined;
    if (!s) {
      return {
        glyph: ICONS.fan,
        tint: null,
        icon: { button: true, label: t(hass, 'fan.aria.power', { name }), pressed: false, disabled: true },
        unavailable: true,
        sub: this._missing(hass),
        steps: null,
      };
    }
    const v = fanView(s, w?.local);
    const icon = fanIconAction(v);
    const st = fanStepState(hass, v);
    const shown = v.available && v.on && v.percentage != null;
    return {
      glyph: ICONS.fan,
      // P2-COL-1 and P2-CHO-10: on in the fan_only neutral; off plain.
      tint: v.on ? fanColour(glass) : null,
      // P2-CHO-8: the fan's power ("Switch <name>", aria-pressed); without TURN_ON and TURN_OFF a plain icon.
      icon: { button: icon.button, label: t(hass, 'fan.aria.power', { name }), pressed: icon.pressed, disabled: icon.disabled },
      unavailable: !v.available,
      sub: fanSub(hass, v),
      steps: st.show
        ? {
            value: shown ? st.text : null,
            minus: { label: t(hass, st.minusKey), disabled: st.minusDisabled },
            plus: { label: t(hass, st.plusKey), disabled: st.plusDisabled },
          }
        : null,
    };
  }

  /**
   * A media player (P3-CHO-14 to P3-CHO-19): speaker glyph, tinted in the fan_only neutral while playing or buffering
   * (P3-COL-1, P3-CHO-15), play/pause icon, volume steps with the percent readout (none for step-only), hidden without
   * volume, while off, standby or unknown and while a volume player reports no level; unavailable "--" with disabled
   * steps; muted readout in fg2. An on/off-only player in on is tinted too (isMediaLit).
   */
  private _mediaParts(hass: HomeAssistant, s: HassEntity | undefined, name: string, glass: Glass): TileParts {
    const v = this._view ?? this._mediaView(s);
    const icon = mediaIconAction(v);
    const hasVolume = v.kind === 'volume' || v.kind === 'step';
    // Hidden too while a volume player is available but reports no level (nothing to step from, no "--").
    const shown = hasVolume && (!v.available || !MEDIA_POWER_OFF.includes(v.state)) && !(v.available && v.kind === 'volume' && v.volume == null);
    return {
      glyph: ICONS.speaker,
      tint: isMediaLit(v) ? tone(PALETTE.neutral, glass) : null,
      icon: { button: true, label: t(hass, icon.label, { name }), pressed: icon.pressed, disabled: icon.disabled },
      unavailable: !v.available,
      sub: s ? mediaTileSub(hass, v) : this._missing(hass),
      steps: shown
        ? {
            value: v.available && v.kind === 'volume' && v.volume != null ? percentText(hass, v.volume) : null,
            readout: v.kind === 'step' ? 'none' : v.available && v.muted ? 'muted' : 'plain',
            minus: { label: t(hass, 'media.aria.stepDown', { name }), disabled: !v.can.stepDown },
            plus: { label: t(hass, 'media.aria.stepUp', { name }), disabled: !v.can.stepUp },
          }
        : null,
    };
  }

  /** The sparkline entity: a numeric sensor that is not unavailable (D-24, P4-CHO-33), as the sensor card; else no history key. */
  private _sparkEntity(): string | undefined {
    const s = this._domain === 'sensor' ? this._entity() : undefined;
    return s && hasSparkline(s) && s.state !== 'unavailable' && this._config?.show_sparkline !== false ? s.entity_id : undefined;
  }

  /**
   * A sensor or binary sensor (plan 2.8, P4-CHO-16 to 18, P4-CHO-32, P4-CHO-33): the class icon as a static span,
   * tinted by band at the TINT levels (thresholdColour, the neutral for a normal reading, P4-CHO-17 A); `plain` (an off
   * binary sensor, unavailable, unknown) draws no tint and the fg3 icon, unavailable and unknown at
   * UNAVAILABLE_POWER_OPACITY. The subline is the formatted value; numeric sensors draw the sparkline (0.6: the compact
   * SPARKLINE.row or the default tile's row 2 at fluid width, D-11), an unknown one keeps its past points.
   */
  private _sensorParts(hass: HomeAssistant, s: HassEntity | undefined, name: string, glass: Glass): TileParts {
    const cfg = this._config!;
    const binary = cfg.entity.startsWith('binary_sensor.');
    const domain = binary ? 'binary_sensor' : 'sensor';
    const base = { icon: { button: false, label: '', disabled: false }, plain: 'var(--lc-fg3)', bandMotion: true, steps: null };
    if (!s) return { ...base, glyph: ICONS[classIcon(domain)], tint: null, unavailable: true, sub: this._missing(hass), aside: nothing };
    const band = sensorBand(hass as SensorHass, s, cfg.thresholds);
    const line = this._spark && this._sparkEntity() !== undefined;
    let aside: TemplateResult | typeof nothing = nothing;
    if (line) {
      const compact = tileSize(cfg) === 'compact';
      const width = compact ? SPARKLINE.row.width : this._rowWidth();
      const snap = this._spark!.value;
      const points = this._spark!.points(width || SPARKLINE.tile.width);
      const from = snap?.from ?? 0;
      const to = snap?.to ?? 0;
      const dp = sensorDp(hass as SensorHass, s, points);
      const label = tileSparkLabel(hass, s, name, { points, from, hours: snap?.hours ?? cfg.hours_to_show ?? HISTORY_HOURS.default, dp });
      aside = compact ? renderSparkline({ size: 'row', points, from, to, dp, glass, label }) : renderSparkline({ size: 'tile', width: width || undefined, points, from, to, dp, glass, label });
    }
    return {
      ...base,
      glyph: ICONS[classIcon(sensorKind(s) === 'binary' ? 'binary_sensor' : 'sensor', s.attributes.device_class as string | undefined)],
      tint: bandTint(band, glass),
      unavailable: isUnusable(s),
      sub: sensorValueText(hass, s),
      aside,
    };
  }

  /**
   * The narrowest default tile whose steps row fits: border, the default padding, two steps, the readout and the two
   * 2 px gaps of core .steps, less the 4 px each side the row takes back below 282 px.
   */
  private _stepsFitWidth(): number {
    return 2 + padX(TILE.default.padding) + 2 * TILE.step + TILE.target + 2 * STEPS_GAP - 2 * TILE.compact.touchInset;
  }

  /** The default tile's row 2 width: the tile width minus its border and padding (wide padding from 282 px, P5-TOK-2). */
  private _rowWidth(): number {
    if (!this._width) return 0;
    const pad = padX(this._width >= TILE.default.compactHeadBelow ? TILE.default.paddingWide : TILE.default.padding);
    return Math.max(0, Math.round(this._width - 2 - pad));
  }

  /** Toggle, lock and alarm parts through the H2 producers (H0 signature), with this tile's glass and name. */
  private _producedParts(hass: HomeAssistant, s: HassEntity | undefined, name: string, glass: Glass): TileParts {
    const producer = this._domain === 'lock' ? lockTileParts : this._domain === 'alarm' ? alarmTileParts : toggleTileParts;
    if (!s) {
      const parts = producer(hass as SensorHass, { entity_id: this._config!.entity, state: 'unavailable', attributes: {} } as unknown as HassEntity, new Date(), { glass, name });
      return { ...parts, sub: this._missing(hass), unavailable: true, tint: null, icon: { ...parts.icon, disabled: true } };
    }
    return producer(hass as SensorHass, s, new Date(), { glass, name });
  }

  /** The value of a compact tile (P5-TOK-3): brightness, position or fan speed (folds), media volume (from 250 px only). */
  private _value(p: TileParts): Value | null {
    if (this._domain !== 'light' && this._domain !== 'cover' && this._domain !== 'fan' && this._domain !== 'media') return null;
    const text = p.steps && p.steps.readout !== 'none' ? p.steps.value : null;
    return text ? { text, fold: this._domain !== 'media' } : null;
  }

  /** The glyph: the card `icon`, then a registry or attribute `mdi:` icon in the table (D-21), then the domain or class icon. */
  private _glyph(s: HassEntity | undefined, own: string): string {
    const cfg = this._config!;
    const key = iconFor(cfg.icon) ?? iconFor((this.hass.entities?.[cfg.entity] as { icon?: string | null } | undefined)?.icon) ?? iconFor(s?.attributes.icon as string | undefined);
    return key ? ICONS[key] : own;
  }

  /** The entity picture URL for `icon_type: entity-picture` (local first, through hassUrl), or undefined. */
  private _picture(s: HassEntity | undefined): string | undefined {
    const raw = (s?.attributes.entity_picture_local ?? s?.attributes.entity_picture) as string | undefined;
    if (typeof raw !== 'string' || !raw) return undefined;
    const h = this.hass as HomeAssistant & { hassUrl?: (path: string) => string };
    return h.hassUrl ? h.hassUrl(raw) : raw;
  }

  /** One info line (P5-CHO-14 A, P5-CHO-32). `state` is the domain's subline; the others never fold a value. */
  private _info(kind: InfoValue, name: string, s: HassEntity | undefined, stateText: string): string | null {
    switch (kind) {
      case 'name':
        return name;
      case 'state':
        return stateText;
      case 'last-changed':
      case 'last-updated': {
        const at = dateOf(kind === 'last-changed' ? s?.last_changed : s?.last_updated);
        return at ? relativeTime(this.hass as SensorHass, at) : stateText;
      }
      case 'title':
      case 'artist': {
        if (this._domain !== 'media') return kind === 'title' ? name : stateText;
        const v = this._view ?? this._mediaView(s);
        if (kind === 'title') return v.now.title ?? stateText;
        return v.now.secondary ?? v.now.tertiary ?? stateText;
      }
      default:
        return null;
    }
  }

  // ---- Rendering -------------------------------------------------------

  private _svg(path: string, size: number, sw: number) {
    return svg`<svg class="i" width=${size} height=${size} viewBox="0 0 24 24" stroke-width=${sw} aria-hidden="true"><path d=${path}></path></svg>`;
  }

  private _parts(hass: HomeAssistant, s: HassEntity | undefined, name: string, glass: Glass): TileParts {
    switch (this._domain) {
      case 'sensor':
        return this._sensorParts(hass, s, name, glass);
      case 'media':
        return this._mediaParts(hass, s, name, glass);
      case 'cover':
        return this._coverParts(hass, s, name, glass);
      case 'fan':
        return this._fanParts(hass, s, name, glass);
      case 'light':
        return this._lightParts(hass, s, name, glass);
      default:
        return this._producedParts(hass, s, name, glass);
    }
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html`<article class="tile default g-dark"><span class="sub">${t(this.hass, 'tile.loading')}</span></article>`;
    const hass = this.hass;
    const s = hass.states[cfg.entity];
    const name = cfg.name || s?.attributes.friendly_name || cfg.entity;
    const glass = resolveGlass(cfg.look?.glass ?? 'theme', hass, this);
    if (this._domain !== 'light') this._watched = [cfg.entity];
    const size: TileSize = tileSize(cfg);
    const compact = size === 'compact';
    const p = this._parts(hass, s, name, glass);
    const err = this._writer()?.error ?? this._actionError;
    const controls = tileControls(cfg);
    const sliderKind = controls === 'slider' ? this._sliderKind(s) : undefined;
    const thin = compact && !!sliderKind && !!s;
    // The default tile's row 2 (decision 17): the row 2 slider, the steps, or the sensor sparkline; empty otherwise.
    const rowSlider = !compact && !!sliderKind && !!s;
    // Default size: below the width the steps row fits in, the tile has no controls row (head centred, BH-C 10 / BH-F 3).
    const stepsFit = compact || this._width === 0 || this._width >= this._stepsFitWidth();
    const steps = controls === 'none' || rowSlider || thin || !stepsFit ? null : p.steps;
    const value = compact && !thin ? this._value(p) : null;
    const iconType = cfg.icon_type ?? 'icon';

    // The state line: the domain subline, a live percentage on the thin bar (GD6, P5-CHO-11 A), the error line.
    let stateText = p.sub;
    let fold: string | null = value?.fold ? value.text : null;
    // A media tile keeps its media subline and shows the volume only while the slider is dragged (GD6, BH-C 6).
    if (thin && (sliderKind !== 'media' || this.slider.dragging) && s && !p.unavailable) {
      const shown = this.slider.shown(this._sliderView(sliderKind!, s, name, glass, true));
      if (sliderKind === 'light') stateText = !shown.on || shown.value < 0.5 ? t(hass, 'core.off') : percentText(hass, Math.max(1, Math.round(shown.value)));
      else stateText = percentText(hass, Math.round(shown.value));
    }
    if (thin) fold = null;
    if (err) fold = null;
    const primary = cfg.primary_info ?? 'name';
    const secondary = cfg.secondary_info ?? 'state';
    const errOn = err ? (secondary === 'state' || primary !== 'state' ? 'sub' : 'name') : null;
    const line1 = this._info(primary, name, s, stateText);
    const line2 = errOn === 'sub' ? err! : this._info(secondary, name, s, stateText);
    this._measureKey = `${line2}|${fold ?? ''}|${line1}|${this._width}|${size}|${cfg.show_sparkline}|${thin}|${this._forcedSpark() && this.forcedSparkShows()}`;
    const text1 = errOn === 'name' ? err! : line1;
    const nameIsWord = primary === 'name' && !thin && !this._clamp && /\s/.test(name.trim());
    // The value stays in the body's own text at every width (its accessible name, decision 27): the fold is visually
    // hidden from 250 px, where the aria-hidden right-side value shows it; a media volume is in the text as sr-only.
    // Neither line is the state (BH-C 9): the value rides sr-only on the second line (the first without one), the look stays.
    const stateShown = primary === 'state' || secondary === 'state';
    const carrier = line2 !== null ? 2 : 1;
    const foldOn = (which: InfoValue, line: 1 | 2) =>
      which !== 'state'
        ? !stateShown && value && line === carrier ? html`<span class="sr">, ${value.text}</span>` : nothing
        : fold
          ? html`<span class="fold">, ${fold}</span>`
          : value && !value.fold
            ? html`<span class="sr">, ${value.text}</span>`
            : nothing;
    // An array, not a template ending in a binding (happy-dom parses Lit's closing `<?>` marker as text).
    const titles = [
      text1 !== null
        ? html`<span class="name${nameIsWord ? ' two' : ''}${errOn === 'name' ? ' err' : ''}"><span class="w">${text1}</span>${errOn ? nothing : foldOn(primary, 1)}</span>`
        : nothing,
      // A space between the lines (not drawn in the flex column) so the accessible name reads "Kitchen Lights On, 71%".
      text1 !== null && line2 !== null ? ' ' : nothing,
      line2 !== null ? html`<span class="sub ${errOn === 'sub' ? 'err' : ''}"><span class="w">${line2}</span>${errOn ? nothing : foldOn(secondary, 2)}</span>` : nothing,
    ];
    const announce = err ? `${name}: ${err}` : '';

    const tinted = !!p.tint;
    const iconStyle = styleMap({
      background: tinted ? rgba(p.tint!, TINT.tile) : undefined,
      borderColor: tinted ? rgba(p.tint!, TINT.tileEdge) : undefined,
      color: tinted ? 'var(--lc-bright)' : (p.plain ?? 'var(--lc-fg2)'),
      // Disabled while available (a cover's Stop while still, a fan's power without its TURN bit): DISABLED_OPACITY.
      // Unavailable: the core .power:disabled rule (UNAVAILABLE_POWER_OPACITY); the plain icon gets the same value.
      opacity: p.unavailable ? (p.icon.button && !thin ? undefined : String(UNAVAILABLE_POWER_OPACITY)) : p.icon.disabled && p.icon.button ? String(DISABLED_OPACITY) : undefined,
    });
    const glyphPath = this._glyph(s, p.glyph);
    const picture = iconType === 'entity-picture' ? this._picture(s) : undefined;
    const glyph =
      picture && picture !== this._brokenPicture
        ? html`<img class="pic" src=${picture} alt="" @error=${() => (this._brokenPicture = picture)} />`
        : compact
          ? this._svg(glyphPath, TILE.compact.glyph.size, TILE.compact.glyph.stroke)
          : this._svg(glyphPath, 22, 1.9);
    // The tint fades between states (GD8, plan 2.4.7): sensors and the new domains; instant under reduced or minimal motion.
    const fades = !!p.bandMotion || this._domain === 'toggle' || this._domain === 'lock' || this._domain === 'alarm';
    const motion = fades ? ` m-${cfg.look.motion}` : '';
    // The icon is a button when it does something itself: the built-in tap, or an explicit icon action.
    const iconIsButton = this._builtinIcon() ? p.icon.button : !this._iconForwards() || this._iconHasOwnGesture();
    // An explicit icon action other than toggle names itself and is no switch (no aria-pressed); a forwarded tap is the name.
    const ownIcon = cfg.icon_tap_action !== undefined ? this._action('icon_tap_action').action : undefined;
    const explicitOther = ownIcon !== undefined && ownIcon !== 'toggle';
    const iconLabel = explicitOther ? this._iconLabel(name) : p.icon.button ? p.icon.label : this._iconLabel(name);
    let slot: TemplateResult | typeof nothing = nothing;
    if (iconType !== 'none') {
      const cls = `power${fades ? ' band-motion' : ''}${picture ? ' has-pic' : ''}`;
      if (thin) slot = html`<span class="${cls} static" aria-hidden="true" style=${iconStyle}>${glyph}</span>`;
      else if (iconIsButton)
        slot = html`<button
          class="press ${cls}"
          aria-label=${iconLabel}
          aria-pressed=${p.icon.pressed === undefined || !p.icon.button || explicitOther ? nothing : String(p.icon.pressed)}
          ?disabled=${p.icon.button && p.icon.disabled}
          style=${iconStyle}
        >
          ${glyph}
        </button>`;
      else slot = html`<span class="${cls} static" aria-hidden="true" style=${iconStyle} @click=${this._forwardIcon}>${glyph}</span>`;
    }
    const bodyActive = ['tap', 'hold', 'double_tap'].some((g) => hasAction(this._action(this._keyOf('body', g as Gesture))));
    const tapsSheet = this._action('tap_action').action === 'sheet' && hasSheetCard(this._domain);
    const body = thin
      ? html`<span class="body" aria-hidden="true">${titles}</span>`
      : bodyActive
        ? html`<button class="body" aria-haspopup=${tapsSheet ? 'dialog' : nothing}>${titles}</button>`
        : html`<div class="body">${titles}</div>`;
    const sparkMode = cfg.show_sparkline;
    const cspark =
      compact && p.aside && p.aside !== nothing && sparkMode !== false
        ? sparkMode === true
          ? this.forcedSparkShows()
            ? html`<span class="cspark">${p.aside}</span>`
            : nothing
          : html`<span class="cspark auto">${p.aside}</span>`
        : nothing;
    const stepsTpl = steps ? this._steps(hass, steps) : nothing;
    const row2Content = rowSlider ? renderSlider(this.slider, this._sliderView(sliderKind!, s!, name, glass, false)) : steps ? stepsTpl : p.aside && p.aside !== nothing && sparkMode !== false ? p.aside : nothing;
    // A default tile with nothing for row 2 (the toggle domains, a binary sensor) draws its head centred (TilesDark dH).
    const single = !compact && row2Content === nothing;
    const row2 = compact || single ? nothing : html`<div class="r2">${row2Content}</div>`;
    const ariaKey = this._domain === 'toggle' ? TOGGLE_ARIA[cfg.entity.split('.')[0]] : ARIA[this._domain];
    const cls = `tile rim g-${glass} ${size}${single ? ' single' : ''}${motion}${thin ? ' slider' : ''}${compact && steps ? ' has-steps' : ''}${iconType === 'none' ? ' no-icon' : ''}`;

    return html`
      <article
        class=${cls}
        style=${styleMap({ '--_blur': `${cfg.look.blur}px` })}
        aria-label=${t(hass, ariaKey, { name })}
        @pointerdown=${this._onPointerDown}
        @keydown=${this._onKeyCapture}
        @click=${this._onClickCapture}
      >
        ${this._art && this._domain === 'media' ? renderArtwork(this._art, { motion: cfg.look.motion }) : nothing}
        <div class="hd">
          ${slot}${body}${value ? html`<span class="val" aria-hidden="true">${value.text}</span>` : nothing}${compact ? stepsTpl : nothing}${cspark}
        </div>
        ${row2}${thin ? renderSlider(this.slider, this._sliderView(sliderKind!, s!, name, glass, true)) : nothing}
      </article>
      <span class="sr" aria-live="polite">${announce}</span>
    `;
  }

  /** Whether the icon has a hold or double-tap action of its own (then it stays a button even when its tap forwards). */
  private _iconHasOwnGesture(): boolean {
    return hasAction(this._action('icon_hold_action')) || hasAction(this._action('icon_double_tap_action'));
  }

  /**
   * The icon button's label from its resolved tap action (plan 2.4.8 words): Toggle, Show (sheet, more-info), Open
   * (navigate, url), Activate (perform-action); a tap that forwards to the body is the name.
   */
  private _iconLabel(name: string): string {
    const a = this._action('icon_tap_action').action;
    const key =
      a === 'toggle' ? 'tile.iconToggle' : a === 'sheet' || a === 'more-info' ? 'tile.iconShow' : a === 'navigate' || a === 'url' ? 'tile.iconOpen' : a === 'perform-action' || a === 'call-service' ? 'tile.iconActivate' : undefined;
    return key ? tileIconLabel(this.hass, key, name) : name;
  }

  /** A tap on a static icon (a sensor's, P4-CHO-32) is the body tap (icon tap none, research-ha 3.4). */
  private _forwardIcon(e: Event): void {
    const body = this.renderRoot.querySelector<HTMLElement>('button.body');
    if (body) void this._run('body', 'tap', body);
    e.stopPropagation();
  }

  private _steps(hass: HomeAssistant, steps: NonNullable<TileParts['steps']>): TemplateResult {
    return html`<div class="steps">
      <button class="press step" aria-label=${steps.minus.label} ?disabled=${steps.minus.disabled} @click=${() => this._step(-1)}>
        ${this._svg(ICONS.minus, 16, 2.2)}
      </button>
      ${steps.readout === 'none'
        ? nothing
        : html`<span class="target ${steps.readout === 'muted' ? 'muted' : ''}" aria-live="polite"
            >${steps.readout === 'muted' && steps.value !== null
              ? html`<span class="sr">${t(hass, 'media.aria.volumeMuted', { value: steps.value })}</span><span aria-hidden="true">${steps.value}</span>`
              : (steps.value ?? html`<span aria-hidden="true">--</span>`)}</span
          >`}
      <button class="press step" aria-label=${steps.plus.label} ?disabled=${steps.plus.disabled} @click=${() => this._step(1)}>
        ${this._svg(ICONS.plus, 16, 2.2)}
      </button>
    </div>`;
  }

  /**
   * Layout (P5-TOK-1 to 4, P5-TOK-6, decision 17). The tile is its own container, so every width rule below measures
   * the tile's border box (the host has no padding or border): the fold and the right-side value at 250 px, the
   * automatic compact sparkline at 250 px, the compact steps at 300 px, the compact head of the default tile below
   * 282 px. The plain icon of a fan without TURN_ON and TURN_OFF (P2-CHO-8) is a span with the tile button's border and
   * background. The core art layer styles (P3-CHO-16) only act on a tile that renders the layer.
   */
  static override styles = [
    glassTokens,
    focusRing,
    tileChrome,
    artworkStyles,
    sparklineStyles,
    sliderStyles,
    bandMotion,
    css`
      :host {
        container-type: inline-size;
      }
      :host([layout='grid']),
      :host([layout='grid']) .tile {
        height: 100%;
      }
      span.power {
        box-sizing: border-box;
        border: 1px solid var(--lc-btn-edge);
        background: var(--lc-btn);
      }
      .power .pic {
        width: 100%;
        height: 100%;
        object-fit: cover;
        border-radius: inherit;
        display: block;
      }
      .power.has-pic {
        overflow: hidden;
      }
      .target.muted {
        color: var(--lc-fg2);
      }
      /*
       * The readout grows past the core tileChrome .target width (64px, reused here, not a new visual value) when
       * "100%" or "100 %" is wider than it, so it never touches or overlaps a step; a narrower readout keeps the 64px
       * box (decision 27).
       */
      .target {
        width: auto;
        min-width: ${TILE.target}px;
      }
      .hd {
        position: relative;
        display: flex;
        align-items: center;
        min-width: 0;
      }
      .body {
        align-self: stretch;
        justify-content: center;
      }
      .name .w,
      .sub .w {
        display: inline;
      }
      .name.two {
        white-space: normal;
        overflow-wrap: normal;
        word-break: normal;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
      }
      .name.err {
        color: var(--lc-warn);
      }
      .val {
        flex: none;
        font-size: ${TILE.compact.value.size}px;
        font-weight: ${TILE.compact.value.weight};
        letter-spacing: ${unsafeCSS(TILE.compact.value.tracking)};
        white-space: nowrap;
      }
      /* the text-to-sparkline gap is 8 (P5-TOK-4): the head gap 12 less 4 */
      .cspark {
        flex: none;
        display: flex;
        margin-inline-start: -${TILE.compact.touchInset}px;
      }

      /* ---- compact, one 56 px row (P5-TOK-1) ---- */
      .tile.compact {
        height: ${TILE.compact.height}px;
        padding: ${unsafeCSS(TILE.compact.padding)};
        gap: ${TILE.compact.gap}px;
      }
      .compact .hd {
        flex: 1 1 auto;
        height: 100%;
        gap: ${TILE.compact.gap}px;
      }
      .compact .power,
      .compact .power.static {
        position: relative;
        width: ${TILE.compact.slot}px;
        height: ${TILE.compact.slot}px;
        border-radius: ${TILE.compact.slotRadius}px;
      }
      /* the 44 x 44 touch target: an invisible inset around the 36 slot */
      .compact button.power::after {
        content: '';
        position: absolute;
        inset: -${TILE.compact.touchInset}px;
      }
      .compact .power svg {
        width: ${TILE.compact.glyph.size}px;
        height: ${TILE.compact.glyph.size}px;
        stroke-width: ${TILE.compact.glyph.stroke};
      }
      .compact .body {
        gap: ${TILE.compact.sub.gap}px;
      }
      .compact .name {
        font-size: ${TILE.compact.name.size}px;
        font-weight: ${TILE.compact.name.weight};
        letter-spacing: ${unsafeCSS(TILE.compact.name.tracking)};
        line-height: ${TILE.compact.name.line}px;
      }
      .compact .sub {
        font-size: ${TILE.compact.sub.size}px;
        line-height: ${TILE.compact.sub.line}px;
      }
      .compact .steps .target {
        font-size: ${TILE.compact.value.size}px;
      }
      /* the thin bar (P5-TOK-6): its host is the whole tile; the ring follows the tile's corners (FOCUS.sliderOffset) */
      .tile .lc-slider-thin {
        border-radius: inherit;
        cursor: ew-resize;
      }
      .slider .body {
        cursor: inherit;
      }
      /* the bar under the text column (prototype .tbar); an end at a corner is inset by the tile radius (DC1) */
      .slider .lc-slider-bar {
        --_corner: max(${padX(TILE.compact.padding) / 2}px, min(var(${unsafeCSS(THEME_VARS.radius)}, ${TILE.radius}px), ${TILE.compact.height / 2}px));
        inset-inline-start: ${padX(TILE.compact.padding) / 2 + TILE.compact.slot + TILE.compact.gap}px;
        inset-inline-end: var(--_corner);
      }
      .slider.no-icon .lc-slider-bar {
        inset-inline-start: var(--_corner);
      }

      /* ---- default, 120 = 10 + 50 + 6 + 44 + 10 (P5-TOK-2) ---- */
      .tile.default {
        height: ${TILE.default.height}px;
        padding: ${unsafeCSS(TILE.default.paddingWide)};
        flex-direction: column;
        align-items: stretch;
        gap: ${TILE.default.rowGap}px;
      }
      /* the head row keeps the shipped tile's 14 px gap (core tileChrome .tile) from 282 px */
      .default .hd {
        height: ${TILE.default.headRow}px;
        flex: none;
        gap: 14px;
      }
      .tile.default.single {
        justify-content: center;
      }
      .r2 {
        height: ${TILE.default.controlRow}px;
        flex: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-width: 0;
      }
      .r2 .steps {
        flex: 1 1 auto;
        justify-content: space-between;
      }
      .r2 .target {
        flex: 1 1 auto;
      }
      .r2 .lc-slider-h {
        flex: 1 1 auto;
      }
      .r2 .lc-spark-tile {
        flex: 1 1 auto;
      }

      @container (width < ${TILE.foldBelow}px) {
        .compact .val {
          display: none;
        }
      }
      /* from 250 px the fold is visually hidden (the core .sr rule), so the body's accessible name keeps the value */
      @container (width >= ${TILE.foldBelow}px) {
        .compact .fold {
          position: absolute;
          width: 1px;
          height: 1px;
          margin: -1px;
          padding: 0;
          overflow: hidden;
          clip: rect(0 0 0 0);
          white-space: nowrap;
          border: 0;
        }
      }
      @container (width < ${TILE.sparkAuto}px) {
        .compact .cspark.auto {
          display: none;
        }
      }
      @container (width < ${TILE.controlsBelow}px) {
        .compact .steps {
          display: none;
        }
      }
      @container (width >= ${TILE.controlsBelow}px) {
        .compact.has-steps .val,
        .compact.has-steps .fold {
          display: none;
        }
      }
      /* the default tile's compact head below 282 px, centred in the same 50 px head row (P5-TOK-2) */
      @container (width < ${TILE.default.compactHeadBelow}px) {
        .tile.default {
          padding: ${unsafeCSS(TILE.default.padding)};
        }
        .default .hd {
          gap: ${TILE.compact.gap}px;
        }
        .default .power {
          width: ${TILE.compact.slot}px;
          height: ${TILE.compact.slot}px;
          border-radius: ${TILE.compact.slotRadius}px;
        }
        .default .power svg {
          width: ${TILE.compact.glyph.size}px;
          height: ${TILE.compact.glyph.size}px;
          stroke-width: ${TILE.compact.glyph.stroke};
        }
        .default .body {
          gap: ${TILE.compact.sub.gap}px;
        }
        .default .name {
          font-size: ${TILE.compact.name.size}px;
          line-height: ${TILE.compact.name.line}px;
        }
        .default .sub {
          font-size: ${TILE.compact.sub.size}px;
          line-height: ${TILE.compact.sub.line}px;
        }
        .default .r2 {
          margin: 0 -${TILE.compact.touchInset}px;
        }
      }
    `,
  ];
}

/** The laid-out width of an element's text (a Range, so an inline or clipped element reads its whole text); 0 without layout. */
function textWidth(el: HTMLElement): number {
  const range = typeof document.createRange === 'function' ? document.createRange() : undefined;
  if (!range) return 0;
  range.selectNodeContents(el);
  return typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect().width : 0;
}

/** A Date from an ISO string, or undefined. */
function dateOf(iso: unknown): Date | undefined {
  if (typeof iso !== 'string' || !iso) return undefined;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** The horizontal padding of a padding shorthand token (`10px 12px`, `10px 12px 10px 14px`, `0 12px`). */
function padX(token: string): number {
  const [t, r = t, , l = r] = token.split(' ').map((v) => parseFloat(v) || 0);
  return r + l;
}

declare global {
  interface HTMLElementTagNameMap {
    'liquid-home-tile': LiquidHomeTile;
  }
}
