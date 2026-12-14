import { describe, expect, it } from 'vitest';
import { CORE_LAYER } from '@decibel95/liquid-core';
import { t } from '../../src/climate/i18n';
import { LC_LAYER, LOCALES } from './locales';

// Liquid Climate carried its own Polish core.* strings (PL_CORE) until liquid-core spoke Polish. liquid-core 0.10.0
// does, so the layer is gone: every core.* string of the climate cards is core's own, Polish included.
describe('liquid-core layer under the climate strings', () => {
  it('no climate key starts with core.', () => {
    for (const strings of Object.values(LC_LAYER)) {
      expect(Object.keys(strings).filter((k) => k.startsWith('core.'))).toEqual([]);
    }
  });

  it("every climate language carries core's own core.* strings (Polish from liquid-core 0.10)", () => {
    expect(Object.keys(CORE_LAYER)).toContain('pl');
    for (const lang of Object.keys(LC_LAYER)) {
      const core = Object.fromEntries(Object.entries(LOCALES[lang]).filter(([k]) => k.startsWith('core.')));
      expect(core, lang).toEqual(CORE_LAYER[lang]);
    }
    expect(t({ language: 'pl' }, 'core.close')).toBe(CORE_LAYER.pl['core.close']);
    expect(CORE_LAYER.pl['core.close']).not.toBe(CORE_LAYER.en['core.close']);
  });

  for (const [lang, strings] of Object.entries(LC_LAYER)) {
    it(`${lang}: every climate key resolves to its own value through t`, () => {
      const vars = { name: '{name}', value: '{value}', section: '{section}' };
      const wrong = Object.entries(strings).filter(([k, v]) => t({ language: lang }, k, vars) !== v);
      expect(wrong.map(([k]) => k)).toEqual([]);
    });
  }
});
