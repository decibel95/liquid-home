import type { RawConfig } from '../../config';
import { strictNumber } from '../../weather/model';

/**
 * A 1.0 forecast count that hid its section: 1.0 read a number or a numeric string, rounded it, and drew nothing at
 * 0 (so 0 to 0.49 and "0"). A negative or a value that is not a number was the default (the section showed).
 */
function hidCount(v: unknown): boolean {
  const n = strictNumber(v);
  return Number.isFinite(n) && n >= 0 && Math.round(n) === 0;
}

/**
 * Weather 1 -> 2 (Liquid Home 1.1, the Weather board's migration table). Pure: it never reads an entity, it only moves
 * options. `precipitation_entity` is always renamed to `rain_entity` (an existing `rain_entity` wins); `view: hourly`
 * turns the daily rows off, `view: daily` the hourly strip, `view` itself goes; a count of 0 turns its section off and
 * goes (back to the default count). Then the stamp 2. Running it on its own output changes nothing but the stamp.
 */
export function weatherV2(c: RawConfig): RawConfig {
  const { view, precipitation_entity: precipitation, ...out } = c;
  if (precipitation !== undefined && out.rain_entity === undefined) out.rain_entity = precipitation;
  if (view === 'hourly') out.show_daily = false;
  if (view === 'daily') out.show_hourly = false;
  if (hidCount(out.forecast_hours)) {
    out.show_hourly = false;
    delete out.forecast_hours;
  }
  if (hidCount(out.forecast_days)) {
    out.show_daily = false;
    delete out.forecast_days;
  }
  return { ...out, config_version: 2 };
}

/** Upgrade steps of the weather card, keyed by the version they upgrade FROM. */
export const STEPS: Record<number, (c: RawConfig) => RawConfig> = {
  // 0 -> 1: configs without a version only get stamped (as every card).
  0: (c) => ({ ...c, config_version: 1 }),
  // 1 -> 2: the show_* switches and rain_entity (Liquid Home 1.1).
  1: weatherV2,
};
