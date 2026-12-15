import { describe, expect, it } from 'vitest';
import { ICONS, TILE } from '@decibel95/liquid-core';
import { CARD_TYPES } from '../../../src/const';
import { navigationPath, normalizeConfig, pruneConfig, roomLayout } from '../../../src/cards/room/config';
import {
  COMPACT_HALF_BELOW,
  COMPACT_HEIGHT,
  compactAlert,
  compactFigures,
  compactGlyph,
  compactHalf,
  compactSub,
  compactView,
  memberView,
  showsPower,
} from '../../../src/cards/room/model';
import type { AlertChip, AttentionChip } from '../../../src/cards/room/sensors';
import { AREA, makeHass } from './helpers';

const cfg = (raw: Record<string, unknown>) => normalizeConfig({ type: CARD_TYPES.room, ...raw });

describe('room compact config', () => {
  it('layout is compact only when it says so, anything else is the full card', () => {
    expect(roomLayout('compact')).toBe('compact');
    for (const v of ['full', 'Compact', '', 3, null, undefined, {}]) expect(roomLayout(v)).toBe('full');
    expect(cfg({}).layout).toBeUndefined();
    expect(cfg({ layout: 'compact' }).layout).toBe('compact');
    expect(cfg({ layout: 'tiny' })).not.toHaveProperty('layout');
    expect(cfg({ layout: 'full', navigation_path: '/x' })).not.toHaveProperty('navigation_path');
  });

  it('navigation_path is a trimmed non-empty string', () => {
    expect(navigationPath('/lovelace/living')).toBe('/lovelace/living');
    expect(navigationPath('  /a  ')).toBe('/a');
    for (const v of ['', '   ', 5, null, undefined, ['/a']]) expect(navigationPath(v)).toBeUndefined();
    expect(cfg({ layout: 'compact', navigation_path: ' /x ' }).navigation_path).toBe('/x');
    expect(cfg({ layout: 'compact', navigation_path: 4 })).not.toHaveProperty('navigation_path');
    expect(cfg({ layout: 'compact', navigation_path: ' ' })).not.toHaveProperty('navigation_path');
  });

  it('a 0.9 config keeps its shape: no layout or path written, version unchanged', () => {
    const old = { type: CARD_TYPES.room, source: 'area', area: AREA, config_version: 1 };
    expect(pruneConfig(cfg(old))).toEqual(old);
    expect(cfg(old).config_version).toBe(1);
  });

  it('pruneConfig writes layout only for compact, and the path only with compact and a path', () => {
    expect(pruneConfig(cfg({ area: AREA, layout: 'full' }))).not.toHaveProperty('layout');
    expect(pruneConfig(cfg({ area: AREA, layout: 'full', navigation_path: '/x' }))).not.toHaveProperty('navigation_path');
    expect(pruneConfig(cfg({ area: AREA, layout: 'compact' }))).toEqual({ type: CARD_TYPES.room, source: 'area', area: AREA, layout: 'compact', config_version: 1 });
    expect(pruneConfig(cfg({ area: AREA, layout: 'compact', navigation_path: '  ' }))).not.toHaveProperty('navigation_path');
    expect(pruneConfig(cfg({ area: AREA, layout: 'compact', navigation_path: '/lovelace/living' }))).toMatchObject({ layout: 'compact', navigation_path: '/lovelace/living' });
  });
});

describe('compact sub line (x of y on, only while a light is on)', () => {
  const { hass } = makeHass();
  const lights = (...on: boolean[]) => on.map((o) => ({ on: o }));
  it('is empty with every light off and without lights', () => {
    expect(compactSub(hass, lights(false, false, false), false)).toBe('');
    expect(compactSub(hass, [], false)).toBe('');
    expect(compactSub(hass, [], true)).toBe('');
  });
  it('reads "x of y on" at full width and "x of y" at half width', () => {
    expect(compactSub(hass, lights(true, false, false), false)).toBe('1 of 3 on');
    expect(compactSub(hass, lights(true, true, false), false)).toBe('2 of 3 on');
    expect(compactSub(hass, lights(true, true, true), false)).toBe('3 of 3 on');
    expect(compactSub(hass, lights(false, true), true)).toBe('1 of 2');
    expect(compactSub(hass, lights(true), true)).toBe('1 of 1');
  });
  it('counts the lights only: one on of one reads 1 of 1 on', () => {
    expect(compactSub(hass, lights(true), false)).toBe('1 of 1 on');
  });
  it('speaks the language of hass', () => {
    const nl = { ...hass, language: 'nl', locale: { language: 'nl' } } as typeof hass;
    expect(compactSub(nl, lights(true, false), false)).toBe('1 van 2 aan');
    expect(compactSub(nl, lights(true, false), true)).toBe('1 van 2');
  });
});

