#!/usr/bin/env node
/**
 * Minimum-version smoke test (plan P18, 2.12 and 2.13, local only): a throwaway Home Assistant 2025.1.4 container with the
 * demo integration and the Liquid Home bundle, a Playwright check that the cards render (light, cover, fan, media, tile,
 * room, badge and, since 0.5, the sensor card for a sensor and a binary sensor, the device card, a sensor tile and a sensor
 * badge; since 0.6 the tile at both sizes, the lock card and the alarm card with their editors and the lock and alarm tiles) and a check that the HA card editor opens for each of them (the media, sensor and device card editors included),
 * with no Liquid Home console error. Since 0.7 the dashboard also holds the number, input_number, select and input_select tiles and the
 * select, input_select, number, person (with its picture), vacuum and generic (date) badges, a real write from the number and the select tile, and the
 * run executes twice: with HA's own `ha-selector` (the HA picker path) and with it hidden from the pickers (the fallback combobox path), each time
 * opening every editor, and in the fallback pass checking Escape inside HA's own edit dialog (the first closes only the picker panel). The 0.5 part also reads what HA 2025.1 gives the cards: `hass.connection` (the js-websocket
 * 9.4.0 connection of that frontend), no `parent_device_id` in the device registry, no `formatEntityStateToParts`. Demo lights, covers, fans and media players (modern template lights do not exist in 2025.1). The container
 * is created with --pull=never from the local image (by digest) and always removed by `down` (`all` does it in a finally).
 *
 * Usage: node scripts/e2e/ha-2025-1.mjs <up | onboard | run | down | all>
 *   up       write the config dir, start the container on 127.0.0.1:8125 and wait until HA answers
 *   onboard  create a throwaway local user through the onboarding REST API, install the resource and the dashboard
 *   run      open the dashboard in Chromium, check the cards and every editor twice (HA picker path, fallback combobox path), write the reports
 *   down     stop and remove the container and the config dir
 *   all      up, onboard, run, and always down
 *
 * Environment: LH_HA_DIR (config dir, default <tmpdir>/lh-ha-2025.1; holds the throwaway credentials in .e2e-user.json,
 * never printed), LH_HA_PORT (default 8125), LH_HA_REPORT (report file, default <config dir>/report.json, and report-fallback.json beside it; copy them
 * out before `down`), LH_HA_DIST (the build directory to serve as the resource, default <repo>/dist; use a scratch
 * build such as `npx vite build --outDir <scratch>`), LH_HA_SHOTS (directory for the dashboard and editor screenshots,
 * default the config dir), LH_HA_DEBUG=1 (print the stack of a failure), LH_HA_KEEP=1 (`all` leaves the container up). Needs docker and a built liquid-home.js (npm run build). Nothing is sent anywhere except to 127.0.0.1.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const IMAGE = 'ghcr.io/home-assistant/home-assistant:2025.1.4@sha256:a8aab945aec2f43eb1b1fde4d19e25ef952fab9c10f49e40d3b3ce7d24cedc19';
const NAME = 'lh-ha-2025-1';
const PORT = Number(process.env.LH_HA_PORT || 8125);
const DIR = resolve(process.env.LH_HA_DIR || join(tmpdir(), 'lh-ha-2025.1'));
const BASE = `http://127.0.0.1:${PORT}`;
const CLIENT_ID = `${BASE}/`;
const USER_FILE = join(DIR, '.e2e-user.json');
const RESOURCE_URL = '/local/liquid-home/liquid-home.js';
const SHOTS = resolve(process.env.LH_HA_SHOTS || DIR);
const LIGHTS = {
  bed: 'light.bed_light',
  ceiling: 'light.ceiling_lights',
  kitchen: 'light.kitchen_lights',
  office: 'light.office_rgbw_lights',
  livingRoom: 'light.living_room_rgbww_lights',
  entrance: 'light.entrance_color_white_lights',
};
const COVERS = { hall: 'cover.hall_window', living: 'cover.living_room_window', kitchen: 'cover.kitchen_window', pergola: 'cover.pergola_roof' };
const MEDIA = { living: 'media_player.living_room', kitchen: 'media_player.kitchen', lounge: 'media_player.lounge_room' };
const FANS = { living: 'fan.living_room_fan', ceiling: 'fan.ceiling_fan', preset: 'fan.preset_only_limited_fan' };
/** 0.5: the demo sensors and binary sensors, and the demo device they sit on (its registry id is looked up at onboarding). */
const SENSORS = { temperature: 'sensor.outside_temperature', humidity: 'sensor.outside_humidity' };
const BINARY = { wet: 'binary_sensor.basement_floor_wet' };
const DEVICE_NAME = 'Outside Temperature';
/** 0.6: the demo lock and alarm panel (they render only: nothing is sent, no code is involved anywhere in this script). */
const LOCKS = { front: 'lock.front_door', kitchen: 'lock.kitchen_door', openable: 'lock.openable_lock' };
const ALARM = 'alarm_control_panel.security';
/** 0.7: the demo number (box, 22 degrees C), select, vacuum, date and the onboarding user's person, and two helper fixtures from the config above. */
const NUMBERS = { temp: 'number.temperature_setting', volume: 'number.volume' };
const SELECT = 'select.speed';
const HELPERS = { comfort: 'input_number.lh_fixture_comfort', program: 'input_select.lh_fixture_program' };
const VACUUM = 'vacuum.0_ground_floor';
const DATE = 'date.date';
const PERSON = 'person.liquid_home_smoke';

const docker = (args, opts = {}) => spawnSync('docker', args, { encoding: 'utf8', ...opts });
const log = (...a) => console.log('[ha-2025.1]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function containerExists() {
  return docker(['ps', '-a', '--filter', `name=^${NAME}$`, '--format', '{{.Names}}']).stdout.trim() === NAME;
}

async function up() {
  if (containerExists()) throw new Error(`Container ${NAME} already exists. Run "down" first.`);
  const dist = resolve(process.env.LH_HA_DIST || join(ROOT, 'dist'));
  if (!existsSync(join(dist, 'liquid-home.js'))) throw new Error(`${dist}/liquid-home.js is missing. Run "npm run build" first (or set LH_HA_DIST).`);
  mkdirSync(DIR, { recursive: true });
  writeFileSync(join(DIR, 'configuration.yaml'), 'default_config:\ndemo:\nlogger:\n  default: warning\ninput_number:\n  lh_fixture_comfort:\n    name: Comfort temperature\n    min: 15\n    max: 25\n    step: 0.5\n    mode: slider\n    initial: 19.5\n    unit_of_measurement: "°C"\ninput_select:\n  lh_fixture_program:\n    name: Program\n    options: [Eco, Comfort, Boost, Away]\n    initial: Eco\n');
  // A fresh config dir is mandatory: onboarding only runs on an instance that has none.
  const r = docker(['run', '-d', '--pull=never', '--name', NAME, '-p', `127.0.0.1:${PORT}:8123`, '-v', `${DIR}:/config`, '-v', `${dist}:/config/www/liquid-home:ro`, IMAGE]);
  if (r.status !== 0) throw new Error(`docker run failed: ${r.stderr}`);
  log(`container started, waiting for ${BASE}`);
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`${BASE}/api/onboarding`);
      if (res.ok) return log('HA answers');
    } catch {
      /* not up yet */
    }
    await sleep(2000);
  }
  throw new Error(`HA did not answer on ${BASE} within 240 s. docker logs ${NAME}`);
}

