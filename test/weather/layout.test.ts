import { describe, expect, it } from 'vitest';
import {
  BIG_TEMP_FROM,
  CLOCK_FROM,
  COMPACT_BELOW,
  DATE_FROM,
  DAY_BAR_FROM,
  DAY_CHANCE_FROM,
  DAYS_FROM,
  dropTo,
  HOURS_FROM,
  MAX_DROP,
  nextDrop,
  RAIN_BLOCK_FROM,
  RAIN_FROM,
  SMALL_BELOW,
  weatherGrid,
  weatherLayout,
  type WeatherLayout,
  type WeatherParts,
} from '../../src/weather/layout';

/** Everything on (the 1.0 card with a rain sensor), six hours. */
const ALL: WeatherParts = { clock: true, date: true, current: true, rain: true, hours: true, days: true };
const at = (w: number, p: Partial<WeatherParts> = {}, hours = 6) => weatherLayout(w, { ...ALL, ...p }, hours);

describe('weather layout: thresholds (the prototype wxPlan)', () => {
  it('has the board thresholds', () => {
    expect([COMPACT_BELOW, CLOCK_FROM, DAYS_FROM, HOURS_FROM, SMALL_BELOW, RAIN_FROM, DAY_BAR_FROM, DATE_FROM, DAY_CHANCE_FROM, BIG_TEMP_FROM, RAIN_BLOCK_FROM]).toEqual([
      100, 130, 170, 172, 200, 230, 234, 244, 294, 300, 302,
    ]);
  });

  it('the whole layout at 500 (12 columns, desktop)', () => {
    expect(at(500)).toEqual({
      width: 500,
      pad: 22,
      content: 456,
      small: false,
      head: 'clock',
      clock: true,
      date: true,
      current: true,
      clockPx: 60,
      tempPx: 28,
      rain: 'block',
      rainLong: true,
      hours: 6,
      scroll: false,
      days: true,
      dayTier: 2,
    });
  });

  it('the whole layout at 84 (3 columns, phone): icon and temperature only', () => {
    expect(at(84)).toEqual({
      width: 84,
      pad: 14,
      content: 56,
      small: true,
      head: 'compact',
      clock: false,
      date: false,
      current: true,
      clockPx: 40,
      tempPx: 24,
      rain: 'none',
      rainLong: false,
      hours: 0,
      scroll: false,
      days: false,
      dayTier: 0,
    });
  });

  it('99 is compact, 100 stacks, 129 stacks, 130 has the clock', () => {
    expect([99, 100, 129, 130].map((w) => at(w).head)).toEqual(['compact', 'stack', 'stack', 'clock']);
    expect([99, 100, 129, 130].map((w) => at(w).clock)).toEqual([false, false, false, true]);
  });

  it('the conditions off: the name below 130 too; clock off: the 1.0 header or the name (W-8 A)', () => {
    expect([99, 129, 130].map((w) => at(w, { current: false }).head)).toEqual(['title', 'title', 'clock']);
    expect([99, 129, 130].map((w) => at(w, { current: false }).current)).toEqual([false, false, false]);
    expect(at(130, { clock: false }).head).toBe('header');
    expect(at(130, { clock: false }).current).toBe(true);
    expect(at(130, { clock: false, current: false }).head).toBe('title');
    expect(at(500, { clock: false, current: false }).current).toBe(false);
    expect(at(500, { current: false }).current).toBe(false);
  });

  it('the date from 244, only with the clock and its switch', () => {
    expect([243, 244].map((w) => at(w).date)).toEqual([false, true]);
    expect(at(500, { date: false }).date).toBe(false);
    expect(at(500, { clock: false }).date).toBe(false);
    expect(at(129).date).toBe(false);
  });

  it('padding 14 below 200, 22 from 200; small below 200', () => {
    expect([199, 200].map((w) => [at(w).pad, at(w).content, at(w).small])).toEqual([
      [14, 171, true],
      [22, 156, false],
    ]);
  });

  it('the clock is 28 % of the content within 40 to 60 px', () => {
    // 175: content 147, 41 px; 246: content 202, 57 px; 267: content 223, 62 so 60; 130: content 102, 29 so 40.
    expect([175, 246, 267, 130].map((w) => at(w).clockPx)).toEqual([41, 57, 60, 40]);
    // 222: content 178, 49.84 rounds to 50; 221: content 177, 49.56 rounds to 50; 218: 174, 48.72 to 49.
    expect([218, 221, 222].map((w) => at(w).clockPx)).toEqual([49, 50, 50]);
  });

  it('the temperature is 24 below 300, 28 from 300', () => {
    expect([299, 300].map((w) => at(w).tempPx)).toEqual([24, 28]);
    // The prototype's stk sizes: compact 24, stacked 28, then the clock head's 24 below 300.
    expect([99, 100, 129, 130].map((w) => at(w).tempPx)).toEqual([24, 28, 28, 24]);
    // Without the clock from 130 (the 1.0 header has its own 28): the width rule.
    expect([129, 130, 299, 300].map((w) => at(w, { clock: false }).tempPx)).toEqual([28, 24, 24, 28]);
    // The conditions off below 130 (the name only): the width rule too.
    expect([99, 129].map((w) => at(w, { current: false }).tempPx)).toEqual([24, 24]);
  });

  it('the rain: nothing below 230, a line from 230, the block from 302; the long window text from 294', () => {
    expect([229, 230, 301, 302].map((w) => at(w).rain)).toEqual(['none', 'line', 'line', 'block']);
    expect([293, 294].map((w) => at(w).rainLong)).toEqual([false, true]);
    expect(at(500, { rain: false }).rain).toBe('none');
  });

  it('the hours from 172: as many 48 px columns as fit, up to the count (W-4 A)', () => {
    expect([171, 172].map((w) => at(w).hours)).toEqual([0, 3]);
    // 246: content 202, 4 columns; 267: content 223, 4; 296: content 252, 5; 332: content 288, 6.
    expect([246, 267, 296, 331, 332].map((w) => at(w).hours)).toEqual([4, 4, 5, 5, 6]);
    expect(at(500, {}, 4).hours).toBe(4);
    expect(at(500, {}, 2).hours).toBe(2);
    expect(at(500, { hours: false }).hours).toBe(0);
    expect(at(500, { hours: false }).scroll).toBe(false);
  });

  it('more than six hours scroll at the full count (as 1.0), from 172 only', () => {
    expect(at(500, {}, 6).scroll).toBe(false);
    expect(at(500, {}, 7).scroll).toBe(true);
    expect([171, 172, 500].map((w) => at(w, {}, 12).hours)).toEqual([0, 12, 12]);
    expect(at(171, {}, 12).scroll).toBe(true);
  });

  it('the days from 170: the bar from 234, the chance from 294 (W-5 A)', () => {
    expect([169, 170].map((w) => at(w).days)).toEqual([false, true]);
    expect([233, 234, 293, 294].map((w) => at(w).dayTier)).toEqual([0, 1, 1, 2]);
    expect(at(500, { days: false }).days).toBe(false);
  });
});

