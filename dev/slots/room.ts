import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import type { SlotMount } from './types';
import '../../src/cards/room';
import { createCoverSim } from '../../test/covers/sim';
import { applyFanCall, FAN_FIXTURES, type FanState } from '../../test/fans/fixtures';
import { applyMediaCall, MEDIA_FIXTURES } from '../../test/cards/media/fixtures';

/** The three layouts of the room card (the Liquid Climate cluster's container widths): wide, medium, narrow. */
const WIDTHS = [
  { key: 'wide', px: 780 },
  { key: 'medium', px: 560 },
  { key: 'narrow', px: 360 },
] as const;
/** The compact layout (1.0): a 384 px section, a half width column (six of twelve) and a phone width. */
const COMPACT_WIDTHS = [
  { key: 'section', px: 384 },
  { key: 'half', px: 184 },
  { key: 'phone', px: 320 },
] as const;
const GLASSES = ['dark', 'light'] as const;

const AREA = 'living_room';
const GROUP = 'light.lh_fixture_living_room_lights';

/**
 * The fake hass has no registries; the room card reads areas through them. DERIVED, as the test HA (plan 2.8): the
 * group's three members and the dimmed Kitchen Lights sit in the Living Room area, each through its own device (as the
 * test HA assigns devices); the unavailable Office light is assigned to the area directly, as an entity.
 */
export function withRegistry(hass: HomeAssistant, ids: Record<string, string>): HomeAssistant {
  const viaDevice = ['light.ceiling_lights', 'light.living_room_rgbww_lights', 'light.entrance_color_white_lights', ids.dimmed];
  const entities: HomeAssistant['entities'] = {};
  const devices: HomeAssistant['devices'] = {};
  for (const id of viaDevice) {
    const device = `dev_${id.slice('light.'.length)}`;
    devices[device] = { id: device, name: hass.states[id]?.attributes.friendly_name, area_id: AREA };
    entities[id] = { entity_id: id, device_id: device, platform: 'demo' };
  }
  entities[ids.unavailable] = { entity_id: ids.unavailable, platform: 'demo', area_id: AREA };
  return { ...hass, entities, devices, areas: { [AREA]: { area_id: AREA, name: 'Living Room' } } };
}

/** DERIVED, as the test HA Living Room (plan 2.11): covers through their device or the entity, fans as entities. */
const COVERS_VIA_DEVICE = ['cover.hall_window', 'cover.living_room_window'];
const DIRECT = ['cover.garage_door', 'fan.living_room_fan', 'fan.lh_fixture_onoff', 'fan.lh_fixture_ten'];

/** withRegistry plus the covers and fans of the mixed room: the Garage Door stands in for the test HA blind fixture. */
export function withMixedRegistry(hass: HomeAssistant, ids: Record<string, string>): HomeAssistant {
  const h = withRegistry(hass, ids);
  const entities = { ...h.entities };
  const devices = { ...h.devices };
  for (const id of COVERS_VIA_DEVICE) {
    const device = `dev_${id.slice('cover.'.length)}`;
    devices[device] = { id: device, area_id: AREA };
    entities[id] = { entity_id: id, device_id: device, platform: 'demo' };
  }
  for (const id of DIRECT) entities[id] = { entity_id: id, platform: 'demo', area_id: AREA };
  return { ...h, entities, devices };
}

/**
 * DERIVED media players of the canvas Room board (P3-CHO-22 to 25): the demo Kitchen player (playing, 100 %), the
 * Lounge room paused (the demo one plays) and an unavailable Walkman in the Living Room; for the media-only Kitchen room
 * the Walkman paused at 100 % (the paused fixture renamed), the demo Group (no title, no picture) and an unavailable
 * Bedroom. The demo players have no area on the test HA, so the Living Room ones get it here, through the entity.
 */
