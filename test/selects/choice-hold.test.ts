// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WriterLease, type HomeAssistant } from '@decibel95/liquid-core';
import { openChoice, selectWriters, type SelectWriter } from '../../src/selects';
import '../../src/cards/tile';
import { FIXTURES, createSim } from '../numbers/helpers';
import { nsHass } from '../cards/tile/numsel';

/** The select tile's `write_hold` and `look.motion` reach the choice list glue (BH-B 2, BH-D 5). */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
  Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true });
});
afterEach(async () => {
  document.body.innerHTML = '';
  await vi.runOnlyPendingTimersAsync();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const SPEED = 'select.lh_fixture_speed';

function mount(sim: ReturnType<typeof createSim>, config?: Record<string, unknown>) {
  const owner = document.createElement('div') as unknown as HTMLElement & { hass: HomeAssistant; _config?: Record<string, unknown> };
  owner.attachShadow({ mode: 'open' }).innerHTML = '<div class="tile g-dark"><button class="body">Speed</button></div>';
  owner.hass = sim.hass;
  sim.onHass((hass) => (owner.hass = hass));
  if (config) owner._config = config;
  owner.getBoundingClientRect = () => ({ top: 100, bottom: 144, left: 20, right: 320, width: 300, height: 44, x: 20, y: 100, toJSON() {} }) as DOMRect;
  document.body.append(owner);
  return { owner, button: owner.shadowRoot!.querySelector('button') as HTMLButtonElement };
}

const choiceEl = (owner: HTMLElement) => owner.shadowRoot!.querySelector('liquid-home-choice') as (HTMLElement & { updateComplete: Promise<boolean>; _motion?: string }) | null;

/** Picks 'high' from the list (HA never confirms it), then another client sets 'low' `afterMs` later; returns what the writer shows. */
async function shownAfterExternal(config: Record<string, unknown> | undefined, afterMs: number): Promise<string | undefined> {
  const sim = createSim([FIXTURES.speed()], { echoMs: null });
  const { owner, button } = mount(sim, config);
  const lease = new WriterLease<SelectWriter>(selectWriters, () => {});
  const w = lease.get(SPEED);
  w.hass = sim.hass;
  sim.onHass((hass) => w.observe(hass));
  openChoice(owner, SPEED, button);
  await choiceEl(owner)!.updateComplete;
  const row = choiceEl(owner)!.shadowRoot!.querySelector<HTMLElement>('.mitem[data-value="high"]')!;
  row.click();
  await vi.advanceTimersByTimeAsync(300);
  expect(sim.calls.map((c) => c.data.option)).toEqual(['high']);
  await vi.advanceTimersByTimeAsync(afterMs);
  sim.external(SPEED, { state: 'low' });
  const shown = w.option;
  lease.release();
  return shown;
}

describe('select write_hold reaches the writer (BH-B 2, GD7-15)', () => {
  it('write_hold 0 follows every echo', async () => {
    expect(await shownAfterExternal({ write_hold: 0 }, 1)).toBe('low');
  });

  it('write_hold 60 holds the picked option until 60 s', async () => {
    expect(await shownAfterExternal({ write_hold: 60 }, 20000)).toBe('high');
  });

  it('write_hold 60 lets go after 60 s', async () => {
    expect(await shownAfterExternal({ write_hold: 60 }, 70000)).toBe('low');
  });

  it('an owner without a write_hold key (a badge) uses the default of 10 s', async () => {
    expect(await shownAfterExternal(undefined, 20000)).toBe('low');
  });
});

describe('look.motion of the owner config (BH-D 5)', () => {
  it('minimal reaches the list; without a look it stays unset', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const a = mount(sim, { look: { motion: 'minimal' } });
    openChoice(a.owner, SPEED, a.button);
    expect(choiceEl(a.owner)!._motion).toBe('minimal');
    const b = mount(sim, { look: { motion: 'rich' } });
    openChoice(b.owner, SPEED, b.button);
    expect(choiceEl(b.owner)!._motion).toBeUndefined();
  });
});

/** Opens the list under `owner`, picks `value`, and returns the hold the shared writer has after the pick. */
async function holdAfterPick(w: SelectWriter, sim: ReturnType<typeof createSim>, config: Record<string, unknown> | undefined, value: string): Promise<number> {
  const { owner, button } = mount(sim, config);
  openChoice(owner, SPEED, button);
  await choiceEl(owner)!.updateComplete;
  choiceEl(owner)!.shadowRoot!.querySelector<HTMLElement>(`.mitem[data-value="${value}"]`)!.click();
  await vi.advanceTimersByTimeAsync(10);
  return w.hold;
}

describe('the shared writer takes the hold of the owner that picks', () => {
  it('a tile with write_hold 60 picks, then an owner without a write_hold key picks: the default of 10 s', async () => {
    const sim = createSim([FIXTURES.speed()], { echoMs: null });
    const lease = new WriterLease<SelectWriter>(selectWriters, () => {});
    const w = lease.get(SPEED);
    w.hass = sim.hass;
    expect(await holdAfterPick(w, sim, { write_hold: 60 }, 'high')).toBe(60);
    expect(await holdAfterPick(w, sim, { look: { motion: 'rich' } }, 'low')).toBe(10);
    lease.release();
  });

  it('two tiles with write_hold 60, then one without: 60, 60, 10; and 0 stays 0', async () => {
    const sim = createSim([FIXTURES.speed()], { echoMs: null });
    const lease = new WriterLease<SelectWriter>(selectWriters, () => {});
    const w = lease.get(SPEED);
    w.hass = sim.hass;
    expect(await holdAfterPick(w, sim, { write_hold: 60 }, 'high')).toBe(60);
    expect(await holdAfterPick(w, sim, { write_hold: 60 }, 'low')).toBe(60);
    expect(await holdAfterPick(w, sim, {}, 'high')).toBe(10);
    expect(await holdAfterPick(w, sim, { write_hold: 0 }, 'low')).toBe(0);
    lease.release();
  });
});

describe('a real liquid-home-tile (its config field is the one the list reads)', () => {
  it('a select tile with write_hold 60 and look.motion minimal hands both to the list', async () => {
    const ns = nsHass();
    const tile = document.createElement('liquid-home-tile') as unknown as HTMLElement & { hass: unknown; _width: number; setConfig(c: unknown): void; updateComplete: Promise<boolean> };
    tile.setConfig({ type: 'custom:liquid-home-tile', entity: ns.ids.speed, write_hold: 60, look: { motion: 'minimal' } });
    tile.hass = ns.hass;
    tile._width = 384;
    document.body.append(tile);
    const lease = new WriterLease<SelectWriter>(selectWriters, () => {});
    const w = lease.get(ns.ids.speed);
    await tile.updateComplete;
    const chip = tile.shadowRoot!.querySelector<HTMLElement>('button.chip')!;
    chip.click();
    const el = choiceEl(tile)!;
    await el.updateComplete;
    expect(el._motion).toBe('minimal');
    el.shadowRoot!.querySelector<HTMLElement>('.mitem:not([aria-checked="true"])')!.click();
    await vi.advanceTimersByTimeAsync(10);
    expect(w.hold).toBe(60);
    lease.release();
  });
});
