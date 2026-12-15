import { describe, expect, it } from 'vitest';
import { dailyRows, hourlyColumns, rangeScale, scalePos } from '../../src/weather/forecast';

const H = 3600000;
const NOW = Date.parse('2026-12-15T14:32:00Z');
const iso = (ms: number) => new Date(ms).toISOString();
const at = (hhmm: string, day = '2026-12-15') => Date.parse(`${day}T${hhmm}:00Z`);
const utcDay = (t: number) => new Date(t).toISOString().slice(0, 10);
const day = () => false;

describe('hourlyColumns', () => {
  const hours = (from: string, n: number, extra: (i: number) => Record<string, unknown> = () => ({})) =>
    Array.from({ length: n }, (_, i) => ({ datetime: iso(at(from) + i * H), condition: 'cloudy', temperature: 10 - i, ...extra(i) }));

  it('starts with the hour that holds now ("Now") and takes `count`', () => {
    const cols = hourlyColumns(hours('13:00', 10), NOW, 6, day);
    expect(cols.map((c) => iso(c.time).slice(11, 16))).toEqual(['14:00', '15:00', '16:00', '17:00', '18:00', '19:00']);
    expect(cols.map((c) => c.now)).toEqual([true, false, false, false, false, false]);
    expect(cols.map((c) => c.temp)).toEqual([9, 8, 7, 6, 5, 4]);
  });

  it('an hour that ends exactly at now is gone; one that starts at now is Now', () => {
    const list = [{ datetime: iso(at('13:32')), temperature: 1 }, { datetime: iso(NOW), temperature: 2 }, { datetime: iso(NOW + H), temperature: 3 }];
    const cols = hourlyColumns(list, NOW, 6, day);
    expect(cols.map((c) => [c.temp, c.now])).toEqual([
      [2, true],
      [3, false],
    ]);
  });

  it('a list that starts in the future has no Now column', () => {
    const cols = hourlyColumns(hours('15:00', 3), NOW, 6, day);
    expect(cols.map((c) => c.now)).toEqual([false, false, false]);
  });

  it('sorts by time and skips entries without a valid datetime', () => {
    const list = [{ datetime: iso(at('16:00')), temperature: 6 }, { datetime: 'soon', temperature: 99 }, null, 'x', { temperature: 98 }, { datetime: iso(at('15:00')), temperature: 7 }];
    expect(hourlyColumns(list, NOW, 6, day).map((c) => c.temp)).toEqual([7, 6]);
  });

  it('count 0 (or less) draws nothing', () => {
    expect(hourlyColumns(hours('14:00', 3), NOW, 0, day)).toEqual([]);
    expect(hourlyColumns(hours('14:00', 3), NOW, -2, day)).toEqual([]);
  });

  it('reads the chance above 0 and a finite temperature', () => {
    const list = [
      { datetime: iso(at('14:00')), temperature: 'x', precipitation_probability: 0 },
      { datetime: iso(at('15:00')), temperature: null, precipitation_probability: 60 },
      { datetime: iso(at('16:00')), temperature: 6, precipitation_probability: -1 },
      { datetime: iso(at('17:00')), temperature: 5 },
    ];
    expect(hourlyColumns(list, NOW, 6, day).map((c) => [c.temp, c.chance])).toEqual([
      [undefined, undefined],
      [undefined, 60],
      [6, undefined],
      [5, undefined],
    ]);
  });

  it('night icons: is_daytime when the entry has it, else the night rule', () => {
    const list = [
      { datetime: iso(at('14:00')), condition: 'partlycloudy', is_daytime: false },
      { datetime: iso(at('15:00')), condition: 'partlycloudy', is_daytime: true },
      { datetime: iso(at('16:00')), condition: 'partlycloudy' },
      { datetime: iso(at('17:00')), condition: 'partlycloudy', is_daytime: null },
    ];
    const seen: number[] = [];
    const night = (t: number) => {
      seen.push(t);
      return t >= at('17:00');
    };
    const cols = hourlyColumns(list, NOW, 6, night);
    expect(cols.map((c) => c.icon)).toEqual(['cloudMoon', 'cloudSun', 'cloudSun', 'cloudMoon']);
    expect(seen).toEqual([at('16:00'), at('17:00')]);
    expect(cols.map((c) => c.condition)).toEqual(['partlycloudy', 'partlycloudy', 'partlycloudy', 'partlycloudy']);
  });

  it('a missing or empty condition is undefined and draws the cloud', () => {
    const cols = hourlyColumns([{ datetime: iso(at('15:00')), condition: '' }, { datetime: iso(at('16:00')) }], NOW, 6, day);
    expect(cols.map((c) => [c.condition, c.icon])).toEqual([
      [undefined, 'cloud'],
      [undefined, 'cloud'],
    ]);
  });
});

