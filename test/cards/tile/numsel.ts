import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import type { Call } from './helpers';

/**
 * The gate 1 fixture entities of the number and select tiles (NumberSelect board, "Derived and fixture states"), real
 * ones with their live values and the lh_fixture ones, plus a huge range and the select options, for the H3 tests.
 * `formatEntityState` knows the demo labels of select.speed (P6-TOK-19); an input_select shows its raw option.
 */
const NOW = '2026-12-05T12:00:00+00:00';
const make = (entity_id: string, state: string, attributes: Record<string, unknown>): HassEntity =>
  ({ entity_id, state, attributes, last_changed: NOW, last_updated: NOW, context: { id: entity_id, parent_id: null, user_id: null } }) as unknown as HassEntity;

export const NS = {
  temp: () => make('number.temperature_setting', '22', { friendly_name: 'Temperature setting', min: 15, max: 35, step: 1, mode: 'box', unit_of_measurement: '°C', device_class: 'temperature' }),
  comfort: () => make('input_number.lh_fixture_comfort', '19.5', { friendly_name: 'Comfort temperature', min: 15, max: 25, step: 0.5, mode: 'slider', unit_of_measurement: '°C', icon: 'mdi:thermometer' }),
  vol: () => make('number.volume', '42.0', { friendly_name: 'volume', min: 0, max: 100, step: 1, mode: 'auto' }),
  pwm: () => make('number.pwm_1', '0.42', { friendly_name: 'PWM 1', min: 0, max: 1, step: 0.01, mode: 'slider' }),
  neg: () => make('input_number.lh_fixture_negative_value', '-124', { friendly_name: 'input_number.lh_fixture_negative_value', min: -500, max: 100, step: 1, mode: 'box' }),
  huge: () => make('input_number.lh_fixture_huge', '5', { friendly_name: 'Huge', min: 0, max: 9223372036854775807, step: 1, mode: 'slider' }),
  una: () => make('number.lh_fixture_unavailable', 'unavailable', { friendly_name: 'Volume away', min: 0, max: 100, step: 1 }),
  speed: () => make('select.speed', 'ridiculous_speed', { friendly_name: 'Speed', options: ['light_speed', 'ridiculous_speed', 'ludicrous_speed'] }),
  preset: () => make('input_select.lh_fixture_fan_preset', 'none', { friendly_name: 'Fan preset', options: ['none', 'auto', 'sleep'] }),
  program: () => make('input_select.lh_fixture_program', 'Comfort', { friendly_name: 'Program', options: ['Off', 'Eco', 'Comfort', 'Boost', 'Away', 'Sleep', 'Party', 'Holiday'] }),
  sunav: () => make('select.lh_fixture_unavailable', 'unavailable', { friendly_name: 'Speed away', options: ['a', 'b'] }),
};

export type NsKey = keyof typeof NS;

const SPEED: Record<string, string> = { light_speed: 'Light speed', ridiculous_speed: 'Ridiculous speed', ludicrous_speed: 'Ludicrous speed' };
const WORDS: Record<string, string> = { unavailable: 'Unavailable', unknown: 'Unknown' };

export interface NsHass {
  hass: HomeAssistant;
  states: Record<string, HassEntity>;
  ids: Record<NsKey, string>;
  calls: Call[];
  /** The calls reject while `on`; `latency` ms (a fake timer) pass before a call settles. */
  fail: { on: boolean; latency: number };
  /** A new hass object with `patch` applied to one state, as HA pushes it. */
  update(id: string, patch: { state?: string; attributes?: Record<string, unknown> }): HomeAssistant;
}

/** A fake hass over the fixtures. Calls are recorded and resolve at once (or reject while `fail.on`); nothing changes by itself. */
export function nsHass(opts: { darkMode?: boolean } = {}): NsHass {
  const states: Record<string, HassEntity> = {};
  const ids = {} as Record<NsKey, string>;
  for (const [key, mk] of Object.entries(NS) as [NsKey, () => HassEntity][]) {
    const s = mk();
    states[s.entity_id] = s;
    ids[key] = s.entity_id;
  }
  const calls: Call[] = [];
  const fail = { on: false, latency: 0 };
  const build = (): HomeAssistant =>
    ({
      states: { ...states },
      entities: {},
      devices: {},
      areas: {},
      config: { unit_system: { temperature: '°C' }, time_zone: 'Europe/Amsterdam' },
      language: 'en',
      locale: { language: 'en', number_format: 'language', time_format: 'language' },
      themes: { darkMode: opts.darkMode ?? true },
      user: { id: 'user-1', is_admin: true },
      // select.speed has demo labels; an input_select and the other states return HA's plain words.
      formatEntityState: (s: HassEntity, state?: string) => {
        const v = state ?? s.state;
        if (s.entity_id === 'select.speed') return SPEED[v] ?? v;
        return WORDS[v] ?? v;
      },
      callWS: async () => ({}),
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        calls.push({ domain, service, data });
        if (fail.latency) await new Promise((r) => setTimeout(r, fail.latency));
        if (fail.on) throw Object.assign(new Error('HA raised'), { code: 'home_assistant_error' });
      },
    }) as unknown as HomeAssistant;
  const api: NsHass = {
    hass: build(),
    states,
    ids,
    calls,
    fail,
    update(id, patch) {
      const s = states[id];
      states[id] = { ...s, ...(patch.state !== undefined ? { state: patch.state } : {}), attributes: { ...s.attributes, ...(patch.attributes ?? {}) } } as HassEntity;
      api.hass = build();
      return api.hass;
    },
  };
  return api;
}
