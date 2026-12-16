/**
 * Media staging page for the README and docs media (scripts/media). No harness chrome, English names,
 * fixed states from the derived light fixtures, HA's default light and dark theme variables.
 *
 * Query parameters: ?scene=<name>   ?theme=light|dark   ?lang=en|nl|de|fr|es|it   ?cursor=1 (visible pointer for recordings)
 * Window API for the scripts: __mediaReady (true once fonts and all cards have rendered) and
 * __media.pointer(visible) and __media.settle() (pause ambient motion).
 *
 * SCENES holds one entry per scene; the same names are listed in scripts/media/stills.mjs (and used by animations.mjs).
 */
import './media-focus';
import '../src/index';
import type { HassEntity } from '@decibel95/liquid-core';
import { createHarness, type Harness } from './harness';
import { CARD_TYPES, TAGS } from '../src/const';
import { withMixedRegistry } from './slots/room';
import { COVER_FIXTURES } from '../test/covers/fixtures';
import { FAN_FIXTURES, type FanState } from '../test/fans/fixtures';
import { applyMediaCall, COVER as MEDIA_COVER, MEDIA_FIXTURES } from '../test/cards/media/fixtures';
import { openEntitySheet } from '../src/cards/sheet/open';
import { cardStates, sensorCardHass } from '../test/cards/sensor/fixtures';
import type { FakeHistoryConnection } from '../test/cards/sensor/fake-connection';
import { DEVICES, deviceHass } from './media-device';
import { lockCells } from '../test/cards/lock/fixtures';
import { alarmCells } from '../test/cards/alarm/fixtures';
import { BOARD, formatState } from '../test/cards/tile/board06';
import { NS } from '../test/cards/tile/numsel';
import { climateWorld, FAN_CLUSTER, GARDEN_SCENE, NOW10, SCENES_10, withHome10 } from './media-10';

const params = new URLSearchParams(location.search);
const dark = params.get('theme') === 'dark';
const lang = params.get('lang') ?? 'en';
const scene = params.get('scene') ?? '';
/** Scenes that hold sensors: their hass carries the sensor states, formatter and history (test/cards/sensor/fixtures.ts). */
const SENSOR_SCENES = new Set(['sensor', 'tile', 'tile-compact', 'badge', 'room', 'hero', 'room-compact']);

// Stills show a playing player: freeze the clock, so the position and the time labels are the same in every run.
// The clip (live=1) keeps it running, so the bar advances as it does on a dashboard.
if (params.get('live') !== '1') {
  // The 1.0 scenes freeze it at a fixed afternoon (dev/media-10.ts), so the weather clock reads the same in every run.
  const fixed = SCENES_10.has(scene) ? NOW10 : Date.now();
  Date.now = () => fixed;
  if (SCENES_10.has(scene)) {
    // Also `new Date()` (the to-do card asks it for today), so today is the same day in every run.
    const Real = Date;
    class Frozen extends Real {
      constructor(...args: unknown[]) {
        if (args.length === 0) super(fixed);
        else super(...(args as [number]));
      }
      static override now() {
        return fixed;
      }
    }
    globalThis.Date = Frozen as unknown as DateConstructor;
  }
}

export interface SceneContext {
  stage: HTMLElement;
  harness: Harness;
}
export type Scene = (ctx: SceneContext) => void | Promise<void>;

/**
 * The Living Room Fan of the scenes: the derived features-63 fan (speed, oscillate, direction, presets) on at 67 %,
 * oscillating. DERIVED from the real demo fan fixture, as the dev harness slots do.
 */
const presetFan = (): FanState => {
  const f = FAN_FIXTURES.pct67();
  return { ...f, entity_id: 'fan.living_room_fan_media', attributes: { ...f.attributes, supported_features: 63, oscillating: true } };
};
const FAN = presetFan().entity_id;
const COVER = COVER_FIXTURES.living().entity_id;
const COVER_CLOSED = COVER_FIXTURES.hallClosed().entity_id;

/**
 * The media players of the scenes, DERIVED from the media fixtures (synthetic covers from dev/covers, never real
 * artwork). The Kitchen player: music playing at 60 %, 83 of 245 s, seek, Source and Sound mode lists.
 */
const kitchenPlayer = (): HassEntity => {
  const f = MEDIA_FIXTURES.seek_live();
  return {
    ...f,
    entity_id: 'media_player.kitchen_media',
    attributes: {
      ...f.attributes,
      friendly_name: 'Kitchen',
      supported_features: 21439 | 2048 | 65536,
      volume_level: 0.6,
      source: 'Spotify',
      source_list: ['Spotify', 'Radio', 'Line in'],
      sound_mode: 'Music',
      sound_mode_list: ['Music', 'Movie', 'Night'],
      entity_picture: MEDIA_COVER.saturated,
    },
  };
};
const PLAYERS = (): Record<string, HassEntity> => {
  const out: Record<string, HassEntity> = {};
  const add = (s: HassEntity, id: string, name: string, state = s.state) => {
    out[id] = { ...s, entity_id: id, state, attributes: { ...s.attributes, friendly_name: name } };
  };
  add(kitchenPlayer(), 'media_player.kitchen_media', 'Kitchen');
  add(MEDIA_FIXTURES.paused(), 'media_player.living_room_media', 'Living Room');
  add(MEDIA_FIXTURES.off(), 'media_player.bedroom_media', 'Bedroom');
  return out;
};
const players = PLAYERS();
/** Cards to refresh when a fake player changes (the clip: a seek is applied after 250 ms, as HA answers). */
const refreshers = new Set<() => void>();
const KITCHEN = kitchenPlayer().entity_id;
const LIVING = 'media_player.living_room_media';
const BEDROOM = 'media_player.bedroom_media';

/** The sensors of the scenes (gate 1 Fixture data): a threshold sensor in the warn band, a low battery, a ramp, a wet floor. */
const SENSORS = { ramp: 'sensor.lh_fixture_ramp', threshold: 'sensor.lh_fixture_threshold', battery: 'sensor.outside_temperature_battery', wet: 'binary_sensor.lh_fixture_moisture_wet' };
/** The example rules of the docs: `below 19 cool`, `above 22 warn`. */
const RULES = [
  { below: 19, colour: 'cool' },
  { above: 22, colour: 'warn' },
];
/** The sensors that sit in the Living Room area (the line and the alert chip of the room card). */
const AREA_SENSORS = ['sensor.outside_temperature', 'sensor.outside_humidity', SENSORS.wet];
const sensorCases = cardStates();
let sensorConnection: FakeHistoryConnection | undefined;