async function post(path, body, token) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`POST ${path}: HTTP ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : {};
}

async function tokenFor(authCode) {
  const res = await fetch(`${BASE}/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: authCode, client_id: CLIENT_ID }),
  });
  if (!res.ok) throw new Error(`token exchange failed: HTTP ${res.status}`);
  return res.json();
}

/** One websocket command round trip with an access token. */
async function ws(token, commands) {
  const sock = new WebSocket(`ws://127.0.0.1:${PORT}/api/websocket`);
  const results = [];
  await new Promise((resolveDone, reject) => {
    let id = 0;
    let i = 0;
    const timer = setTimeout(() => reject(new Error('websocket timeout')), 30000);
    sock.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'auth_required') sock.send(JSON.stringify({ type: 'auth', access_token: token }));
      else if (msg.type === 'auth_ok' || msg.type === 'result') {
        if (msg.type === 'result') {
          if (!msg.success) return reject(new Error(`ws ${JSON.stringify(commands[i - 1].type)}: ${JSON.stringify(msg.error)}`));
          results.push(msg.result);
        }
        if (i >= commands.length) {
          clearTimeout(timer);
          return resolveDone();
        }
        sock.send(JSON.stringify({ id: ++id, ...commands[i++] }));
      } else if (msg.type === 'auth_invalid') reject(new Error('websocket auth invalid'));
    };
    sock.onerror = () => reject(new Error('websocket error'));
  });
  sock.close();
  return results;
}

function dashboardConfig(deviceId) {
  const look = { glass: 'dark' };
  return {
    title: 'Liquid Home smoke',
    views: [
      {
        title: 'Smoke',
        path: 'smoke',
        badges: [
          { type: 'custom:liquid-home-badge', entity: LIGHTS.kitchen, tap_action: 'sheet', look },
          { type: 'custom:liquid-home-badge', entity: FANS.living, tap_action: 'sheet', look },
          { type: 'custom:liquid-home-badge', entity: MEDIA.kitchen, tap_action: 'sheet', look },
          { type: 'custom:liquid-home-badge', entity: SENSORS.temperature, look },
          // 0.7: the badges of the new domains (the editor check addresses them by index 4 to 10).
          { type: 'custom:liquid-home-badge', entity: SELECT, look },
          { type: 'custom:liquid-home-badge', entity: HELPERS.program, look },
          { type: 'custom:liquid-home-badge', entity: NUMBERS.temp, look },
          { type: 'custom:liquid-home-badge', entity: PERSON, show_entity_picture: true, look },
          { type: 'custom:liquid-home-badge', entity: VACUUM, look },
          { type: 'custom:liquid-home-badge', entity: DATE, look },
          { type: 'custom:liquid-home-badge', entity: SENSORS.temperature, show_state: false, look },
        ],
        // The order matters: the editor check addresses the cards by index (light 0, tile 1, room 2, cover 3, fan 4, media card 7,
        // sensor card 10, device card 12).
        cards: [
          { type: 'custom:liquid-home-light-card', entity: LIGHTS.ceiling, look },
          { type: 'custom:liquid-home-tile', entity: LIGHTS.office, look },
          { type: 'custom:liquid-home-room', title: 'Demo room', entities: [LIGHTS.bed, LIGHTS.ceiling, LIGHTS.kitchen, LIGHTS.livingRoom], look },
          { type: 'custom:liquid-home-cover-card', entity: COVERS.hall, look },
          { type: 'custom:liquid-home-fan-card', entity: FANS.living, look },
          { type: 'custom:liquid-home-tile', entity: COVERS.living, tap_action: 'sheet', look },
          { type: 'custom:liquid-home-room', title: 'Mixed room', domains: ['light', 'cover', 'fan'], entities: [LIGHTS.bed, COVERS.kitchen, COVERS.pergola, FANS.ceiling, FANS.preset], look },
          { type: 'custom:liquid-home-media-card', entity: MEDIA.living, look },
          { type: 'custom:liquid-home-tile', entity: MEDIA.kitchen, tap_action: 'sheet', look },
          { type: 'custom:liquid-home-room', title: 'Media room', domains: ['media_player'], entities: [MEDIA.kitchen, MEDIA.lounge], look },
          { type: 'custom:liquid-home-sensor-card', entity: SENSORS.temperature, thresholds: [{ below: 19, colour: 'cool' }, { above: 24, colour: 'warn' }], look },
          { type: 'custom:liquid-home-sensor-card', entity: BINARY.wet, look },
          { type: 'custom:liquid-home-device-card', device: deviceId, look },
          { type: 'custom:liquid-home-tile', entity: SENSORS.temperature, tap_action: 'sheet', look },
          // 0.6: the tile at both sizes (14, 15), the lock card (16) and the alarm card (17), the lock and alarm tiles (18, 19).
          { type: 'custom:liquid-home-tile', entity: LIGHTS.kitchen, size: 'compact', controls: 'slider', look },
          { type: 'custom:liquid-home-tile', entity: LIGHTS.ceiling, size: 'default', controls: 'slider', look },
          { type: 'custom:liquid-home-lock-card', entity: LOCKS.openable, look },
          { type: 'custom:liquid-home-alarm-card', entity: ALARM, look },
          { type: 'custom:liquid-home-tile', entity: LOCKS.kitchen, size: 'compact', look },
          { type: 'custom:liquid-home-tile', entity: ALARM, size: 'compact', look },
          // 0.7: number steps (20), input_number slider (21), select (22), input_select (23) tiles.
          { type: 'custom:liquid-home-tile', entity: NUMBERS.temp, look },
          { type: 'custom:liquid-home-tile', entity: HELPERS.comfort, controls: 'slider', look },
          { type: 'custom:liquid-home-tile', entity: SELECT, look },
          { type: 'custom:liquid-home-tile', entity: HELPERS.program, look },
        ],
      },
    ],
  };
}

