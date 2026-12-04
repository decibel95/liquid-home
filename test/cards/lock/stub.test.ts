// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import { defaultConfig, normalizeConfig, pruneConfig } from '../../../src/cards/lock';
import { LiquidHomeLockCard } from '../../../src/cards/lock';

describe('lock card scaffold (H0)', () => {
  it('registers the tag and has no code option', () => {
    expect(customElements.get(TAGS.lock)).toBe(LiquidHomeLockCard);
    expect(Object.keys(defaultConfig)).toEqual(['type', 'entity', 'look', 'config_version']);
  });

  it('rejects a non lock entity and keeps a lock', () => {
    const card = new LiquidHomeLockCard();
    expect(() => card.setConfig({ entity: 'light.a' })).toThrow(/lock entity/);
    expect(() => card.setConfig({ entity: 'lock.front_door' })).not.toThrow();
  });

  it('normalises and prunes to the defaults', () => {
    const cfg = normalizeConfig({ entity: 'lock.front_door' });
    expect(cfg).toMatchObject({ type: CARD_TYPES.lock, entity: 'lock.front_door', config_version: 1 });
    expect(pruneConfig(cfg)).toEqual({ type: CARD_TYPES.lock, entity: 'lock.front_door', config_version: 1 });
    expect(migrateConfig({ type: CARD_TYPES.lock, entity: 'lock.a' }).config_version).toBe(1);
  });

  it('sizes itself as CARD_GRID.lock', () => {
    expect(new LiquidHomeLockCard().getGridOptions()).toEqual({ columns: 12, rows: 'auto', min_columns: 6 });
  });
});
