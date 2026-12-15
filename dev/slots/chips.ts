import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots. */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;

/**
 * Dev harness slot of the chips card (P7-TOK-2, P7-CHO-3 A): a row of Liquid badges without a card behind it, gap 8,
 * wrapping, on dark and on light glass; one row in a narrow column to show the wrap. Entity ids and a badge config
 * (own name, icon and show switches) side by side.
 */
export const mount: SlotMount = (ctx) => {
  const now = new Date().toISOString();
  const s = (id: string, state: string, attributes: Record<string, unknown>): HassEntity => ({ entity_id: id, state, attributes, last_changed: now, last_updated: now });
  const states: Record<string, HassEntity> = Object.fromEntries(
    [
      s('sensor.lh_fixture_inside', '21.4', { friendly_name: 'Inside', unit_of_measurement: '°C', device_class: 'temperature', state_class: 'measurement' }),
      s('sensor.lh_fixture_outside', '7.2', { friendly_name: 'Outside', unit_of_measurement: '°C', device_class: 'temperature', state_class: 'measurement' }),
      s('light.lh_fixture_lights', 'on', { friendly_name: 'Lights' }),
      s('person.lh_fixture_person', 'home', { friendly_name: 'Anne' }),
      s('alarm_control_panel.lh_fixture_alarm', 'disarmed', { friendly_name: 'Alarm', supported_features: 63 }),
      s('sensor.lh_fixture_phone_battery', '18', { friendly_name: 'Phone', unit_of_measurement: '%', device_class: 'battery' }),
    ].map((e) => [e.entity_id, e]),
  );
  const hass = { ...ctx.hass, states: { ...ctx.hass.states, ...states } } as unknown as HomeAssistant;
  const items = [
    'sensor.lh_fixture_inside',
    'light.lh_fixture_lights',
    'person.lh_fixture_person',
    'alarm_control_panel.lh_fixture_alarm',
    { entity: 'sensor.lh_fixture_phone_battery', name: 'Phone', show_state: true },
    { entity: 'sensor.lh_fixture_outside', name: 'Outside', icon: 'thermometer' },
  ];
  const cards: Card[] = [];
  for (const glass of ['dark', 'light'] as const) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '24px', padding: '24px', borderRadius: '24px', background: GROUND[glass], width: '100%', boxSizing: 'border-box' });
    for (const width of ['100%', '300px']) {
      const card = document.createElement(TAGS.chips) as Card;
      card.style.width = width;
      card.setConfig({ type: CARD_TYPES.chips, entities: items, look: { glass } });
      card.hass = hass;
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
