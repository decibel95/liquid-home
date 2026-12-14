import { describe, expect, it } from 'vitest';

// Liquid Climate called ensureLiquidFont from its own src/index.ts. In Liquid Home the bundle loads the font once, from
// src/register.ts, for every card (test/font.test.ts checks that call: the URL next to the bundle and the HACS query).
describe('font loading (one ensureLiquidFont for the bundle)', () => {
  const sources = import.meta.glob('../../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

  it('src/register.ts is the only module that calls ensureLiquidFont, once', () => {
    const calls = Object.entries(sources).flatMap(([file, text]) => [...text.matchAll(/\bensureLiquidFont\(/g)].map(() => file));
    expect(calls).toEqual(['../../src/register.ts']);
  });

  it('the climate code does not import it', () => {
    const climate = Object.entries(sources).filter(([file]) => /\/(climate\/|cards\/climate-|editor\/climate-)/.test(file));
    expect(climate.length).toBeGreaterThan(20);
    for (const [file, text] of climate) expect(text, file).not.toMatch(/\bensureLiquidFont\b/);
  });
});