/** The light harness hass plus the cover and fan fixtures the scenes show (service calls on them are ignored). */
function withDomains(h: Harness['hass']): Harness['hass'] {
  const states = { ...h.states };
  for (const make of Object.values(COVER_FIXTURES)) {
    const c = make();
    states[c.entity_id] = c;
  }
  for (const make of Object.values(FAN_FIXTURES)) {
    const f = make();
    states[f.entity_id] = f as never;
  }
  states[FAN] = presetFan() as never;
  Object.assign(states, players);
  const callService = async (domain: string, service: string, data: Record<string, unknown> = {}) => {
    if (domain !== 'media_player') return h.callService(domain, service, data);
    setTimeout(() => {
      const id = data.entity_id as string;
      if (players[id]) players[id] = applyMediaCall(players[id], service, data);
      for (const refresh of refreshers) refresh();
    }, 250);
  };
  const out = { ...h, states, callService };
  if (!SENSOR_SCENES.has(scene)) return out;
  // The sensors come with one fake history connection, kept for the whole page (the clip scrubs a line it already drew).
  const withSensors = sensorCardHass(sensorCases, out, sensorConnection);
  sensorConnection = withSensors.connection;
  return withSensors.hass as unknown as Harness['hass'];
}

/** The Kitchen and Living Room players sit in the Living Room area, through the entity (the demo players have no area). */
function withMediaArea(h: Harness['hass']): Harness['hass'] {
  const entities = { ...h.entities };
  for (const id of [KITCHEN, LIVING, ...(SENSOR_SCENES.has(scene) ? AREA_SENSORS : [])]) entities[id] = { ...(entities[id] ?? { entity_id: id, platform: 'demo' }), area_id: 'living_room' };
  return { ...h, entities };
}

/**
 * The lock, alarm and toggle fixtures of the 0.6 scenes (fake states only: the panels carry `code_format`, no code exists
 * anywhere). `copies` gives a fixture a second entity (a card in its resting state next to one with an open keypad).
 * Words of those domains come from the board formatter; sensors keep the formatter of the sensor fixtures.
 */
function withHome06(h: Harness['hass']): Harness['hass'] {
  const states = { ...h.states };
  for (const make of Object.values(BOARD)) {
    const e = make();
    states[e.entity_id] = e;
  }
  for (const c of [...lockCells(), ...alarmCells()]) states[`${c.stateObj.entity_id}`] = c.stateObj;
  for (const [i, c] of alarmCells().entries()) states[`alarm_control_panel.lh_scene_${i}`] = { ...c.stateObj, entity_id: `alarm_control_panel.lh_scene_${i}` };
  const previous = (h as { formatEntityState?: (s: HassEntity) => string }).formatEntityState;
  const formatEntityState = (s: HassEntity) => (/^(sensor|binary_sensor)\./.test(s.entity_id) && previous ? previous(s) : formatState(s));
  return { ...h, states, formatEntityState, callWS: async () => ({ options: {} }) } as unknown as Harness['hass'];
}
const home06 = (h: Harness['hass']) => withHome06(withDomains(h));

/** A neutral grey avatar for the person fixtures: a generated picture, no photo of anyone. */
const AVATAR =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#9aa5b4"/><circle cx="32" cy="25" r="11" fill="#e5e9ef"/><path d="M10 64c2-16 12-24 22-24s20 8 22 24z" fill="#e5e9ef"/></svg>',
  );
const stamp = (id: string, state: string, attributes: Record<string, unknown>): HassEntity =>
  ({ entity_id: id, state, attributes, last_changed: '2026-12-05T10:00:00Z', last_updated: '2026-12-05T10:00:00Z', context: { id, parent_id: null, user_id: null } }) as unknown as HassEntity;
/** The 0.7 fixtures: neutral names (lh_fixture_*) for people, vacuums, a generic entity, numbers and selects. */
const FIXTURES_07: Record<string, () => HassEntity> = {
  home: () => stamp('person.lh_fixture_person', 'home', { friendly_name: 'Person fixture', entity_picture: AVATAR }),
  away: () => stamp('person.lh_fixture_away', 'not_home', { friendly_name: 'Person away' }),
  cleaning: () => stamp('vacuum.lh_fixture_cleaning', 'cleaning', { friendly_name: 'Vacuum fixture' }),
  error: () => stamp('vacuum.lh_fixture_error', 'error', { friendly_name: 'Vacuum stuck' }),
  heater: () => stamp('climate.lh_fixture_heater', 'heat', { friendly_name: 'Heater fixture' }),
  timer: () => stamp('timer.lh_fixture_timer', 'idle', { friendly_name: 'Kitchen timer' }),
  ...NS,
};
const WORDS_07: Record<string, string> = { home: 'Home', not_home: 'Away', cleaning: 'Cleaning', error: 'Error', heat: 'Heat', idle: 'Idle', unavailable: 'Unavailable', unknown: 'Unknown', light_speed: 'Light speed', ridiculous_speed: 'Ridiculous speed', ludicrous_speed: 'Ludicrous speed' };
function withHome07(h: Harness['hass']): Harness['hass'] {
  const base = home06(h) as unknown as Record<string, unknown> & { states: Record<string, HassEntity> };
  const states = { ...base.states };
  for (const make of Object.values(FIXTURES_07)) {
    const e = make();
    states[e.entity_id] = e;
  }
  const previous = base.formatEntityState as (s: HassEntity, state?: string) => string;
  const formatEntityState = (s: HassEntity, state?: string) => (/^(person|vacuum|climate|timer|select|input_select|number|input_number)\./.test(s.entity_id) ? (WORDS_07[state ?? s.state] ?? state ?? s.state) : previous(s, state));
  return { ...base, states, formatEntityState } as unknown as Harness['hass'];
}
const home07 = (h: Harness['hass']) => withHome07(h);