describe('rangeScale and scalePos', () => {
  it('spans every low and high; the current temperature only with a today row', () => {
    const rows = [
      { today: true, low: 3, high: 8 },
      { today: false, low: -3, high: 2 },
      { today: false, high: 11 },
    ];
    expect(rangeScale(rows, 7)).toEqual({ lo: -3, hi: 11 });
    expect(rangeScale(rows, 15)).toEqual({ lo: -3, hi: 15 });
    expect(rangeScale(rows.slice(1), 15)).toEqual({ lo: -3, hi: 11 });
    expect(rangeScale(rows, undefined)).toEqual({ lo: -3, hi: 11 });
    expect(rangeScale([{ today: true, low: 4 }], -6)).toEqual({ lo: -6, hi: 4 });
  });

  it('is undefined without any figure', () => {
    expect(rangeScale([], 5)).toBeUndefined();
    expect(rangeScale([{ today: false }], 5)).toBeUndefined();
    expect(rangeScale([{ today: true }], 5)).toEqual({ lo: 5, hi: 5 });
  });

  it('scalePos is percent with one decimal, clamped; a flat scale is the middle', () => {
    const s = { lo: -3, hi: 11 };
    expect(scalePos(-3, s)).toBe(0);
    expect(scalePos(11, s)).toBe(100);
    expect(scalePos(3, s)).toBe(42.9);
    expect(scalePos(7.2, s)).toBe(72.9);
    expect(scalePos(-10, s)).toBe(0);
    expect(scalePos(20, s)).toBe(100);
    expect(scalePos(4, { lo: 4, hi: 4 })).toBe(50);
    expect(scalePos(4, { lo: 5, hi: 4 })).toBe(50);
  });
});

