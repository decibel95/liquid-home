import { describe, expect, it } from 'vitest';
import { DAY_CHANCE_FROM, RAIN_BLOCK_FROM } from '../../src/weather/layout';
import {
  RAIN_WINDOW_DEFAULT,
  RAIN_WINDOW_MAX,
  RAIN_WINDOW_MIN,
  formatRainAmount,
  rainMeter,
  rainView,
  rainWindow,
  rainWindowText,
  type RainHass,
  type RainHeadlineView,
  type RainOptions,
} from '../../src/weather/rain';

const M = 60000;
const START = Date.parse('2026-12-15T13:00:00+01:00');
const NOW = START + 2 * M;

function local(ms: number): string {
  const d = new Date(ms + 3600000);
  return `${d.toISOString().slice(0, 19)}+01:00`;
}

const total = (state: string, unit: string | null = 'mm', extra: Record<string, unknown> = {}) => ({
  state,
  attributes: unit === null ? { ...extra } : { unit_of_measurement: unit, ...extra },
});
const hassOf = (states: RainHass['states']): RainHass => ({ states });
const OPTS: RainOptions = { rain_entity: 'sensor.total', rain_rate_entity: 'sensor.rate' };

function headline(states: RainHass['states'], options: RainOptions = OPTS): RainHeadlineView {
  const v = rainView(hassOf(states), options, NOW);
  if (!v || v.mode !== 'headline') throw new Error('no headline');
  return v;
}

describe('rainView detection', () => {
  const forecast = Array.from({ length: 13 }, (_, i) => ({ datetime: local(START + i * 5 * M), precipitation: i === 4 ? 1 : 0 }));

  it('draws bars when the entity has a valid 5 minute forecast', () => {
    const v = rainView(hassOf({ 'sensor.total': total('0', 'mm/h', { forecast }) }), OPTS, NOW);
    expect(v?.mode).toBe('bars');
    if (v?.mode !== 'bars') return;
    expect(v.block.bars).toHaveLength(12);
    expect(v.block.summary.kind).toBe('from');
  });

  it('bars win over a rate entity and the window', () => {
    const v = rainView(hassOf({ 'sensor.total': total('0', 'mm/h', { forecast }), 'sensor.rate': total('5', 'mm/h') }), { ...OPTS, rain_window: 120 }, NOW);
    expect(v?.mode).toBe('bars');
  });

  it('a forecast that is too short falls back to the headline when the state is a total in mm', () => {
    const v = rainView(hassOf({ 'sensor.total': total('2', 'mm', { forecast: forecast.slice(0, 5) }) }), OPTS, NOW);
    expect(v?.mode).toBe('headline');
  });

  it('shows the headline for a state in mm without a forecast', () => {
    const v = headline({ 'sensor.total': total('3.4') });
    expect(v.total).toBe(3.4);
    expect(v.totalUnit).toBe('mm');
    expect(v.window).toBe(60);
  });

  it('hides the block without an entity, an unknown id, or a state that is not there', () => {
    expect(rainView(hassOf({}), {}, NOW)).toBeUndefined();
    expect(rainView(hassOf({ 'sensor.total': total('1') }), {}, NOW)).toBeUndefined();
    expect(rainView(hassOf({}), { rain_entity: 'sensor.total' }, NOW)).toBeUndefined();
  });

  it('hides the block for unavailable, unknown, empty, negative and non-numeric states', () => {
    for (const state of ['unavailable', 'unknown', '', '  ', 'abc', '-1']) {
      expect(rainView(hassOf({ 'sensor.total': total(state) }), OPTS, NOW), state).toBeUndefined();
    }
  });

  it('hides the block for another unit or no unit', () => {
    for (const unit of ['mm/h', 'cm', 'in/h', 'L', null, '']) {
      expect(rainView(hassOf({ 'sensor.total': total('2', unit) }), OPTS, NOW), String(unit)).toBeUndefined();
    }
  });
});

