import { html, nothing, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import { DISABLED_OPACITY, type ActionValue } from '@decibel95/liquid-core';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { MAX_RAIN_WINDOW, MIN_RAIN_WINDOW, normalizeConfig, pruneConfig, type NormalizedWeatherConfig } from '../cards/weather/config';
import { rainBlock, rainWindow } from '../weather/rain';
import { ACTION_EDITOR_TAG, LiquidHomeActionBlock, type ActionSpec } from './actions';
import { LiquidHomeTabbedEditor } from './big';
import { PICKER_TAGS } from './pickers';

/** The weather editor's tabs, as the gate 2 prototype: Setup, Display, Actions and Look. */
type WeatherTab = 'setup' | 'display' | 'actions' | 'look';
const TABS: readonly (readonly [WeatherTab, string, string])[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['display', 'editor.tabDisplay', 'display'],
  ['actions', 'editor.actions', 'actions'],
  ['look', 'editor.tabLook', 'look'],
];

/** What the conditions can run: more-info, a page, a URL or a service call, or none (no toggle or sheet for a weather entity). */
const ACTIONS: ActionSpec['options'] = ['more-info', 'navigate', 'url', 'perform-action', 'none'];

/** Tap (more-info by default, the Weather board) and hold (none by default) on the conditions. */
const SPECS: readonly ActionSpec[] = [
  { key: 'tap_action', docs: 'tap-action', options: ACTIONS, fallback: 'more-info' },
  { key: 'hold_action', docs: 'hold-action', options: ACTIONS, fallback: 'none' },
];

/** The count buttons of 1.0 next to the switches (W-9 A); any other count works in YAML. */
const HOURS = [3, 6, 12] as const;
const DAYS = [3, 5, 7] as const;

/**
 * Weather card editor (Liquid Home 1.1 Weather board): Setup (weather entity, name, the rain sensor, its optional
 * average sensor and window, the temperature sensor, the sun entity), Display (a switch per part: clock, date, current
 * weather, rain, hours with their count, days with their count), Actions (tap and hold) and Look. Every option has a
 * field.
 */
export class LiquidHomeWeatherCardEditor extends LiquidHomeTabbedEditor<NormalizedWeatherConfig> {
  protected readonly _card: CardKey = 'weather';
  @state() private _open: WeatherTab = 'setup';
  /** Window text that is not a whole number from 5 to 120: shown with the error hint, not saved. */
  @state() private _winRaw?: string;

  constructor() {
    super();
    // As the tile and badge editors: the action block is defined when the first editor with one is made.
    if (!customElements.get(ACTION_EDITOR_TAG)) customElements.define(ACTION_EDITOR_TAG, LiquidHomeActionBlock);
  }

  override setConfig(raw: RawConfig): void {
    super.setConfig(raw);
    this._winRaw = undefined;
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedWeatherConfig) {
    return pruneConfig(c);
  }

  private _w(key: string, vars?: Record<string, string | number>): string {
    return this._t(`weather.editor.${key}`, vars);
  }

  /** An optional sensor picker of one option; clearing it removes the option. */
  private _optional(key: 'rain_entity' | 'rain_rate_entity' | 'temperature_entity' | 'sun_entity', value: string | undefined, label: string, hint: string, domains: readonly string[]) {
    return this._picker('entity', value, {
      label,
      hint,
      domains,
      // The rain sensor decides whether the rain is on: through normalizeConfig, as the part switches.
      onChange: (id) => (key === 'rain_entity' ? this._part({ rain_entity: id }) : this._fire({ [key]: id } as Partial<NormalizedWeatherConfig>)),
    });
  }

  /**
   * What the rain sensor gives, as the prototype's editor reads it: none, bars (a valid 5 minute `forecast`, read by
   * the card's own rainBlock, so editor and card agree: the window is always one hour) or a total (the average sensor
   * and the window apply).
   */
  private _rainSource(cfg: NormalizedWeatherConfig): 'none' | 'bars' | 'total' {
    if (!cfg.rain_entity) return 'none';
    return rainBlock(this.hass?.states[cfg.rain_entity], Date.now()) ? 'bars' : 'total';
  }

  /** A field that applies only to a total: inert and dimmed for bars or without a rain sensor. */
  private _onlyTotal(on: boolean, field: unknown) {
    return on ? field : html`<div data-off inert style=${`opacity:${DISABLED_OPACITY}`}>${field}</div>`;
  }

  /** Window text that was refused is dropped once the window no longer applies (bars, or no rain sensor). */
  protected override willUpdate(): void {
    if (this._winRaw !== undefined && this._config && this._rainSource(this._config) !== 'total') this._winRaw = undefined;
  }

  protected _setup(cfg: NormalizedWeatherConfig): unknown {
    const source = this._rainSource(cfg);
    const total = source === 'total';
    return [
      this._entity(cfg.entity, ['weather']),
      this._name(cfg.name, cfg.entity),
      html`<div class="lblrow"><span class="lbl">${this._w('rain')}</span>${this._help('rain', 'weather.editor.rain')}</div>`,
      this._optional('rain_entity', cfg.rain_entity, this._w('rainEntity'), this._w('rainEntityHint'), ['sensor']),
      this._onlyTotal(total, this._optional('rain_rate_entity', cfg.rain_rate_entity, this._w('rainRate'), this._w('rainRateHint'), ['sensor'])),
      this._window(cfg.rain_window, source),
      source === 'none' ? html`<span class="hint" data-hint="rain-first">${this._w('rainPickFirst')}</span>` : nothing,
      source === 'bars' ? html`<span class="hint" data-hint="rain-bars">${this._w('rainBarsHint')}</span>` : nothing,
      this._optional('temperature_entity', cfg.temperature_entity, this._w('temperature'), this._w('temperatureHint'), ['sensor']),
      this._optional('sun_entity', cfg.sun_entity, this._w('sun'), this._w('sunHint'), ['sun']),
    ];
  }

  /**
   * rain_window: a whole number of minutes, 5 to 120, in a text field (the prototype's field). Other text is not saved:
   * the field keeps it, marked aria-invalid, and the error (naming the window the card still uses) goes into an alert
   * element that is always there, empty while the text is valid, so a screen reader announces each change. Empty is the
   * default (60, which prune does not write). Only a total sensor has a window: for bars or without a rain sensor the
   * field is disabled, for bars with the hint that bars are always one hour.
   */
  private _window(value: number, source: 'none' | 'bars' | 'total'): TemplateResult {
    const bad = this._winRaw !== undefined && source === 'total';
    const hint = source === 'bars' ? this._w('rainWindowBars') : this._w('rainWindowHint');
    // The core input style keeps a disabled field looking active: the whole field is dimmed instead.
    return html`<label class="field" style=${source === 'total' ? nothing : `opacity:${DISABLED_OPACITY}`}>
      <span class="lbl">${this._w('rainWindow', { min: MIN_RAIN_WINDOW, max: MAX_RAIN_WINDOW })}</span>
      <input
        type="text"
        inputmode="numeric"
        data-field="rain_window"
        aria-invalid=${bad ? 'true' : 'false'}
        aria-describedby="rain-window-error rain-window-hint"
        ?disabled=${source !== 'total'}
        .value=${bad ? this._winRaw! : String(value)}
        @change=${(e: Event) => {
          const input = e.target as HTMLInputElement;
          const raw = input.value.trim();
          const n = Number(raw);
          if (raw && !(/^\d+$/.test(raw) && n >= MIN_RAIN_WINDOW && n <= MAX_RAIN_WINDOW)) {
            this._winRaw = raw;
            return;
          }
          this._winRaw = undefined;
          const next = rainWindow(raw ? n : undefined);
          this._fire({ rain_window: next });
          // The saved value again changes no state: show it anyway.
          input.value = String(next);
        }}
      />
      <span class="hint" id="rain-window-error" role="alert" style=${bad ? nothing : 'margin-top:-6px'}>${bad ? this._w('rainWindowInvalid', { min: MIN_RAIN_WINDOW, max: MAX_RAIN_WINDOW, n: value }) : ''}</span>
      <span class="hint" id="rain-window-hint">${hint}</span>
    </label>`;
  }

  /**
   * A part switch: saved through normalizeConfig, so turning the last part off brings the conditions back on in the
   * editor too, as the card shows it (everything off is not a card).
   */
  private _part(patch: Partial<NormalizedWeatherConfig>): void {
    this._fire((c) => this._normalize({ ...this._prune(c), ...patch }));
  }

  /** A part's switch with its count buttons (W-9 A), shown while the part is on. */
  private _counted(
    label: string,
    on: boolean,
    toggle: () => void,
    countLabel: string,
    value: number,
    options: readonly (readonly [string, string])[],
    pick: (n: number) => void,
    hint: string,
  ): TemplateResult {
    return html`${this._switch(label, on, toggle)} ${on ? this._seg(countLabel, String(value), options, (n) => pick(Number(n))) : nothing}
      <span class="hint">${hint}</span>`;
  }

  private _display(cfg: NormalizedWeatherConfig): TemplateResult {
    const hours = HOURS.map((n) => [String(n), this._w('hoursValue', { n })] as const);
    const days = DAYS.map((n) => [String(n), String(n)] as const);
    return html`<div class="look">
      ${this._switch(this._w('clock'), cfg.show_clock, () => this._part({ show_clock: !cfg.show_clock }), this._w('clockHint'))}
      ${this._switch(this._w('date'), cfg.show_clock && cfg.show_date, () => this._fire({ show_date: !cfg.show_date }), this._w('dateHint'), !cfg.show_clock)}
      ${this._switch(this._w('current'), cfg.show_current, () => this._part({ show_current: !cfg.show_current }), this._w('currentHint'))}
      ${!cfg.show_clock && !cfg.show_current ? html`<span class="hint" data-hint="title">${this._w('titleHint')}</span>` : nothing}
      ${this._switch(this._w('showRain'), !!cfg.rain_entity && cfg.show_rain, () => this._part({ show_rain: !cfg.show_rain }), this._w('showRainHint'), !cfg.rain_entity)}
      ${this._counted(
        this._w('hoursShow'),
        cfg.show_hourly,
        () => this._part({ show_hourly: !cfg.show_hourly }),
        this._w('hours'),
        cfg.forecast_hours,
        hours,
        (n) => this._fire({ forecast_hours: n }),
        this._w('hoursHint'),
      )}
      ${this._counted(
        this._w('daysShow'),
        cfg.show_daily,
        () => this._part({ show_daily: !cfg.show_daily }),
        this._w('days'),
        cfg.forecast_days,
        days,
        (n) => this._fire({ forecast_days: n }),
        this._w('daysHint'),
      )}
    </div>`;
  }

  /** The tap and hold blocks (core action editor); they stay mounted while another tab is open, so a draft survives. */
  private _actions(cfg: NormalizedWeatherConfig): TemplateResult[] {
    return SPECS.map(
      (spec) => html`<liquid-home-action-editor
        data-key=${spec.key}
        .hass=${this.hass}
        .t=${this._t}
        .card=${this._card}
        .spec=${spec}
        .value=${(cfg as RawConfig)[spec.key] as ActionValue | undefined}
        .tags=${PICKER_TAGS}
        @value-changed=${(e: CustomEvent<{ value?: ActionValue }>) => {
          e.stopPropagation();
          this._fire({ [spec.key]: e.detail?.value } as RawConfig as Partial<NormalizedWeatherConfig>);
        }}
      ></liquid-home-action-editor>`,
    );
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html``;
    const open = this._open;
    const tab = TABS.find(([id]) => id === open) ?? TABS[0];
    return html`
      <div class="tabrow">
        <div class="tabs" role="tablist" aria-label=${this._t('editor.sections')}>
          ${TABS.map(
            ([id, key]) =>
              html`<button role="tab" aria-selected=${open === id ? 'true' : 'false'} class=${open === id ? 'on' : ''} @click=${() => (this._open = id)}>
                ${this._t(key)}
              </button>`,
          )}
        </div>
        ${this._help(tab[2], tab[1])}
      </div>
      <div class="body">
        ${open === 'setup' ? this._setup(cfg) : nothing} ${open === 'display' ? this._display(cfg) : nothing}
        <div class="look" data-tab="actions" style=${open === 'actions' ? '' : 'display:none'}>${this._actions(cfg)}</div>
        ${open === 'look' ? this._look(cfg.look) : nothing}
      </div>
    `;
  }
}
