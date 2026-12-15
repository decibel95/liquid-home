import { describe, expect, it, vi } from 'vitest';
import { counterCall, pressCall, sendCall, timerCall, toggleCall } from '../../src/generic/entity-writer';

const target = (id: string) => ({ entity_id: id });

describe('toggle call', () => {
  it('turns an on switch off and an off switch on, in the entity domain', () => {
    expect(toggleCall('input_boolean.guest', true)).toEqual({ domain: 'input_boolean', service: 'turn_off', data: {}, target: target('input_boolean.guest') });
    expect(toggleCall('input_boolean.guest', false)).toEqual({ domain: 'input_boolean', service: 'turn_on', data: {}, target: target('input_boolean.guest') });
    expect(toggleCall('switch.fan', true)).toMatchObject({ domain: 'switch', service: 'turn_off' });
    expect(toggleCall('automation.night', false)).toMatchObject({ domain: 'automation', service: 'turn_on' });
    expect(toggleCall('siren.alarm', false)).toMatchObject({ domain: 'siren', service: 'turn_on' });
    expect(toggleCall('remote.tv', true)).toMatchObject({ domain: 'remote', service: 'turn_off' });
    expect(toggleCall('humidifier.bedroom', false)).toMatchObject({ domain: 'humidifier', service: 'turn_on' });
  });
  it('is undefined for a domain that is no switch', () => {
    for (const id of ['button.b', 'sensor.s', 'script.s', 'timer.t', 'nothing']) expect(toggleCall(id, true)).toBeUndefined();
  });
});

describe('press call', () => {
  it('names the service of each domain', () => {
    expect(pressCall('button.restart_router')).toEqual({ domain: 'button', service: 'press', data: {}, target: target('button.restart_router') });
    expect(pressCall('input_button.bell')).toEqual({ domain: 'input_button', service: 'press', data: {}, target: target('input_button.bell') });
    expect(pressCall('script.movie_night')).toEqual({ domain: 'script', service: 'turn_on', data: {}, target: target('script.movie_night') });
    expect(pressCall('scene.cosy')).toEqual({ domain: 'scene', service: 'turn_on', data: {}, target: target('scene.cosy') });
  });
  it('is undefined for any other domain', () => {
    for (const id of ['switch.s', 'timer.t', 'counter.c', 'x']) expect(pressCall(id)).toBeUndefined();
  });
});

describe('timer calls', () => {
  it('pause, resume (timer.start) and cancel', () => {
    expect(timerCall('timer.laundry', 'pause')).toEqual({ domain: 'timer', service: 'pause', data: {}, target: target('timer.laundry') });
    expect(timerCall('timer.laundry', 'resume')).toEqual({ domain: 'timer', service: 'start', data: {}, target: target('timer.laundry') });
    expect(timerCall('timer.laundry', 'cancel')).toEqual({ domain: 'timer', service: 'cancel', data: {}, target: target('timer.laundry') });
  });
});

describe('counter calls', () => {
  it('decrement and increment', () => {
    expect(counterCall('counter.coffees', 'decrement')).toEqual({ domain: 'counter', service: 'decrement', data: {}, target: target('counter.coffees') });
    expect(counterCall('counter.coffees', 'increment')).toEqual({ domain: 'counter', service: 'increment', data: {}, target: target('counter.coffees') });
  });
});

describe('sendCall', () => {
  it('passes the four arguments to callService and resolves true', async () => {
    const callService = vi.fn().mockResolvedValue(undefined);
    expect(await sendCall({ callService }, timerCall('timer.t', 'pause'))).toBe(true);
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith('timer', 'pause', {}, { entity_id: 'timer.t' });
  });
  it('resolves true for a callService that returns nothing', async () => {
    expect(await sendCall({ callService: () => undefined }, pressCall('button.b')!)).toBe(true);
  });
  it('resolves false for a rejection and for a throw, and never leaks the error', async () => {
    expect(await sendCall({ callService: () => Promise.reject(new Error('secret 1234')) }, pressCall('button.b')!)).toBe(false);
    expect(
      await sendCall(
        {
          callService: () => {
            throw new Error('sync');
          },
        },
        pressCall('button.b')!,
      ),
    ).toBe(false);
  });
});
