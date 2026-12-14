// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/climate/capabilities', async (orig) => {
  const actual = await orig<typeof import('../../../src/climate/capabilities')>();
  return { ...actual, getCapabilities: vi.fn(actual.getCapabilities) };
});

import '../../../src/index';
import { getCapabilities } from '../../../src/climate/capabilities';
import { allFixtures, appliances, makeHass, mergeFixtures } from '../../../src/climate/demo/fixtures';

const K = 'climate.keuken_airco';

function mount(cfg: Record<string, unknown>) {
  const el = document.createElement('liquid-home-tile') as HTMLElement & Record<string, any>;
  el.setConfig({ type: 'custom:liquid-home-tile', ...cfg });
  el.hass = { ...makeHass(mergeFixtures(allFixtures, appliances())), language: 'en', locale: { language: 'en' }, themes: { darkMode: true } } as never;
  document.body.append(el);
  return el;
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.mocked(getCapabilities).mockClear();
});

describe('a climate tile passes card_controls to its face', () => {
  it.each([{}, { controls: 'steps' }])('card_controls modes reach the capabilities with %j', async (extra) => {
    const tile = mount({ entity: K, card_controls: { modes: ['heat'] }, ...extra });
    await tile.updateComplete;
    const configs = vi.mocked(getCapabilities).mock.calls.map((c) => c[1] as { controls: { modes: string[] } });
    expect(configs.length).toBeGreaterThan(0);
    for (const c of configs) expect(c.controls.modes).toEqual(['heat']);
    const caps = vi.mocked(getCapabilities).mock.results[0]!.value as { modes: string[] };
    expect(caps.modes).toEqual(['heat']);
  });
});
