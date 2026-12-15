import { FEATURE } from '../capabilities';
import { fanShortLabels } from './modes';

/**
 * The fan speed row of the climate cluster and tile: pure rules, no DOM. The cards measure text and the
 * space they have and pass both in, so the plan is testable without a canvas.
 */

/** Sizes of the row, in px: button height, minimum width, side padding (each side), gap, and the fan glyph (18 plus 2 margin). */
export const FAN_ROW = { height: 44, minWidth: 44, padX: 12, gap: 6, glyph: 20 } as const;

/** automatic: full labels, then short, then the chip. full: full labels only, then the chip. */
export type FanLabels = 'auto' | 'full';

/** The option as the config reads it: anything but `full` is automatic. */
export const fanLabelsOf = (v: unknown): FanLabels => (v === 'full' ? 'full' : 'auto');

/** The fan modes a climate entity offers: needs the FAN_MODE feature and at least two modes (one mode is nothing to pick). */
export function fanModesOf(features: unknown, modes: unknown): string[] {
  const f = typeof features === 'number' ? features : 0;
  if ((f & FEATURE.FAN_MODE) !== FEATURE.FAN_MODE || !Array.isArray(modes)) return [];
  const list = modes.filter((m): m is string => typeof m === 'string' && m !== '');
  return list.length > 1 ? list : [];
}

/** The fan mode in force: a pending (optimistic) value wins over the entity's own. Null when neither is a text. */
export function fanCurrentOf(pending: unknown, reported: unknown): string | null {
  for (const v of [pending, reported]) if (typeof v === 'string' && v !== '') return v;
  return null;
}

/** The row is disabled (dimmed, no pressed button) while the hvac mode is off. */
export const fanDisabled = (hvacMode: string): boolean => hvacMode === 'off';

/** Whether a button is the pressed one: the current mode, never while the row is disabled. */
export const fanPressed = (mode: string, current: string | null, disabled: boolean): boolean => !disabled && current !== null && mode === current;

/** Width of one button for a text of `textWidth` px. */
export const fanButtonWidth = (textWidth: number): number => Math.max(FAN_ROW.minWidth, Math.ceil(textWidth) + 2 * FAN_ROW.padX);

/** Width of the whole row: the buttons, the glyph when shown, and a gap between every two items. */
export function fanRowWidth(labels: readonly string[], measure: (text: string) => number, glyph: boolean): number {
  const items = labels.length + (glyph ? 1 : 0);
  const buttons = labels.reduce((sum, l) => sum + fanButtonWidth(measure(l)), 0);
  return (glyph ? FAN_ROW.glyph : 0) + buttons + FAN_ROW.gap * Math.max(0, items - 1);
}

/**
 * Short labels: a number stays, a word becomes its first letter (capital). Letters that would collide
 * (es "Auto" and "Alto") get their raw value's initials, then two letters, then their position.
 */
export const fanShortOf = (values: readonly string[], names: readonly string[]): string[] => fanShortLabels([...values], [...names]);

export type FanPlan =
  /** Buttons with these labels, the fan glyph in front when `glyph`; `short` when the short labels are used. */
  | { kind: 'row'; labels: string[]; glyph: boolean; short: boolean }
  /** One chip with the current mode that opens a menu. */
  | { kind: 'chip' };

export interface FanPlanInput {
  /** The raw fan modes, in the entity's order. */
  values: readonly string[];
  /** The full names of the modes, same order. */
  names: readonly string[];
  /** Space for the row in px; Infinity or less than 1 means not measured yet (the full row). */
  width: number;
  /** Width of a text in the button font. */
  measure: (text: string) => number;
  labels: FanLabels;
}

/**
 * What to draw in `width` px. Automatic: full labels with the glyph if they fit, else short labels without the glyph,
 * else one chip. Full: full labels with the glyph, else full labels without it, else the chip. A row that fits exactly fits.
 */
export function planFanRow(input: FanPlanInput): FanPlan {
  const { values, names, measure, labels } = input;
  const width = Number.isFinite(input.width) && input.width >= 1 ? input.width : Infinity;
  const short = fanShortOf(values, names);
  const attempts: { labels: string[]; glyph: boolean; short: boolean }[] =
    labels === 'full'
      ? [
          { labels: [...names], glyph: true, short: false },
          { labels: [...names], glyph: false, short: false },
        ]
      : [
          { labels: [...names], glyph: true, short: false },
          { labels: short, glyph: false, short: true },
        ];
  for (const a of attempts) if (fanRowWidth(a.labels, measure, a.glyph) <= width) return { kind: 'row', ...a };
  return { kind: 'chip' };
}
