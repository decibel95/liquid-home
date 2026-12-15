import { describe, expect, it, vi } from 'vitest';
import { CARD_TYPES, CONFIG_VERSION } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import { STEPS } from '../../../src/cards/valve/migrate';
import { defaultConfig, isValveEntity, normalizeConfig, pruneConfig } from '../../../src/cards/valve/config';

describe('valve config', () => {
  it('has the documented defaults', () => {
    expect(defaultConfig).toEqual({
      type: CARD_TYPES.valve,
      entity: '',
      size: 'default',
      controls: 'auto',
      stop: true,
      look: { glass: 'theme', blur: 30, motion: 'rich' },
      config_version: 1,
    });
  });

  it('accepts valve.* entity ids only', () => {
    expect(isValveEntity('valve.back_garden')).toBe(true);
    expect(isValveEntity('valve.a1')).toBe(true);
    expect(isValveEntity('light.a')).toBe(false);
    expect(isValveEntity('valve.')).toBe(false);
    expect(isValveEntity('valve.Upper')).toBe(false);
    expect(isValveEntity('xvalve.a')).toBe(false);
    expect(isValveEntity('valve.a.b')).toBe(false);
    expect(isValveEntity(5)).toBe(false);
    expect(isValveEntity(undefined)).toBe(false);
  });

  it('fills every default and stamps the version', () => {
    const cfg = normalizeConfig({ entity: 'valve.a' });
    expect(cfg).toMatchObject({ type: CARD_TYPES.valve, entity: 'valve.a', size: 'default', controls: 'auto', stop: true, config_version: CONFIG_VERSION });
    expect(cfg.icon).toBeUndefined();
    expect(cfg.name).toBeUndefined();
    expect(cfg.look).toEqual({ glass: 'theme', blur: 30, motion: 'rich' });
  });

  it('keeps valid options', () => {
    const cfg = normalizeConfig({ entity: 'valve.a', name: 'Gas', size: 'compact', controls: 'position', stop: false, icon: 'gauge', look: { glass: 'dark', blur: 12, motion: 'minimal' } });
    expect(cfg).toMatchObject({ name: 'Gas', size: 'compact', controls: 'position', stop: false, icon: 'gauge', look: { glass: 'dark', blur: 12, motion: 'minimal' } });
    for (const controls of ['auto', 'pair', 'position']) expect(normalizeConfig({ entity: 'valve.a', controls }).controls).toBe(controls);
    for (const icon of ['drop', 'gauge']) expect(normalizeConfig({ entity: 'valve.a', icon }).icon).toBe(icon);
    for (const size of ['default', 'compact']) expect(normalizeConfig({ entity: 'valve.a', size }).size).toBe(size);
  });

  it('falls back to the default for values outside their set', () => {
    const cfg = normalizeConfig({ entity: 'valve.a', size: 'huge', controls: 'slider', stop: 'yes', icon: 'tap', look: { glass: 'red', blur: -1, motion: 'wild' } });
    expect(cfg).toMatchObject({ size: 'default', controls: 'auto', stop: true, look: { glass: 'theme', blur: 30, motion: 'rich' } });
    expect(cfg.icon).toBeUndefined();
  });

  it('reads a blur given as a numeric string and drops other blurs', () => {
    expect(normalizeConfig({ entity: 'valve.a', look: { blur: '12' } }).look.blur).toBe(12);
    expect(normalizeConfig({ entity: 'valve.a', look: { blur: 'x' } }).look.blur).toBe(30);
    expect(normalizeConfig({ entity: 'valve.a', look: { blur: 0 } }).look.blur).toBe(0);
  });

  it('empties a name that is blank and an entity that is not a valve', () => {
    expect(normalizeConfig({ entity: 'valve.a', name: '   ' }).name).toBeUndefined();
    expect(normalizeConfig({ entity: 'light.a' }).entity).toBe('');
    expect(normalizeConfig({}).entity).toBe('');
  });

  it('keeps unknown keys and a given config_version', () => {
    expect(normalizeConfig({ entity: 'valve.a', grid_options: { columns: 6 } })).toMatchObject({ grid_options: { columns: 6 } });
    expect(normalizeConfig({ entity: 'valve.a', config_version: 1 }).config_version).toBe(1);
  });

  it('prunes what equals the default and keeps type, entity and version', () => {
    expect(pruneConfig(normalizeConfig({ entity: 'valve.a' }))).toEqual({ type: CARD_TYPES.valve, entity: 'valve.a', config_version: 1 });
    expect(pruneConfig(normalizeConfig({ entity: 'valve.a', size: 'compact', controls: 'pair', stop: false, icon: 'drop', look: { glass: 'light' } }))).toEqual({
      type: CARD_TYPES.valve,
      entity: 'valve.a',
      size: 'compact',
      controls: 'pair',
      stop: false,
      icon: 'drop',
      look: { glass: 'light' },
      config_version: 1,
    });
  });

  it('is stable: normalize of a pruned config is the same config', () => {
    const cfg = normalizeConfig({ entity: 'valve.a', size: 'compact', stop: false, look: { blur: 10 } });
    expect(normalizeConfig(pruneConfig(cfg))).toEqual(cfg);
  });
});

describe('valve migrate', () => {
  it('stamps a config without a version as version 1, changing nothing else', () => {
    expect(STEPS[0]({ type: CARD_TYPES.valve, entity: 'valve.a', size: 'compact' })).toEqual({ type: CARD_TYPES.valve, entity: 'valve.a', size: 'compact', config_version: 1 });
    expect(migrateConfig({ type: CARD_TYPES.valve, entity: 'valve.a' })).toMatchObject({ entity: 'valve.a', config_version: 1 });
  });

  it('leaves a version 1 config as it is', () => {
    const cfg = { type: CARD_TYPES.valve, entity: 'valve.a', controls: 'pair', config_version: 1 };
    expect(migrateConfig(cfg)).toEqual(cfg);
  });

  it('drops a code key with the shared warning, as every card', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(migrateConfig({ type: CARD_TYPES.valve, entity: 'valve.a', code: '1234' })).not.toHaveProperty('code');
    warn.mockRestore();
  });
});

describe('valve tap_action and hold_action', () => {
  it('are absent by default and not part of the defaults', () => {
    const cfg = normalizeConfig({ entity: 'valve.a' });
    expect(cfg).not.toHaveProperty('tap_action');
    expect(cfg).not.toHaveProperty('hold_action');
    expect(Object.keys(defaultConfig)).not.toContain('tap_action');
  });
  it('are kept when they are actions, and dropped when they are not', () => {
    expect(normalizeConfig({ entity: 'valve.a', tap_action: 'none', hold_action: { action: 'url', url_path: 'https://x.test' } })).toMatchObject({ tap_action: 'none', hold_action: { action: 'url', url_path: 'https://x.test' } });
    const odd = normalizeConfig({ entity: 'valve.a', tap_action: 'fly', hold_action: 5 });
    expect(odd).not.toHaveProperty('tap_action');
    expect(odd).not.toHaveProperty('hold_action');
  });
  it('survive a prune and a second normalize', () => {
    const cfg = normalizeConfig({ entity: 'valve.a', tap_action: { action: 'navigate', navigation_path: '/g' }, hold_action: 'more-info' });
    const pruned = pruneConfig(cfg);
    expect(pruned).toMatchObject({ tap_action: { action: 'navigate', navigation_path: '/g' }, hold_action: 'more-info' });
    expect(normalizeConfig(pruned)).toEqual(cfg);
  });
});
