import { html, nothing, type TemplateResult } from 'lit';
import { normalizeAction, type ActionName } from '@decibel95/liquid-core';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedBadgeConfig } from '../cards/badge/config';
import { tileDomain } from '../cards/tile/text';
import { domainOf, hasSheetCard } from '../cards/tile/config';
import { LiquidHomeActionEditor, type ActionSpec } from './actions';
import { ENTITY_DOMAINS } from './base';

/**
 * Badge editor: entity and name, icon only, the Tap, Hold and Double tap action editors (D-29: one target, tap defaults
 * to more-info, hold and double tap to none, never a toggle by default) and the look, as the Liquid Climate badge
 * editor. A sensor badge also takes thresholds (its tint bands, passed on to the sensor card in its sheet).
 */
export class LiquidHomeBadgeEditor extends LiquidHomeActionEditor<NormalizedBadgeConfig> {
  protected readonly _card: CardKey = 'badge';

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedBadgeConfig) {
    return pruneConfig(c);
  }

  /** A sensor or alarm panel is never toggled: a toggle action of the old entity goes, as in the tile editor. */
  protected override _dropForeign(raw: RawConfig, oldEntity: string): RawConfig {
    const out = super._dropForeign(raw, oldEntity);
    const domain = tileDomain(out.entity);
    if (domain !== 'sensor' && domain !== 'alarm') return out;
    const next: RawConfig = { ...out };
    for (const k of ['tap_action', 'hold_action', 'double_tap_action']) if (normalizeAction(next[k])?.action === 'toggle') delete next[k];
    return next;
  }

  private _actions(cfg: NormalizedBadgeConfig): unknown[] {
    const domain = domainOf(cfg);
    const options = [
      'more-info',
      hasSheetCard(domain) ? 'sheet' : undefined,
      domain !== 'sensor' && domain !== 'alarm' ? 'toggle' : undefined,
      'navigate',
      'url',
      'perform-action',
      'none',
    ].filter((a) => a !== undefined) as ActionSpec['options'];
    // The badge has one docs section for its actions (badge-tap-action).
    const specs: ActionSpec[] = [
      { key: 'tap_action', label: 'editor.tap', help: 'tap-action', options, fallback: 'more-info' as ActionName },
      { key: 'hold_action', label: 'editor.hold', help: 'tap-action', options, fallback: 'none' },
      { key: 'double_tap_action', label: 'editor.doubleTap', help: 'tap-action', options, fallback: 'none' },
    ];
    return specs.map((s) => this._actionField(s));
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html``;
    return html`<div class="body">
      ${this._head('entity', 'editor.tabSetup')} ${this._entity(cfg.entity, ENTITY_DOMAINS)} ${this._name(cfg.name, cfg.entity)}
      ${this._switch(this._t('editor.iconOnly'), cfg.icon_only === true, () => this._fire((c) => ({ ...c, icon_only: !c.icon_only })))}
      ${cfg.entity.startsWith('sensor.') ? this._thresholds(cfg.thresholds, cfg.entity) : nothing}
      <div class="lblrow"><span class="lbl">${this._t('editor.actions')}</span></div>
      ${this._actions(cfg)} ${this._head('look', 'editor.tabLook')} ${this._look(cfg.look)}
    </div>`;
  }
}
