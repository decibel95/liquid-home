import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots. */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;

/**
 * Dev harness slot of the heading card (P7-TOK-3, P7-CHO-4 A): type on the ground, no glass, on dark and on light. A
 * title with an icon and a path (chevron, logged navigate) and a "x of y on" text, a subtitle with figures, a subtitle
 * with a badge and the new sprout icon, a plain title.
 */
export const mount: SlotMount = (ctx) => {
  const now = new Date().toISOString();
  const s = (id: string, state: string, attributes: Record<string, unknown>): HassEntity => ({ entity_id: id, state, attributes, last_changed: now, last_updated: now });
  const members = ['light.lh_fixture_a', 'light.lh_fixture_b', 'light.lh_fixture_c', 'light.lh_fixture_d'];
  const states: Record<string, HassEntity> = Object.fromEntries(
    [
      s('light.lh_fixture_group', 'on', { friendly_name: 'Living room lights', entity_id: members }),
      s(members[0]!, 'on', { friendly_name: 'Lamp A' }),
      s(members[1]!, 'on', { friendly_name: 'Lamp B' }),
      s(members[2]!, 'off', { friendly_name: 'Lamp C' }),
      s(members[3]!, 'off', { friendly_name: 'Lamp D' }),
      s('sensor.lh_fixture_temp', '21.4', { friendly_name: 'Temperature', unit_of_measurement: '°C', device_class: 'temperature', state_class: 'measurement' }),
      s('sensor.lh_fixture_hum', '54', { friendly_name: 'Humidity', unit_of_measurement: '%', device_class: 'humidity', state_class: 'measurement' }),
      s('lawn_mower.lh_fixture_mower', 'mowing', { friendly_name: 'Mower' }),
    ].map((e) => [e.entity_id, e]),
  );
  const hass = { ...ctx.hass, states: { ...ctx.hass.states, ...states } } as unknown as HomeAssistant;
  const configs: Array<Record<string, unknown>> = [
    { title: 'Living Room', style: 'title', icon: 'sofa', navigation_path: '/home/living-room', right: 'text', text_entity: 'light.lh_fixture_group' },
    { title: 'Downstairs', style: 'subtitle', right: 'figures', figures: ['sensor.lh_fixture_temp', 'sensor.lh_fixture_hum'] },
    { title: 'Garden', style: 'subtitle', icon: 'sprout', navigation_path: '/home/garden', right: 'badges', badges: [{ entity: 'lawn_mower.lh_fixture_mower', show_name: false }] },
    { title: 'Energy', style: 'title', icon: 'zap' },
  ];
  const cards: Card[] = [];
  for (const glass of ['dark', 'light'] as const) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, { display: 'flex', flexDirection: 'column', gap: '14px', padding: '24px', borderRadius: '24px', background: GROUND[glass], width: '100%', maxWidth: '384px', boxSizing: 'border-box' });
    for (const config of configs) {
      const card = document.createElement(TAGS.heading) as Card;
      card.setConfig({ type: CARD_TYPES.heading, ...config, look: { glass } });
      card.hass = hass;
      card.addEventListener('hass-navigate', (e) => {
        e.preventDefault();
        ctx.log(`navigate ${(e as CustomEvent).detail.path}`);
      });
      cards.push(card);
      row.append(card);
    }
    ctx.container.append(row);
  }
  ctx.onHass((next) => {
    const merged = { ...next, states: { ...next.states, ...states } } as unknown as HomeAssistant;
    for (const c of cards) c.hass = merged;
  });
};
