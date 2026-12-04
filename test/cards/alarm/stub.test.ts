// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import { defaultConfig, LiquidHomeAlarmCard, normalizeConfig, pruneConfig } from '../../../src/cards/alarm';

describe('alarm card scaffold (H0)', () => {
  it('registers the tag and has no code option', () => {
    expect(customElements.get(TAGS.alarm)).toBe(LiquidHomeAlarmCard);
    expect(Object.keys(defaultConfig)).toEqual(['type', 'entity', 'look', 'config_version']);
  });

  it('rejects a non alarm entity and keeps a panel', () => {
    const card = new LiquidHomeAlarmCard();
    expect(() => card.setConfig({ entity: 'lock.a' })).toThrow(/alarm control panel/);
    expect(() => card.setConfig({ entity: 'alarm_control_panel.security' })).not.toThrow();
  });

  it('keeps only known modes and prunes to the defaults', () => {
    const cfg = normalizeConfig({ entity: 'alarm_control_panel.security', modes: ['armed_home', 'trigger', 'armed_away'] });
    expect(cfg.modes).toEqual(['armed_home', 'armed_away']);
    expect(normalizeConfig({ entity: 'alarm_control_panel.security' }).modes).toBeUndefined();
    expect(pruneConfig(normalizeConfig({ entity: 'alarm_control_panel.security' }))).toEqual({ type: CARD_TYPES.alarm, entity: 'alarm_control_panel.security', config_version: 1 });
    expect(migrateConfig({ type: CARD_TYPES.alarm, entity: 'alarm_control_panel.a' }).config_version).toBe(1);
  });

  it('sizes itself as CARD_GRID.alarm', () => {
    expect(new LiquidHomeAlarmCard().getGridOptions()).toEqual({ columns: 12, rows: 'auto', min_columns: 8 });
  });
});
