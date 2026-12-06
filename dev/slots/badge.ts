import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { TAGS } from '../../src/const';
import type { LightFixtureName } from '../../test/fixtures/lights';
import { coverIds } from '../../test/covers/fixtures';
import { EXTRA } from '../../test/cards/tile/domains';
import type { SlotContext, SlotMount } from './types';
import { mediaIds } from '../../test/cards/media/fixtures';
import { COVER_SHOWN, FAN_SHOWN, GROUNDS, LONG_SENSOR_NAME, MEDIA_SHOWN, SENSOR_SHOWN, domainCaption, domainSource, glassColumn, labelled, sensorSource } from './tile';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** A pill and a round badge of `entity` in one labelled row. */
function badgeRow(parent: HTMLElement, label: string, entity: string, glass: 'dark' | 'light', hass: HomeAssistant, list: Card[], extra: Record<string, unknown> = {}): void {
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;align-items:center;gap:10px';
  for (const icon_only of [false, true]) {
    const badge = document.createElement(TAGS.badge) as Card;
    badge.setConfig({ type: `custom:${TAGS.badge}`, entity, icon_only, tap_action: 'sheet', ...extra, look: { glass } });
    badge.dataset.fixture = label;
    badge.dataset.entity = entity;
    badge.dataset.round = String(icon_only);
    badge.hass = hass;
    list.push(badge);
    row.append(badge);
  }
  labelled(parent, label, row);
}

/**
 * Long-name pill badges of each domain (the gate 3 fix: at 390 px the name ellipsizes and the page does not scroll
 * sideways). `container` gets one wrapping row per glass; the Playwright check mounts this into a 390 px page.
 */
export function mountLongNames(container: HTMLElement, ctx: SlotContext, glasses: readonly ('dark' | 'light')[] = ['dark', 'light']): void {
  const domains = domainSource(ctx);
  const lights: Card[] = [];
  const others: Card[] = [];
  // Names longer than a 390 px row: the fixture names, and longer ones through the `name` option.
  const LONG = 'Upstairs Guest Bathroom Skylight Over The Bathtub Left Side Near The Window';
  const items: [string, string, Record<string, unknown>][] = [
    [ctx.ids.colourHs, 'light', { name: `${LONG} Lights` }],
    [EXTRA.coverLong().entity_id, 'cover', {}],
    [coverIds.longName, 'cover', { name: `${LONG} Blind` }],
    [EXTRA.fanLong().entity_id, 'fan', {}],
    [EXTRA.fanLong().entity_id, 'fan', { name: `${LONG} Ceiling Fan` }],
  ];
  for (const glass of glasses) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    row.dataset.long = 'true';
    // A view's badge row: wrapping, as HA lays out badges.
    row.style.cssText = `display:flex;flex-wrap:wrap;gap:8px;padding:12px;border-radius:16px;background:${glass === 'dark' ? '#0b0e14' : '#e7e9ee'}`;
    for (const [entity, domain, extra] of items) {
      const badge = document.createElement(TAGS.badge) as Card;
      badge.setConfig({ type: `custom:${TAGS.badge}`, entity, tap_action: 'sheet', look: { glass }, ...extra });
      badge.dataset.entity = entity;
      badge.dataset.domain = domain;
      const hass = domain === 'light' ? ctx.hass : domains.hass;
      badge.hass = hass;
      (domain === 'light' ? lights : others).push(badge);
      row.append(badge);
    }
    container.append(row);
  }
  ctx.onHass((hass) => lights.forEach((c) => (c.hass = hass)));
  domains.onHass((hass) => others.forEach((c) => (c.hass = hass)));
}

/**
 * Long-name media pill badges, in their own wrapping row (`data-long-media`, so the gate 3 long-name rows keep their
 * five badges): the long-title fixture's name and a longer one through `name`, for the 390 px check (plan 2.6).
 */
function mountLongMedia(container: HTMLElement, hass: HomeAssistant, glass: 'dark' | 'light', list: Card[]): void {
  const row = document.createElement('div');
  row.dataset.glass = glass;
  row.dataset.longMedia = 'true';
  row.style.cssText = `display:flex;flex-wrap:wrap;gap:8px;padding:12px;border-radius:16px;background:${glass === 'dark' ? '#0b0e14' : '#e7e9ee'}`;
  for (const extra of [{}, { name: 'Upstairs Guest Bathroom Ceiling Speaker Over The Bathtub Left Side Near The Window' }]) {
    const badge = document.createElement(TAGS.badge) as Card;
    badge.setConfig({ type: `custom:${TAGS.badge}`, entity: mediaIds.long_title, tap_action: 'sheet', look: { glass }, ...extra });
    badge.dataset.entity = mediaIds.long_title;
    badge.dataset.domain = 'media';
    badge.hass = hass;
    list.push(badge);
    row.append(badge);
  }
  container.append(row);
}

