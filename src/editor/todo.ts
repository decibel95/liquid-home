import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedTodoConfig } from '../cards/todo/config';
import type { TodoCompleted } from '../todos/model';
import { LiquidHomeTabbedEditor, type TabDef } from './big';

/** Setup (list, name, completed, add field, due dates) and Look. */
const TABS: readonly TabDef[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['look', 'editor.tabLook', 'look'],
];

/** To-do card editor: Setup (entity, name, Completed, add field and due dates) and Look tabs. */
export class LiquidHomeTodoCardEditor extends LiquidHomeTabbedEditor<NormalizedTodoConfig> {
  protected readonly _card: CardKey = 'todo';

  protected override get _tabs(): readonly TabDef[] {
    return TABS;
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedTodoConfig) {
    return pruneConfig(c as never);
  }

  protected _setup(cfg: NormalizedTodoConfig): unknown {
    const completed: readonly (readonly [TodoCompleted, string])[] = [
      ['collapsed', this._t('todo.editor.completedCollapsed')],
      ['hidden', this._t('todo.editor.completedHidden')],
    ];
    return [
      this._entity(cfg.entity, ['todo']),
      this._name(cfg.name, cfg.entity),
      this._seg(this._t('todo.editor.completed'), cfg.completed, completed, (value) => this._fire({ completed: value })),
      this._switch(this._t('todo.editor.showAdd'), cfg.show_add, () => this._fire({ show_add: !cfg.show_add }), this._t('todo.editor.showAddHint')),
      this._switch(this._t('todo.editor.showDue'), cfg.show_due, () => this._fire({ show_due: !cfg.show_due }), this._t('todo.editor.showDueHint')),
    ];
  }
}
