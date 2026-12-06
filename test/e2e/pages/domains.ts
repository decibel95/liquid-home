import type { HomeAssistant } from '@decibel95/liquid-core';
import { COVER_FIXTURES } from '../../covers/fixtures';
import { FAN_FIXTURES } from '../../fans/fixtures';
import { MEDIA_FIXTURES } from '../../cards/media/fixtures';
import { LIGHT_FIXTURES } from '../../fixtures/lights';
import { cardStates, fakeFormat } from '../../cards/sensor/fixtures';
import { loadBundle } from './fake-hass';

/**
 * The built bundle (dist/liquid-home.js, as HACS ships it) on a plain page with a fake hass of cover, fan and light
 * entities. Pieces, chosen with ?show= (comma separated):
 * - badges-ha: a long-name badge of each domain in a row with Home Assistant's rule `.badges > * { min-width: fit-content }`
 * - badges-plain: the same badges in a plain wrapping row
 * - history: a cover tile (cover.hall_window) and a fan badge (fan.living_room_fan), both opening the sheet
 * - media-history: a media tile and a media badge (media_player.lh_fixture_playing), both opening the sheet
 * - badges-media: the long-name media badges (fixture name, and a long `name` option) in the Home Assistant badge row
 * - tiles-media: the long-name media tile (long friendly name, title and artist) and a short one, in a column that fills the page
 * - room: a room card (list source) with a fan whose preset word is wider than its tile value
 * - badge-long-value: a fan badge whose preset (its value) is far wider than the row, in the Home Assistant badge row
 * - sensor-history (0.5): a sensor tile (sensor.lh_fixture_ramp, #hist-sensor-tile) and a binary sensor tile
 *   (binary_sensor.lh_fixture_moisture_wet, #hist-binary-tile), both opening the sheet with the sensor card
 * - badges-sensors (0.5): long-name sensor and binary sensor badges and a text sensor with a very long value, in the HA row
 * - tiles-sensors (0.5): the long-name sensor tile and the long text value tile, in a column that fills the page
 * - light-group: a light group (Living Room Lights, three members) as a tile that opens the sheet (#group-tile) and as a
 *   light card (#group-card), above a tall spacer so the page can scroll; plus a tile of a five-member group
 *   (#big-group-tile, two rows of chips, its third member switches only on and off)
 * - lock-sheet (0.6): a lock tile (#lock-tile) and an alarm tile (#alarm-tile), both opening the sheet with the lock and alarm card
 * - badges-icon-mix (0.7): an icon badge and the no-icon pills (a valve, a date) in three rows: Home Assistant's flex row, a row of inline hosts
 *   inside a block and a flex row of block wrappers (as hui-badge wraps a badge)
 * `?glass=dark|light`. Calls and `location-changed` events are recorded on window.__domains.
 */
const LONG = 'Upstairs Guest Bathroom Skylight Over The Bathtub Left Side Near The Window';
type El = HTMLElement & { hass?: HomeAssistant; setConfig(c: unknown): void };
const w = window as unknown as { __domains: { ready: boolean; calls: { domain: string; service: string; data: unknown }[]; locations: string[] } };
w.__domains = { ready: false, calls: [], locations: [] };
window.addEventListener('location-changed', () => w.__domains.locations.push(location.pathname + location.search));

const params = new URLSearchParams(location.search);
const glass = params.get('glass') === 'light' ? 'light' : 'dark';
const show = (params.get('show') ?? 'badges-ha').split(',');
if (glass === 'light') document.body.style.background = '#e7e9ee';