/**
 * Long-name sensor pill badges, in their own wrapping row (`data-long-sensor`, so the gate 3 long-name rows keep their
 * five badges): a real long demo name and a longer one through `name`, for the 390 px check (plan 2.8).
 */
function mountLongSensors(container: HTMLElement, hass: HomeAssistant, glass: 'dark' | 'light', list: Card[]): void {
  const row = document.createElement('div');
  row.dataset.glass = glass;
  row.dataset.longSensor = 'true';
  row.style.cssText = `display:flex;flex-wrap:wrap;gap:8px;padding:12px;border-radius:16px;background:${glass === 'dark' ? '#0b0e14' : '#e7e9ee'}`;
  for (const extra of [{}, { name: LONG_SENSOR_NAME }]) {
    const badge = document.createElement(TAGS.badge) as Card;
    badge.setConfig({ type: `custom:${TAGS.badge}`, entity: 'sensor.backup_last_successful_automatic_backup_size', look: { glass }, ...extra });
    badge.dataset.entity = 'sensor.backup_last_successful_automatic_backup_size';
    badge.dataset.domain = 'sensor';
    badge.hass = hass;
    list.push(badge);
    row.append(badge);
  }
  container.append(row);
}

/** A neutral avatar for the person fixtures: an inline SVG picture, so the harness needs no image file. */
const AVATAR = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#5b7aa6"/><circle cx="32" cy="25" r="11" fill="#e9eef6"/><path d="M10 64c2-17 12-24 22-24s20 7 22 24z" fill="#e9eef6"/></svg>')}`;

/** HA's words for the matrix states (the harness hass has no formatEntityState of its own). */
const WORDS: Record<string, string> = {
  home: 'Home', not_home: 'Away', docked: 'Docked', cleaning: 'Cleaning', returning: 'Returning to dock', paused: 'Paused', idle: 'Idle', error: 'Error',
  unavailable: 'Unavailable', unknown: 'Unknown', closed: 'Closed', open: 'Open', on: 'On', off: 'Off', heat: 'Heat', recording: 'Recording', active: 'Active',
  light_speed: 'Light speed', ridiculous_speed: 'Ridiculous speed', ludicrous_speed: 'Ludicrous speed',
};

