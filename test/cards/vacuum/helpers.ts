import { vi } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { FIXTURE_ENTITIES } from './fixtures';

export type Call = { domain: string; service: string; data: Record<string, unknown> };
export type Robot = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void; updateComplete: Promise<boolean>; shadowRoot: ShadowRoot };

/** A fake HA: the states, the registry of the fixtures, callService recording every call (it fails when `fail` is set). */
export function fakeHa(states: HassEntity[], opts: { fail?: boolean; entities?: Record<string, unknown>; language?: string } = {}) {
  const calls: Call[] = [];
  const ha = {
    states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
    entities: opts.entities ?? FIXTURE_ENTITIES,
    devices: {},
    language: opts.language ?? 'en',
    locale: { language: opts.language ?? 'en' },
    themes: { darkMode: true },
    config: { unit_system: { temperature: '°C' } },
    callService: vi.fn(async (domain: string, service: string, data: Record<string, unknown>) => {
      calls.push({ domain, service, data });
      if (opts.fail) throw new Error('refused');
    }),
  } as unknown as HomeAssistant;
  return { ha, calls };
}

/** Mount a card of `tag` with `config` and `hass`, wait for the first render. */
export async function mountRobot(tag: string, config: Record<string, unknown>, hass: HomeAssistant): Promise<Robot> {
  const card = document.createElement(tag) as Robot;
  card.setConfig(config);
  card.hass = hass;
  document.body.append(card);
  await card.updateComplete;
  return card;
}

export const q = (card: Robot, selector: string) => card.shadowRoot.querySelector<HTMLElement>(selector);
export const qa = (card: Robot, selector: string) => [...card.shadowRoot.querySelectorAll<HTMLElement>(selector)];
export const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
