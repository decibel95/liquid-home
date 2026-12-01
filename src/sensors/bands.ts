import { ALERT_CLASSES, THRESHOLD, type HassEntity } from '@decibel95/liquid-core';
import { displayedNumber } from './format';
import { isUnusable, sensorKind, type SensorBand, type SensorHass, type Threshold, type ThresholdColour } from './model';

/**
 * Sensor bands (plan 2.4 "bands"; GD9, D-9, P4-CHO-10, P4-CHO-31, P4-CHO-32). Banded on the displayed number, edges
 * inclusive (at or below, at or above, as the battery defaults and the prototype section 4), no hysteresis.
 */

function matches(rule: Threshold, n: number): boolean {
  return 'below' in rule ? n <= rule.below : n >= rule.above;
}

/**
 * The band of a sensor. Unavailable and unknown: `plain` (no tint, no band colour, P4-CHO-33 and P4-CHO-T2), binary sensors too. Binary sensors: `plain` when not on;
 * on: `alert` for a class in `ALERT_CLASSES`, else `normal` (P4-CHO-32). Numeric sensors on `displayedNumber`: the
 * first threshold rule that matches (`below` at or below, `above` at or above), no match `normal`; without rules a
 * battery class sensor uses `THRESHOLD.battery` (at or below 10 `alert`, at or below 30 `warn`), any other `normal`.
 * Text and timestamp sensors: `normal` (P4-CHO-13).
 */
export function sensorBand(hass: SensorHass, stateObj: HassEntity, thresholds?: readonly Threshold[]): SensorBand {
  if (isUnusable(stateObj)) return 'plain';
  const kind = sensorKind(stateObj);
  const cls = stateObj.attributes.device_class;
  if (kind === 'binary') {
    if (stateObj.state !== 'on') return 'plain';
    return typeof cls === 'string' && ALERT_CLASSES.includes(cls) ? 'alert' : 'normal';
  }
  if (kind !== 'numeric') return 'normal';
  const n = displayedNumber(hass, stateObj);
  if (n === undefined) return 'normal';
  if (thresholds?.length) return thresholds.find((rule) => matches(rule, n))?.colour ?? 'normal';
  if (cls === 'battery') return n <= THRESHOLD.battery.alert ? 'alert' : n <= THRESHOLD.battery.warn ? 'warn' : 'normal';
  return 'normal';
}

const COLOURS: readonly string[] = THRESHOLD.bands;

/**
 * Parses the `thresholds` option (P4-CHO-31, plan 2.6): a list of `{ below: n, colour }` or `{ above: n, colour }`,
 * colour one of cool, warn, alert. An invalid rule is dropped with one `console.warn`, never a throw; anything that
 * is not an array gives an empty list.
 */
export function parseThresholds(raw: unknown): Threshold[] {
  if (!Array.isArray(raw)) return [];
  const out: Threshold[] = [];
  raw.forEach((rule, i) => {
    const r = rule && typeof rule === 'object' ? (rule as Record<string, unknown>) : undefined;
    const colour = r?.colour;
    const hasBelow = r !== undefined && 'below' in r;
    const hasAbove = r !== undefined && 'above' in r;
    const limit = hasBelow ? r.below : r?.above;
    if (
      !r ||
      hasBelow === hasAbove ||
      typeof limit !== 'number' ||
      !Number.isFinite(limit) ||
      typeof colour !== 'string' ||
      !COLOURS.includes(colour)
    ) {
      console.warn(`liquid-home: threshold rule ${i} is invalid and was ignored`, rule);
      return;
    }
    out.push(hasBelow ? { below: limit, colour: colour as ThresholdColour } : { above: limit, colour: colour as ThresholdColour });
  });
  return out;
}
