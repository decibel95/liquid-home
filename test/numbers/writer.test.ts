import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WriterLease } from '@decibel95/liquid-core';
import { numberWriters, type NumberWriter } from '../../src/numbers';
import { FIXTURES, createSim, lines } from './helpers';

/**
 * The shared number writers (plan 2.3.2, 2.1.4): one writer per entity for the whole bundle, five quick taps one call
 * (GD7-1 Q1 A), the local value wins until its write and echo (GD7-3 Q3 A), a failure rolls back with the fixed text and
 * one log string.
 */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(async () => {
  await vi.runOnlyPendingTimersAsync();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ID = 'input_number.lh_fixture_comfort';

/** A card's lease on the shared writer, following the sim's published hass as a tile or badge does. */
function owner(sim: ReturnType<typeof createSim>, id = ID) {
  const lease = new WriterLease<NumberWriter>(numberWriters, () => {});
  const w = lease.get(id);
  w.hass = sim.hass;
  sim.onHass((hass) => w.observe(hass));
  return { lease, w };
}

describe('number writer registry (plan 2.3.2)', () => {
  it('one writer per entity: a tile and a badge lease the same instance, the last release disposes it', () => {
    const sim = createSim([FIXTURES.comfort()]);
    const tile = owner(sim);
    const badge = owner(sim);
    expect(badge.w).toBe(tile.w);
    expect(numberWriters.refs(ID)).toBe(2);
    tile.lease.release();
    expect(numberWriters.refs(ID)).toBe(1);
    badge.lease.release();
    expect(numberWriters.refs(ID)).toBe(0);
  });

  it('two owners on one entity write once: their taps coalesce into one set_value', async () => {
    const sim = createSim([FIXTURES.comfort()]);
    const tile = owner(sim);
    const badge = owner(sim);
    expect(tile.w.step(1)).toBe(20);
    await vi.advanceTimersByTimeAsync(200);
    expect(badge.w.step(1)).toBe(20.5);
    await vi.advanceTimersByTimeAsync(499);
    expect(sim.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(lines(sim.calls)).toEqual(['input_number.set_value {"entity_id":"input_number.lh_fixture_comfort","value":20.5}']);
    tile.lease.release();
    badge.lease.release();
  });

  it('a number entity writes number.set_value', async () => {
    const sim = createSim([FIXTURES.volume()]);
    const { w, lease } = owner(sim, 'number.lh_fixture_volume');
    w.setValue(60);
    await vi.advanceTimersByTimeAsync(500);
    expect(lines(sim.calls)).toEqual(['number.set_value {"entity_id":"number.lh_fixture_volume","value":60}']);
    lease.release();
  });
});

describe('number coalescing (GD7-1 Q1 A)', () => {
  it('five quick taps: the readout moves at once, one set_value 500 ms after the last tap', async () => {
    const sim = createSim([FIXTURES.comfort()]);
    const { w, lease } = owner(sim);
    const shown: (number | undefined)[] = [];
    for (let i = 0; i < 5; i++) {
      w.step(1);
      shown.push(w.value);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(shown).toEqual([20, 20.5, 21, 21.5, 22]);
    expect(sim.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(399);
    expect(sim.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(lines(sim.calls)).toEqual(['input_number.set_value {"entity_id":"input_number.lh_fixture_comfort","value":22}']);
    lease.release();
  });

  it('snaps and clamps before the write: a tap at the maximum sends nothing, 0.1 steps never send float noise', async () => {
    const top = createSim([{ ...FIXTURES.comfort(), state: '25' }]);
    const a = owner(top);
    expect(a.w.step(1)).toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(top.calls).toEqual([]);
    a.lease.release();

    const fine = createSim([{ ...FIXTURES.pwm(), entity_id: 'number.lh_fixture_fine', state: '0.1', attributes: { min: 0, max: 1, step: 0.1 } }], { echoMs: null });
    const b = owner(fine, 'number.lh_fixture_fine');
    b.w.step(1);
    b.w.step(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(fine.calls.map((c) => c.data.value)).toEqual([0.3]);
    b.lease.release();
  });
});

describe('local value wins until write and echo (GD7-3 Q3 A)', () => {
  it('an external change while a coalesce is pending does not move the readout; after the echo the tile follows HA', async () => {
    const sim = createSim([FIXTURES.comfort()]);
    const { w, lease } = owner(sim);
    w.step(1);
    await vi.advanceTimersByTimeAsync(100);
    sim.external(ID, { state: '17' });
    expect(w.value).toBe(20);
    await vi.advanceTimersByTimeAsync(400);
    // The write went out at 500 ms; HA has not echoed yet: still the local value.
    expect(lines(sim.calls)).toEqual(['input_number.set_value {"entity_id":"input_number.lh_fixture_comfort","value":20}']);
    expect(w.value).toBe(20);
    // The echo (250 ms after the write) reports 20; from there the tile follows HA.
    await vi.advanceTimersByTimeAsync(250);
    expect(w.value).toBe(20);
    sim.external(ID, { state: '18' });
    expect(w.value).toBe(18);
    lease.release();
  });
});

describe('a failed write (plan 2.1.4 failure rule)', () => {
  it('rolls back to the HA state, sets the fixed text, logs one string without the error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const sim = createSim([FIXTURES.comfort()]);
    const { w, lease } = owner(sim);
    sim.failNext();
    w.step(1);
    expect(w.value).toBe(20);
    await vi.advanceTimersByTimeAsync(500);
    expect(w.value).toBe(19.5);
    expect(w.error).toBe('Command failed');
    expect(log.mock.calls).toEqual([['liquid-home: service call failed (home_assistant_error)']]);
    expect(JSON.stringify(log.mock.calls)).not.toContain('SECRET-RAW-ERROR');
    await vi.advanceTimersByTimeAsync(6000);
    expect(w.error).toBeNull();
    lease.release();
  });

  it('the fixed text follows the language', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const sim = createSim([FIXTURES.comfort()], { language: 'nl' });
    const { w, lease } = owner(sim);
    sim.failNext();
    w.step(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(w.error).toBe('Opdracht mislukt');
    lease.release();
  });
});
