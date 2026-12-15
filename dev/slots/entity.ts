import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots. */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;

/**
 * Dev harness slot of the entity card (P7-COL-6, P7-TOK-4, P7-CHO-5 A): two switches (the slot toggles), a button and a
 * script (press chips), a text value, the sun, a doorbell event, an unavailable entity, and the laundry timer and the
 * coffee counter at both sizes. The fake HA answers the switch, timer and counter services and the timer counts down
 * (`?latency=<ms>` sets the answer time, `?fail=1` fails every call). Each glass row has its own entity copies.
 */
export const mount: SlotMount = (ctx) => {
  const params = new URLSearchParams(location.search);
  const latency = Math.max(0, Number(params.get('latency') ?? 150) || 0);
  const fail = params.get('fail') === '1';
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  const iso = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString();
  const states: Record<string, HassEntity> = {};
  const put = (glass: string, id: string, state: string, attributes: Record<string, unknown>) => {
    const entity_id = `${id}_${glass}`;
    states[entity_id] = { entity_id, state, attributes, last_changed: iso(), last_updated: iso() };
  };
  for (const g of glasses) {
    put(g, 'input_boolean.lh_guest_mode', 'on', { friendly_name: 'Guest mode' });
    put(g, 'input_boolean.lh_holiday_mode', 'off', { friendly_name: 'Holiday mode' });
    put(g, 'button.lh_restart_router', 'unknown', { friendly_name: 'Restart router' });
    put(g, 'script.lh_movie_night', 'off', { friendly_name: 'Movie night', last_triggered: iso(-3600_000) });
    put(g, 'sun.lh_sun', 'above_horizon', { friendly_name: 'Sun' });
    put(g, 'event.lh_doorbell', iso(-1800_000), { friendly_name: 'Doorbell' });
    put(g, 'input_text.lh_wake', '06:45', { friendly_name: 'Wake-up time', icon: 'mdi:history' });
    put(g, 'input_boolean.lh_unavailable', 'unavailable', { friendly_name: 'Unavailable switch' });
    put(g, 'timer.lh_laundry', 'active', { friendly_name: 'Laundry', duration: '0:15:00', finishes_at: iso(760_000) });
    put(g, 'counter.lh_coffees', '3', { friendly_name: 'Coffees today', minimum: 0, maximum: 9, step: 1 });
  }
  const cards: Card[] = [];
  let base = ctx.hass;
  const build = (): HomeAssistant =>
    ({
      ...base,
      states: { ...base.states, ...states },
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}, target?: { entity_id?: string }) => {
        ctx.log(`${domain}.${service} ${JSON.stringify(target ?? data)}`);
        await new Promise((r) => setTimeout(r, latency));
        if (fail) throw new Error('fake failure');
        const id = String(target?.entity_id ?? data.entity_id);
        const s = states[id];
        if (!s) return;
        const set = (state: string, attributes: Record<string, unknown> = {}) => (states[id] = { ...s, state, attributes: { ...s.attributes, ...attributes }, last_changed: iso(), last_updated: iso() });
        if (service === 'turn_on') set('on');
        else if (service === 'turn_off') set('off');
        else if (service === 'press') set(iso());
        else if (domain === 'timer' && service === 'pause') {
          const left = Math.max(0, Math.ceil((Date.parse(String(s.attributes.finishes_at)) - Date.now()) / 1000));
          set('paused', { remaining: `${Math.floor(left / 3600)}:${String(Math.floor((left % 3600) / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}` });
        } else if (domain === 'timer' && service === 'start') {
          const [h, m, sec] = String(s.attributes.remaining ?? s.attributes.duration).split(':').map(Number);
          set('active', { finishes_at: iso(((h ?? 0) * 3600 + (m ?? 0) * 60 + (sec ?? 0)) * 1000) });
        } else if (domain === 'timer' && service === 'cancel') set('idle', { remaining: undefined, finishes_at: undefined });
        else if (domain === 'counter') set(String(Number(s.state) + (service === 'increment' ? 1 : -1)));
        publish();
      },
    }) as unknown as HomeAssistant;
  const publish = () => {
    const hass = build();
    for (const c of cards) c.hass = hass;
  };
  const tiles: Array<[string, Record<string, unknown>, string]> = [
    ['input_boolean.lh_guest_mode', {}, '175px'],
    ['input_boolean.lh_holiday_mode', {}, '175px'],
    ['button.lh_restart_router', {}, '175px'],
    ['script.lh_movie_night', {}, '175px'],
    ['input_text.lh_wake', {}, '175px'],
    ['sun.lh_sun', {}, '175px'],
    ['event.lh_doorbell', {}, '175px'],
    ['input_boolean.lh_unavailable', {}, '175px'],
    ['timer.lh_laundry', {}, '358px'],
    ['timer.lh_laundry', { size: 'default' }, '358px'],
    ['counter.lh_coffees', {}, '358px'],
    ['counter.lh_coffees', { size: 'default' }, '358px'],
  ];
  for (const glass of glasses) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '12px', padding: '24px', borderRadius: '24px', background: GROUND[glass], width: '100%', boxSizing: 'border-box' });
    for (const [id, extra, width] of tiles) {
      const card = document.createElement(TAGS.entity) as Card;
      card.style.width = width;
      card.setConfig({ type: CARD_TYPES.entity, entity: `${id}_${glass}`, look: { glass }, ...extra });
      cards.push(card);
      row.append(card);
    }
    ctx.container.append(row);
  }
  publish();
  ctx.onHass((next) => {
    base = next;
    publish();
  });
};
