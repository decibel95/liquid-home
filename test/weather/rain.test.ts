import { describe, expect, it } from 'vitest';
import {
  RAIN_BARS,
  RAIN_FULL,
  RAIN_HEAVY,
  RAIN_HEIGHT,
  RAIN_MIN_BAR,
  RAIN_MODERATE,
  RAIN_STEP_MS,
  RAIN_TICK,
  MM_PER_INCH,
  rainBlock,
  rainForecast,
  rainHeight,
  rainIntensity,
  rainNow,
  rainSummary,
} from '../../src/weather/rain';

const M = 60000;
/** 13:00 Amsterdam time, the recipe's first feed line in the verified run. */
const START = Date.parse('2026-12-15T13:00:00+01:00');
const NOW = START + 2 * M;

/** "2026-12-15T13:05:00+01:00", as the recipe's isoformat() writes it. */
function local(ms: number): string {
  const d = new Date(ms + 3600000);
  return `${d.toISOString().slice(0, 19)}+01:00`;
}

const feed = (values: number[], start = START) => values.map((precipitation, i) => ({ datetime: local(start + i * 5 * M), precipitation }));
const sensor = (forecast: unknown, state = '0', unit: unknown = 'mm/h') => ({ state, attributes: { unit_of_measurement: unit, forecast } });
const dry = (n = 24) => Array.from({ length: n }, () => 0);

describe('constants (P7-TOK-9, P7-TOK-19)', () => {
  it('one hour of 5 minute bars in a 44 high block', () => {
    expect([RAIN_STEP_MS, RAIN_BARS, RAIN_HEIGHT, RAIN_TICK, RAIN_MIN_BAR, RAIN_FULL, RAIN_MODERATE, RAIN_HEAVY]).toEqual([300000, 12, 44, 2, 4, 10, 2.5, 10]);
  });
});

