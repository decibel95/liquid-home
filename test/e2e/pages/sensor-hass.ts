import type { HaConnectionEvent, HaConnectionLike, HassEntity, HomeAssistant, StatisticsRow } from '@decibel95/liquid-core';
import { cardStates, fakeFormat } from '../../cards/sensor/fixtures';
import { formatEntityState as deviceFormat } from '../../cards/device/fixtures';
import { multisensor, outsideTemperature } from '../../devices/fixtures';

/**
 * Shared by the e2e pages of the sensor and device cards (sensors.html, perf.html page=sensors): a scriptable stand-in for
 * the HA websocket connection (`hass.connection`) and a hass that holds every sensor card fixture plus the Multisensor
 * and Outside Temperature devices. Nothing talks to Home Assistant.
 */
const MIN = 60_000;
const HOUR = 60 * MIN;

export interface RawRow {
  t: number;
  s: string;
}

/** One `subscribeMessage` call as the connection saw it. */
export interface Sub {
  id: number;
  type: string;
  entity: string;
  /** `start_time` of the message, epoch ms. */
  start: number;
  /** The `resubscribe` option that was passed (core passes false on every raw key). */
  resubscribe: boolean | undefined;
  /** The socket generation it was sent on (grows on every disconnect). */
  socket: number;
  unsubscribed: boolean;
  unsubscribeCalls: number;
  cb: (event: unknown) => void;
}

export interface Command {
  type: string;
  entity: string;
  start: number;
  period?: unknown;
  types?: unknown;
}

type Listener = () => void;

export class E2eConnection implements HaConnectionLike {
  connected = true;
  /** Grows on every disconnect: what was subscribed on an older socket never receives anything again. */
  socket = 1;
  readonly subs: Sub[] = [];
  readonly commands: Command[] = [];
  /** `subscribeMessage` calls that arrived while the socket was down (js-websocket 9.4.0 hangs them forever). */
  attemptsWhileDown = 0;
  raw: Record<string, RawRow[]> = {};
  stats: Record<string, StatisticsRow[]> = {};
  /** Rows for an entity without a series of its own. */
  synth: (id: string) => RawRow[] = () => [];
  /** Answers wait while true; `release()` lets them out. */
  hold = false;
  delayMs = 0;
  /** `history/stream` rejects with this error while set (`unknown_command` before the history integration loaded). */
  historyError: { code: string; message: string } | null = null;
  /** `recorder/statistics_during_period` rejects with this error while set. */
  statsError: { code: string; message: string } | null = null;
  private waiting: (() => void)[] = [];
  private nextId = 1;
  private readonly listeners: Record<HaConnectionEvent, Set<Listener>> = { ready: new Set(), disconnected: new Set() };

  private later(fn: () => void): void {
    if (this.hold) this.waiting.push(fn);
    else if (this.delayMs > 0) setTimeout(fn, this.delayMs);
    else queueMicrotask(fn);
  }

  /** Lets every held answer out. */
  release(): void {
    this.hold = false;
    const fns = this.waiting.splice(0);
    for (const fn of fns) fn();
  }

  rowsOf(id: string): RawRow[] {
    return this.raw[id] ?? this.synth(id);
  }