const states: Record<string, unknown> = {};
const add = (s: { entity_id: string }) => (states[s.entity_id] = s);
const cover = COVER_FIXTURES.hall();
add(cover);
const longCover = COVER_FIXTURES.longName();
add(longCover);
const fan = FAN_FIXTURES.off();
add(fan);
const longFan = FAN_FIXTURES.longName();
add(longFan);
const mediaPlaying = MEDIA_FIXTURES.playing();
add(mediaPlaying);
const mediaLong = MEDIA_FIXTURES.long_title();
add(mediaLong);
const light = {
  entity_id: 'light.long_light',
  state: 'on',
  attributes: { friendly_name: `${LONG} Lights`, supported_features: 0, supported_color_modes: ['brightness'], color_mode: 'brightness', brightness: 180 },
  last_changed: '',
  last_updated: '',
  context: { id: '', parent_id: null, user_id: null },
};
add(light);
// A fan with a preset word wider than a room tile value.
const presetFan = FAN_FIXTURES.presetAuto();
presetFan.entity_id = 'fan.preset_fan';
presetFan.attributes = { ...presetFan.attributes, friendly_name: 'Preset Fan', preset_mode: 'Extraordinarily long preset' };
add(presetFan);
// A fan whose preset word, the badge value, is far wider than a phone.
const longPresetFan = FAN_FIXTURES.presetAuto();
longPresetFan.entity_id = 'fan.long_preset_fan';
longPresetFan.attributes = { ...longPresetFan.attributes, friendly_name: 'Bedroom Fan', preset_mode: 'Night breeze with gentle oscillation and a slow sleep timer for the whole bedroom' };
add(longPresetFan);
// The sensor card fixtures (ramp, the moisture binary sensor, the long text sensor) and a sensor with a very long name.
const sensorStates = cardStates();
for (const c of sensorStates) add(c.stateObj);
add({
  entity_id: 'sensor.long_name_sensor',
  state: '21.5',
  attributes: { friendly_name: `${LONG} Temperature`, device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' },
  last_changed: new Date().toISOString(),
  last_updated: new Date().toISOString(),
} as { entity_id: string });
// The fixture light group and its three members (Ceiling Lights, Living Room RGBWW Lights, Entrance Color + White Lights).
for (const make of [LIGHT_FIXTURES.group, LIGHT_FIXTURES.colourTemp, LIGHT_FIXTURES.rgbww, LIGHT_FIXTURES.onOffOnly]) add(make());
const groupId = LIGHT_FIXTURES.group().entity_id;
for (const make of [LIGHT_FIXTURES.dimmed, LIGHT_FIXTURES.colourHs]) add(make());
const bigGroup = { ...LIGHT_FIXTURES.group(), entity_id: 'light.e2e_big_group' };
bigGroup.attributes = {
  ...bigGroup.attributes,
  friendly_name: 'Whole House',
  entity_id: ['light.ceiling_lights', 'light.living_room_rgbww_lights', 'light.entrance_color_white_lights', 'light.kitchen_lights_dimmed', 'light.kitchen_lights'],
};
add(bigGroup);

// 0.6: a lock and an alarm panel for the sheet (test states, no code involved).
const stamp = '2026-11-18T12:00:00+00:00';
add({ entity_id: 'lock.sheet_door', state: 'locked', attributes: { friendly_name: 'Front Door', supported_features: 1 }, last_changed: stamp, last_updated: stamp, context: { id: '', parent_id: null, user_id: null } } as { entity_id: string });
add({ entity_id: 'alarm_control_panel.sheet_panel', state: 'disarmed', attributes: { friendly_name: 'Security', supported_features: 63, code_format: 'number', code_arm_required: true }, last_changed: stamp, last_updated: stamp, context: { id: '', parent_id: null, user_id: null } } as { entity_id: string });

// 0.7: a valve and a date without an icon (the generic state badge draws the no-icon pill) and a sensor with one.
add({ entity_id: 'valve.lh_fixture_orchard', state: 'closed', attributes: { friendly_name: 'Orchard' }, last_changed: stamp, last_updated: stamp, context: { id: '', parent_id: null, user_id: null } } as { entity_id: string });
add({ entity_id: 'date.lh_fixture_date', state: '2026-12-06', attributes: { friendly_name: 'Date' }, last_changed: stamp, last_updated: stamp, context: { id: '', parent_id: null, user_id: null } } as { entity_id: string });

const hass = {
  states,
  callWS: async () => ({ options: {} }),
  entities: {},
  devices: {},
  areas: {},
  language: 'en',
  locale: { language: 'en', number_format: 'language', time_format: 'language' },
  themes: { darkMode: glass === 'dark' },
  config: { unit_system: { temperature: '°C' } },
  formatEntityState: fakeFormat({}),
  callService: async (domain: string, service: string, data: unknown) => {
    w.__domains.calls.push({ domain, service, data });
  },
} as unknown as HomeAssistant;

function mount(tag: string, config: Record<string, unknown>, parent: HTMLElement): El {
  const el = document.createElement(tag) as El;
  el.setConfig({ type: `custom:${tag}`, look: { glass }, ...config });
  el.hass = hass;
  parent.append(el);
  return el;
}

try {
  await loadBundle('liquid-home');
  const stage = document.getElementById('stage')!;
  for (const piece of show) {
    const holder = document.createElement('div');
    holder.id = piece;
    stage.append(holder);
    if (piece === 'badges-ha' || piece === 'badges-plain') {
      const row = document.createElement('div');
      row.className = `badges ${piece === 'badges-ha' ? 'ha' : 'plain'}`;
      holder.append(row);
      const items: [string, Record<string, unknown>][] = [
        [light.entity_id, {}],
        [longCover.entity_id, {}],
        [cover.entity_id, { name: `${LONG} Blind` }],
        [longFan.entity_id, {}],
        [fan.entity_id, { name: `${LONG} Ceiling Fan` }],
      ];
      for (const [entity, extra] of items) {
        const b = mount('liquid-home-badge', { entity, tap_action: 'sheet', ...extra }, row);
        b.dataset.entity = entity;
      }
    } else if (piece === 'badges-icon-mix') {
      for (const kind of ['ha', 'inline', 'wrapped']) {
        const row = document.createElement('div');
        row.className = `badges mix-${kind}`;
        holder.append(row);
        for (const entity of [light.entity_id, 'valve.lh_fixture_orchard', 'sensor.long_name_sensor', 'date.lh_fixture_date']) {
          const wrap = kind === 'wrapped' ? row.appendChild(document.createElement('div')) : row;
          const b = mount('liquid-home-badge', { entity }, wrap);
          b.dataset.entity = entity;
        }
      }
    } else if (piece === 'history') {
      mount('liquid-home-tile', { entity: cover.entity_id, tap_action: 'sheet' }, holder).id = 'hist-tile';
      const row = document.createElement('div');
      row.className = 'badges plain';
      holder.append(row);
      mount('liquid-home-badge', { entity: fan.entity_id, tap_action: 'sheet' }, row).id = 'hist-badge';
    } else if (piece === 'media-history') {
      mount('liquid-home-tile', { entity: mediaPlaying.entity_id, tap_action: 'sheet' }, holder).id = 'hist-media-tile';
      const row = document.createElement('div');
      row.className = 'badges plain';
      holder.append(row);
      mount('liquid-home-badge', { entity: mediaPlaying.entity_id, tap_action: 'sheet' }, row).id = 'hist-media-badge';
    } else if (piece === 'badges-media') {
      const row = document.createElement('div');
      row.className = 'badges ha';
      holder.append(row);
      for (const extra of [{}, { name: `${LONG} Speaker` }]) {
        const b = mount('liquid-home-badge', { entity: mediaLong.entity_id, tap_action: 'sheet', ...extra }, row);
        b.dataset.entity = mediaLong.entity_id;
      }
    } else if (piece === 'tiles-media') {
      mount('liquid-home-tile', { entity: mediaLong.entity_id, tap_action: 'sheet' }, holder).id = 'long-media-tile';
      mount('liquid-home-tile', { entity: mediaLong.entity_id, name: `${LONG} Speaker`, tap_action: 'sheet' }, holder).id = 'long-media-tile-named';
    } else if (piece === 'badge-long-value') {
      const row = document.createElement('div');
      row.className = 'badges ha';
      holder.append(row);
      mount('liquid-home-badge', { entity: longPresetFan.entity_id }, row).dataset.entity = longPresetFan.entity_id;
    } else if (piece === 'sensor-history') {
      mount('liquid-home-tile', { entity: 'sensor.lh_fixture_ramp', tap_action: 'sheet' }, holder).id = 'hist-sensor-tile';
      mount('liquid-home-tile', { entity: 'binary_sensor.lh_fixture_moisture_wet', tap_action: 'sheet' }, holder).id = 'hist-binary-tile';
    } else if (piece === 'lock-sheet') {
      mount('liquid-home-tile', { entity: 'lock.sheet_door', size: 'compact' }, holder).id = 'lock-tile';
      mount('liquid-home-tile', { entity: 'alarm_control_panel.sheet_panel', size: 'compact' }, holder).id = 'alarm-tile';
    } else if (piece === 'badges-sensors') {
      const row = document.createElement('div');
      row.className = 'badges ha';
      holder.append(row);
      const items: [string, Record<string, unknown>][] = [
        ['sensor.long_name_sensor', {}],
        ['sensor.long_name_sensor', { name: `${LONG} Sensor With A Name Option` }],
        ['sensor.lh_fixture_long_value', {}],
        ['binary_sensor.lh_fixture_moisture_wet', { name: `${LONG} Moisture` }],
      ];
      for (const [entity, extra] of items) {
        const b = mount('liquid-home-badge', { entity, ...extra }, row);
        b.dataset.entity = entity;
      }
    } else if (piece === 'tiles-sensors') {
      mount('liquid-home-tile', { entity: 'sensor.long_name_sensor' }, holder).id = 'long-sensor-tile';
      mount('liquid-home-tile', { entity: 'sensor.lh_fixture_long_value' }, holder).id = 'long-value-tile';
    } else if (piece === 'light-group') {
      mount('liquid-home-tile', { entity: groupId, tap_action: 'sheet' }, holder).id = 'group-tile';
      mount('liquid-home-light-card', { entity: groupId }, holder).id = 'group-card';
      mount('liquid-home-tile', { entity: bigGroup.entity_id, tap_action: 'sheet' }, holder).id = 'big-group-tile';
      const spacer = document.createElement('div');
      spacer.style.height = '2000px';
      holder.append(spacer);
    } else if (piece === 'room') {
      const el = mount('liquid-home-room', { title: 'Room', domains: ['light', 'cover', 'fan'], entities: [presetFan.entity_id, cover.entity_id] }, holder);
      el.id = 'room-card';
    }
  }
  await Promise.all([...stage.querySelectorAll<El & { updateComplete?: Promise<unknown> }>('*')].filter((e) => e.updateComplete).map((e) => e.updateComplete));
  w.__domains.ready = true;
} catch (err) {
  console.error(err);
  w.__domains.ready = true;
  throw err;
}
