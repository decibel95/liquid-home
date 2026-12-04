import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import { ALARM_MODES } from '../../src/alarms';
import { alarmCells } from '../../test/cards/alarm/fixtures';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void; updateComplete?: Promise<unknown> };

/** Harness grounds per glass, as the other slots (CHO-14). */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;
const INK = { dark: 'rgba(235, 240, 248, 0.6)', light: 'rgba(16, 20, 27, 0.62)' } as const;
/** HA theme surface for the text code field (editor field style), the values of dev/editors.ts. */
const HA_THEME = {
  dark: { '--divider-color': 'rgba(225,225,225,.12)', '--card-background-color': '#1c1c1c', '--primary-text-color': '#e1e1e1' },
  light: { '--divider-color': 'rgba(0,0,0,.12)', '--card-background-color': '#fff', '--primary-text-color': '#212121' },
} as const;

/** The demo panel's arming window (arming_time 5 s, prototype section 3). */
const ARMING_MS = 5_000;
/** The board frames with an open entry are tapped once the card and its registry read have settled. */
const OPEN_AFTER_MS = 50;
/** The query filters of the other slots: when one selects another card, this slot draws nothing (as a filtered page expects). */
const OTHER_FILTERS = ['light', 'cover', 'fan', 'media', 'sensor', 'device', 'lock', 'domain', 'room'];

/**
 * Dev harness slot of the alarm card (plan 2.7.2): every alarm fixture of the gate 1 Fixture data table and the
 * AlarmCard board (test/cards/alarm/fixtures.ts) on dark and on light glass; cells 2, 8, 13 and 17 open their code entry.
 * The fake HA learns the first code sent (in memory only, like the prototype; never shown, stored or logged: the call
 * log masks it) and refuses any other code afterwards, so a wrong code can be tried; arming runs ARMING_MS, then the
 * mode; disarm is immediate. Query: `?latency=<ms>` (default 300), `?fail=1` fails every call, `?alarm=<key>` one cell,
 * `?glass=dark|light` one glass, `?widths=238,253,400` draws each cell at those card widths (board widths otherwise).
 * Every cell has its own entity copy, so a tap moves one card only. A page filtered to another card (`?light=dimmed`,
 * `?lock=...`, OTHER_FILTERS) shows no alarm cell; opening the board frames never moves the page focus (a fine-pointer
 * keypad focuses its hidden field on open, which would pull focus away from what a keyboard run on the page drives).
 */
export const mount: SlotMount = (ctx) => {
  const params = new URLSearchParams(location.search);
  const only = params.get('alarm');
  if (!only && OTHER_FILTERS.some((k) => params.has(k))) return;
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  const latency = Math.max(0, Number(params.get('latency') ?? 300) || 0);
  const fail = params.get('fail') === '1';
  const widths = (params.get('widths') ?? '')
    .split(',')
    .map((w) => Number(w))
    .filter((w) => w > 0);
  const cells = alarmCells().filter((c) => !only || c.key === only);
  const states: Record<string, HassEntity> = {};
  /** The learned code: a closure value only. */
  let learned: string | undefined;

  const cards: Card[] = [];
  let base = ctx.hass;
  const build = (): HomeAssistant =>
    ({
      ...base,
      states: { ...base.states, ...states },
      callWS: async () => ({ options: {} }),
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        if (domain !== 'alarm_control_panel') return base.callService(domain, service, data);
        const masked = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, k === 'code' ? '****' : v]));
        ctx.log(`alarm_control_panel.${service} ${JSON.stringify(masked)}`);
        await new Promise((r) => setTimeout(r, latency));
        if (fail) throw new Error('fake failure');
        if (typeof data.code === 'string') {
          learned ??= data.code;
          if (data.code !== learned) throw new Error('Invalid alarm code');
        }
        const id = String(data.entity_id);
        if (!states[id]) return;
        const set = (state: string) => {
          states[id] = { ...states[id], state, last_changed: new Date().toISOString() };
          publish();
        };
        if (service === 'alarm_disarm') return set('disarmed');
        const mode = ALARM_MODES.find((m) => m.service === service)?.mode;
        if (!mode) return;
        set('arming');
        setTimeout(() => set(mode), ARMING_MS);
      },
    }) as unknown as HomeAssistant;
  let hass = build();
  const publish = () => {
    hass = build();
    for (const c of cards) c.hass = hass;
  };

  const opens: [Card, string][] = [];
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
    cells.forEach((cell, index) => {
      for (const w of widths.length ? widths : [cell.narrow ? 320 : 400]) {
        const entity = `${cell.stateObj.entity_id}_${index}_${w}_${glass}`;
        states[entity] = { ...cell.stateObj, entity_id: entity };
        const figure = document.createElement('figure');
        figure.dataset.fixture = cell.key;
        figure.dataset.width = String(w);
        Object.assign(figure.style, { margin: '0', display: 'flex', flexDirection: 'column', gap: '8px', width: `${w}px`, maxWidth: '100%' });
        const cap = document.createElement('figcaption');
        cap.textContent = `${cell.board}. ${cell.key}, ${w} px (${glass} glass)`;
        Object.assign(cap.style, { fontSize: '12px', color: INK[glass] });
        const card = document.createElement(TAGS.alarm) as Card;
        card.setConfig({ type: CARD_TYPES.alarm, entity, look: { glass } });
        cards.push(card);
        figure.append(cap, card);
        row.append(figure);
        if (cell.open) opens.push([card, cell.open]);
      }
    });
    ctx.container.append(row);
  }
  publish();
  setTimeout(() => {
    const before = document.activeElement;
    for (const [card, action] of opens) card.shadowRoot?.querySelector<HTMLButtonElement>(`.body > .modes .mode[data-action="${action}"]`)?.click();
    // Hand the page focus back once the keypads have focused their hidden fields (after their render and microtask).
    void Promise.all(opens.map(([card]) => card.updateComplete)).then(() =>
      setTimeout(() => {
        if (document.activeElement === before) return;
        if (before instanceof HTMLElement && before !== document.body) before.focus({ preventScroll: true });
        else {
          // The focused element itself (inside the card's shadow root), not its host.
          let el = document.activeElement;
          while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
          (el as HTMLElement | null)?.blur?.();
        }
      }, 0),
    );
  }, OPEN_AFTER_MS);

  ctx.onHass((next) => {
    base = next;
    publish();
  });
};