describe('rainForecast: the documented format only', () => {
  it('accepts the recipe output and draws 12 steps from the slot that holds now', () => {
    const slots = rainForecast(sensor(feed(dry())), NOW)!;
    expect(slots).toHaveLength(12);
    expect(slots[0]).toEqual({ t: START, mm: 0 });
    expect(slots[11].t).toBe(START + 55 * M);
  });

  it('accepts Z and offsets without a colon, seconds and fractions', () => {
    const z = Array.from({ length: 12 }, (_, i) => ({ datetime: new Date(START + i * 5 * M).toISOString(), precipitation: 0 }));
    expect(rainForecast(sensor(z), NOW)).toHaveLength(12);
    const compact = feed(dry(12)).map((e) => ({ ...e, datetime: e.datetime.replace('+01:00', '+0100') }));
    expect(rainForecast(sensor(compact), NOW)).toHaveLength(12);
    const minutes = feed(dry(12)).map((e) => ({ ...e, datetime: e.datetime.replace(':00+01:00', '+01:00') }));
    expect(rainForecast(sensor(minutes), NOW)).toHaveLength(12);
  });

  it('accepts a negative offset: 07:00-05:00 is 12:00 UTC', () => {
    const t0 = Date.parse('2026-12-15T12:00:00Z');
    const west = Array.from({ length: 12 }, (_, i) => ({ datetime: `2026-12-15T07:${String(i * 5).padStart(2, '0')}:00-05:00`, precipitation: 0 }));
    const slots = rainForecast(sensor(west), t0 + M)!;
    expect(slots).toHaveLength(12);
    expect(slots[0].t).toBe(t0);
    expect(slots[11].t).toBe(t0 + 55 * M);
  });

  it('refuses a lower case t or z (HA writes them upper case)', () => {
    const z = Array.from({ length: 12 }, (_, i) => ({ datetime: new Date(START + i * 5 * M).toISOString(), precipitation: 0 }));
    expect(rainForecast(sensor(z.map((e, i) => (i === 3 ? { ...e, datetime: e.datetime.replace('T', 't') } : e))), NOW)).toBeUndefined();
    expect(rainForecast(sensor(z.map((e, i) => (i === 3 ? { ...e, datetime: e.datetime.replace('Z', 'z') } : e))), NOW)).toBeUndefined();
  });

  it('skips the slots that ended before now', () => {
    const slots = rainForecast(sensor(feed(dry())), START + 17 * M)!;
    expect(slots[0].t).toBe(START + 15 * M);
    // A slot that ends exactly now is gone.
    expect(rainForecast(sensor(feed(dry())), START + 20 * M)![0].t).toBe(START + 20 * M);
  });

  it('needs 12 steps left from now: a stale or short list hides the block', () => {
    expect(rainForecast(sensor([]), NOW)).toBeUndefined();
    expect(rainForecast(sensor(feed(dry(1))), NOW)).toBeUndefined();
    expect(rainForecast(sensor(feed(dry(11))), NOW)).toBeUndefined();
    expect(rainForecast(sensor(feed(dry(12))), NOW)).toHaveLength(12);
    expect(rainForecast(sensor(feed(dry(12))), START + 5 * M)).toBeUndefined();
    expect(rainForecast(sensor(feed(dry(13))), START + 5 * M)).toHaveLength(12);
    expect(rainForecast(sensor(feed(dry(24))), START + 3 * 3600000)).toBeUndefined();
  });

  it('a list may start up to 5 minutes after now, not later', () => {
    expect(rainForecast(sensor(feed(dry(12))), START - 5 * M)![0].t).toBe(START);
    expect(rainForecast(sensor(feed(dry(12))), START - 5 * M - 1)).toBeUndefined();
  });

  it('every step must be exactly 5 minutes', () => {
    const gap = feed(dry(14));
    gap.splice(5, 1);
    expect(rainForecast(sensor(gap), NOW)).toBeUndefined();
    const fifteen = Array.from({ length: 12 }, (_, i) => ({ datetime: local(START + i * 15 * M), precipitation: 0 }));
    expect(rainForecast(sensor(fifteen), NOW)).toBeUndefined();
    const back = feed(dry(12));
    back.reverse();
    expect(rainForecast(sensor(back), NOW)).toBeUndefined();
  });

  it('refuses another unit, a state that is not a number of 0 or more, and no forecast list', () => {
    const ok = feed(dry());
    expect(rainForecast(sensor(ok, '0.4'), NOW)).toHaveLength(12);
    expect(rainForecast(sensor(ok, '0', 'mm'), NOW)).toBeUndefined();
    expect(rainForecast(sensor(ok, '0', null), NOW)).toBeUndefined();
    expect(rainForecast(sensor(ok, '0', 'MM/H'), NOW)).toBeUndefined();
    expect(rainForecast(sensor(ok, '0.1', 'in/h'), NOW)).toHaveLength(12);
    expect(rainForecast(sensor(ok, '0', 'IN/H'), NOW)).toBeUndefined();
    expect(rainForecast(sensor(ok, '-1', 'in/h'), NOW)).toBeUndefined();
    expect(rainForecast(sensor(ok, 'unavailable'), NOW)).toBeUndefined();
    expect(rainForecast(sensor(ok, ''), NOW)).toBeUndefined();
    expect(rainForecast(sensor(ok, ' '), NOW)).toBeUndefined();
    expect(rainForecast(sensor(ok, '-1'), NOW)).toBeUndefined();
    expect(rainForecast(sensor(ok, 0 as never), NOW)).toBeUndefined();
    expect(rainForecast(sensor('[]'), NOW)).toBeUndefined();
    expect(rainForecast(sensor(undefined), NOW)).toBeUndefined();
    expect(rainForecast({ state: '0', attributes: undefined } as never, NOW)).toBeUndefined();
    expect(rainForecast(undefined, NOW)).toBeUndefined();
  });

  it('refuses any entry that is not {datetime with a zone, precipitation of 0 or more}', () => {
    const bad = (patch: (e: Record<string, unknown>) => unknown) => {
      const list: unknown[] = feed(dry(12));
      list[6] = patch(list[6] as Record<string, unknown>);
      return rainForecast(sensor(list), NOW);
    };
    expect(bad((e) => e)).toHaveLength(12);
    expect(bad((e) => ({ ...e, precipitation: -0.1 }))).toBeUndefined();
    expect(bad((e) => ({ ...e, precipitation: '0.4' }))).toBeUndefined();
    expect(bad((e) => ({ ...e, precipitation: NaN }))).toBeUndefined();
    expect(bad((e) => ({ ...e, precipitation: Infinity }))).toBeUndefined();
    expect(bad((e) => ({ datetime: e.datetime }))).toBeUndefined();
    expect(bad((e) => ({ ...e, datetime: String(e.datetime).slice(0, 19) }))).toBeUndefined();
    expect(bad((e) => ({ ...e, datetime: '13:30' }))).toBeUndefined();
    expect(bad((e) => ({ ...e, datetime: '2026-12-15T13:30:00+25:99' }))).toBeUndefined();
    // The shape matches, the date does not exist: Date.parse gives NaN.
    expect(bad((e) => ({ ...e, datetime: '2026-13-15T13:30:00+01:00' }))).toBeUndefined();
    expect(bad((e) => ({ ...e, datetime: Date.parse(String(e.datetime)) }))).toBeUndefined();
    expect(bad(() => null)).toBeUndefined();
    expect(bad(() => [0, 0])).toBeUndefined();
    expect(bad(() => 'x')).toBeUndefined();
    // Text before or after the date does not count either.
    expect(bad((e) => ({ ...e, datetime: `x${e.datetime}` }))).toBeUndefined();
    expect(bad((e) => ({ ...e, datetime: `${e.datetime}x` }))).toBeUndefined();
  });

  it('works across midnight (the recipe rolls the day over)', () => {
    const late = Date.parse('2026-12-15T23:55:00+01:00');
    const slots = rainForecast(sensor(feed(dry(16), late)), late + M)!;
    expect(slots[1].t).toBe(Date.parse('2026-12-16T00:00:00+01:00'));
  });
});

