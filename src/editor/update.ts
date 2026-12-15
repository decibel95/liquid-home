import { html, type TemplateResult } from 'lit';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedUpdateConfig } from '../cards/update/config';
import { LiquidHomeTabbedEditor, type TabDef } from './big';

/** The docs slug of the Controls tab help link (anchor `update.controls`). */
const CONTROLS_SLUG = 'controls';

const TABS: readonly TabDef[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['controls', 'editor.tabControls', CONTROLS_SLUG],
  ['look', 'editor.tabLook', 'look'],
];

/** Update card editor: Setup (entity and name), Controls (ask, back up, skip, hide when up to date) and Look tabs. */
export class LiquidHomeUpdateCardEditor extends LiquidHomeTabbedEditor<NormalizedUpdateConfig> {
  protected readonly _card: CardKey = 'update';

  protected override get _tabs(): readonly TabDef[] {
    return TABS;
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedUpdateConfig) {
    return pruneConfig(c);
  }

  protected _setup(cfg: NormalizedUpdateConfig): unknown {
    return [this._entity(cfg.entity, ['update']), this._name(cfg.name, cfg.entity)];
  }

  protected override _controls(cfg: NormalizedUpdateConfig): TemplateResult {
    const label = (key: string) => this._t(`update.editor.${key}`);
    return html`<div class="look">
      <div class="lblrow"><span class="lbl">${label('controls')}</span>${this._help(CONTROLS_SLUG, 'update.editor.controls')}</div>
      ${this._switch(label('ask'), cfg.ask, () => this._fire({ ask: !cfg.ask }), label('askHint'))}
      ${this._switch(label('backup'), cfg.backup, () => this._fire({ backup: !cfg.backup }), label('backupHint'))}
      ${this._switch(label('skip'), cfg.skip, () => this._fire({ skip: !cfg.skip }), label('skipHint'))}
      ${this._switch(label('hide'), cfg.hide_up_to_date, () => this._fire({ hide_up_to_date: !cfg.hide_up_to_date }), label('hideHint'))}
    </div>`;
  }
}
