import type { LhIconKey } from '../icons';
import { conditionIcon, finite } from './model';

/**
 * The forecast view models (P7-TOK-9): the hourly strip (one column per hour) and the daily rows with one shared
 * low to high scale and the today dot. Entries come from HA's `weather/subscribe_forecast` events; the card never
 * reads the `forecast` attribute. Pure: times are epoch milliseconds, days are `YYYY-MM-DD` keys the caller makes.
 */

/** One forecast entry as HA sends it (the fields the card reads; any may be missing or null). */
export interface ForecastEntry {
  datetime: string;
  condition?: string | null;
  temperature?: number | null;
  templow?: number | null;
  precipitation_probability?: number | null;
  is_daytime?: boolean | null;
}

/** One column of the hourly strip. */
export interface HourColumn {
  time: number;
  /** The hour that holds `now` (labelled "Now"). */
  now: boolean;
  icon: LhIconKey;
  condition?: string;
  temp?: number;
  chance?: number;
}

/** One row of the daily list, with its range bar in percent of the shared scale. */
export interface DayRow {
  time: number;
  /** The `YYYY-MM-DD` day of the row. */
  day: string;
  today: boolean;
  icon: LhIconKey;
  condition?: string;
  high?: number;
  low?: number;
  chance?: number;
  /** Bar start and width, 0 to 100, one decimal. */
  left: number;
  width: number;
  /** The today dot at the current temperature, 0 to 100; only on today's row when the temperature is known. */
  dot?: number;
}

const HOUR = 3600000;

/** An entry's time, or undefined when its datetime does not parse. */
const timeOf = (e: unknown): number | undefined => {
  if (!e || typeof e !== 'object') return undefined;
  const d = (e as ForecastEntry).datetime;
  if (typeof d !== 'string') return undefined;
  const t = Date.parse(d);
  return Number.isFinite(t) ? t : undefined;
};

