import type { HaConnectionEvent, HaConnectionLike } from '@decibel95/liquid-core';

/**
 * A small scripted `hass.connection` for the device card tests (core's own test helper is not shipped). It records
 * every subscription with its message, resolves each subscribe on the next microtask, lets a test push a
 * `history/stream` event into one, and marks it unsubscribed when the hub lets it go.
 */
export interface FakeSub {
  msg: { type: string; [key: string]: unknown };
  unsubscribed: boolean;
  push(event: unknown): void;
}

export class FakeConnection implements HaConnectionLike {
  readonly subs: FakeSub[] = [];
  private readonly listeners: Record<HaConnectionEvent, Set<() => void>> = { ready: new Set(), disconnected: new Set() };

  subscribeMessage<T>(callback: (msg: T) => void, msg: { type: string; [key: string]: unknown }): Promise<() => Promise<void>> {
    const sub: FakeSub = { msg, unsubscribed: false, push: (event) => callback(event as T) };
    this.subs.push(sub);
    return Promise.resolve(async () => {
      sub.unsubscribed = true;
    });
  }

  sendMessagePromise<T>(): Promise<T> {
    return new Promise<T>(() => undefined);
  }

  addEventListener(event: HaConnectionEvent, listener: () => void): void {
    this.listeners[event].add(listener);
  }

  removeEventListener(event: HaConnectionEvent, listener: () => void): void {
    this.listeners[event].delete(listener);
  }

  /** The entity ids of the history streams that are open (subscribed and not let go). */
  openStreams(): string[] {
    return this.subs
      .filter((s) => s.msg.type === 'history/stream' && !s.unsubscribed)
      .flatMap((s) => s.msg.entity_ids as string[])
      .sort();
  }

  /** Every history stream ever opened, by entity id. */
  everStreamed(): string[] {
    return [...new Set(this.subs.filter((s) => s.msg.type === 'history/stream').flatMap((s) => s.msg.entity_ids as string[]))].sort();
  }

  /** The stream subscription of `entityId` that is still open. */
  stream(entityId: string): FakeSub | undefined {
    return this.subs.find((s) => s.msg.type === 'history/stream' && !s.unsubscribed && (s.msg.entity_ids as string[]).includes(entityId));
  }
}

/** A `history/stream` event for one entity from `[state, epoch ms]` rows (`lu` in seconds, as HA sends it). */
export function streamEvent(entityId: string, rows: ReadonlyArray<readonly [string, number]>): { states: Record<string, { s: string; lu: number }[]> } {
  return { states: { [entityId]: rows.map(([s, t]) => ({ s, lu: t / 1000 })) } };
}
