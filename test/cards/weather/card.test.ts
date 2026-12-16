// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TILE, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { LH_ICONS } from '../../../src/icons';
import { LiquidHomeWeatherCard } from '../../../src/cards/weather';
import { weatherCardStyles } from '../../../src/cards/weather/styles';
import * as RAIN_STYLES from '../../../src/cards/weather/rain-block';

type Sub = { msg: Record<string, unknown>; opts: unknown; cb: (ev: unknown) => void; unsub: ReturnType<typeof vi.fn> };

/** A fake js-websocket connection: records each subscribe; push() sends an event to the live subscriptions of a type. */
class FakeConnection {
  connected = true;
  subs: Sub[] = [];
  private listeners: Record<string, Set<() => void>> = { ready: new Set(), disconnected: new Set() };
  subscribeMessage(cb: (ev: unknown) => void, msg: Record<string, unknown>, opts?: unknown) {
    const unsub = vi.fn(async () => undefined);
    this.subs.push({ msg, opts, cb, unsub });
    return Promise.resolve(unsub);
  }
  sendMessagePromise() {
    return new Promise(() => undefined);
  }
  addEventListener(e: string, l: () => void) {
    this.listeners[e].add(l);
  }
  removeEventListener(e: string, l: () => void) {
    this.listeners[e].delete(l);
  }
  emit(e: 'ready' | 'disconnected') {
    this.connected = e === 'ready';
    for (const l of [...this.listeners[e]]) l();
  }
  listening(e: string) {
    return this.listeners[e].size;
  }
  push(type: string, forecast: unknown) {
    for (const s of this.subs) if (s.msg.forecast_type === type) s.cb({ type, forecast });
  }
  types() {
    return this.subs.map((s) => `${s.msg.entity_id} ${s.msg.forecast_type}`);
  }
}

const M = 60000;
const H = 60 * M;
/** 14:32 in Amsterdam (HA's server zone in these tests). */
const NOW = Date.parse('2026-12-15T13:32:00Z');

const entity = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({ entity_id, state, attributes });

const weather = (state = 'cloudy', extra: Record<string, unknown> = {}) =>
  entity('weather.home', state, { friendly_name: 'Home', temperature: 7.2, apparent_temperature: 4, supported_features: 3, ...extra });

/** Hourly from 14:00 Amsterdam (13:00 UTC): temperatures 7, 7, 6, 5, 4, 3, 3, 2. */
const HOURLY = [7, 7, 6, 5, 4, 3, 3, 2].map((temperature, i) => ({
  datetime: new Date(Date.parse('2026-12-15T13:00:00Z') + i * H).toISOString(),
  condition: i === 1 ? 'rainy' : 'cloudy',
  temperature,
  precipitation_probability: i === 1 ? 60 : 0,
}));
/** Daily from today (noon UTC): the Weather board's week. */
const DAILY = (
  [
    ['rainy', 3, 8, 80],
    ['cloudy', 2, 7, 20],
    ['partlycloudy', 1, 9, 0],
    ['sunny', -1, 6, 0],
    ['snowy', -3, 2, 60],
    ['fog', 0, 4, 10],
    ['lightning', 4, 11, 70],
  ] as const
).map(([condition, templow, temperature, chance], i) => ({
  datetime: new Date(Date.parse('2026-12-15T11:00:00Z') + i * 24 * H).toISOString(),
  condition,
  templow,
  temperature,
  precipitation_probability: chance,
}));

/** The rain sensor in the documented format: 24 steps from 14:30 Amsterdam, rain from 14:50 (light), peak at 15:05. */
function rain(step = 5 * M, values = [0, 0, 0, 0, 0.2, 0.6, 1.4, 2.1, 1.6, 0.9, 0.4, 0.1, ...Array(12).fill(0)]) {
  const start = Date.parse('2026-12-15T13:30:00Z');
  return entity('sensor.rain', '0', {
    unit_of_measurement: 'mm/h',
    forecast: values.map((precipitation, i) => ({ datetime: new Date(start + i * step).toISOString(), precipitation })),
  });
}

function makeHass(conn: FakeConnection, states: HassEntity[] = [], extra: Partial<HomeAssistant> = {}): HomeAssistant {
  const all = [weather(), entity('sun.sun', 'above_horizon', { next_setting: '2026-12-15T15:30:00Z', next_rising: '2026-12-16T07:45:00Z' }), rain(), ...states];
  return {
    states: Object.fromEntries(all.map((s) => [s.entity_id, s])),
    entities: {},
    devices: {},
    language: 'en',
    locale: { language: 'en-GB', time_zone: 'server', time_format: '24' },
    config: { unit_system: { temperature: '°C' }, time_zone: 'Europe/Amsterdam' },
    themes: { darkMode: true },
    connection: conn,
    callService: vi.fn(async () => undefined),
    ...extra,
  } as unknown as HomeAssistant;
}

const cards: LiquidHomeWeatherCard[] = [];
async function mount(config: Record<string, unknown>, conn = new FakeConnection(), hass?: HomeAssistant) {
  const card = document.createElement(TAGS.weather) as LiquidHomeWeatherCard;
  card.setConfig({ type: CARD_TYPES.weather, entity: 'weather.home', ...config });
  card.hass = hass ?? makeHass(conn);
  document.body.append(card);
  cards.push(card);
  await flush(card);
  return { card, conn };
}

async function flush(card: LiquidHomeWeatherCard) {
  for (let i = 0; i < 4; i++) {
    await Promise.resolve();
    await card.updateComplete;
  }
}

const root = (card: LiquidHomeWeatherCard) => card.shadowRoot!;
const $ = (card: LiquidHomeWeatherCard, sel: string) => root(card).querySelector<HTMLElement>(sel);
const $$ = (card: LiquidHomeWeatherCard, sel: string) => [...root(card).querySelectorAll<HTMLElement>(sel)];
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const path = (el: Element | null) => el?.querySelector('path')?.getAttribute('d');

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  for (const c of cards.splice(0)) c.remove();
  vi.useRealTimers();
});

