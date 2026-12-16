// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { CARD_TYPES, CONFIG_VERSION, configVersion } from '../src/const';
import { migrateConfig } from '../src/migrate';

// Every module below loads here at module level, not inside a test: a module graph evaluated during a test counts as
// that test's coverage, so Stryker would run every module-level (static) mutant of src/migrate.ts and the card step
// maps instead of ignoring it.

/** Each card's step map. The folder of a card: its key in kebab case (climateDial lives in src/cards/climate-dial). */
const STEP_MAPS: Record<string, Record<number, (c: Record<string, unknown>) => Record<string, unknown>>> = {};
for (const card of Object.keys(CARD_TYPES)) STEP_MAPS[card] = (await import(`../src/cards/${card.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}/migrate.ts`)).STEPS;

type Step = (c: Record<string, unknown>) => Record<string, unknown>;

/** A fresh migrateConfig with the given card's steps replaced. */
async function withSteps(card: string, steps: Record<number, Step>) {
  vi.resetModules();
  vi.doMock(`../src/cards/${card}/migrate`, () => ({ STEPS: steps }));
  const { migrateConfig: migrate } = await import('../src/migrate');
  vi.doUnmock(`../src/cards/${card}/migrate`);
  vi.resetModules();
  return migrate;
}

const OWN_CARDS = ['light', 'tile', 'badge', 'room', 'cover', 'fan', 'media', 'person', 'chips', 'heading', 'entity', 'vacuum', 'mower', 'valve', 'update', 'weather', 'camera', 'picture', 'todo'] as const;
const stalled = await withSteps('light', { 0: (c) => ({ ...c, config_version: 0, touched: true }) });
const own: Record<string, typeof migrateConfig> = {};
for (const card of OWN_CARDS) own[card] = await withSteps(card, { 0: (c) => ({ ...c, config_version: 1, own: card }) });
// The whole bundle (every card, its config and models) loads here too, so the tests' own imports find it loaded.
await import('../src/index');

describe('migrateConfig', () => {
  it('is at config version 1', () => {
    expect(CONFIG_VERSION).toBe(1);
  });

  it.each(Object.entries(CARD_TYPES))('stamps a %s config without config_version and changes nothing else', (_card, type) => {
    const raw = { type, entity: 'light.a', name: 'A' };
    expect(migrateConfig(raw)).toEqual({ ...raw, config_version: configVersion(type) });
  });

  it('leaves a current config alone and does not mutate its input', () => {
    const raw = { type: CARD_TYPES.light, entity: 'light.a', config_version: 1 };
    const copy = structuredClone(raw);
    expect(migrateConfig(raw)).toEqual(copy);
    expect(raw).toEqual(copy);
  });

  it('stamps an unknown type too', () => {
    expect(migrateConfig({ type: 'custom:other' })).toEqual({ type: 'custom:other', config_version: 1 });
  });

  it('does not downgrade a newer config', () => {
    expect(migrateConfig({ type: CARD_TYPES.badge, config_version: 7 }).config_version).toBe(7);
  });

  it.each(Object.entries(CARD_TYPES))('stamps a %s config silently: nothing logged, nothing thrown', (_card, type) => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    expect(migrateConfig({ type, entity: 'light.a' }).config_version).toBe(configVersion(type));
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });

  it.each(Object.entries(CARD_TYPES))('leaves a %s config of an unknown future version alone, every key as it is', (_card, type) => {
    const raw = { type, entity: 'light.a', some_new_option: { deep: [1, 2] }, config_version: CONFIG_VERSION + 5 };
    const copy = structuredClone(raw);
    expect(migrateConfig(raw)).toEqual(copy);
    expect(raw).toEqual(copy);
  });

  it.each(Object.entries(CARD_TYPES))('every %s step map starts at 0 and reaches its configVersion', (card, type) => {
    const STEPS = STEP_MAPS[card];
    let cfg: Record<string, unknown> = { type: 'x' };
    for (let v = 0; v < configVersion(type); v++) {
      expect(typeof STEPS[v], `${card} step ${v}`).toBe('function');
      cfg = STEPS[v](cfg);
    }
    expect(cfg.config_version).toBe(configVersion(type));
  });

  it('upgrades a 1.0 weather config through migrateConfig to version 2', () => {
    expect(migrateConfig({ type: CARD_TYPES.weather, entity: 'weather.home', view: 'hourly', precipitation_entity: 'sensor.rain', forecast_days: 0, config_version: 1 })).toEqual({
      type: CARD_TYPES.weather,
      entity: 'weather.home',
      rain_entity: 'sensor.rain',
      show_daily: false,
      config_version: 2,
    });
    expect(migrateConfig({ type: CARD_TYPES.weather, entity: 'weather.home' })).toEqual({ type: CARD_TYPES.weather, entity: 'weather.home', config_version: 2 });
    expect(migrateConfig({ type: CARD_TYPES.weather, entity: 'weather.home', config_version: 2, show_rain: false })).toEqual({ type: CARD_TYPES.weather, entity: 'weather.home', config_version: 2, show_rain: false });
  });

  it('stops when a step does not advance config_version', () => {
    expect(stalled({ type: CARD_TYPES.light })).toEqual({ type: CARD_TYPES.light, config_version: 0, touched: true });
  });

  it.each(OWN_CARDS)('runs the %s card its own steps (wired in BY_TYPE)', (card) => {
    expect(own[card]({ type: CARD_TYPES[card] })).toEqual({ type: CARD_TYPES[card], config_version: 1, own: card });
  });
});

