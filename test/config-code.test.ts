import { afterEach, describe, expect, it, vi } from 'vitest';
import { CARD_TYPES } from '../src/const';

/**
 * Plan 2.15: no option holds a code. The shared normaliser (src/config.ts dropCode, run first by migrateConfig, which
 * every card's normalizeConfig calls) drops a `code` key from any card config and logs one fixed warning per page,
 * never the value. Each test gets its own fresh modules, so the once-per-page flag starts unset.
 */

/** A value that must never be logged: made per run, never a real or demo code (D-18). */
const secret = () => String(Math.floor(Math.random() * 1e9)).padStart(9, '7');

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

async function load() {
  vi.resetModules();
  const config = await import('../src/config');
  const cards = {
    light: (await import('../src/cards/light/config')).normalizeConfig,
    tile: (await import('../src/cards/tile/config')).normalizeConfig,
    badge: (await import('../src/cards/badge/config')).normalizeConfig,
    room: (await import('../src/cards/room/config')).normalizeConfig,
    cover: (await import('../src/cards/cover/config')).normalizeConfig,
    fan: (await import('../src/cards/fan/config')).normalizeConfig,
    media: (await import('../src/cards/media/config')).normalizeConfig,
    sensor: (await import('../src/cards/sensor/config')).normalizeConfig,
    device: (await import('../src/cards/device/config')).normalizeConfig,
    lock: (await import('../src/cards/lock/config')).normalizeConfig,
    alarm: (await import('../src/cards/alarm/config')).normalizeConfig,
    person: (await import('../src/cards/person/config')).normalizeConfig,
    chips: (await import('../src/cards/chips/config')).normalizeConfig,
    heading: (await import('../src/cards/heading/config')).normalizeConfig,
    entity: (await import('../src/cards/entity/config')).normalizeConfig,
    vacuum: (await import('../src/cards/vacuum/config')).normalizeConfig,
    mower: (await import('../src/cards/mower/config')).normalizeConfig,
    valve: (await import('../src/cards/valve/config')).normalizeConfig,
    update: (await import('../src/cards/update/config')).normalizeConfig,
    weather: (await import('../src/cards/weather/config')).normalizeConfig,
    camera: (await import('../src/cards/camera/config')).normalizeConfig,
    picture: (await import('../src/cards/picture/config')).normalizeConfig,
    todo: (await import('../src/cards/todo/config')).normalizeConfig,
  } as unknown as Record<string, (raw: Record<string, unknown>) => Record<string, unknown>>;
  return { config, cards };
}

// One fresh module set per test, each loaded here at module level and not inside its test: a module graph evaluated
// during a test counts as that test's coverage, so Stryker would run every module-level (static) mutant of the card
// configs, migrate and the models instead of ignoring it.
const fresh = { every: await load(), once: await load(), none: await load(), empty: await load() };

const ENTITY: Record<string, Record<string, unknown>> = {
  light: { entity: 'light.a' },
  tile: { entity: 'lock.front_door' },
  badge: { entity: 'alarm_control_panel.security' },
  room: { area: 'living_room' },
  cover: { entity: 'cover.a' },
  fan: { entity: 'fan.a' },
  media: { entity: 'media_player.a' },
  sensor: { entity: 'sensor.a' },
  device: { device: 'abc' },
  lock: { entity: 'lock.front_door' },
  alarm: { entity: 'alarm_control_panel.security' },
  person: { entity: 'person.anna' },
  chips: {},
  heading: {},
  entity: { entity: 'sensor.a' },
  vacuum: { entity: 'vacuum.a' },
  mower: { entity: 'lawn_mower.a' },
  valve: { entity: 'valve.a' },
  update: { entity: 'update.a' },
  weather: { entity: 'weather.a' },
  camera: { entity: 'camera.a' },
  picture: { entity: 'camera.a' },
  todo: { entity: 'todo.a' },
};

describe('a code key is dropped from every card config (plan 2.15)', () => {
  it('every card: the normalised config has no code key and holds the value nowhere', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { cards } = fresh.every;
    for (const [card, normalize] of Object.entries(cards)) {
      const code = secret();
      const raw = { type: CARD_TYPES[card as keyof typeof CARD_TYPES], ...ENTITY[card], code, config_version: 1 };
      const out = normalize(raw);
      expect(out, card).not.toHaveProperty('code');
      expect(JSON.stringify(out), card).not.toContain(code);
      // The input is not changed (HA owns it).
      expect(raw.code, card).toBe(code);
    }
    for (const call of warn.mock.calls) expect(call.join(' ')).not.toMatch(/7{2,}\d|\d{9}/);
  });

  it('logs exactly one fixed warning per page, without the value', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { config, cards } = fresh.once;
    const codes = [secret(), secret(), secret()];
    cards.lock({ type: CARD_TYPES.lock, entity: 'lock.front_door', code: codes[0] });
    cards.alarm({ type: CARD_TYPES.alarm, entity: 'alarm_control_panel.security', code: codes[1] });
    cards.tile({ type: CARD_TYPES.tile, entity: 'light.a', code: codes[2] });
    const codeWarnings = warn.mock.calls.filter((c) => c[0] === config.CODE_DROPPED);
    expect(codeWarnings).toEqual([[config.CODE_DROPPED]]);
    const printed = [...warn.mock.calls, ...log.mock.calls, ...error.mock.calls].flat().map(String).join('\n');
    for (const code of codes) expect(printed).not.toContain(code);
    expect(config.CODE_DROPPED).not.toMatch(/\d/);
  });

  it('a config without code logs nothing and is returned as is', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { config } = fresh.none;
    const raw = { type: CARD_TYPES.lock, entity: 'lock.front_door' };
    expect(config.dropCode(raw)).toBe(raw);
    expect(warn).not.toHaveBeenCalled();
  });

  it('a code key whose value is undefined or empty is dropped too (the key itself is the problem)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { config } = fresh.empty;
    expect(config.dropCode({ type: 'x', code: undefined })).toEqual({ type: 'x' });
    expect(config.dropCode({ type: 'x', code: '' })).toEqual({ type: 'x' });
  });
});