describe('weather card: subscriptions', () => {
  it('subscribes to weather/subscribe_forecast per type, with resubscribe off', async () => {
    const { conn } = await mount({});
    expect(conn.subs.map((s) => s.msg)).toEqual([
      { type: 'weather/subscribe_forecast', entity_id: 'weather.home', forecast_type: 'hourly' },
      { type: 'weather/subscribe_forecast', entity_id: 'weather.home', forecast_type: 'daily' },
    ]);
    expect(conn.subs.map((s) => s.opts)).toEqual([{ resubscribe: false }, { resubscribe: false }]);
  });

  it('subscribes only to what the view needs and the entity offers', async () => {
    expect((await mount({ show_daily: false })).conn.types()).toEqual(['weather.home hourly']);
    expect((await mount({ show_hourly: false })).conn.types()).toEqual(['weather.home daily']);
    expect((await mount({ show_hourly: false, show_daily: false })).conn.types()).toEqual([]);
    const conn = new FakeConnection();
    await mount({}, conn, makeHass(conn, [weather('cloudy', { supported_features: 4 })]));
    expect(conn.types()).toEqual(['weather.home twice_daily']);
  });

  it('never reads the forecast attribute', async () => {
    const conn = new FakeConnection();
    const { card } = await mount({}, conn, makeHass(conn, [weather('cloudy', { supported_features: 0, forecast: DAILY })]));
    expect(conn.subs).toEqual([]);
    expect($$(card, '.day')).toHaveLength(0);
    expect(text($(card, '.notice'))).toBe('Forecast unavailable');
  });

  it('unsubscribes when the card leaves the page', async () => {
    const { card, conn } = await mount({});
    card.remove();
    expect(conn.subs.map((s) => s.unsub.mock.calls.length)).toEqual([1, 1]);
    expect(conn.listening('ready')).toBe(0);
    expect(conn.listening('disconnected')).toBe(0);
  });

  it('resubscribes when it comes back', async () => {
    const { card, conn } = await mount({});
    card.remove();
    document.body.append(card);
    await flush(card);
    expect(conn.types()).toEqual(['weather.home hourly', 'weather.home daily', 'weather.home hourly', 'weather.home daily']);
  });

  it('unsubscribes the old entity on an entity change', async () => {
    const conn = new FakeConnection();
    const hass = makeHass(conn, [entity('weather.other', 'sunny', { supported_features: 1, temperature: 3 })]);
    const { card } = await mount({}, conn, hass);
    card.setConfig({ type: CARD_TYPES.weather, entity: 'weather.other' });
    await flush(card);
    expect(conn.subs.slice(0, 2).map((s) => s.unsub.mock.calls.length)).toEqual([1, 1]);
    expect(conn.types().slice(2)).toEqual(['weather.other daily']);
  });

  it('a config change drops the type no longer drawn and keeps the other', async () => {
    const { card, conn } = await mount({});
    card.setConfig({ type: CARD_TYPES.weather, entity: 'weather.home', show_hourly: false });
    await flush(card);
    expect(conn.subs.slice(0, 2).map((s) => s.unsub.mock.calls.length)).toEqual([1, 1]);
    expect(conn.types().slice(2)).toEqual(['weather.home daily']);
    // A render without a change subscribes nothing more.
    card.hass = { ...card.hass!, states: { ...card.hass!.states, 'weather.home': weather('sunny') } };
    await flush(card);
    expect(conn.subs).toHaveLength(3);
  });

  it('a socket that closes drops its unsubscribes; ready subscribes again', async () => {
    const { card, conn } = await mount({});
    conn.push('daily', DAILY);
    await flush(card);
    conn.emit('disconnected');
    conn.emit('ready');
    await flush(card);
    expect(conn.subs.slice(0, 2).map((s) => s.unsub.mock.calls.length)).toEqual([0, 0]);
    expect(conn.types().slice(2)).toEqual(['weather.home hourly', 'weather.home daily']);
    // The forecast drawn before the reconnect stays.
    expect($$(card, '.day')).toHaveLength(7);
  });

  it('an unavailable weather entity subscribes to nothing', async () => {
    const conn = new FakeConnection();
    await mount({}, conn, makeHass(conn, [entity('weather.home', 'unavailable', { friendly_name: 'Home' })]));
    expect(conn.subs).toEqual([]);
  });
});

