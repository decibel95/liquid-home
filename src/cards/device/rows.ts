import { classIcon, thresholdColour, type HassEntity, type HomeAssistant, type IconKey } from '@decibel95/liquid-core';
import { CARD_TYPES } from '../../const';
import { memberState, rowName, type DeviceHass, type DeviceMember } from '../../devices';
import { hasRowSparkline, isUnusable, NO_VALUE, sensorBand, sensorKind, stateText, valueParts, type SensorHass } from '../../sensors';

/**
 * The rows of the device card (plan 2.7 "Rows", "Row taps"; P4-TOK-9, P4-CHO-23, P4-CHO-26, P4-CHO-28, P4-CHO-32,
 * P4-CHO-33, D-10, D-15): the icon, its colour, the name, the value text, whether a row sparkline is drawn, and where
 * a tap goes. Pure functions of hass, so the card and the tests read the same rules.
 */

/** Where a row tap goes: the Liquid sheet (`openEntitySheet`) or HA more-info (the `hass-more-info` event). */
export type RowTap = 'sheet' | 'more-info';

/** One drawn row. */
export interface RowView {
  entityId: string;
  /** `rowName()` (D-12). */
  name: string;
  /** The value cell (P4-TOK-9): HA's formatted state; a timestamp sensor shows its clock time in HA's zone. */
  value: string;
  icon: IconKey;
  /** The icon colour: the neutral, `--lc-fg3` (off, P4-CHO-32), or a band colour (battery bands and ALERT_CLASSES, D-15). */
  colour: string;
  /** Unavailable, unknown or no state yet: icon at DISABLED_OPACITY, value in fg2 (P4-CHO-33). */
  unavailable: boolean;
  /** A 64 x 24 row sparkline: measurement sensors with `sparklines` on (P4-CHO-23 A, GD13). */
  spark: boolean;
  tap: RowTap;
}

/** Domains whose row opens the Liquid sheet (P4-CHO-26, D-10); every other domain opens HA more-info. */
const SHEET_CARDS: Readonly<Record<string, string>> = {
  light: CARD_TYPES.light,
  cover: CARD_TYPES.cover,
  fan: CARD_TYPES.fan,
  media_player: CARD_TYPES.media,
  sensor: CARD_TYPES.sensor,
  binary_sensor: CARD_TYPES.sensor,
};

/** Row icons by domain (`lh05-proto/src/sections.js:209-216`, plan 2.7); any other domain draws `gauge`. */
const DOMAIN_ICONS: Readonly<Record<string, IconKey>> = {
  light: 'bulb',
  switch: 'power',
  number: 'gauge',
  select: 'gauge',
  update: 'rotateCw',
  cover: 'blinds',
  fan: 'fan',
  media_player: 'speaker',
};

/** Control states drawn as inactive (the `--lc-fg3` icon of the boards' "Child lock Off", P4-CHO-32 "off is plain"). */
const INACTIVE = new Set(['off', 'closed']);

const domainOf = (entityId: string): string => entityId.slice(0, entityId.indexOf('.'));

/** The card a sheet opens for `entityId`, or undefined when its row opens more-info. */
export function sheetCardType(entityId: string): string | undefined {
  return SHEET_CARDS[domainOf(entityId)];
}

/** Where a tap on the row of `entityId` goes (P4-CHO-26, D-10): no inline toggles. */
export function rowTap(entityId: string): RowTap {
  return sheetCardType(entityId) ? 'sheet' : 'more-info';
}

/**
 * The row icon: `classIcon()` for sensor and binary_sensor; a number with a device class uses `classIcon()` of that
 * class; else by domain, `gauge` for any other domain.
 */
export function rowIcon(entityId: string, stateObj: HassEntity | undefined): IconKey {
  const domain = domainOf(entityId);
  const cls = stateObj?.attributes.device_class;
  const deviceClass = typeof cls === 'string' ? cls : undefined;
  if (domain === 'sensor' || domain === 'binary_sensor') return classIcon(domain, deviceClass);
  if (domain === 'number' && deviceClass) return classIcon('sensor', deviceClass);
  return DOMAIN_ICONS[domain] ?? 'gauge';
}

/**
 * The icon colour of a row on `glass`. Sensors and binary sensors take their band without thresholds (D-15): the
 * battery bands and ALERT_CLASSES colour the icon, `plain` (a binary sensor that is off) is `--lc-fg3`, everything
 * else the neutral. Other domains: off and closed `--lc-fg3`, else the neutral. An unusable row keeps the neutral; the
 * card draws it at DISABLED_OPACITY.
 */
export function rowColour(hass: HomeAssistant, entityId: string, stateObj: HassEntity | undefined, glass: 'dark' | 'light'): string {
  const neutral = thresholdColour('normal', glass);
  if (!stateObj || isUnusable(stateObj)) return neutral;
  const domain = domainOf(entityId);
  if (domain === 'sensor' || domain === 'binary_sensor') {
    const band = sensorBand(hass as SensorHass, stateObj);
    return band === 'plain' ? 'var(--lc-fg3)' : thresholdColour(band, glass);
  }
  return INACTIVE.has(stateObj.state) ? 'var(--lc-fg3)' : neutral;
}

/** The value cell: HA's formatted state (unavailable and unknown in HA's words); a timestamp sensor its clock time. */
export function rowValue(hass: HomeAssistant, stateObj: HassEntity | undefined): string {
  if (!stateObj) return NO_VALUE;
  const h = hass as SensorHass;
  if (!isUnusable(stateObj) && stateObj.entity_id.startsWith('sensor.') && sensorKind(stateObj) === 'timestamp') return valueParts(h, stateObj).value;
  return stateText(h, stateObj);
}

/** The row of `member` of device `deviceId` (a child device's own id for the child panel). */
export function rowView(hass: HomeAssistant, member: DeviceMember, deviceId: string, glass: 'dark' | 'light', sparklines: boolean): RowView {
  const stateObj = memberState(hass as DeviceHass, member);
  const unavailable = !stateObj || isUnusable(stateObj);
  return {
    entityId: member.entityId,
    name: rowName(hass as DeviceHass, member.entry, deviceId),
    value: rowValue(hass, stateObj),
    icon: rowIcon(member.entityId, stateObj),
    colour: rowColour(hass, member.entityId, stateObj, glass),
    unavailable,
    spark: sparklines && !unavailable && domainOf(member.entityId) === 'sensor' && hasRowSparkline(stateObj!),
    tap: rowTap(member.entityId),
  };
}