describe('compact figures', () => {
  const items = [
    { kind: 'temperature' as const, text: '21.4 °C' },
    { kind: 'humidity' as const, text: '54%' },
  ];
  it('full width keeps both, in order; half width keeps the temperature only', () => {
    expect(compactFigures(items, false)).toEqual(items);
    expect(compactFigures(items, true)).toEqual([items[0]]);
    expect(compactFigures([items[1]], true)).toEqual([]);
    expect(compactFigures([], false)).toEqual([]);
  });
});

describe('compact alert: the highest severity of the room', () => {
  const { hass } = makeHass();
  const chip = (entity: string, name = entity, state = 'Wet'): AlertChip => ({ entity, name, state });
  const att = (entity: string, kind: 'alert' | 'warn', state = '', card: 'alarm' | 'lock' = 'lock'): AttentionChip => ({
    entity,
    name: entity,
    state,
    kind,
    wordKey: kind === 'warn' ? 'room.attentionUnlocked' : 'room.attentionJammed',
    icon: `icon-${kind}`,
    card,
  });
  const iconOf = (id: string) => `glyph-${id}`;
  it('is null without alerts', () => {
    expect(compactAlert(hass, [], [], iconOf)).toBeNull();
  });
  it('a binary sensor alert wins over every attention chip, and the first one is taken', () => {
    const a = compactAlert(hass, [chip('binary_sensor.a', 'A', 'Wet'), chip('binary_sensor.b')], [att('lock.x', 'alert', 'Jammed')], iconOf)!;
    expect(a).toEqual({ entity: 'binary_sensor.a', name: 'A', state: 'Wet', kind: 'alert', icon: 'glyph-binary_sensor.a', card: 'sensor' });
  });
  it('an alert attention chip wins over a warn one, whatever their order', () => {
    const a = compactAlert(hass, [], [att('lock.warn', 'warn', 'Unlocked'), att('alarm.t', 'alert', 'Triggered', 'alarm')], iconOf)!;
    expect(a).toMatchObject({ entity: 'alarm.t', kind: 'alert', icon: 'icon-alert', card: 'alarm', state: 'Triggered' });
  });
  it('a warn chip is the alert when it is the only one, with its own glyph', () => {
    const a = compactAlert(hass, [], [att('lock.warn', 'warn', 'Unlocked')], iconOf)!;
    expect(a).toMatchObject({ entity: 'lock.warn', kind: 'warn', icon: 'icon-warn', card: 'lock' });
  });
  it('an attention chip without a state word takes the room string', () => {
    expect(compactAlert(hass, [], [att('lock.j', 'alert')], iconOf)!.state).toBe('Jammed');
    expect(compactAlert(hass, [], [att('lock.u', 'warn')], iconOf)!.state).toBe('Unlocked');
  });
});

describe('compact power and glyph', () => {
  it('shows only when the lights domain is in and there is a light or a power entity', () => {
    expect(showsPower(undefined, 2)).toBe(true);
    expect(showsPower(['light'], 1)).toBe(true);
    expect(showsPower(['light'], 0)).toBe(false);
    expect(showsPower(['light'], 0, 'light.group')).toBe(true);
    expect(showsPower(['cover', 'fan'], 3)).toBe(false);
    expect(showsPower(['cover', 'light'], 0)).toBe(false);
    expect(showsPower(['cover', 'light'], 1)).toBe(true);
  });
  it('the slot glyph is the area icon when it maps, else the house', () => {
    const areas = { living_room: { area_id: 'living_room', name: 'L', icon: 'mdi:sofa' }, odd: { area_id: 'odd', name: 'O', icon: 'mdi:nonexistent-xyz' }, none: { area_id: 'none', name: 'N' } };
    expect(compactGlyph({ areas } as never, 'living_room')).toBe(ICONS.sofa);
    expect(compactGlyph({ areas } as never, 'odd')).toBe(ICONS.house);
    expect(compactGlyph({ areas } as never, 'none')).toBe(ICONS.house);
    expect(compactGlyph({ areas } as never, 'missing')).toBe(ICONS.house);
    expect(compactGlyph({ areas } as never, undefined)).toBe(ICONS.house);
    expect(compactGlyph({} as never, 'living_room')).toBe(ICONS.house);
  });
});

