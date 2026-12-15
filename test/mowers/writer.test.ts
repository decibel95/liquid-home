import { describe, expect, it, vi } from 'vitest';
import { MOWER_SERVICE, sendMower } from '../../src/mowers';

const hassOf = (fail = false) => ({ callService: vi.fn(async () => { if (fail) throw new Error('boom'); }) });

describe('mower writer', () => {
  it('names the lawn_mower service of each button, and has no stop', () => {
    expect(MOWER_SERVICE).toEqual({ start: 'start_mowing', pause: 'pause', dock: 'dock' });
  });

  it.each([
    ['start', 'start_mowing'],
    ['pause', 'pause'],
    ['dock', 'dock'],
  ] as const)('%s calls lawn_mower.%s on the entity only', async (action, service) => {
    const hass = hassOf();
    expect(await sendMower(hass, 'lawn_mower.demo', action)).toBe(true);
    expect(hass.callService).toHaveBeenCalledTimes(1);
    expect(hass.callService).toHaveBeenCalledWith('lawn_mower', service, { entity_id: 'lawn_mower.demo' });
  });

  it('answers false and throws nothing when HA refuses', async () => {
    expect(await sendMower(hassOf(true), 'lawn_mower.demo', 'start')).toBe(false);
  });

  it('accepts a callService that answers nothing', async () => {
    expect(await sendMower({ callService: vi.fn(() => undefined) }, 'lawn_mower.demo', 'dock')).toBe(true);
  });
});
