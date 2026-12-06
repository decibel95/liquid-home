import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';

export interface SimCall {
  domain: string;
  service: string;
  data: Record<string, unknown>;
}

/** Neutral fixture entities (lh_fixture_*) with the attributes HA gives them. */
export const FIXTURES = {
  comfort: (): HassEntity => ({
    entity_id: 'input_number.lh_fixture_comfort',
    state: '19.5',
    attributes: { min: 15, max: 25, step: 0.5, unit_of_measurement: '°C', mode: 'slider', friendly_name: 'Comfort temperature' },
  }),
  volume: (): HassEntity => ({
    entity_id: 'number.lh_fixture_volume',
    state: '42.0',
    attributes: { min: 0, max: 100, step: 1, mode: 'auto', friendly_name: 'Volume' },
  }),
  setpoint: (): HassEntity => ({
    entity_id: 'number.lh_fixture_setpoint',
    state: '21.5',
    attributes: { min: 5, max: 30, step: 0.5, unit_of_measurement: '°C', device_class: 'temperature', friendly_name: 'Setpoint' },
  }),
  pwm: (): HassEntity => ({
    entity_id: 'number.lh_fixture_pwm',
    state: '0.42',
    attributes: { min: 0, max: 1, step: 0.01, friendly_name: 'PWM' },
  }),
  huge: (): HassEntity => ({
    entity_id: 'input_number.lh_fixture_huge',
    state: '5',
    attributes: { min: 0, max: 9223372036854775807, step: 1, friendly_name: 'Huge range' },
  }),
  speed: (): HassEntity => ({
    entity_id: 'select.lh_fixture_speed',
    state: 'medium',
    attributes: { options: ['low', 'medium', 'high'], friendly_name: 'Speed' },
  }),
  program: (): HassEntity => ({
    entity_id: 'input_select.lh_fixture_program',
    state: 'Eco',
    attributes: { options: ['Eco', 'Comfort', 'Boost', 'Away'], friendly_name: 'Program' },
  }),
};

/**
 * A fake hass with a simulated HA: a service call is recorded; `set_value` and `select_option` apply their value after
 * `echoMs` (null: never) and publish a new hass to every listener, as HA does; `fail` makes the next call reject with an
 * error whose message holds a marker that must never reach a log.
 */
export function createSim(entities: HassEntity[], opts: { echoMs?: number | null; language?: string; entities?: HomeAssistant['entities']; format?: (stateObj: HassEntity, state?: string) => string } = {}) {
  const echoMs = opts.echoMs === undefined ? 250 : opts.echoMs;
  const states: Record<string, HassEntity> = {};
  for (const e of entities) states[e.entity_id] = e;
  const calls: SimCall[] = [];
  const listeners = new Set<(hass: HomeAssistant) => void>();
  const language = opts.language ?? 'en';
  let failNext = false;
  let hass: HomeAssistant;
  const publish = () => {
    hass = build();
    for (const fn of listeners) fn(hass);
  };
  const build = (): HomeAssistant =>
    ({
      states: { ...states },
      entities: opts.entities ?? {},
      devices: {},
      areas: {},
      config: { unit_system: { temperature: '°C' } },
      language,
      locale: { language, number_format: 'language' },
      themes: { darkMode: true },
      ...(opts.format ? { formatEntityState: opts.format } : {}),
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        calls.push({ domain, service, data: { ...data } });
        if (failNext) {
          failNext = false;
          const err = new Error('SECRET-RAW-ERROR service_data leaked') as Error & { code?: string };
          err.code = 'home_assistant_error';
          throw err;
        }
        if (echoMs === null) return;
        const id = String(data.entity_id);
        const apply = () => {
          const s = states[id];
          if (!s) return;
          if (service === 'set_value') states[id] = { ...s, state: String(data.value) };
          else if (service === 'select_option') states[id] = { ...s, state: String(data.option) };
          publish();
        };
        if (echoMs === 0) apply();
        else setTimeout(apply, echoMs);
      },
    }) as unknown as HomeAssistant;
  hass = build();
  return {
    get hass() {
      return hass;
    },
    calls,
    states,
    failNext: () => {
      failNext = true;
    },
    /** An external change (another client): a new state object, published at once. */
    external(id: string, patch: Partial<HassEntity> & { attributes?: Record<string, unknown> }) {
      const s = states[id];
      states[id] = { ...s, ...patch, attributes: { ...s.attributes, ...(patch.attributes ?? {}) } };
      publish();
    },
    onHass(fn: (hass: HomeAssistant) => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** The recorded calls as `domain.service {data}` lines. */
export const lines = (calls: SimCall[]): string[] => calls.map((c) => `${c.domain}.${c.service} ${JSON.stringify(c.data)}`);
