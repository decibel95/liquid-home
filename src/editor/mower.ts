import { html, type TemplateResult } from 'lit';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedMowerConfig } from '../cards/mower/config';
import type { RobotSize } from '../cards/vacuum/config';
import { LiquidHomeRobotEditor } from './vacuum';

/** Mower card editor: Controls are the size, dock button and battery. */
export class LiquidHomeMowerCardEditor extends LiquidHomeRobotEditor<NormalizedMowerConfig> {
  protected readonly _card: CardKey = 'mower';

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedMowerConfig) {
    return pruneConfig(c as never);
  }

  protected _setup(cfg: NormalizedMowerConfig): unknown {
    return [this._entity(cfg.entity, ['lawn_mower']), this._name(cfg.name, cfg.entity)];
  }

  protected _controls(cfg: NormalizedMowerConfig): TemplateResult {
    return html`<div class="look">
      ${this._seg<RobotSize>(
        this._t('mower.editor.size'),
        cfg.size,
        [
          ['compact', this._t('mower.editor.sizeCompact')],
          ['default', this._t('mower.editor.sizeDefault')],
        ],
        (v) => this._fire({ size: v }),
      )}
      ${this._switch(this._t('mower.editor.dock'), cfg.dock, () => this._fire({ dock: !cfg.dock }), this._t('mower.editor.dockHint'))}
      ${this._switch(this._t('mower.editor.battery'), cfg.battery, () => this._fire({ battery: !cfg.battery }), this._t('mower.editor.batteryHint'))}
      ${this._picker('entity', cfg.battery_entity, {
        label: this._t('mower.editor.batteryEntity'),
        domains: ['sensor'],
        placeholder: this._t('mower.editor.batteryEntityPlaceholder'),
        hint: this._t('mower.editor.batteryEntityHint'),
        onChange: (id) => this._fire({ battery_entity: id }),
      })}
    </div>`;
  }
}
