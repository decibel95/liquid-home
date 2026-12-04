import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { BOARD, formatState } from '../../cards/tile/board06';
import { loadBundle } from './fake-hass';
import { makeSensorsHass, type E2eConnection } from './sensor-hass';

/**
 * The built bundle (dist/liquid-home.js) with a tile playground: a fake hass of the 0.6 board rows (lights, covers, media, switches,
 * locks, alarm panels) plus the sensor fixtures with their history connection (`window.__tiles.conn`). Tiles are added by the
 * spec through `window.__tiles.add(...)`, one at a time, at a width the spec chooses and changes at will (container queries).
 *
 * Query: `?latency=<ms>` (fake answer time, default 300), `?glass=dark|light`, `?dir=rtl`, `?realopen=1` (no window.open spy), `?fail=1` (every service call rejects).
 * window.__tiles: calls (every service call, with the page clock), events (hass-more-info, hass-navigate, hass-notification,
 * window.open calls), add(spec), width(id, px), publish(), update(id, patch), conn, ready.
 * Nothing talks to Home Assistant. No alarm or lock code is involved here.
 */
type El = HTMLElement & { hass?: HomeAssistant; setConfig(c: unknown): void; updateComplete?: Promise<unknown>; layout?: string };
interface Call {
  at: number;
  domain: string;
  service: string;
  data: Record<string, unknown>;
  target?: Record<string, unknown>;
}
interface TileSpec {
  id: string;
  entity: string;
  config?: Record<string, unknown>;
  /** CSS width in px, or `grid` to place it in the 12 column sections grid by getGridOptions. */
  width?: number | 'grid';
  tag?: string;
}
const w = window as unknown as { __tiles: unknown };
const params = new URLSearchParams(location.search);
const glass = params.get('glass') === 'light' ? 'light' : 'dark';
const latency = Number(params.get('latency') ?? 300);
if (params.get('dir') === 'rtl') document.documentElement.dir = 'rtl';
if (glass === 'light') document.body.style.background = '#e7e9ee';

const sens = makeSensorsHass({ glass });
const states: Record<string, HassEntity> = {};
for (const make of Object.values(BOARD)) {
  const s = make();
  states[s.entity_id] = s;
}
// Extra rows the specs need: a cover without position (toggle), a light on the tile with a long name.
Object.assign(states, sens.hass.states);

const calls: Call[] = [];
const events: { type: string; detail: unknown }[] = [];
const cards: El[] = [];
const listeners: (() => void)[] = [];
let hass: HomeAssistant;

const build = (): HomeAssistant =>
  ({
    ...sens.hass,
    states: { ...states },
    themes: { darkMode: glass === 'dark' },
    user: { id: 'user-1', is_admin: true },
    formatEntityState: (s: HassEntity, st?: string) => (s.entity_id.startsWith('sensor.') || s.entity_id.startsWith('binary_sensor.') ? (sens.hass.formatEntityState as (s: HassEntity, st?: string) => string)(s, st) : formatState(s)),
    callWS: async () => ({ options: {} }),
    callService: async (domain: string, service: string, data: Record<string, unknown> = {}, target?: Record<string, unknown>) => {
      calls.push({ at: performance.now(), domain, service, data, ...(target ? { target } : {}) });
      if (params.get('fail') === '1') throw new Error('fake failure text');
      setTimeout(() => apply(domain, service, { ...(target ?? {}), ...data }), latency);
    },
  }) as unknown as HomeAssistant;

const patch = (id: string, p: { state?: string; attributes?: Record<string, unknown> }) => {
  const s = states[id];
  if (!s) return;
  states[id] = { ...s, ...(p.state ? { state: p.state } : {}), attributes: { ...s.attributes, ...(p.attributes ?? {}) } } as HassEntity;
};

function apply(domain: string, service: string, data: Record<string, unknown>): void {
  const id = data.entity_id as string;
  const s = states[id];
  if (!s) return;
  if (domain === 'light') {
    if (service === 'turn_off') patch(id, { state: 'off' });
    else if (service === 'turn_on') patch(id, { state: 'on', attributes: typeof data.brightness_pct === 'number' ? { brightness: Math.round(((data.brightness_pct as number) / 100) * 255) } : {} });
    else if (service === 'toggle') patch(id, { state: s.state === 'on' ? 'off' : 'on' });
  } else if (domain === 'cover' && service === 'set_cover_position') patch(id, { state: (data.position as number) > 0 ? 'open' : 'closed', attributes: { current_position: data.position } });
  else if (domain === 'media_player' && service === 'volume_set') patch(id, { attributes: { volume_level: data.volume_level } });
  else if (service === 'turn_on' || service === 'turn_off') patch(id, { state: service === 'turn_on' ? 'on' : 'off' });
  else if (service === 'toggle') patch(id, { state: s.state === 'on' ? 'off' : 'on' });
  else if (domain === 'lock') patch(id, { state: service === 'lock' ? 'locked' : 'unlocked' });
  else return;
  publish();
}

function publish(): void {
  hass = build();
  for (const c of cards) c.hass = hass;
  for (const l of listeners) l();
}

for (const type of ['hass-more-info', 'hass-navigate', 'hass-notification']) {
  window.addEventListener(type, (e) => events.push({ type, detail: (e as CustomEvent).detail }));
}
// A window.open spy: the url action must open with 'noopener,noreferrer'.
const openCalls: { url: string; target: string | undefined; features: string | undefined }[] = [];
// `?realopen=1` leaves window.open alone (a spec then waits for the real popup and reads its opener).
if (params.get('realopen') !== '1') {
  window.open = ((url?: string | URL, target?: string, features?: string) => {
    openCalls.push({ url: String(url), target, features });
    return null;
  }) as typeof window.open;
}

const stage = document.getElementById('stage')!;
let gridEl: HTMLElement | undefined;
function add(spec: TileSpec): void {
  const el = document.createElement(spec.tag ?? 'liquid-home-tile') as El;
  el.id = spec.id;
  el.setConfig({ type: `custom:${spec.tag ?? 'liquid-home-tile'}`, entity: spec.entity, look: { glass }, ...spec.config });
  el.hass = hass;
  const getGrid = (el as unknown as { getGridOptions?: () => { columns: number; rows: number | 'auto' } }).getGridOptions;
  if (spec.width === 'grid') {
    if (!gridEl) {
      gridEl = document.createElement('div');
      gridEl.id = 'grid';
      stage.append(gridEl);
    }
    const g = getGrid?.call(el);
    el.setAttribute('layout', 'grid');
    el.layout = 'grid';
    el.style.cssText = `display:block;grid-column:span ${g?.columns ?? 12};grid-row:span ${g?.rows === 'auto' || !g ? 1 : g.rows};min-width:0`;
    el.dataset.grid = `${g?.columns}x${g?.rows}`;
    gridEl.append(el);
  } else {
    el.style.cssText = `display:block;width:${spec.width ?? 188}px;flex:none`;
    stage.append(el);
  }
  cards.push(el);
}

try {
  hass = build();
  await loadBundle('liquid-home');
  w.__tiles = {
    calls,
    events,
    openCalls,
    conn: sens.conn as E2eConnection,
    ids: Object.fromEntries(Object.entries(BOARD).map(([k, mk]) => [k, mk().entity_id])),
    add,
    width: (id: string, px: number) => {
      document.getElementById(id)!.style.width = `${px}px`;
    },
    publish,
    update: (id: string, p: { state?: string; attributes?: Record<string, unknown> }) => {
      patch(id, p);
      publish();
    },
    ready: true,
  };
} catch (err) {
  console.error(err);
  throw err;
}
