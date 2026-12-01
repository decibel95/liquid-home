import type { HaConnectionEvent, HaConnectionLike, HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import '../../../../src/cards/sensor';
import '../../../../src/cards/device';

/**
 * Entry of the real-device perf page (plan 2.14, D-16), built by scripts/e2e/build-perf-sensors.mjs into perf-sensors.js:
 * the sensor card and the device card with core and Lit, a fake history connection with a synthetic series per entity, an
 * fps meter and the 5 s scroll test of the prototype (section 6): the page is scrolled down and up for 5 s and the average
 * fps and the worst 250 ms window are reported. Open perf-sensors.html on a phone and tap Run. Nothing leaves the page.
 */
type El = HTMLElement & { hass?: HomeAssistant; setConfig(c: unknown): void };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- Data: twelve measurement sensors of one device, a series of half hourly points for each ----------------------------

const MIN = 60_000;
const SENSORS: [key: string, name: string, unit: string, cls: string, base: number, dp: number][] = [
  ['temperature', 'Temperature', '°C', 'temperature', 21.4, 1],
  ['humidity', 'Humidity', '%', 'humidity', 48, 0],
  ['pressure', 'Pressure', 'hPa', 'pressure', 1013, 0],
  ['illuminance', 'Illuminance', 'lx', 'illuminance', 320, 0],
  ['carbon_dioxide', 'Carbon dioxide', 'ppm', 'carbon_dioxide', 640, 0],
  ['power', 'Power', 'W', 'power', 12.5, 1],
  ['voltage', 'Voltage', 'V', 'voltage', 230.1, 1],
  ['signal_strength', 'Signal strength', 'dBm', 'signal_strength', -62, 0],
  ['link_quality', 'Link quality', 'lqi', '', 180, 0],
  ['noise', 'Noise', 'dB', 'sound_pressure', 38, 0],
  ['pm25', 'Particulate matter', 'µg/m³', 'pm25', 9, 0],
  ['dew_point', 'Dew point', '°C', 'temperature', 10.2, 1],
];
const id = (key: string) => `sensor.multisensor_${key}`;
const DEVICE = 'multisensor';

function hash(text: string): number {
  let h = 7;
  for (const c of text) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  return h;
}

/** 49 half hourly rows ending now: a smooth wave around the base value, the last row is the current state. */
function series(key: string, now: number): { t: number; s: string }[] {
  const row = SENSORS.find((s) => s[0] === key)!;
  const [, , , , base, dp] = row;
  const phase = (hash(key) % 628) / 100;
  const amp = Math.max(Math.abs(base) * 0.06, 0.6);
  return Array.from({ length: 49 }, (_, i) => ({ t: now - (48 - i) * 30 * MIN, s: (base + amp * Math.sin(i / 6 + phase)).toFixed(dp) }));
}

class Connection implements HaConnectionLike {
  connected = true;
  readonly open: { entity: string; cb: (e: unknown) => void }[] = [];
  fetches = 0;
  private readonly listeners: Record<HaConnectionEvent, Set<() => void>> = { ready: new Set(), disconnected: new Set() };
  subscribeMessage<T>(cb: (msg: T) => void, msg: { type: string; [k: string]: unknown }): Promise<() => Promise<void>> {
    const entity = (msg.entity_ids as string[])[0];
    const sub = { entity, cb: cb as (e: unknown) => void };
    this.open.push(sub);
    this.fetches++;
    const rows = series(entity.replace('sensor.multisensor_', ''), Date.now());
    setTimeout(() => cb({ states: { [entity]: rows.map((r) => ({ s: r.s, lu: r.t / 1000 })) }, start_time: Date.parse(String(msg.start_time)) / 1000, end_time: Date.now() / 1000 } as T), 80);
    return Promise.resolve(async () => {
      this.open.splice(this.open.indexOf(sub), 1);
    });
  }
  sendMessagePromise<T>(): Promise<T> {
    return Promise.resolve({} as T);
  }
  addEventListener(e: HaConnectionEvent, l: () => void): void {
    this.listeners[e].add(l);
  }
  removeEventListener(e: HaConnectionEvent, l: () => void): void {
    this.listeners[e].delete(l);
  }
  push(entity: string, s: string): void {
    for (const sub of this.open) if (sub.entity === entity) sub.cb({ states: { [entity]: [{ s, lu: Date.now() / 1000 }] } });
  }
}

const conn = new Connection();
const stamp = new Date().toISOString();
const entity = (eid: string, state: string, attributes: Record<string, unknown>): HassEntity => ({ entity_id: eid, state, attributes, last_changed: stamp, last_updated: stamp }) as HassEntity;
const states: Record<string, HassEntity> = {};
const entities: Record<string, unknown> = {};
for (const [key, name, unit, cls, base, dp] of SENSORS) {
  const attributes: Record<string, unknown> = { friendly_name: `Multisensor ${name}`, unit_of_measurement: unit, state_class: 'measurement' };
  if (cls) attributes.device_class = cls;
  states[id(key)] = entity(id(key), base.toFixed(dp), attributes);
  entities[id(key)] = { entity_id: id(key), platform: 'perf', device_id: DEVICE, name, display_precision: dp };
}
states['sensor.multisensor_battery'] = entity('sensor.multisensor_battery', '87', { friendly_name: 'Multisensor Battery', unit_of_measurement: '%', state_class: 'measurement', device_class: 'battery' });
entities['sensor.multisensor_battery'] = { entity_id: 'sensor.multisensor_battery', platform: 'perf', device_id: DEVICE, name: 'Battery', entity_category: 'diagnostic' };
states['switch.multisensor_led'] = entity('switch.multisensor_led', 'on', { friendly_name: 'Multisensor Indicator LED' });
entities['switch.multisensor_led'] = { entity_id: 'switch.multisensor_led', platform: 'perf', device_id: DEVICE, name: 'Indicator LED' };

let hass = {
  states,
  entities,
  devices: { [DEVICE]: { id: DEVICE, name: 'Multisensor', area_id: 'kitchen', model: 'MS-1' } },
  areas: { kitchen: { area_id: 'kitchen', name: 'Kitchen' } },
  language: 'en',
  locale: { language: 'en', number_format: 'language', time_zone: 'server', time_format: '24' },
  themes: { darkMode: true },
  config: { unit_system: {}, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone, components: ['history', 'recorder'] },
  connection: conn,
  callService: async () => undefined,
  formatEntityState: (s: HassEntity, value?: string) => {
    const v = value ?? s.state;
    const unit = s.attributes.unit_of_measurement as string | undefined;
    const dp = (entities[s.entity_id] as { display_precision?: number } | undefined)?.display_precision;
    const n = Number(v);
    if (!unit || !Number.isFinite(n)) return v === 'on' ? 'On' : v;
    return `${dp === undefined ? v : n.toFixed(dp)}${unit === '%' ? '' : ' '}${unit}`;
  },
} as unknown as HomeAssistant;

// ---- The grid: n sensor cards (one entity each, or up to three cards on one entity) and the device card ---------------------

const cfg = { n: 12, share: 1, skip: true, live: 5000, device: true };
const IO = window.IntersectionObserver;
const stage = $('stage');
let cards: El[] = [];
let lastTick = 0;
let ticks = 0;
let updates = 0;

function make(tag: string, config: Record<string, unknown>): El {
  const el = document.createElement(tag) as El;
  el.setConfig({ type: `custom:${tag}`, look: { glass: 'dark' }, ...config });
  el.hass = hass;
  const proto = Object.getPrototypeOf(el) as { updated?: (c: unknown) => void };
  (el as unknown as { updated: (c: unknown) => void }).updated = function (this: El, changed: unknown) {
    updates++;
    proto.updated?.call(this, changed);
  };
  stage.append(el);
  return el;
}

function build(): void {
  for (const el of cards) el.remove();
  cards = [];
  // Without IntersectionObserver the cards count as on screen and never skip a redraw.
  window.IntersectionObserver = cfg.skip ? IO : (undefined as unknown as typeof IO);
  for (let i = 0; i < cfg.n; i++) cards.push(make('liquid-home-sensor-card', { entity: id(SENSORS[(cfg.share === 3 ? Math.floor(i / 3) : i) % SENSORS.length][0]) }));
  if (cfg.device) cards.push(make('liquid-home-device-card', { device: DEVICE }));
}

function startLive(): void {
  clearInterval(lastTick);
  if (!cfg.live) return;
  lastTick = window.setInterval(() => {
    ticks++;
    const next: Record<string, HassEntity> = { ...hass.states };
    SENSORS.forEach(([key, , , , base, dp], k) => {
      const v = (base + Math.max(Math.abs(base) * 0.02, 0.2) * Math.sin(ticks / 2 + k)).toFixed(dp);
      conn.push(id(key), v);
      next[id(key)] = { ...next[id(key)], state: v, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() } as HassEntity;
    });
    hass = { ...hass, states: next };
    for (const el of cards) el.hass = hass;
  }, cfg.live);
}

// ---- Controls --------------------------------------------------------------------------------------------------------------

function choice<T>(host: string, label: string, options: [T, string][], get: () => T, set: (v: T) => void): void {
  const box = $(host);
  const buttons: HTMLButtonElement[] = [];
  const paint = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === get())));
  options.forEach(([value, text]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.setAttribute('aria-label', `${label}: ${text}`);
    b.addEventListener('click', () => {
      set(value);
      paint();
    });
    buttons.push(b);
    box.append(b);
  });
  paint();
}

