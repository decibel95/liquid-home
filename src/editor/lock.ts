import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedLockConfig } from '../cards/lock/config';
import { LiquidHomeTabbedEditor, type TabDef } from './big';

/** Setup and Look; the lock card has no Controls tab (plan 2.11). */
const TABS: readonly TabDef[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['look', 'editor.tabLook', 'look'],
];

/** Lock card editor (plan 2.11): Setup (a lock entity, name) and Look tabs. No code option exists (plan 2.15). */
export class LiquidHomeLockCardEditor extends LiquidHomeTabbedEditor<NormalizedLockConfig> {
  protected readonly _card: CardKey = 'lock';

  protected override get _tabs(): readonly TabDef[] {
    return TABS;
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedLockConfig) {
    return pruneConfig(c);
  }

  protected _setup(cfg: NormalizedLockConfig): unknown {
    return [this._entity(cfg.entity, ['lock']), this._name(cfg.name, cfg.entity)];
  }
}
