import {
  ICONS,
  TILE,
  classIcon,
  formatNumber,
  isHugeRange,
  num,
  numberDecimals,
  numberRange,
  thresholdColour,
  type HassEntity,
  type HomeAssistant,
  type NumberRange,
} from '@decibel95/liquid-core';
import { blankBeforeUnit } from '../sensors/format';
import { t } from '../i18n';
import { NO_VALUE, isUnusable } from '../sensors';
import { partsName, stateWord, type PartsHass, type PartsOptions, type TileParts } from '../toggles';

/**
 * Number and input_number model (plan 2.3.2; P6-CHO-9 to 18, P6-TOK-5, P6-COL-3). Pure functions over the entity state:
 * the range, the value and the display rounding come from core `numberRange`, `numberDecimals` and `formatNumber`; this
 * file decides where each text goes at a given tile width (the unit fold of P6-CHO-17, the right-side value of
 * P6-CHO-18, the steps from 300 px) and what the steps and the slider are told. The tile draws it (H3), the badge reads
 * the value (H1), and the writer is `numberWriters` (writer.ts).
 */

/** `number.*` and `input_number.*` entity ids. */
export const isNumberEntity = (id: unknown): id is string => typeof id === 'string' && /^(?:input_)?number\.[a-z0-9_]+$/.test(id);

/** The row 2 control of a number tile (P6-CHO-9 A: `steps` by default). */
export type NumberControls = 'steps' | 'slider' | 'none';

export interface NumberPartsOptions {
  /** The tile's `controls` option (default `steps`). A `slider` over a huge range renders `steps` (D-36). */
  controls?: NumberControls;
  /** The tile's display name, for the step buttons' accessible names (default the friendly name, then the entity id). */
  name?: string;
  /** The value the tile shows instead of the HA state: `NumberWriter.value` (the pending or held value, GD7-1, GD7-3). */
  shown?: number;
}

/** What a number tile draws at a given size and width (a pure function of `numberParts` arguments). */
export interface NumberParts {
  range: NumberRange;
  /** More than 10,000 steps (GD7-5): no slider, no thin bar. */
  huge: boolean;
  /** The control that is drawn, after the huge-range rule. */
  controls: NumberControls;
  /** The shown value; null while the entity is unavailable, unknown or not a number. */
  value: number | null;
  /** The shown value with its unit ("21.5 °C"), or `--`. */
  text: string;
  /** The shown number alone, or `--`. */
  number: string;
  unit: string;
  unavailable: boolean;
  /** The subline: the unit (default tile with steps below 250 px), the value, HA's state word while unusable, or ''. */
  sub: string;
  /** The compact tile's right-side value (16 / 300 from 250 px) when no steps are drawn, else null. */
  side: string | null;
  /**
   * The steps (default row 2, or the compact tile from 300 px), else null. `value` is the readout text (the number alone
   * when the unit sits in the subline), `minus` and `plus` carry the GD7-4 names and the disabled edges.
   */
  steps: TileParts['steps'];
  /** The unit as a visually hidden span beside the readout, ' <unit>', when the unit sits in the subline; else ''. */
  hiddenUnit: string;
  /** The slider (default row 2) or the thin bar (compact), else null; `valueText` is the aria-valuetext. */
  slider: { min: number; max: number; step: number; value: number; valueText: string; disabled: boolean } | null;
}

/** The glyph of a number entity (P6-TOK-5): `gauge`, the class icon of a number with a device class (temperature: thermometer). */
export function numberGlyph(stateObj: HassEntity): string {
  const cls = stateObj.entity_id.startsWith('number.') ? (stateObj.attributes.device_class as string | undefined) : undefined;
  return ICONS[classIcon('sensor', cls)];
}

/** The state as a finite number, else null (an empty string is no number). */
export function stateNumber(stateObj: HassEntity): number | null {
  if (isUnusable(stateObj) || stateObj.state.trim() === '') return null;
  const v = Number(stateObj.state);
  return Number.isFinite(v) ? v : null;
}

