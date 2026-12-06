// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import '../../src/index';
import { selectWriters } from '../../src/selects';
import { FIXTURES, createSim } from '../numbers/helpers';

/**
 * H10 (RM1 LOW): a REAL select tile and a REAL select badge on one page, on one entity. Nothing is mocked except HA:
 * the two cards share one choice list (at most one open) and one SelectWriter, so one pick is one select_option, and the
 * tile closes its own list when its entity changes (the list never writes the old entity).
 */

const SPEED = 'select.lh_fixture_speed';
const PROGRAM = 'input_select.lh_fixture_program';
type Card = HTMLElement & { hass: HomeAssistant; updateComplete: Promise<boolean>; setConfig(c: Record<string, unknown>): void };

const lists = (card: Card) => [...card.shadowRoot!.querySelectorAll('liquid-home-choice')] as (HTMLElement & { updateComplete: Promise<boolean> })[];
const rows = (card: Card) => [...(lists(card)[0]?.shadowRoot?.querySelectorAll<HTMLElement>('.mitem') ?? [])];
const idle = () => new Promise((r) => setTimeout(r, 0));
async function settle(...cards: Card[]) {
  for (const c of cards) {
    await c.updateComplete;
    for (const l of lists(c)) await l.updateComplete;
  }
  await idle();
}

function page(opts: { echoMs?: number | null } = {}) {
  const sim = createSim([FIXTURES.speed(), FIXTURES.program()], { echoMs: opts.echoMs === undefined ? null : opts.echoMs, format: (s, state) => `L ${state ?? s.state}` });
  const tile = document.createElement('liquid-home-tile') as Card;
  tile.setConfig({ type: 'custom:liquid-home-tile', entity: SPEED, look: { glass: 'dark' } });
  const badge = document.createElement('liquid-home-badge') as Card;
  badge.setConfig({ type: 'custom:liquid-home-badge', entity: SPEED, look: { glass: 'dark' } });
  for (const c of [tile, badge]) c.hass = sim.hass;
  sim.onHass((h) => {
    tile.hass = h;
    badge.hass = h;
  });
  document.body.append(tile, badge);
  const open = async (card: Card, sel: string) => {
    (card.shadowRoot!.querySelector(sel) as HTMLElement).click();
    await idle();
    await settle(tile, badge);
  };
  return { sim, tile, badge, openTile: () => open(tile, 'button.body'), openBadge: () => open(badge, 'button.badge') };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('one select entity on a real tile and a real badge', () => {
  it('both cards hold the one SelectWriter of the entity', async () => {
    const { tile, badge } = page();
    await settle(tile, badge);
    expect(selectWriters.refs(SPEED)).toBe(2);
  });

  it('a pick from the tile list writes one select_option, and the badge shows the pick at once', async () => {
    const { sim, tile, badge, openTile } = page();
    await settle(tile, badge);
    await openTile();
    expect(rows(tile).map((r) => r.dataset.value)).toEqual(['low', 'medium', 'high']);
    rows(tile)[2].click();
    await settle(tile, badge);
    expect(sim.calls).toEqual([{ domain: 'select', service: 'select_option', data: { entity_id: SPEED, option: 'high' } }]);
    expect(badge.shadowRoot!.querySelector('.v')?.textContent?.trim()).toBe('L high');
  });

  it('a pick from the badge list writes one select_option, and the tile shows the pick at once', async () => {
    const { sim, tile, badge, openBadge } = page();
    await settle(tile, badge);
    await openBadge();
    rows(badge)[0].click();
    await settle(tile, badge);
    expect(sim.calls).toEqual([{ domain: 'select', service: 'select_option', data: { entity_id: SPEED, option: 'low' } }]);
    expect(tile.shadowRoot!.textContent).toContain('L low');
  });

  it('opening the badge list while the tile list is open leaves one list on the page', async () => {
    const { tile, badge, openTile, openBadge } = page();
    await settle(tile, badge);
    await openTile();
    expect(lists(tile)).toHaveLength(1);
    await openBadge();
    await settle(tile, badge);
    expect(lists(tile)).toHaveLength(0);
    expect(lists(badge)).toHaveLength(1);
  });

  it('re-picking the selected option from either card writes nothing', async () => {
    const { sim, tile, badge, openTile } = page();
    await settle(tile, badge);
    await openTile();
    rows(tile)[1].click();
    await settle(tile, badge);
    expect(sim.calls).toEqual([]);
  });

  it('two picks in a row (tile, then badge) are two writes, one each', async () => {
    const { sim, tile, badge, openTile, openBadge } = page({ echoMs: 0 });
    await settle(tile, badge);
    await openTile();
    rows(tile)[2].click();
    await settle(tile, badge);
    await openBadge();
    rows(badge)[0].click();
    await settle(tile, badge);
    expect(sim.calls.map((c) => c.data.option)).toEqual(['high', 'low']);
  });
});

describe('a real tile closes its choice list when its entity changes', () => {
  it('setConfig to another entity removes the open list and nothing is written', async () => {
    const { sim, tile, badge, openTile } = page();
    await settle(tile, badge);
    await openTile();
    expect(lists(tile)).toHaveLength(1);
    tile.setConfig({ type: 'custom:liquid-home-tile', entity: PROGRAM, look: { glass: 'dark' } });
    await settle(tile, badge);
    expect(lists(tile)).toHaveLength(0);
    expect(sim.calls).toEqual([]);
  });

  it('the badge list is untouched when the tile changes entity', async () => {
    const { tile, badge, openBadge } = page();
    await settle(tile, badge);
    await openBadge();
    tile.setConfig({ type: 'custom:liquid-home-tile', entity: PROGRAM, look: { glass: 'dark' } });
    await settle(tile, badge);
    expect(lists(badge)).toHaveLength(1);
  });
});