describe('weather card: render', () => {
  it('draws the head: clock and date in HA zone and language, the conditions', async () => {
    const { card } = await mount({});
    expect(text($(card, '.clock'))).toBe('14:32');
    expect(text($(card, '.date'))).toBe('Tuesday 15 December');
    expect(text($(card, '.nowt'))).toBe('7.2°');
    expect(path($(card, '.nowt'))).toBe(LH_ICONS.cloud);
    expect($$(card, '.nows').map(text)).toEqual(['Cloudy, feels like 4°']);
    expect($(card, 'section.lc.rim')!.getAttribute('aria-label')).toBe('Weather: Home');
  });

  it('the clock ticks at the start of each minute', async () => {
    const { card } = await mount({});
    vi.advanceTimersByTime(59999);
    await flush(card);
    expect(text($(card, '.clock'))).toBe('14:32');
    vi.advanceTimersByTime(1);
    await flush(card);
    expect(text($(card, '.clock'))).toBe('14:33');
    vi.advanceTimersByTime(60000);
    await flush(card);
    expect(text($(card, '.clock'))).toBe('14:34');
  });

  it('12 h locales label the hourly columns with the hour alone; 24 h keeps the minutes', async () => {
    const twelve = new FakeConnection();
    const { card } = await mount({ show_daily: false }, twelve, makeHass(twelve, [], { locale: { language: 'en-US', time_zone: 'server', time_format: '12' } } as never));
    twelve.push('hourly', HOURLY);
    await flush(card);
    expect($$(card, '.hr .ht').map(text)).toEqual(['Now', '3 PM', '4 PM', '5 PM', '6 PM', '7 PM']);
    const h24 = new FakeConnection();
    const { card: card24 } = await mount({ show_daily: false }, h24, makeHass(h24, [], { locale: { language: 'en-US', time_zone: 'server', time_format: '24' } } as never));
    h24.push('hourly', HOURLY);
    await flush(card24);
    expect($$(card24, '.hr .ht').map(text)).toEqual(['Now', '15:00', '16:00', '17:00', '18:00', '19:00']);
  });

  it('draws the hourly strip and the daily rows from the events', async () => {
    const { card, conn } = await mount({});
    conn.push('hourly', HOURLY);
    conn.push('daily', DAILY);
    await flush(card);
    expect($$(card, '.hr .ht').map(text)).toEqual(['Now', '15:00', '16:00', '17:00', '18:00', '19:00']);
    expect($$(card, '.hr .hv').map(text)).toEqual(['7°', '7°', '6°', '5°', '4°', '3°']);
    expect($$(card, '.hr .hp').map(text)).toEqual(['', '60%', '', '', '', '']);
    expect($(card, '.hours')!.classList.contains('scroll')).toBe(false);
    expect($$(card, '.day .dn').map(text)).toEqual(['Today', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon']);
    expect($$(card, '.day .lo').map(text)).toEqual(['3°', '2°', '1°', '-1°', '-3°', '0°', '4°']);
    expect($$(card, '.day .hi').map(text)).toEqual(['8°', '7°', '9°', '6°', '2°', '4°', '11°']);
    expect($$(card, '.day .dp').map(text)).toEqual(['80%', '20%', '', '', '60%', '10%', '70%']);
    expect($$(card, '.day').map((d) => path(d))).toEqual(['cloudRain', 'cloud', 'cloudSun', 'sun', 'cloudSnow', 'cloudFog', 'cloudLightning'].map((k) => LH_ICONS[k as keyof typeof LH_ICONS]));
    expect($$(card, '.rng b').map((b) => [b.style.left, b.style.width])[0]).toEqual(['42.9%', '35.7%']);
    expect($$(card, '.rng s').map((s) => s.style.left)).toEqual(['72.9%']);
    expect($$(card, '.nows').map(text)).toEqual(['Cloudy, feels like 4°', 'H 8° L 3°']);
    expect($(card, '.notice')).toBeNull();
  });

  it('forecast_hours above 6 scrolls; the night hours draw the night icon by sun.sun', async () => {
    const hourly = HOURLY.map((h) => ({ ...h, condition: 'partlycloudy' }));
    const { card, conn } = await mount({ forecast_hours: 8 });
    conn.push('hourly', hourly);
    await flush(card);
    const strip = $(card, '.hours')!;
    expect(strip.classList.contains('scroll')).toBe(true);
    expect(strip.getAttribute('tabindex')).toBe('0');
    expect(strip.getAttribute('aria-label')).toBe('Hourly forecast');
    // Sunset 16:30 Amsterdam: 14:00 to 16:00 by day, 17:00 on at night.
    expect($$(card, '.hr').map((h) => path(h))).toEqual([...Array(3).fill(LH_ICONS.cloudSun), ...Array(5).fill(LH_ICONS.cloudMoon)]);
  });

  it('the rain block: 12 bars, the headline and the axis', async () => {
    const { card } = await mount({ rain_entity: 'sensor.rain' });
    expect(text($(card, '.mhead'))).toBe('Rain from 14:50, light');
    expect($$(card, '.rain i').map((i) => i.style.height)).toEqual(['4.5%', '4.5%', '4.5%', '4.5%', '9.1%', '20.5%', '36.4%', '47.7%', '40.9%', '27.3%', '13.6%', '9.1%']);
    expect($$(card, '.rain i.z')).toHaveLength(4);
    expect($(card, '.rain')!.getAttribute('aria-label')).toBe('Rain in the next hour: Rain from 14:50, light, heaviest around 15:05');
    expect($$(card, '.raxis span').map(text)).toEqual(['Now', '14:50', '15:10', '15:30']);
  });

  it('the rain block reads the hour: dry, until and all hour', async () => {
    const conn = new FakeConnection();
    const wet = [3, 3, 3, 0, ...Array(20).fill(0)];
    const { card } = await mount({ rain_entity: 'sensor.rain' }, conn, makeHass(conn, [rain(5 * M, wet)]));
    expect(text($(card, '.mhead'))).toBe('Rain until 14:45, moderate');
    card.hass = makeHass(conn, [rain(5 * M, Array(24).fill(12))]);
    await flush(card);
    expect(text($(card, '.mhead'))).toBe('Rain for the next hour, heavy');
    card.hass = makeHass(conn, [rain(5 * M, Array(24).fill(0))]);
    await flush(card);
    expect(text($(card, '.mhead'))).toBe('No rain in the next hour');
    expect($(card, '.rain')!.getAttribute('aria-label')).toBe('Rain in the next hour: No rain in the next hour');
  });

  it('hides the rain block for another format or without the option', async () => {
    const conn = new FakeConnection();
    const { card } = await mount({ rain_entity: 'sensor.rain' }, conn, makeHass(conn, [rain(15 * M)]));
    expect($(card, '.rain')).toBeNull();
    const plain = await mount({});
    expect($(plain.card, '.rain')).toBeNull();
    const gone = await mount({ rain_entity: 'sensor.missing' });
    expect($(gone.card, '.rain')).toBeNull();
  });

  it('a forecast of null shows one "Forecast unavailable" row', async () => {
    const { card, conn } = await mount({});
    conn.push('hourly', HOURLY);
    conn.push('daily', null);
    await flush(card);
    expect($$(card, '.hr')).toHaveLength(6);
    expect($$(card, '.notice').map(text)).toEqual(['Forecast unavailable']);
    expect(path($(card, '.notice'))).toBe(LH_ICONS.alert);
  });

  it('a rejected subscription shows the row too', async () => {
    const conn = new FakeConnection();
    conn.subscribeMessage = () => Promise.reject({ code: 'not_supported' });
    const { card } = await mount({ show_hourly: false }, conn);
    await flush(card);
    expect($$(card, '.notice').map(text)).toEqual(['Forecast unavailable']);
  });

  it('hours that all ended count as missing', async () => {
    const { card, conn } = await mount({ show_daily: false });
    conn.push('hourly', HOURLY.slice(0, 1).map((h) => ({ ...h, datetime: '2026-12-15T10:00:00Z' })));
    await flush(card);
    expect($$(card, '.hr')).toHaveLength(0);
    expect($$(card, '.notice').map(text)).toEqual(['Forecast unavailable']);
  });

  it('weather unavailable: the none glyph at the unavailable opacity, one row, no rain', async () => {
    const conn = new FakeConnection();
    const { card } = await mount({ rain_entity: 'sensor.rain' }, conn, makeHass(conn, [entity('weather.home', 'unavailable', { friendly_name: 'Home' })]));
    expect(text($(card, '.clock'))).toBe('14:32');
    expect($(card, '.cond')!.classList.contains('una')).toBe(true);
    expect(path($(card, '.cond'))).toBe(LH_ICONS.none);
    expect(text($(card, '.cond'))).toBe('Unavailable');
    expect($(card, '.cond')!.getAttribute('role')).toBeNull();
    expect($$(card, '.notice').map(text)).toEqual(['Weather unavailable']);
    expect($(card, '.rain')).toBeNull();
  });

  it('a missing entity says so', async () => {
    const { card } = await mount({ entity: 'weather.gone' });
    expect(text($(card, '.unavailable'))).toBe('Entity not found: weather.gone');
  });

  it('without the clock: the card header with name, condition and temperature', async () => {
    const { card } = await mount({ show_clock: false, name: 'Garden' });
    expect($(card, '.clock')).toBeNull();
    expect(text($(card, 'header h2'))).toBe('Garden');
    expect(text($(card, 'header .sub'))).toBe('Cloudy, feels like 4°');
    expect(text($(card, 'header .htemp'))).toBe('7.2°');
    expect(path($(card, 'header .hicon'))).toBe(LH_ICONS.cloud);
    expect($(card, 'header')!.getAttribute('role')).toBe('button');
  });

  it('show_date off hides the date', async () => {
    const { card } = await mount({ show_date: false });
    expect($(card, '.date')).toBeNull();
    expect(text($(card, '.clock'))).toBe('14:32');
  });

  it('partly cloudy at night draws cloudMoon; the temperature entity replaces the temperature', async () => {
    const conn = new FakeConnection();
    const hass = makeHass(conn, [
      weather('partlycloudy', { apparent_temperature: undefined }),
      entity('sun.sun', 'below_horizon'),
      entity('sensor.outside', '3.14', { unit_of_measurement: '°C' }),
    ]);
    const { card } = await mount({ temperature_entity: 'sensor.outside' }, conn, hass);
    expect(path($(card, '.nowt'))).toBe(LH_ICONS.cloudMoon);
    expect(text($(card, '.nowt'))).toBe('3.1°');
    expect($$(card, '.nows').map(text)).toEqual(['Partly cloudy']);
  });

  it('a temperature entity without a number keeps the weather temperature', async () => {
    const conn = new FakeConnection();
    const { card } = await mount({ temperature_entity: 'sensor.outside' }, conn, makeHass(conn, [entity('sensor.outside', 'unavailable')]));
    expect(text($(card, '.nowt'))).toBe('7.2°');
  });

  it("takes HA's condition word when HA has one", async () => {
    const conn = new FakeConnection();
    const localize = (key: string) => (key === 'component.weather.entity_component._.state.cloudy' ? 'Bewolkt' : '');
    const { card } = await mount({}, conn, makeHass(conn, [], { localize } as never));
    expect($$(card, '.nows').map(text)).toEqual(['Bewolkt, feels like 4°']);
  });

  it('Dutch: our words, the Dutch date and number format', async () => {
    const conn = new FakeConnection();
    const { card } = await mount({}, conn, makeHass(conn, [], { language: 'nl', locale: { language: 'nl', time_zone: 'server', time_format: '24' } } as never));
    expect(text($(card, '.date'))).toBe('dinsdag 15 december');
    expect(text($(card, '.nowt'))).toBe('7,2°');
    expect($$(card, '.nows').map(text)).toEqual(['Bewolkt, voelt als 4°']);
  });
});

describe('weather card: tap', () => {
  it('opens more-info by default, from a click and from Enter or Space', async () => {
    const { card } = await mount({});
    const seen: string[] = [];
    card.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    const cond = $(card, '.cond')!;
    expect(cond.getAttribute('role')).toBe('button');
    expect(cond.getAttribute('tabindex')).toBe('0');
    cond.click();
    cond.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    cond.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    cond.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    await flush(card);
    expect(seen).toEqual(['weather.home', 'weather.home', 'weather.home']);
  });

  it('runs the configured action', async () => {
    const conn = new FakeConnection();
    const hass = makeHass(conn);
    await mount({ tap_action: { action: 'perform-action', perform_action: 'script.turn_on', target: { entity_id: 'script.rain' } } }, conn, hass);
    cards[0].shadowRoot!.querySelector<HTMLElement>('.cond')!.click();
    await flush(cards[0]);
    expect(hass.callService).toHaveBeenCalledWith('script', 'turn_on', undefined, { entity_id: 'script.rain' });
  });

  it('a failed action is a toast (common.commandFailed), not a thrown error', async () => {
    const conn = new FakeConnection();
    const hass = makeHass(conn, [], { callService: vi.fn(async () => Promise.reject(new Error('down'))) } as never);
    await mount({ tap_action: { action: 'perform-action', perform_action: 'script.turn_on' } }, conn, hass);
    const card = cards[0];
    const toasts: string[] = [];
    card.addEventListener('hass-notification', (e) => toasts.push((e as CustomEvent).detail.message));
    $(card, '.cond')!.click();
    await flush(card);
    expect(toasts).toEqual(['Command failed']);
  });

  it('the .sr spans are visually hidden (core rule; dialChrome has none)', () => {
    expect(weatherCardStyles.cssText.replace(/\s+/g, ' ')).toContain(
      '.sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }',
    );
  });

  it('the clock keeps its width; the conditions wrap under it when they do not fit; the lines wrap, never cut (W-1 A); no scrollbar', () => {
    const css = weatherCardStyles.cssText.replace(/\s+/g, ' ');
    expect(css).toMatch(/\.head \{[^}]*flex-wrap: wrap;/);
    expect(css).toContain('.clk { flex: none; }');
    // flex-basis 0 with the automatic minimum (the icon and the temperature): never squeezed below them.
    expect(css).toMatch(/\.cond \{[^}]*flex: 1 1 0;/);
    expect(css).not.toMatch(/\.cond \{[^}]*min-width/);
    expect(css).toMatch(/\.nows \{[^}]*contain: inline-size;[^}]*align-self: stretch;[^}]*white-space: normal; text-wrap: balance; overflow-wrap: anywhere; \}/);
    expect(css).not.toMatch(/\.nows \{[^}]*(ellipsis|nowrap)/);
    // The line under the name (no clock) wraps too.
    expect(css).toContain('header .sub { overflow: visible; line-height: 17px; white-space: normal; text-wrap: balance; }');
    expect(css).toContain('.hours.scroll { overflow-x: auto; scrollbar-width: none; }');
    expect(css).toContain('.hours.scroll::-webkit-scrollbar { display: none; }');
  });

  it('the daily rows share one grid: the day column fits the longest name, lo and hi grow, the bars stay aligned', () => {
    const css = weatherCardStyles.cssText.replace(/\s+/g, ' ');
    expect(css).toMatch(/\.days \{[^}]*display: grid; grid-template-columns: minmax\(52px, max-content\) 18px 34px minmax\(30px, max-content\) 1fr minmax\(30px, max-content\);[^}]*padding: 0 10px;/);
    expect(css).toMatch(/\.day \{[^}]*grid-column: 1 \/ -1; grid-template-columns: subgrid;/);
    // The subgrid row itself has no padding (only the fallback row below does).
    expect(css.match(/\.day \{ display: grid;[^}]*\}/)?.[0]).not.toContain('padding');
  });

  it('without subgrid each daily row is its own grid with the board columns, one line', () => {
    const css = weatherCardStyles.cssText.replace(/\s+/g, ' ');
    expect(css).toContain(
      '@supports not (grid-template-columns: subgrid) { .days { padding: 0; } .day { grid-template-columns: 52px 18px 34px 30px 1fr 30px; gap: 8px; padding: 0 10px; } }',
    );
  });

  it('a narrow rain block (below TILE.controlsBelow) keeps only Now and +60 on the axis', async () => {
    const css = weatherCardStyles.cssText.replace(/\s+/g, ' ');
    expect(css).toContain('.rainp { container-type: inline-size; }');
    expect(css).toContain(`@container (max-width: ${TILE.controlsBelow}px) { .raxis .mid { display: none; } }`);
    const { card } = await mount({ rain_entity: 'sensor.rain' });
    expect($$(card, '.raxis span').map((s) => s.className)).toEqual(['', 'mid', 'mid', '']);
  });

  it('a tap target is at least one MENU row (44) high', () => {
    expect(weatherCardStyles.cssText.replace(/\s+/g, ' ')).toContain('.cond.tap, header.tap, .stk.tap { min-height: 44px;');
  });

  it('tap_action none: no button role, nothing fires', async () => {
    const { card } = await mount({ tap_action: 'none' });
    const seen: unknown[] = [];
    card.addEventListener('hass-more-info', (e) => seen.push(e));
    const cond = $(card, '.cond')!;
    expect(cond.getAttribute('role')).toBeNull();
    expect(cond.getAttribute('tabindex')).toBeNull();
    cond.click();
    await flush(card);
    expect(seen).toEqual([]);
  });
});