function mediaPlayers(): Record<string, HassEntity> {
  const out: Record<string, HassEntity> = {};
  const add = (s: HassEntity, patch: { id?: string; name?: string; state?: string } = {}) => {
    const id = patch.id ?? s.entity_id;
    out[id] = { ...s, entity_id: id, state: patch.state ?? s.state, attributes: { ...s.attributes, ...(patch.name ? { friendly_name: patch.name } : {}) } };
  };
  add(MEDIA_FIXTURES.kitchen());
  add(MEDIA_FIXTURES.lounge_room(), { state: 'paused' });
  add(MEDIA_FIXTURES.unavailable(), { id: 'media_player.walkman', name: 'Walkman' });
  add(MEDIA_FIXTURES.paused(), { id: 'media_player.walkman_paused', name: 'Walkman' });
  add(MEDIA_FIXTURES.group());
  add(MEDIA_FIXTURES.unavailable(), { id: 'media_player.bedroom', name: 'Bedroom' });
  return out;
}
const MEDIA_IN_AREA = ['media_player.kitchen', 'media_player.lounge_room', 'media_player.walkman'];
const KITCHEN_ROOM = ['media_player.kitchen', 'media_player.walkman_paused', 'media_player.group', 'media_player.bedroom'];

/**
 * DERIVED area sensors of the canvas Room board (plan 2.9, P4-CHO-19 A, P4-CHO-20): Outside Temperature and Outside
 * Humidity as if they were in the Living Room (the real ones are in no area), and the wet moisture fixture
 * binary_sensor.lh_fixture_moisture_wet ("Basement Floor Wet", on).
 */
