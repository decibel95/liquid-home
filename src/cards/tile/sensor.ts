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

/**
 * Keeps a relative time right while it is shown (SN-1): the host calls show() after each render with the moment it
 * shows (or undefined), and is rendered again after a second while the moment is under a minute away, else after a
 * minute. The timer stops when the host leaves the page and is set again when it returns.
 */
export class RelativeTicker implements ReactiveController {
  private _timer?: ReturnType<typeof setTimeout>;
  private _at?: Date;

  constructor(private readonly host: ReactiveControllerHost & HTMLElement) {
    host.addController(this);
  }

  show(at: Date | undefined): void {
    this._stop();
    this._at = at;
    if (at && this.host.isConnected) this._timer = setTimeout(() => this.host.requestUpdate(), relativeTimeTick(at));
  }

  hostConnected(): void {
    if (this._at) this.host.requestUpdate();
  }

  hostDisconnected(): void {
    this._stop();
  }

  private _stop(): void {
    clearTimeout(this._timer);
    this._timer = undefined;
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
    formatTime: (ms) => (d.hours > 24 ? zoneDateTime(h, new Date(ms)) : zoneTime(h, new Date(ms))),
    unknownSince,
    i18n: { t },
  });
}