describe('rainView rate', () => {
  it('takes the rate from the rate entity when it is usable', () => {
    const v = headline({ 'sensor.total': total('3.4'), 'sensor.rate': total('4.3', 'mm/h') }, { ...OPTS, rain_window: 120 });
    expect(v.rate).toBe(4.3);
    expect(v.intensity).toBe('moderate');
    expect(v.average).toEqual({ value: 4.3, unit: 'mm/h' });
  });

  it('divides the total by the window in hours without a rate entity', () => {
    const v = headline({ 'sensor.total': total('3.4') }, { rain_entity: 'sensor.total', rain_window: 120 });
    expect(v.rate).toBeCloseTo(1.7, 10);
    expect(v.intensity).toBe('light');
    expect(v.average).toBeUndefined();
    expect(v.meter).toBeCloseTo(0.4142, 4);
  });

  it('uses the default window of 60 minutes', () => {
    const v = headline({ 'sensor.total': total('6') }, { rain_entity: 'sensor.total' });
    expect(v.rate).toBe(6);
    expect(v.window).toBe(60);
  });

  it('a window of 30 minutes doubles the rate', () => {
    expect(headline({ 'sensor.total': total('1') }, { rain_entity: 'sensor.total', rain_window: 30 }).rate).toBe(2);
  });

  it('falls back to total over window when the rate entity is unusable', () => {
    for (const rate of [total('x', 'mm/h'), total('3', 'cm/h'), total('-2', 'mm/h'), total('unavailable', 'mm/h'), total('3', 'mm')]) {
      const v = headline({ 'sensor.total': total('4'), 'sensor.rate': rate }, { ...OPTS, rain_window: 120 });
      expect(v.rate).toBe(2);
      expect(v.average).toBeUndefined();
    }
  });

  it('falls back when the rate entity does not exist', () => {
    const v = headline({ 'sensor.total': total('4') }, { ...OPTS, rain_window: 120 });
    expect(v.rate).toBe(2);
    expect(v.average).toBeUndefined();
  });

  it('a rate of 0 next to a total above 0 is not dry: the word and the meter come from the total over the window', () => {
    const v = headline({ 'sensor.total': total('0.3'), 'sensor.rate': total('0', 'mm/h') });
    expect(v.dry).toBe(false);
    expect(v.rate).toBeCloseTo(0.3, 10);
    expect(v.intensity).toBe('light');
    expect(v.meter).toBeCloseTo(Math.log10(1.3) / Math.log10(11), 10);
    expect(v.total).toBe(0.3);
    // No "avg. 0 mm/h" next to a rain word: the figure on the right goes.
    expect(v.average).toBeUndefined();
    // 2 mm over 30 minutes: 4 mm/h, moderate.
    const w = headline({ 'sensor.total': total('2'), 'sensor.rate': total('0', 'mm/h') }, { ...OPTS, rain_window: 30 });
    expect([w.dry, w.rate, w.intensity]).toEqual([false, 4, 'moderate']);
  });

  it('a rate in in/h of 0 next to an inch total falls back too', () => {
    const v = headline({ 'sensor.total': total('0.1', 'in'), 'sensor.rate': total('0', 'in/h') });
    expect(v.dry).toBe(false);
    expect(v.rate).toBeCloseTo(2.54, 10);
    expect(v.average).toBeUndefined();
  });

  it('the average stays when it is above 0, and when dry (the block then reads no rain expected)', () => {
    expect(headline({ 'sensor.total': total('0.3'), 'sensor.rate': total('0.2', 'mm/h') }).average).toEqual({ value: 0.2, unit: 'mm/h' });
    expect(headline({ 'sensor.total': total('0'), 'sensor.rate': total('0', 'mm/h') }).average).toEqual({ value: 0, unit: 'mm/h' });
    expect(headline({ 'sensor.total': total('0'), 'sensor.rate': total('1.5', 'in/h') }).average).toEqual({ value: 1.5, unit: 'in/h' });
  });
});

