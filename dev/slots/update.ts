import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import { updateFixtures } from '../../test/cards/update/fixtures';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots. */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;

/** A demo install runs this many seconds (the prototype's 6 s with progress, 5 s without). */
const SECONDS = 6;

const NOTES = '## 2026.12.2\n\n- Fixes for the demo integration.\n- Faster startup.\n- **One breaking change**, see the [full notes](https://example.com).';

interface Cell {
  key: string;
  fixture: HassEntity;
  config?: Record<string, unknown>;
}

/** The fixtures of the card: available, installing with and without progress, up to date, skipped, unavailable, no install. */
const CELLS: readonly Cell[] = [
  { key: 'available', fixture: updateFixtures.available },
  { key: 'installing-progress', fixture: updateFixtures.installingProgress, config: { name: 'Core (installing)' } },
  { key: 'installing-no-progress', fixture: updateFixtures.installingNoProgress },
  { key: 'up-to-date', fixture: updateFixtures.upToDate },
  { key: 'skipped', fixture: updateFixtures.skipped },
  { key: 'unavailable', fixture: updateFixtures.unavailable },
  { key: 'no-install', fixture: updateFixtures.noInstall },
  { key: 'available-no-ask', fixture: updateFixtures.bulb, config: { ask: false, skip: false, name: 'Bulb (no ask, no skip)' } },
];

/**
 * Dev harness slot of the update card: the fixture updates on dark and on light glass. The fake HA installs an update
 * over 6 s (the percentage runs when the entity reports progress), skip marks the version skipped, `update/release_notes`
 * answers a markdown text. `?fail=1` fails every call. Each glass row has its own entity copies.
 */
export const mount: SlotMount = (ctx) => {
  const params = new URLSearchParams(location.search);
  const fail = params.get('fail') === '1';
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  const states: Record<string, HassEntity> = {};
  const started: Record<string, number> = {};
  const idOf = (glass: string, key: string, id: string) => `${id}_${key.replace(/-/g, '_')}_${glass}`;
  for (const glass of glasses)
    for (const c of CELLS) {
      const id = idOf(glass, c.key, c.fixture.entity_id);
      states[id] = { ...c.fixture, entity_id: id };
      if (c.fixture.attributes.in_progress) started[id] = Date.now();
    }

  const cards: Card[] = [];
  const build = (): HomeAssistant =>
    ({
      ...ctx.hass,
      states: { ...ctx.hass.states, ...states },
      callWS: async (msg: Record<string, unknown>) => (msg.type === 'update/release_notes' ? NOTES : undefined),
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        if (domain !== 'update') return ctx.hass.callService(domain, service, data);
        ctx.log(`update.${service} ${JSON.stringify(data)}`);
        if (fail) throw new Error('fake failure');
        const id = String(data.entity_id);
        const s = states[id];
        if (!s) return;
        if (service === 'skip') states[id] = { ...s, state: 'off', attributes: { ...s.attributes, skipped_version: s.attributes.latest_version } };
        if (service === 'install') {
          started[id] = Date.now();
          states[id] = { ...s, attributes: { ...s.attributes, in_progress: true, update_percentage: ((Number(s.attributes.supported_features) & 4) !== 0 ? 0 : null) } };
        }
        publish();
      },
    }) as unknown as HomeAssistant;
  let hass = build();
  const publish = () => {
    hass = build();
    for (const c of cards) c.hass = hass;
  };

  setInterval(() => {
    let changed = false;
    for (const [id, at] of Object.entries(started)) {
      const s = states[id];
      const seconds = (Date.now() - at) / 1000;
      if (seconds >= SECONDS) {
        delete started[id];
        states[id] = { ...s, state: 'off', attributes: { ...s.attributes, in_progress: false, update_percentage: null, installed_version: s.attributes.latest_version } };
      } else if ((Number(s.attributes.supported_features) & 4) !== 0) {
        states[id] = { ...s, attributes: { ...s.attributes, update_percentage: Math.round((seconds / SECONDS) * 100) } };
      }
      changed = true;
    }
    if (changed) publish();
  }, 500);

  for (const glass of glasses) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '24px', alignItems: 'flex-start', padding: '24px', borderRadius: '24px', background: GROUND[glass], width: '100%', boxSizing: 'border-box' });
    for (const c of CELLS) {
      const card = document.createElement(TAGS.update) as Card;
      card.style.width = '360px';
      card.dataset.fixture = c.key;
      card.setConfig({ type: CARD_TYPES.update, entity: idOf(glass, c.key, c.fixture.entity_id), look: { glass }, ...c.config });
      card.hass = hass;
      cards.push(card);
      row.append(card);
    }
    ctx.container.append(row);
  }
  ctx.onHass((next) => {
    ctx.hass = next;
    hass = build();
    for (const c of cards) c.hass = hass;
  });
};