describe('weather layout: the fixed-height drop order (W-10)', () => {
  const full = at(500);

  it('level 0 is the layout itself', () => {
    expect(dropTo(full, 0)).toEqual(full);
  });

  it('each level drops one more: days, hours, the rain block to its line, the rain, the date', () => {
    const pick = (l: WeatherLayout) => [l.days, l.hours, l.rain, l.date];
    expect([0, 1, 2, 3, 4, 5].map((n) => pick(dropTo(full, n)))).toEqual([
      [true, 6, 'block', true],
      [false, 6, 'block', true],
      [false, 0, 'block', true],
      [false, 0, 'line', true],
      [false, 0, 'none', true],
      [false, 0, 'none', false],
    ]);
    expect(MAX_DROP).toBe(5);
  });

  it('the head and the conditions always stay; a line stays a line at level 3', () => {
    const l = dropTo(full, 5);
    expect([l.head, l.clock, l.current, l.clockPx, l.tempPx]).toEqual(['clock', true, true, 60, 28]);
    expect(dropTo(at(260), 3).rain).toBe('line');
    expect(dropTo(at(260), 4).rain).toBe('none');
    expect(dropTo(at(260, { rain: false }), 3).rain).toBe('none');
  });

  it('nextDrop goes to the next level that changes something', () => {
    expect([0, 1, 2, 3, 4, 5].map((n) => nextDrop(full, n))).toEqual([1, 2, 3, 4, 5, undefined]);
    // No days, no block: hours, then the line, then the date.
    const narrow = at(260, { days: false });
    expect([0, 1, 2, 3, 4].map((n) => nextDrop(narrow, n))).toEqual([2, 2, 4, 4, 5]);
    // Only the conditions and the clock without a date: nothing to drop.
    expect(nextDrop(at(500, { date: false, rain: false, hours: false, days: false }), 0)).toBeUndefined();
    // Only the date left.
    expect(nextDrop(at(500, { rain: false, hours: false, days: false }), 0)).toBe(5);
    // A rain line only: level 4.
    expect(nextDrop(at(260, { date: false, hours: false, days: false }), 0)).toBe(4);
    // Days only: level 1, then nothing.
    const days = at(500, { date: false, rain: false, hours: false });
    expect([nextDrop(days, 0), nextDrop(days, 1)]).toEqual([1, undefined]);
  });
});

describe('weather layout: getGridOptions (W-7 D)', () => {
  const g = (p: Partial<Record<'clock' | 'rain' | 'hours' | 'days', boolean>>) => weatherGrid({ clock: false, rain: false, hours: false, days: false, ...p });

  it('only the conditions: min 3 columns, 6 by default', () => {
    expect(g({})).toEqual({ columns: 6, rows: 'auto', min_columns: 3, min_rows: 3 });
  });

  it('the clock or the hours: min 6, 6 by default', () => {
    expect(g({ clock: true })).toEqual({ columns: 6, rows: 'auto', min_columns: 6, min_rows: 3 });
    expect(g({ hours: true })).toEqual({ columns: 6, rows: 'auto', min_columns: 6, min_rows: 3 });
  });

  it('the rain or the days: min 6, 12 by default', () => {
    expect(g({ rain: true })).toEqual({ columns: 12, rows: 'auto', min_columns: 6, min_rows: 3 });
    expect(g({ days: true })).toEqual({ columns: 12, rows: 'auto', min_columns: 6, min_rows: 3 });
    expect(g({ clock: true, rain: true, hours: true, days: true })).toEqual({ columns: 12, rows: 'auto', min_columns: 6, min_rows: 3 });
  });
});
