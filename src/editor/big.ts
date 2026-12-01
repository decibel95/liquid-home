import { html, nothing, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import type { LookConfig, RawConfig } from '../config';
import { LiquidHomeEditor, type EntityDomain } from './base';

export type Tab = 'setup' | 'controls' | 'look';
/** A tab: its id, its label key and the docs slug of its help link. */
export type TabDef = readonly [Tab, string, string];

/** The big card tabs: Setup, Controls and Look. */
const BIG_TABS: readonly TabDef[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['controls', 'editor.tabControls', 'controls'],
  ['look', 'editor.tabLook', 'look'],
];

/** What a tabbed editor reads from its card's normalized config. */
type TabbedConfig = RawConfig & { look?: LookConfig };

/**
 * A tabbed editor, as the Liquid Climate dial editor: a tab row with the docs link of the open tab, then that tab's
 * fields. The big cards use Setup, Controls and Look; the sensor and device cards Setup and Look (plan 2.11.2).
 */
export abstract class LiquidHomeTabbedEditor<C extends TabbedConfig> extends LiquidHomeEditor<C> {
  @state() private _tab: Tab = 'setup';
  /** The tabs in order. */
  protected get _tabs(): readonly TabDef[] {
    return BIG_TABS;
  }
  /** The Setup tab. */
  protected abstract _setup(cfg: C): unknown;
  /** The Controls tab (only drawn when the tabs have one). */
  protected _controls(_cfg: C): unknown {
    return nothing;
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html``;
    const tabs = this._tabs;
    const tab = tabs.find(([id]) => id === this._tab) ?? tabs[0];
    const open = tab[0];
    return html`
      <div class="tabrow">
        <div class="tabs" role="tablist" aria-label=${this._t('editor.sections')}>
          ${tabs.map(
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
        ${open === 'look' ? this._look(cfg.look) : nothing}
      </div>
    `;
  }
}

/** What the big card editors read from their card's normalized config. */
type BigConfig = TabbedConfig & { entity: string; name?: string };

/**
 * The editor of a big card (light, cover, fan and media card), as the Liquid Climate dial editor: Setup (entity of the card's
 * domain, name), Controls (the card's own) and Look tabs, each tab with its docs link.
 */
export abstract class LiquidHomeBigCardEditor<C extends BigConfig> extends LiquidHomeTabbedEditor<C> {
  /** The entity domain the card takes (D-20). */
  protected abstract readonly _domain: EntityDomain;
  /** The Controls tab. */
  protected abstract override _controls(cfg: C): TemplateResult;

  protected _setup(cfg: C): unknown {
    return [this._entity(cfg.entity, [this._domain]), this._name(cfg.name, cfg.entity)];
  }
}