/**
 * Plan section 4: no config_version bump, every 0.3 option is additive. A config the 0.2 editors saved stays byte-equal
 * through migrate, normalize and the editor's prune, and a 0.2 room shows exactly its 0.2 members (lights only) even
 * when its area now also holds covers and fans.
 */
describe('0.2 configs in 0.3', () => {
  /**
   * What the 0.2.2 editors save (pruneConfig(normalizeConfig(...)) of 8fb5b03, run once against these inputs): the key
   * order is part of the bytes (the room's `source` last, the light's `effects` before `modes`).
   */
  const V02 = {
    light: { type: CARD_TYPES.light, entity: 'light.bed_light', name: 'Bed', controls: { effects: false, modes: ['brightness', 'white'] }, write_hold: 30, look: { glass: 'dark' }, config_version: 1 },
    tile: { type: CARD_TYPES.tile, entity: 'light.ceiling_lights', tap_action: 'more-info', controls: { modes: ['white'] }, write_hold: 60, config_version: 1 },
    badge: { type: CARD_TYPES.badge, entity: 'light.kitchen_lights', tap_action: 'sheet', icon_only: true, look: { blur: 12 }, config_version: 1 },
    roomArea: { type: CARD_TYPES.room, area: 'living_room', power_entity: 'light.lh_fixture_living_room_lights', exclude: ['light.ceiling_lights'], config_version: 1, source: 'area' },
    roomList: { type: CARD_TYPES.room, title: 'Lounge', entities: ['light.ceiling_lights', { entity: 'light.kitchen_lights', name: 'Kitchen' }], config_version: 1, source: 'list' },
  } as const;
  const MODULES = { light: 'light', tile: 'tile', badge: 'badge', roomArea: 'room', roomList: 'room' } as const;

  it.each(Object.keys(V02) as (keyof typeof V02)[])('%s: migrate, normalize and prune give the same bytes', async (name) => {
    const raw = V02[name];
    const json = JSON.stringify(raw);
    expect(JSON.stringify(migrateConfig(structuredClone(raw)))).toBe(json);
    const { normalizeConfig, pruneConfig } = await import(`../src/cards/${MODULES[name]}/config.ts`);
    expect(JSON.stringify(pruneConfig(normalizeConfig(structuredClone(raw))))).toBe(json);
    expect(JSON.stringify(raw)).toBe(json);
  });

  it.each(['roomArea', 'roomList'] as const)('%s: the same members and tiles with covers and fans in its area', async (name) => {
    const { makeHass, makeMixedHass, mountRoom, tiles, text } = await import('./cards/room/helpers');
    const { roomMembers } = await import('../src/cards/room/members');
    const { normalizeConfig } = await import('../src/cards/room/config');
    await import('../src/cards/room');
    const cfg = normalizeConfig(structuredClone(V02[name]) as Record<string, unknown>);
    const lightsOnly = makeHass().hass;
    const mixed = makeMixedHass().hass;
    // The mixed hass really holds covers and fans in this area.
    expect(roomMembers(mixed, { ...cfg, domains: ['light', 'cover', 'fan'] }).some((m) => !m.entity.startsWith('light.'))).toBe(name === 'roomArea');
    const before = roomMembers(lightsOnly, cfg);
    expect(before.length).toBeGreaterThan(1);
    expect(roomMembers(mixed, cfg)).toEqual(before);
    const names = async (hass: typeof mixed) => {
      const card = mountRoom(structuredClone(V02[name]) as Record<string, unknown>, hass);
      await card.updateComplete;
      const out = tiles(card).map((b) => text(b.querySelector('.rname')));
      card.remove();
      return out;
    };
    const shown = await names(lightsOnly);
    expect(shown).toEqual(before.map((m) => m.name));
    expect(await names(mixed)).toEqual(shown);
  });
});

