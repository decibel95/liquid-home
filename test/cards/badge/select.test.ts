// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { WriterLease, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import '../../../src/cards/badge';
import { selectWriters, type SelectWriter } from '../../../src/selects';
import { FIXTURES, createSim } from '../../numbers/helpers';
import { $ } from '../tile/helpers';

/**
 * The select badge on H2's real producers, writer and choice list (plan 2.3.2, Round 3): one shared writer per entity
 * (a pick is one write), the optimistic pick on the badge before the echo, the lease released on disconnect and on an
 * entity change, `observe(hass)` on every hass update (an open list refreshes in place, Q9), `closeChoice` when the
 * entity changes, the badge name as the 4th argument of `openChoice`. Nothing here is mocked except HA itself.
 */

const SPEED = 'select.lh_fixture_speed';
const PROGRAM = 'input_select.lh_fixture_program';
const format = (s: HassEntity, state?: string) => (state !== undefined ? `Label ${state}` : `Label state ${s.state}`);

type Badge = HTMLElement & { hass: HomeAssistant; updateComplete: Promise<boolean>; setConfig(c: Record<string, unknown>): void };

/** A select badge on the simulated HA (no echo unless the test publishes one with `sim.external`), fed with every hass. */
function setup(cfg: Record<string, unknown> = {}, entity = SPEED, opts: { echoMs?: number | null } = {}) {
  const sim = createSim([FIXTURES.speed(), FIXTURES.program()], { format, echoMs: opts.echoMs === undefined ? null : opts.echoMs });
  const badge = document.createElement('liquid-home-badge') as Badge;
  badge.setConfig({ type: 'custom:liquid-home-badge', entity, look: { glass: 'dark' }, ...cfg });
  badge.hass = sim.hass;
  sim.onHass((hass) => (badge.hass = hass));
  document.body.append(badge);
  return { badge, sim };
}

