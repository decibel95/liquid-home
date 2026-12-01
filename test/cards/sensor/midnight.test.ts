// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { TAGS } from '../../../src/const';
import '../../../src/cards/sensor';
import { LiquidHomeSensorCard } from '../../../src/cards/sensor/card';
import { msUntilZoneMidnight, zoneDate, type SensorHass } from '../../../src/sensors';
import { sensorCardHass, type CardState } from './fixtures';

/**
 * SN-2 (D-27): the subline and the day words change at midnight in HA's zone without any hass change, with a fake
 * clock. Europe/Amsterdam is UTC+1 in December, so 2026-12-01T23:00:00Z is midnight there.
 */

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});

const mounted: LiquidHomeSensorCard[] = [];
afterEach(() => {
  for (const c of mounted) c.remove();
  mounted.length = 0;
  vi.useRealTimers();
});

const ent = (id: string, state: string, attributes: Record<string, unknown>, changed: string): HassEntity => ({ entity_id: id, state, attributes, last_changed: changed, last_updated: changed });
const card = (stateObj: HassEntity): CardState => ({ key: 'x', board: '', stateObj, expect: { value: '', spark: 'none', band: 'normal' } });

async function mount(stateObj: HassEntity, now = '2026-12-01T13:10:00Z') {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: Date.parse(now) });
  const { hass } = sensorCardHass([card(stateObj)], { language: 'en-GB' });
  const el = document.createElement(TAGS.sensor) as LiquidHomeSensorCard;
  el.setConfig({ type: 'custom:liquid-home-sensor-card', entity: stateObj.entity_id, look: { glass: 'dark' } });
  el.hass = hass as HomeAssistant;
  document.body.append(el);
  mounted.push(el);
  await vi.advanceTimersByTimeAsync(50);
  await el.updateComplete;
  const sub = () => el.shadowRoot!.querySelector('header .sub')!.textContent!.trim();
  return { el, hass, sub };
}

describe('the sensor card at midnight (SN-2)', () => {
  it('msUntilZoneMidnight counts in HA zone: 23:00Z is midnight in Amsterdam, a UTC zone has its own', () => {
    const hass = (zone: string) => ({ locale: { time_zone: 'server' }, config: { time_zone: zone } }) as unknown as SensorHass;
    const at = new Date('2026-12-01T13:10:00Z');
    expect(msUntilZoneMidnight(hass('Europe/Amsterdam'), at)).toBe((9 * 3600 + 50 * 60) * 1000 + 1000);
    expect(msUntilZoneMidnight(hass('UTC'), at)).toBe((10 * 3600 + 50 * 60) * 1000 + 1000);
  });

  it('"Since 14:02" becomes the date form after midnight, with no hass change', async () => {
    const { sub, hass } = await mount(ent('binary_sensor.door', 'on', { friendly_name: 'Door', device_class: 'door' }, '2026-12-01T13:02:00Z'));
    expect(sub()).toBe('Since 14:02');
    await vi.advanceTimersByTimeAsync(9 * 3600_000 + 49 * 60_000);
    expect(sub()).toBe('Since 14:02');
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(sub()).toBe(`Since ${zoneDate(hass as unknown as SensorHass, new Date('2026-12-01T13:02:00Z'))}, 14:02`);
  });

  it('"Tomorrow" becomes "Today" at midnight, and the next midnight is scheduled again', async () => {
    const { sub } = await mount(ent('sensor.next', '2026-12-02T10:00:00+00:00', { friendly_name: 'Next', device_class: 'timestamp' }, '2026-12-01T08:00:00Z'));
    expect(sub()).toBe('Tomorrow');
    await vi.advanceTimersByTimeAsync(10 * 3600_000);
    expect(sub()).toBe('Today');
    await vi.advanceTimersByTimeAsync(24 * 3600_000);
    expect(sub()).toBe('Yesterday');
  });

  it('a card that was asleep renders again when the page is visible', async () => {
    const { sub } = await mount(ent('sensor.next', '2026-12-02T10:00:00+00:00', { friendly_name: 'Next', device_class: 'timestamp' }, '2026-12-01T08:00:00Z'));
    expect(sub()).toBe('Tomorrow');
    vi.setSystemTime(new Date('2026-12-02T08:00:00Z'));
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(10);
    expect(sub()).toBe('Today');
  });

  it('the spring-forward day (2027-03-28 Europe/Amsterdam, 23 hours) flips within an hour of its midnight', async () => {
    // 00:30 local on 28 March is 23:30Z; the clock jumps at 01:00Z, so the next midnight is 22.5 hours away, not the 23.5 the clock reads.
    const { sub } = await mount(ent('sensor.next', '2027-03-29T10:00:00+00:00', { friendly_name: 'Next', device_class: 'timestamp' }, '2027-03-27T08:00:00Z'), '2027-03-27T23:30:00Z');
    expect(sub()).toBe('Tomorrow');
    // 22:30Z is half an hour past the real midnight: an uncapped timer (23.5 h) would not have fired yet.
    await vi.advanceTimersByTimeAsync(23 * 3600_000);
    expect(sub()).toBe('Today');
  });

  it('leaves no timer or listener behind when it leaves the page', async () => {
    const { el } = await mount(ent('binary_sensor.door', 'on', { friendly_name: 'Door', device_class: 'door' }, '2026-12-01T13:02:00Z'));
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    const spy = vi.spyOn(el, 'requestUpdate');
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(2 * 24 * 3600_000);
    expect(spy).not.toHaveBeenCalled();
  });
});