describe('weather card: hold', () => {
  const press = (el: HTMLElement, type: string) =>
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, pointerType: 'mouse', button: 0, clientX: 5, clientY: 5 }));

  it('a hold runs hold_action; a short press stays the tap', async () => {
    const conn = new FakeConnection();
    const hass = makeHass(conn);
    await mount({ hold_action: { action: 'perform-action', perform_action: 'script.turn_on', target: { entity_id: 'script.hold' } } }, conn, hass);
    const card = cards[0];
    const seen: string[] = [];
    card.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    const cond = $(card, '.cond')!;
    press(cond, 'pointerdown');
    vi.advanceTimersByTime(600);
    press(cond, 'pointerup');
    await flush(card);
    expect(hass.callService).toHaveBeenCalledTimes(1);
    expect(hass.callService).toHaveBeenCalledWith('script', 'turn_on', undefined, { entity_id: 'script.hold' });
    expect(seen).toEqual([]);
    press(cond, 'pointerdown');
    vi.advanceTimersByTime(100);
    press(cond, 'pointerup');
    await flush(card);
    expect(seen).toEqual(['weather.home']);
    expect(hass.callService).toHaveBeenCalledTimes(1);
  });

  it('with a hold, Enter is one tap (core takes the keys, the card adds none)', async () => {
    const { card } = await mount({ hold_action: 'more-info' });
    const seen: string[] = [];
    card.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    $(card, '.cond')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await flush(card);
    expect(seen).toEqual(['weather.home']);
  });

  it('tap none with a hold: still a button, the tap does nothing', async () => {
    const { card } = await mount({ tap_action: 'none', hold_action: 'more-info' });
    const seen: unknown[] = [];
    card.addEventListener('hass-more-info', (e) => seen.push(e));
    const cond = $(card, '.cond')!;
    expect(cond.getAttribute('role')).toBe('button');
    cond.click();
    await flush(card);
    expect(seen).toEqual([]);
  });

  it('without the clock the header takes the hold', async () => {
    const { card } = await mount({ show_clock: false, hold_action: 'more-info', tap_action: 'none' });
    const seen: string[] = [];
    card.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    const header = $(card, 'header')!;
    expect(header.getAttribute('role')).toBe('button');
    press(header, 'pointerdown');
    vi.advanceTimersByTime(600);
    press(header, 'pointerup');
    await flush(card);
    expect(seen).toEqual(['weather.home']);
  });
});

