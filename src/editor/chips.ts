import { html, svg } from 'lit';
import { ICONS } from '@decibel95/liquid-core';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { chipEntity, normalizeConfig, pruneConfig, type ChipItem, type NormalizedChipsConfig } from '../cards/chips/config';
import { LiquidHomeTabbedEditor, type TabDef } from './big';

/** Setup and Look. */
const TABS: readonly TabDef[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['look', 'editor.tabLook', 'look'],
];

const icon = (path: string) => svg`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${path}></path></svg>`;
const ROW = 'display:flex;align-items:center;gap:4px';
const BTN =
  'display:flex;align-items:center;justify-content:center;width:44px;min-height:44px;padding:0;border:none;background:none;color:var(--secondary-text-color);cursor:pointer';

/** One list the editor draws: its label and hint, the items, the picker's domains, and how a changed list is written. */
export interface ItemList {
  /** The key of the list in the config (`entities`, `figures`, `badges`): names the group and the focus targets. */
  key: string;
  label: string;
  addLabel: string;
  hint?: string;
  items: readonly ChipItem[];
  /** The entity domains the picker offers; empty offers every domain. */
  domains: readonly string[];
  onChange: (items: ChipItem[]) => void;
}

/**
 * A tabbed editor with an entity list: each row has its name, up, down and remove, below it the picker that adds one. A
 * chip that is a badge config (an object) keeps all its options when it moves, and says they are set in YAML.
 */
export abstract class LiquidHomeListEditor<C extends RawConfig & { look?: import('../config').LookConfig }> extends LiquidHomeTabbedEditor<C> {
  protected _itemList(list: ItemList): unknown[] {
    const { items } = list;
    const move = (i: number, d: -1 | 1) => {
      const next = [...items];
      const [it] = next.splice(i, 1);
      next.splice(i + d, 0, it!);
      list.onChange(next);
    };
    const exclude = items.map(chipEntity);
    return [
      html`<div class="field" role="group" aria-label=${list.label} data-list=${list.key}>
        <span class="lbl">${list.label}</span>
        ${items.map((item, i) => {
          const id = chipEntity(item);
          const name = this._friendly(id);
          return html`<div class="lblrow" style=${ROW} data-row>
            <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${name}${typeof item === 'string' ? '' : html` <span class="hint">${this._t('chips.editor.yamlOptions')}</span>`}</span>
            <button type="button" data-up style=${BTN} ?disabled=${i === 0} aria-label=${this._t('editor.moveUp', { name })} @click=${() => move(i, -1)}>${icon(ICONS.chevronUp)}</button>
            <button type="button" data-down style=${BTN} ?disabled=${i === items.length - 1} aria-label=${this._t('editor.moveDown', { name })} @click=${() => move(i, 1)}>${icon(ICONS.chevronDown)}</button>
            <button type="button" data-remove style=${BTN} aria-label=${this._t('chips.editor.removeN', { name })} @click=${() => list.onChange(items.filter((_, j) => j !== i))}>${icon(ICONS.close)}</button>
          </div>`;
        })}
      </div>`,
      this._picker('entity', undefined, {
        label: list.addLabel,
        domains: list.domains,
        exclude,
        hint: list.hint,
        onChange: (id) => {
          if (id) list.onChange([...items, id]);
        },
      }),
    ];
  }
}

/** Chips card editor: Setup (the badges list: add, reorder, remove) and Look tabs. */
export class LiquidHomeChipsCardEditor extends LiquidHomeListEditor<NormalizedChipsConfig> {
  protected readonly _card: CardKey = 'chips';

  protected override get _tabs(): readonly TabDef[] {
    return TABS;
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedChipsConfig) {
    return pruneConfig(c as never);
  }

  protected _setup(cfg: NormalizedChipsConfig): unknown {
    return this._itemList({
      key: 'entities',
      label: this._t('chips.editor.entities'),
      addLabel: this._t('chips.editor.addEntity'),
      hint: this._t('chips.editor.hint'),
      items: cfg.entities,
      domains: [],
      onChange: (entities) => this._fire({ entities }),
    });
  }
}