describe('compact half width', () => {
  it('is half below the fold width, full at it and before the first measure', () => {
    expect(COMPACT_HALF_BELOW).toBe(TILE.foldBelow);
    expect(compactHalf(0)).toBe(false);
    expect(compactHalf(1)).toBe(true);
    expect(compactHalf(COMPACT_HALF_BELOW - 1)).toBe(true);
    expect(compactHalf(COMPACT_HALF_BELOW)).toBe(false);
    expect(compactHalf(384)).toBe(false);
  });
});

describe('compact view', () => {
  const { hass, ids } = makeHass();
  const members = (...id: string[]) => id.map((entity) => memberView(hass, { entity, name: entity }, 'dark'));
  const base = { domains: undefined, figures: [], chips: [], attention: [], iconOf: () => 'g', half: false };
  const temp = { kind: 'temperature' as const, text: '20 °C' };
  const chip: AlertChip = { entity: 'binary_sensor.w', name: 'W', state: 'Wet' };

  it('height is 56 without figures and alert, 120 with either', () => {
    expect(COMPACT_HEIGHT).toEqual({ plain: 56, full: 120 });
    const lights = members(ids.colourTemp);
    expect(compactView(hass, { ...base, lights }).height).toBe(56);
    expect(compactView(hass, { ...base, lights, figures: [temp] }).height).toBe(120);
    expect(compactView(hass, { ...base, lights, chips: [chip] }).height).toBe(120);
    expect(compactView(hass, { ...base, lights, figures: [temp], chips: [chip] }).height).toBe(120);
  });
  it('half width drops the humidity: a room with only humidity is then plain', () => {
    const lights = members(ids.colourTemp);
    const hum = { kind: 'humidity' as const, text: '50%' };
    expect(compactView(hass, { ...base, lights, figures: [hum], half: true }).height).toBe(56);
    expect(compactView(hass, { ...base, lights, figures: [hum], half: false }).height).toBe(120);
  });
  it('power: absent for a room without lights, tinted (on) while a light is on', () => {
    const on = compactView(hass, { ...base, lights: members(ids.colourTemp, ids.off) });
    expect([on.power, on.powerState.on, on.sub]).toEqual([true, true, '1 of 2 on']);
    const off = compactView(hass, { ...base, lights: members(ids.off) });
    expect([off.power, off.powerState.on, off.sub]).toEqual([true, false, '']);
    const none = compactView(hass, { ...base, lights: [] });
    expect([none.power, none.sub]).toEqual([false, '']);
    expect(compactView(hass, { ...base, lights: members(ids.off), domains: ['cover'] }).power).toBe(false);
  });
  it('half width reads the sub line without "on"', () => {
    expect(compactView(hass, { ...base, lights: members(ids.colourTemp, ids.off), half: true }).sub).toBe('1 of 2');
  });
  it('a power entity gives a power button without lights, with its own power state', () => {
    const v = compactView(hass, { ...base, lights: [], powerEntity: 'light.group_x' });
    expect(v.power).toBe(true);
    expect(v.powerState).toEqual({ on: false, disabled: true, call: null });
  });
  it('an attention chip alone is the alert, with its kind', () => {
    const attention: AttentionChip[] = [{ entity: 'lock.u', name: 'U', state: 'Unlocked', kind: 'warn', wordKey: 'room.attentionUnlocked', icon: 'i', card: 'lock' }];
    const v = compactView(hass, { ...base, lights: members(ids.off), attention });
    expect(v.alert?.kind).toBe('warn');
    expect(v.height).toBe(120);
  });
  it('carries half and the alert through', () => {
    const v = compactView(hass, { ...base, lights: members(ids.off), chips: [chip], half: true, iconOf: (id) => `i:${id}` });
    expect(v.half).toBe(true);
    expect(v.alert).toMatchObject({ entity: 'binary_sensor.w', icon: 'i:binary_sensor.w' });
  });
});
