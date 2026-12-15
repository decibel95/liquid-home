import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import { cameraEntity, SCENE, STREAM } from '../../test/cards/camera/fixtures';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots. */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;

/**
 * Dev harness slot of the camera card: a camera with a picture (snapshot, refreshed every 10 s), the same with
 * `view: snapshot`, an idle camera without a picture, one with the name row hidden and an unavailable one, on dark and on
 * light glass. The stream element of HA does not exist in the harness, so a stream camera shows its snapshot too. Full
 * screen logs the more-info event.
 */
export const mount: SlotMount = (ctx) => {
  const states: Record<string, HassEntity> = {
    'camera.lh_fixture_door': cameraEntity('camera.lh_fixture_door', 'streaming', { features: STREAM, picture: SCENE }),
    'camera.lh_fixture_garden': cameraEntity('camera.lh_fixture_garden', 'recording', { picture: SCENE, name: 'Garden' }),
    'camera.lh_fixture_idle': cameraEntity('camera.lh_fixture_idle', 'idle', { picture: '', name: 'Garage' }),
    'camera.lh_fixture_off': cameraEntity('camera.lh_fixture_off', 'unavailable', { picture: '', name: 'Attic' }),
  };
  const configs: Record<string, unknown>[] = [
    { entity: 'camera.lh_fixture_door' },
    { entity: 'camera.lh_fixture_garden', view: 'snapshot' },
    { entity: 'camera.lh_fixture_idle' },
    { entity: 'camera.lh_fixture_door', show_name: false },
    { entity: 'camera.lh_fixture_off' },
  ];
  const hass = { ...ctx.hass, states: { ...ctx.hass.states, ...states } } as unknown as HomeAssistant;
  const cards: Card[] = [];
  for (const glass of ['dark', 'light'] as const) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '24px', padding: '24px', borderRadius: '24px', background: GROUND[glass], width: '100%', boxSizing: 'border-box' });
    for (const config of configs) {
      const card = document.createElement(TAGS.camera) as Card;
      card.style.width = '360px';
      card.addEventListener('hass-more-info', (e) => ctx.log(`more-info ${(e as CustomEvent).detail.entityId}`));
      card.setConfig({ type: CARD_TYPES.camera, ...config, look: { glass } });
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