describe('dailyRows (daily)', () => {
  const daily = [
    { datetime: '2026-12-14T11:00:00Z', condition: 'sunny', temperature: 20, templow: 10 },
    { datetime: '2026-12-15T11:00:00Z', condition: 'rainy', temperature: 8, templow: 3, precipitation_probability: 80 },
    { datetime: '2026-12-16T11:00:00Z', condition: 'cloudy', temperature: 7, templow: 2, precipitation_probability: 20 },
    { datetime: '2026-12-17T11:00:00Z', condition: 'partlycloudy', temperature: 9, templow: 1, precipitation_probability: 0 },
    { datetime: '2026-12-18T11:00:00Z', condition: 'sunny', temperature: 6, templow: -1 },
    { datetime: '2026-12-19T11:00:00Z', condition: 'snowy', temperature: 2, templow: -3, precipitation_probability: 60 },
    { datetime: '2026-12-20T11:00:00Z', condition: 'fog', temperature: 4, templow: 0, precipitation_probability: 10 },
    { datetime: '2026-12-21T11:00:00Z', condition: 'lightning', temperature: 11, templow: 4, precipitation_probability: 70 },
  ];

  it('drops earlier days, marks today, takes `count`, one scale with the today dot', () => {
    const rows = dailyRows(daily, 'daily', 7, utcDay, '2026-12-15', 7.2);
    expect(rows.map((r) => r.day)).toEqual(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21']);
    expect(rows.map((r) => r.today)).toEqual([true, false, false, false, false, false, false]);
    expect(rows.map((r) => r.icon)).toEqual(['cloudRain', 'cloud', 'cloudSun', 'sun', 'cloudSnow', 'cloudFog', 'cloudLightning']);
    expect(rows.map((r) => r.chance)).toEqual([80, 20, undefined, undefined, 60, 10, 70]);
    // Scale -3 to 11 (14 degrees): low 3 is 6/14, high 8 is 11/14.
    expect(rows.map((r) => [r.left, r.width])).toEqual([
      [42.9, 35.7],
      [35.7, 35.7],
      [28.6, 57.1],
      [14.3, 50],
      [0, 35.7],
      [21.4, 28.6],
      [50, 50],
    ]);
    expect(rows[0].dot).toBe(72.9);
    expect(rows.slice(1).every((r) => r.dot === undefined)).toBe(true);
    expect(rows[0].time).toBe(Date.parse('2026-12-15T11:00:00Z'));
  });

  it('count caps the rows and the scale covers only the shown rows', () => {
    const rows = dailyRows(daily, 'daily', 3, utcDay, '2026-12-15', 7.2);
    expect(rows).toHaveLength(3);
    // Scale 1 to 9 (current 7.2 inside): today's 3 to 8.
    expect([rows[0].left, rows[0].width, rows[0].dot]).toEqual([25, 62.5, 77.5]);
    expect(dailyRows(daily, 'daily', 0, utcDay, '2026-12-15', 7.2)).toEqual([]);
  });

  it('without the current temperature there is no dot', () => {
    const rows = dailyRows(daily, 'daily', 2, utcDay, '2026-12-15', undefined);
    expect(rows[0].dot).toBeUndefined();
    expect([rows[0].left, rows[0].width]).toEqual([16.7, 83.3]);
  });

  it('keeps the first entry of a day, and the dot needs a today row', () => {
    const list = [daily[2], { ...daily[2], temperature: 30 }, daily[3]];
    const rows = dailyRows(list, 'daily', 7, utcDay, '2026-12-15', 50);
    expect(rows.map((r) => r.high)).toEqual([7, 9]);
    expect(rows.every((r) => !r.today && r.dot === undefined)).toBe(true);
  });

  it('a row without a low draws a zero bar at its high; a low above the high still draws between them', () => {
    const list = [
      { datetime: '2026-12-15T11:00:00Z', temperature: 10 },
      { datetime: '2026-12-16T11:00:00Z', temperature: 0, templow: 5 },
      { datetime: '2026-12-17T11:00:00Z', templow: 2 },
    ];
    const rows = dailyRows(list, 'daily', 7, utcDay, '2026-12-15', undefined);
    expect(rows.map((r) => [r.low, r.high, r.left, r.width])).toEqual([
      [undefined, 10, 100, 0],
      [5, 0, 0, 50],
      [2, undefined, 20, 0],
    ]);
  });

  it('rows without any figure have a bar at 0', () => {
    const rows = dailyRows([{ datetime: '2026-12-15T11:00:00Z', condition: 'fog' }], 'daily', 7, utcDay, '2026-12-15', undefined);
    expect(rows.map((r) => [r.left, r.width, r.dot])).toEqual([[0, 0, undefined]]);
  });
});

describe('dailyRows (twice_daily)', () => {
  const twice = [
    { datetime: '2026-12-15T18:00:00Z', condition: 'clear-night', temperature: 2, is_daytime: false, precipitation_probability: 10 },
    { datetime: '2026-12-16T06:00:00Z', condition: 'rainy', temperature: 9, is_daytime: true, precipitation_probability: 70 },
    { datetime: '2026-12-16T18:00:00Z', condition: 'cloudy', temperature: 4, templow: 3, is_daytime: false, precipitation_probability: 90 },
    { datetime: '2026-12-17T06:00:00Z', condition: 'sunny', temperature: 11, is_daytime: true },
    { datetime: '2026-12-17T18:00:00Z', condition: 'partlycloudy', temperature: 5, is_daytime: false },
  ];

  it('merges day and night parts per day', () => {
    const rows = dailyRows(twice, 'twice_daily', 7, utcDay, '2026-12-15', 6);
    expect(rows.map((r) => ({ day: r.day, today: r.today, icon: r.icon, condition: r.condition, high: r.high, low: r.low, chance: r.chance }))).toEqual([
      { day: '2026-12-15', today: true, icon: 'moon', condition: 'clear-night', high: undefined, low: 2, chance: 10 },
      { day: '2026-12-16', today: false, icon: 'cloudRain', condition: 'rainy', high: 9, low: 3, chance: 90 },
      { day: '2026-12-17', today: false, icon: 'sun', condition: 'sunny', high: 11, low: 5, chance: undefined },
    ]);
    expect(rows[1].time).toBe(Date.parse('2026-12-16T06:00:00Z'));
    expect(rows[0].time).toBe(Date.parse('2026-12-15T18:00:00Z'));
    // Scale 2 to 11: today's dot at 6.
    expect(rows[0].dot).toBe(44.4);
    expect([rows[1].left, rows[1].width]).toEqual([11.1, 66.7]);
  });

  it('a night-only day of a partly cloudy evening draws the night icon', () => {
    const rows = dailyRows([{ datetime: '2026-12-15T18:00:00Z', condition: 'partlycloudy', temperature: 2, is_daytime: false }], 'twice_daily', 7, utcDay, '2026-12-15', undefined);
    expect(rows[0].icon).toBe('cloudMoon');
  });

  it('a day part with is_daytime missing counts as day; earlier days and the count apply', () => {
    const list = [
      { datetime: '2026-12-14T06:00:00Z', condition: 'sunny', temperature: 30, is_daytime: true },
      { datetime: '2026-12-15T06:00:00Z', condition: 'partlycloudy', temperature: 8 },
      { datetime: '2026-12-16T06:00:00Z', condition: 'sunny', temperature: 9, is_daytime: true },
    ];
    const rows = dailyRows(list, 'twice_daily', 1, utcDay, '2026-12-15', undefined);
    expect(rows.map((r) => [r.day, r.icon, r.high, r.low])).toEqual([['2026-12-15', 'cloudSun', 8, undefined]]);
  });

  it('the lowest of templow and the night temperature is the low; the highest chance wins', () => {
    const list = [
      { datetime: '2026-12-15T06:00:00Z', condition: 'rainy', temperature: 8, templow: 1, is_daytime: true, precipitation_probability: 40 },
      { datetime: '2026-12-15T18:00:00Z', condition: 'rainy', temperature: 3, is_daytime: false, precipitation_probability: 20 },
    ];
    const rows = dailyRows(list, 'twice_daily', 7, utcDay, '2026-12-15', undefined);
    expect([rows[0].high, rows[0].low, rows[0].chance]).toEqual([8, 1, 40]);
  });
});