const setCards = (n: number) => {
  cfg.n = n;
  build();
};
choice('counts', 'Sensor cards', [[1, '1'], [6, '6'], [12, '12']] as [number, string][], () => cfg.n, setCards);
choice('skips', 'Off-screen skip', [[true, 'On'], [false, 'Off']] as [boolean, string][], () => cfg.skip, (v) => {
  cfg.skip = v;
  build();
});
choice('lives', 'Live points', [[0, 'Off'], [5000, 'Every 5 s'], [1000, 'Every 1 s']] as [number, string][], () => cfg.live, (v) => {
  cfg.live = v;
  startLive();
});
choice('devices', 'Device card', [[true, 'With'], [false, 'Without']] as [boolean, string][], () => cfg.device, (v) => {
  cfg.device = v;
  build();
});

// ---- FPS meter and the 5 s scroll test (prototype section 6) -------------------------------------------------------------

let frames = 0;
let since = performance.now();
const meter = (t: number) => {
  frames++;
  if (t - since >= 500) {
    $('fps').textContent = `FPS ${Math.round((frames * 1000) / (t - since))}`;
    frames = 0;
    since = t;
  }
  requestAnimationFrame(meter);
};
requestAnimationFrame(meter);

interface Result {
  avg: number;
  min: number;
  worstMs: number;
  frames: number;
  n: number;
  skip: boolean;
  device: boolean;
  live: number;
}

