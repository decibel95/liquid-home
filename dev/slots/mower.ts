import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import { batterySensor, FIXTURE_ENTITIES, mowerCells, mowerIn, MOWER_BATTERY_ID } from '../../test/cards/vacuum/fixtures';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots. */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;
const NEXT: Record<string, string> = { start_mowing: 'mowing', pause: 'paused', dock: 'returning' };

/**
 * Dev harness slot of the mower card: the docked, mowing, returning, paused, error and unavailable fixtures at the
 * default size, and the mowing and docked fixtures compact, on dark and on light glass (each glass has its own entity
 * copies). The fake HA moves the state on start_mowing, pause and dock (returning ends docked after 3 s). `?glass=dark|light` shows one glass only.
 */
export const mount: SlotMount = (ctx) => {
  const params = new URLSearchParams(location.search);
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  const states: Record<string, HassEntity> = { [MOWER_BATTERY_ID]: batterySensor(MOWER_BATTERY_ID, '82') };
  const idOf = (glass: string, key: string) => `lawn_mower.lh_fixture_${key}_${glass}`;
  const cells = mowerCells();
  const cards: Card[] = [];
  const entities: Record<string, unknown> = { ...ctx.hass.entities, ...FIXTURE_ENTITIES };
  for (const glass of glasses) {
    for (const c of cells) {
      const id = idOf(glass, c.key);
      states[id] = mowerIn(c.stateObj.state, {}, id);
      entities[id] = { entity_id: id, device_id: 'dev_mower' };
    }
  }
  let base = ctx.hass;
  const build = (): HomeAssistant =>
    ({
      ...base,
      entities,
      states: { ...base.states, ...states },
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        if (domain !== 'lawn_mower') return base.callService(domain, service, data);
        ctx.log(`lawn_mower.${service} ${JSON.stringify(data)}`);
        const id = String(data.entity_id);
        const s = states[id];
        if (!s) return;
        if (NEXT[service]) {
          states[id] = mowerIn(NEXT[service], {}, id);
          if (service === 'dock')
            setTimeout(() => {
              states[id] = mowerIn('docked', {}, id);
              push();
            }, 3000);
        }
        push();
      },
    }) as unknown as HomeAssistant;
  const push = () => {
    const hass = build();
    for (const c of cards) c.hass = hass;
  };

  for (const glass of glasses) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '16px', padding: '24px', borderRadius: '24px', background: GROUND[glass], width: '100%', boxSizing: 'border-box' });
    const add = (key: string, size: 'compact' | 'default') => {
      const card = document.createElement(TAGS.mower) as Card;
      card.style.width = size === 'compact' ? '320px' : '360px';
      card.setConfig({ type: CARD_TYPES.mower, entity: idOf(glass, key), size, look: { glass } });
      cards.push(card);
      row.append(card);
    };
    for (const c of cells) add(c.key, 'default');
    add('mowing', 'compact');
    add('docked', 'compact');
    ctx.container.append(row);
  }
  push();
  ctx.onHass((next) => {
    base = next;
    push();
  });
};
