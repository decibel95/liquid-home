import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { TAGS } from '../../src/const';
import type { LightFixtureName } from '../../test/fixtures/lights';
import { coverIds } from '../../test/covers/fixtures';
import { createCoverSim } from '../../test/covers/sim';
import { applyFanCall, FAN_FIXTURES, fanIds, type FanState } from '../../test/fans/fixtures';
import { EXTRA } from '../../test/cards/tile/domains';
import { applyMediaCall, MEDIA_FIXTURES, mediaIds } from '../../test/cards/media/fixtures';
import { cardStates, sensorCardHass, type CardState } from '../../test/cards/sensor/fixtures';
import type { SlotContext, SlotMount } from './types';
import { mountBoard } from './tile-board';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Canvas grounds (CHO-14): dark glass over the dark harness page, light glass over the light canvas ground. */
export const GROUNDS = { dark: '#0b0e14', light: '#e7e9ee' } as const;

/** One column per glass, each on its own ground, with a caption. Shared with the badge slot. */
export function glassColumn(container: HTMLElement, glass: 'dark' | 'light', caption: string): HTMLElement {
  const col = document.createElement('div');
  col.dataset.glass = glass;
  col.style.cssText = `display:flex;flex-direction:column;gap:12px;padding:20px;border-radius:20px;background:${GROUNDS[glass]};color:${glass === 'dark' ? '#f4f6fa' : '#10141b'}`;
  const h = document.createElement('div');
  h.textContent = caption;
  h.style.cssText = 'font-size:12px;opacity:.7';
  col.append(h);
  container.append(col);
  return col;
}

/** A labelled row: fixture name beside the card. */
export function labelled(parent: HTMLElement, label: string, el: HTMLElement): void {
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;align-items:center;gap:10px';
  const tag = document.createElement('span');
  tag.textContent = label;
  tag.style.cssText = 'width:96px;flex:none;font-size:11px;opacity:.6';
  row.append(tag, el);
  parent.append(row);
}

/** The cover states the tile and badge slots show (plan 2.6: every cover kind, the D-15 cases, moving, unavailable). */
export const COVER_SHOWN: [string, string][] = [
  ['position', coverIds.hall],
  ['position closed', coverIds.hallClosed],
  ['opening, STOP', coverIds.hallOpening],
  ['tilt-only', coverIds.pergola],
  ['position + tilt', coverIds.living],
  ['toggle closed', coverIds.kitchen],
  ['toggle open', coverIds.kitchenOpen],
  ['garage', coverIds.garage],
  ['garage opening', coverIds.garageOpening],
  ['D-15 position', EXTRA.positionOnly().entity_id],
  ['D-15 moving', EXTRA.positionStopOpening().entity_id],
  ['D-15 open only', EXTRA.openOnly().entity_id],
  ['D-15 tilt', EXTRA.tiltOpenOnly().entity_id],
  ['unavailable', coverIds.unavailable],
  ['long name', coverIds.longName],
];

/** The fan states the tile and badge slots show (plan 2.6: speed, preset, preset-only, on/off-only, no TURN bits). */
export const FAN_SHOWN: [string, string][] = [
  ['speed 67', fanIds.pct67],
  ['speed off', fanIds.off],
  ['preset Auto', fanIds.presetAuto],
  ['preset-only', fanIds.presetOnly],
  ['on/off-only', fanIds.onoff],
  ['no TURN bits', EXTRA.noTurn().entity_id],
  ['off, no TURN_ON', EXTRA.offNoTurnOn().entity_id],
  ['unavailable', fanIds.unavailable],
  ['long name', fanIds.longName],
];

/**
 * The media states the tile and badge slots show (plan 2.6): the real demo players, every fixture state, the volume
 * kinds, on/off-only, no artwork, a long title, grouped, sources, sound modes, shuffle and repeat.
 */
export const MEDIA_SHOWN: [string, string][] = [
  ['demo kitchen', mediaIds.kitchen],
  ['demo living room', mediaIds.living_room],
  ['demo lounge room', mediaIds.lounge_room],
  ['demo group', mediaIds.group],
  ['playing', mediaIds.playing],
  ['paused', mediaIds.paused],
  ['buffering', mediaIds.buffering],
  ['idle', mediaIds.idle],
  ['standby', mediaIds.standby],
  ['off', mediaIds.off],
  ['off, no TURN_ON', mediaIds.off_no_turn_on],
  ['unavailable', mediaIds.unavailable],
  ['unknown', mediaIds.unknown],
  ['muted 35', mediaIds.muted],
  ['volume 35', mediaIds.volume_mid],
  ['volume step', mediaIds.volume_step],
  ['on/off-only', mediaIds.onoff_only],
  ['on/off-only off', mediaIds.onoff_off],
  ['no artwork', mediaIds.no_artwork],
  ['long title', mediaIds.long_title],
  ['grouped', mediaIds.grouped],
  ['tv sources', mediaIds.tv_sources],
  ['speaker modes', mediaIds.speaker_modes],
  ['shuffle repeat', mediaIds.shuffle_repeat],
];