/**
 * Plan section 4 for 0.4: no config_version bump, every media option is additive. A config the 0.3 editors saved stays
 * byte-equal through migrate, normalize and the editor's prune (the bytes below are pruneConfig(normalizeConfig(...))
 * of v0.3.0, run once against these inputs: the room's `domains` and `source` last), and a 0.3 room shows exactly its
 * 0.3 members even when its area now also holds media players.
 */
describe('0.3 configs in 0.4', () => {
  const V03 = {
    light: { type: CARD_TYPES.light, entity: 'light.bed_light', name: 'Bed', controls: { effects: false, modes: ['brightness', 'white'] }, write_hold: 30, look: { glass: 'dark', blur: 12, motion: 'subtle' }, config_version: 1 },
    cover: { type: CARD_TYPES.cover, entity: 'cover.living_room_window', name: 'Window', write_hold: 60, look: { glass: 'light', motion: 'minimal' }, config_version: 1 },
    fan: { type: CARD_TYPES.fan, entity: 'fan.living_room_fan', name: 'Fan', controls: { presets: false }, write_hold: 30, look: { blur: 20 }, config_version: 1 },
    tileLight: { type: CARD_TYPES.tile, entity: 'light.ceiling_lights', controls: { effects: false, modes: ['white'] }, config_version: 1 },
    tileCover: { type: CARD_TYPES.tile, entity: 'cover.hall_window', tap_action: 'none', write_hold: 30, config_version: 1 },
    tileFan: { type: CARD_TYPES.tile, entity: 'fan.lh_fixture_ten', name: 'Ceiling', tap_action: 'more-info', controls: { presets: false }, write_hold: 60, look: { glass: 'dark' }, config_version: 1 },
    badgeCover: { type: CARD_TYPES.badge, entity: 'cover.hall_window', name: 'Hall', tap_action: 'sheet', icon_only: true, look: { blur: 12 }, config_version: 1 },
    badgeFan: { type: CARD_TYPES.badge, entity: 'fan.lh_fixture_onoff', config_version: 1 },
    roomArea: {
      type: CARD_TYPES.room,
      title: 'Living',
      area: 'living_room',
      power_entity: 'light.lh_fixture_living_room_lights',
      exclude: ['light.ceiling_lights', 'fan.ceiling_fan'],
      look: { glass: 'dark' },
      config_version: 1,
      domains: ['light', 'cover', 'fan'],
      source: 'area',
    },
    roomList: { type: CARD_TYPES.room, title: 'Lounge', entities: ['cover.hall_window', { entity: 'fan.lh_fixture_ten', name: 'Ceiling' }], config_version: 1, source: 'list', domains: ['cover', 'fan'] },
  } as const;
  const MODULES: Record<keyof typeof V03, string> = {
    light: 'light',
    cover: 'cover',
    fan: 'fan',
    tileLight: 'tile',
    tileCover: 'tile',
    tileFan: 'tile',
    badgeCover: 'badge',
    badgeFan: 'badge',
    roomArea: 'room',
    roomList: 'room',
  };

  it.each(Object.keys(V03) as (keyof typeof V03)[])('%s: migrate, normalize and prune give the same bytes, still config_version 1', async (name) => {
    const raw = V03[name];
    const json = JSON.stringify(raw);
    expect(JSON.stringify(migrateConfig(structuredClone(raw)))).toBe(json);
    const { normalizeConfig, pruneConfig } = await import(`../src/cards/${MODULES[name]}/config.ts`);
    const normalized = normalizeConfig(structuredClone(raw));
    expect(normalized.config_version).toBe(1);
    expect(JSON.stringify(pruneConfig(normalized))).toBe(json);
    expect(JSON.stringify(raw)).toBe(json);
  });

  it.each(['roomArea', 'roomList'] as const)('%s: the same members and tiles with media players in its area', async (name) => {
    const { makeMixedHass, makeMediaHass, mountRoom, tiles, text } = await import('./cards/room/helpers');
    const { roomMembers } = await import('../src/cards/room/members');
    const { normalizeConfig } = await import('../src/cards/room/config');
    await import('../src/cards/room');
    const cfg = normalizeConfig(structuredClone(V03[name]) as Record<string, unknown>);
    const without = makeMixedHass().hass;
    const withMedia = makeMediaHass().hass;
    // The media hass really holds media players in this area.
    expect(roomMembers(withMedia, { ...cfg, domains: ['light', 'cover', 'fan', 'media_player'] }).some((m) => m.entity.startsWith('media_player.'))).toBe(name === 'roomArea');
    const before = roomMembers(without, cfg);
    expect(before.length).toBeGreaterThan(1);
    expect(roomMembers(withMedia, cfg)).toEqual(before);
    const names = async (hass: typeof without) => {
      const card = mountRoom(structuredClone(V03[name]) as Record<string, unknown>, hass);
      await card.updateComplete;
      const out = tiles(card).map((b) => text(b.querySelector('.rname')));
      card.remove();
      return out;
    };
    const shown = await names(without);
    expect(shown).toEqual(before.map((m) => m.name));
    expect(await names(withMedia)).toEqual(shown);
  });
});