describe('weather card: Lovelace API', () => {
  it('refuses another entity', () => {
    const card = new LiquidHomeWeatherCard();
    expect(() => card.setConfig({ entity: 'light.a' })).toThrow('Liquid Home weather card: set `entity` to a weather entity (weather.*).');
    expect(() => card.setConfig(undefined as never)).toThrow();
  });

  it('stub config picks the first weather entity', () => {
    const hass = { states: { 'light.a': {}, 'weather.forecast_home': {} } } as never;
    expect(LiquidHomeWeatherCard.getStubConfig(hass)).toEqual({ type: CARD_TYPES.weather, entity: 'weather.forecast_home', config_version: 2 });
    expect(LiquidHomeWeatherCard.getStubConfig(undefined)).toEqual({ type: CARD_TYPES.weather, entity: 'weather.example', config_version: 2 });
  });

  it('grid (W-7 D), size and editor', async () => {
    const card = new LiquidHomeWeatherCard();
    // Before setConfig: the default card (everything on).
    expect(card.getGridOptions()).toEqual({ columns: 12, rows: 'auto', min_columns: 6, min_rows: 3 });
    const grid = (c: Record<string, unknown>) => {
      card.setConfig({ entity: 'weather.home', ...c });
      return card.getGridOptions();
    };
    expect(grid({})).toEqual({ columns: 12, rows: 'auto', min_columns: 6, min_rows: 3 });
    const only = { show_clock: false, show_hourly: false, show_daily: false };
    expect(grid(only)).toEqual({ columns: 6, rows: 'auto', min_columns: 3, min_rows: 3 });
    // show_rain without a rain_entity is not rain.
    expect(grid({ ...only, show_rain: true })).toEqual({ columns: 6, rows: 'auto', min_columns: 3, min_rows: 3 });
    expect(grid({ ...only, rain_entity: 'sensor.rain' })).toEqual({ columns: 12, rows: 'auto', min_columns: 6, min_rows: 3 });
    expect(grid({ ...only, show_clock: true })).toEqual({ columns: 6, rows: 'auto', min_columns: 6, min_rows: 3 });
    expect(grid({ ...only, show_hourly: true })).toEqual({ columns: 6, rows: 'auto', min_columns: 6, min_rows: 3 });
    expect(grid({ ...only, show_daily: true })).toEqual({ columns: 12, rows: 'auto', min_columns: 6, min_rows: 3 });
    // A 1.0 config migrates first: view hourly without the clock is the hours only.
    expect(grid({ show_clock: false, view: 'hourly', config_version: 1 })).toEqual({ columns: 6, rows: 'auto', min_columns: 6, min_rows: 3 });
    expect(card.getCardSize()).toBe(6);
    expect((await LiquidHomeWeatherCard.getConfigElement()).tagName.toLowerCase()).toBe(TAGS.weatherEditor);
  });

  it('renders the loading state without hass', async () => {
    const card = document.createElement(TAGS.weather) as LiquidHomeWeatherCard;
    card.setConfig({ entity: 'weather.home' });
    document.body.append(card);
    cards.push(card);
    await card.updateComplete;
    expect(text(card.shadowRoot!.querySelector('.unavailable'))).toBe('Loading');
  });
});

/** A ResizeObserver the test fires by hand (happy-dom lays nothing out), as the alarm card tests. */
const observers: ((entries: unknown[]) => void)[] = [];
function stubResize() {
  observers.length = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private cb: (entries: unknown[]) => void) {}
      observe() {
        observers.push(this.cb);
      }
      disconnect() {}
    },
  );
}
async function resize(card: LiquidHomeWeatherCard, width: number, height = 400) {
  for (const cb of observers) cb([{ borderBoxSize: [{ inlineSize: width, blockSize: height }], contentRect: { width, height } }]);
  await flush(card);
}
async function mountAt(width: number, config: Record<string, unknown>, conn = new FakeConnection(), hass?: HomeAssistant) {
  stubResize();
  const m = await mount(config, conn, hass);
  await resize(m.card, width);
  return m;
}
const feed = async (card: LiquidHomeWeatherCard, conn: FakeConnection) => {
  conn.push('hourly', HOURLY);
  conn.push('daily', DAILY);
  await flush(card);
};
/** A total sensor (Buienradar total in mm over the window) and its average. */
const total = (mm: string) => entity('sensor.rain_total', mm, { unit_of_measurement: 'mm' });
const rate = (mmh: string) => entity('sensor.rain_rate', mmh, { unit_of_measurement: 'mm/h' });

