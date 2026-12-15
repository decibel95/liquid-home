import { html, nothing, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import type { ActionName } from '@decibel95/liquid-core';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, VALVE_CONTROLS, VALVE_SIZES, type NormalizedValveConfig } from '../cards/valve/config';
import type { ValveControls, ValveGlyph } from '../valves/model';
import { LiquidHomeActionEditor, type ActionSpec } from './actions';

/** The docs slug of the Controls tab help link (anchor `valve.controls`). */
const CONTROLS_SLUG = 'controls';

/** The docs slug of the Actions tab help link (anchor `valve.actions`). */
const ACTIONS_SLUG = 'actions';

type ValveTab = 'setup' | 'controls' | 'actions' | 'look';

/** The tabs: id, label key and the docs slug of the help link (the prototype's Setup, Controls, Actions, Look). */
const TABS: readonly (readonly [ValveTab, string, string])[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['controls', 'editor.tabControls', CONTROLS_SLUG],
  ['actions', 'editor.actions', ACTIONS_SLUG],
  ['look', 'editor.tabLook', 'look'],
];

/** The actions the name can run: a valve has nothing to toggle, so as the vacuum card. */
const ACTIONS: readonly Exclude<ActionName, 'call-service'>[] = ['more-info', 'navigate', 'url', 'perform-action', 'none'];

/** The icon choice: Automatic (absent), or one of the two reused core icons. */
type IconChoice = 'auto' | ValveGlyph;

/**
 * Valve card editor: Setup (entity and name), Controls (size, controls, stop while moving, icon), Actions (tap and hold on
 * the name, core action blocks that stay mounted while another tab is open) and Look.
 */
export class LiquidHomeValveCardEditor extends LiquidHomeActionEditor<NormalizedValveConfig> {
  @state() private _tab: ValveTab = 'setup';
  protected readonly _card: CardKey = 'valve';

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedValveConfig) {
    return pruneConfig(c);
  }

  protected _setup(cfg: NormalizedValveConfig): unknown {
    return [this._entity(cfg.entity, ['valve']), this._name(cfg.name, cfg.entity)];
  }

  protected _actions(): TemplateResult[] {
    const specs: ActionSpec[] = [
      { key: 'tap_action', docs: 'tap-action', options: ACTIONS, fallback: 'more-info' },
      { key: 'hold_action', docs: 'hold-action', options: ACTIONS, fallback: 'none' },
    ];
    return specs.map((s) => this._actionField(s));
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html``;
    const tab = TABS.find(([id]) => id === this._tab) ?? TABS[0];
    const open = tab[0];
    return html`
      <div class="tabrow">
        <div class="tabs" role="tablist" aria-label=${this._t('editor.sections')}>
          ${TABS.map(
            ([id, key]) =>
              html`<button role="tab" aria-selected=${open === id ? 'true' : 'false'} class=${open === id ? 'on' : ''} @click=${() => (this._tab = id)}>
                ${this._t(key)}
              </button>`,
          )}
        </div>
        ${this._help(tab[2], tab[1])}
      </div>
      <div class="body">
        ${open === 'setup' ? this._setup(cfg) : nothing} ${open === 'controls' ? this._controls(cfg) : nothing}
        <div class="look" style=${open === 'actions' ? '' : 'display:none'}>${this._actions()}</div>
        ${open === 'look' ? this._look(cfg.look) : nothing}
      </div>
    `;
  }

  protected _controls(cfg: NormalizedValveConfig): TemplateResult {
    const s = this.hass?.states[cfg.entity];
    // Without a state (no entity chosen yet) nothing is said about what the valve supports.
    const stop = s ? (Number(s.attributes.supported_features) & 8) !== 0 : true;
    const label = (key: string) => this._t(`valve.editor.${key}`);
    const controls: readonly (readonly [ValveControls, string])[] = VALVE_CONTROLS.map((v) => [v, label(v === 'auto' ? 'controlsAuto' : v === 'pair' ? 'controlsPair' : 'controlsPosition')] as const);
    const sizes = VALVE_SIZES.map((v) => [v, label(v === 'default' ? 'sizeDefault' : 'sizeCompact')] as const);
    const icons: readonly (readonly [IconChoice, string])[] = [
      ['auto', label('iconAuto')],
      ['drop', label('iconDrop')],
      ['gauge', label('iconGauge')],
    ];
    return html`<div class="look">
      ${this._seg(label('size'), cfg.size, sizes, (size) => this._fire({ size }), this._help(CONTROLS_SLUG, 'valve.editor.size'))}
      <div class="hint">${label('sizeHint')}</div>
      ${this._seg(label('controls'), cfg.controls, controls, (value) => this._fire({ controls: value }), this._help(CONTROLS_SLUG, 'valve.editor.controls'))}
      <div class="hint">${label('controlsHint')}</div>
      ${this._switch(label('stop'), cfg.stop && stop, () => this._fire({ stop: !cfg.stop }), label('stopHint'), !stop)}
      ${this._seg(label('icon'), cfg.icon ?? 'auto', icons, (v) => this._fire({ icon: v === 'auto' ? undefined : v }))}
      <div class="hint">${label('iconHint')}</div>
    </div>`;
  }
}
