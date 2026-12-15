import { html, nothing, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import type { ActionValue } from '@decibel95/liquid-core';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedWeatherConfig } from '../cards/weather/config';
import type { WeatherView } from '../weather/model';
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

const HOURS = [0, 6, 12] as const;
const DAYS = [3, 5, 7] as const;

/**
 * Weather card editor (gate 2 prototype): Setup (weather entity, name, the rain sensor, the temperature sensor, the
 * sun entity), Display (clock, date, the forecast shown, hours, days), Actions (tap and hold) and Look. Every option has a field.
 */
export class LiquidHomeWeatherCardEditor extends LiquidHomeTabbedEditor<NormalizedWeatherConfig> {
  protected readonly _card: CardKey = 'weather';
  @state() private _open: WeatherTab = 'setup';

  constructor() {
    super();
    // As the tile and badge editors: the action block is defined when the first editor with one is made.
    if (!customElements.get(ACTION_EDITOR_TAG)) customElements.define(ACTION_EDITOR_TAG, LiquidHomeActionBlock);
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
  private _optional(key: 'precipitation_entity' | 'temperature_entity' | 'sun_entity', value: string | undefined, label: string, hint: string, domains: readonly string[]) {
    return this._picker('entity', value, {
      label,
      hint,
      domains,
      onChange: (id) => this._fire({ [key]: id } as Partial<NormalizedWeatherConfig>),
    });
  }

  protected _setup(cfg: NormalizedWeatherConfig): unknown {
    return [
      this._entity(cfg.entity, ['weather']),
      this._name(cfg.name, cfg.entity),
      html`<div class="lblrow"><span class="lbl">${this._w('rain')}</span>${this._help('rain', 'weather.editor.rain')}</div>`,
      this._optional('precipitation_entity', cfg.precipitation_entity, this._t('editor.entity'), this._w('rainHint'), ['sensor']),
      this._optional('temperature_entity', cfg.temperature_entity, this._w('temperature'), this._w('temperatureHint'), ['sensor']),
      this._optional('sun_entity', cfg.sun_entity, this._w('sun'), this._w('sunHint'), ['sun']),
    ];
  }

  private _display(cfg: NormalizedWeatherConfig): TemplateResult {
    const views: readonly (readonly [WeatherView, string])[] = [
      ['both', this._w('viewBoth')],
      ['hourly', this._w('viewHourly')],
      ['daily', this._w('viewDaily')],
    ];
    const hours = HOURS.map((n) => [String(n), n === 0 ? this._w('hoursOff') : this._w('hoursValue', { n })] as const);
    const days = DAYS.map((n) => [String(n), String(n)] as const);
    return html`<div class="look">
      ${this._switch(this._w('clock'), cfg.show_clock, () => this._fire({ show_clock: !cfg.show_clock }), this._w('clockHint'))}
      ${this._switch(this._w('date'), cfg.show_clock && cfg.show_date, () => this._fire({ show_date: !cfg.show_date }), this._w('dateHint'), !cfg.show_clock)}
      ${this._seg(this._w('view'), cfg.view, views, (view) => this._fire({ view }))}
      ${this._seg(this._w('hours'), String(cfg.forecast_hours), hours, (n) => this._fire({ forecast_hours: Number(n) }))}
      <span class="hint">${this._w('hoursHint')}</span>
      ${this._seg(this._w('days'), String(cfg.forecast_days), days, (n) => this._fire({ forecast_days: Number(n) }))}
      <span class="hint">${this._w('daysHint')}</span>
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