describe('0.4 configs in 0.5 (D-19: no config_version bump, every new option additive)', () => {
  const V04 = {
    media: { type: CARD_TYPES.media, entity: 'media_player.kitchen', name: 'Kitchen', controls: { sources: false }, write_hold: 30, look: { glass: 'dark' }, config_version: 1 },
    tileLight: { type: CARD_TYPES.tile, entity: 'light.ceiling_lights', tap_action: 'more-info', config_version: 1 },
    tileMedia: { type: CARD_TYPES.tile, entity: 'media_player.kitchen', controls: { sound_modes: false }, write_hold: 60, config_version: 1 },
    badgeLight: { type: CARD_TYPES.badge, entity: 'light.ceiling_lights', icon_only: true, config_version: 1 },
    badgeMedia: { type: CARD_TYPES.badge, entity: 'media_player.kitchen', tap_action: 'sheet', look: { blur: 12 }, config_version: 1 },
    roomArea: { type: CARD_TYPES.room, title: 'Living', area: 'living_room', exclude: ['light.ceiling_lights'], config_version: 1, domains: ['light', 'media_player'], source: 'area' },
    roomList: { type: CARD_TYPES.room, entities: ['light.ceiling_lights', { entity: 'media_player.kitchen', name: 'Radio' }], config_version: 1, source: 'list', domains: ['light', 'media_player'] },
  } as const;
  const MODULES: Record<keyof typeof V04, string> = {
    media: 'media',
    tileLight: 'tile',
    tileMedia: 'tile',
    badgeLight: 'badge',
    badgeMedia: 'badge',
    roomArea: 'room',
    roomList: 'room',
  };

  it.each(Object.keys(V04) as (keyof typeof V04)[])('%s: migrate, normalize and prune give the same bytes, still config_version 1', async (name) => {
    const raw = V04[name];
    const json = JSON.stringify(raw);
    expect(JSON.stringify(migrateConfig(structuredClone(raw)))).toBe(json);
    const { normalizeConfig, pruneConfig } = await import(`../src/cards/${MODULES[name]}/config.ts`);
    const normalized = normalizeConfig(structuredClone(raw));
    expect(normalized.config_version).toBe(1);
    expect(normalized).not.toHaveProperty('thresholds');
    expect(JSON.stringify(pruneConfig(normalized))).toBe(json);
  });

  /** The media hass with sensors added in the living room (temperature, humidity, an open door), as a 0.5 home has. */
  async function withSensors() {
    const { makeMediaHass } = await import('./cards/room/helpers');
    const plain = makeMediaHass().hass;
    const add = {
      'sensor.living_room_temperature': { state: '21.4', attributes: { device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' } },
      'sensor.living_room_humidity': { state: '48', attributes: { device_class: 'humidity', unit_of_measurement: '%', state_class: 'measurement' } },
      'binary_sensor.living_room_door': { state: 'on', attributes: { device_class: 'door' } },
    };
    const states = { ...plain.states };
    const entities = { ...plain.entities };
    for (const [id, s] of Object.entries(add)) {
      states[id] = { entity_id: id, ...s } as (typeof states)[string];
      entities[id] = { entity_id: id, platform: 'template', area_id: 'living_room' };
    }
    return { plain, sensors: { ...plain, states, entities } };
  }

  /** The shadow markup without Lit's comment markers. */
  const markup = (el: Element) => el.shadowRoot!.innerHTML.replace(/<!--[^]*?-->/g, '');

  it.each(['tileLight', 'tileMedia', 'badgeLight', 'badgeMedia'] as const)('%s renders exactly the same with sensors in the home', async (name) => {
    await import('../src/index');
    const { plain, sensors } = await withSensors();
    const tag = String(V04[name].type).replace('custom:', '');
    const render = async (hass: typeof plain) => {
      const el = document.createElement(tag) as HTMLElement & { setConfig(c: unknown): void; hass?: unknown; updateComplete: Promise<unknown> };
      el.setConfig(structuredClone(V04[name]));
      el.hass = hass;
      document.body.append(el);
      await el.updateComplete;
      const out = markup(el);
      el.remove();
      return out;
    };
    const before = await render(plain);
    expect(before.length).toBeGreaterThan(100);
    expect(await render(sensors)).toBe(before);
  });

  it.each(['roomArea', 'roomList'] as const)('%s keeps the same members and tiles with sensors in its area', async (name) => {
    const { mountRoom, tiles, text } = await import('./cards/room/helpers');
    await import('../src/cards/room');
    const { plain, sensors } = await withSensors();
    const names = async (hass: typeof plain) => {
      const card = mountRoom(structuredClone(V04[name]) as Record<string, unknown>, hass);
      await card.updateComplete;
      const out = tiles(card).map((b) => text(b.querySelector('.rname')));
      card.remove();
      return out;
    };
    const shown = await names(plain);
    expect(shown.length).toBeGreaterThan(0);
    expect(await names(sensors)).toEqual(shown);
  });
});
