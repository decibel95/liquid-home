import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import { valveFixtures } from '../../test/cards/valve/fixtures';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots. */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;

/** A valve without a position moves for this long; one with a position moves this many percent per second. */
const WINDOW_MS = 1400;
const SPEED = 30;

interface Cell {
  key: string;
  fixture: HassEntity;
  config?: Record<string, unknown>;
}

/** The fixtures of the card: valve without position, with position, moving, gas (compact), unavailable. */
const CELLS: readonly Cell[] = [
  { key: 'no-position', fixture: valveFixtures.noPosition },
  { key: 'position', fixture: valveFixtures.position },
  { key: 'moving', fixture: valveFixtures.moving, config: { name: 'Back Garden (moving)' } },
  { key: 'gas', fixture: valveFixtures.gas, config: { size: 'compact' } },
  { key: 'unavailable', fixture: valveFixtures.unavailable },
];

/**
 * Dev harness slot of the valve card: the fixture valves on dark and on light glass. The fake HA moves a valve: one
 * without a position takes 1.4 s to open or close, one with a position moves 30 % a second towards its target; stop
 * halts it. `?fail=1` fails every call. Each glass row has its own entity copies, so a tap on dark glass does not move
 * the light card.
 */
export const mount: SlotMount = (ctx) => {
  const params = new URLSearchParams(location.search);
  const fail = params.get('fail') === '1';
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  const states: Record<string, HassEntity> = {};
  const targets: Record<string, number> = {};
  const idOf = (glass: string, id: string) => `${id}_${glass}`;
  for (const glass of glasses)
    for (const c of CELLS) {
      const id = idOf(glass, c.fixture.entity_id);
      states[id] = { ...c.fixture, entity_id: id };
      // The moving fixture heads for fully open.
      if (c.key === 'moving') targets[id] = 100;
    }

  const cards: Card[] = [];
  const build = (): HomeAssistant =>
    ({
      ...ctx.hass,
      states: { ...ctx.hass.states, ...states },
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        if (domain !== 'valve') return ctx.hass.callService(domain, service, data);
        ctx.log(`valve.${service} ${JSON.stringify(data)}`);
        if (fail) throw new Error('fake failure');
        const id = String(data.entity_id);
        const s = states[id];
        if (!s) return;
        const hasPos = typeof s.attributes.current_position === 'number';
        const pos = Number(s.attributes.current_position ?? (s.state === 'open' ? 100 : 0));
        if (service === 'stop_valve') {
          delete targets[id];
          states[id] = { ...s, state: hasPos && pos > 0 ? 'open' : s.state === 'opening' ? 'open' : 'closed' };
        } else if (hasPos) {
          targets[id] = service === 'open_valve' ? 100 : service === 'close_valve' ? 0 : Number(data.position);
        } else {
          const opening = service === 'open_valve';
          if ((opening && s.state === 'open') || (!opening && s.state === 'closed')) return;
          states[id] = { ...s, state: opening ? 'opening' : 'closing' };
          setTimeout(() => {
            states[id] = { ...states[id], state: opening ? 'open' : 'closed' };
            publish();
          }, WINDOW_MS);
        }
        publish();
      },
    }) as unknown as HomeAssistant;
  let hass = build();
  const publish = () => {
    hass = build();
    for (const c of cards) c.hass = hass;
  };

  // Valves with a position move towards their target.
  setInterval(() => {
    let changed = false;
    for (const [id, target] of Object.entries(targets)) {
      const s = states[id];
      const pos = Number(s.attributes.current_position);
      const next = pos < target ? Math.min(target, pos + SPEED * 0.25) : Math.max(target, pos - SPEED * 0.25);
      const done = next === target;
      if (done) delete targets[id];
      states[id] = { ...s, state: done ? (next > 0 ? 'open' : 'closed') : next > pos ? 'opening' : 'closing', attributes: { ...s.attributes, current_position: next } };
      changed = true;
    }
    if (changed) publish();
  }, 250);

  for (const glass of glasses) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '24px', alignItems: 'flex-start', padding: '24px', borderRadius: '24px', background: GROUND[glass], width: '100%', boxSizing: 'border-box' });
    for (const c of CELLS) {
      const card = document.createElement(TAGS.valve) as Card;
      card.style.width = '360px';
      card.dataset.fixture = c.key;
      card.setConfig({ type: CARD_TYPES.valve, entity: idOf(glass, c.fixture.entity_id), look: { glass }, ...c.config });
      card.hass = hass;
      cards.push(card);
      row.append(card);
    }
    ctx.container.append(row);
  }
  ctx.onHass((next) => {
    ctx.hass = next;
    hass = build();
    for (const c of cards) c.hass = hass;
  });
};
