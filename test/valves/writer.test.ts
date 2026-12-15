import { describe, expect, it, vi } from 'vitest';
import { sendValve, valveCall, wholePosition } from '../../src/valves/writer';

describe('wholePosition', () => {
  it('rounds and clamps to 0 to 100', () => {
    expect(wholePosition(40)).toBe(40);
    expect(wholePosition(40.4)).toBe(40);
    expect(wholePosition(40.5)).toBe(41);
    expect(wholePosition(0)).toBe(0);
    expect(wholePosition(100)).toBe(100);
    expect(wholePosition(-1)).toBe(0);
    expect(wholePosition(101)).toBe(100);
  });
});

describe('valveCall', () => {
  it('open, close and stop carry the entity only', () => {
    expect(valveCall('open_valve', 'valve.a')).toEqual({ domain: 'valve', service: 'open_valve', data: { entity_id: 'valve.a' } });
    expect(valveCall('close_valve', 'valve.a')).toEqual({ domain: 'valve', service: 'close_valve', data: { entity_id: 'valve.a' } });
    expect(valveCall('stop_valve', 'valve.a')).toEqual({ domain: 'valve', service: 'stop_valve', data: { entity_id: 'valve.a' } });
  });
  it('ignores a position for the services that take none', () => {
    expect(valveCall('open_valve', 'valve.a', 50).data).toEqual({ entity_id: 'valve.a' });
  });
  it('set_valve_position carries a whole position', () => {
    expect(valveCall('set_valve_position', 'valve.a', 70.4)).toEqual({ domain: 'valve', service: 'set_valve_position', data: { entity_id: 'valve.a', position: 70 } });
    expect(valveCall('set_valve_position', 'valve.a', 0).data.position).toBe(0);
    expect(valveCall('set_valve_position', 'valve.a', 120).data.position).toBe(100);
  });
});

describe('sendValve', () => {
  it('calls hass.callService with the domain, the service and the data', async () => {
    const callService = vi.fn().mockResolvedValue(undefined);
    await sendValve({ callService }, 'set_valve_position', 'valve.b', 25);
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith('valve', 'set_valve_position', { entity_id: 'valve.b', position: 25 });
  });
  it('rejects with the error of HA', async () => {
    const callService = vi.fn().mockRejectedValue(new Error('refused'));
    await expect(sendValve({ callService }, 'open_valve', 'valve.b')).rejects.toThrow('refused');
  });
  it('accepts a callService that answers nothing', async () => {
    const callService = vi.fn().mockReturnValue(undefined);
    await expect(sendValve({ callService }, 'stop_valve', 'valve.b')).resolves.toBeUndefined();
    expect(callService).toHaveBeenCalledWith('valve', 'stop_valve', { entity_id: 'valve.b' });
  });
});
