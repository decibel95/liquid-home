import { afterEach, describe, expect, it, vi } from 'vitest';
import recorded from './fixtures/configs-0.5.json';
import * as light from '../src/cards/light/config';
import * as cover from '../src/cards/cover/config';
import * as fan from '../src/cards/fan/config';
import * as media from '../src/cards/media/config';
import * as sensor from '../src/cards/sensor/config';
import * as device from '../src/cards/device/config';
import * as tile from '../src/cards/tile/config';
import * as badge from '../src/cards/badge/config';
import * as room from '../src/cards/room/config';
import { tileSize } from '../src/cards/tile/config';
import { CONFIG_VERSION } from '../src/const';

/**
 * Plan 2.11: `config_version` stays 1 and every 0.5 config normalises exactly as 0.5.0 did. The expected values in
 * test/fixtures/configs-0.5.json were recorded by running the Liquid Home 0.5.0 sources (master 4238e88) on these
 * configs; JSON.stringify also compares the key order, so a pruned config an editor saves is byte-identical.
 */

type Card = { normalizeConfig(raw: Record<string, unknown>): unknown; pruneConfig(c: never): unknown };
const CARDS: Record<string, Card> = { light, cover, fan, media, sensor, device, tile, badge, room } as unknown as Record<string, Card>;

afterEach(() => vi.restoreAllMocks());

describe('0.5 configs normalise exactly as in 0.5.0 (plan 2.11)', () => {
  it('covers every 0.5 card', () => {
    expect(Object.keys(recorded.cards).sort()).toEqual(['badge', 'cover', 'device', 'fan', 'light', 'media', 'room', 'sensor', 'tile']);
    expect(CONFIG_VERSION).toBe(1);
  });

  const rows = Object.entries(recorded.cards).flatMap(([card, list]) => (list as { config: Record<string, unknown>; normalized: unknown; pruned: unknown }[]).map((r, i) => [card, i, r] as const));
  it.each(rows)('%s config %i: normalizeConfig and pruneConfig as 0.5.0, key order included', (card, _i, r) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const c = CARDS[card];
    const input = structuredClone(r.config);
    const normalized = c.normalizeConfig(input);
    expect(normalized).toEqual(r.normalized);
    expect(JSON.stringify(normalized)).toBe(JSON.stringify(r.normalized));
    const pruned = c.pruneConfig(normalized as never);
    expect(JSON.stringify(pruned)).toBe(JSON.stringify(r.pruned));
    // The input is not changed, and no 0.5 config logs the code warning.
    expect(input).toEqual(r.config);
    expect(warn.mock.calls.flat().join(' ')).not.toContain('"code"');
  });

  it('an absent size keeps the 0.5 domains at default (D-9); the new one-row domains are compact', () => {
    for (const entity of ['light.a', 'cover.a', 'fan.a', 'media_player.a', 'sensor.a', 'binary_sensor.a']) expect(tileSize({ entity }), entity).toBe('default');
    for (const entity of ['switch.a', 'input_boolean.a', 'automation.a', 'script.a', 'button.a', 'input_button.a', 'scene.a', 'lock.a', 'alarm_control_panel.a'])
      expect(tileSize({ entity }), entity).toBe('compact');
    // GD17: lock and alarm are compact whatever the config says.
    expect(tileSize({ entity: 'lock.a', size: 'default' })).toBe('compact');
    expect(tileSize({ entity: 'alarm_control_panel.a', size: 'default' })).toBe('compact');
  });
});
