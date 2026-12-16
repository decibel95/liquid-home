/**
 * Fixtures of the Liquid Home 1.0 media scenes (dev/media.ts): people, chips, heading, entity tiles, a vacuum, a mower,
 * valves, updates, weather, camera, picture, to-do and the climate cards with the fan row. Neutral names, fake states
 * only, generated pictures (no photo of anyone, no real footage or artwork), a fake connection for the forecast and the
 * to-do list. Nothing here talks to Home Assistant.
 */
import type { HaConnectionEvent, HaConnectionLike, HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { batterySensor, mowerIn, vacuumIn } from '../test/cards/vacuum/fixtures';
import { valveFixtures } from '../test/cards/valve/fixtures';
import { F, updateEntity } from '../test/cards/update/fixtures';
import { cameraEntity, STREAM } from '../test/cards/camera/fixtures';
import { entityOf } from '../test/cards/picture/fixtures';
import { demoItems, todoEntity } from '../test/cards/todo/fixtures';
import type { TodoItem } from '../src/todos/model';
import { englishFixture } from '../src/climate/demo/english';
import { makeHass, mergeFixtures } from '../src/climate/demo/fixtures';
import type { HomeAssistant as ClimateHass } from '../src/climate/types';
import { daily, hourly, rainHeadlineSensors, rainSensor, weather } from './slots/weather';

/** The scenes that freeze the clock at NOW10 (a Tuesday afternoon), so the clock, the times and the forecast are the same in every run. */
export const SCENES_10 = new Set(['person', 'chips', 'heading', 'entity', 'vacuum', 'mower', 'valve', 'update', 'weather', 'weather-sizes', 'camera', 'picture', 'todo', 'room-compact', 'climate-fan-modes', 'new-cards']);
/** Local time, so the clock reads 14:32 in every time zone. */
export const NOW10 = new Date(2026, 11, 15, 14, 32, 5).getTime();
const HOUR = 3600000;
const iso = (offset = 0) => new Date(NOW10 + offset).toISOString();

/** A generated grey avatar: no photo of anyone. */
export const AVATAR =
  'data:image/svg+xml,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#9aa5b4"/><circle cx="32" cy="25" r="11" fill="#e5e9ef"/><path d="M10 64c2-16 12-24 22-24s20 8 22 24z" fill="#e5e9ef"/></svg>');

/** Generated scenes for the camera and the picture card (dev/covers/*.svg): a front door at dusk and a garden. No real footage. */
export const DOOR_SCENE = '/dev/covers/scene-door.svg';
export const GARDEN_SCENE = '/dev/covers/scene-garden.svg';

/** The registry slice and states of the 1.0 scenes. */
interface World {
  states: Record<string, HassEntity>;
  entities: Record<string, unknown>;
  devices: Record<string, unknown>;
}

const ent = (id: string, state: string, attributes: Record<string, unknown> = {}, changed = iso(-3 * HOUR)): HassEntity =>
  ({ entity_id: id, state, attributes, last_changed: changed, last_updated: changed, context: { id: '', parent_id: null, user_id: null } }) as unknown as HassEntity;

/** People: at home with a picture, away with a picture, in a zone and away without a picture, each with the battery of a phone. */
const PEOPLE: [string, string, string, Record<string, unknown>, string][] = [
  ['alex', 'Alex', 'home', { entity_picture: AVATAR }, '84'],
  ['sam', 'Sam', 'not_home', { entity_picture: AVATAR }, '18'],
  ['robin', 'Robin', 'Work', {}, '62'],
  ['jo', 'Jo', 'not_home', {}, '7'],
];

/** The todo list items of the scenes: the demo list (overdue, today, undated, two completed). */
export const SHOPPING: TodoItem[] = demoItems(new Date(NOW10));
const CHORES: TodoItem[] = [
  { uid: 'c1', summary: 'Water the plants', status: 'needs_action' },
  { uid: 'c2', summary: 'Take out the bins', status: 'needs_action' },
  { uid: 'c3', summary: 'Change the filter', status: 'needs_action' },
  { uid: 'c4', summary: 'Vacuum the stairs', status: 'completed' },
];