/** The entries with a valid time, in time order. */
function timed(entries: readonly unknown[]): [number, ForecastEntry][] {
  const out: [number, ForecastEntry][] = [];
  for (const e of entries) {
    const t = timeOf(e);
    if (t !== undefined) out.push([t, e as ForecastEntry]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** A chance as a number above 0, else undefined (a dry hour shows no figure). */
const chanceOf = (v: unknown): number | undefined => {
  const n = finite(v);
  return n !== undefined && n > 0 ? n : undefined;
};

const conditionOf = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

/**
 * The hourly strip: the hours that have not ended at `now` (an hour that started before now is the "Now" column),
 * at most `count`. `night(t, entry)` says whether an hour is at night: the entry's `is_daytime` when it has one,
 * else sun.sun (the caller's rule).
 */
export function hourlyColumns(entries: readonly unknown[], now: number, count: number, night: (t: number, e: ForecastEntry) => boolean): HourColumn[] {
  if (count <= 0) return [];
  const cols: HourColumn[] = [];
  for (const [t, e] of timed(entries)) {
    if (t + HOUR <= now) continue;
    const condition = conditionOf(e.condition);
    cols.push({
      time: t,
      now: t <= now,
      icon: conditionIcon(condition, typeof e.is_daytime === 'boolean' ? !e.is_daytime : night(t, e)),
      condition,
      temp: finite(e.temperature),
      chance: chanceOf(e.precipitation_probability),
    });
    if (cols.length === count) break;
  }
  return cols;
}

/** A row before its bar: the day and its figures. */
type Day = Omit<DayRow, 'left' | 'width' | 'dot'>;

/** Daily entries: one row per day (the first entry of a day wins). */
function dailyDays(list: [number, ForecastEntry][], dayOf: (t: number) => string, today: string): Day[] {
  const out: Day[] = [];
  for (const [t, e] of list) {
    const day = dayOf(t);
    if (day < today || out.some((d) => d.day === day)) continue;
    const condition = conditionOf(e.condition);
    out.push({ time: t, day, today: day === today, icon: conditionIcon(condition, false), condition, high: finite(e.temperature), low: finite(e.templow), chance: chanceOf(e.precipitation_probability) });
  }
  return out;
}

/**
 * Twice-daily entries merged per day: the day part gives the high, the condition and the time; the night part gives
 * the low (its temperature, or a templow when lower). A day with only its night part (this evening) takes the night's
 * condition with the night icon. The chance is the highest of the day's parts.
 */
function twiceDailyDays(list: [number, ForecastEntry][], dayOf: (t: number) => string, today: string): Day[] {
  const groups = new Map<string, [number, ForecastEntry][]>();
  for (const item of list) {
    const day = dayOf(item[0]);
    if (day < today) continue;
    const g = groups.get(day);
    if (g) g.push(item);
    else groups.set(day, [item]);
  }
  const out: Day[] = [];
  for (const [day, parts] of groups) {
    const dayPart = parts.find(([, e]) => e.is_daytime !== false);
    const lows: number[] = [];
    let chance: number | undefined;
    for (const [, e] of parts) {
      const low = finite(e.templow);
      if (low !== undefined) lows.push(low);
      if (e.is_daytime === false) {
        const temp = finite(e.temperature);
        if (temp !== undefined) lows.push(temp);
      }
      const c = chanceOf(e.precipitation_probability);
      if (c !== undefined && (chance === undefined || c > chance)) chance = c;
    }
    const lead = dayPart ?? parts[0];
    const condition = conditionOf(lead[1].condition);
    out.push({
      time: lead[0],
      day,
      today: day === today,
      icon: conditionIcon(condition, !dayPart),
      condition,
      high: dayPart ? finite(dayPart[1].temperature) : undefined,
      low: lows.length ? Math.min(...lows) : undefined,
      chance,
    });
  }
  return out;
}

/** The shared scale of the rows: the lowest and highest figure shown, the current temperature included when today is shown. */
export function rangeScale(rows: readonly Pick<DayRow, 'high' | 'low' | 'today'>[], current: number | undefined): { lo: number; hi: number } | undefined {
  const values: number[] = [];
  for (const r of rows) {
    if (r.low !== undefined) values.push(r.low);
    if (r.high !== undefined) values.push(r.high);
  }
  if (current !== undefined && rows.some((r) => r.today)) values.push(current);
  if (!values.length) return undefined;
  return { lo: Math.min(...values), hi: Math.max(...values) };
}

/** Where `v` sits on the scale, 0 to 100 with one decimal; a flat scale puts everything in the middle. */
export function scalePos(v: number, scale: { lo: number; hi: number }): number {
  if (scale.hi <= scale.lo) return 50;
  const p = ((v - scale.lo) / (scale.hi - scale.lo)) * 100;
  return Math.round(Math.min(100, Math.max(0, p)) * 10) / 10;
}

/**
 * The daily rows: today and later (earlier days are dropped), at most `count`, each with its bar on one scale for all
 * rows (SLIDER.thin) and today's dot at the current temperature. `kind` twice_daily merges the day and night parts.
 */
export function dailyRows(
  entries: readonly unknown[],
  kind: 'daily' | 'twice_daily',
  count: number,
  dayOf: (t: number) => string,
  today: string,
  current: number | undefined,
): DayRow[] {
  if (count <= 0) return [];
  const list = timed(entries);
  const days = (kind === 'daily' ? dailyDays(list, dayOf, today) : twiceDailyDays(list, dayOf, today)).slice(0, count);
  const scale = rangeScale(days, current);
  return days.map((d) => {
    const lowEnd = d.low ?? d.high;
    const highEnd = d.high ?? d.low;
    const a = scale && lowEnd !== undefined ? scalePos(lowEnd, scale) : 0;
    const b = scale && highEnd !== undefined ? scalePos(highEnd, scale) : 0;
    // A provider that sends the low above the high still gets a bar between the two.
    const row: DayRow = { ...d, left: Math.min(a, b), width: Math.round(Math.abs(b - a) * 10) / 10 };
    if (d.today && current !== undefined && scale) row.dot = scalePos(current, scale);
    return row;
  });
}
