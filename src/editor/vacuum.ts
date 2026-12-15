import { html, nothing, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import type { ActionName } from '@decibel95/liquid-core';
import type { RawConfig, LookConfig } from '../config';
import type { CardKey } from '../const';
import { normalizeConfig, pruneConfig, type NormalizedVacuumConfig, type RobotSize } from '../cards/vacuum/config';
import { fanSpeeds } from '../vacuums/model';
import { LiquidHomeActionEditor, type ActionSpec } from './actions';

type RobotTab = 'setup' | 'controls' | 'actions' | 'look';

/** The tabs: label key and the docs slug of the help link. */
const TABS: readonly (readonly [RobotTab, string, string])[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['controls', 'editor.tabControls', 'controls'],
  ['actions', 'editor.actions', 'actions'],
  ['look', 'editor.tabLook', 'look'],
];

/** The actions the body can run: more-info, a page, a URL or a service call, or none (a vacuum or mower has nothing to toggle). */
const ACTIONS: readonly Exclude<ActionName, 'call-service'>[] = ['more-info', 'navigate', 'url', 'perform-action', 'none'];

/**
 * The editor of the vacuum and the mower card: Setup (entity, name), Controls (the card's own), Actions (tap and hold on
 * the name, core action blocks) and Look. The action blocks stay mounted while another tab is open, so a draft survives.
 */
export abstract class LiquidHomeRobotEditor<C extends RawConfig & { entity: string; name?: string; look?: LookConfig }> extends LiquidHomeActionEditor<C> {
  @state() private _tab: RobotTab = 'setup';
  protected abstract _setup(cfg: C): unknown;
  protected abstract _controls(cfg: C): unknown;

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
}

/** Vacuum card editor: Controls are the size, dock button, fan speed chip and battery. */
export class LiquidHomeVacuumCardEditor extends LiquidHomeRobotEditor<NormalizedVacuumConfig> {
  protected readonly _card: CardKey = 'vacuum';

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedVacuumConfig) {
    return pruneConfig(c as never);
  }

  protected _setup(cfg: NormalizedVacuumConfig): unknown {
    return [this._entity(cfg.entity, ['vacuum']), this._name(cfg.name, cfg.entity)];
  }

  protected _controls(cfg: NormalizedVacuumConfig): TemplateResult {
    const s = cfg.entity ? this.hass?.states[cfg.entity] : undefined;
    // A vacuum that lists no fan speeds cannot show the chip: the switch says so.
    const noFan = !!s && fanSpeeds(s).length === 0;
    return html`<div class="look">
      ${this._seg<RobotSize>(
        this._t('vacuum.editor.size'),
        cfg.size,
        [
          ['compact', this._t('vacuum.editor.sizeCompact')],
          ['default', this._t('vacuum.editor.sizeDefault')],
        ],
        (v) => this._fire({ size: v }),
      )}
      ${this._switch(this._t('vacuum.editor.dock'), cfg.dock, () => this._fire({ dock: !cfg.dock }), this._t('vacuum.editor.dockHint'))}
      ${this._switch(this._t('vacuum.editor.fan'), cfg.fan && !noFan, () => this._fire({ fan: !cfg.fan }), this._t(noFan ? 'vacuum.editor.fanNone' : 'vacuum.editor.fanHint'), noFan)}
      ${this._switch(this._t('vacuum.editor.battery'), cfg.battery, () => this._fire({ battery: !cfg.battery }), this._t('vacuum.editor.batteryHint'))}
      ${this._picker('entity', cfg.battery_entity, {
        label: this._t('vacuum.editor.batteryEntity'),
        domains: ['sensor'],
        placeholder: this._t('vacuum.editor.batteryEntityPlaceholder'),
        hint: this._t('vacuum.editor.batteryEntityHint'),
        onChange: (id) => this._fire({ battery_entity: id }),
      })}
    </div>`;
  }
}