function world(): World {
  const states: Record<string, HassEntity> = {};
  const entities: Record<string, unknown> = {};
  const devices: Record<string, unknown> = {};
  const put = (e: HassEntity) => void (states[e.entity_id] = e);
  const withDevice = (id: string, device: string, battery: string, name = device) => {
    const level = `sensor.${device}_battery`;
    put(batterySensor(level, battery));
    entities[id] = { entity_id: id, device_id: `dev_${device}`, platform: 'demo' };
    entities[level] = { entity_id: level, device_id: `dev_${device}`, platform: 'demo' };
    devices[`dev_${device}`] = { id: `dev_${device}`, name };
  };

  for (const [id, name, state, extra, battery] of PEOPLE) {
    const tracker = `device_tracker.phone_${id}`;
    put(ent(`person.lh_fixture_${id}`, state, { friendly_name: name, device_trackers: [tracker], ...extra }, iso(-(id === 'alex' ? 2 : 5) * HOUR)));
    withDevice(tracker, `phone_${id}`, battery, 'Phone');
    entities[tracker] = { ...(entities[tracker] as object), platform: 'mobile_app' };
  }

  // Chips and heading.
  put(ent('sensor.lh_fixture_inside', '21.4', { friendly_name: 'Inside', unit_of_measurement: '°C', device_class: 'temperature', state_class: 'measurement' }));
  put(ent('sensor.lh_fixture_outside', '7.2', { friendly_name: 'Outside', unit_of_measurement: '°C', device_class: 'temperature', state_class: 'measurement' }));
  put(ent('sensor.lh_fixture_humidity', '54', { friendly_name: 'Humidity', unit_of_measurement: '%', device_class: 'humidity', state_class: 'measurement' }));
  put(ent('sensor.lh_fixture_phone_battery', '18', { friendly_name: 'Phone', unit_of_measurement: '%', device_class: 'battery' }));
  put(ent('light.lh_fixture_lights', 'on', { friendly_name: 'Lights' }));
  put(ent('alarm_control_panel.lh_fixture_alarm', 'disarmed', { friendly_name: 'Alarm', supported_features: 63 }));
  const lamps = ['a', 'b', 'c', 'd'].map((k) => `light.lh_fixture_lamp_${k}`);
  put(ent('light.lh_fixture_group', 'on', { friendly_name: 'Living room lights', entity_id: lamps }));
  lamps.forEach((id, i) => put(ent(id, i < 2 ? 'on' : 'off', { friendly_name: `Lamp ${'ABCD'[i]}` })));
  put(ent('lawn_mower.lh_fixture_mower_badge', 'mowing', { friendly_name: 'Mower' }));

  // Vacuum and mower: a battery each, on the same device.
  for (const [key, name, state] of [['cleaning', 'Downstairs Vacuum', 'cleaning'], ['docked', 'Upstairs Vacuum', 'docked']] as const) {
    const id = `vacuum.lh_fixture_${key}`;
    put(vacuumIn(state, { friendly_name: name }, id));
    withDevice(id, `vacuum_${key}`, key === 'cleaning' ? '62' : '100');
  }
  for (const [key, name, state] of [['mowing', 'Garden Mower', 'mowing'], ['docked', 'Shed Mower', 'docked']] as const) {
    const id = `lawn_mower.lh_fixture_${key}`;
    put(mowerIn(state, { friendly_name: name }, id));
    withDevice(id, `mower_${key}`, key === 'mowing' ? '71' : '100');
  }

  // Valves: open with a position, closed, and a gas main.
  put({ ...valveFixtures.position, entity_id: 'valve.back_garden', attributes: { ...valveFixtures.position.attributes, current_position: 70 } });
  put(valveFixtures.noPositionClosed);
  put(valveFixtures.gas);

  // Updates: available, installing with progress, up to date.
  const core = { installed_version: '2026.12.1', latest_version: '2026.12.2', supported_features: F.INSTALL | F.PROGRESS | F.BACKUP | F.NOTES };
  put(updateEntity('update.lh_fixture_core', 'on', { friendly_name: 'Home Assistant Core', ...core }));
  put(updateEntity('update.lh_fixture_hub', 'on', { friendly_name: 'Zigbee Hub firmware', installed_version: '4.2.0', latest_version: '4.2.1', in_progress: true, update_percentage: 60, supported_features: F.INSTALL | F.PROGRESS }));
  put(updateEntity('update.lh_fixture_bulb', 'off', { friendly_name: 'Living Room Bulb firmware', installed_version: '1.0.3', latest_version: '1.0.3', supported_features: F.INSTALL }));

  // Entity tiles: toggles, presses, values, a timer and a counter.
  put(ent('input_boolean.lh_guest_mode', 'on', { friendly_name: 'Guest mode' }));
  put(ent('input_boolean.lh_holiday_mode', 'off', { friendly_name: 'Holiday mode' }));
  put(ent('button.lh_restart_router', 'unknown', { friendly_name: 'Restart router' }));
  put(ent('script.lh_movie_night', 'off', { friendly_name: 'Movie night' }));
  put(ent('input_boolean.lh_porch', 'unavailable', { friendly_name: 'Porch switch' }));
  put(ent('input_text.lh_wake', '06:45', { friendly_name: 'Alarm time', icon: 'mdi:history' }));
  put(ent('sun.lh_sun', 'above_horizon', { friendly_name: 'Garden sun' }));
  put(ent('event.lh_doorbell', iso(-30 * 60000), { friendly_name: 'Doorbell' }));
  put(ent('timer.lh_laundry', 'active', { friendly_name: 'Laundry', duration: '0:15:00', finishes_at: iso(760_000) }));
  put(ent('counter.lh_coffees', '3', { friendly_name: 'Coffees today', minimum: 0, maximum: 9, step: 1 }));

  // Weather.
  put(weather('weather.lh_fixture_home', 'Home', 'cloudy', { apparent_temperature: undefined }));
  put(weather('weather.lh_fixture_cabin', 'Cabin', 'partlycloudy', { temperature: 3.1, apparent_temperature: undefined }));
  put(ent('sun.lh_fixture_night', 'below_horizon', { friendly_name: 'Sun', next_rising: iso(9 * HOUR), next_setting: iso(18 * HOUR) }));
  put(rainSensor('sensor.lh_fixture_rain', NOW10));
  for (const sensor of rainHeadlineSensors('lh_fixture')) put(sensor);

  // Camera and picture.
  put(cameraEntity('camera.lh_fixture_door', 'streaming', { features: STREAM, picture: DOOR_SCENE, name: 'Front Door' }));
  put(cameraEntity('camera.lh_fixture_garden', 'recording', { picture: GARDEN_SCENE, name: 'Garden' }));
  put(cameraEntity('camera.lh_fixture_garage', 'idle', { picture: '', name: 'Garage' }));
  put(entityOf('sensor.lh_fixture_garden_temperature', '21.4', { friendly_name: 'Garden temperature', unit_of_measurement: '°C', device_class: 'temperature' }));
  put(entityOf('image.lh_fixture_garden', '2026-12-15T09:00:00+00:00', { friendly_name: 'Garden', entity_picture: GARDEN_SCENE }));

  // To-do lists.
  put(todoEntity('todo.lh_fixture_shopping', { name: 'Shopping List' }));
  put(todoEntity('todo.lh_fixture_chores', { name: 'Chores' }));
  return { states, entities, devices };
}

