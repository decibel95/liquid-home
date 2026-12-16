import { describe, expect, it, vi } from 'vitest';
import { VACUUM_SERVICE, sendFanSpeed, sendVacuum, type RobotAction } from '../../src/vacuums';

const hassOf = (fail = false) => ({ callService: vi.fn(async () => { if (fail) throw new Error('boom'); }) });

describe('vacuum writer', () => {
  it('names the vacuum service of each button', () => {
    expect(VACUUM_SERVICE).toEqual({ start: 'start', pause: 'pause', stop: 'stop', dock: 'return_to_base' });
  });

  it.each([
    ['start', 'start'],
    ['pause', 'pause'],
    ['stop', 'stop'],
    ['dock', 'return_to_base'],
  ] as [RobotAction, string][])('%s calls vacuum.%s on the entity only', async (action, service) => {
    const hass = hassOf();
    expect(await sendVacuum(hass, 'vacuum.demo', action)).toBe(true);
    expect(hass.callService).toHaveBeenCalledTimes(1);
    expect(hass.callService).toHaveBeenCalledWith('vacuum', service, { entity_id: 'vacuum.demo' });
  });

  it('sends the raw fan speed, whatever the card shows for it', async () => {
    const hass = { callService: vi.fn(async () => undefined) };
    expect(await sendFanSpeed(hass as never, 'vacuum.demo', 'max_plus')).toBe(true);
    expect(hass.callService).toHaveBeenCalledWith('vacuum', 'set_fan_speed', { entity_id: 'vacuum.demo', fan_speed: 'max_plus' });
  });

  it('sets the fan speed as listed, with the entity', async () => {
    const hass = hassOf();
    expect(await sendFanSpeed(hass, 'vacuum.demo', 'Turbo')).toBe(true);
    expect(hass.callService).toHaveBeenCalledWith('vacuum', 'set_fan_speed', { entity_id: 'vacuum.demo', fan_speed: 'Turbo' });
  });

  it('answers false and throws nothing when HA refuses', async () => {
    expect(await sendVacuum(hassOf(true), 'vacuum.demo', 'start')).toBe(false);
    expect(await sendFanSpeed(hassOf(true), 'vacuum.demo', 'Max')).toBe(false);
  });

  it('accepts a callService that answers nothing', async () => {
    const hass = { callService: vi.fn(() => undefined) };
    expect(await sendVacuum(hass, 'vacuum.demo', 'pause')).toBe(true);
  });
});