describe('weather card: width (src/weather/layout.ts)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('measures its own width; before the first measurement it lays out at 500', async () => {
    const { card, conn } = await mount({ rain_entity: 'sensor.rain' });
    await feed(card, conn);
    expect($(card, '.clock')!.style.fontSize).toBe('60px');
    expect($$(card, '.hr')).toHaveLength(6);
    expect($(card, '.days')!.className).toBe('days t2');
    expect($(card, '.rain')).not.toBeNull();
  });

  it('500 (12 columns): clock, date, rain block, six hours, days with chance and bar', async () => {
    const { card, conn } = await mountAt(500, { rain_entity: 'sensor.rain' });
    await feed(card, conn);
    expect($(card, 'section')!.className).not.toContain('sm');
    expect($(card, '.clock')!.style.fontSize).toBe('60px');
    expect($(card, '.date')).not.toBeNull();
    expect($(card, '.nowt')!.style.fontSize).toBe('28px');
    expect($$(card, '.rain i')).toHaveLength(12);
    expect($$(card, '.hr')).toHaveLength(6);
    expect($$(card, '.day .dp')).toHaveLength(7);
    expect($$(card, '.day .rng')).toHaveLength(7);
  });

  it('267 (9 columns, phone): four hours, the date, days with the bar but no chance, the rain as a line', async () => {
    const { card, conn } = await mountAt(267, { rain_entity: 'sensor.rain' });
    await feed(card, conn);
    expect($(card, '.clock')!.style.fontSize).toBe('60px');
    expect($(card, '.date')).not.toBeNull();
    expect($(card, '.nowt')!.style.fontSize).toBe('24px');
    expect($$(card, '.hr')).toHaveLength(4);
    expect($(card, '.days')!.className).toBe('days t1');
    expect($$(card, '.day .dp')).toHaveLength(0);
    expect($$(card, '.day .rng')).toHaveLength(7);
    expect($(card, '.rain')).toBeNull();
    expect(text($(card, '.rainl'))).toBe('Rain from 14:50, light');
  });

  it('175 (6 columns, phone): small card, clock 41 px, no date, three hours, days short, no rain', async () => {
    const { card, conn } = await mountAt(175, { rain_entity: 'sensor.rain' });
    await feed(card, conn);
    expect($(card, 'section')!.classList.contains('sm')).toBe(true);
    expect($(card, '.clock')!.style.fontSize).toBe('41px');
    expect($(card, '.date')).toBeNull();
    expect($$(card, '.hr')).toHaveLength(3);
    expect($(card, '.days')!.className).toBe('days t0');
    expect($$(card, '.day .rng')).toHaveLength(0);
    // Today short with the full word for screen readers.
    const today = $(card, '.day .dn')!;
    expect(text(today.querySelector('[aria-hidden="true"]'))).toBe('Today');
    expect(text(today.querySelector('.sr'))).toBe('Today');
    expect($(card, '.rainl')).toBeNull();
    expect($(card, '.rain')).toBeNull();
  });

  it('Dutch below 234: today reads Vand., screen readers Vandaag', async () => {
    const conn = new FakeConnection();
    const hass = makeHass(conn, [], { language: 'nl', locale: { language: 'nl', time_zone: 'server', time_format: '24' } } as never);
    const { card } = await mountAt(200, {}, conn, hass);
    await feed(card, conn);
    const today = $(card, '.day .dn')!;
    expect(text(today.querySelector('[aria-hidden="true"]'))).toBe('Vand.');
    expect(text(today.querySelector('.sr'))).toBe('Vandaag');
  });

  it('more than six hours scroll at the full count, also narrow', async () => {
    const { card, conn } = await mountAt(200, { forecast_hours: 8 });
    await feed(card, conn);
    expect($(card, '.hours')!.classList.contains('scroll')).toBe(true);
    expect($$(card, '.hr')).toHaveLength(8);
  });

  it('119 (3 columns, desktop): the conditions stacked with the full line, no clock, no strip', async () => {
    const { card, conn } = await mountAt(119, {});
    await feed(card, conn);
    expect($(card, '.clock')).toBeNull();
    expect($(card, '.stk')!.classList.contains('cmp')).toBe(false);
    expect($$(card, '.stk .nows').map(text)).toEqual(['Cloudy, feels like 4°', 'H 8° L 3°']);
    // Icon above the temperature at 28 px (the prototype's stk), then the lines.
    expect([...$(card, '.stk')!.children].map((c) => c.tagName.toLowerCase())).toEqual(['svg', 'span', 'span', 'span']);
    expect($(card, '.stk svg')!.getAttribute('width')).toBe('28');
    expect($(card, '.stemp')!.style.fontSize).toBe('28px');
    expect($(card, '.stk')!.getAttribute('role')).toBe('button');
    expect($(card, '.hours')).toBeNull();
    expect($(card, '.days')).toBeNull();
  });

  it('84 (W-1 C): icon and temperature only, a button whose label holds the line and what the tap opens', async () => {
    const { card, conn } = await mountAt(84, {});
    await feed(card, conn);
    const cmp = $(card, '.stk.cmp')!;
    expect(cmp.getAttribute('role')).toBe('button');
    expect(cmp.getAttribute('tabindex')).toBe('0');
    expect(cmp.getAttribute('aria-label')).toBe('Cloudy, feels like 4°, 7.2°. Opens more information');
    expect(text(cmp)).toBe('7.2°');
    expect($(card, '.nows')).toBeNull();
    // The prototype's stk: the icon above the temperature, two lines of the column, 24 px; no one-line .nowt row.
    expect([...cmp.children].map((c) => `${c.tagName.toLowerCase()}.${c.getAttribute('class')}`)).toEqual(['svg.i', 'span.stemp']);
    expect($(card, '.nowt')).toBeNull();
    expect(cmp.querySelector('svg')!.getAttribute('width')).toBe('24');
    expect($(card, '.stemp')!.style.fontSize).toBe('24px');
    const seen: string[] = [];
    card.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    cmp.click();
    await flush(card);
    expect(seen).toEqual(['weather.home']);
  });

  it('84: a long temperature ("-12.5°") is shrunk to fit the column, never cut; a short one keeps 24 px', async () => {
    const conn = new FakeConnection();
    const { card } = await mountAt(84, {}, conn, makeHass(conn, [weather('cloudy', { temperature: -12.5 })]));
    const temp = $(card, '.stemp')!;
    expect(text(temp)).toBe('-12.5°');
    // happy-dom lays nothing out: the column is 56 wide, the text 64 at 24 px.
    Object.defineProperty($(card, '.stk')!, 'clientWidth', { configurable: true, get: () => 56 });
    Object.defineProperty(temp, 'scrollWidth', { configurable: true, get: () => Math.round((parseFloat(temp.style.fontSize) * 64) / 24) });
    card.requestUpdate();
    await flush(card);
    expect(temp.style.fontSize).toBe('21px');
    // A temperature that fits keeps the base size.
    Object.defineProperty(temp, 'scrollWidth', { configurable: true, get: () => 40 });
    card.requestUpdate();
    await flush(card);
    expect(temp.style.fontSize).toBe('24px');
  });

  it('the clock is never cut: a 12 h time wider than the head is shrunk to fit; a 24 h time that fits keeps the prototype size', async () => {
    const at = async (width: number, format: '12' | '24', textWidthAtBase: (size: number) => number, headWidth: number) => {
      const conn = new FakeConnection();
      const hass = makeHass(conn, [], { locale: { language: 'en-US', time_zone: 'server', time_format: format } } as never);
      const { card } = await mountAt(width, {}, conn, hass);
      const clock = $(card, '.head .clock')!;
      // happy-dom lays nothing out: the head is the content width, the clock text grows with its font size.
      Object.defineProperty($(card, '.head')!, 'clientWidth', { configurable: true, get: () => headWidth });
      Object.defineProperty(clock, 'scrollWidth', { configurable: true, get: () => textWidthAtBase(parseFloat(clock.style.fontSize)) });
      card.requestUpdate();
      await flush(card);
      return { card, clock };
    };
    // 246 px (content 202, clock 57): "2:32 PM" 225 wide at 57 px is shrunk to floor(57 * 202 / 225) = 51.
    const twelve = await at(246, '12', (size) => (size * 225) / 57, 202);
    expect(text(twelve.clock)).toBe('2:32 PM');
    expect(twelve.clock.style.fontSize).toBe('51px');
    // 175 px (content 147, clock 41): 162 wide is shrunk to floor(41 * 147 / 162) = 37.
    const narrow = await at(175, '12', (size) => (size * 162) / 41, 147);
    expect(narrow.clock.style.fontSize).toBe('37px');
    // 24 h "14:32" fits: the prototype's 28 % size stays.
    const h24 = await at(246, '24', (size) => (size * 150) / 57, 202);
    expect(text(h24.clock)).toBe('14:32');
    expect(h24.clock.style.fontSize).toBe('57px');
    // Exactly as wide as the head is no overflow.
    const exact = await at(500, '12', (size) => (size * 456) / 60, 456);
    expect(exact.clock.style.fontSize).toBe('60px');
    // A wider card gets the base size back on the next render (set again by the render, then measured).
    const grow = await at(246, '12', (size) => (size * 225) / 57, 202);
    expect(grow.clock.style.fontSize).toBe('51px');
    Object.defineProperty($(grow.card, '.head')!, 'clientWidth', { configurable: true, get: () => 456 });
    await resize(grow.card, 500);
    expect(grow.clock.style.fontSize).toBe('60px');
  });

  it('84 with another tap action: the label without "Opens more information"; no action: an image', async () => {
    const nav = await mountAt(84, { tap_action: { action: 'navigate', navigation_path: '/x' } });
    expect($(nav.card, '.stk.cmp')!.getAttribute('aria-label')).toBe('Cloudy, feels like 4°, 7.2°');
    expect($(nav.card, '.stk.cmp')!.getAttribute('role')).toBe('button');
    const none = await mountAt(84, { tap_action: 'none' });
    const cmp = $(none.card, '.stk.cmp')!;
    expect(cmp.getAttribute('role')).toBe('img');
    expect(cmp.hasAttribute('tabindex')).toBe(false);
    expect(cmp.getAttribute('aria-label')).toBe('Cloudy, feels like 4°, 7.2°');
  });

  it('84 with the weather unavailable: the word in the label, no button', async () => {
    const conn = new FakeConnection();
    const { card } = await mountAt(84, {}, conn, makeHass(conn, [entity('weather.home', 'unavailable', { friendly_name: 'Home' })]));
    const cmp = $(card, '.stk.cmp')!;
    expect(cmp.getAttribute('role')).toBe('img');
    expect(cmp.getAttribute('aria-label')).toBe('Unavailable');
  });

  it('the clock and the conditions off: the name as the heading (W-8 A), at any width', async () => {
    const wide = await mountAt(500, { show_clock: false, show_current: false });
    expect(text($(wide.card, 'header h2'))).toBe('Home');
    expect($(wide.card, 'header')!.hasAttribute('role')).toBe(false);
    expect($(wide.card, '.nowt')).toBeNull();
    const narrow = await mountAt(84, { show_current: false });
    expect(text($(narrow.card, 'header h2'))).toBe('Home');
    expect($(narrow.card, '.stk')).toBeNull();
  });

  it('the clock without the conditions: the clock alone', async () => {
    const { card } = await mountAt(500, { show_current: false });
    expect($(card, '.clock')).not.toBeNull();
    expect($(card, '.cond')).toBeNull();
  });

  it('everything off in YAML: the conditions come back on', async () => {
    const { card } = await mountAt(500, { show_clock: false, show_current: false, show_rain: false, show_hourly: false, show_daily: false });
    expect(text($(card, 'header .sub'))).toBe('Cloudy, feels like 4°');
    expect($(card, 'header')!.getAttribute('role')).toBe('button');
  });

  it('a 1.0 config still works: the recipe sensor as precipitation_entity draws the bars, view daily hides the hours', async () => {
    const { card, conn } = await mountAt(500, { precipitation_entity: 'sensor.rain', view: 'daily', config_version: 1 });
    await feed(card, conn);
    expect($$(card, '.rain i')).toHaveLength(12);
    expect($(card, '.hours')).toBeNull();
    expect($$(card, '.day')).toHaveLength(7);
    expect(conn.types()).toEqual(['weather.home daily']);
  });

  it('show_rain false hides the rain; a total sensor draws the headline block from 302 and the line below', async () => {
    const conn = new FakeConnection();
    const hass = makeHass(conn, [total('3.4'), rate('1.7')]);
    const off = await mountAt(500, { rain_entity: 'sensor.rain', show_rain: false });
    expect($(off.card, '.mpanel.rainp')).toBeNull();
    const block = await mountAt(302, { rain_entity: 'sensor.rain_total', rain_rate_entity: 'sensor.rain_rate', rain_window: 120 }, conn, hass);
    expect(text($(block.card, '.mhead'))).toBe('Rain next 2 hours, light');
    expect($(block.card, '.rmeter')).not.toBeNull();
    await resize(block.card, 301);
    expect($(block.card, '.rmeter')).toBeNull();
    expect($$(block.card, '.rainl span').map(text)).toEqual(['Rain next 2 hours', '3.4 mm']);
    await resize(block.card, 293);
    expect($$(block.card, '.rainl span').map(text)).toEqual(['Rain 2 h', '3.4 mm']);
    await resize(block.card, 229);
    expect($(block.card, '.rainl')).toBeNull();
  });

  it('"Forecast unavailable" only for sections the width draws', async () => {
    // 160 px: no hours (from 172), no days (from 170). A failed forecast says nothing.
    const narrow = await mountAt(160, {});
    narrow.conn.push('hourly', null);
    narrow.conn.push('daily', null);
    await flush(narrow.card);
    expect($$(narrow.card, '.notice')).toHaveLength(0);
    // 171 px: the days show, the hours not: only a failed daily forecast counts.
    const days = await mountAt(171, {});
    days.conn.push('hourly', null);
    days.conn.push('daily', DAILY);
    await flush(days.card);
    expect($$(days.card, '.notice')).toHaveLength(0);
    days.conn.push('daily', null);
    await flush(days.card);
    expect($$(days.card, '.notice').map(text)).toEqual(['Forecast unavailable']);
    // An entity without any forecast type: unsupported, said only where a section is drawn.
    const conn = new FakeConnection();
    const none = await mountAt(160, {}, conn, makeHass(conn, [weather('cloudy', { supported_features: 0 })]));
    expect($$(none.card, '.notice')).toHaveLength(0);
    await resize(none.card, 500);
    expect($$(none.card, '.notice').map(text)).toEqual(['Forecast unavailable']);
  });

  it('the rain line label is fg (the prototype .mrow .ml); the drop keeps the row fg2', async () => {
    const { rainBlockStyles } = RAIN_STYLES;
    const css = rainBlockStyles.cssText.replace(/\s+/g, ' ');
    expect(css).toContain('.rainl .rl { flex: 1 1 auto; min-width: 0; color: var(--lc-fg); }');
    expect(weatherCardStyles.cssText.replace(/\s+/g, ' ')).toMatch(/\.mrow \{[^}]*color: var\(--lc-fg2\);/);
  });

  it('follows the rain sensors: a new state renders', async () => {
    const conn = new FakeConnection();
    const { card } = await mountAt(500, { rain_entity: 'sensor.rain_total', rain_rate_entity: 'sensor.rain_rate' }, conn, makeHass(conn, [total('3.4'), rate('1.7')]));
    expect(text($(card, '.rvl .big'))).toBe('3.4');
    card.hass = makeHass(conn, [total('5.2'), rate('1.7')]);
    await flush(card);
    expect(text($(card, '.rvl .big'))).toBe('5.2');
  });
});