/** A fake connection: the forecast of a weather entity (as HA's first event) and the items of a to-do list. */
class Connection implements HaConnectionLike {
  subscribeMessage<T>(callback: (msg: T) => void, msg: { type: string; entity_id?: string; forecast_type?: string }): Promise<() => Promise<void>> {
    if (msg.type === 'weather/subscribe_forecast') {
      const forecast = msg.forecast_type === 'hourly' ? hourly(NOW10) : daily(NOW10);
      setTimeout(() => callback({ type: msg.forecast_type, forecast } as T), 0);
    } else if (msg.type === 'todo/item/subscribe') {
      const items = msg.entity_id === 'todo.lh_fixture_chores' ? CHORES : SHOPPING;
      setTimeout(() => callback({ items } as T), 0);
    }
    return Promise.resolve(async () => undefined);
  }
  sendMessagePromise<T>(): Promise<T> {
    return new Promise<T>(() => undefined);
  }
  addEventListener(_e: HaConnectionEvent, _l: () => void): void {}
  removeEventListener(_e: HaConnectionEvent, _l: () => void): void {}
}
const connection = new Connection();

const title = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const WORDS: Record<string, string> = { home: 'Home', not_home: 'Away', above_horizon: 'Above horizon', below_horizon: 'Below horizon', on: 'On', off: 'Off' };
const RELEASE_NOTES = '## 2026.12.2\n\n- Fixes for the demo integration.\n- Faster startup.\n- **One breaking change**, see the [full notes](https://example.com).';

