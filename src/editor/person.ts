import { html } from 'lit';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedPersonConfig } from '../cards/person/config';
import { LiquidHomeFrameEditor } from './entity';
type TabDef = readonly ['setup' | 'controls' | 'actions' | 'look', string, string];

/** Setup, Display and Look (the prototype's person editor). */
const TABS: readonly TabDef[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['controls', 'editor.tabDisplay', 'display'],
  ['look', 'editor.tabLook', 'look'],
];

/** Person card editor: Setup (person, name, the tap, hold and double tap blocks), Display (size, picture, battery entity) and Look. */
export class LiquidHomePersonCardEditor extends LiquidHomeFrameEditor<NormalizedPersonConfig> {
  protected readonly _card: CardKey = 'person';

  protected override get _tabs(): readonly TabDef[] {
    return TABS;
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedPersonConfig) {
    return pruneConfig(c as never);
  }

  protected _setup(cfg: NormalizedPersonConfig): unknown {
    return [
      this._entity(cfg.entity, ['person']),
      this._name(cfg.name, cfg.entity),
      html`<div class="lblrow"><span class="lbl">${this._t('editor.actions')}</span></div>`,
      ...this._actions(['more-info', 'navigate', 'url', 'perform-action', 'none']),
    ];
  }

  protected _display(cfg: NormalizedPersonConfig): unknown {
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
      this._switch(this._t('person.editor.showPicture'), cfg.show_picture, () => this._fire({ show_picture: !cfg.show_picture }), this._t('person.editor.showPictureHint')),
      this._picker('entity', cfg.battery_entity, {
        label: this._t('person.editor.batteryEntity'),
        domains: ['sensor'],
        hint: this._t('person.editor.batteryHint'),
        placeholder: this._t('editor.chooseEntity'),
        onChange: (id) => this._fire({ battery_entity: id }),
      }),
    ];
  }
}
