// @vitest-environment happy-dom
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PICKER_ELEMENTS, pickerTag, type PickerKey } from '@decibel95/liquid-core';
import '../../src/index';
import { PICKER_TAGS } from '../../src/editor/pickers';

/** Liquid Home 0.7 H7a (plan 2.4, row 7): the picker family is defined once under the `liquid-home-` prefix and core is never re-exported. */

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : /\.ts$/.test(f) ? [join(dir, f)] : []));
const SRC = files('src').map((f) => [f, readFileSync(f, 'utf8')] as const);

describe('picker elements', () => {
  const keys = Object.keys(PICKER_ELEMENTS) as PickerKey[];

  it.each(keys)('%s is defined under the liquid-home- prefix, as a class of the core element', (key) => {
    const tag = pickerTag('liquid-home', key);
    expect(PICKER_TAGS[key]).toBe(tag);
    expect(tag.startsWith('liquid-home-')).toBe(true);
    const ctor = customElements.get(tag)!;
    expect(ctor).toBeDefined();
    expect(ctor.prototype instanceof PICKER_ELEMENTS[key]).toBe(true);
  });

  it('importing the module a second time does not throw and defines nothing again', async () => {
    const define = vi.spyOn(customElements, 'define');
    vi.resetModules();
    await expect(import('../../src/editor/pickers')).resolves.toBeDefined();
    expect(define).not.toHaveBeenCalled();
    define.mockRestore();
  });
});

describe('core wiring', () => {
  it('no Home file re-exports core with export *', () => {
    for (const [file, source] of SRC) expect(source, file).not.toMatch(/export\s*\*\s*(as\s+\w+\s+)?from\s*['"]@decibel95\/liquid-core/);
  });

  it("a file that needs core's PICKER token imports it as PICKER_TOKENS", () => {
    for (const [file, source] of SRC) {
      for (const m of source.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]@decibel95\/liquid-core['"]/g)) {
        const names = m[1].split(',').map((n) => n.trim());
        expect(names.filter((n) => /^PICKER(\s|$)/.test(n) && !/\sas\s+PICKER_TOKENS$/.test(n)), file).toEqual([]);
      }
    }
  });

  it('no editor adds a window or document capture listener for Escape (OD-1)', () => {
    for (const [file, source] of SRC.filter(([f]) => f.startsWith(join('src', 'editor')))) expect(source, file).not.toMatch(/(window|document)\.addEventListener\(\s*['"]keydown/);
  });
});
