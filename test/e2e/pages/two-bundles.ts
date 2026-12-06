import type { HomeAssistant } from '@decibel95/liquid-core';
import { createPageHass, loadBundle } from './fake-hass';
import { makeSensorsHass } from './sensor-hass';

/**
 * Loads liquid-climate.js and liquid-home.js on one page in the order given by ?order=:
 * lc-first, lh-first (one after the other), or parallel (both at once, the order Home Assistant may use).
 * Then mounts one card of each product (and one badge of each) with a fake hass, plus (0.5) a Liquid Home sensor card and
 * device card over the scriptable history connection of sensor-hass.ts. window.__twoBundles reports the outcome.
 */
type El = HTMLElement & { hass?: unknown; setConfig(c: unknown): void };
const w = window as unknown as { __twoBundles: { done: boolean; error?: string } };
w.__twoBundles = { done: false };

const order = new URLSearchParams(location.search).get('order') ?? 'lc-first';
const hassBox = createPageHass();
// The sensor and device fixtures and their history connection, merged into the page hass (one object per publish).
const sensors = makeSensorsHass({ glass: 'dark' }).hass;
// 0.6: a lock and an alarm panel for the lock and alarm cards (test states, no code involved).
const stamp = '2026-11-18T12:00:00+00:00';
const extra = (id: string, state: string, attributes: Record<string, unknown>) => ({ entity_id: id, state, attributes, last_changed: stamp, last_updated: stamp, context: { id, parent_id: null, user_id: null } });
const LOCK_ID = 'lock.e2e_door';
const ALARM_ID = 'alarm_control_panel.e2e_panel';
const secure = {
  [LOCK_ID]: extra(LOCK_ID, 'locked', { friendly_name: 'Front Door', supported_features: 1 }),
  [ALARM_ID]: extra(ALARM_ID, 'disarmed', { friendly_name: 'Security', supported_features: 63, code_format: 'number', code_arm_required: true }),
};
// 0.7: a number and a select for the number and select tiles (neutral names).
const NUMBER_ID = 'number.lh_fixture_setpoint';
const SELECT_ID = 'select.lh_fixture_speed';
Object.assign(secure, {
  [NUMBER_ID]: extra(NUMBER_ID, '21.5', { friendly_name: 'Setpoint', min: 5, max: 30, step: 0.5, unit_of_measurement: '°C', mode: 'box' }),
  [SELECT_ID]: extra(SELECT_ID, 'medium', { friendly_name: 'Speed', options: ['low', 'medium', 'high'] }),
});
const decorated = new WeakMap<object, HomeAssistant>();
const withSensors = (h: HomeAssistant): HomeAssistant => {
  let out = decorated.get(h);
  if (!out) {
    out = {
      ...h,
      states: { ...h.states, ...sensors.states, ...secure },
      callWS: async () => ({ options: {} }),
      entities: { ...h.entities, ...sensors.entities },
      devices: { ...h.devices, ...sensors.devices },
      areas: { ...h.areas, ...sensors.areas },
      connection: sensors.connection,
      formatEntityState: sensors.formatEntityState,
      config: { ...h.config, ...sensors.config, unit_system: h.config?.unit_system ?? sensors.config.unit_system },
      locale: { ...h.locale, ...sensors.locale },
    } as HomeAssistant;
    decorated.set(h, out);
  }
  return out;
};

function mount(tag: string, config: Record<string, unknown>, parent: HTMLElement, id: string): El {
  const el = document.createElement(tag) as El;
  el.id = id;
  el.setConfig({ type: `custom:${tag}`, ...config });
  el.hass = withSensors(hassBox.current());
  parent.append(el);
  return el;
}

try {
  if (order === 'lh-first') {
    await loadBundle('liquid-home');
    await loadBundle('liquid-climate');
  } else if (order === 'parallel') {
    await Promise.all([loadBundle('liquid-climate'), loadBundle('liquid-home')]);
  } else {
    await loadBundle('liquid-climate');
    await loadBundle('liquid-home');
  }

  const root = document.getElementById('root')!;
  const els: El[] = [
    mount('liquid-home-light-card', { entity: hassBox.ids.dimmed }, root, 'lh-card'),
    mount('liquid-climate-card', { entity: hassBox.climateIds[0] }, root, 'lc-card'),
  ];
  els.push(mount('liquid-home-cover-card', { entity: hassBox.coverId }, root, 'lh-cover'));
  els.push(mount('liquid-home-fan-card', { entity: hassBox.fanId }, root, 'lh-fan'));
  els.push(mount('liquid-home-media-card', { entity: hassBox.mediaId }, root, 'lh-media'));
  els.push(mount('liquid-home-sensor-card', { entity: 'sensor.lh_fixture_ramp' }, root, 'lh-sensor'));
  els.push(mount('liquid-home-device-card', { device: 'multisensor' }, root, 'lh-device'));
  els.push(mount('liquid-home-lock-card', { entity: LOCK_ID }, root, 'lh-lock'));
  els.push(mount('liquid-home-alarm-card', { entity: ALARM_ID }, root, 'lh-alarm'));
  els.push(mount('liquid-home-tile', { entity: LOCK_ID, size: 'compact' }, root, 'lh-lock-tile'));
  els.push(mount('liquid-home-tile', { entity: NUMBER_ID }, root, 'lh-number-tile'));
  els.push(mount('liquid-home-tile', { entity: SELECT_ID }, root, 'lh-select-tile'));
  const badges = document.createElement('div');
  badges.id = 'badges';
  root.append(badges);
  els.push(mount('liquid-home-badge', { entity: hassBox.ids.dimmed }, badges, 'lh-badge'));
  els.push(mount('liquid-home-badge', { entity: SELECT_ID }, badges, 'lh-select-badge'));
  els.push(mount('liquid-climate-badge', { entity: hassBox.climateIds[0] }, badges, 'lc-badge'));
  hassBox.subscribe((h) => els.forEach((e) => (e.hass = withSensors(h))));
  await Promise.all(els.map((e) => (e as unknown as { updateComplete?: Promise<unknown> }).updateComplete));
  w.__twoBundles.done = true;
} catch (err) {
  w.__twoBundles.error = String((err as Error)?.stack ?? err);
  w.__twoBundles.done = true;
  throw err;
}
