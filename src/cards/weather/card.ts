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
import { CARD_TYPES, TAGS } from '../../const';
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
import { RAIN_HEIGHT, rainBlock, type RainBlock } from '../../weather/rain';
import { headerIconStyles, renderHeaderIcon } from '../shared/header-icon';
import { actionHost, moreInfo } from '../tile/host';
import { lightCardStyles } from '../light/styles';
import { sensorCardStyles } from '../sensor/styles';
import { normalizeConfig, isWeatherEntity, type NormalizedWeatherConfig } from './config';
import { ForecastController } from './forecast-controller';
import { weatherCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home weather card: set `entity` to a weather entity (weather.*).';

/** The tap on the conditions: more-info unless tap_action says otherwise (Weather board, clock-weather-card mapping); the hold is none. */
const TAP_DEFAULT: { tap_action: ActionConfig } = { tap_action: { action: 'more-info' } };

/** The card grid: a full-width board (12 columns, never fewer, rows auto), as the gate 2 prototype shows it. */
const GRID = { columns: 12, rows: 'auto', min_columns: 12 } as const;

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
  rain?: RainBlock;
  missing: boolean;
}

/**
 * The Liquid Home weather card (P7-TOK-9, P7-COL-7, P7-CHO-13 to 15): one DIAL frame with the clock and the date
 * (on by default) and the conditions now, the rain in the next hour (only from a `precipitation_entity` in the
 * documented format), the hourly strip and the daily rows with one shared range scale. Forecasts come only from
 * `weather/subscribe_forecast` (ForecastController); the clock ticks once a minute in HA's zone. Monochrome.
 */
export class LiquidHomeWeatherCard extends LitElement {
  static override styles = [glassTokens, focusRing, dialChrome, headerIconStyles, lightCardStyles, sensorCardStyles, weatherCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: NormalizedWeatherConfig;
  /** Bumped every minute: the clock, the "Now" hour, the rain hour and the day rows move on. */
  @state() private _minute = 0;
  private _tick?: ReturnType<typeof setTimeout>;
  private readonly _forecast = new ForecastController(() => this.requestUpdate());
  /** Tap and hold on the conditions (tap_action, hold_action) through core's gesture recogniser and handleAction. */
  private readonly _gestures = new GestureController(this);

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isWeatherEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    this._config = normalizeConfig(raw);
  }

  getCardSize(): number {
    return 6;
  }

  getGridOptions() {
    return { ...GRID };
  }

