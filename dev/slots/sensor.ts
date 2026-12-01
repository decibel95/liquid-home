import type { HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import { cardStates, sensorCardHass } from '../../test/cards/sensor/fixtures';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots (CHO-14). */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;
const INK = { dark: 'rgba(235, 240, 248, 0.6)', light: 'rgba(16, 20, 27, 0.62)' } as const;

/**
 * Dev harness slot of the sensor card (plan 2.6): every state of the gate 1 boards SensorCardDark, SensorCardLight and
 * SensorVariants (test/cards/sensor/fixtures.ts) on dark and on light glass, the history served by a fake connection
 * (test/cards/sensor/fake-connection.ts). Cells are 400 px wide (`?w=320` draws them at 320 px); the board's 320 px cells
 * are always 320. `?sensor=<key>` shows one state only, `?glass=dark|light` one glass only (for screenshots).
 */
export const mount: SlotMount = (ctx) => {
  const params = new URLSearchParams(location.search);
  const only = params.get('sensor');
  const width = params.get('w') === '320' ? 320 : 400;
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  const all = cardStates();
  const states = all.filter((c) => !only || c.key === only);
  const { connection } = sensorCardHass(all, ctx.hass);
  const withSensors = (base: HomeAssistant) => sensorCardHass(all, base, connection).hass;
  const cards: Card[] = [];
  let hass = withSensors(ctx.hass);

  for (const glass of glasses) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '24px',
      alignItems: 'flex-start',
      padding: '24px',
      borderRadius: '24px',
      background: GROUND[glass],
      width: '100%',
      boxSizing: 'border-box',
    });
    for (const cell of states) {
      const w = cell.narrow ? 320 : width;
      const figure = document.createElement('figure');
      figure.dataset.fixture = cell.key;
      Object.assign(figure.style, { margin: '0', display: 'flex', flexDirection: 'column', gap: '8px', width: `${w}px`, maxWidth: '100%' });
      const cap = document.createElement('figcaption');
      cap.textContent = `${cell.board}. ${cell.key}, ${w} px (${glass} glass)`;
      Object.assign(cap.style, { fontSize: '12px', color: INK[glass] });
      const card = document.createElement(TAGS.sensor) as Card;
      card.setConfig({ type: CARD_TYPES.sensor, entity: cell.stateObj.entity_id, ...cell.config, look: { glass } });
      card.hass = hass;
      cards.push(card);
      figure.append(cap, card);
      row.append(figure);
    }
    ctx.container.append(row);
  }

  ctx.onHass((next) => {
    hass = withSensors(next);
    for (const c of cards) c.hass = hass;
  });
};
