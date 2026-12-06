import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { sensorSubline, valueParts, zoneDate, zoneDay, zoneTime, type SensorHass } from '../../src/sensors';
import { DEMO_SENSORS, sensorHass } from './fixtures';

const date = new Date('2026-11-28T08:57:00Z');
const hassWith = (locale: Record<string, unknown> | undefined, extra: Record<string, unknown> = {}) =>
  ({ states: {}, entities: {}, language: 'en', config: { time_zone: 'Europe/Amsterdam' }, ...(locale ? { locale } : {}), ...extra }) as unknown as SensorHass;
const server = hassWith({ language: 'en', time_zone: 'server', time_format: '24' });
const sun = (id: string) => DEMO_SENSORS.find((x) => x.stateObj.entity_id === `sensor.sun_next_${id}`)!.stateObj;

describe('zoneTime (D-27)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('formats in the server zone with a forced hour cycle', () => {
    expect(zoneTime(server, date)).toBe('09:57');
    expect(zoneTime(hassWith({ language: 'en', time_zone: 'server', time_format: '12' }), date)).toMatch(/^9:57\s?AM$/);
    expect(zoneTime(hassWith({ language: 'nl', time_zone: 'server', time_format: '12' }), date)).toMatch(/^9:57\sa\.m\.$/);
  });

  it('passes only hourCycle, never hour12', () => {
    const Real = Intl.DateTimeFormat;
    const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (this: unknown, ...a: ConstructorParameters<typeof Real>) {
      return new Real(...a);
    } as unknown as typeof Real);
    zoneTime(server, date);
    zoneTime(hassWith({ language: 'en', time_zone: 'server', time_format: '12' }), date);
    zoneTime(hassWith({ language: 'en', time_zone: 'server', time_format: 'language' }), date);
    const options = spy.mock.calls.map((c) => c[1] ?? {}).filter((o) => 'minute' in o);
    expect(options.length).toBe(3);
    for (const o of options) {
      expect(o).not.toHaveProperty('hour12');
      expect(['h12', 'h23']).toContain(o.hourCycle);
    }
    spy.mockRestore();
  });

  it("follows HA's language for 'language' and the browser locale for 'system'", () => {
    expect(zoneTime(hassWith({ language: 'en-US', time_zone: 'server', time_format: 'language' }), date)).toMatch(/^9:57\s?AM$/);
    expect(zoneTime(hassWith({ language: 'nl', time_zone: 'server', time_format: 'language' }), date)).toBe('9:57');
    // 'system' probes the default locale (`undefined`, as HA's useAmPm), whatever HA's language is.
    const cycle = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle;
    const h12 = cycle === 'h11' || cycle === 'h12';
    expect(/AM|a\.m\./i.test(zoneTime(hassWith({ language: 'en-US', time_zone: 'server', time_format: 'system' }), date))).toBe(h12);
    // HA's own format (hour numeric, minute 2-digit): nl writes no leading zero, en with h23 does.
  });
});

describe('the browser zone (locale.time_zone local or missing)', () => {
  const tz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'America/New_York';
  });
  afterAll(() => {
    if (tz === undefined) delete process.env.TZ;
    else process.env.TZ = tz;
  });

  it('runs in New York here', () => {
    expect(new Date('2026-11-28T08:57:00Z').getHours()).toBe(3);
  });

  it("uses the browser zone for 'local', whatever config.time_zone says", () => {
    expect(zoneTime(hassWith({ language: 'en', time_zone: 'local', time_format: '24' }), date)).toBe('03:57');
  });

  it('uses the browser zone and hass.language when locale is missing', () => {
    expect(zoneTime(hassWith(undefined, { language: 'nl' }), date)).toBe('3:57');
    expect(zoneTime(hassWith(undefined, { language: 'en-US' }), date)).toMatch(/^3:57\sAM$/);
    expect(zoneDay(hassWith(undefined), new Date('2026-11-29T03:30:00Z'), new Date('2026-11-28T12:00:00Z'))).toBe('today');
  });

  it("keeps the server zone for 'server'", () => {
    expect(zoneTime(server, date)).toBe('09:57');
    expect(zoneDay(server, new Date('2026-11-29T03:30:00Z'), new Date('2026-11-28T12:00:00Z'))).toBe('tomorrow');
  });
});