  subscribeMessage<T>(callback: (msg: T) => void, msg: { type: string; [key: string]: unknown }, options?: { resubscribe?: boolean }): Promise<() => Promise<void>> {
    const entity = (msg.entity_ids as string[] | undefined)?.[0] ?? '';
    const start = Date.parse(String(msg.start_time));
    const sub: Sub = { id: this.nextId++, type: msg.type, entity, start, resubscribe: options?.resubscribe, socket: this.socket, unsubscribed: false, unsubscribeCalls: 0, cb: callback as (event: unknown) => void };
    this.subs.push(sub);
    if (!this.connected) {
      this.attemptsWhileDown++;
      return new Promise(() => undefined);
    }
    if (msg.type !== 'history/stream') return Promise.reject({ code: 'unknown_command', message: msg.type });
    if (this.historyError) {
      const err = this.historyError;
      return new Promise((_, reject) => queueMicrotask(() => reject(err)));
    }
    const rows = this.rowsOf(entity);
    let i = 0;
    while (i < rows.length && rows[i].t < start) i++;
    // HA sends the state the window starts in (the newest row before start_time) first.
    const shown = i > 0 ? [rows[i - 1], ...rows.slice(i)] : rows.slice(i);
    this.later(() => {
      if (sub.unsubscribed || sub.socket !== this.socket) return;
      sub.cb({ states: shown.length ? { [entity]: shown.map((r) => ({ s: r.s, lu: r.t / 1000 })) } : {}, start_time: start / 1000, end_time: Date.now() / 1000 });
    });
    return Promise.resolve(async () => {
      sub.unsubscribeCalls++;
      sub.unsubscribed = true;
    });
  }

  sendMessagePromise<T>(msg: { type: string; [key: string]: unknown }): Promise<T> {
    const entity = (msg.statistic_ids as string[] | undefined)?.[0] ?? '';
    const start = Date.parse(String(msg.start_time));
    this.commands.push({ type: msg.type, entity, start, period: msg.period, types: msg.types });
    if (!this.connected) return new Promise(() => undefined);
    if (msg.type !== 'recorder/statistics_during_period') return Promise.reject({ code: 'unknown_command', message: msg.type });
    if (this.statsError) {
      const err = this.statsError;
      return Promise.reject(err);
    }
    const rows = (this.stats[entity] ?? []).filter((r) => r.start >= start);
    return new Promise((resolve) => this.later(() => resolve((rows.length ? { [entity]: rows } : {}) as T)));
  }

  addEventListener(event: HaConnectionEvent, listener: Listener): void {
    this.listeners[event].add(listener);
  }

  removeEventListener(event: HaConnectionEvent, listener: Listener): void {
    this.listeners[event].delete(listener);
  }

  /** The socket drops: `disconnected` fires, nothing is delivered on the old socket any more. */
  disconnect(): void {
    this.connected = false;
    this.socket++;
    for (const l of [...this.listeners.disconnected]) l();
  }

  /** The socket is back: `ready` fires (the real Connection resubscribes only subscriptions without `resubscribe: false`). */
  reconnect(): void {
    this.connected = true;
    for (const l of [...this.listeners.ready]) l();
  }

  /** A live state on every open stream of `entityId`; returns how many streams got it. */
  push(entityId: string, s: string, t = Date.now()): number {
    let n = 0;
    for (const sub of this.subs) {
      if (sub.unsubscribed || sub.socket !== this.socket || sub.type !== 'history/stream' || sub.entity !== entityId) continue;
      sub.cb({ states: { [entityId]: [{ s, lu: t / 1000 }] } });
      n++;
    }
    return n;
  }

  /** Streams that are subscribed and not let go, optionally of one entity. */
  open(entityId?: string): Sub[] {
    return this.subs.filter((s) => !s.unsubscribed && s.socket === this.socket && s.type === 'history/stream' && (!entityId || s.entity === entityId));
  }

  /** What a spec reads: plain data only. */
  report() {
    const plain = (s: Sub) => ({ id: s.id, entity: s.entity, start: s.start, resubscribe: s.resubscribe, socket: s.socket, unsubscribed: s.unsubscribed, unsubscribeCalls: s.unsubscribeCalls });
    return {
      connected: this.connected,
      socket: this.socket,
      attemptsWhileDown: this.attemptsWhileDown,
      subs: this.subs.map(plain),
      open: this.open().map(plain),
      commands: this.commands.slice(),
    };
  }
}

/** A deterministic 24 h series (49 half-hourly rows, the last one is the current state) for an entity without its own. */
export function synthSeries(id: string, current: number, now: number): RawRow[] {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
  const phase = (h % 628) / 100;
  const amp = Math.max(Math.abs(current) * 0.08, 0.5);
  const dp = Number.isInteger(current) ? 0 : 1;
  return Array.from({ length: 49 }, (_, i) => ({
    t: now - (48 - i) * 30 * MIN,
    s: (i === 48 ? current : current + amp * Math.sin(i / 6 + phase)).toFixed(dp),
  }));
}