function scrollTest(): Promise<Result> {
  const max = document.documentElement.scrollHeight - innerHeight;
  return new Promise((done) => {
    const d: number[] = [];
    const t0 = performance.now();
    let last = t0;
    scrollTo(0, 0);
    const f = (t: number) => {
      d.push(t - last);
      last = t;
      const el = t - t0;
      scrollTo(0, max * (el < 2500 ? el / 2500 : Math.max(0, 1 - (el - 2500) / 2500)));
      if (el < 5000) return requestAnimationFrame(f);
      scrollTo(0, 0);
      const total = d.reduce((a, b) => a + b, 0);
      const avg = (d.length * 1000) / total;
      let min = 1e9;
      let acc = 0;
      let count = 0;
      for (const x of d) {
        acc += x;
        count++;
        if (acc >= 250) {
          min = Math.min(min, (count * 1000) / acc);
          acc = 0;
          count = 0;
        }
      }
      done({ avg: +avg.toFixed(1), min: +(min === 1e9 ? avg : min).toFixed(1), worstMs: Math.round(Math.max(...d)), frames: d.length, n: cfg.n, skip: cfg.skip, device: cfg.device, live: cfg.live });
    };
    requestAnimationFrame(f);
  });
}

const line = (r: Result) =>
  `${String(r.n).padStart(2)} sensor cards${r.device ? ' + device card' : ''}, skip ${r.skip ? 'on ' : 'off'}, live ${r.live ? `${r.live / 1000} s` : 'off'}: average ${r.avg} fps, worst 250 ms window ${r.min} fps, worst frame ${r.worstMs} ms (${r.frames} frames)`;
const verdict = (r: Result) =>
  r.n === 12 && r.device && r.skip ? `\nCriterion (12 sensor cards + device card, skip on): ${r.avg >= 50 && r.min >= 30 ? 'MET' : 'NOT MET'} (average >= 50 and worst window >= 30).` : '';
const results: Result[] = [];
const show = (extra = '') => {
  $('result').textContent = `${results.map(line).join('\n')}${extra}` || 'No result yet.';
};
const busy = (on: boolean) => document.querySelectorAll('button').forEach((b) => (b.disabled = on));

async function runOne(): Promise<Result> {
  await sleep(1500); // the first history answers arrive, the cards settle
  const r = await scrollTest();
  results.push(r);
  show(verdict(r));
  return r;
}

$('run-one').addEventListener('click', async () => {
  busy(true);
  $('result').textContent = 'Running...';
  await runOne();
  busy(false);
});
$('run-all').addEventListener('click', async () => {
  busy(true);
  results.length = 0;
  let criterion = '';
  for (const n of [12, 6, 1]) {
    for (const skip of [true, false]) {
      $('result').textContent = `${results.map(line).join('\n')}\nRunning ${n} sensor cards, skip ${skip ? 'on' : 'off'}...`;
      cfg.n = n;
      cfg.skip = skip;
      build();
      const r = await runOne();
      if (verdict(r)) criterion = verdict(r);
    }
  }
  show(`${criterion}\nDone.`);
  busy(false);
});
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(`${$('device-info').textContent}\n${$('result').textContent}`);
    $('copy').textContent = 'Copied';
  } catch {
    $('copy').textContent = 'Select the text and copy';
  }
  setTimeout(() => ($('copy').textContent = 'Copy result'), 2000);
});

setInterval(() => {
  const spark = cards.reduce((n, el) => n + (el.shadowRoot?.querySelectorAll('.lc-spark').length ?? 0), 0);
  $('out').textContent = `Cards ${cards.length}, sparklines ${spark}, history streams open ${conn.open.length}, fetches ${conn.fetches}, card redraws ${updates}, live ticks ${ticks}.`;
}, 500);

$('device-info').textContent = `Device: ${navigator.userAgent}\nScreen ${screen.width}x${screen.height} at ${devicePixelRatio}x, viewport ${innerWidth}x${innerHeight}, cores ${navigator.hardwareConcurrency ?? '?'}`;
build();
startLive();
(window as unknown as { __perfSensorsPage: unknown }).__perfSensorsPage = { cfg, build, scrollTest, runOne, results, ready: true };
