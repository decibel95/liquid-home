import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import { ALL_FEATURES, demoItems, todoEntity } from '../../test/cards/todo/fixtures';
import { TODO_FEATURE, type TodoItem } from '../../src/todos/model';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots. */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;

/** One fake list: its items, its subscribers and the services that change it. */
interface FakeList {
  items: TodoItem[];
  listeners: Set<(message: unknown) => void>;
}

/**
 * Dev harness slot of the to-do card: a full shopping list (overdue, today and undated items, two completed), the same
 * with Completed hidden and no due dates, a read only list (no add, check or remove) and an unavailable list, on dark and
 * on light glass. The slot fakes HA's `todo/item/subscribe` and the todo services, so check, add, remove and clear
 * completed work against local data.
 */
export const mount: SlotMount = (ctx) => {
  const lists: Record<string, FakeList> = {};
  const states: Record<string, HassEntity> = {};
  const add = (id: string, features: number, items: TodoItem[], state?: string) => {
    states[id] = todoEntity(id, { features, state });
    lists[id] = { items, listeners: new Set() };
  };
  const cardsSpec: { id: string; config: Record<string, unknown> }[] = [];
  const glasses = ['dark', 'light'] as const;
  for (const glass of glasses) {
    const shop = `todo.lh_fixture_shopping_${glass}`;
    const hidden = `todo.lh_fixture_chores_${glass}`;
    const readOnly = `todo.lh_fixture_readonly_${glass}`;
    const off = `todo.lh_fixture_off_${glass}`;
    add(shop, ALL_FEATURES, demoItems());
    add(hidden, ALL_FEATURES, demoItems());
    add(readOnly, TODO_FEATURE.SET_DUE_DATE, demoItems());
    add(off, ALL_FEATURES, [], 'unavailable');
    cardsSpec.push({ id: shop, config: { entity: shop, look: { glass } } });
    cardsSpec.push({ id: hidden, config: { entity: hidden, name: 'Chores', completed: 'hidden', show_due: false, look: { glass } } });
    cardsSpec.push({ id: readOnly, config: { entity: readOnly, name: 'Read only', look: { glass } } });
    cardsSpec.push({ id: off, config: { entity: off, look: { glass } } });
  }
  const push = (id: string) => {
    const list = lists[id];
    for (const l of list.listeners) l({ items: list.items });
  };
  const connection = {
    subscribeMessage: async (cb: (message: unknown) => void, msg: { entity_id: string }) => {
      const list = lists[msg.entity_id];
      list.listeners.add(cb);
      cb({ items: list.items });
      return () => {
        list.listeners.delete(cb);
      };
    },
  };
  let seq = 100;
  const callService = async (domain: string, service: string, data: Record<string, unknown> = {}) => {
    if (domain !== 'todo') return;
    ctx.log(`todo.${service} ${JSON.stringify(data)}`);
    const id = String(data.entity_id);
    const list = lists[id];
    if (!list) return;
    if (service === 'add_item') list.items = [...list.items, { uid: `n${seq++}`, summary: String(data.item), status: 'needs_action' }];
    else if (service === 'update_item') list.items = list.items.map((i) => (i.uid === data.item ? { ...i, status: data.status as TodoItem['status'] } : i));
    else if (service === 'remove_item') list.items = list.items.filter((i) => i.uid !== data.item);
    else if (service === 'remove_completed_items') list.items = list.items.filter((i) => i.status !== 'completed');
    push(id);
  };
  const build = (base: HomeAssistant): HomeAssistant =>
    ({ ...base, states: { ...base.states, ...states }, connection, callService }) as unknown as HomeAssistant;

  const cards: Card[] = [];
  for (const glass of glasses) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '24px', padding: '24px', borderRadius: '24px', background: GROUND[glass], width: '100%', boxSizing: 'border-box' });
    for (const spec of cardsSpec.filter((c) => c.id.endsWith(`_${glass}`))) {
      const card = document.createElement(TAGS.todo) as Card;
      card.style.width = '360px';
      card.setConfig({ type: CARD_TYPES.todo, ...spec.config });
      card.hass = build(ctx.hass);
      cards.push(card);
      row.append(card);
    }
    ctx.container.append(row);
  }
  ctx.onHass((next) => {
    const merged = build(next);
    for (const c of cards) c.hass = merged;
  });
};