/**
 * The hass for cover, fan and media tiles and badges: the harness hass with the cover sim on top (the gate 2 prototype's
 * simulated HA: echo 250 ms, motor 10 % per second), the fan fixtures (applied as HA's demo fan after 0.8 s) and the
 * derived EXTRA states (calls logged only) and the media fixtures (applied as a fake player after 0.8 s, as the media
 * slot). Every call is logged; the harness language is followed.
 */
export function domainSource(ctx: SlotContext): { readonly hass: HomeAssistant; onHass(l: (h: HomeAssistant) => void): void } {
  const log = (domain: string, service: string, data: Record<string, unknown>) =>
    ctx.log(`${new Date().toLocaleTimeString()}  ${domain}.${service} ${JSON.stringify(data)}`);
  const sim = createCoverSim({ travelMs: 4000, onCall: (c) => log(c.domain, c.service, c.data) });
  const fans: Record<string, FanState> = {};
  for (const make of Object.values(FAN_FIXTURES)) {
    const s = make();
    fans[s.entity_id] = s;
  }
  const extras: Record<string, HassEntity> = {};
  for (const make of Object.values(EXTRA)) {
    const s = make() as HassEntity;
    extras[s.entity_id] = s;
  }
  const players: Record<string, HassEntity> = {};
  for (const make of Object.values(MEDIA_FIXTURES)) {
    const s = make();
    players[s.entity_id] = s;
  }
  const listeners: ((h: HomeAssistant) => void)[] = [];
  let base = ctx.hass;
  let hass = base;
  const publish = () => {
    hass = {
      ...base,
      states: { ...base.states, ...sim.hass.states, ...(fans as unknown as Record<string, HassEntity>), ...extras, ...players },
      callService: async (domain: string, service: string, data: Record<string, unknown> = {}) => {
        const id = data.entity_id as string;
        if (domain === 'cover' && sim.hass.states[id]) return sim.hass.callService(domain, service, data);
        if (domain === 'fan' && fans[id]) {
          log(domain, service, data);
          setTimeout(() => {
            fans[id] = applyFanCall(fans[id], service, data);
            publish();
          }, 800);
          return;
        }
        if (domain === 'media_player' && players[id]) {
          log(domain, service, data);
          setTimeout(() => {
            players[id] = applyMediaCall(players[id], service, data);
            publish();
          }, 800);
          return;
        }
        if (extras[id]) return log(domain, service, data);
        return base.callService(domain, service, data);
      },
    } as HomeAssistant;
    for (const l of listeners) l(hass);
  };
  sim.onHass(publish);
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

/**
 * The sensor states the tile and badge slots show (plan 2.8, the gate 1 SensorTiles board): the sensor card fixtures
 * (test/cards/sensor/fixtures.ts) plus Front Door closed, derived from the open door. Label, state key and the extra
 * config (thresholds come with the fixture).
 */
export const SENSOR_SHOWN: [string, string][] = [
  ['temperature', 'temperature'],
  ['humidity', 'humidity'],
  ['power', 'power'],
  ['energy', 'energy'],
  ['gas', 'gas'],
  ['negative', 'negative'],
  ['ramp', 'ramp'],
  ['band cool', 'threshold_cool'],
  ['band normal', 'threshold_normal'],
  ['band warn', 'threshold_warn'],
  ['battery 12', 'battery_12'],
  ['battery 99', 'battery_99'],
  ['battery 8', 'battery_8'],
  ['enum', 'enum'],
  ['timestamp', 'timestamp'],
  ['text', 'text'],
  ['long value', 'long_value'],
  ['no unit', 'no_unit'],
  ['no history', 'no_history'],
  ['unavailable', 'unavailable'],
  ['unknown', 'unknown_empty'],
  ['unknown, past', 'unknown_past'],
  ['motion on', 'motion_on'],
  ['moisture off', 'moisture_off'],
  ['moisture on', 'moisture_on'],
  ['door open', 'door_open'],
  ['door closed', 'door_closed'],
  ['smoke', 'smoke'],
  ['battery low', 'battery_low'],
  ['connectivity off', 'connectivity_off'],
  ['charging off', 'charging_off'],
  ['binary unavailable', 'binary_unavailable'],
];

/** Every sensor state of the slots: the sensor card fixtures plus the derived closed door. */
export function sensorStates(): CardState[] {
  const all = cardStates();
  const open = all.find((c) => c.key === 'door_open')!;
  return [
    ...all,
    { ...open, key: 'door_closed', stateObj: { ...open.stateObj, entity_id: 'binary_sensor.lh_fixture_door_closed', state: 'off' }, expect: { value: 'Closed', spark: 'none', band: 'plain' } },
  ];
}

/**
 * The hass for sensor tiles and badges: the harness hass with the sensor states on top and one fake history connection
 * (test/cards/sensor/fake-connection.ts) that serves their series, as the sensor slot. Nothing talks to Home Assistant.
 */
export function sensorSource(ctx: SlotContext): { readonly hass: HomeAssistant; states: CardState[]; onHass(l: (h: HomeAssistant) => void): void } {
  const states = sensorStates();
  const { hass: first, connection } = sensorCardHass(states, ctx.hass);
  let hass = first;
  const listeners: ((h: HomeAssistant) => void)[] = [];
  ctx.onHass((next) => {
    hass = sensorCardHass(states, next, connection).hass;
    for (const l of listeners) l(hass);
  });
  return {
    get hass() {
      return hass;
    },
    states,
    onHass: (l) => listeners.push(l),
  };
}

/** A long sensor name for the 390 px check (the fixture's own long name, and longer through `name`). */
export const LONG_SENSOR_NAME = 'Upstairs Guest Bathroom Skylight Over The Bathtub Left Side Near The Window Temperature';

/** A caption between the domains of a glass column. */
export function domainCaption(col: HTMLElement, label: string): void {
  const h = document.createElement('div');
  h.textContent = label;
  h.style.cssText = 'font-size:12px;opacity:.7;margin-top:8px';
  col.append(h);
}

/**
 * Dev harness slot of the tile: every light fixture state, then the cover, fan, media and sensor states of plan 2.6 and
 * 2.8, on both glasses, and long-name sensor tiles (`data-long-sensor`, for the 390 px check).
 * `?domain=light|cover|fan|media|sensor` shows one domain only, `?glass=dark|light` one glass (for screenshots).
 */
export const mount: SlotMount = (ctx) => {
  const params = new URLSearchParams(location.search);
  // The 0.6 board grid (every domain, both sizes, the gate widths) and the interaction rows: `?board06`.
  if (params.has('board06')) return mountBoard(ctx);
  const only = params.get('domain');
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  const lights: Card[] = [];
  const others: Card[] = [];
  const domains = domainSource(ctx);
  const sensors = sensorSource(ctx);
  const sensorTiles: Card[] = [];
  const add = (col: HTMLElement, label: string, entity: string, glass: 'dark' | 'light', list: Card[], hass: HomeAssistant, extra: Record<string, unknown> = {}) => {
    const tile = document.createElement(TAGS.tile) as Card;
    tile.setConfig({ type: `custom:${TAGS.tile}`, entity, ...extra, look: { glass } });
    tile.style.width = '420px';
    tile.dataset.fixture = label;
    tile.dataset.entity = entity;
    tile.hass = hass;
    list.push(tile);
    labelled(col, label, tile);
  };
  for (const glass of glasses) {
    const col = glassColumn(ctx.container, glass, `${glass} glass`);
    if (!only || only === 'light') {
      for (const [name, id] of Object.entries(ctx.ids) as [LightFixtureName, string][]) add(col, name, id, glass, lights, ctx.hass);
    }
    if (!only || only === 'cover') {
      domainCaption(col, 'covers');
      for (const [label, id] of COVER_SHOWN) add(col, label, id, glass, others, domains.hass);
    }
    if (!only || only === 'fan') {
      domainCaption(col, 'fans');
      for (const [label, id] of FAN_SHOWN) add(col, label, id, glass, others, domains.hass);
    }
    if (!only || only === 'media') {
      domainCaption(col, 'media players');
      for (const [label, id] of MEDIA_SHOWN) add(col, label, id, glass, others, domains.hass);
    }
    if (!only || only === 'sensor') {
      domainCaption(col, 'sensors and binary sensors');
      for (const [label, key] of SENSOR_SHOWN) {
        const st = sensors.states.find((c) => c.key === key)!;
        add(col, label, st.stateObj.entity_id, glass, sensorTiles, sensors.hass, st.config ?? {});
      }
      domainCaption(col, 'long names (390 px)');
      const long = document.createElement('div');
      long.dataset.glass = glass;
      long.dataset.longSensor = 'true';
      long.style.cssText = 'display:flex;flex-direction:column;gap:12px;max-width:100%';
      for (const extra of [{}, { name: LONG_SENSOR_NAME }]) {
        const tile = document.createElement(TAGS.tile) as Card;
        tile.setConfig({ type: `custom:${TAGS.tile}`, entity: 'sensor.backup_last_successful_automatic_backup_size', ...extra, look: { glass } });
        tile.style.cssText = 'display:block;width:420px;max-width:100%';
        tile.hass = sensors.hass;
        sensorTiles.push(tile);
        long.append(tile);
      }
      for (const extra of [{ name: LONG_SENSOR_NAME }]) {
        const tile = document.createElement(TAGS.tile) as Card;
        tile.setConfig({ type: `custom:${TAGS.tile}`, entity: 'sensor.lh_fixture_ramp', ...extra, look: { glass } });
        tile.style.cssText = 'display:block;width:420px;max-width:100%';
        tile.hass = sensors.hass;
        sensorTiles.push(tile);
        long.append(tile);
      }
      col.append(long);
    }
  }
  ctx.onHass((hass) => lights.forEach((c) => (c.hass = hass)));
  domains.onHass((hass) => others.forEach((c) => (c.hass = hass)));
  sensors.onHass((hass) => sensorTiles.forEach((c) => (c.hass = hass)));
};