export interface SensorsHass {
  hass: HomeAssistant;
  conn: E2eConnection;
  /** The service calls the cards made (`hass.callService`). */
  calls: { domain: string; service: string; data: unknown }[];
}

/**
 * The page hass: every sensor card fixture, the Multisensor (with its child Socket and the Remote) and Outside
 * Temperature devices, the fixtures' own series on `conn` and a synthetic 24 h series for every other numeric sensor.
 */
export function makeSensorsHass(opts: { glass: 'dark' | 'light'; language?: string; now?: number }): SensorsHass {
  const now = opts.now ?? Date.now();
  const cards = cardStates(now);
  const devices = [multisensor(), outsideTemperature()];
  const conn = new E2eConnection();
  for (const c of cards) {
    if (c.raw) conn.raw[c.stateObj.entity_id] = c.raw;
    if (c.stats) conn.stats[c.stateObj.entity_id] = c.stats;
  }
  const merge = <K extends 'states' | 'entities' | 'devices' | 'areas'>(key: K) => Object.assign({}, ...devices.map((d) => d[key])) as Record<string, unknown>;
  const states: Record<string, HassEntity> = { ...(merge('states') as Record<string, HassEntity>) };
  const entities: Record<string, unknown> = { ...merge('entities') };
  // HA states carry a friendly_name (device name and entity name); the device fixtures hold only the registry names.
  const deviceNames: Record<string, string> = {};
  for (const d of devices) for (const dev of Object.values(d.devices ?? {})) deviceNames[dev.id] = dev.name_by_user ?? dev.name ?? '';
  for (const [id, entry] of Object.entries(entities as Record<string, { device_id?: string | null; name?: string | null }>)) {
    const st = states[id];
    if (!st || st.attributes.friendly_name || !entry.device_id) continue;
    const friendly = [deviceNames[entry.device_id], entry.name].filter(Boolean).join(' ');
    if (friendly) states[id] = { ...st, attributes: { ...st.attributes, friendly_name: friendly } };
  }
  const dp: Record<string, number | undefined> = {};
  for (const c of cards) {
    states[c.stateObj.entity_id] = c.stateObj;
    entities[c.stateObj.entity_id] = { entity_id: c.stateObj.entity_id, platform: 'template', ...(c.dp === undefined ? {} : { display_precision: c.dp }) };
    dp[c.stateObj.entity_id] = c.dp;
  }
  conn.synth = (id) => {
    const s = hassRef.current.states[id];
    const n = Number(s?.state);
    return s && Number.isFinite(n) && (s.attributes.unit_of_measurement || s.attributes.state_class) ? synthSeries(id, n, now) : [];
  };
  const cardFormat = fakeFormat(entities as Record<string, { display_precision?: number }>);
  const cardIds = new Set(cards.map((c) => c.stateObj.entity_id));
  const calls: { domain: string; service: string; data: unknown }[] = [];
  const lang = opts.language ?? 'en';
  const hass = {
    states,
    entities,
    devices: merge('devices'),
    areas: merge('areas'),
    language: lang,
    locale: { language: lang, number_format: 'language', time_zone: 'server', time_format: '24' },
    themes: { darkMode: opts.glass === 'dark' },
    config: { unit_system: { temperature: '°C' }, time_zone: 'Europe/Amsterdam', components: ['history', 'recorder'], version: '2026.11.2' },
    connection: conn,
    callService: async (domain: string, service: string, data: unknown) => {
      calls.push({ domain, service, data });
    },
    formatEntityState: (stateObj: HassEntity, state?: string) => (cardIds.has(stateObj.entity_id) ? cardFormat(stateObj, state) : deviceFormat(stateObj, state)),
  } as unknown as HomeAssistant;
  const hassRef = { current: hass };
  return { hass, conn, calls };
}

export const HOURS = HOUR;
