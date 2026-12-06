import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { createPageHass, loadBundle } from './fake-hass';
import { makeSensorsHass } from './sensor-hass';

/**
 * A dashboard-like page for the frame-time measurement (plan 2.10), on the built bundles. Two products, same layout and
 * quantities, so one can be the baseline of the other:
 * - ?product=lh (default): 1 light card, 12 tiles, 1 room card and 6 badges from Liquid Home, plus (see ?lc=) 2 Liquid
 *   Climate cards.
 * - ?product=lc: 1 Liquid Climate dial, 12 tiles, 1 cluster (5 rooms) and 6 badges, climate entities idle (cool,
 *   hvac_action idle, look.motion minimal so that no particle animation runs), no Liquid Home cards.
 * - ?page=media (0.4): a media page instead of the dashboard: ?cards=4|12 media cards, each with a tile of the same player,
 *   playing with a seek line so the 1 s tickers run (product=lh), or the same number of Liquid Climate cards, each with a
 *   tile (product=lc), the baseline of the same glass count. ?art=off removes the cover from every player (plain glass,
 *   the backdrop toggle). The dragged control is the volume pill of the first media card (the dial ring on the baseline).
 * - ?page=sensors (0.5): a sensor page instead of the dashboard: ?cards=1|6|12 sensor cards (the seven measurement sensors of the
 *   Multisensor in turn, so an entity sits on up to 2 cards) and the Multisensor device card with Configuration and Diagnostic
 *   open (9 row sparklines), over a fake connection that sends a live point per entity every ?live=1000|5000 ms (product=lh),
 *   or the same number of Liquid Climate dial cards plus one (product=lc), the baseline of the same glass count. ?skip=off
 *   removes IntersectionObserver, so no card skips redraws off screen (GD14). The dragged control is the scrub of the first
 *   sensor card's sparkline (the dial ring on the baseline). window.__perfSensors reports the card redraws.
 * - ?page=tiles (0.6): 48 compact tiles instead of the dashboard (product=lh): 24 numeric sensor tiles with the auto sparkline (250 px and
 *   wider), 24 light tiles of which the first has the thin slider (the dragged control), over the sensor history connection that
 *   sends a live point per sensor every ?live=1000|5000 ms (?live=0: none). ?info=last-changed puts a relative last-changed line on
 *   every tile (one shared ticker, D-22), ?holdcheck=1 gives the sixth light tile a hold action (the listener count control). The
 *   baseline (product=lc): 47 Liquid Climate tiles plus one dial, the same glass count. window.__perfTiles reports sparklines,
 *   streams and the helper `setChanged`.
 * - ?page=header (0.7, plan 2.10): a header page: the light card (the dragged control) and a row of 40 badges of mixed domains (12 lights, 12 sensors,
 *   4 numbers, 4 selects, 4 persons with a picture, 4 vacuums), the sensors and numbers getting a new state every ?live= ms (default 1000; 0: none).
 *   The baseline (product=lc): the dial and 40 Liquid Climate badges, the same glass count. window.__perfHeader reports the badge renders by group.
 * - ?page=choice (0.7, plan 2.10): a page of 24 select and input_select tiles and the light card (the dragged control); the spec opens and closes the
 *   choice list on the tiles. window.__perfChoice has `tiles()`, and `listeners()` counts the live event listeners of the document (the page patches
 *   addEventListener and removeEventListener from the start; a listener on a removed element does not count).
 * window.__perfReady is true once every card has rendered. window.__dragPath(phase) gives the pointer position on the
 * main control (the light card slider, or the dial's temperature ring) for phase 0..2pi, and window.__dragTarget
 * names what is dragged.
 */
