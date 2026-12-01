/**
 * Sensor domain model (plan 2.4): kinds and eligibility (model.ts), value text, the displayed number and times in
 * HA's zone (format.ts), bands and the thresholds option (bands.ts).
 */
export {
  hasRowSparkline,
  hasSparkline,
  isSensorEntity,
  isUnusable,
  sensorKind,
  type HaTimeFormat,
  type SensorBand,
  type SensorHass,
  type SensorKind,
  type Threshold,
  type ThresholdColour,
} from './model';
export {
  NO_VALUE,
  displayedNumber,
  haLanguage,
  haZone,
  hourCycle,
  lineValueParts,
  lineValueText,
  msUntilZoneMidnight,
  noNegativeZero,
  relativeTime,
  relativeTimeTick,
  sensorDp,
  sensorSubline,
  stateText,
  valueParts,
  zoneDate,
  zoneDateTime,
  zoneDay,
  zoneTime,
  type Subline,
  type ValueParts,
} from './format';
export { parseThresholds, sensorBand } from './bands';