describe('rainNow: the state in mm/h', () => {
  it('mm/h as is, in/h times 25.4, anything else undefined', () => {
    expect(MM_PER_INCH).toBe(25.4);
    expect(rainNow(sensor([], '0.4'))).toBe(0.4);
    expect(rainNow(sensor([], '0', 'in/h'))).toBe(0);
    expect(rainNow(sensor([], '0.1', 'in/h'))).toBeCloseTo(2.54, 10);
    expect(rainNow(sensor([], '2', 'in/h'))).toBeCloseTo(50.8, 10);
    expect(rainNow(sensor([], '1', 'mm'))).toBeUndefined();
    expect(rainNow(sensor([], '1', null))).toBeUndefined();
    expect(rainNow(sensor([], 'x', 'in/h'))).toBeUndefined();
    expect(rainNow(sensor([], '', 'in/h'))).toBeUndefined();
    expect(rainNow(sensor([], '-0.1', 'mm/h'))).toBeUndefined();
    expect(rainNow({ state: '1', attributes: undefined } as never)).toBeUndefined();
  });
});

describe('intensity and bar height', () => {
  it('light below 2.5, moderate from 2.5, heavy from 10', () => {
    expect([0.1, 2.49, 2.5, 9.99, 10, 40].map(rainIntensity)).toEqual(['light', 'light', 'moderate', 'moderate', 'heavy', 'heavy']);
  });

  it('dry is the 2 px tick; rain is logarithmic up to 10 mm/h, at least 4 px', () => {
    expect(rainHeight(0)).toBe(2);
    expect(rainHeight(-1)).toBe(2);
    expect(rainHeight(NaN)).toBe(2);
    expect(rainHeight(0.01)).toBe(4);
    expect(rainHeight(0.1)).toBe(4);
    expect(rainHeight(0.3)).toBe(5);
    expect(rainHeight(1)).toBe(13);
    expect(rainHeight(2.5)).toBe(23);
    expect(rainHeight(10)).toBe(44);
    expect(rainHeight(100)).toBe(44);
  });
});

describe('rainSummary', () => {
  const slots = (mm: number[]) => mm.map((v, i) => ({ t: START + i * 5 * M, mm: v }));

  it('dry hour', () => {
    expect(rainSummary(slots(dry(12)))).toEqual({ kind: 'dry' });
  });

  it('dry now: rain from the first wet step, intensity and time of the peak', () => {
    expect(rainSummary(slots([0, 0, 0, 0, 0.2, 0.6, 1.4, 3.1, 1.6, 0.9, 0.4, 0.1]))).toEqual({ kind: 'from', at: START + 20 * M, intensity: 'moderate', peak: START + 35 * M });
  });

  it('rain now: until the first dry step', () => {
    expect(rainSummary(slots([1, 2, 0.5, 0, 0, 0, 0, 0, 0, 0.3, 0, 0]))).toEqual({ kind: 'until', at: START + 15 * M, intensity: 'light', peak: START + 5 * M });
  });

  it('rain all hour, the first of equal peaks', () => {
    expect(rainSummary(slots([12, 3, 12, 1, 1, 1, 1, 1, 1, 1, 1, 0.1]))).toEqual({ kind: 'hour', intensity: 'heavy', peak: START });
  });
});

describe('rainBlock', () => {
  it('bars, summary and the axis at now, +20, +40 and +60 minutes', () => {
    const values = [0, 0, 0, 0, 0.2, 0.6, 1.4, 2.1, 1.6, 0.9, 0.4, 0.1, 0, 0];
    const block = rainBlock(sensor(feed(values)), NOW)!;
    expect(block.bars.map((b) => b.height)).toEqual([2, 2, 2, 2, 4, 9, 16, 21, 18, 12, 6, 4]);
    expect(block.bars.map((b) => b.dry)).toEqual([true, true, true, true, false, false, false, false, false, false, false, false]);
    expect(block.bars[4]).toEqual({ t: START + 20 * M, mm: 0.2, height: 4, dry: false });
    expect(block.summary).toEqual({ kind: 'from', at: START + 20 * M, intensity: 'light', peak: START + 35 * M });
    expect(block.axis).toEqual([START, START + 20 * M, START + 40 * M, START + 60 * M]);
  });

  it('is undefined for anything else', () => {
    expect(rainBlock(sensor(feed(dry(8))), NOW)).toBeUndefined();
    expect(rainBlock(undefined, NOW)).toBeUndefined();
  });
});
