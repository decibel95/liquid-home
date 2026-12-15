import { describe, expect, it, vi } from 'vitest';
import { CARD_TYPES, CONFIG_VERSION } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import { STEPS } from '../../../src/cards/update/migrate';
import { defaultConfig, isUpdateEntity, normalizeConfig, pruneConfig } from '../../../src/cards/update/config';

describe('update config', () => {
  it('has the documented defaults', () => {
    expect(defaultConfig).toEqual({
      type: CARD_TYPES.update,
      entity: '',
      ask: true,
      backup: true,
      skip: true,
      hide_up_to_date: false,
      look: { glass: 'theme', blur: 30, motion: 'rich' },
      config_version: 1,
    });
  });

  it('accepts update.* entity ids only', () => {
    expect(isUpdateEntity('update.home_assistant_core_update')).toBe(true);
    expect(isUpdateEntity('update.a1')).toBe(true);
    expect(isUpdateEntity('valve.a')).toBe(false);
    expect(isUpdateEntity('update.')).toBe(false);
    expect(isUpdateEntity('update.Core')).toBe(false);
    expect(isUpdateEntity('xupdate.a')).toBe(false);
    expect(isUpdateEntity(null)).toBe(false);
  });

  it('fills every default and stamps the version', () => {
    const cfg = normalizeConfig({ entity: 'update.a' });
    expect(cfg).toMatchObject({ type: CARD_TYPES.update, entity: 'update.a', ask: true, backup: true, skip: true, hide_up_to_date: false, config_version: CONFIG_VERSION });
    expect(cfg.name).toBeUndefined();
    expect(cfg.look).toEqual({ glass: 'theme', blur: 30, motion: 'rich' });
  });

  it('keeps every option set to the opposite of its default', () => {
    const cfg = normalizeConfig({ entity: 'update.a', name: 'Core', ask: false, backup: false, skip: false, hide_up_to_date: true, look: { glass: 'light', blur: 5, motion: 'subtle' } });
    expect(cfg).toMatchObject({ name: 'Core', ask: false, backup: false, skip: false, hide_up_to_date: true, look: { glass: 'light', blur: 5, motion: 'subtle' } });
  });

  it('falls back to the default for values that are not booleans or not in their set', () => {
    const cfg = normalizeConfig({ entity: 'update.a', ask: 'no', backup: 0, skip: null, hide_up_to_date: 'yes', look: { glass: 'red', blur: -4, motion: 'wild' } });
    expect(cfg).toMatchObject({ ask: true, backup: true, skip: true, hide_up_to_date: false, look: { glass: 'theme', blur: 30, motion: 'rich' } });
  });

  it('reads a blur given as a numeric string', () => {
    expect(normalizeConfig({ entity: 'update.a', look: { blur: '12' } }).look.blur).toBe(12);
    expect(normalizeConfig({ entity: 'update.a', look: { blur: 'x' } }).look.blur).toBe(30);
    expect(normalizeConfig({ entity: 'update.a', look: { blur: 0 } }).look.blur).toBe(0);
  });

  it('empties a blank name and an entity that is not an update', () => {
    expect(normalizeConfig({ entity: 'update.a', name: ' ' }).name).toBeUndefined();
    expect(normalizeConfig({ entity: 'valve.a' }).entity).toBe('');
  });

  it('prunes what equals the default and keeps type, entity and version', () => {
    expect(pruneConfig(normalizeConfig({ entity: 'update.a' }))).toEqual({ type: CARD_TYPES.update, entity: 'update.a', config_version: 1 });
    expect(pruneConfig(normalizeConfig({ entity: 'update.a', ask: false, backup: false, skip: false, hide_up_to_date: true }))).toEqual({
      type: CARD_TYPES.update,
      entity: 'update.a',
      ask: false,
      backup: false,
      skip: false,
      hide_up_to_date: true,
      config_version: 1,
    });
  });

  it('is stable: normalize of a pruned config is the same config', () => {
    const cfg = normalizeConfig({ entity: 'update.a', ask: false, look: { blur: 10 } });
    expect(normalizeConfig(pruneConfig(cfg))).toEqual(cfg);
  });

  it('keeps unknown keys', () => {
    expect(normalizeConfig({ entity: 'update.a', grid_options: { columns: 12 } })).toMatchObject({ grid_options: { columns: 12 } });
  });
});

describe('update migrate', () => {
  it('stamps a config without a version as version 1, changing nothing else', () => {
    expect(STEPS[0]({ type: CARD_TYPES.update, entity: 'update.a', ask: false })).toEqual({ type: CARD_TYPES.update, entity: 'update.a', ask: false, config_version: 1 });
    expect(migrateConfig({ type: CARD_TYPES.update, entity: 'update.a' })).toMatchObject({ entity: 'update.a', config_version: 1 });
  });

  it('leaves a version 1 config as it is', () => {
    const cfg = { type: CARD_TYPES.update, entity: 'update.a', skip: false, config_version: 1 };
    expect(migrateConfig(cfg)).toEqual(cfg);
  });

  it('drops a code key with the shared warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(migrateConfig({ type: CARD_TYPES.update, entity: 'update.a', code: '1' })).not.toHaveProperty('code');
    warn.mockRestore();
  });
});