const entity = (id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id: id, state, attributes, last_changed: '2026-12-05T10:00:00Z', last_updated: '2026-12-05T10:00:00Z', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

/** The states of the 0.7 badge matrix (plan 2.3.1, the gate 1 "Derived and fixture states" table): sensors, person, vacuum, the generic domains, number and select. */
function matrixStates(): HassEntity[] {
  const out: HassEntity[] = [
    entity('sensor.outside_temperature', '15.6', { friendly_name: 'Outside Temperature', device_class: 'temperature', unit_of_measurement: '°C' }),
    entity('sensor.battery', '12', { friendly_name: 'Phone battery', device_class: 'battery', unit_of_measurement: '%' }),
    entity('sensor.power', '100', { friendly_name: 'Omvormer', device_class: 'power', unit_of_measurement: 'W' }),
    entity('sensor.price', '1,87', { friendly_name: 'Benzine' }),
    entity('sensor.cat', 'Ready', { friendly_name: 'Kattenbak' }),
    entity('sensor.humidity', '54', { friendly_name: 'Klimaat', device_class: 'humidity', unit_of_measurement: '%' }),
    entity('person.lh_fixture_person', 'home', { friendly_name: 'Person fixture', entity_picture: AVATAR }),
    entity('person.work', 'Work', { friendly_name: 'Person fixture', entity_picture: AVATAR }),
    entity('person.away', 'not_home', { friendly_name: 'Person fixture', entity_picture: AVATAR }),
    entity('person.test', 'unknown', { friendly_name: 'test' }),
    entity('valve.orchard', 'closed', { friendly_name: 'Orchard' }),
    entity('valve.garden', 'open', { friendly_name: 'Garden' }),
    entity('date.date', '2020-01-01', { friendly_name: 'Date', icon: 'mdi:calendar' }),
    entity('climate.heater', 'heat', { friendly_name: 'Heater' }),
    entity('climate.heater_off', 'off', { friendly_name: 'Heater off' }),
    entity('timer.kitchen', 'idle', { friendly_name: 'Kitchen timer' }),
    entity('timer.kitchen_on', 'active', { friendly_name: 'Kitchen timer', icon: 'mdi:power-sleep' }),
    entity('lawn_mower.mower', 'returning', { friendly_name: 'Mower' }),
    entity('lawn_mower.mower_docked', 'docked', { friendly_name: 'Mower docked' }),
    entity('camera.front', 'recording', { friendly_name: 'Front camera' }),
    entity('conversation.assist', 'unknown', { friendly_name: 'Assist' }),
    entity('select.lh_fixture_speed', 'ridiculous_speed', { friendly_name: 'Speed', options: ['light_speed', 'ridiculous_speed', 'ludicrous_speed'] }),
    entity('input_select.lh_fixture_program', 'Eco', { friendly_name: 'Program', options: ['Eco', 'Comfort', 'Boost', 'Away'] }),
    entity('number.temperature_setting', '22', { friendly_name: 'Temperature setting', device_class: 'temperature', unit_of_measurement: '°C', min: 15, max: 35, step: 1 }),
  ];
  for (const v of ['docked', 'cleaning', 'returning', 'paused', 'idle', 'error', 'unavailable']) out.push(entity(`vacuum.${v}`, v, { friendly_name: 'Demo vacuum 0 ground floor' }));
  return out;
}

/**
 * The hass of the matrix: the harness hass with the matrix states on top. A select pick is applied after 0.8 s as the
 * harness does for the other domains, so the optimistic pick, the echo and the choice list can be tried; every call
 * is logged by name only. The harness language is followed for the card texts (the state words stay English).
 */
function matrixSource(ctx: SlotContext): { readonly hass: HomeAssistant; onHass(l: (h: HomeAssistant) => void): void } {
  const states: Record<string, HassEntity> = {};
  for (const s of matrixStates()) states[s.entity_id] = s;
  const listeners: ((h: HomeAssistant) => void)[] = [];
  let base = ctx.hass;
  let hass = base;
  const publish = () => {
    hass = {
      ...base,
      states: { ...base.states, ...states },
      entities: { ...base.entities, 'climate.heater': { icon: 'mdi:power-sleep' } },
      config: { time_zone: 'Europe/Amsterdam', ...base.config, unit_system: { ...base.config?.unit_system, temperature: '°C' } },
      hassUrl: (path: string) => path,
      formatEntityState: (s: HassEntity, state?: string) => {
        const v = state ?? s.state;
        const unit = s.attributes.unit_of_measurement;
        return WORDS[v] ?? (unit ? `${v} ${unit}` : v);
      },
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        ctx.log(`${new Date().toLocaleTimeString()}  ${domain}.${service}`);
        const id = data.entity_id as string;
        if (service === 'select_option' && states[id]) {
          setTimeout(() => {
            states[id] = { ...states[id], state: String(data.option) };
            publish();
          }, 800);
        }
      },
    } as unknown as HomeAssistant;
    for (const l of listeners) l(hass);
  };
  ctx.onHass((next) => {
    base = next;
    publish();
  });
  publish();
  return {
    get hass() {
      return hass;
    },
    onHass: (l) => listeners.push(l),
  };
}

type Cfg = Record<string, unknown>;

/**
 * The 0.7 badge matrix on one glass (plan 2.3.1, 2.3.2; the H1 scratch harness of the gate 1 table): the show_* switches
 * of a sensor, person, vacuum, the fault rule and `color`, the generic state badge (D-15), number and select, and a
 * scrolling header row for the tap and drag checks. Kept in its own board (`data-board`, not `data-glass`), so the
 * per-domain rows and their axe scopes above stay as they are.
 */
