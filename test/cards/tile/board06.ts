import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import type { Call } from './helpers';

/**
 * The 0.6 tile board set (TilesDark and TilesLight, `ALL`): one state per row of the gate 1 boards, every domain. The
 * light, cover, sensor, switch, lock and alarm rows are the real test HA states the boards caption (2026.11.2); the
 * button, scene and script rows are the lh_fixture states, labelled; the long name is the board's fixture name. Used by
 * the H1 tests and the dev harness grid. `formatEntityState` returns HA's English words for these states. The cover and
 * media rows carry an `lh_board_` id: the harness page has cover and media fixtures with the real ids, and the shared
 * writers are per entity id, so the board's calls would otherwise go to those fixtures' hass.
 */
/** The board's clock: now, so relative times read as on the boards (tests freeze the clock themselves). */
const NOW = Date.now();
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();

const make = (entity_id: string, state: string, attributes: Record<string, unknown>, changedAgo = 3_600_000): HassEntity =>
  ({ entity_id, state, attributes, last_changed: iso(changedAgo), last_updated: iso(changedAgo), context: { id: entity_id, parent_id: null, user_id: null } }) as unknown as HassEntity;

/** The rows, keyed as the boards key them. */
export const BOARD = {
  lamp: () => make('light.kitchen_lights', 'on', { friendly_name: 'Kitchen Lights', supported_color_modes: ['hs'], color_mode: 'hs', hs_color: [345, 75], rgb_color: [255, 64, 112], brightness: 180, supported_features: 0 }),
  ct: () => make('light.ceiling_lights', 'on', { friendly_name: 'Ceiling Lights', supported_color_modes: ['color_temp'], color_mode: 'color_temp', color_temp_kelvin: 3000, brightness: 180, supported_features: 0 }),
  loff: () => make('light.bed_light', 'off', { friendly_name: 'Bed Light', supported_color_modes: ['brightness'], supported_features: 0 }),
  cov: () => make('cover.lh_board_living_room_window', 'open', { friendly_name: 'Living Room Window', supported_features: 15, current_position: 70 }),
  covc: () => make('cover.kitchen_window', 'closed', { friendly_name: 'Kitchen Window', supported_features: 3 }),
  fan: () => make('fan.living_room_fan', 'on', { friendly_name: 'Living Room Fan', supported_features: 49, percentage: 50, percentage_step: 1 }),
  med: () =>
    make('media_player.lh_board_kitchen', 'playing', {
      friendly_name: 'Kitchen',
      supported_features: 152463,
      volume_level: 1,
      is_volume_muted: false,
      media_content_type: 'music',
      media_title: 'I Wanna Be A Hippy (Flamman & Abraxas Radio Mix)',
      media_artist: 'Technohead',
    }),
  spk: () => make('sensor.total_energy_kwh', '1876.00', { friendly_name: 'Total energy 1', unit_of_measurement: 'kWh', device_class: 'energy', state_class: 'total_increasing' }),
  spt: () => make('sensor.outside_temperature', '15.6', { friendly_name: 'Outside Temperature', unit_of_measurement: '°C', device_class: 'temperature', state_class: 'measurement' }),
  door: () => make('binary_sensor.lh_fixture_door', 'on', { friendly_name: 'Front Door', device_class: 'door' }),
  mot: () => make('binary_sensor.movement_backyard', 'off', { friendly_name: 'Movement Backyard', device_class: 'motion' }),
  swon: () => make('switch.decorative_lights', 'on', { friendly_name: 'Decorative Lights' }),
  swoff: () => make('switch.ac', 'off', { friendly_name: 'AC', device_class: 'outlet' }),
  ib: () => make('input_boolean.lh_fixture_available', 'on', { friendly_name: 'lh_fixture_available' }),
  btn: () => make('button.push', 'unknown', { friendly_name: 'Push' }),
  btn2: () => make('button.push_pressed', iso(180_000), { friendly_name: 'Push' }),
  inb: () => make('input_button.lh_fixture_press', iso(7_200_000), { friendly_name: 'Chime' }),
  scn: () => make('scene.lh_fixture_evening', iso(18_000_000), { friendly_name: 'Evening' }),
  scr: () => make('script.lh_fixture_goodnight', 'on', { friendly_name: 'Goodnight' }),
  scri: () => make('script.lh_fixture_goodnight_idle', 'off', { friendly_name: 'Goodnight' }),
  lkl: () => make('lock.front_door', 'locked', { friendly_name: 'Front Door', supported_features: 0 }),
  lku: () => make('lock.kitchen_door', 'unlocked', { friendly_name: 'Kitchen Door', supported_features: 0 }),
  lkj: () => make('lock.poorly_installed_door', 'jammed', { friendly_name: 'Poorly Installed Door', supported_features: 0 }),
  lkc: () => make('lock.back_door', 'unlocked', { friendly_name: 'Back Door', supported_features: 0, code_format: '^\\d{4}$' }),
  alm: () => make('alarm_control_panel.security', 'disarmed', { friendly_name: 'Security', supported_features: 63, code_format: 'number', code_arm_required: true }),
  alma: () => make('alarm_control_panel.security_away', 'armed_away', { friendly_name: 'Security', supported_features: 63 }),
  almr: () => make('alarm_control_panel.lh_fixture_arming', 'arming', { friendly_name: 'Security', supported_features: 63 }),
  almt: () => make('alarm_control_panel.lh_fixture_triggered', 'triggered', { friendly_name: 'Security', supported_features: 63 }),
  almb: () => make('alarm_control_panel.lh_fixture_bypass', 'armed_custom_bypass', { friendly_name: 'Security', supported_features: 63 }),
  una: () => make('switch.lh_fixture_unavailable', 'unavailable', { friendly_name: 'Decorative Lights' }),
  long: () => make('light.lh_fixture_dining_table_lamp_1', 'on', { friendly_name: 'Dining Room Table Lamp 1', supported_color_modes: ['color_temp'], color_mode: 'color_temp', color_temp_kelvin: 3000, brightness: 180 }),
};