async function onboard() {
  const username = `lhsmoke${randomBytes(3).toString('hex')}`;
  const password = randomBytes(18).toString('base64url');
  const { auth_code } = await post('/api/onboarding/users', { client_id: CLIENT_ID, name: 'Liquid Home smoke', username, password, language: 'en' });
  const tokens = await tokenFor(auth_code);
  writeFileSync(USER_FILE, JSON.stringify({ username, password, tokens, created: new Date().toISOString() }), { mode: 0o600 });
  const t = tokens.access_token;
  for (const step of ['core_config', 'analytics']) await post(`/api/onboarding/${step}`, {}, t);
  await post('/api/onboarding/integration', { client_id: CLIENT_ID, redirect_uri: CLIENT_ID }, t);
  log('onboarding done (throwaway user stored in the config dir, not printed)');
  // The demo platforms finish setting up after the onboarding call returns: wait until the media players and the demo
  // sensors exist, then look up the registry id of the demo device the device card is configured with.
  let ids = new Set();
  for (let i = 0; i < 45; i++) {
    const [states] = await ws(t, [{ type: 'get_states' }]);
    ids = new Set(states.map((x) => x.entity_id));
    if ([...Object.values(MEDIA), ...Object.values(SENSORS), ...Object.values(BINARY), ...Object.values(LOCKS), ALARM, ...Object.values(NUMBERS), SELECT, ...Object.values(HELPERS), VACUUM, DATE, PERSON].every((id) => ids.has(id))) break;
    await sleep(2000);
  }
  const missing = [...Object.values(MEDIA), ...Object.values(SENSORS), ...Object.values(BINARY), ...Object.values(LOCKS), ALARM, ...Object.values(NUMBERS), SELECT, ...Object.values(HELPERS), VACUUM, DATE, PERSON].filter((id) => !ids.has(id));
  if (missing.length) throw new Error(`the demo integration of this HA version has no ${missing.join(', ')} after 90 s; media players: ${[...ids].filter((i) => i.startsWith('media_player.')).join(', ')}`);
  const [devices] = await ws(t, [{ type: 'config/device_registry/list' }]);
  const device = devices.find((d) => (d.name_by_user ?? d.name) === DEVICE_NAME);
  if (!device) throw new Error(`no device named "${DEVICE_NAME}" in the device registry: ${devices.map((d) => d.name).join(', ')}`);
  writeFileSync(join(DIR, '.e2e-device.json'), JSON.stringify({ id: device.id, keys: Object.keys(device) }));
  await ws(t, [
    { type: 'lovelace/resources/create', res_type: 'module', url: RESOURCE_URL },
    { type: 'lovelace/config/save', config: dashboardConfig(device.id) },
  ]);
  log(`resource ${RESOURCE_URL} and the dashboard installed; demo media players: ${[...ids].filter((i) => i.startsWith('media_player.')).join(', ')}; device "${DEVICE_NAME}" found`);
}

/** Runs in the page: finds an element by tag through open shadow roots. */
const deepFindAll = `(tag) => { const out = []; const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.localName === tag) out.push(el); if (el.shadowRoot) walk(el.shadowRoot); } }; walk(document); return out; }`;
const deepFind = `(tag) => { const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.localName === tag) return el; if (el.shadowRoot) { const f = walk(el.shadowRoot); if (f) return f; } } return null; }; return walk(document); }`;

/**
 * Runs in the page (async): the pickers of the open Liquid Home editor on every tab, each with the path it draws: `ha` (an `ha-selector`
 * in its shadow root), `fallback` (core's combobox) or `other` (neither, for example a navigation field without a selector). The tabs
 * are clicked through (the pickers of a tab exist while it is open); the path is read after the last tab, when HA's selectors had time to load.
 */
const pickerScan = `(async () => {
  const f = ${deepFind};
  const tags = ['liquid-home-light-card-editor','liquid-home-tile-editor','liquid-home-room-editor','liquid-home-badge-editor','liquid-home-cover-card-editor','liquid-home-fan-card-editor','liquid-home-media-card-editor','liquid-home-sensor-card-editor','liquid-home-device-card-editor','liquid-home-lock-card-editor','liquid-home-alarm-card-editor'];
  const editorTag = tags.find((t) => f(t));
  const ed = editorTag && f(editorTag);
  if (!ed?.shadowRoot) return null;
  const seen = new Set();
  const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (/^liquid-home-.*-(picker|field)$/.test(el.localName)) seen.add(el); if (el.shadowRoot) walk(el.shadowRoot); } };
  walk(ed.shadowRoot);
  for (const tab of [...ed.shadowRoot.querySelectorAll('[role="tab"]')]) { tab.click(); await new Promise((r) => setTimeout(r, 400)); walk(ed.shadowRoot); }
  await new Promise((r) => setTimeout(r, 600));
  const out = { pickers: 0, ha: 0, fallback: 0, other: 0, tags: [] };
  for (const el of seen) {
    const r = el.shadowRoot;
    out.pickers++;
    const path = r?.querySelector('ha-selector') ? 'ha' : r?.querySelector('input[role="combobox"]') ? 'fallback' : 'other';
    out[path]++;
    (out.dbg ??= []).push({ tag: el.localName, haReady: el.haReady, haPath: el.haPath, get: String(typeof customElements.get('ha-selector')), src: String(customElements.get).slice(0, 90), own: Object.getOwnPropertyNames(customElements).join(), kids: [...r.querySelectorAll('*')].slice(0, 6).map((k) => k.localName) });
    if (!out.tags.includes(el.localName + ':' + path)) out.tags.push(el.localName + ':' + path);
  }
  return out;
})()`;

