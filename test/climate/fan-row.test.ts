import { describe, expect, it } from 'vitest';
import {
  FAN_ROW,
  fanButtonWidth,
  fanCurrentOf,
  fanDisabled,
  fanLabelsOf,
  fanModesOf,
  fanPressed,
  fanRowWidth,
  fanShortOf,
  planFanRow,
} from '../../src/climate/ui/fan-row';

/** 8 px per character: easy to add up by hand. */
const eight = (s: string) => 8 * s.length;

describe('fan row sizes', () => {
  it('a button is its text plus 12 px each side, at least 44 wide', () => {
    expect(FAN_ROW).toEqual({ height: 44, minWidth: 44, padX: 12, gap: 6, glyph: 20 });
    expect(fanButtonWidth(0)).toBe(44);
    expect(fanButtonWidth(19)).toBe(44);
    expect(fanButtonWidth(20)).toBe(44);
    expect(fanButtonWidth(20.2)).toBe(45);
    expect(fanButtonWidth(32)).toBe(56);
  });

  it('the row is the buttons, 6 px between items and the 20 px glyph in front', () => {
    // Auto 56, Quiet 64, "1" 44: 164 plus two gaps.
    expect(fanRowWidth(['Auto', 'Quiet', '1'], eight, false)).toBe(164 + 12);
    // With the glyph: 20 more and one more gap.
    expect(fanRowWidth(['Auto', 'Quiet', '1'], eight, true)).toBe(20 + 164 + 18);
    expect(fanRowWidth(['1'], eight, false)).toBe(44);
    expect(fanRowWidth([], eight, false)).toBe(0);
    expect(fanRowWidth([], eight, true)).toBe(20);
  });
});

describe('fan modes of an entity', () => {
  it('needs the FAN_MODE feature (8) and at least two modes', () => {
    expect(fanModesOf(8, ['low', 'high'])).toEqual(['low', 'high']);
    expect(fanModesOf(953, ['auto', 'quiet', '1'])).toEqual(['auto', 'quiet', '1']);
    expect(fanModesOf(1 | 128 | 256, ['low', 'high'])).toEqual([]);
    expect(fanModesOf(0, ['low', 'high'])).toEqual([]);
    expect(fanModesOf(8, ['low'])).toEqual([]);
    expect(fanModesOf(8, [])).toEqual([]);
    expect(fanModesOf(8, undefined)).toEqual([]);
    expect(fanModesOf(8, 'low')).toEqual([]);
    expect(fanModesOf('8', ['low', 'high'])).toEqual([]);
    expect(fanModesOf(undefined, ['low', 'high'])).toEqual([]);
  });

  it('keeps only text modes', () => {
    expect(fanModesOf(8, ['low', 3, '', null, 'high'])).toEqual(['low', 'high']);
    expect(fanModesOf(8, ['low', 3])).toEqual([]);
  });
});

describe('current fan mode, disabled and pressed', () => {
  it('a pending value wins, then the reported one, else none', () => {
    expect(fanCurrentOf('high', 'low')).toBe('high');
    expect(fanCurrentOf(undefined, 'low')).toBe('low');
    expect(fanCurrentOf('', 'low')).toBe('low');
    expect(fanCurrentOf(undefined, undefined)).toBeNull();
    expect(fanCurrentOf(null, null)).toBeNull();
    expect(fanCurrentOf(undefined, 5)).toBeNull();
  });

  it('only hvac off disables the row', () => {
    expect(fanDisabled('off')).toBe(true);
    for (const m of ['heat', 'cool', 'auto', 'dry', 'fan_only', 'heat_cool']) expect(fanDisabled(m)).toBe(false);
  });

  it('presses the current mode only, and nothing while disabled', () => {
    expect(fanPressed('low', 'low', false)).toBe(true);
    expect(fanPressed('high', 'low', false)).toBe(false);
    expect(fanPressed('low', 'low', true)).toBe(false);
    expect(fanPressed('low', null, false)).toBe(false);
    expect(fanPressed('', null, false)).toBe(false);
  });

  it('reads the labels option: anything but full is automatic', () => {
    expect(fanLabelsOf('full')).toBe('full');
    expect(fanLabelsOf('auto')).toBe('auto');
    expect(fanLabelsOf('short')).toBe('auto');
    expect(fanLabelsOf(undefined)).toBe('auto');
    expect(fanLabelsOf(true)).toBe('auto');
  });
});

