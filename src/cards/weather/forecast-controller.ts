import type { HaConnectionLike } from '@decibel95/liquid-core';
import type { ForecastEntry } from '../../weather/forecast';
import type { ForecastType } from '../../weather/model';

/** One `weather/subscribe_forecast` event (HA core weather/websocket_api.py): the type and its entries, or null. */
export interface ForecastEvent {
  type: ForecastType;
  forecast: ForecastEntry[] | null;
}

/** What arrived per type: undefined nothing yet, null the subscription failed or sent null. */
export type ForecastData = Partial<Record<ForecastType, ForecastEntry[] | null>>;

/**
 * The forecast subscriptions of one weather card: `weather/subscribe_forecast` per type the card draws (no polling,
 * no `forecast` attribute). sync() is called on every update and only acts when the connection, the entity or the
 * types change; stop() on disconnect. The connection rules of liquid-core's HaConnectionLike hold: subscribe with
 * `resubscribe: false` and again on `ready`, never between `disconnected` and `ready`, drop the unsubscribe
 * functions of a closed socket without calling them, and ignore a late answer of an old subscription.
 */
export class ForecastController {
  /** The entries per type, kept across a reconnect (the last forecast stays drawn). */
  data: ForecastData = {};
  private _conn?: HaConnectionLike;
  private _entity = '';
  private _types: ForecastType[] = [];
  /** Bumped on every teardown: callbacks and answers of an older run are ignored. */
  private _run = 0;
  /** Bumped when the socket closes: an unsubscribe of an older socket is never called. */
  private _socket = 0;
  private _unsubs: (() => Promise<void>)[] = [];

  constructor(private readonly _changed: () => void) {}

  /** Follow `conn`, `entity` and `types`; nothing happens when none changed. */
  sync(conn: HaConnectionLike | undefined, entity: string, types: readonly ForecastType[]): void {
    const same = conn === this._conn && entity === this._entity && types.length === this._types.length && types.every((t, i) => t === this._types[i]);
    if (same) return;
    const connChanged = conn !== this._conn;
    this._teardown(!connChanged);
    if (connChanged) {
      this._conn?.removeEventListener('ready', this._onReady);
      this._conn?.removeEventListener('disconnected', this._onClosed);
      conn?.addEventListener('ready', this._onReady);
      conn?.addEventListener('disconnected', this._onClosed);
    }
    // Another entity keeps nothing; the same entity keeps the types it still draws.
    if (entity !== this._entity || connChanged) this.data = {};
    else for (const k of Object.keys(this.data) as ForecastType[]) if (!types.includes(k)) delete this.data[k];
    this._conn = conn;
    this._entity = entity;
    this._types = [...types];
    if (conn?.connected !== false) this._subscribe();
  }

  /** Unsubscribe and forget the connection (the card left the page). */
  stop(): void {
    this._teardown(true);
    this._conn?.removeEventListener('ready', this._onReady);
    this._conn?.removeEventListener('disconnected', this._onClosed);
    this._conn = undefined;
    this._entity = '';
    this._types = [];
    this.data = {};
  }

  /** End the current run: its unsubscribe functions are called when `call` and the socket is still up, else dropped. */
  private _teardown(call: boolean): void {
    this._run++;
    const unsubs = this._unsubs;
    this._unsubs = [];
    if (!call || this._conn?.connected === false) return;
    for (const u of unsubs) void u().catch(() => undefined);
  }

  private _subscribe(): void {
    const conn = this._conn;
    if (!conn || !this._entity) return;
    const run = this._run;
    const socket = this._socket;
    for (const type of this._types) {
      conn
        .subscribeMessage<ForecastEvent>(
          (ev) => {
            if (run !== this._run) return;
            this.data = { ...this.data, [type]: Array.isArray(ev?.forecast) ? ev.forecast : null };
            this._changed();
          },
          { type: 'weather/subscribe_forecast', entity_id: this._entity, forecast_type: type },
          { resubscribe: false },
        )
        .then(
          (unsub) => {
            if (run === this._run) this._unsubs.push(unsub);
            // A late answer of a run that ended (a sync or stop()) while the socket stayed up: cancel it at HA.
            else if (socket === this._socket && conn.connected !== false) void unsub().catch(() => undefined);
          },
          () => {
            if (run !== this._run) return;
            this.data = { ...this.data, [type]: null };
            this._changed();
          },
        );
    }
  }

  /** The socket closed: drop every unsubscribe without calling it (it would go to the next socket on js-websocket 9.4.0). */
  private readonly _onClosed = (): void => {
    this._socket++;
    this._teardown(false);
  };

  /** The socket is back: subscribe again (resubscribe is off). */
  private readonly _onReady = (): void => {
    this._teardown(false);
    this._subscribe();
  };
}
