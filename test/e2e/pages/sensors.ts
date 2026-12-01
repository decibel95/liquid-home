import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { cardStates } from '../../cards/sensor/fixtures';
import { makeSensorsHass, type E2eConnection } from './sensor-hass';
import { loadBundle } from './fake-hass';

/**
 * The built bundle (dist/liquid-home.js, as HACS ships it) with sensor and device cards over a scriptable connection
 * (sensor-hass.ts). Query: ?glass=dark|light, ?dir=rtl, ?lang=nl, ?delay=<ms> (history answers wait), ?hold=1 (history
 * answers wait until `__s.conn.release()`), ?ro=0 (no IntersectionObserver: nothing skips redraws), ?bundle=0 (no bundle,
 * for tests that load it themselves).
 *
 * `window.__s` is the page API a spec drives (ids are the `data-id` of the element and the key of `el()`):
 * - mountSensor({ key | entity, config, width, id }) and mountDevice({ device, config, width, id }): add a card
 * - remove(id), setConfig(id, patch), setState(entity, state, attributes), fixtures (fixture key to entity id)
 * - updates(id): Lit update cycles of that card since it was mounted
 * - conn: the connection (report(), disconnect(), reconnect(), hold, release(), push(), ...), calls, moreInfo, locations
 */
type El = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void; updateComplete?: Promise<unknown> };

interface Api {
  ready: boolean;
  error?: string;
  conn: E2eConnection;
  calls: { domain: string; service: string; data: unknown }[];
  moreInfo: string[];
  locations: string[];
  fixtures: Record<string, string>;
  mountSensor(o: { key?: string; entity?: string; config?: Record<string, unknown>; width?: number; id?: string }): Promise<string>;
  mountDevice(o: { device: string; config?: Record<string, unknown>; width?: number; id?: string }): Promise<string>;
  mountTile(o: { entity: string; config?: Record<string, unknown>; width?: number; id?: string }): Promise<string>;
  spacer(): void;
  remove(id: string): void;
  setConfig(id: string, patch: Record<string, unknown>): void;
  setState(entity: string, state: string, attributes?: Record<string, unknown>): void;
  /** hass.config.components: a new list (and a new config object), as HA sends after an integration loaded. */
  setComponents(list: string[]): void;
  updates(id: string): number;
}

const w = window as unknown as { __s: Api };
const params = new URLSearchParams(location.search);
const glass = params.get('glass') === 'light' ? 'light' : 'dark';
if (glass === 'light') document.body.classList.add('light');
if (params.get('dir') === 'rtl') document.documentElement.dir = 'rtl';

const box = makeSensorsHass({ glass, language: params.get('lang') ?? 'en' });
const { conn } = box;
let hass = box.hass;
if (params.get('delay')) conn.delayMs = Number(params.get('delay'));
if (params.get('hold') === '1') conn.hold = true;
if (params.get('ro') === '0') (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver = undefined;

const els = new Map<string, El>();
const counts = new Map<string, number>();
const stage = document.getElementById('stage')!;
const fixtures = Object.fromEntries(cardStates().map((c) => [c.key, c.stateObj.entity_id]));
let seq = 0;

const moreInfo: string[] = [];
const locations: string[] = [];
window.addEventListener('hass-more-info', (e) => moreInfo.push((e as CustomEvent).detail?.entityId));
window.addEventListener('location-changed', () => locations.push(location.pathname + location.search));

function place(tag: string, config: Record<string, unknown>, width: number | undefined, id: string | undefined): string {
  const key = id ?? `c${++seq}`;
  const el = document.createElement(tag) as El;
  el.dataset.id = key;
  if (width) el.style.width = `${width}px`;
  el.setConfig({ type: `custom:${tag}`, look: { glass }, ...config });
  el.hass = hass;
  // Count the update cycles of this card (the off-screen skip and the once-per-frame notification are asserted on them).
  const proto = Object.getPrototypeOf(el) as { updated?: (c: unknown) => void };
  counts.set(key, 0);
  (el as unknown as { updated: (c: unknown) => void }).updated = function (this: El, changed: unknown) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
    proto.updated?.call(this, changed);
  };
  stage.append(el);
  els.set(key, el);
  return key;
}

async function settled(key: string): Promise<string> {
  await els.get(key)!.updateComplete;
  return key;
}

function publish(next: HomeAssistant): void {
  hass = next;
  for (const el of els.values()) el.hass = hass;
}

const api: Api = {
  ready: false,
  conn,
  calls: box.calls,
  moreInfo,
  locations,
  fixtures,
  mountSensor: ({ key, entity, config, width, id }) => settled(place('liquid-home-sensor-card', { entity: entity ?? fixtures[key ?? ''], ...config }, width, id)),
  mountDevice: ({ device, config, width, id }) => settled(place('liquid-home-device-card', { device, ...config }, width, id)),
  mountTile: ({ entity, config, width, id }) => settled(place('liquid-home-tile', { entity, ...config }, width, id)),
  spacer() {
    const s = document.createElement('div');
    s.className = 'spacer';
    stage.append(s);
  },
  remove(id) {
    els.get(id)?.remove();
    els.delete(id);
  },
  setConfig(id, patch) {
    const el = els.get(id)!;
    const cfg = (el as unknown as { _config?: Record<string, unknown> })._config ?? {};
    el.setConfig({ ...cfg, ...patch, type: `custom:${el.localName}` });
  },
  setState(entity, state, attributes) {
    const old = hass.states[entity] as HassEntity;
    const stamp = new Date().toISOString();
    const next = { ...old, state, attributes: { ...old.attributes, ...attributes }, last_changed: old.state === state ? old.last_changed : stamp, last_updated: stamp } as HassEntity;
    publish({ ...hass, states: { ...hass.states, [entity]: next } });
  },
  setComponents(list) {
    publish({ ...hass, config: { ...hass.config, components: list } });
  },
  updates: (id) => counts.get(id) ?? 0,
};
w.__s = api;

try {
  if (params.get('bundle') !== '0') await loadBundle('liquid-home');
  api.ready = true;
} catch (err) {
  api.error = String((err as Error)?.stack ?? err);
  api.ready = true;
  throw err;
}