describe('intensity boundaries', () => {
  const word = (rate: string) => headline({ 'sensor.total': total('1'), 'sensor.rate': total(rate, 'mm/h') }).intensity;
  it('light below 2.5, moderate from 2.5, heavy from 10', () => {
    expect(word('0.01')).toBe('light');
    expect(word('2.49')).toBe('light');
    expect(word('2.5')).toBe('moderate');
    expect(word('9.99')).toBe('moderate');
    expect(word('10')).toBe('heavy');
    expect(word('120')).toBe('heavy');
  });
  it('the boundaries hold for a rate computed from the total', () => {
    const w = (mm: string, window: number) => headline({ 'sensor.total': total(mm) }, { rain_entity: 'sensor.total', rain_window: window }).intensity;
    expect(w('5', 120)).toBe('moderate');
    expect(w('4.9', 120)).toBe('light');
    expect(w('20', 120)).toBe('heavy');
    expect(w('19.8', 120)).toBe('moderate');
  });
});

describe('meter', () => {
  it('is log10(1 + rate) / log10(11), clamped', () => {
    expect(rainMeter(0)).toBe(0);
    expect(rainMeter(-1)).toBe(0);
    expect(rainMeter(1)).toBeCloseTo(0.289065, 5);
    expect(rainMeter(1.7)).toBeCloseTo(0.414214, 5);
    expect(rainMeter(4.3)).toBeCloseTo(0.695488, 5);
    expect(rainMeter(10)).toBe(1);
    expect(rainMeter(100)).toBe(1);
  });
  it('the view carries it', () => {
    const at = (rate: string) => headline({ 'sensor.total': total('1'), 'sensor.rate': total(rate, 'mm/h') }).meter;
    expect(at('1')).toBeCloseTo(0.289065, 5);
    expect(at('10')).toBe(1);
    expect(at('100')).toBe(1);
  });
});

describe('dry', () => {
  it('a total of 0 is dry with an empty meter and no word', () => {
    const v = headline({ 'sensor.total': total('0'), 'sensor.rate': total('0', 'mm/h') });
    expect(v).toMatchObject({ dry: true, meter: 0, total: 0, rate: 0, window: 60 });
    expect(v.intensity).toBeUndefined();
  });
  it('a total of 0 is dry even when the rate entity says rain', () => {
    const v = headline({ 'sensor.total': total('0'), 'sensor.rate': total('3', 'mm/h') });
    expect(v.dry).toBe(true);
    expect(v.meter).toBe(0);
  });
  it('a total of 0 without a rate entity is dry', () => {
    expect(headline({ 'sensor.total': total('0') }, { rain_entity: 'sensor.total' }).dry).toBe(true);
  });
});

describe('inches', () => {
  it('converts to mm for the thresholds and keeps the sensor unit', () => {
    const v = headline({ 'sensor.total': total('0.1', 'in'), 'sensor.rate': total('0.1', 'in/h') });
    expect(v.rate).toBeCloseTo(2.54, 10);
    expect(v.intensity).toBe('moderate');
    expect(v.total).toBe(0.1);
    expect(v.totalUnit).toBe('in');
    expect(v.average).toEqual({ value: 0.1, unit: 'in/h' });
  });
  it('0.09 in/h is light, 0.4 in/h is heavy', () => {
    const w = (r: string) => headline({ 'sensor.total': total('1', 'in'), 'sensor.rate': total(r, 'in/h') }).intensity;
    expect(w('0.09')).toBe('light');
    expect(w('0.4')).toBe('heavy');
  });
  it('an inch total over the window gives the rate in mm/h', () => {
    const v = headline({ 'sensor.total': total('0.2', 'in') }, { rain_entity: 'sensor.total', rain_window: 120 });
    expect(v.rate).toBeCloseTo(2.54, 10);
  });
  it('a mm rate with an inch total keeps both units', () => {
    const v = headline({ 'sensor.total': total('0.2', 'in'), 'sensor.rate': total('4', 'mm/h') });
    expect(v.totalUnit).toBe('in');
    expect(v.average).toEqual({ value: 4, unit: 'mm/h' });
    expect(v.rate).toBe(4);
  });
  it('a dry inch total is 0', () => {
    const v = headline({ 'sensor.total': total('0', 'in') });
    expect(v.dry).toBe(true);
    expect(v.totalUnit).toBe('in');
  });
});