describe('zoneDay and zoneDate', () => {
  it('names the day on the HA calendar', () => {
    const now = new Date('2026-11-28T23:30:00Z');
    expect(zoneDay(server, date, now)).toBe('yesterday');
    expect(zoneDay(server, new Date('2026-11-29T00:30:00Z'), now)).toBe('today');
    expect(zoneDay(server, new Date('2026-12-02T12:00:00Z'), now)).toBe('date');
    expect(zoneDay(server, new Date('2026-11-29T12:00:00Z'), new Date('2026-11-28T12:00:00Z'))).toBe('tomorrow');
  });

  it('formats the short date', () => {
    expect(zoneDate(hassWith({ language: 'en-GB', time_zone: 'server' }), date)).toBe('28 Nov');
  });
});

describe('timestamp sublines across midnight in the HA zone (P4-CHO-15)', () => {
  const amsterdam = sensorHass(DEMO_SENSORS) as unknown as SensorHass;
  const utc = sensorHass(DEMO_SENSORS, { config: { time_zone: 'UTC' } }) as unknown as SensorHass;

  it('is tomorrow in Amsterdam and today in UTC before Amsterdam midnight', () => {
    const now = new Date('2026-11-30T22:30:00Z');
    expect(sensorSubline(amsterdam, sun('midnight'), now)).toEqual({ text: '', day: 'tomorrow' });
    expect(sensorSubline(utc, sun('midnight'), now)).toEqual({ text: '', day: 'today' });
    expect(valueParts(amsterdam, sun('midnight')).value).toBe('00:24');
    expect(valueParts(utc, sun('midnight')).value).toBe('23:24');
  });

  it('is yesterday in Amsterdam and today in UTC after Amsterdam midnight', () => {
    const now = new Date('2026-11-30T23:30:00Z');
    expect(sensorSubline(amsterdam, sun('setting'), now)).toEqual({ text: '', day: 'yesterday' });
    expect(sensorSubline(utc, sun('setting'), now)).toEqual({ text: '', day: 'today' });
    expect(sensorSubline(amsterdam, sun('dawn'), now)).toEqual({ text: '', day: 'today' });
  });

  it('gives the date beyond yesterday and tomorrow, and no day word (the card translates it)', () => {
    const now = new Date('2026-11-28T12:00:00Z');
    const gb = sensorHass(DEMO_SENSORS, { locale: { language: 'en-GB', time_zone: 'server', time_format: '24' } }) as unknown as SensorHass;
    expect(sensorSubline(gb, sun('noon'), now)).toEqual({ text: '1 Dec', day: 'date' });
    const nl = sensorHass(DEMO_SENSORS, { locale: { language: 'nl', time_zone: 'server', time_format: '24' } }) as unknown as SensorHass;
    expect(sensorSubline(nl, sun('setting'), new Date('2026-11-29T12:00:00Z'))).toEqual({ text: '', day: 'tomorrow' });
  });
});

describe('other sublines', () => {
  const temp = DEMO_SENSORS.find((x) => x.stateObj.entity_id === 'sensor.outside_temperature')!.stateObj;
  const gb = sensorHass(DEMO_SENSORS, { locale: { language: 'en-GB', time_zone: 'server', time_format: '24' } }) as unknown as SensorHass;

  it('gives the last change time: the clock time today, with the date otherwise (P4-CHO-8 A)', () => {
    expect(sensorSubline(gb, temp, new Date('2026-11-28T15:00:00Z'))).toEqual({ text: '', time: '9:57' });
    expect(sensorSubline(gb, temp, new Date('2026-11-30T15:00:00Z'))).toEqual({ text: '', time: '9:57', date: '28 Nov' });
    const en = sensorHass(DEMO_SENSORS) as unknown as SensorHass;
    expect(sensorSubline(en, temp, new Date('2026-11-28T15:00:00Z'))).toEqual({ text: '', time: '09:57' });
  });

  it("gives HA's word for unavailable and unknown (P4-CHO-33)", () => {
    const hass = sensorHass(DEMO_SENSORS, { formatEntityState: (s: { state: string }) => (s.state === 'unknown' ? 'Unknown' : 'Unavailable') }) as unknown as SensorHass;
    expect(sensorSubline(hass, { ...temp, state: 'unavailable' })).toEqual({ text: 'Unavailable' });
    expect(sensorSubline(hass, { ...sun('dawn'), state: 'unknown' })).toEqual({ text: 'Unknown' });
    const bare = sensorHass(DEMO_SENSORS) as unknown as SensorHass;
    expect(sensorSubline(bare, { ...temp, state: 'unknown' })).toEqual({ text: 'Unknown' });
  });
});