describe('weather card: fixed rows (W-10)', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Content heights by part (happy-dom lays nothing out): head 100, rain block 120, rain line 60, hours 100, days 200. */
  function fakeHeights(card: LiquidHomeWeatherCard, height: number) {
    const section = () => $(card, 'section')!;
    const h = (el: Element) =>
      el.classList.contains('head') || el.tagName === 'HEADER' || el.classList.contains('stk')
        ? 100 + (el.querySelector('.date') ? 20 : 0)
        : el.classList.contains('rainp')
          ? 120
          : el.querySelector('.rainl')
            ? 60
            : el.classList.contains('hours')
              ? 100
              : el.classList.contains('days')
                ? 200
                : 40;
    const sec = section();
    Object.defineProperty(sec, 'clientHeight', { configurable: true, get: () => height });
    Object.defineProperty(sec, 'scrollHeight', { configurable: true, get: () => [...sec.children].reduce((n, el) => n + h(el), 0) });
  }
  const parts = (card: LiquidHomeWeatherCard) => ({
    date: !!$(card, '.date'),
    block: !!$(card, '.rainp'),
    line: !!$(card, '.rainl'),
    hours: !!$(card, '.hours'),
    days: !!$(card, '.days'),
  });

  async function fixedAt(height: number) {
    const { card, conn } = await mountAt(500, { rain_entity: 'sensor.rain', grid_options: { rows: 4 } });
    fakeHeights(card, height);
    await feed(card, conn);
    return { card, conn };
  }

  it('the section takes the cell height', async () => {
    const { card } = await fixedAt(2000);
    expect($(card, 'section')!.classList.contains('fixed')).toBe(true);
    const auto = await mountAt(500, {});
    expect($(auto.card, 'section')!.classList.contains('fixed')).toBe(false);
  });

  it('everything fits: nothing drops (a 1 px rounding is no overflow)', async () => {
    const { card } = await fixedAt(539);
    expect(parts(card)).toEqual({ date: true, block: true, line: false, hours: true, days: true });
  });

  it('drops the days first, then the hours, then the block becomes a line, then the line, then the date', async () => {
    expect(parts((await fixedAt(538)).card)).toEqual({ date: true, block: true, line: false, hours: true, days: false });
    expect(parts((await fixedAt(338)).card)).toEqual({ date: true, block: true, line: false, hours: false, days: false });
    expect(parts((await fixedAt(238)).card)).toEqual({ date: true, block: false, line: true, hours: false, days: false });
    expect(parts((await fixedAt(178)).card)).toEqual({ date: true, block: false, line: false, hours: false, days: false });
    expect(parts((await fixedAt(118)).card)).toEqual({ date: false, block: false, line: false, hours: false, days: false });
    // The head never goes.
    expect($((await fixedAt(10)).card, '.clock')).not.toBeNull();
  });

  it('a new size fits again from nothing dropped', async () => {
    const { card } = await fixedAt(338);
    expect(parts(card).hours).toBe(false);
    fakeHeights(card, 2000);
    await resize(card, 500, 2000);
    expect(parts(card)).toEqual({ date: true, block: true, line: false, hours: true, days: true });
  });

  it('auto rows never drop, however high the content', async () => {
    const { card, conn } = await mountAt(500, { rain_entity: 'sensor.rain' });
    fakeHeights(card, 10);
    await feed(card, conn);
    expect(parts(card)).toEqual({ date: true, block: true, line: false, hours: true, days: true });
  });
});

