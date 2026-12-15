import { vi } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';

export const WORDS: Record<string, string> = { home: 'Home', not_home: 'Away', unknown: 'Unknown', unavailable: 'Unavailable' };

export const ent = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, last_changed = '2026-12-15T08:12:00+00:00'): HassEntity =>
  ({ entity_id, state, attributes, last_changed, last_updated: last_changed, context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

export interface PersonFake {
  hass: HomeAssistant;
  calls: Array<{ domain: string; service: string; data: unknown; target: unknown }>;
}

/** A fake HA: 24 hour clock in UTC, HA's state words, the registries of a phone with a battery sensor. */
export function personHass(states: HassEntity[], opts: { darkMode?: boolean } = {}): PersonFake {
  const calls: PersonFake['calls'] = [];
  const hass = {
    states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
    entities: {
      'device_tracker.phone_anne': { entity_id: 'device_tracker.phone_anne', device_id: 'dev1', platform: 'mobile_app' },
      'sensor.phone_anne_battery': { entity_id: 'sensor.phone_anne_battery', device_id: 'dev1', platform: 'mobile_app' },
    },
    devices: { dev1: { id: 'dev1', name: 'Phone' } },
    language: 'en',
    locale: { language: 'en', time_zone: 'server', time_format: '24' },
    config: { time_zone: 'UTC', unit_system: { temperature: '°C' } },
    themes: { darkMode: opts.darkMode ?? true },
    formatEntityState: (s: HassEntity) => WORDS[s.state] ?? s.state,
    hassUrl: (p: string) => `https://ha.test${p}`,
    callService: vi.fn(async (domain: string, service: string, data: unknown, target: unknown) => {
      calls.push({ domain, service, data, target });
    }),
  } as unknown as HomeAssistant;
  return { hass, calls };
}