describe('short labels', () => {
  it('numbers stay, words become their first letter in capitals', () => {
    expect(fanShortOf(['auto', 'quiet', '1', '2', '10'], ['Auto', 'Quiet', '1', '2', '10'])).toEqual(['A', 'Q', '1', '2', '10']);
    expect(fanShortOf(['low', 'medium', 'high'], ['laag', 'midden', 'hoog'])).toEqual(['L', 'M', 'H']);
  });

  it('letters that collide use the initials of the raw value, then the position', () => {
    // es: "Auto" and "Alto" both give A.
    expect(fanShortOf(['auto', 'high'], ['Auto', 'Alto'])).toEqual(['A', 'H']);
    expect(fanShortOf(['auto', 'alto'], ['Auto', 'Alto'])).toEqual(['Au', 'Al']);
    expect(fanShortOf(['on_low', 'on_high'], ['On low', 'On high'])).toEqual(['OL', 'OH']);
  });
});

describe('fan row plan', () => {
  const values = ['auto', 'quiet', '1', '2', '3'];
  const names = ['Auto', 'Quiet', '1', '2', '3'];
  // Full with glyph: 20 + (56 + 64 + 44 + 44 + 44) + 6 * 5 = 302. Short without glyph: 5 * 44 + 6 * 4 = 244.
  const plan = (width: number, labels: 'auto' | 'full' = 'auto') => planFanRow({ values, names, width, measure: eight, labels });

  it('automatic: full labels with the glyph when they fit, even by one px', () => {
    expect(plan(302)).toEqual({ kind: 'row', labels: names, glyph: true, short: false });
    expect(plan(500)).toEqual({ kind: 'row', labels: names, glyph: true, short: false });
  });

  it('automatic: short labels without the glyph one px below that', () => {
    expect(plan(301)).toEqual({ kind: 'row', labels: ['A', 'Q', '1', '2', '3'], glyph: false, short: true });
    expect(plan(244)).toEqual({ kind: 'row', labels: ['A', 'Q', '1', '2', '3'], glyph: false, short: true });
  });

  it('automatic: one chip below the short row', () => {
    expect(plan(243)).toEqual({ kind: 'chip' });
    expect(plan(1)).toEqual({ kind: 'chip' });
  });

  it('full: full labels with the glyph, then without it, then the chip, never short', () => {
    expect(plan(302, 'full')).toEqual({ kind: 'row', labels: names, glyph: true, short: false });
    // Without the glyph: 302 - 20 - 6 = 276.
    expect(plan(301, 'full')).toEqual({ kind: 'row', labels: names, glyph: false, short: false });
    expect(plan(276, 'full')).toEqual({ kind: 'row', labels: names, glyph: false, short: false });
    expect(plan(275, 'full')).toEqual({ kind: 'chip' });
    expect(plan(244, 'full')).toEqual({ kind: 'chip' });
  });

  it('an unmeasured width (0, negative, NaN, Infinity) draws the full row', () => {
    for (const w of [0, -5, NaN, Infinity, 0.5]) expect(plan(w)).toEqual({ kind: 'row', labels: names, glyph: true, short: false });
  });

  it('measures each text, so longer words take more room', () => {
    const wide = planFanRow({ values: ['low', 'high'], names: ['Very low', 'Very high'], width: 20 + (88 + 96) + 12, measure: eight, labels: 'auto' });
    expect(wide).toEqual({ kind: 'row', labels: ['Very low', 'Very high'], glyph: true, short: false });
    const narrow = planFanRow({ values: ['low', 'high'], names: ['Very low', 'Very high'], width: 20 + (88 + 96) + 11, measure: eight, labels: 'auto' });
    // Both names start with V, so the short labels fall back to the raw values' initials.
    expect(narrow).toEqual({ kind: 'row', labels: ['L', 'H'], glyph: false, short: true });
  });
});