export function withAreaSensors(hass: HomeAssistant): HomeAssistant {
  const st = (id: string, state: string, attributes: Record<string, unknown>) => ({ entity_id: id, state, attributes, last_changed: '', last_updated: '', context: {} }) as HassEntity;
  const states = {
    ...hass.states,
    'sensor.outside_temperature': st('sensor.outside_temperature', '15.6', { device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement', friendly_name: 'Outside Temperature' }),
    'sensor.outside_humidity': st('sensor.outside_humidity', '54', { device_class: 'humidity', unit_of_measurement: '%', state_class: 'measurement', friendly_name: 'Outside Humidity' }),
    'binary_sensor.lh_fixture_moisture_wet': st('binary_sensor.lh_fixture_moisture_wet', 'on', { device_class: 'moisture', friendly_name: 'Basement Floor Wet' }),
  };
  const entities = { ...hass.entities };
  for (const id of ['sensor.outside_temperature', 'sensor.outside_humidity', 'binary_sensor.lh_fixture_moisture_wet']) entities[id] = { entity_id: id, platform: 'demo', area_id: AREA };
  return {
    ...hass,
    states,
    entities,
    formatEntityState: (s: HassEntity) => (s.attributes.device_class === 'moisture' ? (s.state === 'on' ? 'Wet' : 'Dry') : s.state),
  } as HomeAssistant;
}

/**
 * DERIVED attention fixtures of the canvas Room board (P5-CHO-21 A): a jammed Front Door lock, an unlocked Back Door lock and
 * a triggered House alarm, all in the Living Room, on top of the area sensors (so the Basement Floor Wet chip leads the row).
 */
export function withAttention(hass: HomeAssistant): HomeAssistant {
  const base = withAreaSensors(hass);
  const st = (id: string, state: string, name: string) => ({ entity_id: id, state, attributes: { friendly_name: name }, last_changed: '', last_updated: '', context: {} }) as HassEntity;
  const add = { 'lock.front_door': st('lock.front_door', 'jammed', 'Front Door'), 'lock.back_door': st('lock.back_door', 'unlocked', 'Back Door'), 'alarm_control_panel.house': st('alarm_control_panel.house', 'triggered', 'House') };
  const entities = { ...base.entities };
  for (const id of Object.keys(add)) entities[id] = { entity_id: id, platform: 'demo', area_id: AREA };
  const word: Record<string, string> = { jammed: 'Jammed', unlocked: 'Unlocked', triggered: 'Triggered' };
  const format = base.formatEntityState;
  return { ...base, entities, states: { ...base.states, ...add }, formatEntityState: (s: HassEntity) => word[s.state] ?? format?.(s) ?? s.state } as HomeAssistant;
}

/**
 * Dev harness slot of the room card. Three configurations, each on dark and light glass at the three widths:
 * - CHO-12 (list): one member on (Ceiling Lights, 2631 K), one off (Living Room RGBWW), one unavailable (Office RGBW),
 *   with the derived group as power entity.
 * - Area: every light in the Living Room area (the group members, the dimmed Kitchen Lights, the unavailable Office
 *   light) with the group as power entity; Entrance is on/off-only.
 * - Mixed (0.3, P2-CHO-17 to 19): the same area with `domains: [light, cover, fan]`: the lights, Hall Window and Living
 *   Room Window (device area), the Garage Door and three fans (entity area). Covers run on the cover simulator (echo
 *   250 ms, motor 10 % per second), fans as HA's demo fan after 0.8 s; calls are logged.
 * - Media (0.4, P3-CHO-22 to 25): the mixed room with `domains: [light, cover, fan, media_player]` and the Living Room
 *   players of mediaPlayers(); Kitchen: a media-only room (`domains: [media_player]`, list source) without a power
 *   button. Media calls are logged and applied as a fake player after 0.8 s (test/cards/media/fixtures.ts).
 * - Sensors (0.5, plan 2.9): the area room with the derived area sensors: the temperature and humidity line under the
 *   title and one alert chip (Basement Floor Wet). The plain Area room above has no sensors: the 0.4 header.
 * - Attention (0.6, P5-CHO-21 A): the sensors room plus a jammed lock, an unlocked lock and a triggered alarm as chips.
 * - Compact (1.0, P7-CHO-20 A): `layout: compact`, one tile at 384, 184 (half width) and 320 px: with the sensors room (figures
 *   and the Basement Floor Wet alert, 120 high), the plain area room (lights only, 56 high), a list room with every light off
 *   (no sub line, untinted power) and a media-only room (no power). `navigation_path` shows the tap as a log line (hass-navigate).
 * `?room=mixed|media|kitchen|sensors|attention|compact|compact-plain|compact-off|compact-media` shows only that room, `?glass=dark|light` one glass (for screenshots).
 */
export const mount: SlotMount = ({ container, hass, ids, onHass, log }) => {
  const params = new URLSearchParams(location.search);
  const only = params.get('room');
  const glasses = GLASSES.filter((g) => !params.get('glass') || params.get('glass') === g);
  const sim = createCoverSim({ travelMs: 4000, onCall: (c) => log(`${new Date().toLocaleTimeString()}  ${c.domain}.${c.service} ${JSON.stringify(c.data)}`) });
  const fans: Record<string, FanState> = {};
  for (const make of [FAN_FIXTURES.off, FAN_FIXTURES.onoff, FAN_FIXTURES.ten]) {
    const f = make();
    fans[f.entity_id] = f;
  }
  const players = mediaPlayers();
  let base = hass;
  /** The mixed hass plus the media players (Living Room ones in the area registry); media calls go to their fakes. */
  const mediaHass = (): HomeAssistant => {
    const h = mixedHass();
    const entities = { ...h.entities };
    for (const id of MEDIA_IN_AREA) entities[id] = { entity_id: id, platform: 'demo', area_id: AREA };
    return {
      ...h,
      entities,
      states: { ...h.states, ...players },
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        if (domain !== 'media_player') return h.callService(domain, service, data);
        log(`${new Date().toLocaleTimeString()}  media_player.${service} ${JSON.stringify(data)}`);
        setTimeout(() => {
          const id = data.entity_id as string;
          if (players[id]) players[id] = applyMediaCall(players[id], service, data);
          publish();
        }, 800);
      },
    } as HomeAssistant;
  };
  /** The harness hass with the cover simulator's states and the fans on top; cover and fan calls go to their fakes. */
  const mixedHass = (): HomeAssistant =>
    ({
      ...withMixedRegistry(base, ids),
      states: { ...base.states, ...sim.hass.states, ...fans },
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        if (domain === 'cover') return sim.hass.callService(domain, service, data);
        if (domain !== 'fan') return base.callService(domain, service, data);
        log(`${new Date().toLocaleTimeString()}  fan.${service} ${JSON.stringify(data)}`);
        setTimeout(() => {
          const id = data.entity_id as string;
          if (fans[id]) fans[id] = applyFanCall(fans[id], service, data);
          publish();
        }, 800);
      },
    }) as HomeAssistant;

  const allConfigs = [
    {
      label: 'CHO-12: one on, one off, one unavailable (source list)',
      config: {
        type: 'custom:liquid-home-room',
        title: 'Living Room',
        power_entity: GROUP,
        entities: [ids.colourTemp, ids.off, ids.unavailable],
      },
    },
    {
      label: 'Area living_room with the group as power entity (source inferred: area)',
      config: { type: 'custom:liquid-home-room', area: AREA, power_entity: GROUP },
    },
    {
      key: 'mixed',
      label: 'Mixed: area living_room with domains light, cover and fan (0.3)',
      config: { type: 'custom:liquid-home-room', area: AREA, domains: ['light', 'cover', 'fan'] },
    },
    {
      key: 'media',
      label: 'Media: area living_room with domains light, cover, fan and media_player (0.4, P3-CHO-22 to 24)',
      config: { type: 'custom:liquid-home-room', area: AREA, domains: ['light', 'cover', 'fan', 'media_player'] },
    },
    {
      key: 'sensors',
      label: 'Sensors: area living_room with the sensor line and an alert chip (0.5, P4-CHO-19 A and 20)',
      config: { type: 'custom:liquid-home-room', area: AREA, power_entity: GROUP },
    },
    {
      key: 'attention',
      label: 'Attention: area living_room with the alert chip and the lock and alarm attention chips (0.6, P5-CHO-21 A)',
      config: { type: 'custom:liquid-home-room', area: AREA, power_entity: GROUP },
    },
    {
      key: 'compact',
      label: 'Compact: the sensors room as one tile, figures and one alert (1.0, P7-CHO-20 A)',
      config: { type: 'custom:liquid-home-room', area: AREA, power_entity: GROUP, layout: 'compact', navigation_path: '/lovelace/living-room' },
    },
    {
      key: 'compact-plain',
      label: 'Compact: lights only, no figures and no alert, 56 high (1.0)',
      config: { type: 'custom:liquid-home-room', area: AREA, power_entity: GROUP, layout: 'compact', show_sensors: false },
    },
    {
      key: 'compact-off',
      label: 'Compact: every light off, no sub line and an untinted power (1.0, P7-COL-10)',
      config: { type: 'custom:liquid-home-room', title: 'Office', layout: 'compact', entities: [ids.off] },
    },
    {
      key: 'compact-media',
      label: 'Compact: a room without lights has no power button (1.0)',
      config: { type: 'custom:liquid-home-room', title: 'Kitchen', domains: ['media_player'], entities: KITCHEN_ROOM, layout: 'compact' },
    },
    {
      key: 'kitchen',
      label: 'Kitchen: media players only, no power button (0.4, P3-CHO-25)',
      config: { type: 'custom:liquid-home-room', title: 'Kitchen', domains: ['media_player'], entities: KITCHEN_ROOM },
    },
  ];
  const configs = allConfigs.filter((c) => !only || ('key' in c && c.key === only));

  container.style.flexDirection = 'column';
  type Kind = 'plain' | 'mixed' | 'media' | 'sensors' | 'attention';
  const compactKey = (key?: string) => !!key && key.startsWith('compact');
  const cards: { card: HTMLElement; kind: Kind }[] = [];
  const hassFor = (kind: Kind) => (kind === 'media' ? mediaHass() : kind === 'mixed' ? mixedHass() : kind === 'sensors' ? withAreaSensors(withRegistry(base, ids)) : kind === 'attention' ? withAttention(withRegistry(base, ids)) : withRegistry(base, ids));
  for (const entry of configs) {
    const { label, config } = entry;
    const key = 'key' in entry ? entry.key : undefined;
    const kind: Kind = key === 'media' || key === 'kitchen' || key === 'compact-media' ? 'media' : key === 'sensors' || key === 'compact' ? 'sensors' : key === 'attention' ? 'attention' : key ? 'mixed' : 'plain';
    for (const glass of glasses) {
      const heading = document.createElement('p');
      heading.className = 'note';
      heading.textContent = `${label}, ${glass} glass`;
      container.append(heading);
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start';
      for (const w of compactKey(key) ? COMPACT_WIDTHS : WIDTHS) {
        const box = document.createElement('div');
        box.dataset.room = `${key ?? ('area' in config ? 'area' : 'list')}-${glass}-${w.key}`;
        box.style.cssText = `width:${w.px}px;max-width:100%`;
        const card = document.createElement('liquid-home-room') as HTMLElement & { setConfig(c: unknown): void; hass: HomeAssistant };
        card.setConfig({ ...config, look: { glass } });
        card.hass = hassFor(kind);
        box.append(card);
        row.append(box);
        cards.push({ card, kind });
      }
      container.append(row);
    }
  }
  function publish() {
    const by = { plain: withRegistry(base, ids), mixed: mixedHass(), media: mediaHass(), sensors: withAreaSensors(withRegistry(base, ids)), attention: withAttention(withRegistry(base, ids)) };
    for (const c of cards) (c.card as unknown as { hass: HomeAssistant }).hass = by[c.kind];
  }
  sim.onHass(() => publish());
  onHass((next) => {
    base = next;
    publish();
  });
};
