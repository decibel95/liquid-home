import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { sparklineLabel, thresholdColour, type HassEntity, type HomeAssistant, type SeriesPoint } from '@decibel95/liquid-core';
import { t } from '../../i18n';
import { isUnusable, lineValueText, relativeTime, relativeTimeTick, sensorKind, stateText, valueParts, zoneDateTime, zoneTime, type SensorBand, type SensorHass } from '../../sensors';

/**
 * The sensor and binary sensor parts the tile and the badge share (plan 2.8): the value text, the band tint and the
 * tile sparkline label. Colours come only from thresholdColour() (P4-COL-2, P4-TOK-13); value text never takes one.
 */

/**
 * The tile subline and the badge value (P4-CHO-T5): HA's formatted state ("14.0 °C", "1,876.00 kWh", "Detected",
 * "Unavailable"), an untranslated enum option humanized. A timestamp sensor as HA's own tile and badge show it, relative
 * to `now` ("in 3 days", "5 days ago", SN-1; the sensor card keeps the clock time, P4-CHO-15); a date sensor as the
 * sensor card's readout shows it, since HA formats that as the raw ISO date.
 */
export function sensorValueText(hass: HomeAssistant, s: HassEntity, now: Date = new Date()): string {
  const h = hass as SensorHass;
  if (isUnusable(s)) return stateText(h, s);
  const at = shownTimestamp(s);
  if (at) return relativeTime(h, at, now);
  if (sensorKind(s) === 'timestamp' || (sensorKind(s) === 'text' && s.attributes.device_class === 'date')) {
    const p = valueParts(h, s);
    return p.unit ? `${p.value} ${p.unit}` : p.value;
  }
  return stateText(h, s);
}

/** The moment of a usable timestamp sensor whose value text is relative (SN-1), else undefined. */
export function shownTimestamp(s: HassEntity | undefined): Date | undefined {
  if (!s || isUnusable(s) || sensorKind(s) !== 'timestamp') return undefined;
  const d = new Date(s.state);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** The hosts that show a relative time now, each with the moment that needs the fastest tick. One timer serves them all (D-22). */
const subscribers = new Map<ReactiveControllerHost & HTMLElement, Date>();
let timer: ReturnType<typeof setTimeout> | undefined;
/** When the shared timer fires (performance.now() terms), so a host that needs a sooner tick can bring it forward. */
let due = Infinity;

/** The tick the subscribers need now: 1 s while any shown time is under a minute away, else 60 s (relativeTimeTick). */
function nextTick(now: Date): number {
  let tick = Infinity;
  for (const at of subscribers.values()) tick = Math.min(tick, relativeTimeTick(at, now));
  return tick;
}

function schedule(): void {
  if (!subscribers.size) {
    clearTimeout(timer);
    timer = undefined;
    due = Infinity;
    return;
  }
  const tick = nextTick(new Date());
  const at = performance.now() + tick;
  // A running timer that fires at or before the needed tick stays: renders never push the shared tick back.
  if (timer !== undefined && due <= at) return;
  clearTimeout(timer);
  due = at;
  timer = setTimeout(fire, tick);
}

function fire(): void {
  timer = undefined;
  due = Infinity;
  for (const host of subscribers.keys()) host.requestUpdate();
  schedule();
}

/** How many shared ticker timers run now (0 or 1), for tests and the performance page (plan 2.17). */
export const tickerTimers = (): number => (timer === undefined ? 0 : 1);

/**
 * Keeps relative times right while they are shown (SN-1, D-22): the host calls show() after each render with the
 * moments it shows (or none). One timer per document serves every tile and badge: it ticks every second while any shown
 * time is under a minute away, else every minute, and renders the subscribed hosts. A host leaves when it shows no
 * time or leaves the page, and comes back when it returns.
 */
export class RelativeTicker implements ReactiveController {
  private _at?: Date;

  constructor(private readonly host: ReactiveControllerHost & HTMLElement) {
    host.addController(this);
  }

  show(...moments: (Date | undefined)[]): void {
    const now = new Date();
    let best: Date | undefined;
    for (const m of moments) if (m && (!best || relativeTimeTick(m, now) < relativeTimeTick(best, now))) best = m;
    this._at = best;
    if (best && this.host.isConnected) subscribers.set(this.host, best);
    else subscribers.delete(this.host);
    schedule();
  }

  hostConnected(): void {
    if (this._at) this.host.requestUpdate();
  }

  hostDisconnected(): void {
    subscribers.delete(this.host);
    schedule();
  }
}

/** The tint colour of a band on a glass: none for `plain` (off binary, unavailable, unknown), else thresholdColour() (`normal` is the neutral). */
export const bandTint = (band: SensorBand, glass: 'dark' | 'light'): string | null => (band === 'plain' ? null : thresholdColour(band, glass));

/** What the tile sparkline label needs: the drawn points and their window (SeriesSnapshot from and hours). */
export interface TileSparkData {
  points: readonly SeriesPoint[];
  from: number;
  hours: number;
  dp: number;
}

/**
 * The tile sparkline's aria-label (P4-CHO-6), the same core sparklineLabel() and the same number and time formats as
 * the sensor card: "Ramp, last 24 hours, from 14.0 to 17.9 °C"; an unknown sensor with past points adds ", unknown since".
 */
export function tileSparkLabel(hass: HomeAssistant, s: HassEntity, name: string, d: TileSparkData): string {
  const changed = Date.parse(s.last_changed ?? '');
  const unknownSince = s.state === 'unknown' && Number.isFinite(changed) && d.points.some((p) => p.v !== null) ? changed : undefined;
  const h = hass as SensorHass;
  return sparklineLabel(hass, {
    name,
    hours: d.hours,
    points: d.points,
    from: d.from,
    formatValue: (v) => lineValueText(h, s, v, d.dp),
    unit: typeof s.attributes.unit_of_measurement === 'string' ? s.attributes.unit_of_measurement : undefined,
    formatTime: (ms) => (d.hours > 24 ? zoneDateTime(h, new Date(ms)) : zoneTime(h, new Date(ms))),
    unknownSince,
    i18n: { t },
  });
}
