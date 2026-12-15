import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots. */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;

/** A small picture drawn inline, so the slot needs no file. */
const AVATAR = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#7c93b8"/><circle cx="32" cy="25" r="11" fill="#e8edf5"/><path d="M10 60c2-14 12-20 22-20s20 6 22 20z" fill="#e8edf5"/></svg>')}`;

/**
 * Dev harness slot of the person card (P7-TOK-1, P7-COL-1, P7-CHO-1 A, P7-CHO-2 A): compact 56 and default 120 persons
 * at home with a picture, away with a picture, in a zone, away without a picture, unknown and unavailable, with the
 * battery pill in its three bands, on dark and on light glass. Tap opens more-info (logged).
 */
export const mount: SlotMount = (ctx) => {
  const at = (h: number, m: number) => new Date(Date.UTC(2026, 11, 15, h, m)).toISOString();
  const person = (id: string, name: string, state: string, since: string, extra: Record<string, unknown> = {}): HassEntity => ({
    entity_id: `person.${id}`,
    state,
    attributes: { friendly_name: name, device_trackers: [`device_tracker.phone_${id}`], ...extra },
    last_changed: since,
    last_updated: since,
  });
  const battery = (id: string, value: string): HassEntity => ({
    entity_id: `sensor.phone_${id}_battery`,
    state: value,
    attributes: { friendly_name: `Phone ${id} battery`, device_class: 'battery', unit_of_measurement: '%' },
    last_changed: at(8, 0),
    last_updated: at(8, 0),
  });
  const people: Array<[string, string, string, string, Record<string, unknown>, string | undefined]> = [
    ['anne', 'Anne', 'home', at(8, 12), { entity_picture: AVATAR }, '84'],
    ['ben', 'Ben', 'not_home', at(7, 40), { entity_picture: AVATAR }, '18'],
    ['chris', 'Chris', 'Work', at(9, 5), {}, '62'],
    ['dana', 'Dana', 'not_home', at(0, 0), {}, '7'],
    ['eve', 'Eve', 'unknown', at(0, 0), {}, undefined],
    ['fay', 'Fay', 'unavailable', at(0, 0), {}, undefined],
  ];
  const states: Record<string, HassEntity> = {};
  const entities: Record<string, unknown> = {};
  const devices: Record<string, unknown> = {};
  for (const [id, name, state, since, extra, level] of people) {
    states[`person.${id}`] = person(id, name, state, since, extra);
    if (level === undefined) continue;
    states[`sensor.phone_${id}_battery`] = battery(id, level);
    entities[`device_tracker.phone_${id}`] = { entity_id: `device_tracker.phone_${id}`, device_id: `dev_${id}`, platform: 'mobile_app' };
    entities[`sensor.phone_${id}_battery`] = { entity_id: `sensor.phone_${id}_battery`, device_id: `dev_${id}`, platform: 'mobile_app' };
    devices[`dev_${id}`] = { id: `dev_${id}`, name: 'Phone' };
  }
  const build = (base: HomeAssistant): HomeAssistant =>
    ({
      ...base,
      states: { ...base.states, ...states },
      entities: { ...base.entities, ...entities },
      devices: { ...base.devices, ...devices },
    }) as unknown as HomeAssistant;
  const cards: Card[] = [];
  for (const glass of ['dark', 'light'] as const) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '12px', padding: '24px', borderRadius: '24px', background: GROUND[glass], width: '100%', boxSizing: 'border-box' });
    for (const [id, , , , , level] of people) {
      for (const size of level === undefined ? (['compact'] as const) : (['compact', 'default'] as const)) {
        const card = document.createElement(TAGS.person) as Card;
        card.style.width = size === 'compact' ? '175px' : '358px';
        card.setConfig({ type: CARD_TYPES.person, entity: `person.${id}`, size, look: { glass } });
        card.hass = build(ctx.hass);
        card.addEventListener('hass-more-info', (e) => ctx.log(`more-info ${(e as CustomEvent).detail.entityId}`));
        cards.push(card);
        row.append(card);
      }
    }
    ctx.container.append(row);
  }
  ctx.onHass((next) => {
    for (const c of cards) c.hass = build(next);
  });
};