const button = (b: Badge) => $(b, 'button.badge') as HTMLButtonElement;
const value = (b: Badge) => ($(b, '.v')?.textContent ?? '').trim();
const choiceEl = (b: Badge) => b.shadowRoot!.querySelector('liquid-home-choice') as (HTMLElement & { updateComplete: Promise<boolean> }) | null;
const panel = (b: Badge) => choiceEl(b)?.shadowRoot?.querySelector('.lc-pop') as HTMLElement | null | undefined;
const rows = (b: Badge) => [...(panel(b)?.querySelectorAll<HTMLElement>('.mitem') ?? [])];
const settle = async (b: Badge) => {
  await b.updateComplete;
  await choiceEl(b)?.updateComplete;
  await Promise.resolve();
};
/** Tap the badge: the default select tap opens the choice list (D-17). */
async function openList(b: Badge) {
  button(b).click();
  await new Promise((r) => setTimeout(r, 0));
  await settle(b);
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('select badge: one shared writer, one write per pick', () => {
  it('a pick from the badge list writes the raw option once, also with a tile-like lease on the same entity', async () => {
    const { badge, sim } = setup();
    await badge.updateComplete;
    const tile = new WriterLease<SelectWriter>(selectWriters, () => {});
    tile.get(SPEED).hass = sim.hass;
    expect(selectWriters.refs(SPEED)).toBe(2);
    await openList(badge);
    expect(rows(badge).map((r) => r.dataset.value)).toEqual(['low', 'medium', 'high']);
    rows(badge)[2].click();
    await settle(badge);
    expect(sim.calls).toEqual([{ domain: 'select', service: 'select_option', data: { entity_id: SPEED, option: 'high' } }]);
    tile.release();
  });

  it('an input_select writes the raw option too', async () => {
    const { badge, sim } = setup({}, PROGRAM);
    await badge.updateComplete;
    await openList(badge);
    rows(badge)[2].click();
    await settle(badge);
    expect(sim.calls).toEqual([{ domain: 'input_select', service: 'select_option', data: { entity_id: PROGRAM, option: 'Boost' } }]);
  });
});

describe('select badge: the optimistic pick shows before the echo', () => {
  it('shows the picked option at once, keeps it through the HA state until the echo, then follows HA', async () => {
    const { badge, sim } = setup();
    await badge.updateComplete;
    expect(value(badge)).toBe('Label medium');
    await openList(badge);
    rows(badge)[2].click();
    await settle(badge);
    expect(sim.calls).toHaveLength(1);
    expect(value(badge)).toBe('Label high');
    // Another report that is not the echo (the entity still says medium): the pick stays.
    sim.external(SPEED, { attributes: { friendly_name: 'Speed' } });
    await badge.updateComplete;
    expect(value(badge)).toBe('Label high');
    // The echo: HA now says high, and the badge shows it.
    sim.external(SPEED, { state: 'high' });
    await badge.updateComplete;
    expect(value(badge)).toBe('Label high');
    // An external change afterwards shows at once (the pick no longer holds).
    sim.external(SPEED, { state: 'low' });
    await badge.updateComplete;
    expect(value(badge)).toBe('Label low');
  });

  it('shows a pick another card made on the same writer', async () => {
    const { badge, sim } = setup();
    await badge.updateComplete;
    const tile = new WriterLease<SelectWriter>(selectWriters, () => {});
    const w = tile.get(SPEED);
    w.hass = sim.hass;
    w.select('low');
    await badge.updateComplete;
    expect(value(badge)).toBe('Label low');
    tile.release();
  });

  it('an unavailable select stays the plain unavailable badge, whatever the writer holds', async () => {
    const { badge, sim } = setup();
    await badge.updateComplete;
    const tile = new WriterLease<SelectWriter>(selectWriters, () => {});
    const w = tile.get(SPEED);
    w.hass = sim.hass;
    w.select('low');
    sim.external(SPEED, { state: 'unavailable' });
    await badge.updateComplete;
    expect(button(badge).className).toContain('k-unavailable');
    expect(value(badge)).not.toBe('Label low');
    tile.release();
  });
});

describe('select badge: observe on every hass update (Q9)', () => {
  it('an open list refreshes in place when the options change', async () => {
    const { badge, sim } = setup();
    await badge.updateComplete;
    await openList(badge);
    expect(rows(badge)).toHaveLength(3);
    sim.external(SPEED, { attributes: { options: ['low', 'medium', 'high', 'turbo'] } });
    await settle(badge);
    expect(rows(badge).map((r) => r.dataset.value)).toEqual(['low', 'medium', 'high', 'turbo']);
  });
});

describe('select badge: the lease', () => {
  it('is taken while the badge is on the page and released on disconnect, taken again on reconnect', async () => {
    const { badge } = setup();
    await badge.updateComplete;
    expect(selectWriters.refs(SPEED)).toBe(1);
    badge.remove();
    expect(selectWriters.refs(SPEED)).toBe(0);
    document.body.append(badge);
    await badge.updateComplete;
    expect(selectWriters.refs(SPEED)).toBe(1);
  });

  it('is released when the entity changes, and the new entity is taken at the next draw', async () => {
    const { badge } = setup();
    await badge.updateComplete;
    expect(selectWriters.refs(SPEED)).toBe(1);
    badge.setConfig({ type: 'custom:liquid-home-badge', entity: PROGRAM, look: { glass: 'dark' } });
    expect(selectWriters.refs(SPEED)).toBe(0);
    await badge.updateComplete;
    expect(selectWriters.refs(PROGRAM)).toBe(1);
  });

  it('is released when the badge becomes another domain, and the same entity keeps it', async () => {
    const { badge } = setup();
    await badge.updateComplete;
    badge.setConfig({ type: 'custom:liquid-home-badge', entity: SPEED, name: 'Fan speed', look: { glass: 'dark' } });
    expect(selectWriters.refs(SPEED)).toBe(1);
    badge.setConfig({ type: 'custom:liquid-home-badge', entity: 'sensor.other', look: { glass: 'dark' } });
    expect(selectWriters.refs(SPEED)).toBe(0);
  });

  it('a non-select badge never takes a writer', async () => {
    const { badge } = setup({}, 'number.lh_fixture_volume');
    await badge.updateComplete;
    expect(selectWriters.refs('number.lh_fixture_volume')).toBe(0);
  });
});

describe('select badge: the entity changes while the list is open', () => {
  it('closeChoice closes the list, so it can never write the old entity', async () => {
    const { badge, sim } = setup();
    await badge.updateComplete;
    await openList(badge);
    expect(panel(badge)).not.toBeNull();
    badge.setConfig({ type: 'custom:liquid-home-badge', entity: PROGRAM, look: { glass: 'dark' } });
    await settle(badge);
    await Promise.resolve();
    expect(choiceEl(badge)).toBeNull();
    expect(sim.calls).toEqual([]);
  });

  it('a setConfig that keeps the entity leaves the list open', async () => {
    const { badge } = setup();
    await badge.updateComplete;
    await openList(badge);
    badge.setConfig({ type: 'custom:liquid-home-badge', entity: SPEED, name: 'Fan speed', look: { glass: 'dark' } });
    await settle(badge);
    expect(panel(badge)).not.toBeNull();
  });
});

describe('select badge: the name argument of openChoice', () => {
  it('labels the list with the badge name', async () => {
    const { badge } = setup({ name: 'Fan speed' });
    await badge.updateComplete;
    await openList(badge);
    expect(panel(badge)?.getAttribute('aria-label')).toBe('Fan speed options');
  });

  it('is the entity name when the badge has none', async () => {
    const { badge } = setup();
    await badge.updateComplete;
    await openList(badge);
    expect(panel(badge)?.getAttribute('aria-label')).toBe('Speed options');
  });
});
