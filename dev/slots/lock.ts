import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import { lockCells } from '../../test/cards/lock/fixtures';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots (CHO-14). */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;
const INK = { dark: 'rgba(235, 240, 248, 0.6)', light: 'rgba(16, 20, 27, 0.62)' } as const;
/** HA theme surface for the code field (editor field style), the values of dev/editors.ts. */
const HA_THEME = {
  dark: { '--divider-color': 'rgba(225,225,225,.12)', '--card-background-color': '#1c1c1c', '--primary-text-color': '#e1e1e1' },
  light: { '--divider-color': 'rgba(0,0,0,.12)', '--card-background-color': '#fff', '--primary-text-color': '#212121' },
} as const;

/** The 2 s demo windows of the HA demo locks (prototype: locking, unlocking and opening last 2 s). */
const WINDOW_MS = 2000;
const MOVING: Record<string, [string, string]> = { lock: ['locking', 'locked'], unlock: ['unlocking', 'unlocked'], open: ['opening', 'open'] };

/**
 * Dev harness slot of the lock card (plan 2.6.2): every lock fixture of the gate 1 Fixture data table and the LockCard
 * board (test/cards/lock/fixtures.ts) on dark and on light glass. The fake HA moves a lock through its 2 s window on
 * lock, unlock and open; codes are not checked (a code typed here is never stored or logged, the call log masks it).
 * `?latency=<ms>` sets the fake answer time, `?fail=1` fails every call. `?lock=<key>` shows one cell only, `?glass=dark|light` one glass only (for screenshots). Each glass row has its own
 * entity copies, so a tap on dark glass does not move the light card.
 */
export const mount: SlotMount = (ctx) => {
  const params = new URLSearchParams(location.search);
  const only = params.get('lock');
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  // Fake answer time of HA (prototype default 300 ms), `?latency=<ms>`; `?fail=1` makes every lock call fail.
  const latency = Math.max(0, Number(params.get('latency') ?? 300) || 0);
  const fail = params.get('fail') === '1';
  const cells = lockCells().filter((c) => !only || c.key === only);
  const states: Record<string, HassEntity> = {};
  const idOf = (glass: string, id: string) => `${id}_${glass}`;
  for (const glass of glasses) for (const c of cells) states[idOf(glass, c.stateObj.entity_id)] = { ...c.stateObj, entity_id: idOf(glass, c.stateObj.entity_id) };

  const cards: Card[] = [];
  let base = ctx.hass;
  const build = (): HomeAssistant =>
    ({
      ...base,
      states: { ...base.states, ...states },
      callWS: async () => ({ options: {} }),
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        if (domain !== 'lock') return base.callService(domain, service, data);
        const masked = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, k === 'code' ? '****' : v]));
        ctx.log(`lock.${service} ${JSON.stringify(masked)}`);
        await new Promise((r) => setTimeout(r, latency));
        if (fail) throw new Error('fake failure');
        const id = String(data.entity_id);
        const s = states[id];
        const move = MOVING[service];
        if (!s || !move) return;
        states[id] = { ...s, state: move[0], last_changed: new Date().toISOString() };
        publish();
        setTimeout(() => {
          states[id] = { ...states[id], state: move[1], last_changed: new Date().toISOString() };
          publish();
        }, WINDOW_MS);
      },
    }) as unknown as HomeAssistant;
  let hass = build();
  const publish = () => {
    hass = build();
    for (const c of cards) c.hass = hass;
  };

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
    for (const [k, v] of Object.entries(HA_THEME[glass])) row.style.setProperty(k, v);
    for (const cell of cells) {
      const w = cell.narrow ? 320 : 400;
      const figure = document.createElement('figure');
      figure.dataset.fixture = cell.key;
      Object.assign(figure.style, { margin: '0', display: 'flex', flexDirection: 'column', gap: '8px', width: `${w}px`, maxWidth: '100%' });
      const cap = document.createElement('figcaption');
      cap.textContent = `${cell.board}. ${cell.key}, ${w} px (${glass} glass)`;
      Object.assign(cap.style, { fontSize: '12px', color: INK[glass] });
      const card = document.createElement(TAGS.lock) as Card;
      card.setConfig({ type: CARD_TYPES.lock, entity: idOf(glass, cell.stateObj.entity_id), look: { glass } });
      card.hass = hass;
      cards.push(card);
      figure.append(cap, card);
      row.append(figure);
    }
    ctx.container.append(row);
  }

  ctx.onHass((next) => {
    base = next;
    publish();
  });
};