describe('rainWindow and its text', () => {
  it('defaults to 60 for anything that is not a number', () => {
    for (const v of [undefined, null, 'x', '-5', '1e2', NaN, Infinity, {}]) expect(rainWindow(v)).toBe(RAIN_WINDOW_DEFAULT);
    // A numeric string counts (pasted YAML), as the config reads it.
    expect([rainWindow('90'), rainWindow(' 45 '), rainWindow('44.6'), rainWindow('200')]).toEqual([90, 45, 45, 120]);
    expect(RAIN_WINDOW_DEFAULT).toBe(60);
  });
  it('rounds and clamps to 5..120', () => {
    expect(rainWindow(5)).toBe(5);
    expect(rainWindow(120)).toBe(120);
    expect(rainWindow(4)).toBe(RAIN_WINDOW_MIN);
    expect(rainWindow(0)).toBe(5);
    expect(rainWindow(-30)).toBe(5);
    expect(rainWindow(121)).toBe(RAIN_WINDOW_MAX);
    expect(rainWindow(1000)).toBe(120);
    expect(rainWindow(44.6)).toBe(45);
    expect(rainWindow(44.4)).toBe(44);
  });
  it('the view uses the clamped window', () => {
    expect(headline({ 'sensor.total': total('1') }, { rain_entity: 'sensor.total', rain_window: 500 }).window).toBe(120);
    expect(headline({ 'sensor.total': total('1') }, { rain_entity: 'sensor.total', rain_window: 1 }).window).toBe(5);
  });
  it('window texts: one hour, whole hours, minutes; long and short', () => {
    expect(rainWindowText(60, true)).toEqual({ key: 'windowHour', n: 1 });
    expect(rainWindowText(60, false)).toEqual({ key: 'shortHour', n: 1 });
    expect(rainWindowText(120, true)).toEqual({ key: 'windowHours', n: 2 });
    expect(rainWindowText(120, false)).toEqual({ key: 'shortHours', n: 2 });
    expect(rainWindowText(45, true)).toEqual({ key: 'windowMinutes', n: 45 });
    expect(rainWindowText(45, false)).toEqual({ key: 'shortMinutes', n: 45 });
    expect(rainWindowText(5, true)).toEqual({ key: 'windowMinutes', n: 5 });
    expect(rainWindowText(90, false)).toEqual({ key: 'shortMinutes', n: 90 });
  });
});

describe('formatRainAmount', () => {
  it('0 is "0" in every unit', () => {
    expect(formatRainAmount(0, 'mm', 'en')).toBe('0');
    expect(formatRainAmount(0, 'in', 'en')).toBe('0');
    expect(formatRainAmount(0, 'mm/h', 'nl')).toBe('0');
  });
  it('mm: one decimal below 10, none from 10', () => {
    expect(formatRainAmount(3.4, 'mm', 'en')).toBe('3.4');
    expect(formatRainAmount(3.4, 'mm', 'nl')).toBe('3,4');
    expect(formatRainAmount(2, 'mm/h', 'en')).toBe('2.0');
    expect(formatRainAmount(9.94, 'mm', 'en')).toBe('9.9');
    expect(formatRainAmount(9.96, 'mm', 'en')).toBe('10');
    expect(formatRainAmount(13.4, 'mm/h', 'en')).toBe('13');
    expect(formatRainAmount(1234.5, 'mm', 'en')).toBe('1235');
  });
  it('inches: two decimals', () => {
    expect(formatRainAmount(0.1, 'in', 'en')).toBe('0.10');
    expect(formatRainAmount(0.125, 'in/h', 'nl')).toBe('0,13');
    expect(formatRainAmount(12.345, 'in', 'en')).toBe('12.35');
  });
});

describe('constants', () => {
  it('block from 302, long line text from 294 (layout.ts owns both)', () => {
    expect(RAIN_BLOCK_FROM).toBe(302);
    expect(DAY_CHANCE_FROM).toBe(294);
  });
});
