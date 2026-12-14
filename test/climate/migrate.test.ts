import { describe, expect, it } from 'vitest';
import { CONFIG_VERSION, defaultConfig, normalizeConfig } from '../../src/climate/config';
import { CARD_TYPES } from '../../src/const';
import { migrateConfig } from '../../src/migrate';
import { STEPS as BADGE } from '../../src/cards/climate-badge/migrate';
import { STEPS as CLUSTER } from '../../src/cards/climate-cluster/migrate';
import { STEPS as DIAL } from '../../src/cards/climate-dial/migrate';
import { STEPS as TILE } from '../../src/cards/climate-tile/migrate';

const CARDS = [
  { name: 'dial', type: CARD_TYPES.climateDial, steps: DIAL },
  { name: 'tile', type: CARD_TYPES.climateTile, steps: TILE },
  { name: 'badge', type: CARD_TYPES.climateBadge, steps: BADGE },
  { name: 'cluster', type: CARD_TYPES.climateCluster, steps: CLUSTER },
];

describe.each(CARDS)('climate $name migration', ({ type, steps }) => {
  it('has one step, from version 0, that only stamps version 1 and keeps every other key', () => {
    expect(Object.keys(steps)).toEqual(['0']);
    const input = { type, entity: 'climate.a', name: 'A', look: { glass: 'dark' } };
    const out = steps[0]!(input);
    expect(out).toEqual({ ...input, config_version: 1 });
    expect(input).not.toHaveProperty('config_version');
  });

  it('migrateConfig stamps a version-less config and keeps the other keys', () => {
    expect(migrateConfig({ type, entity: 'climate.a', write_hold: 5 })).toEqual({ type, entity: 'climate.a', write_hold: 5, config_version: 1 });
  });

  it('leaves a current config as it is', () => {
    const cfg = { type, entity: 'climate.a', config_version: 1 };
    expect(migrateConfig(cfg)).toEqual(cfg);
  });

  it('never keeps a code key', () => {
    expect(migrateConfig({ type, entity: 'climate.a', code: '1234' })).toEqual({ type, entity: 'climate.a', config_version: 1 });
  });
});

describe('config migration', () => {
  it('stamps unversioned configs with the current version', () => {
    const out = migrateConfig({ type: 'custom:liquid-climate-card', entity: 'climate.x' });
    expect(out.config_version).toBe(CONFIG_VERSION);
    expect(out.entity).toBe('climate.x');
  });

  it('leaves current configs untouched', () => {
    const cfg = { entity: 'climate.x', config_version: CONFIG_VERSION, write_delay: 3 };
    expect(migrateConfig(cfg)).toEqual(cfg);
  });

  it('does not downgrade configs from the future', () => {
    expect(migrateConfig({ entity: 'climate.x', config_version: 99 }).config_version).toBe(99);
  });

  it("Liquid Home's BY_TYPE gives each climate type Liquid Climate's steps: an unversioned config is stamped, nothing else", () => {
    for (const type of ['custom:liquid-climate-card', 'custom:liquid-climate-tile', 'custom:liquid-climate-badge', 'custom:liquid-climate-cluster']) {
      const raw = { type, entity: 'climate.x', look: { blur: 8 } };
      expect(migrateConfig(raw), type).toEqual({ ...raw, config_version: 1 });
    }
  });

  it('does not mutate its input', () => {
    const input = { entity: 'climate.x' };
    migrateConfig(input);
    expect(input).toEqual({ entity: 'climate.x' });
  });
});

describe('config normalisation', () => {
  it('fills defaults for a minimal config', () => {
    const cfg = normalizeConfig(migrateConfig({ entity: 'climate.x' }));
    expect(cfg).toEqual(defaultConfig('climate.x'));
  });

  it('keeps user overrides and merges nested defaults', () => {
    const cfg = normalizeConfig({
      entity: 'climate.x',
      sensors: { humidity: false, outdoor: 'sensor.out' },
      look: { tint: 0.2 },
      write_delay: 0,
      status_entities: [{ entity: 'input_text.a', name: 'A' }, { bad: true }],
    });
    expect(cfg.sensors).toMatchObject({ humidity: false, outdoor: 'sensor.out', energy: 'auto' });
    expect(cfg.look).toEqual({ glass: 'theme', tint: 0.2, blur: 30, motion: 'rich' });
    expect(cfg.write_delay).toBe(0);
    expect(cfg.status_entities).toEqual([{ entity: 'input_text.a', name: 'A' }]);
  });

  it('rejects a negative write delay', () => {
    expect(normalizeConfig({ entity: 'climate.x', write_delay: -1 }).write_delay).toBe(1.5);
  });
});