function mountMatrix(container: HTMLElement, hass: HomeAssistant, glass: 'dark' | 'light', list: Card[], log: (line: string) => void): void {
  const board = document.createElement('div');
  board.dataset.board = glass;
  board.style.cssText = `display:flex;flex-direction:column;gap:10px;min-width:0;padding:20px;border-radius:20px;background:${GROUNDS[glass]};color:${glass === 'dark' ? '#f4f6fa' : '#10141b'}`;
  container.append(board);
  const caption = document.createElement('div');
  caption.textContent = `${glass} glass, the 0.7 badge matrix (show_* switches, person, vacuum, color, generic, number, select)`;
  caption.style.cssText = 'font-size:12px;opacity:.7';
  board.append(caption);

  const badge = (entityId: string, cfg: Cfg = {}): Card => {
    const el = document.createElement(TAGS.badge) as Card;
    el.setConfig({ type: `custom:${TAGS.badge}`, entity: entityId, look: { glass }, ...cfg });
    el.dataset.entity = entityId;
    el.hass = hass;
    list.push(el);
    return el;
  };
  const row = (label: string, ...badges: Card[]): HTMLElement => {
    const r = document.createElement('div');
    r.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;flex:1;min-width:0';
    r.append(...badges);
    labelled(board, label, r);
    return r;
  };

  domainCaption(board, 'show_name, show_state and show_icon (P6-TOK-1, P6-TOK-2)');
  const T = 'sensor.outside_temperature';
  const shows: [string, Cfg][] = [
    ['name, state, icon', {}], ['state, icon', { show_name: false }], ['name, icon', { show_state: false }], ['icon only', { show_name: false, show_state: false }],
    ['icon_only alias', { icon_only: true }], ['no icon', { show_icon: false }], ['state, no icon', { show_name: false, show_icon: false }],
    ['name, no icon', { show_state: false, show_icon: false }], ['nothing shown', { show_name: false, show_state: false, show_icon: false }],
  ];
  for (const [label, cfg] of shows) row(label, badge(T, cfg));

  domainCaption(board, 'person (P6-COL-1): pill, state only, picture, round picture, round');
  for (const [label, id] of [['home', 'person.lh_fixture_person'], ['zone Work', 'person.work'], ['not_home', 'person.away'], ['unknown', 'person.test']] as const) {
    row(label, badge(id), badge(id, { show_name: false }), badge(id, { show_name: false, show_entity_picture: true }), badge(id, { icon_only: true, show_entity_picture: true }), badge(id, { icon_only: true }));
  }

  domainCaption(board, 'vacuum (P6-COL-2, P6-CHO-5): pill, state only, round');
  for (const v of ['docked', 'cleaning', 'returning', 'paused', 'idle', 'error', 'unavailable']) row(v, badge(`vacuum.${v}`), badge(`vacuum.${v}`, { show_name: false }), badge(`vacuum.${v}`, { icon_only: true }));

  domainCaption(board, 'fault rule and color (P6-COL-4): a warning or an error is never hidden');
  row('color wins?', badge('sensor.battery', { show_name: false, color: 'primary' }), badge('vacuum.error', { show_name: false, color: 'primary' }), badge('sensor.power', { show_name: false, color: 'accent' }));

  domainCaption(board, 'generic state badge (D-15)');
  row('valve', badge('valve.orchard'), badge('valve.orchard', { show_name: false }), badge('valve.orchard', { show_name: false, show_state: false }), badge('valve.garden', { color: 'primary' }));
  row('icons', badge('date.date'), badge('climate.heater'), badge('climate.heater', { show_name: false }), badge('climate.heater', { icon_only: true }));
  row('color', badge('climate.heater', { icon: 'cat', show_name: false }), badge('climate.heater', { icon: 'cat', show_name: false, color: 'primary' }), badge('climate.heater_off', { icon: 'cat', show_name: false, color: 'primary' }), badge('climate.heater', { icon: 'cat', show_name: false, color: 'state' }));
  row('active', badge('timer.kitchen', { icon: 'power', color: 'primary', show_name: false }), badge('timer.kitchen_on', { color: 'primary', show_name: false }), badge('lawn_mower.mower', { icon: 'fan', color: 'primary', show_name: false }), badge('lawn_mower.mower_docked', { icon: 'fan', color: 'primary', show_name: false }));
  row('camera, assist', badge('camera.front', { icon: 'speaker', color: 'primary', show_name: false }), badge('conversation.assist', { icon: 'speaker', color: 'primary', show_name: false }));

  domainCaption(board, 'number and select (a select tap opens the choice list; a pick shows at once and is applied after 0.8 s)');
  row('number', badge('number.temperature_setting'), badge('number.temperature_setting', { icon_only: true }));
  row('select', badge('select.lh_fixture_speed'), badge('select.lh_fixture_speed', { show_name: false }), badge('select.lh_fixture_speed', { icon_only: true }), badge('select.lh_fixture_speed', { name: 'Fan speed' }));
  row('input_select', badge('input_select.lh_fixture_program'), badge('input_select.lh_fixture_program', { show_name: false }));

  domainCaption(board, 'header row: scroll it sideways (a drag over 10 px is no tap), tap, hold and double tap');
  const header = document.createElement('div');
  header.dataset.header = glass;
  header.style.cssText = `overflow-x:auto;display:flex;gap:8px;padding:10px 16px;border-radius:16px;scrollbar-width:none;background:${glass === 'dark' ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.04)'}`;
  const tapped = { tap_action: 'more-info' };
  const items: [string, Cfg][] = [
    ['person.lh_fixture_person', { show_name: false, show_entity_picture: true, ...tapped }], ['sensor.battery', { show_name: false, ...tapped }], ['vacuum.docked', { show_name: false, ...tapped }],
    ['sensor.power', { show_name: false, color: 'accent', ...tapped }], ['sensor.price', { show_state: false, color: 'primary', icon: 'fuel', ...tapped }],
    ['sensor.cat', { color: 'primary', icon: 'cat', tap_action: 'more-info', hold_action: { action: 'more-info' }, double_tap_action: { action: 'more-info' } }],
    ['sensor.humidity', { show_state: false, color: 'primary', ...tapped }], [T, { icon_only: true, ...tapped }], ['select.lh_fixture_speed', {}],
  ];
  for (const [id, cfg] of items) {
    const el = badge(id, cfg);
    el.style.cssText = 'flex:none;min-width:fit-content';
    header.append(el);
  }
  header.addEventListener('hass-more-info', (e) => log(`${new Date().toLocaleTimeString()}  more-info ${(e as CustomEvent).detail.entityId}`));
  board.append(header);
}

