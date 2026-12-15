import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import { entityOf, SCENE } from '../../test/cards/picture/fixtures';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots. */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;

/**
 * Dev harness slot of the picture card: an image URL with a state badge, an image entity at 16:9, a picture with no badge at
 * 1:1, a picture without any source and an unavailable image entity, on dark and on light glass. Tap logs the more-info event.
 */
export const mount: SlotMount = (ctx) => {
  const states: Record<string, HassEntity> = {
    'sensor.lh_fixture_garden_temperature': entityOf('sensor.lh_fixture_garden_temperature', '21.4', { friendly_name: 'Garden temperature', unit_of_measurement: '°C', device_class: 'temperature' }),
    'image.lh_fixture_garden': entityOf('image.lh_fixture_garden', '2026-12-15T09:00:00+00:00', { friendly_name: 'Garden', entity_picture: SCENE }),
    'image.lh_fixture_off': entityOf('image.lh_fixture_off', 'unavailable', { friendly_name: 'Shed' }),
    'image.lh_fixture_none': entityOf('image.lh_fixture_none', 'unknown', { friendly_name: 'Pond' }),
  };
  const configs: Record<string, unknown>[] = [
    { image: SCENE, entity: 'sensor.lh_fixture_garden_temperature', name: 'Garden' },
    { entity: 'image.lh_fixture_garden', aspect_ratio: '16:9' },
    { entity: 'image.lh_fixture_garden', aspect_ratio: '1:1', show_state: false },
    { entity: 'image.lh_fixture_none' },
    { entity: 'image.lh_fixture_off' },
  ];
  const hass = { ...ctx.hass, states: { ...ctx.hass.states, ...states } } as unknown as HomeAssistant;
  const cards: Card[] = [];
  for (const glass of ['dark', 'light'] as const) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '24px', padding: '24px', borderRadius: '24px', background: GROUND[glass], width: '100%', boxSizing: 'border-box' });
    for (const config of configs) {
      const card = document.createElement(TAGS.picture) as Card;
      card.style.width = '360px';
      card.addEventListener('hass-more-info', (e) => ctx.log(`more-info ${(e as CustomEvent).detail.entityId}`));
      card.setConfig({ type: CARD_TYPES.picture, ...config, look: { glass } });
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