export type BoardKey = keyof typeof BOARD;

/** The board's row order (`ALL`), the extra code lock and the bypass alarm last. */
export const BOARD_ORDER: BoardKey[] = ['lamp', 'ct', 'loff', 'cov', 'covc', 'fan', 'med', 'spk', 'spt', 'door', 'mot', 'swon', 'swoff', 'ib', 'btn', 'btn2', 'inb', 'scn', 'scr', 'scri', 'lkl', 'lku', 'lkj', 'alm', 'alma', 'almr', 'almt', 'una', 'long', 'lkc', 'almb'];

/** The gate 1 widths (plan 2.4.9): a third, half, the forced sparkline minimum, just over 250 and full of a 384 px section. */
export const GATE_WIDTHS = [122.7, 188, 206, 253, 384] as const;

const WORDS: Record<string, string> = {
  on: 'On',
  off: 'Off',
  unavailable: 'Unavailable',
  unknown: 'Unknown',
  locked: 'Locked',
  unlocked: 'Unlocked',
  locking: 'Locking',
  unlocking: 'Unlocking',
  jammed: 'Jammed',
  open: 'Open',
  opening: 'Opening',
  closed: 'Closed',
  disarmed: 'Disarmed',
  armed_home: 'Armed home',
  armed_away: 'Armed away',
  armed_night: 'Armed night',
  armed_vacation: 'Armed vacation',
  armed_custom_bypass: 'Armed custom bypass',
  arming: 'Arming',
  pending: 'Pending',
  disarming: 'Disarming',
  triggered: 'Triggered',
  playing: 'Playing',
};

/** HA's formatted state for the board rows (English): words, sensor numbers with their unit, binary sensor classes. */
export function formatState(s: HassEntity): string {
  const domain = s.entity_id.split('.')[0];
  if (domain === 'sensor' && s.state !== 'unavailable' && s.state !== 'unknown') {
    const n = Number(s.state);
    const dp = (s.state.split('.')[1] ?? '').length;
    const text = Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }) : s.state;
    return s.attributes.unit_of_measurement ? `${text} ${s.attributes.unit_of_measurement}` : text;
  }
  if (domain === 'binary_sensor') {
    const cls = s.attributes.device_class;
    if (cls === 'door') return s.state === 'on' ? 'Open' : 'Closed';
    if (cls === 'motion') return s.state === 'on' ? 'Detected' : 'Clear';
  }
  return WORDS[s.state] ?? s.state;
}

export interface BoardHass {
  hass: HomeAssistant;
  states: Record<string, HassEntity>;
  calls: Call[];
  ids: Record<BoardKey, string>;
  update(id: string, patch: { state?: string; attributes?: Record<string, unknown> }): HomeAssistant;
}

/** A fake hass over the board rows; calls are recorded and resolve at once (or reject while `fail` is set). */
export function boardHass(opts: { darkMode?: boolean; fail?: () => boolean; userId?: string } = {}): BoardHass {
  const states: Record<string, HassEntity> = {};
  const ids = {} as Record<BoardKey, string>;
  for (const [key, mk] of Object.entries(BOARD) as [BoardKey, () => HassEntity][]) {
    const s = mk();
    states[s.entity_id] = s;
    ids[key] = s.entity_id;
  }
  const calls: Call[] = [];
  const build = (): HomeAssistant =>
    ({
      states: { ...states },
      entities: {},
      devices: {},
      areas: {},
      config: { unit_system: { temperature: '°C' }, time_zone: 'Europe/Amsterdam' },
      language: 'en',
      locale: { language: 'en', number_format: 'language', time_format: 'language' },
      themes: { darkMode: opts.darkMode ?? true },
      user: { id: opts.userId ?? 'user-1', is_admin: true },
      formatEntityState: formatState,
      callWS: async () => ({ options: {} }),
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        calls.push({ domain, service, data });
        if (opts.fail?.()) throw new Error('fail');
      },
    }) as unknown as HomeAssistant;
  const api: BoardHass = {
    hass: build(),
    states,
    calls,
    ids,
    update(id, patch) {
      const s = states[id];
      states[id] = { ...s, ...(patch.state ? { state: patch.state } : {}), attributes: { ...s.attributes, ...(patch.attributes ?? {}) } } as HassEntity;
      api.hass = build();
      return api.hass;
    },
  };
  return api;
}

export const BOARD_NOW = NOW;
