import type { HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../src/const';
import { withRegistry } from './slots/room';
import type { SlotMount } from './slots/types';
import { COVER_FIXTURES } from '../test/covers/fixtures';
import { FAN_FIXTURES } from '../test/fans/fixtures';
import { MEDIA_FIXTURES } from '../test/cards/media/fixtures';
import { cardStates, sensorCardHass } from '../test/cards/sensor/fixtures';
import { multisensor, outsideTemperature } from '../test/devices/fixtures';
import { lockCells } from '../test/cards/lock/fixtures';
import { alarmCells } from '../test/cards/alarm/fixtures';

/** A static entity of the 0.6 domains for the pickers (switch, script). */
const toggle = (entity_id: string, state: string, friendly_name: string) =>
  ({ entity_id, state, attributes: { friendly_name }, last_changed: '2026-12-03T14:02:00Z', last_updated: '2026-12-03T14:02:00Z', context: { id: '', parent_id: null, user_id: null } }) as const;

/**
 * The covers, fans and media players the editor pickers offer (the fixture states, static), the real demo ones in the
 * Living Room; for the 0.6 editors a switch, a script, the lock fixtures and the alarm panels (one per entity); for 0.7
 * a number (one with a huge range), a select and a person.
 */
const EXTRA = [
  ...[...Object.values(COVER_FIXTURES), ...Object.values(FAN_FIXTURES), ...Object.values(MEDIA_FIXTURES)].map((make) => make()),
  toggle('switch.decorative_lights', 'on', 'Decorative Lights'),
  toggle('script.goodnight', 'off', 'Goodnight'),
  ...lockCells().map((c) => c.stateObj),
  ...alarmCells().map((c) => c.stateObj),
  // 0.7: a number, a select and a person (the number and select tiles, the generic badge).
  { ...toggle('input_number.comfort', '19.5', 'Comfort'), attributes: { friendly_name: 'Comfort', min: 15, max: 25, step: 0.5, unit_of_measurement: '°C', mode: 'slider' } },
  { ...toggle('number.counter', '3', 'Counter'), attributes: { friendly_name: 'Counter', min: 0, max: 9223372036854775807, step: 1 } },
  { ...toggle('select.speed', 'low', 'Speed'), attributes: { friendly_name: 'Speed', options: ['low', 'medium', 'high'] } },
  { ...toggle('person.resident', 'home', 'Resident'), attributes: { friendly_name: 'Resident' } },
];

/** Two made-up users for the confirmation exemptions (HA lists them through config/auth/list; a system user is left out). */
const USERS = [
  { id: 'dev-user-1', name: 'Alex', is_active: true, system_generated: false },
  { id: 'dev-user-2', name: 'Sam', is_active: true, system_generated: false },
  { id: 'dev-user-system', name: 'Supervisor', is_active: true, system_generated: true },
];
const IN_ROOM = [
  'cover.hall_window',
  'cover.living_room_window',
  'fan.living_room_fan',
  'fan.lh_fixture_ten',
  'fan.lh_fixture_onoff',
  'media_player.living_room',
  'media_player.lounge_room',
];

/** The sensor card states (with their fake history) and the Multisensor and Outside Temperature devices. */
const SENSORS = cardStates();
const { connection } = sensorCardHass(SENSORS);
const DEVICES = [multisensor(), outsideTemperature()];

/**
 * The harness hass with the room registry plus the covers, fans, media players, sensors and devices, so every editor
 * can pick and list them.
 */
function withDomains(hass: HomeAssistant, ids: Record<string, string>): HomeAssistant {
  const h = withRegistry(hass, ids);
  const states = { ...h.states };
  for (const s of EXTRA) states[s.entity_id] = s as unknown as (typeof states)[string];
  const entities = { ...h.entities };
  for (const id of IN_ROOM) entities[id] = { entity_id: id, platform: 'demo', area_id: 'living_room' };
  const merged = sensorCardHass(SENSORS, { ...h, states, entities }, connection).hass;
  const merge = <K extends 'states' | 'entities' | 'devices' | 'areas'>(key: K) => Object.assign({}, merged[key], ...DEVICES.map((d) => d[key])) as HomeAssistant[K];
  // The auth user list for the action editors' exemptions; every registry read (a lock's default_code) answers empty.
  const callWS = async <T,>(msg: Record<string, unknown>): Promise<T> => (msg.type === 'config/auth/list' ? USERS : { options: {} }) as T;
  return { ...merged, states: merge('states'), entities: merge('entities'), devices: merge('devices'), areas: merge('areas'), callWS };
}

/** Home Assistant's own editor theme variables (default light and dark theme), so the editors look as in the HA card editor. */
const HA_THEMES = {
  light: '--primary-color:#03a9f4;--text-primary-color:#fff;--primary-text-color:#212121;--secondary-text-color:#727272;--divider-color:rgba(0,0,0,.12);--card-background-color:#fff;background:#fff;color:#212121',
  dark: '--primary-color:#03a9f4;--text-primary-color:#fff;--primary-text-color:#e1e1e1;--secondary-text-color:#9b9b9b;--divider-color:rgba(225,225,225,.12);--card-background-color:#1c1c1c;background:#1c1c1c;color:#e1e1e1',
};

type Editable = HTMLElement & { setConfig(c: Record<string, unknown>): void; hass?: HomeAssistant };

/** The saved config as YAML, the way the HA code editor shows it (small objects only: strings, numbers, booleans, lists, maps). */
function yaml(v: unknown, indent = ''): string {
  if (Array.isArray(v)) return v.map((x) => `\n${indent}- ${yaml(x, `${indent}  `).replace(/^\n\s*/, '')}`).join('');
  if (v && typeof v === 'object')
    return Object.entries(v)
      .map(([k, x]) => `\n${indent}${k}:${x && typeof x === 'object' ? yaml(x, `${indent}  `) : ` ${x}`}`)
      .join('');
  return String(v);
}

/**
 * The editor demo: per card its visual editor (in HA's light or dark editor theme), the card it configures and the
 * YAML the editor saves, updated on every config-changed. Nothing talks to Home Assistant.
 */
export const mount: SlotMount = ({ container, hass, ids, onHass }) => {
  const demos: [string, string, string, Record<string, unknown>, number][] = [
    ['Light card', TAGS.lightEditor, TAGS.light, { type: CARD_TYPES.light, entity: ids.colourTemp }, 360],
    ['Cover card', TAGS.coverEditor, TAGS.cover, { type: CARD_TYPES.cover, entity: 'cover.living_room_window' }, 360],
    ['Fan card', TAGS.fanEditor, TAGS.fan, { type: CARD_TYPES.fan, entity: 'fan.lh_fixture_ten' }, 360],
    ['Media card', TAGS.mediaEditor, TAGS.media, { type: CARD_TYPES.media, entity: 'media_player.lounge_room' }, 360],
    [
      'Sensor card',
      TAGS.sensorEditor,
      TAGS.sensor,
      { type: CARD_TYPES.sensor, entity: 'sensor.lh_fixture_threshold', thresholds: [{ below: 19, colour: 'cool' }, { above: 22, colour: 'warn' }] },
      400,
    ],
    ['Device card', TAGS.deviceEditor, TAGS.device, { type: CARD_TYPES.device, device: 'multisensor' }, 400],
    ['Tile', TAGS.tileEditor, TAGS.tile, { type: CARD_TYPES.tile, entity: ids.colourTemp }, 360],
    [
      'Compact tile with actions',
      TAGS.tileEditor,
      TAGS.tile,
      {
        type: CARD_TYPES.tile,
        entity: ids.colourTemp,
        size: 'compact',
        controls: 'slider',
        icon: 'mdi:ceiling-light',
        hold_action: { action: 'navigate', navigation_path: '/lovelace/lights', confirmation: true },
        double_tap_action: { action: 'perform-action', perform_action: 'light.turn_on', data: { brightness_pct: 100 } },
      },
      360,
    ],
    ['Switch tile', TAGS.tileEditor, TAGS.tile, { type: CARD_TYPES.tile, entity: 'switch.decorative_lights', size: 'compact' }, 360],
    ['Lock tile', TAGS.tileEditor, TAGS.tile, { type: CARD_TYPES.tile, entity: 'lock.lh_fixture_front_door' }, 360],
    ['Sensor tile', TAGS.tileEditor, TAGS.tile, { type: CARD_TYPES.tile, entity: 'sensor.lh_fixture_ramp', hours_to_show: 12 }, 360],
    ['Number tile', TAGS.tileEditor, TAGS.tile, { type: CARD_TYPES.tile, entity: 'input_number.comfort', controls: 'slider' }, 360],
    ['Huge range number tile', TAGS.tileEditor, TAGS.tile, { type: CARD_TYPES.tile, entity: 'number.counter' }, 360],
    ['Select tile', TAGS.tileEditor, TAGS.tile, { type: CARD_TYPES.tile, entity: 'select.speed' }, 360],
    ['Legacy controls tile', TAGS.tileEditor, TAGS.tile, { type: CARD_TYPES.tile, entity: ids.colourTemp, controls: { modes: ['brightness', 'white'], effects: false } }, 360],
    ['Badge', TAGS.badgeEditor, TAGS.badge, { type: CARD_TYPES.badge, entity: ids.colourTemp }, 360],
    ['Badge with show keys and colour', TAGS.badgeEditor, TAGS.badge, { type: CARD_TYPES.badge, entity: ids.colourTemp, show_state: false, color: 'primary' }, 360],
    ['Icon only badge (0.6)', TAGS.badgeEditor, TAGS.badge, { type: CARD_TYPES.badge, entity: ids.colourTemp, icon_only: true }, 360],
    ['Select badge', TAGS.badgeEditor, TAGS.badge, { type: CARD_TYPES.badge, entity: 'select.speed' }, 360],
    ['Person badge', TAGS.badgeEditor, TAGS.badge, { type: CARD_TYPES.badge, entity: 'person.resident' }, 360],
    ['Lock card', TAGS.lockEditor, TAGS.lock, { type: CARD_TYPES.lock, entity: 'lock.lh_fixture_front_door' }, 360],
    ['Alarm card', TAGS.alarmEditor, TAGS.alarm, { type: CARD_TYPES.alarm, entity: 'alarm_control_panel.lh_fixture_security' }, 400],
    ['Person card (1.0)', TAGS.personEditor, TAGS.person, { type: CARD_TYPES.person, entity: 'person.resident' }, 360],
    ['Chips (1.0)', TAGS.chipsEditor, TAGS.chips, { type: CARD_TYPES.chips, entities: ['person.resident'] }, 360],
    ['Heading (1.0)', TAGS.headingEditor, TAGS.heading, { type: CARD_TYPES.heading, title: 'Heading' }, 360],
    ['Entity card (1.0)', TAGS.entityEditor, TAGS.entity, { type: CARD_TYPES.entity, entity: 'sensor.lh_fixture_ramp' }, 360],
    ['Vacuum card (1.0)', TAGS.vacuumEditor, TAGS.vacuum, { type: CARD_TYPES.vacuum, entity: 'vacuum.robot' }, 360],
    ['Mower card (1.0)', TAGS.mowerEditor, TAGS.mower, { type: CARD_TYPES.mower, entity: 'lawn_mower.garden' }, 360],
    ['Valve card (1.0)', TAGS.valveEditor, TAGS.valve, { type: CARD_TYPES.valve, entity: 'valve.garden' }, 360],
    ['Update card (1.0)', TAGS.updateEditor, TAGS.update, { type: CARD_TYPES.update, entity: 'update.core' }, 360],
    ['Weather card (1.0)', TAGS.weatherEditor, TAGS.weather, { type: CARD_TYPES.weather, entity: 'weather.home' }, 360],
    ['Camera card (1.0)', TAGS.cameraEditor, TAGS.camera, { type: CARD_TYPES.camera, entity: 'camera.front_door' }, 360],
    ['Picture card (1.0)', TAGS.pictureEditor, TAGS.picture, { type: CARD_TYPES.picture, entity: 'camera.front_door' }, 360],
    ['To-do card (1.0)', TAGS.todoEditor, TAGS.todo, { type: CARD_TYPES.todo, entity: 'todo.shopping' }, 360],
    ['Room card', TAGS.roomEditor, TAGS.room, { type: CARD_TYPES.room, source: 'area', area: 'living_room', power_entity: ids.group }, 560],
  ];
  const withAreas = (h: HomeAssistant) => withDomains(h, ids);
  const live: Editable[] = [];
  container.style.flexDirection = 'column';

  const theme = document.createElement('label');
  theme.className = 'lang';
  theme.innerHTML = 'Editor theme <select><option value="light">HA light</option><option value="dark">HA dark</option></select>';
  container.append(theme);
  const panels: HTMLElement[] = [];
  theme.querySelector('select')!.addEventListener('change', (e) => {
    const v = (e.target as HTMLSelectElement).value as keyof typeof HA_THEMES;
    for (const p of panels) p.style.cssText = `${p.dataset.base};${HA_THEMES[v]}`;
  });

  for (const [label, editorTag, cardTag, config, width] of demos) {
    const heading = document.createElement('p');
    heading.className = 'note';
    heading.textContent = `${label} editor`;
    const row = document.createElement('div');
    row.dataset.editor = editorTag;
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start;width:100%';

    const panel = document.createElement('div');
    panel.className = 'editor-panel';
    panel.dataset.base = 'width:420px;max-width:100%;box-sizing:border-box;padding:8px 16px 16px;border-radius:12px;font:14px/1.4 Roboto, Noto Sans, sans-serif';
    panel.style.cssText = `${panel.dataset.base};${HA_THEMES.light}`;
    panels.push(panel);
    const editor = document.createElement(editorTag) as Editable;
    editor.hass = withAreas(hass);
    editor.setConfig(config);
    panel.append(editor);

    const side = document.createElement('div');
    side.style.cssText = `display:flex;flex-direction:column;gap:12px;width:${width}px;max-width:100%`;
    const card = document.createElement(cardTag) as Editable;
    card.setConfig(config);
    card.hass = withAreas(hass);
    const out = document.createElement('pre');
    out.style.cssText = 'margin:0;background:#11151c;border-radius:12px;padding:12px;font:12px/1.5 ui-monospace, Consolas, monospace;color:#cfd6e0';
    out.textContent = yaml(config).trim();
    editor.addEventListener('config-changed', (e) => {
      const next = (e as CustomEvent).detail.config as Record<string, unknown>;
      // As HA's card dialog: the saved config goes back into the editor.
      editor.setConfig(next);
      out.textContent = yaml(next).trim();
      try {
        card.setConfig(next);
      } catch (err) {
        out.textContent += `\n# card: ${(err as Error).message}`;
      }
    });
    side.append(card, out);
    row.append(panel, side);
    container.append(heading, row);
    live.push(editor, card);
  }
  onHass((next) => {
    const h = withAreas(next);
    for (const el of live) el.hass = h;
  });
};