/** The neutral tint of a number or select value on this glass (P6-COL-3); the caller applies `color` and the fault rule. */
export const valueTint = (glass: 'dark' | 'light'): string => thresholdColour('normal', glass);

/**
 * What a number tile draws. `size` is `default` (120) or `compact` (56); `width` is the tile's measured width in px (0
 * or NaN while unmeasured counts as wide).
 *
 * - Default: steps (readout between them, the unit moves to the subline below 250 px, P6-CHO-17), slider (value and unit
 *   in the subline) or none (the same subline).
 * - Compact: steps from 300 px (P5-CHO-9); otherwise the value on the right from 250 px and the subline empty, below
 *   250 px the value in the subline (P6-CHO-18 A). The thin bar (`slider`) keeps the value in the subline as the
 *   prototype draws it.
 * - Unavailable or unknown: HA's state word in the subline, `--` in the readout, both steps disabled.
 */
export function numberParts(hass: PartsHass, stateObj: HassEntity, size: 'default' | 'compact', width: number, options: NumberPartsOptions = {}): NumberParts {
  const full = hass as unknown as HomeAssistant;
  const range = numberRange(stateObj);
  const huge = isHugeRange(range);
  const wanted = options.controls ?? 'steps';
  const controls: NumberControls = wanted === 'slider' && huge ? 'steps' : wanted;
  const base = stateNumber(stateObj);
  const value = base === null ? null : typeof options.shown === 'number' && Number.isFinite(options.shown) ? options.shown : base;
  const unavailable = value === null;
  const unit = range.unit ?? '';
  const number = value === null ? NO_VALUE : num(full, value + 0, numberDecimals(full, stateObj, range.step));
  const text = value === null ? NO_VALUE : formatNumber(full, stateObj, value);
  const wide = !(width > 0) || width >= TILE.foldBelow;
  const name = options.name ?? partsName(stateObj);
  const def = size === 'default';

  // The compact tile draws steps from 300 px only (P5-CHO-9); the default tile always does.
  const stepsShown = controls === 'steps' && (def || width >= TILE.controlsBelow);
  // The unit moves to the subline of a default tile with steps when it is narrow; the readout then shows the number alone.
  const unitInSub = def && stepsShown && !wide && unit !== '' && !unavailable;
  let sub = '';
  let side: string | null = null;
  // A compact tile with steps shows only the -- readout while unavailable (the board clears the subline).
  if (unavailable) sub = !def && stepsShown ? '' : stateWord(hass, stateObj);
  else if (unitInSub) sub = unit;
  else if (!stepsShown) {
    if (def || controls === 'slider' || !wide) sub = text;
    else side = text;
  }

  const steps: NumberParts['steps'] = stepsShown
    ? {
        value: unitInSub ? number : text,
        readout: unavailable ? 'muted' : 'plain',
        minus: { label: t(hass, 'core.number.decrease', { name }), disabled: unavailable || value! <= range.min },
        plus: { label: t(hass, 'core.number.increase', { name }), disabled: unavailable || value! >= range.max },
      }
    : null;

  const slider: NumberParts['slider'] =
    controls === 'slider'
      ? { min: range.min, max: range.max, step: range.step, value: value ?? range.min, valueText: unavailable ? NO_VALUE : text, disabled: unavailable }
      : null;

  return { range, huge, controls, value, text, number, unit, unavailable, sub, side, steps, hiddenUnit: unitInSub ? `${blankBeforeUnit(hass, unit)}${unit}` : '', slider };
}

/** The `TileParts` of a number tile (H0 signature): the default-size, wide view; H3 adds width and the writer's shown value through `numberParts`. */
export function numberTileProducer(hass: PartsHass, stateObj: HassEntity, options?: PartsOptions): TileParts {
  const p = numberParts(hass, stateObj, 'default', 0, { name: partsName(stateObj, options) });
  return {
    glyph: numberGlyph(stateObj),
    tint: p.unavailable ? null : valueTint(options?.glass ?? 'dark'),
    icon: { button: false, label: partsName(stateObj, options), disabled: false },
    unavailable: p.unavailable,
    sub: p.sub,
    steps: p.steps,
  };
}