/**
 * Dev harness slot of the badge: every light fixture state, then the cover, fan, media and sensor states of plan 2.6
 * and 2.8, on both glasses, pill and round (icon_only), and the long-name rows, then the 0.7 matrix (person, vacuum, generic, number, select, the show_* switches). `?domain=light|cover|fan|media|sensor|matrix`
 * shows one domain only, `?glass=dark|light` one glass (for screenshots). Sensor badges keep the default tap
 * (more-info, P4-CHO-18).
 */
export const mount: SlotMount = (ctx) => {
  const params = new URLSearchParams(location.search);
  const only = params.get('domain');
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  const lights: Card[] = [];
  const others: Card[] = [];
  const domains = domainSource(ctx);
  const sensors = sensorSource(ctx);
  const sensorBadges: Card[] = [];
  const matrix: Card[] = [];
  const matrixHass = matrixSource(ctx);
  for (const glass of glasses) {
    const col = glassColumn(ctx.container, glass, `${glass} glass, pill and round (tap opens the sheet)`);
    if (!only || only === 'light') {
      for (const [name, id] of Object.entries(ctx.ids) as [LightFixtureName, string][]) badgeRow(col, name, id, glass, ctx.hass, lights);
    }
    if (!only || only === 'cover') {
      domainCaption(col, 'covers');
      for (const [label, id] of COVER_SHOWN) badgeRow(col, label, id, glass, domains.hass, others);
    }
    if (!only || only === 'fan') {
      domainCaption(col, 'fans');
      for (const [label, id] of FAN_SHOWN) badgeRow(col, label, id, glass, domains.hass, others);
    }
    if (!only || only === 'media') {
      domainCaption(col, 'media players');
      for (const [label, id] of MEDIA_SHOWN) badgeRow(col, label, id, glass, domains.hass, others);
      const long = document.createElement('div');
      col.append(long);
      mountLongMedia(long, domains.hass, glass, others);
    }
    if (!only || only === 'sensor') {
      domainCaption(col, 'sensors and binary sensors (tap: more-info)');
      for (const [label, key] of SENSOR_SHOWN) {
        const st = sensors.states.find((c) => c.key === key)!;
        badgeRow(col, label, st.stateObj.entity_id, glass, sensors.hass, sensorBadges, { tap_action: 'more-info', ...(st.config ?? {}) });
      }
      const long = document.createElement('div');
      col.append(long);
      mountLongSensors(long, sensors.hass, glass, sensorBadges);
    }
    domainCaption(col, 'long names');
    const long = document.createElement('div');
    col.append(long);
    mountLongNames(long, ctx, [glass]);
    if (!only || only === 'matrix') {
      const board = document.createElement('div');
      // The header row scrolls inside the board: the board itself may shrink to the slot (a flex item of the wrapping slot).
      board.style.cssText = 'flex:1 1 100%;min-width:0';
      ctx.container.append(board);
      mountMatrix(board, matrixHass.hass, glass, matrix, ctx.log);
    }
  }
  ctx.onHass((hass) => lights.forEach((c) => (c.hass = hass)));
  domains.onHass((hass) => others.forEach((c) => (c.hass = hass)));
  sensors.onHass((hass) => sensorBadges.forEach((c) => (c.hass = hass)));
  matrixHass.onHass((hass) => matrix.forEach((c) => (c.hass = hass)));
};