/** The hass of the 1.0 scenes on top of `base` (the harness hass or a hass of an earlier scene). */
export function withHome10(base: HomeAssistant): HomeAssistant {
  const w = world();
  const previous = (base as unknown as { formatEntityState?: (s: HassEntity, state?: string) => string }).formatEntityState;
  const formatEntityState = (s: HassEntity, state?: string) => {
    const value = state ?? s.state;
    const unit = s.attributes.unit_of_measurement;
    if (s.entity_id.startsWith('sensor.') && /^-?\d+(\.\d+)?$/.test(value)) return unit ? `${value} ${unit}` : value;
    if (s.entity_id.startsWith('image.') && /^\d{4}-\d\d-\d\dT/.test(value)) return new Date(value).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });
    if (/^(sensor|input_text|event|input_select|select|number|input_number)\./.test(s.entity_id)) return previous ? previous(s, state) : value;
    return WORDS[value] ?? title(value);
  };
  return {
    ...base,
    states: { ...base.states, ...w.states },
    entities: { ...base.entities, ...w.entities },
    devices: { ...base.devices, ...w.devices },
    formatEntityState,
    connection,
    callWS: async (msg: Record<string, unknown>) => (msg.type === 'update/release_notes' ? RELEASE_NOTES : { options: {} }),
    callService: async () => undefined,
  } as unknown as HomeAssistant;
}

/** The English climate fixtures (Living Room, Bedroom, Office, Studio) with a fake hass, for the cluster and the tile with the fan row. */
export function climateWorld(dark: boolean): HomeAssistant {
  const { fixture: english, areas, floors } = englishFixture();
  const fixture = mergeFixtures(english);
  const hass = makeHass(fixture, '°C', () => undefined) as ClimateHass;
  hass.states = fixture.states;
  hass.areas = areas;
  hass.floors = floors;
  hass.language = 'en';
  hass.locale = { language: 'en', number_format: 'language' };
  hass.localize = () => '';
  hass.formatEntityState = (e: HassEntity, state?: string) => {
    const value = state ?? e.state;
    const unit = e.attributes.unit_of_measurement;
    if (e.entity_id.startsWith('sensor.') && /^-?\d+(\.\d+)?$/.test(value)) return unit ? `${value} ${unit}` : value;
    return WORDS[value] ?? title(value);
  };
  hass.themes = { darkMode: dark } as ClimateHass['themes'];
  hass.user = { id: 'demo-user', is_admin: true };
  hass.callWS = (async (msg: Record<string, unknown>) => {
    if (msg.type === 'config/entity_registry/list') return Object.entries(fixture.registry).map(([entity_id, x]) => ({ entity_id, ...x }));
    throw new Error('unsupported');
  }) as ClimateHass['callWS'];
  return hass as unknown as HomeAssistant;
}

/** The cluster of the fan scene: four rooms, the Living Room selected, the fan row on. */
export const FAN_CLUSTER = {
  entities: [
    { entity: 'climate.living_room', name: 'Living Room' },
    { entity: 'climate.bedroom', name: 'Bedroom' },
    { entity: 'climate.office', name: 'Office' },
    { entity: 'climate.studio', name: 'Studio' },
  ],
  show_fan_modes: true,
};
