#!/usr/bin/env node
/**
 * Minimum-version smoke test (plan P18, 2.12 and 2.13, local only): a throwaway Home Assistant 2025.1.4 container with the
 * demo integration and the Liquid Home bundle, a Playwright check that the cards render (light, cover, fan, media, tile,
 * room, badge and, since 0.5, the sensor card for a sensor and a binary sensor, the device card, a sensor tile and a sensor
 * badge; since 0.6 the tile at both sizes, the lock card and the alarm card with their editors and the lock and alarm tiles) and a check that the HA card editor opens for each of them (the media, sensor and device card editors included),
 * with no Liquid Home console error. The 0.5 part also reads what HA 2025.1 gives the cards: `hass.connection` (the js-websocket
 * 9.4.0 connection of that frontend), no `parent_device_id` in the device registry, no `formatEntityStateToParts`. Demo lights, covers, fans and media players (modern template lights do not exist in 2025.1). The container
 * is created with --pull=never from the local image (by digest) and always removed by `down` (`all` does it in a finally).
 *
 * Usage: node scripts/e2e/ha-2025-1.mjs <up | onboard | run | down | all>
 *   up       write the config dir, start the container on 127.0.0.1:8125 and wait until HA answers
 *   onboard  create a throwaway local user through the onboarding REST API, install the resource and the dashboard
 *   run      open the dashboard in Chromium, check the four cards and the four editors, write the report
 *   down     stop and remove the container and the config dir
 *   all      up, onboard, run, and always down
 *
 * Environment: LH_HA_DIR (config dir, default <tmpdir>/lh-ha-2025.1; holds the throwaway credentials in .e2e-user.json,
 * never printed), LH_HA_PORT (default 8125), LH_HA_REPORT (report file, default <config dir>/report.json, copy it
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
  writeFileSync(join(DIR, 'configuration.yaml'), 'default_config:\ndemo:\nlogger:\n  default: warning\n');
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
    if ([...Object.values(MEDIA), ...Object.values(SENSORS), ...Object.values(BINARY), ...Object.values(LOCKS), ALARM].every((id) => ids.has(id))) break;
    await sleep(2000);
  }
  const missing = [...Object.values(MEDIA), ...Object.values(SENSORS), ...Object.values(BINARY), ...Object.values(LOCKS), ALARM].filter((id) => !ids.has(id));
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

async function run() {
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
  const page = await context.newPage();
  const events = [];
  const mark = (phase) => (events.push({ phase }), phase);
  let phase = mark('load');
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && events.push({ phase, kind: m.type(), text: m.text().slice(0, 300), url: m.location().url }));
  page.on('pageerror', (e) => events.push({ phase, kind: 'pageerror', text: `${e.name}: ${e.message}`.slice(0, 300), stack: (e.stack || '').split('\n').slice(0, 3).join(' | ') }));

  const report = { ha: '2025.1.4', frontend: pip ? pip[1] : 'unknown', cards: {}, editors: {} };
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
        await page.screenshot({ path: join(SHOTS, `editor-${name}.png`) });
        outcome = await page.evaluate(`(() => { const f = ${deepFind}; const editorTag = ['liquid-home-light-card-editor','liquid-home-tile-editor','liquid-home-room-editor','liquid-home-badge-editor','liquid-home-cover-card-editor','liquid-home-fan-card-editor','liquid-home-media-card-editor','liquid-home-sensor-card-editor','liquid-home-device-card-editor','liquid-home-lock-card-editor','liquid-home-alarm-card-editor'].find((t) => f(t)); const ed = editorTag && f(editorTag); const rules = ed?.shadowRoot ? ed.shadowRoot.querySelectorAll('[data-rule]').length : null; const yaml = !!f('ha-code-editor'); const err = f('hui-card-editor-error') || f('hui-error-card'); return { dialogOpened: true, liquidHomeEditorElement: editorTag || null, yamlEditorShown: yaml, errorCard: !!err, thresholdRules: rules }; })()`);
      } catch (err) {
        outcome = { dialogOpened: false, error: String(err.message).split('\n')[0] };
      }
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
    // 0.6: the compact tile (the tile editor with size, controls and the action editors), edited from card 14 (the host is the first tile with a slider).
    await edit('tile-compact', `(() => { const host = (${deepFindAll})('liquid-home-tile').find((t) => t._config?.size === 'compact' && t._config?.entity === 'light.kitchen_lights'); host.dispatchEvent(new CustomEvent('ll-edit-card', { bubbles: true, composed: true, detail: { path: [0, 14] } })); })()`);
    await edit('badge', `(() => { const host = (${deepFind})('liquid-home-badge'); host.dispatchEvent(new CustomEvent('ll-edit-badge', { bubbles: true, composed: true, detail: { path: [0, 0] } })); })()`);
  } catch (err) {
    report.editorSetupError = String(err.message).split('\n')[0];
  }
  report.editors = editors;
  await browser.close();

  const liquid = (e) => /liquid-home/i.test(`${e.url ?? ''} ${e.text ?? ''} ${e.stack ?? ''}`);
  report.consoleProblems = events.filter((e) => e.kind);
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
  const out = process.env.LH_HA_REPORT || join(DIR, 'report.json');
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
  log(`report: ${out}`);
  console.log(JSON.stringify({ cards: report.cards, editors: report.editors, ha05: report.ha05, sensorCard: report.sensorCard, sensorCardScrub: report.sensorCardScrub, binarySensorCard: report.binarySensorCard, deviceCard: report.deviceCard, sensorTile: report.sensorTile, checks05: report.checks05, tiles06: report.tiles06, lockAlarm06: report.lockAlarm06, checks06: report.checks06, liquidHomeProblems: report.liquidHomeProblems.length, otherConsoleProblems: report.consoleProblems.length - report.liquidHomeProblems.length, editorSetupError: report.editorSetupError, ha05Error: report.ha05Error }, null, 1));
  const missing = Object.values(report.cards).some((c) => !c.rendered);
  if (missing || report.liquidHomeProblems.length || report.checks05.some((c) => !c.ok) || report.checks06.some((c) => !c.ok)) process.exitCode = 1;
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
  else if (command === 'run') await run();
  else if (command === 'down') down();
  else if (command === 'all') {
    try {
      await up();
      await onboard();
      await run();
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
