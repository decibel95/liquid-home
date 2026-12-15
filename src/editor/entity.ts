import { html, nothing, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import type { ActionName } from '@decibel95/liquid-core';
import type { CardKey } from '../const';
import type { LookConfig, RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedEntityConfig } from '../cards/entity/config';
import { entityBehaviour } from '../generic/entity';
import { domainOfId } from '../generic';
import { LiquidHomeActionEditor, type ActionSpec } from './actions';
/** The tabs of the tile frame editors: big.ts' three plus Actions. */
type FrameTab = 'setup' | 'controls' | 'actions' | 'look';
type TabDef = readonly [FrameTab, string, string];

/** The tab row of the tile frame editors (person and entity): Setup, Display and Look, each with the docs link of the open tab. */
export abstract class LiquidHomeFrameEditor<C extends RawConfig & { look?: LookConfig }> extends LiquidHomeActionEditor<C> {
  @state() private _tab: FrameTab = 'setup';
  protected abstract get _tabs(): readonly TabDef[];
  protected abstract _setup(cfg: C): unknown;
  /** The Display tab (id `controls`). */
  /** The actions the blocks offer. */
  protected get _actionOptions(): readonly Exclude<ActionName, 'call-service'>[] {
    return ['more-info', 'navigate', 'url', 'perform-action', 'none'];
  }
  protected abstract _display(cfg: C): unknown;
  /** Whether the tab row has an Actions tab (the blocks then live there and stay mounted). */
  protected get _actionsTab(): boolean {
    return this._tabs.some(([id]) => id === 'actions');
  }

  /** Tap, hold and double tap blocks: HA's more-info by default for the tap, none for the others. */
  protected _actions(options: readonly Exclude<ActionName, 'call-service'>[]): TemplateResult[] {
    const specs: ActionSpec[] = [
      { key: 'tap_action', docs: 'tap-action', options: [...options], fallback: 'more-info' },
      { key: 'hold_action', docs: 'hold-action', options: [...options], fallback: 'none' },
      { key: 'double_tap_action', docs: 'double-tap-action', options: [...options], fallback: 'none' },
    ];
    return specs.map((s) => this._actionField(s));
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
              html`<button role="tab" aria-selected=${open === id ? 'true' : 'false'} class=${open === id ? 'on' : ''} @click=${() => (this._tab = id)}>${this._t(key)}</button>`,
          )}
        </div>
        ${this._help(tab[2], tab[1])}
      </div>
      <div class="body">
        ${open === 'setup' ? this._setup(cfg) : nothing} ${open === 'controls' ? this._display(cfg) : nothing}
        ${this._actionsTab ? html`<div class="look" style=${open === 'actions' ? '' : 'display:none'}>${this._actions(this._actionOptions)}</div>` : nothing}
        ${open === 'look' ? this._look(cfg.look) : nothing}
      </div>
    `;
  }
}

/** Setup, Display and Look. */
const TABS: readonly TabDef[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['controls', 'editor.tabDisplay', 'display'],
  ['actions', 'editor.actions', 'actions'],
  ['look', 'editor.tabLook', 'look'],
];

/** The actions the entity card offers: `toggle` only for a toggle domain, `perform-action` any service. */
const ENTITY_ACTIONS = ['more-info', 'toggle', 'navigate', 'url', 'perform-action', 'none'] as const;

/**
 * Entity card editor: Setup (any entity, name, icon, the read-only behaviour and the tap, hold and double tap blocks),
 * Display (size) and Look.
 */
export class LiquidHomeEntityCardEditor extends LiquidHomeFrameEditor<NormalizedEntityConfig> {
  protected readonly _card: CardKey = 'entity';

  protected override get _tabs(): readonly TabDef[] {
    return TABS;
  }

  protected override get _actionOptions() {
    const toggles = entityBehaviour(domainOfId(this._config?.entity)) === 'toggle';
    return toggles ? ENTITY_ACTIONS : ENTITY_ACTIONS.filter((a) => a !== 'toggle');
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedEntityConfig) {
    return pruneConfig(c as never);
  }

  /** The behaviour line (P7-CHO-5): read only, follows the domain. */
  private _behaviour(entity: string): TemplateResult | typeof nothing {
    if (!entity) return nothing;
    const domain = domainOfId(entity);
    const behaviour = entityBehaviour(domain);
    return html`<div class="field">
      <span class="lbl">${this._t('entity.editor.behaviour')}</span>
      <span data-behaviour=${behaviour}>${this._t(`entity.editor.behaviour_${behaviour}`, { domain })}</span>
      <span class="hint">${this._t('entity.editor.behaviourHint')}</span>
    </div>`;
  }

  protected _setup(cfg: NormalizedEntityConfig): unknown {
    return [
      this._entity(cfg.entity, []),
      this._name(cfg.name, cfg.entity),
      this._picker('icon', cfg.icon, {
        label: this._t('editor.icon'),
        placeholder: this._t('editor.iconHint'),
        onChange: (icon) => this._fire({ icon: icon?.trim() || undefined }),
      }),
      this._behaviour(cfg.entity),
    ];
  }

  protected _display(cfg: NormalizedEntityConfig): unknown {
    return [
      this._seg(
        this._t('editor.size'),
        cfg.size,
        [
          ['compact', this._t('editor.sizeCompact')],
          ['default', this._t('editor.sizeDefault')],
        ] as const,
        (size) => this._fire({ size }),
        this._help('display', 'editor.size'),
      ),
      html`<span class="hint">${this._t('entity.editor.sizeHint')}</span>`,
    ];
  }
}
