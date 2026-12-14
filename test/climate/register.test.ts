// @vitest-environment happy-dom
import { afterAll, describe, expect, it, vi } from 'vitest';
import { CARD_TYPES, TAGS } from '../../src/const';

// The nine climate elements keep Liquid Climate's tags, each defined by a guarded define after its class (no
// @customElement decorator): Liquid Climate's own bundle, or a second copy of this one, on the page must not throw.
const CLIMATE_TAGS = [
  'liquid-climate-card',
  'liquid-climate-tile',
  'liquid-climate-badge',
  'liquid-climate-cluster',
  'liquid-climate-sheet',
  'liquid-climate-card-editor',
  'liquid-climate-tile-editor',
  'liquid-climate-badge-editor',
  'liquid-climate-cluster-editor',
];

const define = vi.spyOn(customElements, 'define');
await import('../../src/index');
const defined = define.mock.calls.map(([tag]) => tag);
afterAll(() => define.mockRestore());

describe('climate custom elements', () => {
  it('defines the nine documented climate tags, each once, all listed in TAGS', () => {
    expect(defined.filter((tag) => tag.startsWith('liquid-climate-')).sort()).toEqual([...CLIMATE_TAGS].sort());
    expect(new Set(defined).size).toBe(defined.length);
    for (const tag of CLIMATE_TAGS) expect(Object.values(TAGS)).toContain(tag);
  });

  it('the card types are the ones Liquid Climate users have in their YAML', () => {
    expect([CARD_TYPES.climateDial, CARD_TYPES.climateTile, CARD_TYPES.climateBadge, CARD_TYPES.climateCluster]).toEqual([
      'custom:liquid-climate-card',
      'custom:liquid-climate-tile',
      'custom:liquid-climate-badge',
      'custom:liquid-climate-cluster',
    ]);
  });

  it('every climate card returns its own editor element from getConfigElement', async () => {
    for (const [card, editor] of [
      [TAGS.climateDial, TAGS.climateDialEditor],
      [TAGS.climateTile, TAGS.climateTileEditor],
      [TAGS.climateBadge, TAGS.climateBadgeEditor],
      [TAGS.climateCluster, TAGS.climateClusterEditor],
    ]) {
      const Card = customElements.get(card) as unknown as { getConfigElement(): Promise<HTMLElement> };
      const el = await Card.getConfigElement();
      expect(el.localName).toBe(editor);
      expect(el).toBeInstanceOf(customElements.get(editor)!);
    }
  });

  it('a second copy of the bundle defines nothing again and does not throw', async () => {
    define.mockClear();
    vi.resetModules();
    await expect(import('../../src/index')).resolves.toBeDefined();
    expect(define).not.toHaveBeenCalled();
    for (const tag of CLIMATE_TAGS) expect(customElements.get(tag)).toBeDefined();
  });
});