async function run(mode = 'ha') {
  const { chromium } = await import('playwright');
  const user = JSON.parse(readFileSync(USER_FILE, 'utf8'));
  const fresh = await fetch(`${BASE}/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: user.tokens.refresh_token, client_id: CLIENT_ID }),
  }).then((r) => r.json());
  const hassTokens = { ...user.tokens, access_token: fresh.access_token, expires_in: fresh.expires_in, expires: Date.now() + fresh.expires_in * 1000, hassUrl: BASE, clientId: CLIENT_ID };

  const browser = await chromium.launch({ headless: true, args: ['--force-color-profile=srgb'] });
  const pip = docker(['exec', NAME, 'pip', 'show', 'home-assistant-frontend']).stdout.match(/^Version: (.+)$/m);
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, colorScheme: 'dark' });
  await context.addInitScript((tokens) => localStorage.setItem('hassTokens', JSON.stringify(tokens)), hassTokens);
  // The fallback pass: the pickers must not see HA's `ha-selector` (HA keeps working with it): `get` says it is not defined and `whenDefined` never answers,
  // so core's loader times out (3 s) and every picker draws its own combobox.
  if (mode === 'fallback') {
    await context.addInitScript(() => {
      // HA's frontend installs its own registry (a scoped-registry polyfill object) over window.customElements after this script ran, so the two methods are
      // wrapped again whenever the registry object changes (a 25 ms check; the pickers ask at the time an editor opens, long after).
      const wrap = () => {
        const r = window.customElements;
        if (!r || r.__lhHidden) return;
        const get = r.get.bind(r);
        const whenDefined = r.whenDefined.bind(r);
        try {
          Object.defineProperty(r, 'get', { value: (name) => (name === 'ha-selector' ? undefined : get(name)), configurable: true, writable: true });
          Object.defineProperty(r, 'whenDefined', { value: (name) => (name === 'ha-selector' ? new Promise(() => {}) : whenDefined(name)), configurable: true, writable: true });
          Object.defineProperty(r, '__lhHidden', { value: true });
        } catch {}
      };
      wrap();
      setInterval(wrap, 25);
    });
  }
  const page = await context.newPage();
  const events = [];
  const mark = (phase) => (events.push({ phase }), phase);
  let phase = mark('load');
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && events.push({ phase, kind: m.type(), text: m.text().slice(0, 300), url: m.location().url }));
  page.on('pageerror', (e) => events.push({ phase, kind: 'pageerror', text: `${e.name}: ${e.message}`.slice(0, 300), stack: (e.stack || '').split('\n').slice(0, 3).join(' | ') }));

  const report = { ha: '2025.1.4', pickerPath: mode, frontend: pip ? pip[1] : 'unknown', cards: {}, editors: {} };
  await page.goto(`${BASE}/lovelace/smoke`, { waitUntil: 'load' });
  const find = (tag) => page.evaluateHandle(`(${deepFind})(${JSON.stringify(tag)})`);
  const tags = { light: 'liquid-home-light-card', tile: 'liquid-home-tile', room: 'liquid-home-room', badge: 'liquid-home-badge', cover: 'liquid-home-cover-card', fan: 'liquid-home-fan-card', media: 'liquid-home-media-card', sensor: 'liquid-home-sensor-card', device: 'liquid-home-device-card', lock: 'liquid-home-lock-card', alarm: 'liquid-home-alarm-card' };
  for (const [key, tag] of Object.entries(tags)) {
    try {
      await page.waitForFunction(`(() => { const el = (${deepFind})(${JSON.stringify(tag)}); return !!el && !!el.shadowRoot && el.shadowRoot.querySelector('button, [role="slider"]'); })()`, null, { timeout: 30000 });
      report.cards[key] = await page.evaluate(`(() => { const el = (${deepFind})(${JSON.stringify(tag)}); const r = el.getBoundingClientRect(); const glass = [...el.shadowRoot.querySelectorAll('*')].find((e) => getComputedStyle(e).backdropFilter !== 'none'); return { rendered: true, width: Math.round(r.width), height: Math.round(r.height), glass: glass ? getComputedStyle(glass).backdropFilter : null }; })()`);
    } catch (err) {
      report.cards[key] = { rendered: false, error: String(err.message).split('\n')[0] };
    }
  }
  await page.waitForTimeout(1500);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, 'dashboard.png'), fullPage: true });
  report.dashboardEvents = events.filter((e) => e.kind).length;

  // 0.5: what HA 2025.1 hands the cards, and the sensor and device cards at work on it.
  report.ha05 = await page.evaluate(`(() => {
    const hass = document.querySelector('home-assistant').hass;
    const conn = hass.connection;
    const devices = Object.values(hass.devices ?? {});
    const close = String(conn?.constructor?.prototype?._handleClose ?? '');
    return {
      haVersion: hass.config?.version,
      connection: !!conn,
      connected: conn?.connected,
      subscribeMessage: typeof conn?.subscribeMessage,
      sendMessagePromise: typeof conn?.sendMessagePromise,
      addEventListener: typeof conn?.addEventListener,
      waitForSocket: typeof conn?._waitForSocket,
      closeSourceHead: close.replace(/\s+/g, ' ').slice(0, 260),
      componentsHaveHistory: !!hass.config?.components?.includes('history'),
      componentsHaveRecorder: !!hass.config?.components?.includes('recorder'),
      devices: devices.length,
      devicesWithParentDeviceId: devices.filter((d) => 'parent_device_id' in d).length,
      formatEntityStateToParts: typeof hass.formatEntityStateToParts,
      formatEntityState: typeof hass.formatEntityState,
      localeTimeZone: hass.locale?.time_zone,
      configTimeZone: hass.config?.time_zone,
    };
  })()`);
  try {
    const handles = await page.evaluateHandle(`(${deepFindAll})('liquid-home-sensor-card')`);
    const numeric = await handles.evaluateHandle((els) => els[0]);
    const binary = await handles.evaluateHandle((els) => els[1]);
    // A card outside the viewport skips its redraws (GD14) and draws its line when it scrolls in: bring it into view, then wait
    // for the history answer (the first load draws the empty block).
    await numeric.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForFunction(`(() => { const el = (${deepFindAll})('liquid-home-sensor-card')[0]; return (el?.shadowRoot?.querySelector('.lc-spark-line')?.getAttribute('d') ?? '').length > 0; })()`, null, { timeout: 20000 }).catch(() => {});
    const spark = await numeric.evaluateHandle((el) => el.shadowRoot.querySelector('.lc-spark-card'));
    // The live readout first; then one keyboard step on the sparkline (a scrub, announced in the live region).
    report.sensorCard = await numeric.evaluate((el) => {
      const r = el.shadowRoot;
      return { name: r.querySelector('h2')?.textContent, readout: r.querySelector('.big')?.textContent, unit: r.querySelector('.unit')?.textContent, label: r.querySelector('.lc-spark-card')?.getAttribute('aria-label'), pathLength: r.querySelector('.lc-spark-line')?.getAttribute('d')?.length ?? 0, band: r.querySelector('.hband')?.getAttribute('data-band') };
    });
    await spark.asElement().focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(400);
    report.sensorCardScrub = await numeric.evaluate((el) => {
      const r = el.shadowRoot;
      return { readout: r.querySelector('.big')?.textContent, live: r.querySelector('.lc-spark-live')?.textContent, sub: r.querySelector('header .sub')?.textContent };
    });
    await page.keyboard.press('Escape');
    report.binarySensorCard = await binary.evaluate((el) => {
      const r = el.shadowRoot;
      return { name: r.querySelector('h2')?.textContent, readout: r.querySelector('.big')?.textContent, sparkline: !!r.querySelector('.lc-spark'), band: r.querySelector('.hband')?.getAttribute('data-band') };
    });
    const dev = await page.evaluateHandle(`(${deepFind})('liquid-home-device-card')`);
    report.deviceCard = await dev.evaluate((el) => {
      const r = el.shadowRoot;
      return {
        title: r.querySelector('header h2')?.textContent,
        sub: r.querySelector('header .sub')?.textContent,
        sections: [...r.querySelectorAll('.mpanel')].map((p) => p.getAttribute('aria-label')),
        rows: r.querySelectorAll('button.mitem').length,
        folds: r.querySelectorAll('button.shead').length,
        childPanels: r.querySelectorAll('.mpanel.child').length,
        battery: r.querySelector('button.battery')?.getAttribute('aria-label') ?? null,
        rowSparklines: r.querySelectorAll('.lc-spark-row').length,
      };
    });
    report.sensorTile = await page.evaluate(`(() => { const t = (${deepFindAll})('liquid-home-tile').find((x) => x.shadowRoot?.querySelector('.lc-spark')); return t ? { sparkline: true, label: t.shadowRoot.querySelector('.lc-spark')?.getAttribute('aria-label') } : { sparkline: false }; })()`);
  } catch (err) {
    report.ha05Error = String(err.message).split('\n')[0];
  }

  report.tiles06 = await page.evaluate(`(() => { const tiles = (${deepFindAll})('liquid-home-tile'); const of = (size, entity) => tiles.find((t) => t._config?.size === size && t._config?.entity === entity); const m = (t) => { if (!t) return null; const a = t.shadowRoot?.querySelector('article'); const r = t.getBoundingClientRect(); return { height: Math.round(r.height), width: Math.round(r.width), compact: !!a?.classList.contains('compact'), defaultSize: !!a?.classList.contains('default'), slider: !!t.shadowRoot?.querySelector('[role="slider"]'), name: t.shadowRoot?.querySelector('.name')?.textContent?.trim() ?? null }; }; return { compact: m(of('compact', 'light.kitchen_lights')), default: m(of('default', 'light.ceiling_lights')), lockTile: m(of('compact', 'lock.kitchen_door')), alarmTile: m(of('compact', 'alarm_control_panel.security')) }; })()`);
  report.lockAlarm06 = await page.evaluate(`(() => { const read = (tag) => { const el = (${deepFind})(tag); const r = el?.shadowRoot; return r ? { title: r.querySelector('h2')?.textContent ?? null, state: r.querySelector('.big')?.textContent ?? null, buttons: [...r.querySelectorAll('button.mode')].map((b) => b.getAttribute('aria-label')) } : null; }; return { lock: read('liquid-home-lock-card'), alarm: read('liquid-home-alarm-card') }; })()`);
  // 0.7: the number and select tiles and the new badges as HA renders them, then one real write from each tile (the HA state history shows the writes).
  const runStart = new Date().toISOString();
  report.cards07 = await page.evaluate(`(() => {
    const tiles = (${deepFindAll})('liquid-home-tile');
    const badges = (${deepFindAll})('liquid-home-badge');
    const tile = (id) => tiles.find((t) => t._config?.entity === id);
    const txt = (el) => (el?.textContent ?? '').replace(/\\s+/g, ' ').trim();
    const num = tile(${JSON.stringify(NUMBERS.temp)})?.shadowRoot;
    const sld = tile(${JSON.stringify(HELPERS.comfort)})?.shadowRoot;
    const sel = tile(${JSON.stringify(SELECT)})?.shadowRoot;
    const inp = tile(${JSON.stringify(HELPERS.program)})?.shadowRoot;
    const slider = sld?.querySelector('[role="slider"]');
    return {
      number: num ? { readout: txt(num.querySelector('.steps [role="status"]')), steps: num.querySelectorAll('.steps .step').length, increase: num.querySelectorAll('.steps .step')[1]?.getAttribute('aria-label') } : null,
      slider: slider ? { min: slider.getAttribute('aria-valuemin'), max: slider.getAttribute('aria-valuemax'), now: slider.getAttribute('aria-valuenow'), text: slider.getAttribute('aria-valuetext') } : null,
      select: sel ? { chip: txt(sel.querySelector('button.chip')), haspopup: sel.querySelector('button.chip')?.getAttribute('aria-haspopup') } : null,
      inputSelect: inp ? { chip: txt(inp.querySelector('button.chip')) } : null,
      badges: badges.map((b) => ({ entity: b._config?.entity, label: b.shadowRoot?.querySelector('.badge')?.getAttribute('aria-label') ?? null, role: b.shadowRoot?.querySelector('.badge')?.getAttribute('role') ?? b.shadowRoot?.querySelector('.badge')?.localName ?? null, haspopup: b.shadowRoot?.querySelector('.badge')?.getAttribute('aria-haspopup') ?? null })),
    };
  })()`);
  const rest = async (path) => (await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${hassTokens.access_token}` } })).json();
  const readSeries = async (entity) => {
    const h = await rest(`/api/history/period/${encodeURIComponent(runStart)}?filter_entity_id=${entity}&minimal_response&no_attributes`);
    return (h[0] ?? []).map((x) => x.state);
  };
  // HA's recorder commits on its own schedule: poll until the history holds the old and the new state (2 entries), at most 10 s.
  // The final settle read happens no earlier than `minWait` ms after the action (the old fixed waits: 2500 number, 2000 select) and no earlier than
  // 1500 ms after the 2 entries were first seen, so a late second commit (a write that went twice) stays visible to the assertion.
  // `timedOut` is set when the history never reached 2 entries, so the check label can say why.
  const series = async (entity, actionAt, minWait) => {
    const deadline = Date.now() + 10000;
    let states = await readSeries(entity);
    while (states.length < 2 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 300));
      states = await readSeries(entity);
    }
    const timedOut = states.length < 2;
    if (!timedOut) {
      const settleAt = Math.max(Date.now() + 1500, actionAt + minWait);
      await new Promise((r) => setTimeout(r, Math.max(0, settleAt - Date.now())));
      states = await readSeries(entity);
    }
    return { states, timedOut };
  };
  if (mode === 'ha') {
    // Five taps on Increase: HA must see one write (22 to 27, no 23 to 26 in between).
    await page.evaluate(`(() => { const t = (${deepFindAll})('liquid-home-tile').find((x) => x._config?.entity === ${JSON.stringify(NUMBERS.temp)}); for (let i = 0; i < 5; i++) t.shadowRoot.querySelectorAll('.steps .step')[1].click(); })()`);
    const numberAt = Date.now();
    report.numberWrite = await series(NUMBERS.temp, numberAt, 2500);
    // A pick on the select tile: its list opens, the first row is picked, HA must see one change.
    await page.evaluate(`(() => { const t = (${deepFindAll})('liquid-home-tile').find((x) => x._config?.entity === ${JSON.stringify(SELECT)}); t.shadowRoot.querySelector('button.chip').click(); })()`);
    await page.waitForFunction(`(() => { const t = (${deepFindAll})('liquid-home-tile').find((x) => x._config?.entity === ${JSON.stringify(SELECT)}); return !!t.shadowRoot.querySelector('liquid-home-choice')?.shadowRoot?.querySelector('[role="menu"]'); })()`, null, { timeout: 5000 }).catch(() => {});
    report.selectList = await page.evaluate(`(() => { const t = (${deepFindAll})('liquid-home-tile').find((x) => x._config?.entity === ${JSON.stringify(SELECT)}); const m = t.shadowRoot.querySelector('liquid-home-choice')?.shadowRoot?.querySelector('[role="menu"]'); return m ? { label: m.getAttribute('aria-label'), rows: m.querySelectorAll('[role="menuitemradio"]').length, checked: m.querySelectorAll('[aria-checked="true"]').length } : null; })()`);
    await page.evaluate(`(() => { const t = (${deepFindAll})('liquid-home-tile').find((x) => x._config?.entity === ${JSON.stringify(SELECT)}); t.shadowRoot.querySelector('liquid-home-choice').shadowRoot.querySelector('[role="menuitemradio"]').click(); })()`);
    const selectAt = Date.now();
    report.selectWrite = await series(SELECT, selectAt, 2000);
    // The picked option is what HA holds now: the history must end on it, after one change from the old option.
    report.selectWrite.current = (await rest(`/api/states/${SELECT}`)).state;
  }
  // Editors: edit mode, then the edit button of each card and of the badge.
  phase = mark('edit mode');
  const editors = [];
  try {
    await page.evaluate(`(() => { const root = (${deepFind})('hui-root'); root.lovelace.setEditMode(true); })()`);
    await page.waitForTimeout(1500);
    const edit = async (name, what) => {
      phase = mark(`editor ${name}`);
      const before = events.length;
      let outcome;
      try {
        await page.evaluate(what);
        await page.waitForFunction(`(() => { const d = (${deepFind})('hui-dialog-edit-card') || (${deepFind})('hui-dialog-edit-badge'); return !!d && !!d.shadowRoot; })()`, null, { timeout: 15000 });
        await page.waitForTimeout(2000);
        await page.screenshot({ path: join(SHOTS, `editor-${name}-${mode}.png`) });
        outcome = await page.evaluate(`(() => { const f = ${deepFind}; const editorTag = ['liquid-home-light-card-editor','liquid-home-tile-editor','liquid-home-room-editor','liquid-home-badge-editor','liquid-home-cover-card-editor','liquid-home-fan-card-editor','liquid-home-media-card-editor','liquid-home-sensor-card-editor','liquid-home-device-card-editor','liquid-home-lock-card-editor','liquid-home-alarm-card-editor'].find((t) => f(t)); const ed = editorTag && f(editorTag); const rules = ed?.shadowRoot ? ed.shadowRoot.querySelectorAll('[data-rule]').length : null; const yaml = !!f('ha-code-editor'); const err = f('hui-card-editor-error') || f('hui-error-card'); return { dialogOpened: true, liquidHomeEditorElement: editorTag || null, yamlEditorShown: yaml, errorCard: !!err, thresholdRules: rules }; })()`);
      } catch (err) {
        outcome = { dialogOpened: false, error: String(err.message).split('\n')[0] };
      }
      if (outcome.dialogOpened) outcome.pickers = await page.evaluate(pickerScan).catch((err) => ({ error: String(err.message).split('\n')[0] }));
      outcome.newConsoleOrPageErrors = events.slice(before).filter((e) => e.kind === 'pageerror' || e.kind === 'error').length;
      editors.push({ card: name, ...outcome });
      await page.evaluate(`(() => { const d = (${deepFind})('hui-dialog-edit-card') || (${deepFind})('hui-dialog-edit-badge'); d?.closeDialog?.(); d?.close?.(); })()`).catch(() => {});
      await page.keyboard.press('Escape');
      await page.waitForTimeout(800);
    };
    // [name, tag, index of the card in the dashboard]: light 0, tile 1, room 2, cover 3, fan 4, media 7, sensor 10, device 12 (cover tile 5, mixed room 6, media tile 8, media room 9, binary sensor card 11 and sensor tile 13 render only).
    for (const [name, tag, index] of [['light', tags.light, 0], ['tile', tags.tile, 1], ['room', tags.room, 2], ['cover', tags.cover, 3], ['fan', tags.fan, 4], ['media', tags.media, 7], ['sensor', tags.sensor, 10], ['device', tags.device, 12], ['lock', tags.lock, 16], ['alarm', tags.alarm, 17]]) {
      await edit(name, `(() => { const host = (${deepFind})(${JSON.stringify(tag)}); host.dispatchEvent(new CustomEvent('ll-edit-card', { bubbles: true, composed: true, detail: { path: [0, ${index}] } })); })()`);
    }
    // 0.7, fallback pass: Escape inside HA's own edit dialog (ha-dialog): the first closes only the open picker panel, the second the dialog.
    if (mode === 'fallback') {
      phase = mark('escape in dialog');
      const dialogOpen = () => page.evaluate(`!!(${deepFind})('hui-dialog-edit-card')?.shadowRoot?.querySelector('ha-dialog')`);
      await page.evaluate(`(() => { const host = (${deepFind})('liquid-home-tile'); host.dispatchEvent(new CustomEvent('ll-edit-card', { bubbles: true, composed: true, detail: { path: [0, 1] } })); })()`);
      await page.waitForFunction(`!!(${deepFind})('hui-dialog-edit-card')?.shadowRoot?.querySelector('liquid-home-tile-editor, ha-dialog')`, null, { timeout: 15000 });
      await page.waitForTimeout(4500);
      const input = await page.evaluateHandle(`(() => { const f = ${deepFind}; const ed = f('liquid-home-tile-editor'); const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.localName === 'liquid-home-entity-picker') { const i = el.shadowRoot?.querySelector('input[role="combobox"]'); if (i) return i; } if (el.shadowRoot) { const r = walk(el.shadowRoot); if (r) return r; } } return null; }; return ed?.shadowRoot ? walk(ed.shadowRoot) : null; })()`);
      const el = input.asElement();
      const result = { fieldFound: !!el };
      if (el) {
        await el.click();
        await page.waitForTimeout(400);
        result.expandedAfterClick = await el.evaluate((i) => i.getAttribute('aria-expanded'));
        result.rowsShown = await el.evaluate((i) => i.getRootNode().querySelectorAll('[role="option"]').length);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(400);
        result.expandedAfterEscape = await el.evaluate((i) => i.getAttribute('aria-expanded'));
        result.dialogOpenAfterFirstEscape = await dialogOpen();
        result.focusOnField = await el.evaluate((i) => i.getRootNode().activeElement === i);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(800);
        result.dialogOpenAfterSecondEscape = await dialogOpen();
        // Control: HA's edit dialog stops keydown at ha-dialog (its own @keydown handler), so Escape from inside it may leave it open for any field. The picker must behave like a plain text field of the same dialog.
        if (result.dialogOpenAfterSecondEscape) {
          const plain = await page.evaluateHandle(`(() => { const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.localName === 'input' && el.getAttribute('role') !== 'combobox' && (el.type === 'text' || !el.type)) return el; if (el.shadowRoot) { const r = walk(el.shadowRoot); if (r) return r; } } return null; }; return walk((${deepFind})('liquid-home-tile-editor').shadowRoot); })()`);
          const plainEl = plain.asElement();
          result.controlFieldFound = !!plainEl;
          if (plainEl) {
            await plainEl.focus();
            await page.keyboard.press('Escape');
            await page.waitForTimeout(800);
            result.dialogOpenAfterControlEscape = await dialogOpen();
          }
        }
      }
      report.escapeInDialog = result;
    }
    // 0.6: the compact tile (the tile editor with size, controls and the action editors), edited from card 14 (the host is the first tile with a slider).
    await edit('tile-compact', `(() => { const host = (${deepFindAll})('liquid-home-tile').find((t) => t._config?.size === 'compact' && t._config?.entity === 'light.kitchen_lights'); host.dispatchEvent(new CustomEvent('ll-edit-card', { bubbles: true, composed: true, detail: { path: [0, 14] } })); })()`);
    await edit('badge', `(() => { const host = (${deepFind})('liquid-home-badge'); host.dispatchEvent(new CustomEvent('ll-edit-badge', { bubbles: true, composed: true, detail: { path: [0, 0] } })); })()`);
    // 0.7: the number steps tile (20), the number slider tile (21), the select tile (22) and the input_select tile (23), from their dashboard index.
    for (const [name, index, entity] of [['tile-number', 20, NUMBERS.temp], ['tile-number-slider', 21, HELPERS.comfort], ['tile-select', 22, SELECT], ['tile-input-select', 23, HELPERS.program]]) {
      await edit(name, `(() => { const t = (${deepFindAll})('liquid-home-tile').find((x) => x._config?.entity === ${JSON.stringify(entity)}); t.dispatchEvent(new CustomEvent('ll-edit-card', { bubbles: true, composed: true, detail: { path: [0, ${index}] } })); })()`);
    }
    // 0.7 badges: select (4), number (6), person with its picture (7), vacuum (8), generic date (9) and the name-only sensor badge (10).
    for (const [name, index, entity] of [['badge-select', 4, SELECT], ['badge-number', 6, NUMBERS.temp], ['badge-person', 7, PERSON], ['badge-vacuum', 8, VACUUM], ['badge-generic', 9, DATE], ['badge-name-only', 10, SENSORS.temperature]]) {
      await edit(name, `(() => { const badges = (${deepFindAll})('liquid-home-badge'); const b = badges.find((x) => x._config?.entity === ${JSON.stringify(entity)} && (${index} !== 10 || x._config?.show_state === false)) || badges[0]; b.dispatchEvent(new CustomEvent('ll-edit-badge', { bubbles: true, composed: true, detail: { path: [0, ${index}] } })); })()`);
    }
  } catch (err) {
    report.editorSetupError = String(err.message).split('\n')[0];
  }
  report.editors = editors;
  await browser.close();

  // The fallback pass hides ha-selector on purpose: core's one fixed notice about it (no data) is expected there.
  const liquid = (e) => /liquid-home/i.test(`${e.url ?? ''} ${e.text ?? ''} ${e.stack ?? ''}`) && !(mode === 'fallback' && /Home Assistant selectors are not available/.test(e.text ?? ''));
  report.consoleProblems = events.filter((e) => e.kind && !(mode === 'fallback' && /Home Assistant selectors are not available/.test(e.text ?? '')));
  report.liquidHomeProblems = report.consoleProblems.filter(liquid);
  // The 0.5 pass criteria, each a named check (a missing report counts as a failed check).
  const h = report.ha05 ?? {};
  const sc = report.sensorCard ?? {};
  const dc = report.deviceCard ?? {};
  // 0.6: the tile at both sizes in HA's masonry, the lock and alarm cards and tiles, and their editors.
  const t6 = report.tiles06 ?? {};
  const la6 = report.lockAlarm06 ?? {};
  const ed = (n) => report.editors.find((e) => e.card === n);
  report.checks06 = [
    ['the compact tile is 56 px tall with a thin slider and the default tile 120 px tall', t6.compact?.compact === true && t6.compact?.height === 56 && t6.compact?.slider === true && t6.default?.defaultSize === true && t6.default?.height === 120],
    ['the lock tile and the alarm tile render at the compact size', t6.lockTile?.compact === true && t6.lockTile?.height === 56 && t6.alarmTile?.compact === true && t6.alarmTile?.height === 56],
    ['the lock card shows its state word and its Open door button', !!la6.lock?.state && la6.lock?.buttons?.includes('Open door')],
    ['the alarm card shows its state word and the arm mode buttons', !!la6.alarm?.state && (la6.alarm?.buttons?.length ?? 0) >= 2],
    ['the lock card and alarm card editors open with their own element, no error card', [['lock', 'liquid-home-lock-card-editor'], ['alarm', 'liquid-home-alarm-card-editor']].every(([n, tag]) => ed(n)?.liquidHomeEditorElement === tag && !ed(n)?.errorCard && ed(n)?.newConsoleOrPageErrors === 0)],
    ['the compact tile editor opens with the tile editor, no error card', ed('tile-compact')?.liquidHomeEditorElement === 'liquid-home-tile-editor' && !ed('tile-compact')?.errorCard && ed('tile-compact')?.newConsoleOrPageErrors === 0],
  ].map(([name, ok]) => ({ name, ok: !!ok }));
  // 0.7: the number and select tiles, the new badges, one write per gesture, every editor, and the picker path of the pass.
  const c7 = report.cards07 ?? {};
  const badge = (entity, pred = () => true) => (c7.badges ?? []).find((b) => b.entity === entity && pred(b));
  const newEditors = ['tile-number', 'tile-number-slider', 'tile-select', 'tile-input-select', 'badge-select', 'badge-number', 'badge-person', 'badge-vacuum', 'badge-generic', 'badge-name-only'];
  const everyEditor = ['light', 'tile', 'room', 'cover', 'fan', 'media', 'sensor', 'device', 'lock', 'alarm', 'tile-compact', 'badge', ...newEditors];
  const editorOk = (n) => ed(n)?.dialogOpened === true && !!ed(n)?.liquidHomeEditorElement && !ed(n)?.errorCard && ed(n)?.newConsoleOrPageErrors === 0;
  const withPickers = everyEditor.filter((n) => (ed(n)?.pickers?.pickers ?? 0) > 0);
  report.checks07 = [
    ['the number tile shows its value with the unit and two steps named Increase and Decrease', new RegExp(`^${mode === 'ha' ? 22 : 27} °C$`).test(c7.number?.readout ?? '') && c7.number?.steps === 2 && /^Increase /.test(c7.number?.increase ?? '')],
    ['the input_number slider tile is a slider from 15 to 25 at 19.5 with the unit in its value text', c7.slider?.min === '15' && c7.slider?.max === '25' && c7.slider?.now === '19.5' && /°C/.test(c7.slider?.text ?? '')],
    ['the select tile and the input_select tile show their option in a menu chip', c7.select?.haspopup === 'menu' && !!c7.select?.chip && !!c7.inputSelect?.chip],
    ['the select, input_select, number, person, vacuum and date badges render with a label', [SELECT, HELPERS.program, NUMBERS.temp, PERSON, VACUUM, DATE].every((id) => !!badge(id)?.label)],
    ['the select badge is a menu button and the name-only sensor badge is labelled with its name alone', badge(SELECT)?.haspopup === 'menu' && badge(SENSORS.temperature, (b) => !/:/.test(b.label ?? ''))?.label === 'Outside Temperature'],
    [`five taps on Increase reached HA as one write (22 to 27, nothing in between)${report.numberWrite?.timedOut ? ' [history did not reach 2 states in 10 s]' : ''}`, mode !== 'ha' || JSON.stringify((report.numberWrite?.states ?? []).map(Number)) === JSON.stringify([22, 27])],
    [`the select list opens labelled, with one checked row, and one pick reached HA as one change${report.selectWrite?.timedOut ? ' [history did not reach 2 states in 10 s]' : ''}`, mode !== 'ha' || (report.selectList?.rows === 3 && report.selectList?.checked === 1 && /Speed/.test(report.selectList?.label ?? '') && report.selectWrite?.states?.length === 2 && report.selectWrite.states[0] !== report.selectWrite.states[1] && report.selectWrite.states[1] === report.selectWrite.current)],
    ['every editor (light, tile, room, cover, fan, media, sensor, device, lock, alarm, compact tile, badge and the 0.7 tiles and badges) opens with its own element, no error card, no console error', everyEditor.every(editorOk)],
    ['the editors with a picker draw the path of the pass: HA selectors in the HA pass, core combobox in the fallback pass', withPickers.length >= 8 && withPickers.every((n) => (mode === 'ha' ? ed(n).pickers.ha >= 1 : ed(n).pickers.ha === 0 && ed(n).pickers.fallback >= 1))],
    ['Escape inside HA\'s edit dialog closes only the picker panel, focus stays on the field, the second Escape closes the dialog exactly as it does from a plain field (HA stops keydown at its edit dialog)', mode !== 'fallback' || (report.escapeInDialog?.fieldFound === true && report.escapeInDialog?.expandedAfterClick === 'true' && report.escapeInDialog?.rowsShown > 0 && report.escapeInDialog?.expandedAfterEscape === 'false' && report.escapeInDialog?.dialogOpenAfterFirstEscape === true && report.escapeInDialog?.focusOnField === true && (report.escapeInDialog?.dialogOpenAfterSecondEscape === false || (report.escapeInDialog?.controlFieldFound === true && report.escapeInDialog?.dialogOpenAfterControlEscape === true)))],
  ].map(([name, ok]) => ({ name, ok: !!ok }));
  report.checks05 = [
    ['hass.connection is there with subscribeMessage, sendMessagePromise and addEventListener', h.connection === true && h.subscribeMessage === 'function' && h.sendMessagePromise === 'function' && h.addEventListener === 'function'],
    ['the connection is the js-websocket 9.4.0 one (no _waitForSocket, which arrived in 9.9.0)', h.waitForSocket === 'undefined'],
    ['the history integration is loaded (config.components)', h.componentsHaveHistory === true],
    ['no device of the registry carries parent_device_id', h.devices > 0 && h.devicesWithParentDeviceId === 0],
    ['hass.formatEntityStateToParts is absent and formatEntityState is there', h.formatEntityStateToParts === 'undefined' && h.formatEntityState === 'function'],
    ['the sensor card shows a value, a unit and a sparkline with a label', !!sc.readout && !!sc.unit && /(last 24 hours|since .*constant at|from .* to )/.test(sc.label ?? '') && sc.pathLength > 0],
    ['a keyboard step on the sparkline fills the live region and the subline with the time, min and max', /\d/.test(report.sensorCardScrub?.live ?? '') && /min .*max /.test(report.sensorCardScrub?.sub ?? '')],
    ['the binary sensor card shows a value and no sparkline', !!report.binarySensorCard?.readout && report.binarySensorCard?.sparkline === false],
    ['the device card shows its name, sections, rows and no child panel', dc.title === DEVICE_NAME && dc.sections?.length > 0 && dc.rows > 0 && dc.childPanels === 0],
    ['the sensor tile draws a sparkline', report.sensorTile?.sparkline === true],
    ['the sensor and device card editors open with their own element', ['sensor', 'device'].every((n) => report.editors.find((e) => e.card === n)?.liquidHomeEditorElement === `liquid-home-${n === 'sensor' ? 'sensor-card' : 'device-card'}-editor` && !report.editors.find((e) => e.card === n)?.errorCard)],
    ['the sensor card editor lists the two threshold rules', report.editors.find((e) => e.card === 'sensor')?.thresholdRules === 2],
    ['no Liquid Home console or page error', report.liquidHomeProblems.length === 0],
  ].map(([name, ok]) => ({ name, ok: !!ok }));
  const base = process.env.LH_HA_REPORT || join(DIR, 'report.json');
  const out = mode === 'ha' ? base : base.replace(/(\.json)?$/, '-fallback.json');
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
  log(`report: ${out}`);
  console.log(JSON.stringify({ cards: report.cards, editors: report.editors, ha05: report.ha05, sensorCard: report.sensorCard, sensorCardScrub: report.sensorCardScrub, binarySensorCard: report.binarySensorCard, deviceCard: report.deviceCard, sensorTile: report.sensorTile, checks05: report.checks05, tiles06: report.tiles06, lockAlarm06: report.lockAlarm06, checks06: report.checks06, checks07: report.checks07, pickerPath: mode, cards07: report.cards07, numberWrite: report.numberWrite, selectList: report.selectList, selectWrite: report.selectWrite, escapeInDialog: report.escapeInDialog, pickersByEditor: Object.fromEntries(report.editors.filter((e) => e.pickers).map((e) => [e.card, e.pickers.error ?? `${e.pickers.pickers} (ha ${e.pickers.ha}, fallback ${e.pickers.fallback}, other ${e.pickers.other})`])), liquidHomeProblems: report.liquidHomeProblems.length, otherConsoleProblems: report.consoleProblems.length - report.liquidHomeProblems.length, editorSetupError: report.editorSetupError, ha05Error: report.ha05Error }, null, 1));
  const missing = Object.values(report.cards).some((c) => !c.rendered);
  if (missing || report.liquidHomeProblems.length || report.checks05.some((c) => !c.ok) || report.checks06.some((c) => !c.ok) || report.checks07.some((c) => !c.ok)) process.exitCode = 1;
}