describe('weather card: fixed rows, review fixes', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Content heights by part, as above: head 120 with the date, hours 100, days 200, a notice 60. */
  function heights(card: LiquidHomeWeatherCard, height: number) {
    const sec = $(card, 'section')!;
    const h = (el: Element) =>
      el.classList.contains('head') ? 120 : el.classList.contains('hours') ? 100 : el.classList.contains('days') ? 200 : el.classList.contains('notice') ? 60 : 40;
    Object.defineProperty(sec, 'clientHeight', { configurable: true, get: () => height });
    Object.defineProperty(sec, 'scrollHeight', { configurable: true, get: () => [...sec.children].reduce((n, el) => n + h(el), 0) });
  }

  it('no part shrinks in a fixed card (the scrolling strip would absorb the overflow)', () => {
    expect(weatherCardStyles.cssText.replace(/\s+/g, ' ')).toContain('.lc.fixed > * { flex-shrink: 0; }');
  });

  it('layout_options.grid_rows (HA 2024.8 to 2024.10) is fixed rows too; anything else is auto', async () => {
    const legacy = await mountAt(500, { layout_options: { grid_rows: 4 } });
    expect($(legacy.card, 'section')!.classList.contains('fixed')).toBe(true);
    // grid_options wins: HA reads layout_options only without it.
    for (const extra of [{ layout_options: { grid_rows: 'auto' } }, { grid_options: { rows: 'auto' } }, { layout_options: { grid_columns: 4 } }, { grid_options: { columns: 6 }, layout_options: { grid_rows: 4 } }]) {
      const auto = await mountAt(500, extra);
      expect($(auto.card, 'section')!.classList.contains('fixed'), JSON.stringify(extra)).toBe(false);
    }
  });

  it('a drop step that lands in the same update as a hass change starts over from nothing dropped', async () => {
    const { card, conn } = await mountAt(500, { grid_options: { rows: 4 } });
    heights(card, 218);
    await feed(card, conn);
    expect([!!$(card, '.hours'), !!$(card, '.days')]).toEqual([false, false]);
    // Room again, and a pending drop step meets a new hass in one update: the level resets.
    heights(card, 2000);
    (card as unknown as { _fitting: boolean })._fitting = true;
    card.hass = makeHass(conn);
    await flush(card);
    expect([!!$(card, '.hours'), !!$(card, '.days')]).toEqual([true, true]);
  });

  it('a pure drop step keeps its level', async () => {
    const { card, conn } = await mountAt(500, { grid_options: { rows: 4 } });
    heights(card, 218);
    await feed(card, conn);
    (card as unknown as { _fitting: boolean })._fitting = true;
    card.requestUpdate();
    await flush(card);
    expect([!!$(card, '.hours'), !!$(card, '.days')]).toEqual([false, false]);
  });

  it('"Forecast unavailable" goes with the sections it speaks of, so it is never what does not fit', async () => {
    const { card, conn } = await mountAt(500, { grid_options: { rows: 4 } });
    // Head 120 and the notice 60 do not fit in 150: the notice goes with the hours.
    heights(card, 150);
    conn.push('hourly', null);
    conn.push('daily', null);
    await flush(card);
    // Hours and days dropped: no notice left.
    expect([!!$(card, '.hours'), !!$(card, '.days'), $$(card, '.notice').length]).toEqual([false, false, 0]);
    expect(text($(card, '.clock'))).toBe('14:32');
  });
});
