import { html, nothing, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import type { ActionName } from '@decibel95/liquid-core';
import type { CardKey } from '../const';
import type { LookConfig, RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedCameraConfig } from '../cards/camera/config';
import type { CameraView } from '../cameras/model';
import { LiquidHomeActionEditor, type ActionSpec } from './actions';

type MediaTab = 'setup' | 'actions' | 'look';

/** The tabs of the camera and picture editors: label key and the docs slug of the help link. */
const TABS: readonly (readonly [MediaTab, string, string])[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['actions', 'editor.actions', 'actions'],
  ['look', 'editor.tabLook', 'look'],
];

/** The actions the image can run: more-info, a page, a URL or a service call, or none (a picture has nothing to toggle). */
const ACTIONS: readonly Exclude<ActionName, 'call-service'>[] = ['more-info', 'navigate', 'url', 'perform-action', 'none'];

/**
 * The editor of the camera and the picture card: Setup (the card's own), Actions (tap and hold on the image, core action
 * blocks) and Look. The action blocks stay mounted while another tab is open, so a draft survives.
 */
export abstract class LiquidHomeMediaEditor<C extends RawConfig & { entity: string; name?: string; look?: LookConfig }> extends LiquidHomeActionEditor<C> {
  @state() private _tab: MediaTab = 'setup';
  protected abstract _setup(cfg: C): unknown;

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
        ${open === 'setup' ? this._setup(cfg) : nothing}
        <div class="look" style=${open === 'actions' ? '' : 'display:none'}>${this._actions()}</div>
        ${open === 'look' ? this._look(cfg.look) : nothing}
      </div>
    `;
  }
}

/** Camera card editor: Setup (entity, name, view and the name row), Actions and Look tabs. */
export class LiquidHomeCameraCardEditor extends LiquidHomeMediaEditor<NormalizedCameraConfig> {
  protected readonly _card: CardKey = 'camera';

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedCameraConfig) {
    return pruneConfig(c as never);
  }

  protected _setup(cfg: NormalizedCameraConfig): unknown {
    const views: readonly (readonly [CameraView, string])[] = [
      ['live', this._t('camera.editor.viewLive')],
      ['snapshot', this._t('camera.editor.viewSnapshot')],
    ];
    return [
      this._entity(cfg.entity, ['camera']),
      this._name(cfg.name, cfg.entity),
      this._seg(this._t('camera.editor.view'), cfg.view, views, (view) => this._fire({ view })),
      html`<span class="hint">${this._t('camera.editor.viewHint')}</span>`,
      this._switch(this._t('camera.editor.showName'), cfg.show_name, () => this._fire({ show_name: !cfg.show_name }), this._t('camera.editor.showNameHint')),
    ];
  }
}
