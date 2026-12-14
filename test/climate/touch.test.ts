// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { LiquidClimateBadge } from '../../src/cards/climate-badge/liquid-climate-badge';
import { LiquidClimateCard } from '../../src/cards/climate-dial/liquid-climate-card';
import { LiquidClimateCluster } from '../../src/cards/climate-cluster/liquid-climate-cluster';
import { LiquidClimateSheet } from '../../src/cards/climate-sheet/liquid-climate-sheet';
import { LiquidClimateTile } from '../../src/cards/climate-tile/liquid-climate-tile';
import { menuStyles } from '../../src/climate/ui/menu';

const cssOf = (styles: unknown): string => [styles].flat(5).map((s) => (s as { cssText?: string }).cssText ?? '').join('\n');

describe('touch behaviour (liquid-core 0.6.0)', () => {
  it.each([
    ['dial', LiquidClimateCard],
    ['tile', LiquidClimateTile],
    ['cluster', LiquidClimateCluster],
    ['badge', LiquidClimateBadge],
    ['sheet', LiquidClimateSheet],
  ] as const)('the %s host declares a transparent tap highlight', (_n, ctor) => {
    const css = cssOf((ctor as unknown as { styles: unknown }).styles).replace(/\s+/g, ' ');
    expect(css).toMatch(/:host\s*\{[^}]*-webkit-tap-highlight-color:\s*transparent/);
  });

  it('hover shades only apply where hover exists', () => {
    const rules = [
      ['menu item', cssOf(menuStyles), '.mitem:hover'],
      ['room name', cssOf(LiquidClimateCluster.styles), '.who:hover'],
    ] as const;
    for (const [name, css, sel] of rules) {
      const flat = css.replace(/\s+/g, ' ');
      const at = flat.indexOf(sel);
      expect(at, name).toBeGreaterThan(-1);
      const before = flat.slice(0, at);
      const open = before.lastIndexOf('@media (hover: hover) {');
      expect(open, `${name} inside hover media`).toBeGreaterThan(-1);
      // The media block is still open at the rule: braces balance only after it.
      const depth = (before.slice(open).match(/\{/g) ?? []).length - (before.slice(open).match(/\}/g) ?? []).length;
      expect(depth, name).toBe(1);
      expect(flat.replace(/@media \(hover: hover\) \{[^]*?\} \}/g, '')).not.toContain(sel);
    }
  });
});
