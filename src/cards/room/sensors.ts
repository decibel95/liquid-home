import { ALERT_CLASSES, ICONS, stateKind, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { areaOf, entityName, isHiddenEntity } from '../../devices';
import { isUnusable, stateText, type SensorHass } from '../../sensors';
import { numberLocale } from '../../sensors/format';

/** The registries and formatters the room's sensor line and chips read. */
type Reads = Pick<HomeAssistant, 'states' | 'entities' | 'devices' | 'areas'> & Partial<SensorHass>;

/** One item of the sensor line: temperature, then humidity (P4-TOK-11). */
export interface SensorLineItem {
  kind: 'temperature' | 'humidity';
  /** The averaged value with its unit, as drawn: "15.6 °C", "54%". */
  text: string;
}

/** One alert chip (P4-CHO-20): the entity name as key, HA's formatted state word as value. */
export interface AlertChip {
  entity: string;
  name: string;
  state: string;
}

/** One attention chip (P5-CHO-21 A): an alarm that is triggered, a lock that is jammed or unlocked. */
export interface AttentionChip extends AlertChip {
  /** `alert` for triggered and jammed, `warn` for unlocked (STATE_KIND); tints the icon only. */
  kind: 'alert' | 'warn';
  /** The i18n key of the state word, used when hass has no formatter. */
  wordKey: 'room.attentionTriggered' | 'room.attentionJammed' | 'room.attentionUnlocked';
  icon: string;
  /** The card the chip opens in the sheet. */
  card: 'alarm' | 'lock';
}

/** Decimals per kind (P4-CHO-21): one for temperature, none for humidity. */
const DECIMALS = { temperature: 1, humidity: 0 } as const;

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The visible, uncategorised entity ids of the area in `domain`, in id order (config and diagnostic ones are left out, as HA's area card does). */
function areaIds(hass: Partial<Reads>, area: string, domain: string): string[] {
  const ids = new Set([...Object.keys(hass.states ?? {}), ...Object.keys(hass.entities ?? {})]);
  return [...ids]
    .filter((id) => id.startsWith(`${domain}.`) && !isHiddenEntity(hass, id) && !hass.entities?.[id]?.entity_category && areaOf(hass, id) === area)
    .sort(byId);
}

/** The ids the sensor line and the alert chips of the area read: its temperature and humidity sensors, its alert binary sensors. */
export function roomSensorIds(hass: Partial<Reads>, area: string | undefined): string[] {
  if (!area) return [];
  const cls = (id: string) => hass.states?.[id]?.attributes.device_class;
  return [
    ...areaIds(hass, area, 'sensor').filter((id) => !hass.states?.[id] || cls(id) === 'temperature' || cls(id) === 'humidity'),
    ...areaIds(hass, area, 'binary_sensor').filter((id) => !hass.states?.[id] || ALERT_CLASSES.includes(cls(id) as string)),
  ];
}

/** The value and unit as the sensor line draws them: "%" sits against the number, other units after a space. */
function formatAverage(hass: Partial<Reads>, value: number, decimals: number, unit: string): string {
  const num = new Intl.NumberFormat(numberLocale(hass as SensorHass), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    ...(hass.locale?.number_format === 'none' ? { useGrouping: false } : {}),
  }).format(Math.abs(value) < 0.5 * 10 ** -decimals ? 0 : value); // a mean that rounds to zero never prints "-0.0"
  if (!unit) return num;
  return unit === '%' ? `${num}${unit}` : `${num} ${unit}`;
}

/**
 * The average of the usable numeric sensors of one device class in the area, over the sensors that share the most
 * common unit (the others are ignored; a tie goes to the unit met first in entity id order). Undefined without a match.
 */
function averaged(hass: Partial<Reads>, area: string, kind: SensorLineItem['kind']): string | undefined {
  const byUnit = new Map<string, number[]>();
  for (const id of areaIds(hass, area, 'sensor')) {
    const s = hass.states?.[id];
    if (!s || s.attributes.device_class !== kind || isUnusable(s) || s.state.trim() === '') continue;
    const n = Number(s.state);
    if (!Number.isFinite(n)) continue;
    const unit = String(s.attributes.unit_of_measurement ?? '');
    byUnit.set(unit, [...(byUnit.get(unit) ?? []), n]);
  }
  let best: [string, number[]] | undefined;
  for (const entry of byUnit) if (!best || entry[1].length > best[1].length) best = entry;
  if (!best) return undefined;
  const mean = best[1].reduce((a, b) => a + b, 0) / best[1].length;
  return formatAverage(hass, mean, DECIMALS[kind], best[0]);
}

/** The sensor line of an area room: temperature then humidity, only the ones the area has. Empty means no line. */
export function roomSensorLine(hass: Partial<Reads>, area: string | undefined): SensorLineItem[] {
  if (!area) return [];
  const out: SensorLineItem[] = [];
  for (const kind of ['temperature', 'humidity'] as const) {
    const text = averaged(hass, area, kind);
    if (text !== undefined) out.push({ kind, text });
  }
  return out;
}

/** The alert chips of an area room: every visible area binary sensor of an alert class that is on, by name. */
export function roomAlerts(hass: Partial<Reads>, area: string | undefined): AlertChip[] {
  if (!area) return [];
  const out: AlertChip[] = [];
  for (const id of areaIds(hass, area, 'binary_sensor')) {
    const s: HassEntity | undefined = hass.states?.[id];
    const cls = s?.attributes.device_class;
    if (!s || s.state !== 'on' || typeof cls !== 'string' || !ALERT_CLASSES.includes(cls)) continue;
    out.push({ entity: id, name: entityName(hass, id), state: stateText(hass as SensorHass, s) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) || byId(a.entity, b.entity));
}

type AttentionSpec = Pick<AttentionChip, 'wordKey' | 'icon' | 'card'>;
/** The states that raise an attention chip, per domain (arming and pending are not chips). */
const ATTENTION: Record<string, Record<string, AttentionSpec>> = {
  alarm_control_panel: { triggered: { wordKey: 'room.attentionTriggered', icon: ICONS.shield, card: 'alarm' } },
  lock: {
    jammed: { wordKey: 'room.attentionJammed', icon: ICONS.lock, card: 'lock' },
    unlocked: { wordKey: 'room.attentionUnlocked', icon: ICONS.lockOpen, card: 'lock' },
  },
};

/** The ids the attention chips of the area read: its visible, uncategorised locks and alarm panels. */
export function roomAttentionIds(hass: Partial<Reads>, area: string | undefined): string[] {
  if (!area) return [];
  return [...areaIds(hass, area, 'lock'), ...areaIds(hass, area, 'alarm_control_panel')];
}

/**
 * The attention chips of an area room: triggered alarms and jammed locks (alert), then unlocked locks (warn), each group
 * by name. The tint kind comes from STATE_KIND; the value is HA's state word.
 */
export function roomAttention(hass: Partial<Reads>, area: string | undefined): AttentionChip[] {
  const out: AttentionChip[] = [];
  for (const id of roomAttentionIds(hass, area)) {
    const s = hass.states?.[id];
    if (!s) continue;
    const domain = id.slice(0, id.indexOf('.'));
    const spec = ATTENTION[domain]?.[s.state];
    const kind = stateKind(domain, s.state);
    if (!spec || (kind !== 'alert' && kind !== 'warn')) continue;
    const state = hass.formatEntityState ? stateText(hass as SensorHass, s) : '';
    out.push({ entity: id, name: entityName(hass, id), state, kind, ...spec });
  }
  const rank = (c: AttentionChip) => (c.kind === 'alert' ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) || byId(a.entity, b.entity));
}
