import { html, nothing, type TemplateResult } from 'lit';
import { defaultConfig, normalizeTileConfig, type LiquidClimateConfig, type TapAction, type TileConfig } from '../climate/config';
import { domainOf } from '../climate/domain';
import { fanModesOf } from '../climate/ui/fan-row';
import { fanFields } from './climate-fan-fields';
import { migrateConfig } from '../migrate';
import { LiquidClimateCardEditor } from './climate-dial';
import { TAGS } from '../const';

/** Tile editor: the dial editor's setup, write delay and look, plus what a tap does. */
export class LiquidClimateTileEditor extends LiquidClimateCardEditor {
  protected override _card = 'tile';

  /** Fan modes switch and labels: climate entities only; the switch needs an entity that offers fan modes. */
  private _fanFields(cfg: TileConfig) {
    if (domainOf(cfg.entity) !== 'climate') return nothing;
    const a = this.hass?.states[cfg.entity]?.attributes;
    return fanFields({
      t: (k, v) => this._t(k, v),
      seg: (label, opts, current, pick) => this._seg(label, opts, current, pick),
      show: cfg.show_fan_modes,
      labels: cfg.fan_labels,
      supported: fanModesOf(a?.supported_features, a?.fan_modes).length > 0,
      set: (patch) => this._fire((c) => ({ ...c, ...patch }) as LiquidClimateConfig),
    });
  }

  override setConfig(raw: Record<string, unknown>): void {
    const migrated = migrateConfig(raw ?? {});
    this._config = normalizeTileConfig(migrated);
    this._keepUnknown(migrated, this._config);
  }

  protected override _defaults(entity: string): Record<string, unknown> {
    return { ...defaultConfig(entity), type: 'custom:liquid-climate-tile', tap_action: 'sheet', show_fan_modes: false, fan_labels: 'auto' };
  }

  protected override render(): TemplateResult {
    const cfg = this._config as TileConfig | undefined;
    if (!cfg || !this.hass) return html``;
    return html`
      <div class="body">
        ${this._head('entity', 'editor.tabSetup')}
        ${this._setup(cfg)}
        ${this._seg<TapAction>(
          this._t('editor.tapOnName'),
          [
            ['sheet', this._t('editor.tapDial')],
            ['more-info', this._t('editor.tapMoreInfo')],
            ['none', this._t('editor.tapNothing')],
          ],
          cfg.tap_action,
          (v) => this._fire((c) => ({ ...c, tap_action: v }) as LiquidClimateConfig),
          this._help('tap-action', 'editor.tapOnName'),
        )}
        ${this._head('sensors', 'editor.tabSensors')}
        <span class="hint">${this._t('editor.tileSensorsHint')}</span>
        ${this._sensors(this._sensorSource(cfg), this._setSensor, this._registryOf)}
        ${this._head('controls', 'editor.tabControls')}
        <span class="hint">${this._t('editor.tileControlsHint')}</span>
        ${domainOf(cfg.entity) === 'climate' ? this._modesToggles(this._capsOf(cfg.entity, cfg), cfg.controls, this._setControls) : nothing}
        ${this._fanFields(cfg)}
        ${this._historySwitch(cfg)}
        ${this._writeDelay(cfg)}
        ${this._statusRows(cfg)}
        ${this._head('look', 'editor.tabLook')}
        ${this._look(cfg)}
      </div>
      ${this._footer()}
    `;
  }
}

// Guarded: Liquid Climate's own bundle (or a second copy of this one) may have defined it first.
if (!customElements.get(TAGS.climateTileEditor)) customElements.define(TAGS.climateTileEditor, LiquidClimateTileEditor);

declare global {
  interface HTMLElementTagNameMap {
    'liquid-climate-tile-editor': LiquidClimateTileEditor;
  }
}