type El = HTMLElement & { hass?: unknown; setConfig(c: unknown): void; updateComplete?: Promise<unknown> };
const w = window as unknown as {
  __perfReady: boolean;
  __perfError?: string;
  __dragPath: (phase: number) => { x: number; y: number };
  __dragTarget: string;
  __perfSensors?: { updates(): number; cards: number; rowSparks(): number; ticks(): number; openStreams(): number };
  __perfTiles?: { tiles: number; sparks(): number; openStreams(): number; ticks(): number; setChanged(entity: string, msAgo: number): void; sensors: string[]; lights: string[] };
};
w.__perfReady = false;

const params = new URLSearchParams(location.search);
const pageParam = params.get('page');
const pageKind = pageParam === 'media' || pageParam === 'sensors' || pageParam === 'tiles' || pageParam === 'header' || pageParam === 'choice' ? pageParam : 'dashboard';

// The live listener count of the choice page: every addEventListener not yet matched by a removeEventListener (same target, type, callback and capture flag).
const liveListeners = new Map<string, WeakRef<EventTarget>>();
/** The listeners that still matter: on the window, the document, the visual viewport, or a node (or shadow root) that is in the document. A listener on a removed element goes with it. */
const liveCount = (): number => {
  let n = 0;
  for (const [k, ref] of liveListeners) {
    const t = ref.deref();
    if (!t) liveListeners.delete(k);
    else if (t instanceof ShadowRoot ? t.host.isConnected : t instanceof Node ? t.isConnected : true) n++;
  }
  return n;
};
if (pageKind === 'choice') {
  const ids = new WeakMap<object, number>();
  let next = 1;
  const idOf = (o: object) => ids.get(o) ?? (ids.set(o, next), next++);
  const key = (t: EventTarget, type: string, cb: unknown, opts: unknown) => `${idOf(t)}|${type}|${typeof cb === 'function' || (cb && typeof cb === 'object') ? idOf(cb as object) : 'x'}|${typeof opts === 'boolean' ? opts : !!(opts as { capture?: boolean } | undefined)?.capture}`;
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, cb: EventListenerOrEventListenerObject | null, opts?: boolean | AddEventListenerOptions) {
    const k = key(this, type, cb, opts);
    if (!liveListeners.has(k) && cb && !(typeof opts === 'object' && (opts?.once || opts?.signal))) liveListeners.set(k, new WeakRef(this));
    return add.call(this, type, cb, opts);
  };
  EventTarget.prototype.removeEventListener = function (this: EventTarget, type: string, cb: EventListenerOrEventListenerObject | null, opts?: boolean | EventListenerOptions) {
    liveListeners.delete(key(this, type, cb, opts));
    return remove.call(this, type, cb, opts);
  };
}
const sensorCount = Math.min(12, Number(params.get('cards') ?? 6));
const mediaCount = Math.min(12, Number(params.get('cards') ?? 4));
const product = params.get('product') === 'lc' ? 'lc' : 'lh';
/**
 * ?lc=idle (default): the Liquid Climate entities are off, so its cards are static glass.
 * ?lc=heating: they are heating, which runs Liquid Climate's endless flame animation (lcFlick) on both cards.
 * ?lc=none: no Liquid Climate cards, to show what Liquid Home costs on its own.
 * (Only for product=lh.)
 */
const lc = params.get('lc') ?? 'idle';
/**
 * ?groups=light,tiles,room,badges (default: all four) mounts only those Liquid Home groups, to attribute cost.
 * ?blur=0 sets look.blur to 0 on every card of the measured product (the documented way to switch the blur off).
 */
const groups = new Set((params.get('groups') ?? 'light,tiles,room,badges').split(','));
/**
 * Liquid Climate's dial is only draggable in cooling or heating modes, and there its rich motion runs about twenty endless
 * particle animations that repaint every frame. The baseline therefore uses look.motion minimal (?lcmotion=rich keeps it).
 */
const lcMotion = product === 'lc' && params.get('lcmotion') !== 'rich' ? { motion: 'minimal' } : {};
const look = params.has('blur') || product === 'lc' ? { look: { ...lcMotion, ...(params.has('blur') ? { blur: Number(params.get('blur')) } : {}) } } : {};