  /** The visual editor (`liquid-home-weather-card-editor`, src/editor/weather.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.weatherEditor);
  }

  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const pick = Object.keys(hass?.states ?? {}).find(isWeatherEntity);
    return { type: CARD_TYPES.weather, entity: pick ?? 'weather.example', config_version: 1 };
  }

  // ---- Lifecycle ---------------------------------------------------------

  override connectedCallback(): void {
    super.connectedCallback();
    this._schedule();
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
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
    const ids = [cfg.entity, cfg.sun_entity, cfg.temperature_entity, cfg.precipitation_entity].filter((x): x is string => !!x);
    return hassNeedsRender(prev, this.hass, ids);
  }

  /** Follow the subscriptions the view needs (entity, types and connection); the controller acts only on a change. */
  protected override willUpdate(): void {
    const cfg = this._config;
    const hass = this.hass;
    if (!cfg || !hass || !this.isConnected) return;
    const stateObj = hass.states[cfg.entity];
    const types = weatherUnavailable(stateObj) ? [] : planTypes(forecastPlan(featuresOf(stateObj), cfg.view, cfg.forecast_hours, cfg.forecast_days));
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

  protected override updated(): void {
    const target = this.renderRoot.querySelector<HTMLElement>('.cond.tap, header.tap');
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
    if (unavailable) return { now, unavailable, icon: 'none', word: t(hass, 'weather.unavailable'), hours: [], days: [], missing: false };
    const condition = stateObj.state;
    const temp = this._temp(stateObj);
    const plan = forecastPlan(featuresOf(stateObj), cfg.view, cfg.forecast_hours, cfg.forecast_days);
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
    const precipitation = cfg.precipitation_entity ? hass.states[cfg.precipitation_entity] : undefined;
    return {
      now,
      unavailable,
      icon: conditionIcon(condition, isNight(sun)),
      word: this._word(condition),
      temp,
      feels: finite(stateObj.attributes.apparent_temperature),
      hours,
      days,
      rain: precipitation ? rainBlock(precipitation, now) : undefined,
      missing: forecastMissing(hourly, daily),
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
      const name = cfg.name || cfg.entity;
      return html`<section class="lc rim g-${glass}" style=${styleMap(vars)} aria-label=${name}>
        <h2>${name}</h2>
        <div class="unavailable">${t(hass, 'weather.card.entityNotFound', { entity: cfg.entity })}</div>
      </section>`;
    }
    const name = cfg.name || String(stateObj.attributes.friendly_name ?? '') || cfg.entity;
    const v = this._view(stateObj);
    return html`<section class="lc rim g-${glass} m-${cfg.look.motion}" style=${styleMap(vars)} aria-label=${this._t('aria', { name })}>
      ${cfg.show_clock ? this._head(v) : this._header(v, name)}
      ${v.unavailable ? this._notice('weatherUnavailable') : nothing} ${v.rain ? this._rain(v.rain) : nothing}
      ${v.hours.length ? this._hours(v.hours) : nothing} ${v.days.length ? this._days(v.days) : nothing}
      ${v.missing ? this._notice('forecastUnavailable') : nothing}
    </section>`;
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

  /** The clock head (P7-CHO-13 A): clock and date left, the conditions right. */
  private _head(v: View) {
    const cfg = this._config!;
    const hass = this.hass!;
    const lang = haLanguage(hass as SensorHass);
    const zone = haZone(hass as SensorHass);
    const tap = this._tappable() && !v.unavailable;
    const hl = v.unavailable ? '' : this._highLow(v);
    return html`<div class="head">
      <div class="clk">
        <div class="clock">${this._time(v.now)}</div>
        ${cfg.show_date ? html`<div class="date">${longDate(v.now, lang, zone)}</div>` : nothing}
      </div>
      <div
        class="cond ${tap ? 'tap' : ''} ${v.unavailable ? 'una' : ''}"
        role=${tap ? 'button' : nothing}
        tabindex=${tap ? '0' : nothing}
        @keydown=${tap && !this._hold() ? this._key : nothing}
      >
        <span class="nowt">${this._icon(v.icon, 28, 1.9)}${v.temp !== undefined && !v.unavailable ? html`<span class="temp">${this._deg(v.temp, 1)}</span>` : nothing}</span>
        <span class="nows">${v.unavailable ? v.word : this._line(v)}</span>
        ${hl ? html`<span class="nows">${hl}</span>` : nothing}
      </div>
    </div>`;
  }

  /** Without the clock: the sensor card header (icon, name, condition line, the temperature at the end). */
  private _header(v: View, name: string) {
    const tap = this._tappable() && !v.unavailable;
    return html`<header
      class=${tap ? 'tap' : ''}
      role=${tap ? 'button' : nothing}
      tabindex=${tap ? '0' : nothing}
      @keydown=${tap && !this._hold() ? this._key : nothing}
    >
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

  /** The rain headline: dry, from, until or all hour, with the intensity word. */
  private _rainHead(rain: RainBlock): string {
    const s = rain.summary;
    if (s.kind === 'dry') return this._t('rain.none');
    const intensity = this._t(`rain.${s.intensity}`);
    if (s.kind === 'hour') return this._t('rain.hour', { intensity });
    return this._t(`rain.${s.kind}`, { time: this._time(s.at), intensity });
  }

  /** Rain in the next hour: 12 neutral bars in a 44 high MENU.panel block, dry steps as the track tick, a time axis. */
  private _rain(rain: RainBlock) {
    const head = this._rainHead(rain);
    const s = rain.summary;
    const summary = s.kind === 'dry' ? head : `${head}, ${this._t('rain.peak', { time: this._time(s.peak) })}`;
    return html`<div class="mpanel rainp">
      <div class="mhead">${head}</div>
      <div class="rain" role="img" aria-label=${this._t('rain.aria', { summary })}>
        ${rain.bars.map((b) => html`<i class=${b.dry ? 'z' : ''} style=${styleMap({ height: `${Math.round((b.height / RAIN_HEIGHT) * 1000) / 10}%` })}></i>`)}
      </div>
      <div class="raxis" aria-hidden="true">
        <span>${this._t('now')}</span><span class="mid">${this._time(rain.axis[1])}</span><span class="mid">${this._time(rain.axis[2])}</span><span>${this._time(rain.axis[3])}</span>
      </div>
    </div>`;
  }

  /** The hourly strip: six columns by default, more scroll sideways (a focusable region then). */
  private _hours(cols: readonly HourColumn[]) {
    const scroll = cols.length > 6;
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

  /** The daily rows: day, icon, chance, low, the range on one scale (today's dot at the temperature now), high. */
  private _days(rows: readonly DayRow[]) {
    const hass = this.hass!;
    const lang = haLanguage(hass as SensorHass);
    const zone = haZone(hass as SensorHass);
    const locale = numberLocale(hass as SensorHass);
    return html`<div class="days" role="list" aria-label=${this._t('daily')}>
      ${rows.map(
        (d) => html`<div class="day" role="listitem">
          <span class="dn">${d.today ? this._t('today') : weekdayShort(d.time, lang, zone)}</span>${this._icon(d.icon, 18, 2)}<span class="sr">${d.condition ? this._word(d.condition) : ''}</span>
          <span class="dp">${formatChance(d.chance, locale)}</span>
          <span class="lo">${d.low !== undefined ? this._deg(d.low, 0) : ''}</span>
          <span class="rng" aria-hidden="true"
            ><b style=${styleMap({ left: `${d.left}%`, width: `${d.width}%` })}></b>${d.dot !== undefined ? html`<s style=${styleMap({ left: `${d.dot}%` })}></s>` : nothing}</span
          >
          <span class="hi">${d.high !== undefined ? this._deg(d.high, 0) : ''}</span>
        </div>`,
      )}
    </div>`;
  }
}
