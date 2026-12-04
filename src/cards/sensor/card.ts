import { html, LitElement, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  bandMotion,
  classIcon,
  CLUSTER_ICON,
  dialChrome,
  focusRing,
  glassTokens,
  hassNeedsRender,
  ICONS,
  openHistory,
  renderSparkline,
  resolveGlass,
  SparklineController,
  sparklineLabel,
  SparklineScrub,
  sparklineStyles,
  thresholdColour,
  type HassEntity,
  type HomeAssistant,
  type SeriesPoint,
} from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import {
  hasSparkline,
  isSensorEntity,
  isUnusable,
  lineValueParts,
  lineValueText,
  msUntilZoneMidnight,
  NO_VALUE,
  sensorBand,
  sensorDp,
  sensorKind,
  sensorSubline,
  valueParts,
  zoneDateTime,
  zoneTime,
  type SensorBand,
  type SensorHass,
  type ValueParts,
} from '../../sensors';
import { headerIconStyles, renderHeaderIcon } from '../shared/header-icon';
import { lightCardStyles } from '../light/styles';
import { normalizeConfig, type NormalizedSensorConfig } from './config';
import { sensorCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home sensor card: set `entity` to a sensor or binary sensor entity (sensor.* or binary_sensor.*).';

/** The readout step-down levels (P4-TOK-7, P4-CHO-11): 18cqw, then 44 px (`m`), then 24 px in two lines (`s`). */
type FitLevel = '' | 'm' | 's';
const LEVELS: readonly FitLevel[] = ['', 'm', 's'];

/**
 * The Liquid Home sensor card (plan 2.6, P4-TOK-12): the media card frame (`section.lc.rim`, one backdrop-filter)
 * with the class icon in the band colour, the name, the subline and History in the header; the body holds the readout
 * (value and unit, value text always fg) and, for numeric sensors, the card sparkline (core renderSparkline, fed by a
 * SparklineController from the shared HistoryHub, scrubbed by a SparklineScrub). Binary, text and timestamp sensors
 * draw the readout only; unavailable draws "--" with no sparkline; unknown keeps its past points (P4-CHO-33).
 */
export class LiquidHomeSensorCard extends LitElement {
  static override styles = [glassTokens, focusRing, dialChrome, sparklineStyles, bandMotion, headerIconStyles, lightCardStyles, sensorCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  /** Set by the sheet that hosts this card: the sheet supplies History and Close, so the card hides its own. */
  @property({ type: Boolean, attribute: false }) inSheet = false;
  @state() private _config?: NormalizedSensorConfig;
  /** The measured body width in px: the card sparkline box width (P4-TOK-1). */
  @state() private _width = 0;

  /** The series of this card's entity and window (plan 2.1.2); holds no key when the card draws no sparkline. */
  readonly spark = new SparklineController(this, {
    hass: () => this.hass,
    entityId: () => this._sparkEntity(),
    hours: () => this._config?.hours_to_show ?? 24,
  });

  /** GD1 to GD3, GD5 note: scrubbing the card sparkline. Made after the controller (it reads the controller's snapshot). */
  readonly scrub = new SparklineScrub(this, { spark: this.spark, width: () => this._width });

  private _observer?: ResizeObserver;
  private _observed?: HTMLElement;
  /** The readout fit: the measured element, its text and the body width it was measured at. */
  private _fitEl?: HTMLElement;
  private _fitText?: string;
  private _fitLevel: FitLevel = '';
  private _scrubbed = false;
  /** SN-2: the timer of the next midnight in HA's zone, when the day words and dates change without a state change. */
  private _midnight?: ReturnType<typeof setTimeout>;

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isSensorEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    this._config = normalizeConfig(raw);
  }

  getCardSize(): number {
    const s = this._config && this.hass?.states[this._config.entity];
    return s && hasSparkline(s) ? 4 : 3;
  }

  getGridOptions() {
    return { columns: 6, rows: 'auto', min_columns: 3 };
  }

  /** The visual editor (`liquid-home-sensor-card-editor`, src/editor/sensor.ts, H7). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.sensorEditor);
  }

  /** A usable sensor: a measured temperature first, then any measured one, any numeric one with a unit, any usable one. */
  static getStubConfig(hass: HomeAssistant): Record<string, unknown> {
    const sensors = Object.values(hass?.states ?? {}).filter((s) => isSensorEntity(s.entity_id));
    const usable = sensors.filter((s) => s.state !== 'unknown' && s.state !== 'unavailable');
    const numeric = usable.filter((s) => s.state.trim() !== '' && Number.isFinite(Number(s.state)));
    const measured = numeric.filter((s) => s.attributes.state_class === 'measurement');
    const pick =
      measured.find((s) => s.attributes.device_class === 'temperature') ??
      measured[0] ??
      numeric.find((s) => s.attributes.unit_of_measurement) ??
      usable[0] ??
      sensors[0];
    return { type: CARD_TYPES.sensor, entity: pick?.entity_id ?? 'sensor.example', config_version: 1 };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // A reattached card renders again: the observer is re-attached and the body measured anew.
    this.requestUpdate();
    // A readout measured before the card font loaded is checked again once it has.
    void document.fonts?.ready.then(() => this._fit(true));
    document.addEventListener('visibilitychange', this._onVisible);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._observer?.disconnect();
    this._observed = undefined;
    document.removeEventListener('visibilitychange', this._onVisible);
    this._stopMidnight();
  }

  /** SN-2: a timer does not run while the page is hidden or the device sleeps, so the card renders again and sets a new one. */
  private readonly _onVisible = (): void => {
    if (document.visibilityState !== 'visible') return;
    this._stopMidnight();
    this.requestUpdate();
  };

  private _stopMidnight(): void {
    clearTimeout(this._midnight);
    this._midnight = undefined;
  }

  /** SN-2: one render at the next midnight in HA's zone (D-27), then the next one; none while the card is off the page or has no hass yet. */
  private _scheduleMidnight(): void {
    if (this._midnight !== undefined || !this.isConnected || !this.hass) return;
    this._midnight = setTimeout(() => {
      this._midnight = undefined;
      this.requestUpdate();
    // Capped at an hour: a 23 hour day (spring forward) would otherwise fire an hour late.
    }, Math.min(msUntilZoneMidnight(this.hass as SensorHass), 3_600_000));
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    const cfg = this._config;
    if (!changed.has('hass') || changed.size > 1 || !cfg || !this.hass) return true;
    const prev = changed.get('hass') as HomeAssistant | undefined;
    // After an HA restart only the loaded components or the connection change: the controller must still see them.
    if (prev && (prev.config?.components !== this.hass.config?.components || prev.connection !== this.hass.connection)) return true;
    return hassNeedsRender(prev, this.hass, [cfg.entity]);
  }

  /** Observe the body (sparkline width and readout fit) and fit the readout. */
  protected override updated(): void {
    this._scheduleMidnight();
    const body = this.renderRoot.querySelector<HTMLElement>('.body') ?? undefined;
    if (body !== this._observed) {
      this._observer?.disconnect();
      this._observed = body;
      if (body) {
        // Measured here at once, so a new card (HA recreates every card after a restart) never paints a sparkline at
        // width 0 while it waits for the observer's first callback (GD6); the observer follows later resizes. The
        // resulting second render is Lit's dev-mode "change in update" warning, accepted: it happens once at mount.
        this._measure(body);
        if (typeof ResizeObserver === 'function') {
          this._observer ??= new ResizeObserver(() => {
            if (this._observed) this._measure(this._observed);
            this._fit(true);
          });
          this._observer.observe(body);
        }
      }
    }
    this._fit(false);
  }

  private _measure(body: HTMLElement): void {
    const w = Math.round(body.getBoundingClientRect().width);
    if (w !== this._width) this._width = w;
  }

  /**
   * P4-TOK-7, P4-CHO-11: a readout that does not fit at 18cqw steps down to 44 px, then to 24 px in two lines with one
   * ellipsis (CSS). Measured only when the text changed or on `force` (resize, font load). While scrubbing the level only
   * steps further down, so moving over the line does not re-layout the readout three times per move.
   */
  private _fit(force: boolean): void {
    if (!this.isConnected) return;
    const big = this.renderRoot?.querySelector<HTMLElement>('.big');
    if (!big) return;
    const text = big.textContent ?? '';
    // Back to live: the cached text may equal the live text, but the level was stepped down while scrubbing.
    if (this.scrub.index !== null) this._scrubbed = true;
    else if (this._scrubbed) {
      this._scrubbed = false;
      this._fitText = undefined;
    }
    if (!force && big === this._fitEl && text === this._fitText) return;
    this._fitEl = big;
    this._fitText = text;
    const unit = big.nextElementSibling as HTMLElement | null;
    const start = this.scrub.index !== null && !force ? LEVELS.indexOf(this._fitLevel) : 0;
    let level: FitLevel = LEVELS[start];
    for (let i = start; i < LEVELS.length; i++) {
      level = LEVELS[i];
      this._setLevel(big, unit, level);
      if (level === 's' || big.scrollWidth <= big.clientWidth + 1) break;
    }
    this._fitLevel = level;
  }

  private _setLevel(big: HTMLElement, unit: HTMLElement | null, level: FitLevel): void {
    for (const el of [big, unit]) {
      if (!el) continue;
      el.classList.remove('m', 's');
      if (level) el.classList.add(level);
    }
  }

  // ---- State -----------------------------------------------------------

  private _state(): HassEntity | undefined {
    const cfg = this._config;
    return cfg ? this.hass?.states[cfg.entity] : undefined;
  }

  /** The entity of the sparkline: a numeric sensor that is not unavailable (D-24, P4-CHO-33); else none, no history key. */
  private _sparkEntity(): string | undefined {
    const s = this._state();
    return s && hasSparkline(s) && s.state !== 'unavailable' ? s.entity_id : undefined;
  }

  /** A number of the line as the readout shows it (value and unit), rounded to the display precision first. */
  private _parts(stateObj: HassEntity, v: number, dp: number): ValueParts {
    return lineValueParts(this.hass as SensorHass, stateObj, v, dp);
  }

  /** A number of the line with its unit, as HA formats a state (`hass.formatEntityState(stateObj, value)`). */
  private _formatValue(stateObj: HassEntity, v: number, dp: number): string {
    return lineValueText(this.hass as SensorHass, stateObj, v, dp);
  }

  /**
   * A time of the line in HA's zone (D-27): the clock time ("14:05", GD3) in a window of up to 24 hours, as the
   * prototype; in a longer window one format with the short date ("Nov 28, 14:05", order by locale).
   */
  private _time(ms: number, hours: number): string {
    const hass = this.hass as SensorHass;
    const d = new Date(ms);
    return hours > 24 ? zoneDateTime(hass, d) : zoneTime(hass, d);
  }

  /** The live subline (plan 2.6): "Updated 14:02", "Since 14:02", the day word, or HA's unavailable or unknown word. */
  private _subline(stateObj: HassEntity): string {
    const hass = this.hass!;
    const sub = sensorSubline(hass as SensorHass, stateObj);
    if (isUnusable(stateObj)) return sub.text;
    if (sub.day && sub.day !== 'date') return t(hass, `sensor.sub.${sub.day}`);
    if (sub.time === undefined) return sub.text;
    const binary = sensorKind(stateObj) === 'binary';
    if (sub.date) return t(hass, binary ? 'sensor.sub.sinceDate' : 'sensor.sub.updatedDate', { date: sub.date, time: sub.time });
    return t(hass, binary ? 'sensor.sub.since' : 'sensor.sub.updated', { time: sub.time });
  }

  // ---- Render ----------------------------------------------------------

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) {
      return html`<div class="lc g-dark unavailable" style=${styleMap({ '--_blur': `${cfg?.look.blur ?? defaultLook.blur}px` })}>
        ${t(this.hass, 'sensor.card.loading')}
      </div>`;
    }
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur}px` };
    const stateObj = this._state();
    if (!stateObj) {
      const name = cfg.name || cfg.entity;
      return html`<section class="lc rim g-${glass}" style=${styleMap(vars)} aria-label=${name}>
        <h2>${name}</h2>
        <div class="unavailable">${t(hass, 'sensor.card.entityNotFound', { entity: cfg.entity })}</div>
      </section>`;
    }
    const name = cfg.name || String(stateObj.attributes.friendly_name ?? '') || cfg.entity;
    const band = sensorBand(hass as SensorHass, stateObj, cfg.thresholds);
    const hasLine = hasSparkline(stateObj) && stateObj.state !== 'unavailable';
    const snap = hasLine ? this.spark.value : undefined;
    const points = hasLine ? this.spark.points(this._width) : [];
    const dp = sensorDp(this.hass as SensorHass, stateObj, points);
    const scrubbing = hasLine && this.scrub.time !== null;

    let parts = valueParts(hass as SensorHass, stateObj);
    let sub = this._subline(stateObj);
    let dim = isUnusable(stateObj);
    if (scrubbing) {
      const v = this.scrub.value;
      parts = v === null ? { value: NO_VALUE, unit: '' } : this._parts(stateObj, v, dp);
      dim = v === null;
      const bare = (n: number | null) => (n === null ? NO_VALUE : this._parts(stateObj, n, dp).value);
      sub = t(hass, 'core.spark.scrub', { time: this._time(this.scrub.time!, snap?.hours ?? cfg.hours_to_show), min: bare(this.scrub.min), max: bare(this.scrub.max) });
    }

    return html`<section class="lc rim g-${glass} m-${cfg.look.motion}" style=${styleMap(vars)} aria-label=${name}>
      ${this._renderHeader(stateObj, name, sub, band, glass)}
      <div class="body">
        <span class="rd ${dim ? 'un' : ''}"
          ><span class="big">${parts.value}</span>${parts.unit ? html`<span class="unit">${parts.unit}</span>` : nothing}</span
        >
        ${hasLine ? this._renderSpark(stateObj, name, points, snap?.from ?? 0, snap?.to ?? 0, snap?.hours ?? cfg.hours_to_show, dp, glass) : nothing}
      </div>
    </section>`;
  }

  /**
   * P4-TOK-12, P2-CHO-22: the class icon 22/1.9 in the band colour (thresholdColour; normal is the neutral), the quiet
   * fg3 for a binary sensor that is off, fg3 at UNAVAILABLE_POWER_OPACITY for unavailable and unknown (P4-CHO-14). The
   * colour fades with bandMotion (GD8) on the `.hband` wrapper; the icon inherits it.
   */
  private _renderHeader(stateObj: HassEntity, name: string, sub: string, band: SensorBand, glass: 'dark' | 'light') {
    const hass = this.hass;
    const domain = sensorKind(stateObj) === 'binary' ? 'binary_sensor' : 'sensor';
    const glyph = classIcon(domain, stateObj.attributes.device_class as string | undefined);
    const unusable = isUnusable(stateObj);
    const colour = band === 'plain' ? 'var(--lc-fg3)' : thresholdColour(band, glass);
    return html`<header>
      <span class="hband band-motion" data-band=${band} style=${styleMap({ color: colour })}
        >${renderHeaderIcon(glyph, unusable ? 'unavailable' : 'active', 'inherit')}</span
      >
      <div class="titles">
        <h2>${name}</h2>
        <span class="sub">${sub}</span>
      </div>
      <div class="actions">
        ${this.inSheet
          ? nothing
          : html`<button class="press power history" aria-label=${t(hass, 'core.history')} @click=${() => openHistory(this, stateObj.entity_id)}>
              ${svg`<svg class="i" width=${CLUSTER_ICON.step.size} height=${CLUSTER_ICON.step.size} viewBox="0 0 24 24" stroke-width=${CLUSTER_ICON.step.stroke} aria-hidden="true"><path d=${ICONS.history}></path></svg>`}
            </button>`}
        <slot name="header-action"></slot>
      </div>
    </header>`;
  }

  /** The card sparkline (GD1 to GD7): body width x 64, scrub, the P4-CHO-6 label, the keyboard live region (GD4). */
  private _renderSpark(
    stateObj: HassEntity,
    name: string,
    points: readonly SeriesPoint[],
    from: number,
    to: number,
    hours: number,
    dp: number,
    glass: 'dark' | 'light',
  ) {
    const hass = this.hass!;
    const changed = Date.parse(stateObj.last_changed ?? '');
    const unknownSince = stateObj.state === 'unknown' && Number.isFinite(changed) && points.some((p) => p.v !== null) ? changed : undefined;
    const label = sparklineLabel(hass, {
      name,
      hours,
      points,
      from,
      formatValue: (v) => this._formatValue(stateObj, v, dp),
      unit: typeof stateObj.attributes.unit_of_measurement === 'string' ? stateObj.attributes.unit_of_measurement : undefined,
      formatTime: (ms) => this._time(ms, hours),
      unknownSince,
      i18n: { t },
    });
    const s = this.scrub;
    const announce =
      s.keyboard && s.time !== null
        ? t(hass, 'core.spark.live', { value: s.value === null ? NO_VALUE : this._formatValue(stateObj, s.value, dp), time: this._time(s.time, hours) })
        : undefined;
    return renderSparkline({ size: 'card', width: this._width, points, from, to, dp, glass, label, scrub: s, announce });
  }
}
