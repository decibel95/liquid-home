import { html, LitElement, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  dialChrome,
  focusRing,
  GestureController,
  glassTokens,
  haLocalize,
  handleAction,
  hasAction,
  hassNeedsRender,
  PALETTE,
  resolveAction,
  resolveGlass,
  tone,
  type ActionConfig,
  type ActionKey,
  type ActionKeys,
  type HassEntity,
  type HomeAssistant,
} from '@decibel95/liquid-core';
import { CARD_TYPES, configVersion, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import { LH_ICONS, type LhIconKey } from '../../icons';
import { haLanguage, haZone, zoneTime, type SensorHass } from '../../sensors';
import { hourCycle, numberLocale } from '../../sensors/format';
import { dailyRows, hourlyColumns, type DayRow, type HourColumn } from '../../weather/forecast';
import {
  conditionIcon,
  conditionKey,
  dayKey,
  featuresOf,
  finite,
  forecastMissing,
  forecastPlan,
  formatChance,
  formatTemp,
  isCondition,
  isNight,
  longDate,
  msToNextMinute,
  nightAt,
  planTypes,
  sectionStatus,
  weatherUnavailable,
  weekdayShort,
  type SectionStatus,
} from '../../weather/model';
import { dropTo, nextDrop, weatherGrid, weatherLayout, type WeatherLayout } from '../../weather/layout';
import { rainView, type RainView } from '../../weather/rain';
import { headerIconStyles, renderHeaderIcon } from '../shared/header-icon';
import { actionHost, moreInfo } from '../tile/host';
import { lightCardStyles } from '../light/styles';
import { sensorCardStyles } from '../sensor/styles';
import { normalizeConfig, isWeatherEntity, rainOn, type NormalizedWeatherConfig } from './config';
import { ForecastController } from './forecast-controller';
import { rainBlockStyles, renderRainBlock, renderRainLine, type RainRenderOptions } from './rain-block';
import { weatherCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home weather card: set `entity` to a weather entity (weather.*).';

/** The tap on the conditions: more-info unless tap_action says otherwise (Weather board, clock-weather-card mapping); the hold is none. */
const TAP_DEFAULT: { tap_action: ActionConfig } = { tap_action: { action: 'more-info' } };

/** Before the first measurement the card lays out as the 1.0 card on a section of 12 columns (500 px). */
const UNMEASURED_WIDTH = 500;

/** What one render reads, worked out once. */
interface View {
  now: number;
  unavailable: boolean;
  icon: LhIconKey;
  word: string;
  temp?: number;
  feels?: number;
  hours: HourColumn[];
  days: DayRow[];
  rain?: RainView;
  /** The status of each forecast section; the card asks forecastMissing only about the sections it draws. */
  hourly: SectionStatus;
  daily: SectionStatus;
}

/**
 * The Liquid Home weather card (P7-TOK-9, P7-COL-7, P7-CHO-13 to 15; Liquid Home 1.1 W-1 to W-11): one DIAL frame
 * with a switch per part: the clock and the date, the conditions now, the rain (block or line, from `rain_entity`),
 * the hourly strip and the daily rows with one shared range scale. The card measures its width and draws what fits
 * (src/weather/layout.ts); with fixed rows it drops parts until the content fits. Forecasts come only from
 * `weather/subscribe_forecast` (ForecastController); the clock ticks once a minute in HA's zone. Monochrome.
 */
export class LiquidHomeWeatherCard extends LitElement {
  static override styles = [glassTokens, focusRing, dialChrome, headerIconStyles, lightCardStyles, sensorCardStyles, weatherCardStyles, rainBlockStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: NormalizedWeatherConfig;
  /** Bumped every minute: the clock, the "Now" hour, the rain hour and the day rows move on. */
  @state() private _minute = 0;
  private _tick?: ReturnType<typeof setTimeout>;
  private readonly _forecast = new ForecastController(() => this.requestUpdate());
  /** Tap and hold on the conditions (tap_action, hold_action) through core's gesture recogniser and handleAction. */
  private readonly _gestures = new GestureController(this);
  /** The card's measured width (0 until the first measurement) and, with fixed rows, its height. */
  @state() private _width = 0;
  private _height = 0;
  private _resize?: ResizeObserver;
  /** The layout of the last render before any drop, and the drop level (W-10) the fixed height needed. */
  private _layout?: WeatherLayout;
  private _level = 0;
  /** The update in flight is one of the drop steps: it keeps the level. */
  private _fitting = false;

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isWeatherEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    this._config = normalizeConfig(raw);
  }

  getCardSize(): number {
    return 6;
  }

  /** W-7 D: from the parts that are on (rain is show_rain with a rain_entity). */
  getGridOptions() {
    const cfg = this._config ?? normalizeConfig({ entity: 'weather.example' });
    return weatherGrid({ clock: cfg.show_clock, rain: rainOn(cfg), hours: cfg.show_hourly, days: cfg.show_daily });
  }

  /** The visual editor (`liquid-home-weather-card-editor`, src/editor/weather.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.weatherEditor);
  }

  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const pick = Object.keys(hass?.states ?? {}).find(isWeatherEntity);
    return { type: CARD_TYPES.weather, entity: pick ?? 'weather.example', config_version: configVersion(CARD_TYPES.weather) };
  }

  // ---- Lifecycle ---------------------------------------------------------

  override connectedCallback(): void {
    super.connectedCallback();
    this._schedule();
    // The card's own width (a container measurement, as the tile): every part follows it. With fixed rows the
    // height too: a new height fits the content again.
    if (typeof ResizeObserver !== 'undefined') {
      this._resize ??= new ResizeObserver((entries) => {
        const e = entries[entries.length - 1];
        const w = e.borderBoxSize?.[0]?.inlineSize ?? e.contentRect.width;
        const h = e.borderBoxSize?.[0]?.blockSize ?? e.contentRect.height;
        if (Math.abs(w - this._width) >= 0.5) this._width = w;
        if (this._fixed() && Math.abs(h - this._height) >= 0.5) {
          this._height = h;
          this.requestUpdate();
        }
      });
      this._resize.observe(this);
    }
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    clearTimeout(this._tick);
    this._tick = undefined;
    this._forecast.stop();
  }

  /** The next tick at the start of the next minute. */
  private _schedule(): void {
    clearTimeout(this._tick);
    this._tick = setTimeout(() => {
      this._minute++;
      this._schedule();
    }, msToNextMinute(Date.now()));
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    const cfg = this._config;
    if (!changed.has('hass') || changed.size > 1 || !cfg || !this.hass) return true;
    const prev = changed.get('hass') as HomeAssistant | undefined;
    if (prev && prev.connection !== this.hass.connection) return true;
    const ids = [cfg.entity, cfg.sun_entity, cfg.temperature_entity, cfg.rain_entity, cfg.rain_rate_entity].filter((x): x is string => !!x);
    return hassNeedsRender(prev, this.hass, ids);
  }

  /**
   * Follow the subscriptions the view needs (entity, types and connection); the controller acts only on a change.
   * Every update but a drop step starts again from nothing dropped, so new content or a new size is fitted afresh.
   */
  protected override willUpdate(changed: PropertyValues): void {
    // A drop step changes no property (only the level, which is no property). When the same update also brings a new
    // width, hass, config or minute, the drops start over from nothing dropped.
    if (!this._fitting || changed.size > 0) this._level = 0;
    this._fitting = false;
    const cfg = this._config;
    const hass = this.hass;
    if (!cfg || !hass || !this.isConnected) return;
    const stateObj = hass.states[cfg.entity];
    const types = weatherUnavailable(stateObj) ? [] : planTypes(forecastPlan(featuresOf(stateObj), cfg.show_hourly, cfg.show_daily));
    this._forecast.sync(hass.connection, cfg.entity, types);
  }

  // ---- Actions -----------------------------------------------------------

  /** The action of `key`: the tap defaults to more-info, the hold to none. */
  private _action(key: ActionKey): ActionConfig {
    return resolveAction(this._config as unknown as ActionKeys, key, TAP_DEFAULT);
  }

  /** Run the action of `key`; a failure is a toast (common.commandFailed), as the vacuum card, never a thrown error. */
  private async _run(key: ActionKey, el: HTMLElement): Promise<void> {
    const cfg = this._config;
    const action = this._action(key);
    if (!cfg || !this.hass || action.action === 'none') return;
    const res = await handleAction(el, this.hass, cfg.entity, action, actionHost(this, (id) => moreInfo(this, id), cfg.look, () => cfg.name || undefined));
    if (!res.ok) this._notifyFailed();
  }

  private _notifyFailed(): void {
    this.dispatchEvent(new CustomEvent('hass-notification', { detail: { message: t(this.hass, 'common.commandFailed') }, bubbles: true, composed: true }));
  }

  /**
   * Enter and Space on the role=button part when there is no hold: core then binds only the plain click (a native
   * button's keys click, this part is not one). With a hold, core's recogniser takes the keys itself.
   */
  private readonly _key = (e: KeyboardEvent): void => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!e.repeat) void this._run('tap_action', e.currentTarget as HTMLElement);
  };

  private _hold(): boolean {
    return hasAction(this._action('hold_action'));
  }

  /** A button role when the tap or the hold does something. */
  private _tappable(): boolean {
    return hasAction(this._action('tap_action')) || this._hold();
  }

  /** Fixed rows (the sections grid's `rows` set to a number): the card is as high as its cell. */
  private _fixed(): boolean {
    const raw = this._config as Record<string, unknown> | undefined;
    const grid = raw?.grid_options as { rows?: unknown } | undefined;
    if (grid) return typeof grid.rows === 'number';
    // Dashboards saved with HA 2024.8 to 2024.10 keep the rows as layout_options.grid_rows (HA reads them only
    // without grid_options: hui-card.ts getGridOptions).
    const legacy = raw?.layout_options as { grid_rows?: unknown } | undefined;
    return typeof legacy?.grid_rows === 'number';
  }

  /**
   * W-10: with fixed rows, while the content is higher than the card, drop the next part (days, hours, the rain block
   * to its line, the rain, the date) and render again. The steps run in this task, before the browser paints.
   */
  private _fit(): void {
    const layout = this._layout;
    const card = this.renderRoot.querySelector<HTMLElement>('section.lc.fixed');
    if (!layout || !card || card.scrollHeight <= card.clientHeight + 1) return;
    const next = nextDrop(layout, this._level);
    if (next === undefined) return;
    this._level = next;
    this._fitting = true;
    this.requestUpdate();
  }

  protected override updated(): void {
    this._fitLines();
    this._fit();
    const target = this.renderRoot.querySelector<HTMLElement>('.cond.tap, header.tap, .stk.tap');
    this._gestures.bind(target, {
      hasHold: this._hold(),
      hasDoubleTap: false,
      onTap: () => target && void this._run('tap_action', target),
      onHold: () => target && void this._run('hold_action', target),
      onDoubleTap: () => undefined,
    });
  }

  // ---- Model -------------------------------------------------------------

  /** HA's condition word, else ours, else the raw state. */
  private _word(condition: string): string {
    const hass = this.hass!;
    const own = haLocalize(hass, conditionKey(condition));
    if (own) return own;
    return isCondition(condition) ? t(hass, `weather.condition.${condition}`) : condition;
  }

  /** The temperature now: the temperature entity's number when it has one, else the weather entity's. */
  private _temp(stateObj: HassEntity): number | undefined {
    const cfg = this._config!;
    const sensor = cfg.temperature_entity ? this.hass!.states[cfg.temperature_entity] : undefined;
    return finite(sensor?.state) ?? finite(stateObj.attributes.temperature);
  }

  private _view(stateObj: HassEntity): View {
    const cfg = this._config!;
    const hass = this.hass!;
    const now = Date.now();
    const unavailable = weatherUnavailable(stateObj);
    const sun = cfg.sun_entity ? hass.states[cfg.sun_entity] : undefined;
    if (unavailable) return { now, unavailable, icon: 'none', word: t(hass, 'weather.unavailable'), hours: [], days: [], hourly: 'off', daily: 'off' };
    const condition = stateObj.state;
    const temp = this._temp(stateObj);
    const plan = forecastPlan(featuresOf(stateObj), cfg.show_hourly, cfg.show_daily);
    const data = this._forecast.data;
    const zone = haZone(hass as SensorHass);
    const hourlyData = plan.hourly ? data.hourly : undefined;
    const dailyData = plan.daily ? data[plan.daily] : undefined;
    const hours =
      plan.hourly && hourlyData ? hourlyColumns(hourlyData, now, cfg.forecast_hours, (t) => nightAt(t, sun, now)) : [];
    const days =
      plan.daily && dailyData ? dailyRows(dailyData, plan.daily, cfg.forecast_days, (t) => dayKey(t, zone), dayKey(now, zone), temp) : [];
    // A section whose entries are all in the past has nothing to draw: as missing as an empty answer.
    const drawn = (s: SectionStatus, n: number): SectionStatus => (s === 'ok' && n === 0 ? 'missing' : s);
    const hourly = drawn(sectionStatus(plan.hourlyWanted, plan.hourly, hourlyData), hours.length);
    const daily = drawn(sectionStatus(plan.dailyWanted, plan.daily, dailyData), days.length);
    return {
      now,
      unavailable,
      icon: conditionIcon(condition, isNight(sun)),
      word: this._word(condition),
      temp,
      feels: finite(stateObj.attributes.apparent_temperature),
      hours,
      days,
      rain: rainOn(cfg) ? rainView(hass, cfg, now) : undefined,
      hourly,
      daily,
    };
  }

  // ---- Render ------------------------------------------------------------

  private _icon(key: LhIconKey, size: number, stroke: number) {
    return svg`<svg class="i" width=${size} height=${size} viewBox="0 0 24 24" stroke-width=${stroke} aria-hidden="true"><path d=${LH_ICONS[key]}></path></svg>`;
  }

  private _t(key: string, vars?: Record<string, string | number>): string {
    return t(this.hass, `weather.${key}`, vars);
  }

  private _deg(v: number, digits: number): string {
    return formatTemp(v, numberLocale(this.hass as SensorHass), digits);
  }

  private _time(ms: number): string {
    return zoneTime(this.hass as SensorHass, new Date(ms));
  }

  /** An hourly column's label: the clock time in 24 h ("15:00"), the hour alone in 12 h ("3 PM"), so it fits 52 px. */
  private _hour(ms: number): string {
    const hass = this.hass as SensorHass;
    if (hourCycle(hass) !== 'h12') return this._time(ms);
    return new Intl.DateTimeFormat(haLanguage(hass), { hour: 'numeric', hourCycle: 'h12', timeZone: haZone(hass) }).format(new Date(ms));
  }

  protected override render(): TemplateResult {
    // The minute tick is read here so Lit renders on it.
    void this._minute;
    const cfg = this._config;
    if (!cfg || !this.hass) {
      return html`<div class="lc g-dark unavailable" style=${styleMap({ '--_blur': `${cfg?.look.blur ?? defaultLook.blur}px` })}>
        ${t(this.hass, 'weather.card.loading')}
      </div>`;
    }
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur}px`, '--_n': tone(PALETTE.neutral, glass) };
    const stateObj = hass.states[cfg.entity];
    if (!stateObj) {
      this._layout = undefined;
      const name = cfg.name || cfg.entity;
      return html`<section class="lc rim g-${glass}" style=${styleMap(vars)} aria-label=${name}>
        <h2>${name}</h2>
        <div class="unavailable">${t(hass, 'weather.card.entityNotFound', { entity: cfg.entity })}</div>
      </section>`;
    }
    const name = cfg.name || String(stateObj.attributes.friendly_name ?? '') || cfg.entity;
    const v = this._view(stateObj);
    const base = weatherLayout(
      this._width || UNMEASURED_WIDTH,
      { clock: cfg.show_clock, date: cfg.show_date, current: cfg.show_current, rain: !!v.rain, hours: cfg.show_hourly, days: cfg.show_daily },
      cfg.forecast_hours,
    );
    const fixed = this._fixed();
    this._layout = fixed ? base : undefined;
    const l = fixed ? dropTo(base, this._level) : base;
    const hours = l.hours ? v.hours.slice(0, l.hours) : [];
    return html`<section
      class="lc rim g-${glass} m-${cfg.look.motion} ${l.small ? 'sm' : ''} ${fixed ? 'fixed' : ''}"
      style=${styleMap(vars)}
      aria-label=${this._t('aria', { name })}
    >
      ${this._top(v, l, name)} ${v.unavailable ? this._notice('weatherUnavailable') : nothing} ${v.rain && l.rain !== 'none' ? this._rain(v.rain, l) : nothing}
      ${hours.length ? this._hours(hours, l.scroll) : nothing} ${l.days && v.days.length ? this._days(v.days, l.dayTier) : nothing}
      ${forecastMissing(l.hours > 0 ? v.hourly : 'off', l.days ? v.daily : 'off') ? this._notice('forecastUnavailable') : nothing}
    </section>`;
  }

  /** The head the layout picked (W-1, W-3, W-8). */
  private _top(v: View, l: WeatherLayout, name: string) {
    switch (l.head) {
      case 'compact':
        return this._compact(v, l);
      case 'stack':
        return this._stack(v, l);
      case 'clock':
        return this._head(v, l);
      case 'header':
        return this._header(v, name);
      default:
        return html`<header><div class="titles"><h2>${name}</h2></div></header>`;
    }
  }

  /** "Cloudy, feels like 4°", or the word alone. */
  private _line(v: View): string {
    return v.feels !== undefined ? this._t('feelsLike', { condition: v.word, temp: this._deg(v.feels, 0) }) : v.word;
  }

  /** "H 8° L 3°" from today's row, when there is one. */
  private _highLow(v: View): string {
    const today = v.days.find((d) => d.today);
    if (!today) return '';
    const high = today.high !== undefined ? this._deg(today.high, 0) : undefined;
    const low = today.low !== undefined ? this._deg(today.low, 0) : undefined;
    if (high && low) return this._t('highLow', { high, low });
    if (high) return this._t('high', { high });
    return low ? this._t('low', { low }) : '';
  }

  /** The icon and the temperature now at the layout's size. */
  private _now(v: View, size: number) {
    const temp = v.temp !== undefined && !v.unavailable;
    return html`<span class="nowt" style=${styleMap({ fontSize: `${size}px` })}
      >${this._icon(v.icon, size, 1.9)}${temp ? html`<span class="temp">${this._deg(v.temp!, 1)}</span>` : nothing}</span
    >`;
  }

  /**
   * The narrow heads (below 130 px, the prototype's stk): the icon above the temperature, each its own line of the
   * column, at the layout's size. The temperature never wraps; _fitLines shrinks it when a long one ("-12.5°") would
   * not fit the content box.
   */
  private _stacked(v: View, size: number) {
    const temp = v.temp !== undefined && !v.unavailable;
    return html`${this._icon(v.icon, size, 1.9)}${temp ? html`<span class="stemp" style=${styleMap({ fontSize: `${size}px` })}>${this._deg(v.temp!, 1)}</span>` : nothing}`;
  }

  /**
   * A line that must never be cut and never wraps (the stacked temperature, the clock) is shrunk to the width it has:
   * when it is wider than `room`, its font size goes down in proportion. The base size is set again on every render
   * (styleMap), then measured here, so a wider card or a shorter text gets the base size back.
   */
  private _shrinkTo(el: HTMLElement | null | undefined, room: number | undefined): void {
    if (!el || !room) return;
    const need = el.scrollWidth;
    if (!(room > 0 && need > room)) return;
    const fitted = Math.floor((parseFloat(el.style.fontSize) * room) / need);
    el.style.fontSize = `${fitted}px`;
  }

  /**
   * W-1 C: the stacked temperature ("-12.5°") fits its column. W-3: the clock fits the head, whatever its format: the
   * width rule (28 % of the content) is the prototype's, sized for a 24 h "14:32"; a 12 h "12:52 PM", or a locale
   * with a longer day period, is shrunk to the head's width instead of cut.
   */
  private _fitLines(): void {
    const temp = this.renderRoot.querySelector<HTMLElement>('.stk > .stemp');
    this._shrinkTo(temp, temp?.parentElement?.clientWidth);
    const clock = this.renderRoot.querySelector<HTMLElement>('.head .clock');
    this._shrinkTo(clock, clock?.closest<HTMLElement>('.head')?.clientWidth);
  }

  /** The conditions as one tap target: role=button and keys only when the tap or the hold does something. */
  private _tapAttrs(v: View) {
    const tap = this._tappable() && !v.unavailable;
    return { tap, key: tap && !this._hold() ? this._key : undefined };
  }

  /**
   * Below 100 px card width (W-1 C): the icon and the temperature only. The condition line is in the aria-label with
   * what the tap does, so the target says what it opens; without an action it is an image with that label.
   */
  private _compact(v: View, l: WeatherLayout) {
    const { tap, key } = this._tapAttrs(v);
    const temp = v.temp !== undefined && !v.unavailable ? this._deg(v.temp, 1) : '';
    const what = v.unavailable ? v.word : temp ? this._t('nowAria', { condition: this._line(v), temp }) : this._line(v);
    const opens = tap && this._action('tap_action').action === 'more-info';
    return html`<div
      class="stk cmp ${tap ? 'tap' : ''} ${v.unavailable ? 'una' : ''}"
      role=${tap ? 'button' : 'img'}
      tabindex=${tap ? '0' : nothing}
      aria-label=${opens ? this._t('opensMoreInfo', { what }) : what}
      @keydown=${key ?? nothing}
    >
      ${this._stacked(v, l.tempPx)}
    </div>`;
  }

  /** 100 to 129 px card width: the conditions stacked (icon and temperature, the full line, high and low), no clock. */
  private _stack(v: View, l: WeatherLayout) {
    const { tap, key } = this._tapAttrs(v);
    const hl = v.unavailable ? '' : this._highLow(v);
    return html`<div
      class="stk ${tap ? 'tap' : ''} ${v.unavailable ? 'una' : ''}"
      role=${tap ? 'button' : nothing}
      tabindex=${tap ? '0' : nothing}
      @keydown=${key ?? nothing}
    >
      ${this._stacked(v, l.tempPx)}
      <span class="nows">${v.unavailable ? v.word : this._line(v)}</span>
      ${hl ? html`<span class="nows">${hl}</span>` : nothing}
    </div>`;
  }

  /** The clock head (P7-CHO-13 A): clock and date left, the conditions right (W-1 A: the line wraps, never cut). */
  private _head(v: View, l: WeatherLayout) {
    const hass = this.hass!;
    const lang = haLanguage(hass as SensorHass);
    const zone = haZone(hass as SensorHass);
    const { tap, key } = this._tapAttrs(v);
    const hl = v.unavailable ? '' : this._highLow(v);
    return html`<div class="head">
      <div class="clk">
        <div class="clock" style=${styleMap({ fontSize: `${l.clockPx}px` })}>${this._time(v.now)}</div>
        ${l.date ? html`<div class="date">${longDate(v.now, lang, zone)}</div>` : nothing}
      </div>
      ${l.current
        ? html`<div
            class="cond ${tap ? 'tap' : ''} ${v.unavailable ? 'una' : ''}"
            role=${tap ? 'button' : nothing}
            tabindex=${tap ? '0' : nothing}
            @keydown=${key ?? nothing}
          >
            ${this._now(v, l.tempPx)}
            <span class="nows">${v.unavailable ? v.word : this._line(v)}</span>
            ${hl ? html`<span class="nows">${hl}</span>` : nothing}
          </div>`
        : nothing}
    </div>`;
  }

  /** Without the clock: the sensor card header (icon, name, condition line, the temperature at the end). */
  private _header(v: View, name: string) {
    const { tap, key } = this._tapAttrs(v);
    return html`<header class=${tap ? 'tap' : ''} role=${tap ? 'button' : nothing} tabindex=${tap ? '0' : nothing} @keydown=${key ?? nothing}>
      ${renderHeaderIcon(v.icon, v.unavailable ? 'unavailable' : 'active')}
      <div class="titles">
        <h2>${name}</h2>
        <span class="sub">${v.unavailable ? v.word : this._line(v)}</span>
      </div>
      ${v.temp !== undefined && !v.unavailable ? html`<span class="htemp">${this._deg(v.temp, 1)}</span>` : nothing}
    </header>`;
  }

  /** One fg2 menu row with the alert glyph (no red): the weather or the forecast is unavailable. */
  private _notice(key: 'weatherUnavailable' | 'forecastUnavailable') {
    return html`<div class="mpanel notice"><div class="mrow">${this._icon('alert', 16, 2)}<span class="ml">${this._t(key)}</span></div></div>`;
  }

  /** The rain (G-rain's rain-block.ts): the block from 302 px card width, else one line; the layout decides. */
  private _rain(rain: RainView, l: WeatherLayout) {
    const o: RainRenderOptions = {
      hass: this.hass as SensorHass,
      t: (key, vars) => this._t(key, vars),
      time: (ms) => this._time(ms),
      locale: numberLocale(this.hass as SensorHass),
      long: l.rainLong,
    };
    return l.rain === 'block' ? renderRainBlock(rain, o) : renderRainLine(rain, o);
  }

  /** The hourly strip: the columns that fit, up to six; more than six wanted scroll sideways (a focusable region then). */
  private _hours(cols: readonly HourColumn[], scroll: boolean) {
    const locale = numberLocale(this.hass as SensorHass);
    return html`<div class="hours ${scroll ? 'scroll' : ''}" role="list" aria-label=${this._t('hourly')} tabindex=${scroll ? '0' : nothing}>
      ${cols.map(
        (c) => html`<div class="hr" role="listitem">
          <span class="ht">${c.now ? this._t('now') : this._hour(c.time)}</span>${this._icon(c.icon, 20, 1.9)}<span class="sr">${c.condition ? this._word(c.condition) : ''}</span>
          <span class="hv">${c.temp !== undefined ? this._deg(c.temp, 0) : ''}</span><span class="hp">${formatChance(c.chance, locale)}</span>
        </div>`,
      )}
    </div>`;
  }

  /**
   * The daily rows (W-5 A), by tier: 2 day, icon, chance, low, the range on one scale (today's dot at the temperature
   * now), high; 1 without the chance; 0 day, icon, low and high, with today short ("Vand.") and the full word for
   * screen readers.
   */
  private _days(rows: readonly DayRow[], tier: 0 | 1 | 2) {
    const hass = this.hass!;
    const lang = haLanguage(hass as SensorHass);
    const zone = haZone(hass as SensorHass);
    const locale = numberLocale(hass as SensorHass);
    const day = (d: DayRow) =>
      !d.today
        ? weekdayShort(d.time, lang, zone)
        : tier === 0
          ? html`<span aria-hidden="true">${this._t('todayShort')}</span><span class="sr">${this._t('today')}</span>`
          : this._t('today');
    return html`<div class="days t${tier}" role="list" aria-label=${this._t('daily')}>
      ${rows.map(
        (d) => html`<div class="day" role="listitem">
          <span class="dn">${day(d)}</span>${this._icon(d.icon, 18, 2)}<span class="sr">${d.condition ? this._word(d.condition) : ''}</span>
          ${tier === 2 ? html`<span class="dp">${formatChance(d.chance, locale)}</span>` : nothing}
          <span class="lo">${d.low !== undefined ? this._deg(d.low, 0) : ''}</span>
          ${tier > 0
            ? html`<span class="rng" aria-hidden="true"
                ><b style=${styleMap({ left: `${d.left}%`, width: `${d.width}%` })}></b>${d.dot !== undefined ? html`<s style=${styleMap({ left: `${d.dot}%` })}></s>` : nothing}</span
              >`
            : nothing}
          <span class="hi">${d.high !== undefined ? this._deg(d.high, 0) : ''}</span>
        </div>`,
      )}
    </div>`;
  }
}
