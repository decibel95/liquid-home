import { snapClamp, type NumberRange } from '@decibel95/liquid-core';

/**
 * The tile's number slider keys (P6-TOK-12). The width rules, the readout text, the decimals and the labels are the
 * number model's (`numberParts` in src/numbers) and the select model's (`selectParts` in src/selects); this file keeps
 * the one thing the tile alone decides, which key moves the slider where.
 *
 * Up and Right one step, Down and Left one step back (the slider swaps Left and Right in RTL before it asks), PageUp and
 * PageDown max(step, (max - min) / 10), Home and End the ends; always snapped and clamped. Any other key is not handled.
 */
export function numberKey(range: Pick<NumberRange, 'min' | 'max' | 'step'>, cur: number, key: string): number | undefined {
  const big = Math.max(range.step, (range.max - range.min) / 10);
  const to: Record<string, number> = {
    ArrowUp: cur + range.step,
    ArrowRight: cur + range.step,
    ArrowDown: cur - range.step,
    ArrowLeft: cur - range.step,
    PageUp: cur + big,
    PageDown: cur - big,
    Home: range.min,
    End: range.max,
  };
  if (!(key in to)) return undefined;
  const v = snapClamp(to[key], range);
  return Number.isFinite(v) ? v : cur;
}
