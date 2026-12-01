import type { HaConnectionLike, StatisticsRow } from '@decibel95/liquid-core';

/** One raw history row: epoch ms (`last_updated`) and the state string. */
export interface RawRow {
  t: number;
  s: string;
}

export interface FakeSubscription {
  msg: { type: string; entity_ids?: string[]; start_time?: string; [k: string]: unknown };
  callback: (ev: unknown) => void;
  unsubscribed: boolean;
}

export interface FakeHistoryOptions {
  /** Raw rows per entity (sorted by time); an entity without rows answers an empty window. */
  raw?: Record<string, RawRow[]>;
  /** Hourly statistics rows per entity; an entity without rows answers no statistics (the hub then falls back to raw). */
  stats?: Record<string, StatisticsRow[]>;
  /** Answer delay in ms (0: on the next microtask). */
  delay?: number;
}

/**
 * A small stand-in for HA's websocket connection (core's FakeConnection is a test helper that the tarball does not
 * ship): `history/stream` answers one historical event with the rows inside the requested window plus the state the
 * window starts in, then stays open for live rows (`push`); `recorder/statistics_during_period` answers the hourly
 * rows inside the window. Used by the sensor card tests and the dev harness slot. Nothing talks to Home Assistant.
 */
export class FakeHistoryConnection implements HaConnectionLike {
  readonly subscriptions: FakeSubscription[] = [];
  readonly commands: { type: string; [k: string]: unknown }[] = [];
  /** Set by a test to make the next answers wait. */
  delay: number;

  constructor(private readonly options: FakeHistoryOptions = {}) {
    this.delay = options.delay ?? 0;
  }

  private later(fn: () => void): void {
    if (this.delay > 0) setTimeout(fn, this.delay);
    else queueMicrotask(fn);
  }

  /** Replace the raw rows of one entity (a later subscription sees them). */
  setRaw(entityId: string, rows: RawRow[]): void {
    (this.options.raw ??= {})[entityId] = rows;
  }

  subscribeMessage<T>(callback: (ev: T) => void, msg: { type: string; [k: string]: unknown }): Promise<() => Promise<void>> {
    const sub: FakeSubscription = { msg: msg as FakeSubscription['msg'], callback: callback as (ev: unknown) => void, unsubscribed: false };
    this.subscriptions.push(sub);
    if (msg.type === 'history/stream') {
      const id = (msg.entity_ids as string[])[0];
      const start = Date.parse(String(msg.start_time));
      const rows = this.options.raw?.[id] ?? [];
      let i = 0;
      while (i < rows.length && rows[i].t < start) i++;
      // HA sends the state the window starts in (the newest row before start_time) first.
      const shown = i > 0 ? [rows[i - 1], ...rows.slice(i)] : rows.slice(i);
      this.later(() => {
        if (sub.unsubscribed) return;
        sub.callback({
          states: shown.length ? { [id]: shown.map((r) => ({ s: r.s, lu: r.t / 1000 })) } : {},
          start_time: start / 1000,
          end_time: Date.now() / 1000,
        });
      });
    }
    return Promise.resolve(async () => {
      sub.unsubscribed = true;
    });
  }

  sendMessagePromise<T>(msg: { type: string; [k: string]: unknown }): Promise<T> {
    this.commands.push(msg);
    if (msg.type !== 'recorder/statistics_during_period') return Promise.reject({ code: 'unknown_command', message: msg.type });
    const id = (msg.statistic_ids as string[])[0];
    const start = Date.parse(String(msg.start_time));
    const rows = (this.options.stats?.[id] ?? []).filter((r) => r.start >= start);
    return new Promise((resolve) => this.later(() => resolve((rows.length ? { [id]: rows } : {}) as T)));
  }

  /** A live state on every open stream of `entityId`. */
  push(entityId: string, s: string, t = Date.now()): void {
    for (const sub of this.subscriptions) {
      if (sub.unsubscribed || sub.msg.type !== 'history/stream' || sub.msg.entity_ids?.[0] !== entityId) continue;
      sub.callback({ states: { [entityId]: [{ s, lu: t / 1000 }] } });
    }
  }

  /** Open history streams (not unsubscribed), optionally of one entity. */
  open(entityId?: string): FakeSubscription[] {
    return this.subscriptions.filter((s) => !s.unsubscribed && s.msg.type === 'history/stream' && (!entityId || s.msg.entity_ids?.[0] === entityId));
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}
