import { describe, expect, it, vi } from 'vitest';
import type { HaConnectionLike } from '@decibel95/liquid-core';
import { ForecastController } from '../../../src/cards/weather/forecast-controller';

type Pending = { msg: Record<string, unknown>; cb: (ev: unknown) => void; resolve: (u: () => Promise<void>) => void; reject: (e: unknown) => void };

/** A connection whose subscribes stay pending until the test answers them. */
function connection() {
  const pending: Pending[] = [];
  const listeners: Record<string, Set<() => void>> = { ready: new Set(), disconnected: new Set() };
  const conn = {
    connected: true as boolean,
    subscribeMessage: vi.fn((cb: (ev: unknown) => void, msg: Record<string, unknown>, _opts?: unknown) => new Promise<() => Promise<void>>((resolve, reject) => pending.push({ msg, cb, resolve, reject }))),
    sendMessagePromise: () => new Promise(() => undefined),
    addEventListener: (e: string, l: () => void) => listeners[e].add(l),
    removeEventListener: (e: string, l: () => void) => listeners[e].delete(l),
  };
  const emit = (e: 'ready' | 'disconnected') => {
    conn.connected = e === 'ready';
    for (const l of [...listeners[e]]) l();
  };
  return { conn: conn as unknown as HaConnectionLike & { connected: boolean; subscribeMessage: typeof conn.subscribeMessage }, pending, listeners, emit };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const unsub = () => vi.fn(async () => undefined);

describe('ForecastController', () => {
  it('subscribes per type and stores each event', async () => {
    const changed = vi.fn();
    const { conn, pending } = connection();
    const c = new ForecastController(changed);
    c.sync(conn, 'weather.home', ['hourly', 'daily']);
    expect(pending.map((p) => p.msg)).toEqual([
      { type: 'weather/subscribe_forecast', entity_id: 'weather.home', forecast_type: 'hourly' },
      { type: 'weather/subscribe_forecast', entity_id: 'weather.home', forecast_type: 'daily' },
    ]);
    expect(conn.subscribeMessage.mock.calls.map((call) => call[2])).toEqual([{ resubscribe: false }, { resubscribe: false }]);
    pending[0].cb({ type: 'hourly', forecast: [{ datetime: 'a' }] });
    pending[1].cb({ type: 'daily', forecast: null });
    expect(c.data).toEqual({ hourly: [{ datetime: 'a' }], daily: null });
    pending[1].cb({ type: 'daily', forecast: 'x' });
    expect(c.data.daily).toBeNull();
    pending[1].cb(undefined);
    expect(c.data.daily).toBeNull();
    expect(changed).toHaveBeenCalledTimes(4);
  });

  it('the same connection, entity and types do nothing', () => {
    const { conn } = connection();
    const c = new ForecastController(() => undefined);
    c.sync(conn, 'weather.home', ['daily']);
    c.sync(conn, 'weather.home', ['daily']);
    expect(conn.subscribeMessage).toHaveBeenCalledTimes(1);
  });

  it('a type change unsubscribes the old run and keeps the data of the types still drawn', async () => {
    const { conn, pending } = connection();
    const c = new ForecastController(() => undefined);
    c.sync(conn, 'weather.home', ['hourly', 'daily']);
    const u = [unsub(), unsub()];
    pending[0].resolve(u[0]);
    pending[1].resolve(u[1]);
    await tick();
    pending[0].cb({ forecast: [1] });
    pending[1].cb({ forecast: [2] });
    c.sync(conn, 'weather.home', ['daily']);
    expect(u.map((f) => f.mock.calls.length)).toEqual([1, 1]);
    expect(c.data).toEqual({ daily: [2] });
    // The old run's events are ignored.
    pending[0].cb({ forecast: [9] });
    expect(c.data).toEqual({ daily: [2] });
    expect(pending.slice(2).map((p) => p.msg.forecast_type)).toEqual(['daily']);
  });

  it('an entity change forgets everything', async () => {
    const { conn, pending } = connection();
    const c = new ForecastController(() => undefined);
    c.sync(conn, 'weather.home', ['daily']);
    pending[0].cb({ forecast: [2] });
    c.sync(conn, 'weather.other', ['daily']);
    expect(c.data).toEqual({});
    expect(pending[1].msg.entity_id).toBe('weather.other');
  });

  it('a late answer of an ended run is cancelled at HA', async () => {
    const { conn, pending } = connection();
    const c = new ForecastController(() => undefined);
    c.sync(conn, 'weather.home', ['daily']);
    c.sync(conn, 'weather.other', ['daily']);
    const late = unsub();
    pending[0].resolve(late);
    await tick();
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('a subscribe still pending at stop() is cancelled at HA when it answers', async () => {
    const { conn, pending } = connection();
    const c = new ForecastController(() => undefined);
    c.sync(conn, 'weather.home', ['daily']);
    c.stop();
    const late = unsub();
    pending[0].resolve(late);
    await tick();
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('a late answer after the socket closed is dropped without a call', async () => {
    const { conn, pending, emit } = connection();
    const c = new ForecastController(() => undefined);
    c.sync(conn, 'weather.home', ['daily']);
    emit('disconnected');
    emit('ready');
    const late = unsub();
    pending[0].resolve(late);
    await tick();
    expect(late).not.toHaveBeenCalled();
    // ready subscribed again.
    expect(pending).toHaveLength(2);
  });

  it('a rejected subscribe stores null; a late rejection of an ended run does not', async () => {
    const changed = vi.fn();
    const { conn, pending } = connection();
    const c = new ForecastController(changed);
    c.sync(conn, 'weather.home', ['daily']);
    pending[0].reject({ code: 'not_supported' });
    await tick();
    expect(c.data).toEqual({ daily: null });
    expect(changed).toHaveBeenCalledTimes(1);
    c.sync(conn, 'weather.home', ['hourly']);
    pending[1].reject({ code: 'x' });
    c.sync(conn, 'weather.home', ['daily']);
    await tick();
    expect(c.data).toEqual({});
  });

  it('a closed socket drops the unsubscribes; ready subscribes again and keeps the data', async () => {
    const { conn, pending, emit } = connection();
    const c = new ForecastController(() => undefined);
    c.sync(conn, 'weather.home', ['daily']);
    const u = unsub();
    pending[0].resolve(u);
    await tick();
    pending[0].cb({ forecast: [1] });
    emit('disconnected');
    expect(u).not.toHaveBeenCalled();
    emit('ready');
    expect(pending).toHaveLength(2);
    expect(c.data).toEqual({ daily: [1] });
    c.stop();
    expect(u).not.toHaveBeenCalled();
  });

  it('waits for ready when the connection is down', () => {
    const { conn, pending, emit } = connection();
    conn.connected = false;
    const c = new ForecastController(() => undefined);
    c.sync(conn, 'weather.home', ['daily']);
    expect(pending).toHaveLength(0);
    emit('ready');
    expect(pending).toHaveLength(1);
  });

  it('stop unsubscribes, removes the listeners and forgets the data; while down it calls nothing', async () => {
    const { conn, pending, listeners, emit } = connection();
    const c = new ForecastController(() => undefined);
    c.sync(conn, 'weather.home', ['daily']);
    const u = unsub();
    pending[0].resolve(u);
    await tick();
    pending[0].cb({ forecast: [1] });
    c.stop();
    expect(u).toHaveBeenCalledTimes(1);
    expect([listeners.ready.size, listeners.disconnected.size]).toEqual([0, 0]);
    expect(c.data).toEqual({});
    c.sync(conn, 'weather.home', ['daily']);
    const v = unsub();
    pending[1].resolve(v);
    await tick();
    emit('disconnected');
    c.stop();
    expect(v).not.toHaveBeenCalled();
  });

  it('a new connection object drops the old one without calling its unsubscribes', async () => {
    const a = connection();
    const b = connection();
    const c = new ForecastController(() => undefined);
    c.sync(a.conn, 'weather.home', ['daily']);
    const u = unsub();
    a.pending[0].resolve(u);
    await tick();
    c.sync(b.conn, 'weather.home', ['daily']);
    expect(u).not.toHaveBeenCalled();
    expect([a.listeners.ready.size, a.listeners.disconnected.size, b.listeners.ready.size, b.listeners.disconnected.size]).toEqual([0, 0, 1, 1]);
    expect(b.pending).toHaveLength(1);
  });

  it('no entity or no connection subscribes nothing; an unsubscribe that fails is swallowed', async () => {
    const { conn, pending } = connection();
    const c = new ForecastController(() => undefined);
    c.sync(conn, '', ['daily']);
    expect(pending).toHaveLength(0);
    c.sync(undefined, 'weather.home', ['daily']);
    c.sync(conn, 'weather.home', ['daily']);
    const bad = vi.fn(() => Promise.reject(new Error('gone')));
    pending[0].resolve(bad);
    await tick();
    c.stop();
    await tick();
    expect(bad).toHaveBeenCalledTimes(1);
  });
});
