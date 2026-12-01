import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedSensorConfig } from '../cards/sensor/config';
import { LiquidHomeTabbedEditor, type TabDef } from './big';

/** Setup and Look; no Controls tab (plan 2.11.2). */
const TABS: readonly TabDef[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['look', 'editor.tabLook', 'look'],
];

/**
 * Sensor card editor (plan 2.11.2): Setup (a sensor or binary sensor, name, hours to show and the thresholds list) and
 * Look tabs. Hours and thresholds are for sensors: a binary sensor draws no line and takes its colour from its class
 * (P4-CHO-32), so they are not offered for one (a value already in the config is kept).
 */
export class LiquidHomeSensorCardEditor extends LiquidHomeTabbedEditor<NormalizedSensorConfig> {
  protected readonly _card: CardKey = 'sensor';

  protected override get _tabs(): readonly TabDef[] {
    return TABS;
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedSensorConfig) {
    return pruneConfig(c);
  }

  protected _setup(cfg: NormalizedSensorConfig): unknown {
    const binary = cfg.entity.startsWith('binary_sensor.');
    return [
      this._entity(cfg.entity, ['sensor', 'binary_sensor']),
      this._name(cfg.name, cfg.entity),
      ...(binary ? [] : [this._hours(cfg.hours_to_show), this._thresholds(cfg.thresholds, cfg.entity)]),
    ];
  }
}
