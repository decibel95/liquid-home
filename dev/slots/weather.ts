import type { HaConnectionEvent, HaConnectionLike, HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots. */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;

const HOUR = 3600000;
const DAY = 24 * HOUR;
const STEP = 300000;

/** Hourly fixture: 12 hours from the current hour (the Weather board's strip, values derived). */
const HOURLY: [string, number, number][] = [
  ['cloudy', 7, 0], ['rainy', 7, 60], ['rainy', 6, 80], ['cloudy', 5, 30], ['partlycloudy', 4, 0], ['clear-night', 3, 0],
  ['clear-night', 3, 0], ['cloudy', 2, 0], ['cloudy', 2, 10], ['cloudy', 1, 0], ['fog', 1, 0], ['fog', 0, 0],
];
/** Daily fixture: seven days from today (condition, low, high, chance). */
const DAILY: [string, number, number, number][] = [
  ['rainy', 3, 8, 80], ['cloudy', 2, 7, 20], ['partlycloudy', 1, 9, 0], ['sunny', -1, 6, 0], ['snowy', -3, 2, 60], ['fog', 0, 4, 10], ['lightning', 4, 11, 70],
];
/** Rain fixture (mm/h per 5 minutes): dry now, light rain from the fifth step, heaviest at the eighth. */
const RAIN = [0, 0, 0, 0, 0.2, 0.6, 1.4, 2.1, 1.6, 0.9, 0.4, 0.1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

export function hourly(now: number) {
  const start = Math.floor(now / HOUR) * HOUR;
  return HOURLY.map(([condition, temperature, chance], i) => ({
    datetime: new Date(start + i * HOUR).toISOString(),
    condition,
    temperature,
    precipitation_probability: chance,
  }));
}

export function daily(now: number) {
  const start = new Date(now);
  start.setHours(12, 0, 0, 0);
  return DAILY.map(([condition, templow, temperature, chance], i) => ({
    datetime: new Date(start.getTime() + i * DAY).toISOString(),
    condition,
    templow,
    temperature,
    precipitation_probability: chance,
  }));
}

/** The rain sensor in the documented format (P7-TOK-19): 24 steps of 5 minutes from the slot that holds now. */
export function rainSensor(id: string, now: number): HassEntity {
  const start = Math.floor(now / STEP) * STEP;
  return {
    entity_id: id,
    state: String(RAIN[0]),
    attributes: {
      friendly_name: 'Rain forecast',
      unit_of_measurement: 'mm/h',
      device_class: 'precipitation_intensity',
      forecast: RAIN.map((precipitation, i) => ({ datetime: new Date(start + i * STEP).toISOString().replace('.000Z', '+00:00'), precipitation })),
    },
  };
}

/**
 * The rain sensors of the headline (1.1, no recipe): a total in mm over the window and an average rate in mm/h.
 * `wet` is 2.4 mm over the hour at 2.4 mm/h (light rain), `heavy` 8 mm at 8 mm/h, `dry` is 0 and 0.
 */
export function rainHeadlineSensors(prefix: string): HassEntity[] {
  const sensor = (id: string, name: string, state: string, unit: string, deviceClass: string): HassEntity => ({
    entity_id: `sensor.${prefix}_${id}`,
    state,
    attributes: { friendly_name: name, unit_of_measurement: unit, device_class: deviceClass },
  });
  return [
    sensor('rain_total', 'Rain total', '2.4', 'mm', 'precipitation'),
    sensor('rain_rate', 'Rain rate', '2.4', 'mm/h', 'precipitation_intensity'),
    sensor('rain_heavy_total', 'Rain total heavy', '8', 'mm', 'precipitation'),
    sensor('rain_heavy_rate', 'Rain rate heavy', '8', 'mm/h', 'precipitation_intensity'),
    sensor('rain_dry_total', 'Rain total dry', '0', 'mm', 'precipitation'),
    sensor('rain_dry_rate', 'Rain rate dry', '0', 'mm/h', 'precipitation_intensity'),
  ];
}

/**
 * A fake `hass.connection`: each `weather/subscribe_forecast` answers after 150 ms with the hourly or daily fixture
 * from now, as HA's first event; the entity `weather.lh_fixture_noforecast` answers `forecast: null`. Every
 * subscribe and unsubscribe is written to the harness log. Nothing talks to HA.
 */
class DevConnection implements HaConnectionLike {
  constructor(private readonly log: (line: string) => void) {}
  subscribeMessage<T>(callback: (msg: T) => void, msg: { type: string; entity_id?: string; forecast_type?: string }): Promise<() => Promise<void>> {
    let live = true;
    if (msg.type === 'weather/subscribe_forecast') {
      this.log(`subscribe ${msg.entity_id} ${msg.forecast_type}`);
      setTimeout(() => {
        if (!live) return;
        const now = Date.now();
        const forecast = msg.entity_id === 'weather.lh_fixture_noforecast' ? null : msg.forecast_type === 'hourly' ? hourly(now) : daily(now);
        callback({ type: msg.forecast_type, forecast } as T);
      }, 150);
    }
    return Promise.resolve(async () => {
      live = false;
      this.log(`unsubscribe ${msg.entity_id} ${msg.forecast_type}`);
    });
  }
  sendMessagePromise<T>(): Promise<T> {
    return new Promise<T>(() => undefined);
  }
  addEventListener(_e: HaConnectionEvent, _l: () => void): void {}
  removeEventListener(_e: HaConnectionEvent, _l: () => void): void {}
}

export const weather = (id: string, name: string, state: string, extra: Record<string, unknown> = {}): HassEntity => ({
  entity_id: id,
  state,
  attributes: { friendly_name: name, temperature: 7.2, apparent_temperature: 4, temperature_unit: '°C', supported_features: 3, ...extra },
});

/** The cells: the default card with the rain bars, the rain headline (light, heavy over 30 minutes, dry), no clock with three days, a night sun, the forecast missing, unavailable. */
const CELLS: { name: string; config: Record<string, unknown> }[] = [
  { name: 'default', config: { entity: 'weather.lh_fixture_weather', rain_entity: 'sensor.lh_fixture_rain' } },
  { name: 'noclock', config: { entity: 'weather.lh_fixture_weather', show_clock: false, forecast_hours: 0, forecast_days: 3 } },
  { name: 'night', config: { entity: 'weather.lh_fixture_night', sun_entity: 'sun.lh_fixture_night', forecast_hours: 12, show_daily: false } },
  { name: 'rain-headline', config: { entity: 'weather.lh_fixture_weather', rain_entity: 'sensor.lh_fixture_rain_total', rain_rate_entity: 'sensor.lh_fixture_rain_rate' } },
  { name: 'rain-heavy', config: { entity: 'weather.lh_fixture_weather', rain_entity: 'sensor.lh_fixture_rain_heavy_total', rain_rate_entity: 'sensor.lh_fixture_rain_heavy_rate', rain_window: 30 } },
  { name: 'rain-dry', config: { entity: 'weather.lh_fixture_weather', rain_entity: 'sensor.lh_fixture_rain_dry_total', rain_rate_entity: 'sensor.lh_fixture_rain_dry_rate' } },
  { name: 'noforecast', config: { entity: 'weather.lh_fixture_noforecast' } },
  { name: 'unavailable', config: { entity: 'weather.lh_fixture_unavailable' } },
];

/**
 * Dev harness slot of the weather card: the cells above on dark and on light glass, forecasts from a fake connection
 * and a rain sensor in the documented format. `?weather=<cell>` shows one cell, `?glass=dark|light` one glass.
 */
export const mount: SlotMount = (ctx) => {
  const params = new URLSearchParams(location.search);
  const only = params.get('weather');
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  const connection = new DevConnection(ctx.log);
  const states = (): Record<string, HassEntity> => {
    const now = Date.now();
    const list = [
      weather('weather.lh_fixture_weather', 'Home', 'cloudy'),
      weather('weather.lh_fixture_night', 'Cabin', 'partlycloudy', { temperature: 3.1, apparent_temperature: 1 }),
      weather('weather.lh_fixture_noforecast', 'Station', 'rainy'),
      { entity_id: 'weather.lh_fixture_unavailable', state: 'unavailable', attributes: { friendly_name: 'Offline' } },
      { entity_id: 'sun.lh_fixture_night', state: 'below_horizon', attributes: { friendly_name: 'Sun', next_rising: new Date(now + 9 * HOUR).toISOString(), next_setting: new Date(now + 18 * HOUR).toISOString() } },
      rainSensor('sensor.lh_fixture_rain', now),
      ...rainHeadlineSensors('lh_fixture'),
    ];
    return Object.fromEntries(list.map((s) => [s.entity_id, s]));
  };
  const build = (base: HomeAssistant): HomeAssistant => ({ ...base, states: { ...base.states, ...states() }, connection }) as unknown as HomeAssistant;
  const cards: Card[] = [];
  for (const glass of glasses) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '24px', padding: '24px', borderRadius: '24px', background: GROUND[glass], width: '100%', boxSizing: 'border-box' });
    for (const cell of CELLS.filter((c) => !only || c.name === only)) {
      const card = document.createElement(TAGS.weather) as Card;
      card.dataset.cell = cell.name;
      card.style.width = '384px';
      card.setConfig({ type: CARD_TYPES.weather, ...cell.config, look: { glass } });
      card.hass = build(ctx.hass);
      cards.push(card);
      row.append(card);
    }
    ctx.container.append(row);
  }
  ctx.onHass((next) => {
    const merged = build(next);
    for (const c of cards) c.hass = merged;
  });
};