function down() {
  if (containerExists()) {
    docker(['rm', '-f', NAME]);
    log('container removed');
  }
  if (existsSync(DIR)) {
    // Files written by the container are owned by root: remove them from inside a container, then the directory.
    docker(['run', '--rm', '--entrypoint', 'sh', '-v', `${DIR}:/c`, IMAGE, '-c', 'rm -rf /c/* /c/.[!.]* 2>/dev/null; true']);
    spawnSync('rm', ['-rf', DIR]);
    log(`config dir ${existsSync(DIR) ? 'COULD NOT BE REMOVED: ' : 'removed: '}${DIR}`);
  }
}

const command = process.argv[2];
try {
  if (command === 'up') await up();
  else if (command === 'onboard') await onboard();
  else if (command === 'run') {
    // Both picker paths: with HA's ha-selector, then with it hidden from the pickers.
    await run('ha');
    await run('fallback');
  }
  else if (command === 'down') down();
  else if (command === 'all') {
    try {
      await up();
      await onboard();
      await run('ha');
      await run('fallback');
    } finally {
      if (!process.env.LH_HA_KEEP) down();
    }
  } else {
    console.error('Usage: node scripts/e2e/ha-2025-1.mjs <up | onboard | run | down | all>');
    process.exitCode = 2;
  }
} catch (err) {
  console.error(`[ha-2025.1] ${process.env.LH_HA_DEBUG ? err.stack : err.message}`);
  process.exitCode = 1;
}