/** Select a member of the room card by the name on its tile, as a tap does. */
async function selectMember(room: CardEl, name: string): Promise<void> {
  await customElements.whenDefined(TAGS.room);
  await (room as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  const tiles = [...(room.shadowRoot?.querySelectorAll<HTMLElement>('button.room') ?? [])];
  const tile = tiles.find((b) => (b.getAttribute('aria-label') ?? '').startsWith(`${name}, `));
  if (!tile) throw new Error(`No room tile named ${name}`);
  tile.click();
  await (room as unknown as { updateComplete: Promise<unknown> }).updateComplete;
}

type CardEl = HTMLElement & { hass?: unknown; setConfig(c: unknown): void };

/** A card element with its config and the harness hass, glass forced to the theme of the page (the fake hass has no dark mode). */
function card(ctx: SceneContext, tag: string, config: Record<string, unknown>, withAreas = false, build?: (h: Harness['hass']) => Harness['hass']): CardEl {
  const el = document.createElement(tag) as CardEl;
  el.setConfig({ ...config, look: { glass: dark ? 'dark' : 'light', ...(config.look as object | undefined) } });
  const make = (h: Harness['hass']) => build?.(h) ?? (withAreas ? withMediaArea(withMixedRegistry(withDomains(h), ctx.harness.ids)) : withDomains(h));
  el.hass = make(ctx.harness.hass);
  ctx.harness.onHass((h) => (el.hass = make(h)));
  refreshers.add(() => (el.hass = make(ctx.harness.hass)));
  return el;
}

const box = (cls: string, width?: number): HTMLElement => {
  const d = document.createElement('div');
  d.className = cls;
  if (width) d.style.width = `${width}px`;
  return d;
};

/** Scene name to builder. Each scene is one card (or one group of its variants) on the themed page. */
const SCENES: Record<string, Scene> = {
  // The light card: Kitchen Lights, dimmed, colour mode available.
  light(ctx) {
    const pad = box('pad', 444 + 88);
    pad.append(card(ctx, TAGS.light, { type: CARD_TYPES.light, entity: ctx.harness.ids.dimmed, name: 'Kitchen Lights' }));
    ctx.stage.append(pad);
  },

  // The cover card: Living Room Window, open at 70 %, tilt available (Position and Tilt buttons).
  cover(ctx) {
    const pad = box('pad', 444 + 88);
    pad.append(card(ctx, TAGS.cover, { type: CARD_TYPES.cover, entity: COVER }));
    ctx.stage.append(pad);
  },

  // The fan card: Living Room Fan, on at 67 %, oscillating, with the preset chip.
  fan(ctx) {
    const pad = box('pad', 444 + 88);
    pad.append(card(ctx, TAGS.fan, { type: CARD_TYPES.fan, entity: FAN }));
    ctx.stage.append(pad);
  },

  // The media card: Kitchen, music playing at 60 %, the position bar, Source and Sound mode chips, artwork behind the glass.
  media(ctx) {
    const pad = box('pad', 444 + 88);
    pad.append(card(ctx, TAGS.media, { type: CARD_TYPES.media, entity: KITCHEN }));
    ctx.stage.append(pad);
  },

  // The sensor card: a threshold sensor in the warn band (`above 22 warn`, the line, a scrub reads a past value) and a wet floor
  // (a binary sensor in an alert class). `single=1` draws the first card only, for the scrub clip.
  sensor(ctx) {
    const pad = box('pad row', params.get('single') === '1' ? 400 + 88 : 400 * 2 + 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    const w = (el: HTMLElement) => {
      const b = box('', 400);
      b.append(el);
      return b;
    };
    pad.append(w(card(ctx, TAGS.sensor, { type: CARD_TYPES.sensor, entity: SENSORS.threshold, thresholds: RULES })));
    if (params.get('single') !== '1') pad.append(w(card(ctx, TAGS.sensor, { type: CARD_TYPES.sensor, entity: SENSORS.wet })));
    ctx.stage.append(pad);
  },

  // The device card: the Multisensor with its sections, and Outside Temperature with the battery in the warn band.
  device(ctx) {
    const pad = box('pad row');
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    for (const d of Object.values(DEVICES)) {
      const b = box('', 400);
      b.append(card(ctx, TAGS.device, { type: CARD_TYPES.device, device: d.id }, false, (h) => deviceHass(h as never, d.make) as never));
      pad.append(b);
    }
    ctx.stage.append(pad);
  },

  // The tile, mixed domains: a light on in colour, an open cover, a fan, a closed cover, a playing and a paused player.
  tile(ctx) {
    const { ids } = ctx.harness;
    const col = box('pad col', 520 + 88);
    for (const id of [ids.dimmed, COVER, FAN, COVER_CLOSED, KITCHEN, LIVING]) col.append(card(ctx, TAGS.tile, { type: CARD_TYPES.tile, entity: id }));
    // Sensors: a ramp, a threshold sensor in the warn band, a low battery and a wet floor.
    col.append(card(ctx, TAGS.tile, { type: CARD_TYPES.tile, entity: SENSORS.ramp }));
    col.append(card(ctx, TAGS.tile, { type: CARD_TYPES.tile, entity: SENSORS.threshold, thresholds: RULES }));
    for (const id of [SENSORS.battery, SENSORS.wet]) col.append(card(ctx, TAGS.tile, { type: CARD_TYPES.tile, entity: id }));
    ctx.stage.append(col);
  },

  // The compact tile (size: compact, one grid row, 56 px): a slider on lights, covers and players, switches, scripts, scenes,
  // locks and alarm panels, and a sensor with its small line. Two sections columns of 280 px.
  'tile-compact'(ctx) {
    const pad = box('pad row', 2 * 280 + 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    const column = (cards: [string, Record<string, unknown>][]) => {
      const col = box('col', 280);
      for (const [entity, extra] of cards) col.append(card(ctx, TAGS.tile, { type: CARD_TYPES.tile, entity, size: 'compact', ...extra }, false, home06));
      return col;
    };
    pad.append(
      column([
        ['light.kitchen_lights', { controls: 'slider' }],
        ['cover.lh_board_living_room_window', { controls: 'slider' }],
        ['media_player.lh_board_kitchen', { controls: 'slider' }],
        ['switch.decorative_lights', {}],
        ['script.lh_fixture_goodnight_idle', {}],
        ['scene.lh_fixture_evening', {}],
      ]),
      column([
        ['lock.front_door', {}],
        ['lock.poorly_installed_door', {}],
        ['alarm_control_panel.security', {}],
        ['alarm_control_panel.lh_fixture_triggered', {}],
        [SENSORS.threshold, { thresholds: RULES }],
        ['binary_sensor.lh_fixture_door', {}],
      ]),
    );
    ctx.stage.append(pad);
  },

  // The lock card: an Open door lock, a lock that asks for a code (the field is empty), a jammed lock.
  lock(ctx) {
    const pad = box('pad row', 3 * 400 + 2 * 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    for (const key of ['openable', 'code', 'jammed']) {
      const cell = lockCells().find((c) => c.key === key)!;
      const b = box('', 400);
      b.append(card(ctx, TAGS.lock, { type: CARD_TYPES.lock, entity: cell.stateObj.entity_id }, false, home06));
      pad.append(b);
    }
    ctx.stage.append(pad);
  },

  // The alarm card: disarmed with its mode buttons, armed away with Disarm, and the keypad open to arm (no digit entered).
  async alarm(ctx) {
    const pad = box('pad row', 3 * 400 + 2 * 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    const cells = alarmCells();
    const picks = ['disarmed', 'armed_away', 'disarmed-keypad'];
    const els: CardEl[] = [];
    for (const key of picks) {
      const index = cells.findIndex((c) => c.key === key);
      const b = box('', 400);
      const el = card(ctx, TAGS.alarm, { type: CARD_TYPES.alarm, entity: `alarm_control_panel.lh_scene_${index}` }, false, home06);
      els.push(el);
      b.append(el);
      pad.append(b);
    }
    ctx.stage.append(pad);
    await customElements.whenDefined(TAGS.alarm);
    for (const el of els) await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    await new Promise((res) => setTimeout(res, 100));
    els[2].shadowRoot?.querySelector<HTMLButtonElement>('.body > .modes .mode[data-action="armed_home"]')?.click();
    await (els[2] as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  },

  // The badge, mixed domains: pill and icon only, then a third row of the 0.7 types (a person with a picture, people, vacuums,
  // a number, a select, a generic state badge, a heater with the flame icon on the neutral tint and a name-only pill).
  badge(ctx) {
    const { ids } = ctx.harness;
    const pad = box('pad col');
    for (const iconOnly of [false, true]) {
      const row = box('row');
      for (const id of [ids.dimmed, COVER, FAN, COVER_CLOSED, KITCHEN, LIVING, BEDROOM, ids.unavailable, SENSORS.ramp, SENSORS.threshold, SENSORS.battery, SENSORS.wet]) {
        const rules = id === SENSORS.threshold ? { thresholds: RULES } : {};
        row.append(card(ctx, TAGS.badge, { type: CARD_TYPES.badge, entity: id, ...rules, ...(iconOnly ? { icon_only: true } : {}) }));
      }
      pad.append(row);
    }
    const row07 = box('row');
    const more: Record<string, unknown>[] = [
      { entity: 'person.lh_fixture_person', show_entity_picture: true },
      { entity: 'person.lh_fixture_away' },
      { entity: 'vacuum.lh_fixture_cleaning' },
      { entity: 'vacuum.lh_fixture_error' },
      { entity: 'input_number.lh_fixture_comfort' },
      { entity: 'input_select.lh_fixture_program' },
      { entity: 'timer.lh_fixture_timer' },
      { entity: 'climate.lh_fixture_heater', icon: 'flame', color: 'primary' },
      { entity: ids.dimmed, show_state: false },
    ];
    for (const extra of more) row07.append(card(ctx, TAGS.badge, { type: CARD_TYPES.badge, ...extra }, false, home07));
    pad.append(row07);
    ctx.stage.append(pad);
  },

  // The header row of a dashboard (390 px, as HA lays out its badges): people, vacuums, a number, a select and a generic entity,
  // as pills, then the show_* variants (icon only, name only, state only) and the picture of a person.
  'badge-header'(ctx) {
    const pad = box('pad col');
    const strip = (items: Record<string, unknown>[]) => {
      const row = box('row', 390);
      for (const extra of items) row.append(card(ctx, TAGS.badge, { type: CARD_TYPES.badge, ...extra }, false, home07));
      return row;
    };
    pad.append(
      strip([
        { entity: 'person.lh_fixture_person', show_entity_picture: true },
        { entity: 'person.lh_fixture_away' },
        { entity: 'vacuum.lh_fixture_cleaning' },
        { entity: 'vacuum.lh_fixture_error' },
        { entity: 'input_number.lh_fixture_comfort' },
        { entity: 'input_select.lh_fixture_program' },
        { entity: 'climate.lh_fixture_heater', icon: 'flame', color: 'primary' },
        { entity: 'timer.lh_fixture_timer' },
      ]),
      strip([
        { entity: 'person.lh_fixture_person', show_name: false, show_state: false, show_entity_picture: true },
        { entity: 'vacuum.lh_fixture_cleaning', show_name: false, show_state: false },
        { entity: 'input_number.lh_fixture_comfort', show_name: false },
        { entity: 'input_select.lh_fixture_program', show_state: false },
        { entity: 'timer.lh_fixture_timer', show_icon: false },
      ]),
    );
    ctx.stage.append(pad);
  },

  // Number and select tiles: steps, a slider and a choice chip at the default size, then the compact rows. Two sections columns.
  'tile-number-select'(ctx) {
    const pad = box('pad row', 2 * 360 + 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    const column = (width: number, cards: Record<string, unknown>[]) => {
      const col = box('col', width);
      for (const extra of cards) col.append(card(ctx, TAGS.tile, { type: CARD_TYPES.tile, ...extra }, false, home07));
      return col;
    };
    pad.append(
      column(360, [
        { entity: 'input_number.lh_fixture_comfort' },
        { entity: 'number.volume', controls: 'slider' },
        { entity: 'number.temperature_setting' },
        { entity: 'input_select.lh_fixture_program' },
        { entity: 'select.speed' },
      ]),
      column(360, [
        { entity: 'input_number.lh_fixture_comfort', size: 'compact' },
        { entity: 'number.volume', size: 'compact', controls: 'slider' },
        { entity: 'select.speed', size: 'compact' },
        { entity: 'input_select.lh_fixture_program', size: 'compact' },
        { entity: 'number.lh_fixture_unavailable', size: 'compact' },
      ]),
    );
    ctx.stage.append(pad);
  },

  // Number tiles: steps, a slider and steps at the default size, then the compact rows (the thin bar, the unavailable row).
  'tile-number'(ctx) {
    const pad = box('pad row', 2 * 360 + 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    const column = (cards: Record<string, unknown>[]) => {
      const col = box('col', 360);
      for (const extra of cards) col.append(card(ctx, TAGS.tile, { type: CARD_TYPES.tile, ...extra }, false, home07));
      return col;
    };
    pad.append(
      column([{ entity: 'input_number.lh_fixture_comfort' }, { entity: 'number.volume', controls: 'slider' }, { entity: 'number.temperature_setting' }]),
      column([
        { entity: 'input_number.lh_fixture_comfort', size: 'compact' },
        { entity: 'number.volume', size: 'compact', controls: 'slider' },
        { entity: 'number.lh_fixture_unavailable', size: 'compact' },
      ]),
    );
    ctx.stage.append(pad);
  },

  // Select tiles: a choice chip at the default size, then the compact rows.
  'tile-select'(ctx) {
    const pad = box('pad row', 2 * 360 + 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    const column = (cards: Record<string, unknown>[]) => {
      const col = box('col', 360);
      for (const extra of cards) col.append(card(ctx, TAGS.tile, { type: CARD_TYPES.tile, ...extra }, false, home07));
      return col;
    };
    pad.append(
      column([{ entity: 'input_select.lh_fixture_program' }, { entity: 'select.speed' }]),
      column([
        { entity: 'input_select.lh_fixture_program', size: 'compact' },
        { entity: 'select.speed', size: 'compact' },
      ]),
    );
    ctx.stage.append(pad);
  },

  // The room card with lights, covers, fans and media players from one area (domains: all four), the Kitchen player selected,
  // the temperature and humidity of the area under the title and a chip for the wet floor.
  async room(ctx) {
    const pad = box('pad', 780 + 88);
    const room = card(ctx, TAGS.room, { type: CARD_TYPES.room, area: 'living_room', domains: ['light', 'cover', 'fan', 'media_player'] }, true);
    pad.append(room);
    ctx.stage.append(pad);
    await selectMember(room, 'Kitchen');
  },

  // README hero: the three big cards on top, the tile column and badges beside the room card below.
  hero(ctx) {
    const { ids } = ctx.harness;
    const pad = box('pad col');
    pad.style.gap = '28px';
    const w = (n: number, el: HTMLElement) => {
      const b = box('', n);
      b.append(el);
      return b;
    };
    const top = box('row');
    top.style.alignItems = 'flex-start';
    top.style.flexWrap = 'nowrap';
    top.style.gap = '28px';
    top.append(
      w(444, card(ctx, TAGS.light, { type: CARD_TYPES.light, entity: ids.dimmed, name: 'Kitchen Lights' })),
      w(444, card(ctx, TAGS.cover, { type: CARD_TYPES.cover, entity: COVER })),
      w(444, card(ctx, TAGS.fan, { type: CARD_TYPES.fan, entity: FAN })),
      w(444, card(ctx, TAGS.media, { type: CARD_TYPES.media, entity: KITCHEN })),
    );
    const col = box('col', 520);
    for (const id of [ids.dimmed, COVER, KITCHEN, SENSORS.ramp]) col.append(card(ctx, TAGS.tile, { type: CARD_TYPES.tile, entity: id }));
    for (const id of ['input_number.lh_fixture_comfort', 'input_select.lh_fixture_program']) col.append(card(ctx, TAGS.tile, { type: CARD_TYPES.tile, entity: id }, false, home07));
    const badges = box('row');
    const badge = (extra: Record<string, unknown>, build?: (h: Harness['hass']) => Harness['hass']) => badges.append(card(ctx, TAGS.badge, { type: CARD_TYPES.badge, ...extra }, false, build));
    badge({ entity: 'person.lh_fixture_person', show_entity_picture: true }, home07);
    badge({ entity: 'vacuum.lh_fixture_cleaning' }, home07);
    badge({ entity: 'input_number.lh_fixture_comfort' }, home07);
    for (const id of [ids.dimmed, SENSORS.battery, SENSORS.wet]) badge({ entity: id });
    col.append(badges);
    const bottom = box('row');
    bottom.style.alignItems = 'flex-start';
    bottom.style.flexWrap = 'nowrap';
    bottom.style.gap = '28px';
    bottom.append(
      col,
      w(444, card(ctx, TAGS.sensor, { type: CARD_TYPES.sensor, entity: SENSORS.threshold, thresholds: RULES })),
      w(444, card(ctx, TAGS.device, { type: CARD_TYPES.device, device: DEVICES.multisensor.id }, false, (h) => deviceHass(h as never, DEVICES.multisensor.make) as never)),
    );
    const left = box('col');
    left.style.gap = '28px';
    left.append(top, bottom);
    pad.style.flexDirection = 'row';
    pad.style.alignItems = 'flex-start';
    pad.append(left, w(780, card(ctx, TAGS.room, { type: CARD_TYPES.room, area: 'living_room', domains: ['light', 'cover', 'fan', 'media_player'] }, true)));
    ctx.stage.append(pad);
  },

  // README sheet: the light card open as a sheet (power, history and close in the header), on a 532 x 550 stage.
  async sheet(ctx) {
    const { ids } = ctx.harness;
    const pad = box('fixedsheet');
    pad.style.cssText = 'width:532px;height:550px';
    const host = card(ctx, TAGS.tile, { type: CARD_TYPES.tile, entity: ids.dimmed, name: 'Kitchen Lights' });
    pad.append(host);
    ctx.stage.append(pad);
    await customElements.whenDefined(TAGS.tile);
    openEntitySheet(host, { type: CARD_TYPES.light, entity: ids.dimmed, name: 'Kitchen Lights', look: { glass: dark ? 'dark' : 'light' } });
  },

  // README modes: the light card in Brightness, White and Colour mode.
  modes(ctx) {
    const { ids } = ctx.harness;
    const pad = box('pad row');
    pad.style.flexWrap = 'nowrap';
    for (const mode of ['brightness', 'white', 'colour']) {
      const b = box('', 444);
      const el = card(ctx, TAGS.light, { type: CARD_TYPES.light, entity: ids.dimmed, name: 'Kitchen Lights' });
      (el as CardEl & { setPillMode?(m: string): void }).setPillMode?.(mode);
      b.append(el);
      pad.append(b);
    }
    ctx.stage.append(pad);
  },

  // ---- Liquid Home 1.0 (fixtures in dev/media-10.ts) ----------------------------------------------------------

  // The person card: four people at the compact size (home with a picture, away with a picture, in a zone, away without a picture),
  // then the same four at the default size with the battery pill.
  person(ctx) {
    const pad = box('pad col', 2 * 358 + 14 + 88);
    for (const size of ['compact', 'default'] as const) {
      const row = box('row', 2 * 358 + 14);
      for (const id of ['alex', 'sam', 'robin', 'jo']) {
        const b = box('', 358);
        b.append(card(ctx, TAGS.person, { type: CARD_TYPES.person, entity: `person.lh_fixture_${id}`, size }, false, withHome10));
        row.append(b);
      }
      pad.append(row);
    }
    ctx.stage.append(pad);
  },

  // The chips card: a row of badges without a card behind it, then the same row in a narrow column to show the wrap.
  chips(ctx) {
    const pad = box('pad col', 720);
    const items = [
      'sensor.lh_fixture_inside',
      'light.lh_fixture_lights',
      'person.lh_fixture_alex',
      'alarm_control_panel.lh_fixture_alarm',
      { entity: 'sensor.lh_fixture_phone_battery', name: 'Phone', show_state: true },
      { entity: 'sensor.lh_fixture_outside', name: 'Outside', icon: 'thermometer' },
    ];
    for (const width of [720, 300]) {
      const b = box('', width);
      b.append(card(ctx, TAGS.chips, { type: CARD_TYPES.chips, entities: items }, false, withHome10));
      pad.append(b);
    }
    ctx.stage.append(pad);
  },

  // The heading card: a title with an icon, a path and a "x of y on" text, a subtitle with figures, a subtitle with a badge, a plain title.
  heading(ctx) {
    const pad = box('pad col', 420 + 88);
    const configs: Record<string, unknown>[] = [
      { title: 'Living Room', style: 'title', icon: 'sofa', navigation_path: '/home/living-room', right: 'text', text_entity: 'light.lh_fixture_group' },
      { title: 'Downstairs', style: 'subtitle', right: 'figures', figures: ['sensor.lh_fixture_inside', 'sensor.lh_fixture_humidity'] },
      { title: 'Garden', style: 'subtitle', icon: 'sprout', navigation_path: '/home/garden', right: 'badges', badges: [{ entity: 'lawn_mower.lh_fixture_mower_badge', show_name: false }] },
      { title: 'Energy', style: 'title', icon: 'zap' },
    ];
    for (const extra of configs) pad.append(card(ctx, TAGS.heading, { type: CARD_TYPES.heading, ...extra }, false, withHome10));
    ctx.stage.append(pad);
  },

  // The entity card, five kinds: toggles (on, off and unavailable), presses (a button and a script), values (text, the sun, an event),
  // then the timer and the counter.
  entity(ctx) {
    const pad = box('pad col', 4 * 190 + 3 * 14);
    const tiles = (ids: string[], width: number) => {
      const row = box('row', 4 * 190 + 3 * 14);
      row.style.alignItems = 'flex-start';
      for (const id of ids) {
        const b = box('', width);
        b.append(card(ctx, TAGS.entity, { type: CARD_TYPES.entity, entity: id }, false, withHome10));
        row.append(b);
      }
      return row;
    };
    pad.append(
      tiles(['input_boolean.lh_guest_mode', 'input_boolean.lh_holiday_mode', 'input_boolean.lh_porch', 'button.lh_restart_router'], 190),
      tiles(['script.lh_movie_night', 'input_text.lh_wake', 'sun.lh_sun', 'event.lh_doorbell'], 190),
      tiles(['timer.lh_laundry', 'counter.lh_coffees'], 394),
    );
    ctx.stage.append(pad);
  },

  // The vacuum card: cleaning and docked at the default size, then the same two compact.
  vacuum(ctx) {
    const pad = box('pad row', 2 * 360 + 14 + 88);
    pad.style.alignItems = 'flex-start';
    for (const [key, size] of [['cleaning', 'default'], ['docked', 'default'], ['cleaning', 'compact'], ['docked', 'compact']] as const) {
      const b = box('', 360);
      b.append(card(ctx, TAGS.vacuum, { type: CARD_TYPES.vacuum, entity: `vacuum.lh_fixture_${key}`, size }, false, withHome10));
      pad.append(b);
    }
    ctx.stage.append(pad);
  },

  // The mower card: mowing and docked at the default size, then the same two compact.
  mower(ctx) {
    const pad = box('pad row', 2 * 360 + 14 + 88);
    pad.style.alignItems = 'flex-start';
    for (const [key, size] of [['mowing', 'default'], ['docked', 'default'], ['mowing', 'compact'], ['docked', 'compact']] as const) {
      const b = box('', 360);
      b.append(card(ctx, TAGS.mower, { type: CARD_TYPES.mower, entity: `lawn_mower.lh_fixture_${key}`, size }, false, withHome10));
      pad.append(b);
    }
    ctx.stage.append(pad);
  },

  // The valve card: open with a position, closed (the Close and Open pair), and a gas valve compact.
  valve(ctx) {
    const pad = box('pad row', 3 * 360 + 2 * 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    for (const [entity, extra] of [['valve.back_garden', {}], ['valve.front_garden', {}], ['valve.gas_main', { size: 'compact' }]] as const) {
      const b = box('', 360);
      b.append(card(ctx, TAGS.valve, { type: CARD_TYPES.valve, entity, ...extra }, false, withHome10));
      pad.append(b);
    }
    ctx.stage.append(pad);
  },

  // The update card: an update available, one installing with progress, and one up to date.
  update(ctx) {
    const pad = box('pad row', 3 * 360 + 2 * 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    for (const entity of ['update.lh_fixture_core', 'update.lh_fixture_hub', 'update.lh_fixture_bulb']) {
      const b = box('', 360);
      b.append(card(ctx, TAGS.update, { type: CARD_TYPES.update, entity }, false, withHome10));
      pad.append(b);
    }
    ctx.stage.append(pad);
  },

  // The weather card at the width of a section: clock, conditions, rain in the next hour, the hourly strip and the daily forecast.
  // The docs scene adds the card without a clock (daily rows only) and a night card without a clock (a strip that scrolls, two daily rows); `readme=1` draws the first card only.
  weather(ctx) {
    const readme = params.get('readme') === '1';
    const pad = box('pad row', readme ? 400 : 400 + 14 + 400);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    const w = (width: number, cfg: Record<string, unknown>) => {
      const b = box('', width);
      b.append(card(ctx, TAGS.weather, { type: CARD_TYPES.weather, ...cfg }, false, withHome10));
      return b;
    };
    pad.append(w(400, { entity: 'weather.lh_fixture_home', rain_entity: 'sensor.lh_fixture_rain' }));
    if (!readme) {
      const col = box('col', 400);
      col.append(
        card(ctx, TAGS.weather, { type: CARD_TYPES.weather, entity: 'weather.lh_fixture_home', show_clock: false, forecast_hours: 0, forecast_days: 3 }, false, withHome10),
        card(ctx, TAGS.weather, { type: CARD_TYPES.weather, entity: 'weather.lh_fixture_cabin', show_clock: false, sun_entity: 'sun.lh_fixture_night', forecast_hours: 12, forecast_days: 2 }, false, withHome10),
      );
      pad.append(col);
    }
    ctx.stage.append(pad);
  },

  // The weather card at the widths of the sections grid (1.1): 119, 246, 373 and 500 px with auto rows, then fixed rows (3 and 4: 184 and 248 px)
  // where the card drops what does not fit. The rain is the headline (a total in mm plus a rate in mm/h) except at 373 px, which keeps the bars.
  'weather-sizes'(ctx) {
    const pad = box('pad col', 119 + 246 + 373 + 500 + 3 * 28 + 88);
    pad.style.gap = '28px';
    const headline = { rain_entity: 'sensor.lh_fixture_rain_total', rain_rate_entity: 'sensor.lh_fixture_rain_rate' };
    const bars = { rain_entity: 'sensor.lh_fixture_rain' };
    const place = (parent: HTMLElement, width: number, cfg: Record<string, unknown>, rows?: number) => {
      const b = box('', width);
      if (rows) b.style.height = `${rows * 56 + (rows - 1) * 8}px`;
      const el = card(ctx, TAGS.weather, { type: CARD_TYPES.weather, entity: 'weather.lh_fixture_home', ...cfg, ...(rows ? { grid_options: { rows } } : {}) }, false, withHome10);
      b.append(el);
      parent.append(b);
    };
    const auto = box('row', undefined);
    auto.style.flexWrap = 'nowrap';
    auto.style.alignItems = 'flex-start';
    auto.style.gap = '28px';
    place(auto, 119, headline);
    place(auto, 246, headline);
    place(auto, 373, bars);
    place(auto, 500, headline);
    const fixed = box('row', undefined);
    fixed.style.flexWrap = 'nowrap';
    fixed.style.alignItems = 'flex-start';
    fixed.style.gap = '28px';
    place(fixed, 246, headline, 3);
    place(fixed, 373, bars, 3);
    place(fixed, 500, headline, 4);
    // Fixed heights at 500 px with a 12 hour strip and no rain: rows 4 drops the days, then the hours (the head stays); rows 6 drops the days and the strip stays and scrolls.
    const tall = box('row', undefined);
    tall.style.flexWrap = 'nowrap';
    tall.style.alignItems = 'flex-start';
    tall.style.gap = '28px';
    const noRain = { forecast_hours: 12, show_rain: false };
    place(tall, 500, noRain, 4);
    place(tall, 500, noRain, 6);
    pad.append(auto, fixed, tall);
    ctx.stage.append(pad);
  },

  // The camera card: a camera with a picture, a recording camera as a snapshot, and an idle camera without a picture.
  camera(ctx) {
    const pad = box('pad row', 3 * 360 + 2 * 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    for (const extra of [{ entity: 'camera.lh_fixture_door' }, { entity: 'camera.lh_fixture_garden', view: 'snapshot' }, { entity: 'camera.lh_fixture_garage' }]) {
      const b = box('', 360);
      b.append(card(ctx, TAGS.camera, { type: CARD_TYPES.camera, ...extra }, false, withHome10));
      pad.append(b);
    }
    ctx.stage.append(pad);
  },

  // The picture card: an image URL with a state badge, an image entity at 16:9, and a 4:3 picture without the badge.
  picture(ctx) {
    const pad = box('pad row', 3 * 360 + 2 * 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    for (const extra of [
      { image: GARDEN_SCENE, entity: 'sensor.lh_fixture_garden_temperature', name: 'Garden' },
      { entity: 'image.lh_fixture_garden', aspect_ratio: '16:9' },
      { entity: 'image.lh_fixture_garden', aspect_ratio: '4:3', show_state: false },
    ]) {
      const b = box('', 360);
      b.append(card(ctx, TAGS.picture, { type: CARD_TYPES.picture, ...extra }, false, withHome10));
      pad.append(b);
    }
    ctx.stage.append(pad);
  },

  // The to-do card: a shopping list (overdue, today, undated and completed items) and a chores list with Completed hidden and no due dates.
  todo(ctx) {
    const pad = box('pad row', 2 * 360 + 14 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    for (const extra of [{ entity: 'todo.lh_fixture_shopping' }, { entity: 'todo.lh_fixture_chores', completed: 'hidden', show_due: false }]) {
      const b = box('', 360);
      b.append(card(ctx, TAGS.todo, { type: CARD_TYPES.todo, ...extra }, false, withHome10));
      pad.append(b);
    }
    ctx.stage.append(pad);
  },

  // The room card, compact layout: the sensors room as one tile (figures and the wet floor alert, 120 high), the same without
  // figures and alert (56 high), a room with every light off, and the tile in a half width column (184 px). The second row shows
  // the tile filling its grid cell (1.1): rows 1 (56 px, the alert as a button in row 1) at 246 and 175 px, rows 2 (120 px), a list
  // room with temperature_entity and humidity_entity, and an area without sensors ("No sensors").
  'room-compact'(ctx) {
    // The cells row is the widest: four tiles of 246, one of 175, four gaps and the padding.
    const pad = box('pad col', 4 * 246 + 175 + 4 * 28 + 88);
    pad.style.gap = '28px';
    const top = box('row', undefined);
    top.style.flexWrap = 'nowrap';
    top.style.alignItems = 'flex-start';
    top.style.gap = '28px';
    const room = (width: number, extra: Record<string, unknown>, height?: number) => {
      const b = box('', width);
      if (height) b.style.height = `${height}px`;
      const el = card(ctx, TAGS.room, { type: CARD_TYPES.room, layout: 'compact', navigation_path: '/lovelace/living-room', ...extra }, true);
      // A cell of the sections grid: HA sets layout "grid", and the tile reads its rows from the cell height.
      if (height) (el as unknown as { layout: string }).layout = 'grid';
      b.append(el);
      return b;
    };
    const left = box('col', 384);
    left.append(
      room(384, { area: 'living_room' }),
      room(384, { area: 'living_room', show_sensors: false }),
      room(384, { title: 'Office', entities: [ctx.harness.ids.off] }),
    );
    const right = box('col', 184);
    right.append(room(184, { area: 'living_room' }));
    top.append(left, right);
    const cells = box('row', undefined);
    cells.style.flexWrap = 'nowrap';
    cells.style.alignItems = 'flex-start';
    cells.style.gap = '28px';
    cells.append(
      room(246, { area: 'living_room' }, 56),
      room(246, { area: 'living_room' }, 120),
      room(175, { area: 'living_room' }, 56),
      room(246, { title: 'Office', entities: [ctx.harness.ids.off], temperature_entity: 'sensor.outside_temperature', humidity_entity: 'sensor.outside_humidity' }, 120),
      room(246, { title: 'Kitchen', area: 'kitchen' }, 120),
    );
    pad.append(top, cells);
    ctx.stage.append(pad);
  },

  // The climate cluster and tile with the fan mode row on (`show_fan_modes`): the Living Room selected, its fan mode pressed.
  'climate-fan-modes'(ctx) {
    const pad = box('pad row', 640 + 28 + 420 + 88);
    pad.style.flexWrap = 'nowrap';
    pad.style.alignItems = 'flex-start';
    pad.style.gap = '28px';
    const world = () => climateWorld(dark);
    const cluster = box('', 640);
    cluster.append(card(ctx, TAGS.climateCluster, { type: CARD_TYPES.climateCluster, ...FAN_CLUSTER }, false, world));
    const tiles = box('col', 420);
    for (const entity of ['climate.living_room', 'climate.bedroom']) tiles.append(card(ctx, TAGS.climateTile, { type: CARD_TYPES.climateTile, entity, show_fan_modes: true }, false, world));
    pad.append(cluster, tiles);
    ctx.stage.append(pad);
  },

  // README new-cards: the 1.0 cards on one board. A heading and a row of chips on top, then three columns: two people, a vacuum, a mower
  // and a picture; a valve, two updates, an entity tile and a timer; a camera and a to-do list.
  'new-cards'(ctx) {
    const pad = box('pad col', 3 * 360 + 2 * 28);
    pad.style.gap = '28px';
    const add = (parent: HTMLElement, tag: string, type: string, cfg: Record<string, unknown>, width?: number) => {
      const b = box('', width);
      b.append(card(ctx, tag, { type, ...cfg }, false, withHome10));
      parent.append(b);
    };
    const top = box('col');
    top.style.gap = '14px';
    add(top, TAGS.heading, CARD_TYPES.heading, { title: 'Living Room', style: 'title', icon: 'sofa', right: 'text', text_entity: 'light.lh_fixture_group' });
    add(top, TAGS.chips, CARD_TYPES.chips, {
      entities: [
        'sensor.lh_fixture_inside',
        'light.lh_fixture_lights',
        'person.lh_fixture_alex',
        'vacuum.lh_fixture_cleaning',
        'alarm_control_panel.lh_fixture_alarm',
        { entity: 'sensor.lh_fixture_phone_battery', name: 'Phone', show_state: true },
        { entity: 'sensor.lh_fixture_outside', name: 'Outside', icon: 'thermometer' },
      ],
    });
    const columns = box('row');
    columns.style.flexWrap = 'nowrap';
    columns.style.alignItems = 'flex-start';
    columns.style.gap = '28px';
    const column = () => {
      const c = box('col', 360);
      columns.append(c);
      return c;
    };
    const one = column();
    for (const id of ['alex', 'robin']) add(one, TAGS.person, CARD_TYPES.person, { entity: `person.lh_fixture_${id}`, size: 'compact' });
    add(one, TAGS.vacuum, CARD_TYPES.vacuum, { entity: 'vacuum.lh_fixture_cleaning' });
    add(one, TAGS.mower, CARD_TYPES.mower, { entity: 'lawn_mower.lh_fixture_mowing' });
    add(one, TAGS.picture, CARD_TYPES.picture, { image: GARDEN_SCENE, entity: 'sensor.lh_fixture_garden_temperature', name: 'Garden' });
    const two = column();
    add(two, TAGS.valve, CARD_TYPES.valve, { entity: 'valve.back_garden' });
    add(two, TAGS.update, CARD_TYPES.update, { entity: 'update.lh_fixture_hub' });
    add(two, TAGS.update, CARD_TYPES.update, { entity: 'update.lh_fixture_core' });
    add(two, TAGS.entity, CARD_TYPES.entity, { entity: 'input_boolean.lh_guest_mode' });
    add(two, TAGS.entity, CARD_TYPES.entity, { entity: 'timer.lh_laundry' });
    const three = column();
    add(three, TAGS.camera, CARD_TYPES.camera, { entity: 'camera.lh_fixture_door' });
    add(three, TAGS.todo, CARD_TYPES.todo, { entity: 'todo.lh_fixture_shopping' });
    pad.append(top, columns);
    ctx.stage.append(pad);
  },
};

const stage = document.getElementById('stage')!;
document.documentElement.classList.add(dark ? 'theme-dark' : 'theme-light');
const root = document.createElement('div');
root.className = `root ${dark ? 'theme-dark' : 'theme-light'}`;
stage.append(root);

const harness = createHarness({ language: lang, delay: 0 });

// ---- Pointer overlay for recordings ----------------------------------------------------------
const pointerEl = document.createElement('div');
document.body.append(pointerEl);
if (params.get('cursor') === '1') {
  const p = pointerEl;
  p.id = 'pointer';
  p.setAttribute('popover', 'manual');
  p.append(document.createElement('i'));
  p.showPopover();
  let queued = false;
  const move = (e: MouseEvent) => {
    p.style.transform = `translate(${e.clientX - 11}px, ${e.clientY - 11}px)`;
    // A modal dialog opens in the top layer above the pointer: put the pointer back on top.
    if (!queued) {
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        p.hidePopover();
        p.showPopover();
      });
    }
  };
  addEventListener('mousemove', move, true);
  addEventListener('mousedown', (e) => { move(e); p.classList.add('down'); e.preventDefault(); }, true);
  addEventListener('mouseup', () => p.classList.remove('down'), true);
} else {
  pointerEl.remove();
}

// ---- Window API --------------------------------------------------------------------------------
const allElements = (from: ParentNode = document): Element[] => {
  const out: Element[] = [];
  for (const e of from.querySelectorAll('*')) {
    out.push(e);
    if (e.shadowRoot) out.push(...allElements(e.shadowRoot));
  }
  return out;
};

(window as unknown as { __media: unknown }).__media = {
  pointer(visible: boolean) {
    pointerEl.classList.toggle('on', visible);
  },
  /** For stills: let finite animations and transitions finish, park the endless ones at their start. */
  async settle() {
    // A paused finite animation never finishes: give up after about 3 s rather than hang the run.
    const work = (async () => {
      for (let round = 0; round < 4; round++) {
        const list = allElements().flatMap((e) => e.getAnimations());
        const finite = list.filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime as number));
        await Promise.all(finite.map((a) => a.finished.catch(() => undefined)));
        for (const a of list) {
          if (!finite.includes(a)) {
            a.pause();
            a.currentTime = 0;
          }
        }
      }
    })();
    await Promise.race([work, new Promise((res) => setTimeout(res, 3000))]);
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  },
};

async function ready() {
  await SCENES[scene]?.({ stage: root, harness });
  await document.fonts.ready;
  for (const e of allElements()) {
    const u = (e as unknown as { updateComplete?: Promise<unknown> }).updateComplete;
    if (u) await u;
  }
  // Pictures (camera, picture, covers) load after the first render: wait for every image.
  await Promise.all(allElements().filter((e): e is HTMLImageElement => e instanceof HTMLImageElement).map((i) => i.decode().catch(() => undefined)));
  await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  (window as unknown as { __mediaReady: boolean }).__mediaReady = true;
}
void ready();