// Without IntersectionObserver the core controllers count every card as on screen: the "skip off" variant (GD14).
if (pageKind === 'sensors' && params.get('skip') === 'off') (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver = undefined;
// The Multisensor card opens Configuration and Diagnostic (9 row sparklines); fold state is read from sessionStorage.
if (pageKind === 'sensors') {
  try {
    for (const section of ['config', 'diagnostic']) sessionStorage.setItem(`liquid-home:fold:multisensor:${section}`, '1');
  } catch {
    /* storage blocked: the card starts folded */
  }
}

try {
  const hassBox = createPageHass({
    extraLights: pageKind === 'tiles' ? 24 : 12,
    extraClimates: pageKind === 'tiles' ? 48 : pageKind === 'sensors' ? 13 : pageKind === 'header' ? 40 : 12,
    extraMedia: pageKind === 'media' ? 12 : 0,
    mediaArt: params.get('art') !== 'off',
    delay: Number(params.get('delay') ?? 800),
    climateState: product === 'lc' ? (params.get('lcstate') ?? 'cool') : lc === 'heating' ? 'heat' : 'off',
  });
  const bundles: ('liquid-home' | 'liquid-climate')[] = product === 'lc' ? ['liquid-climate'] : lc === 'none' ? ['liquid-home'] : ['liquid-home', 'liquid-climate'];
  await Promise.all(bundles.map(loadBundle));

  const all: El[] = [];
  const mount = (tag: string, config: Record<string, unknown>, parent: string | Element): El => {
    const el = document.createElement(tag) as El;
    el.setConfig({ type: `custom:${tag}`, ...config });
    el.hass = hassBox.current();
    (typeof parent === 'string' ? document.querySelector(parent)! : parent).append(el);
    all.push(el);
    return el;
  };

  const mediaGrid = (): HTMLElement => {
    document.querySelector<HTMLElement>('main')!.style.gridTemplateColumns = '1fr';
    const grid = document.createElement('div');
    grid.id = 'mediagrid';
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(444px,1fr));gap:16px;align-items:start';
    document.querySelector('#right')!.append(grid);
    return grid;
  };
  const cell = (grid: HTMLElement): HTMLElement => {
    const c = document.createElement('div');
    c.style.cssText = 'display:flex;flex-direction:column;gap:12px;min-width:0';
    grid.append(c);
    return c;
  };

  const sensorGrid = (): HTMLElement => {
    document.querySelector<HTMLElement>('main')!.style.gridTemplateColumns = '1fr';
    const grid = document.createElement('div');
    grid.id = 'sensorgrid';
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(400px,1fr));gap:16px;align-items:start';
    document.querySelector('#right')!.append(grid);
    return grid;
  };

  const tileGrid = (): HTMLElement => {
    document.querySelector<HTMLElement>('main')!.style.gridTemplateColumns = product === 'lc' ? '444px 1fr' : '1fr';
    const grid = document.createElement('div');
    grid.id = 'tilegrid';
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;align-items:start';
    document.querySelector('#right')!.append(grid);
    return grid;
  };

  if (pageKind === 'header' && product === 'lc') {
    // The baseline: the dial (the dragged control) and 40 Liquid Climate badges, 41 glass elements as the Liquid Home page has.
    mount('liquid-climate-card', { entity: hassBox.climateIds[0], ...look }, '#left');
    hassBox.extraClimates.slice(0, 40).forEach((entity) => mount('liquid-climate-badge', { entity, ...look }, '#badges'));
    w.__dragTarget = 'liquid-climate-card temperature ring';
    w.__dragPath = (phase) => {
      const svg = document.querySelector('liquid-climate-card')!.shadowRoot!.querySelector('svg[role="slider"]')!;
      const r = svg.getBoundingClientRect();
      const k = r.width / 400;
      const angle = ((135 + 270 * (0.5 - 0.45 * Math.cos(phase))) * Math.PI) / 180;
      return { x: r.left + (200 + 130 * Math.cos(angle)) * k, y: r.top + (200 + 130 * Math.sin(angle)) * k };
    };
  } else if (pageKind === 'header' || pageKind === 'choice') {
    const stamp = new Date().toISOString();
    const mk = (id: string, state: string, attributes: Record<string, unknown>): HassEntity => ({ entity_id: id, state, attributes, last_changed: stamp, last_updated: stamp, context: { id, parent_id: null, user_id: null } }) as unknown as HassEntity;
    const AVATAR = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#5b7aa6"/><circle cx="32" cy="25" r="11" fill="#e9eef6"/></svg>')}`;
    const extraStates: Record<string, HassEntity> = {};
    const sensors: string[] = [];
    const numbers: string[] = [];
    const selects: string[] = [];
    const lightIds = hassBox.extraLights.slice(0, 12);
    const merged = (): HomeAssistant => ({ ...hassBox.current(), states: { ...hassBox.current().states, ...extraStates }, callWS: async () => ({ options: {} }) }) as unknown as HomeAssistant;
    (window as unknown as { __rebuildExtra: () => HomeAssistant }).__rebuildExtra = merged;
    const place = (tag: string, config: Record<string, unknown>, parent: string): El => {
      const el = document.createElement(tag) as El;
      el.setConfig({ type: `custom:${tag}`, ...config, ...look });
      el.hass = merged();
      document.querySelector(parent)!.append(el);
      all.push(el);
      return el;
    };
    mount('liquid-home-light-card', { entity: hassBox.ids.colourTemp, name: 'Perf light card', ...look }, '#left');
    w.__dragTarget = 'liquid-home-light-card slider';
    w.__dragPath = (phase) => {
      const r = document.querySelector('liquid-home-light-card')!.shadowRoot!.querySelector('[role="slider"]')!.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height * (0.5 - 0.4 * Math.sin(phase)) };
    };
    if (pageKind === 'header') {
      for (let i = 0; i < 12; i++) {
        const id = `sensor.e2e_hdr_${i + 1}`;
        extraStates[id] = mk(id, (12 + i).toFixed(1), { friendly_name: `Header sensor ${i + 1}`, unit_of_measurement: '°C', device_class: 'temperature' });
        sensors.push(id);
      }
      for (let i = 0; i < 4; i++) {
        const n = `number.e2e_hdr_${i + 1}`;
        extraStates[n] = mk(n, String(20 + i), { friendly_name: `Header number ${i + 1}`, min: 0, max: 100, step: 1, unit_of_measurement: '%' });
        numbers.push(n);
        const sel = `select.e2e_hdr_${i + 1}`;
        extraStates[sel] = mk(sel, 'b', { friendly_name: `Header select ${i + 1}`, options: ['a', 'b', 'c'] });
        selects.push(sel);
        const p = `person.e2e_hdr_${i + 1}`;
        extraStates[p] = mk(p, 'home', { friendly_name: `Header person ${i + 1}`, entity_picture: AVATAR });
        const v = `vacuum.e2e_hdr_${i + 1}`;
        extraStates[v] = mk(v, 'docked', { friendly_name: `Header vacuum ${i + 1}` });
      }
      const renders: Record<string, number> = { light: 0, sensor: 0, number: 0, select: 0, person: 0, vacuum: 0 };
      const badge = (entity: string, group: string, config: Record<string, unknown> = {}) => {
        const el = place('liquid-home-badge', { entity, ...config }, '#badges');
        const proto = Object.getPrototypeOf(el) as { updated?: (c: unknown) => void };
        (el as unknown as { updated: (c: unknown) => void }).updated = function (this: El, changed: unknown) {
          renders[group]!++;
          proto.updated?.call(this, changed);
        };
      };
      lightIds.forEach((id) => badge(id, 'light'));
      sensors.forEach((id) => badge(id, 'sensor'));
      numbers.forEach((id) => badge(id, 'number'));
      selects.forEach((id) => badge(id, 'select'));
      for (let i = 1; i <= 4; i++) badge(`person.e2e_hdr_${i}`, 'person', { show_entity_picture: true });
      for (let i = 1; i <= 4; i++) badge(`vacuum.e2e_hdr_${i}`, 'vacuum');
      // A new state for the sensors and numbers every ?live= ms (0: none); the lights, selects, persons and vacuums keep their state objects.
      const liveMs = Number(params.get('live') ?? 1000);
      let tick = 0;
      if (liveMs > 0) {
        setInterval(() => {
          tick++;
          sensors.forEach((id, i) => (extraStates[id] = { ...extraStates[id]!, state: (12 + i + 0.5 * Math.sin(tick / 2 + i)).toFixed(1), last_updated: new Date().toISOString() } as HassEntity));
          numbers.forEach((id, i) => (extraStates[id] = { ...extraStates[id]!, state: String(20 + i + (tick % 5)), last_updated: new Date().toISOString() } as HassEntity));
          const h = merged();
          for (const el of all) el.hass = h;
        }, liveMs);
      }
      (window as unknown as { __perfHeader: unknown }).__perfHeader = { badges: 40, renders: () => ({ ...renders }), ticks: () => tick, changing: sensors.length + numbers.length };
    } else {
      for (let i = 0; i < 24; i++) {
        const id = i % 2 ? `input_select.e2e_choice_${i + 1}` : `select.e2e_choice_${i + 1}`;
        extraStates[id] = mk(id, 'medium', { friendly_name: `Choice ${i + 1}`, options: ['low', 'medium', 'high', 'turbo'] });
        selects.push(id);
      }
      selects.forEach((id) => place('liquid-home-tile', { entity: id, size: 'compact' }, '#tiles'));
      (window as unknown as { __perfChoice: unknown }).__perfChoice = { tiles: () => document.querySelectorAll('liquid-home-tile').length, listeners: liveCount };
    }
  } else if (pageKind === 'tiles' && product === 'lc') {
    // The baseline: one dial (the dragged control) and 47 Liquid Climate tiles, 48 glass elements as the Liquid Home page has.
    const grid = tileGrid();
    mount('liquid-climate-card', { entity: hassBox.extraClimates[0], ...look }, '#left');
    for (let i = 1; i < 48; i++) mount('liquid-climate-tile', { entity: hassBox.extraClimates[i], ...look }, grid);
    w.__dragTarget = 'liquid-climate-card temperature ring';
    w.__dragPath = (phase) => {
      const svg = document.querySelector('liquid-climate-card')!.shadowRoot!.querySelector('svg[role="slider"]')!;
      const r = svg.getBoundingClientRect();
      const k = r.width / 400;
      const angle = ((135 + 270 * (0.5 - 0.45 * Math.cos(phase))) * Math.PI) / 180;
      return { x: r.left + (200 + 130 * Math.cos(angle)) * k, y: r.top + (200 + 130 * Math.sin(angle)) * k };
    };
  } else if (pageKind === 'tiles') {
    const grid = tileGrid();
    const box = makeSensorsHass({ glass: 'dark' });
    const stamp = new Date().toISOString();
    const sensors = Array.from({ length: 24 }, (_, i) => `sensor.e2e_tile_${i + 1}`);
    const sensorStates: Record<string, HassEntity> = {};
    const baseValue = (i: number) => 12 + (i % 9) * 2.5;
    sensors.forEach((id, i) => {
      sensorStates[id] = { entity_id: id, state: baseValue(i).toFixed(1), attributes: { friendly_name: `Sensor ${i + 1}`, unit_of_measurement: '°C', device_class: 'temperature', state_class: 'measurement' }, last_changed: '2026-11-18T12:00:00+00:00', last_updated: stamp, context: { id, parent_id: null, user_id: null } } as unknown as HassEntity;
      // The history connection answers for them through its synthetic 24 h series (it reads this object).
      (box.hass.states as Record<string, HassEntity>)[id] = sensorStates[id]!;
    });
    let merged: HomeAssistant;
    const rebuild = (): HomeAssistant => {
      const base = hassBox.current();
      merged = {
        ...base,
        states: { ...base.states, ...sensorStates },
        entities: { ...base.entities, ...box.hass.entities },
        connection: box.hass.connection,
        formatEntityState: box.hass.formatEntityState,
        config: { ...base.config, ...box.hass.config, unit_system: base.config?.unit_system ?? box.hass.config.unit_system },
        locale: { ...base.locale, ...box.hass.locale },
        callWS: async () => ({ options: {} }),
      } as HomeAssistant;
      return merged;
    };
    rebuild();
    (window as unknown as { __rebuildTiles: () => HomeAssistant }).__rebuildTiles = rebuild;
    const info = params.get('info') === 'last-changed' ? { secondary_info: 'last-changed' } : {};
    const place = (config: Record<string, unknown>): El => {
      const el = document.createElement('liquid-home-tile') as El;
      el.setConfig({ type: 'custom:liquid-home-tile', size: 'compact', ...info, ...config, ...look });
      el.hass = merged;
      grid.append(el);
      all.push(el);
      return el;
    };
    // Order: the thin slider light first (the dragged control), then lights and sensors alternating by rows of four.
    const lights = hassBox.extraLights;
    const items: Record<string, unknown>[] = [];
    let l = 1;
    let si = 0;
    items.push({ entity: lights[0], controls: 'slider' });
    for (let i = 1; i < 48; i++) {
      if (i % 2 === 1 && si < 24) items.push({ entity: sensors[si++] });
      else if (l < 24) items.push({ entity: lights[l++], ...(params.get('holdcheck') === '1' && l === 6 ? { hold_action: { action: 'more-info' } } : {}) });
      else items.push({ entity: sensors[si++] });
    }
    for (const config of items) place(config);
    // A live point per sensor every ?live= ms (0: none): a stream event on every open key and a new state for the readouts.
    const liveMs = Number(params.get('live') ?? 5000);
    let tick = 0;
    if (liveMs > 0) {
      setInterval(() => {
        tick++;
        sensors.forEach((id, i) => {
          const v = (baseValue(i) + 0.4 * Math.sin(tick / 2 + i)).toFixed(1);
          box.conn.push(id, v);
          sensorStates[id] = { ...sensorStates[id]!, state: v, last_updated: new Date().toISOString() } as HassEntity;
        });
        const h = rebuild();
        for (const el of all) el.hass = h;
      }, liveMs);
    }
    w.__perfTiles = {
      tiles: 48,
      sparks: () => [...document.querySelectorAll('liquid-home-tile')].filter((t) => t.shadowRoot?.querySelector('.cspark')).length,
      openStreams: () => box.conn.open().length,
      ticks: () => tick,
      setChanged: (entity, msAgo) => {
        const s = sensorStates[entity];
        if (s) sensorStates[entity] = { ...s, last_changed: new Date(Date.now() - msAgo).toISOString() } as HassEntity;
        const h = rebuild();
        for (const el of all) el.hass = h;
      },
      sensors,
      lights,
    };
    w.__dragTarget = 'liquid-home-tile thin slider';
    w.__dragPath = (phase) => {
      const r = document.querySelector('liquid-home-tile')!.getBoundingClientRect();
      return { x: r.left + r.width * (0.5 + 0.4 * Math.sin(phase)), y: r.top + r.height / 2 };
    };
  } else if (pageKind === 'sensors' && product === 'lc') {
    const grid = sensorGrid();
    for (let i = 0; i < sensorCount + 1; i++) mount('liquid-climate-card', { entity: hassBox.extraClimates[i], ...look }, grid);
    w.__dragTarget = 'liquid-climate-card temperature ring';
    w.__dragPath = (phase) => {
      const svg = document.querySelector('liquid-climate-card')!.shadowRoot!.querySelector('svg[role="slider"]')!;
      const r = svg.getBoundingClientRect();
      const k = r.width / 400;
      const angle = ((135 + 270 * (0.5 - 0.45 * Math.cos(phase))) * Math.PI) / 180;
      return { x: r.left + (200 + 130 * Math.cos(angle)) * k, y: r.top + (200 + 130 * Math.sin(angle)) * k };
    };
  } else if (pageKind === 'sensors') {
    const grid = sensorGrid();
    const box = makeSensorsHass({ glass: 'dark' });
    let hass: HomeAssistant = box.hass;
    const live = ['temperature', 'humidity', 'power', 'pressure', 'illuminance', 'carbon_dioxide', 'voltage'].map((k) => `sensor.multisensor_${k}`);
    let updates = 0;
    const counted = (el: El) => {
      const proto = Object.getPrototypeOf(el) as { updated?: (c: unknown) => void };
      (el as unknown as { updated: (c: unknown) => void }).updated = function (this: El, changed: unknown) {
        updates++;
        proto.updated?.call(this, changed);
      };
    };
    const place = (tag: string, config: Record<string, unknown>): El => {
      const el = document.createElement(tag) as El;
      el.setConfig({ type: `custom:${tag}`, ...config });
      el.hass = hass;
      counted(el);
      grid.append(el);
      all.push(el);
      return el;
    };
    for (let i = 0; i < sensorCount; i++) place('liquid-home-sensor-card', { entity: live[i % live.length], ...look });
    place('liquid-home-device-card', { device: 'multisensor', ...look });
    // A live point per entity every ?live= ms: a stream event on every open key and a new state for the readouts.
    const base = Object.fromEntries(live.map((id) => [id, Number(hass.states[id]!.state)]));
    let tick = 0;
    setInterval(() => {
      tick++;
      const states: Record<string, HassEntity> = { ...hass.states };
      live.forEach((id, k) => {
        const b = base[id]!;
        const v = (b + Math.max(Math.abs(b) * 0.02, 0.2) * Math.sin(tick / 2 + k)).toFixed(Number.isInteger(b) ? 0 : 1);
        box.conn.push(id, v);
        states[id] = { ...states[id]!, state: v, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() } as HassEntity;
      });
      hass = { ...hass, states };
      for (const el of all) el.hass = hass;
    }, Number(params.get('live') ?? 5000));
    w.__perfSensors = { updates: () => updates, cards: sensorCount, rowSparks: () => document.querySelector('liquid-home-device-card')!.shadowRoot!.querySelectorAll('.lc-spark-row').length, ticks: () => tick, openStreams: () => box.conn.open().length };
    w.__dragTarget = 'liquid-home-sensor-card sparkline scrub';
    w.__dragPath = (phase) => {
      const r = document.querySelector('liquid-home-sensor-card')!.shadowRoot!.querySelector('.lc-spark-card')!.getBoundingClientRect();
      return { x: r.left + 2 + (0.5 + 0.45 * Math.sin(phase)) * (r.width - 4), y: r.top + r.height / 2 };
    };
  } else if (pageKind === 'media' && product === 'lc') {
    const grid = mediaGrid();
    for (let i = 0; i < mediaCount; i++) {
      const c = cell(grid);
      mount('liquid-climate-card', { entity: hassBox.extraClimates[i], ...look }, c);
      mount('liquid-climate-tile', { entity: hassBox.extraClimates[i], ...look }, c);
    }
    w.__dragTarget = 'liquid-climate-card temperature ring';
    w.__dragPath = (phase) => {
      const svg = document.querySelector('liquid-climate-card')!.shadowRoot!.querySelector('svg[role="slider"]')!;
      const r = svg.getBoundingClientRect();
      const k = r.width / 400;
      const angle = ((135 + 270 * (0.5 - 0.45 * Math.cos(phase))) * Math.PI) / 180;
      return { x: r.left + (200 + 130 * Math.cos(angle)) * k, y: r.top + (200 + 130 * Math.sin(angle)) * k };
    };
  } else if (pageKind === 'media') {
    const grid = mediaGrid();
    for (let i = 0; i < mediaCount; i++) {
      const c = cell(grid);
      mount('liquid-home-media-card', { entity: hassBox.extraMedia[i], ...look }, c);
      mount('liquid-home-tile', { entity: hassBox.extraMedia[i], ...look }, c);
    }
    w.__dragTarget = 'liquid-home-media-card volume pill';
    w.__dragPath = (phase) => {
      const r = document.querySelector('liquid-home-media-card')!.shadowRoot!.querySelector('[role="slider"][aria-label^="Volume"]')!.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height * (0.5 - 0.4 * Math.sin(phase)) };
    };
  } else if (product === 'lc') {
    const rooms = hassBox.extraClimates;
    mount('liquid-climate-card', { entity: hassBox.climateIds[0], ...look }, '#left');
    rooms.slice(0, 6).forEach((entity) => mount('liquid-climate-badge', { entity, ...look }, '#badges'));
    rooms.forEach((entity) => mount('liquid-climate-tile', { entity, ...look }, '#tiles'));
    mount('liquid-climate-cluster', { title: 'Perf cluster', entities: rooms.slice(0, 5), ...look }, '#room');
    w.__dragTarget = 'liquid-climate-card temperature ring';
    // The dial's temperature ring: radius 130 of 400 view box units, sweeping 270 degrees from 135 degrees.
    w.__dragPath = (phase) => {
      const svg = document.querySelector('liquid-climate-card')!.shadowRoot!.querySelector('svg[role="slider"]')!;
      const r = svg.getBoundingClientRect();
      const k = r.width / 400;
      const angle = ((135 + 270 * (0.5 - 0.45 * Math.cos(phase))) * Math.PI) / 180;
      return { x: r.left + (200 + 130 * Math.cos(angle)) * k, y: r.top + (200 + 130 * Math.sin(angle)) * k };
    };
  } else {
    // The slider the measurement drags is on the light card, so it is always mounted.
    mount('liquid-home-light-card', { entity: hassBox.ids.colourTemp, name: 'Perf light card', ...look }, '#left');
    if (lc !== 'none') {
      mount('liquid-climate-card', { entity: hassBox.climateIds[0] }, '#left');
      mount('liquid-climate-tile', { entity: hassBox.climateIds[1] }, '#left');
    }
    if (groups.has('badges')) hassBox.extraLights.slice(0, 6).forEach((entity) => mount('liquid-home-badge', { entity, ...look }, '#badges'));
    if (groups.has('tiles')) hassBox.extraLights.forEach((entity) => mount('liquid-home-tile', { entity, ...look }, '#tiles'));
    if (groups.has('room')) mount('liquid-home-room', { title: 'Perf room', entities: hassBox.extraLights.slice(0, 5), ...look }, '#room');
    w.__dragTarget = 'liquid-home-light-card slider';
    w.__dragPath = (phase) => {
      const r = document.querySelector('liquid-home-light-card')!.shadowRoot!.querySelector('[role="slider"]')!.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height * (0.5 - 0.4 * Math.sin(phase)) };
    };
  }

  if ((pageKind === 'header' || pageKind === 'choice') && product === 'lh') hassBox.subscribe(() => all.forEach((e) => (e.hass = (window as unknown as { __rebuildExtra: () => HomeAssistant }).__rebuildExtra())));
  else if (pageKind === 'tiles' && product === 'lh') hassBox.subscribe(() => all.forEach((e) => (e.hass = (window as unknown as { __rebuildTiles?: () => HomeAssistant }).__rebuildTiles?.() ?? e.hass)));
  else if (!(pageKind === 'sensors' && product === 'lh')) hassBox.subscribe((h) => all.forEach((e) => (e.hass = h)));
  await Promise.all(all.map((e) => e.updateComplete));
  w.__perfReady = true;
} catch (err) {
  w.__perfError = String((err as Error)?.stack ?? err);
  throw err;
}
