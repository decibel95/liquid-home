import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WriterLease } from '@decibel95/liquid-core';
import { selectWriters, type SelectWriter } from '../../src/selects';
import { FIXTURES, createSim, lines } from '../numbers/helpers';

/**
 * The shared select writers (plan 2.3.2, 2.1.4): one writer per entity, so a badge and a tile write once; optimistic
 * pick, the raw option sent (GD7-9 Q10 A); a failure reverts silently with no raw error in the log.
 */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(async () => {
  await vi.runOnlyPendingTimersAsync();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ID = 'select.lh_fixture_speed';

function owner(sim: ReturnType<typeof createSim>, id = ID) {
  const lease = new WriterLease<SelectWriter>(selectWriters, () => {});
  const w = lease.get(id);
  w.hass = sim.hass;
  sim.onHass((hass) => w.observe(hass));
  return { lease, w };
}

describe('select writer registry', () => {
  it('one writer per entity: a tile and a badge lease the same instance', () => {
    const sim = createSim([FIXTURES.speed()]);
    const tile = owner(sim);
    const badge = owner(sim);
    expect(badge.w).toBe(tile.w);
    expect(selectWriters.refs(ID)).toBe(2);
    tile.lease.release();
    badge.lease.release();
    expect(selectWriters.refs(ID)).toBe(0);
  });

  it('a tile and a badge picking the same option write once', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const tile = owner(sim);
    const badge = owner(sim);
    tile.w.select('high');
    badge.w.select('high');
    await vi.advanceTimersByTimeAsync(1000);
    expect(lines(sim.calls)).toEqual(['select.select_option {"entity_id":"select.lh_fixture_speed","option":"high"}']);
    tile.lease.release();
    badge.lease.release();
  });

  it('an input_select writes input_select.select_option with the raw option', async () => {
    const sim = createSim([FIXTURES.program()]);
    const { w, lease } = owner(sim, 'input_select.lh_fixture_program');
    w.select('Boost');
    await vi.advanceTimersByTimeAsync(0);
    expect(lines(sim.calls)).toEqual(['input_select.select_option {"entity_id":"input_select.lh_fixture_program","option":"Boost"}']);
    lease.release();
  });
});

describe('optimistic pick (GD7-9 Q10 A)', () => {
  it('the pick shows at once, the raw option is sent, HA takes over after the echo', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { w, lease } = owner(sim);
    expect(w.option).toBe('medium');
    w.select('high');
    expect(w.option).toBe('high');
    await vi.advanceTimersByTimeAsync(0);
    expect(lines(sim.calls)).toEqual(['select.select_option {"entity_id":"select.lh_fixture_speed","option":"high"}']);
    await vi.advanceTimersByTimeAsync(250);
    expect(sim.states[ID].state).toBe('high');
    expect(w.option).toBe('high');
    lease.release();
  });

  it('the option equal to the state sends nothing; an option the entity does not list is never sent', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { w, lease } = owner(sim);
    w.select('medium');
    w.select('turbo');
    await vi.advanceTimersByTimeAsync(1000);
    expect(sim.calls).toEqual([]);
    expect(w.option).toBe('medium');
    lease.release();
  });

  it('pick B then back to A before the echo sends A', async () => {
    const sim = createSim([FIXTURES.speed()], { echoMs: 1000 });
    const { w, lease } = owner(sim);
    w.select('high');
    await vi.advanceTimersByTimeAsync(100);
    w.select('medium');
    await vi.advanceTimersByTimeAsync(100);
    expect(sim.calls.map((c) => c.data.option)).toEqual(['high', 'medium']);
    lease.release();
  });
});

describe('a failed pick: silent revert', () => {
  it('the chip returns to the old option, error stays null, one log string without the raw error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const sim = createSim([FIXTURES.speed()]);
    const { w, lease } = owner(sim);
    sim.failNext();
    w.select('high');
    expect(w.option).toBe('high');
    await vi.advanceTimersByTimeAsync(0);
    expect(w.option).toBe('medium');
    expect(w.error).toBeNull();
    await vi.advanceTimersByTimeAsync(7000);
    expect(w.error).toBeNull();
    expect(log.mock.calls).toEqual([['liquid-home: service call failed (home_assistant_error)']]);
    expect(JSON.stringify(log.mock.calls)).not.toContain('SECRET-RAW-ERROR');
    lease.release();
  });
});

describe('following the entity (the open list refreshes through it, GD7-8)', () => {
  it('subscribers hear about a new state object, not about every hass update', () => {
    const sim = createSim([FIXTURES.speed(), FIXTURES.program()]);
    const onChange = vi.fn();
    const lease = new WriterLease<SelectWriter>(selectWriters, onChange);
    const w = lease.get(ID);
    w.observe(sim.hass);
    expect(onChange).toHaveBeenCalledTimes(1);
    w.observe(sim.hass);
    expect(onChange).toHaveBeenCalledTimes(1);
    sim.external('input_select.lh_fixture_program', { state: 'Boost' });
    w.observe(sim.hass);
    expect(onChange).toHaveBeenCalledTimes(1);
    sim.external(ID, { attributes: { options: ['low', 'high'] } });
    w.observe(sim.hass);
    expect(onChange).toHaveBeenCalledTimes(2);
    lease.release();
  });
});
