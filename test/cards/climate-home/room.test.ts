// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/cards/sheet/open', () => ({
  openLightSheet: vi.fn(),
  openEntitySheet: vi.fn(),
  reconfigureLightSheet: vi.fn(),
  closeLightSheet: vi.fn(),
  lightSheet: vi.fn(),
}));

import type { HomeAssistant } from '@decibel95/liquid-core';
import { openEntitySheet } from '../../../src/cards/sheet/open';
import '../../../src/cards/room';
import { normalizeConfig, pruneConfig, roomDomains, ROOM_DOMAINS } from '../../../src/cards/room/config';
import { entryError, roomMembers } from '../../../src/cards/room/members';
import { CARD_TYPES } from '../../../src/const';
import { allFixtures, appliances, makeHass as climateHass, mergeFixtures, APPLIANCE_IDS } from '../../../src/climate/demo/fixtures';
import { tone } from '@decibel95/liquid-core';
import { neutralColour } from '../../../src/lights';
import { climateMemberView } from '../../../src/cards/room/model';
import { entityModeInfo } from '../../../src/climate/ui/modes';
import { $, $$, mountRoom, text, tile, tiles } from '../room/helpers';

const K = 'climate.keuken_airco';
const ALL = ['light', 'cover', 'fan', 'media_player', 'climate', 'water_heater', 'humidifier'];

function hassOf(): HomeAssistant {
  const f = mergeFixtures(allFixtures, appliances());
  return {
    ...climateHass(f),
    areas: { keuken: { area_id: 'keuken', name: 'Keuken' } },
    language: 'en',
    locale: { language: 'en' },
    themes: { darkMode: true },
  } as unknown as HomeAssistant;
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.mocked(openEntitySheet).mockClear();
});

describe('room config with climate domains', () => {
  it('knows the three climate-like domains and keeps lights as the default', () => {
    expect(ROOM_DOMAINS).toEqual(ALL);
    expect(roomDomains(undefined)).toEqual(['light']);
    expect(roomDomains(['humidifier', 'climate', 'nope'])).toEqual(['climate', 'humidifier']);
    expect(normalizeConfig({ source: 'list' }).domains).toEqual(['light']);
    expect(pruneConfig(normalizeConfig({ source: 'list', domains: ['light', 'climate'] })).domains).toEqual(['light', 'climate']);
  });

  it('entryError says which domain is missing, and lists the climate ones as accepted', () => {
    expect(entryError(K)).toBe(`"${K}" in entities is a climate, and domains does not include climate`);
    expect(entryError(APPLIANCE_IDS.waterHeater)).toBe('"water_heater.demo_water_heater" in entities is a water_heater, and domains does not include water_heater');
    expect(entryError(K, ['climate'])).toBeUndefined();
    expect(entryError(APPLIANCE_IDS.humidifier, ['humidifier'])).toBeUndefined();
    expect(entryError('vacuum.x', ['light', 'climate', 'water_heater'])).toBe('"vacuum.x" in entities is not a light, climate or water_heater');
  });

  it('setConfig throws for a climate entry the room does not show, and accepts it with the domain', () => {
    const room = document.createElement('liquid-home-room') as HTMLElement & Record<string, any>;
    expect(() => room.setConfig({ source: 'list', entities: [K] })).toThrow('Liquid Home: "climate.keuken_airco" in entities is a climate, and domains does not include climate');
    expect(() => room.setConfig({ source: 'list', domains: ['climate'], entities: [K] })).not.toThrow();
  });

  it('roomMembers lists climates from an area and from a list, in domain order', () => {
    const hass = hassOf() as any;
    hass.entities[K] = { ...hass.entities[K], area_id: 'keuken' };
    hass.entities[APPLIANCE_IDS.humidifier] = { ...hass.entities[APPLIANCE_IDS.humidifier], area_id: 'keuken' };
    const area = roomMembers(hass, normalizeConfig({ source: 'area', area: 'keuken', domains: ['humidifier', 'climate'] }));
    expect(area.map((m) => m.entity)).toEqual([K, APPLIANCE_IDS.humidifier]);
    const list = roomMembers(hass, normalizeConfig({ source: 'list', domains: ['climate', 'water_heater'], entities: [APPLIANCE_IDS.waterHeater, K, APPLIANCE_IDS.humidifier] }));
    expect(list.map((m) => m.entity)).toEqual([APPLIANCE_IDS.waterHeater, K]);
  });
});

describe('room card with climate members', () => {
  const raw = { source: 'list', domains: ['climate', 'water_heater', 'humidifier'], entities: [K, APPLIANCE_IDS.waterHeater, APPLIANCE_IDS.humidifier] };

  it('shows each as a room tile with its figure and state line, and counts them as active', async () => {
    const room = mountRoom(raw, hassOf());
    await room.updateComplete;
    expect(tiles(room)).toHaveLength(3);
    const k = tile(room, 'Keuken Airco');
    expect(text(k.querySelector('.big'))).toBe('21.0');
    expect(text(k.querySelector('.deg'))).toBe('°');
    expect(text(k.querySelector('.foot'))).toMatch(/inside/);
    expect(k.getAttribute('aria-label')).toMatch(/^Keuken Airco, 21\.0°, /);
    // A water heater without a current figure shows "--" and its state word.
    const w = tile(room, 'Demo Water Heater');
    expect(text(w.querySelector('.big'))).toBe('--');
    expect(text($(room, '.sum'))).toBe('3 of 3 active');
    // No figure: the label leaves the "--" out, as an unavailable light's.
    expect(w.getAttribute('aria-label')).toBe(`Demo Water Heater, ${climateMemberView(hassOf(), { entity: APPLIANCE_IDS.waterHeater, name: 'Demo Water Heater' }, 'dark').status}`);
  });

  it('the strip name button opens the climate dial through the entity sheet, without controls of its own', async () => {
    const room = mountRoom(raw, hassOf());
    await room.updateComplete;
    ($(room, 'button.who') as HTMLButtonElement).click();
    expect(openEntitySheet).toHaveBeenCalledOnce();
    expect(vi.mocked(openEntitySheet).mock.calls[0][1]).toMatchObject({ type: CARD_TYPES.climateDial, entity: K });
    expect($$(room, '.strip button')).toHaveLength(1);
  });

  it('a selected humidifier opens the dial with its name override', async () => {
    const room = mountRoom({ ...raw, entities: [K, { entity: APPLIANCE_IDS.humidifier, name: 'Bad' }] }, hassOf());
    await room.updateComplete;
    tile(room, 'Bad').click();
    await room.updateComplete;
    ($(room, 'button.who') as HTMLButtonElement).click();
    expect(vi.mocked(openEntitySheet).mock.calls[0][1]).toMatchObject({ type: CARD_TYPES.climateDial, entity: APPLIANCE_IDS.humidifier, name: 'Bad' });
  });

  it('a room of lights only shows no climate member', async () => {
    const room = mountRoom({ source: 'list', domains: ['light'], entities: [] }, hassOf());
    await room.updateComplete;
    expect(tiles(room)).toHaveLength(0);
  });
});

describe('climateMemberView', () => {
  const member = (entity: string) => ({ entity, name: 'X' });

  it('a running climate is on with the mode colour, glyph, figure and target', () => {
    const v = climateMemberView(hassOf(), member(K), 'dark');
    expect(v).toMatchObject({ domain: 'climate', available: true, on: true, value: '21.0', unit: '°', glyph: 'flame' });
    expect(v.target).toMatch(/°$/);
    expect(v.path).toBe(entityModeInfo(hassOf().states[K], hassOf().states[K].state).icon);
    expect(v.colour).toBe(tone(entityModeInfo(hassOf().states[K], hassOf().states[K].state).color, 'dark'));
    expect(v.status).toMatch(/21\.0° inside/);
  });

  it('an off climate is not on and has no target; unavailable and missing read as unavailable', () => {
    const hass = hassOf() as any;
    hass.states[K] = { ...hass.states[K], state: 'off' };
    const off = climateMemberView(hass, member(K), 'light');
    expect(off).toMatchObject({ available: true, on: false, target: null });
    expect(off.colour).toBe(neutralColour('light'));
    hass.states[K] = { ...hass.states[K], state: 'unavailable' };
    const dead = climateMemberView(hass, member(K), 'dark');
    expect(dead).toMatchObject({ available: false, on: false, value: '--', unit: '', target: null, status: 'Unavailable' });
    const gone = climateMemberView(hass, member('climate.nope'), 'dark');
    expect(gone).toMatchObject({ available: false, value: '--', status: 'Entity climate.nope not found' });
  });

  it('a humidifier shows its humidity with a percent sign', () => {
    const v = climateMemberView(hassOf(), member(APPLIANCE_IDS.humidifier), 'dark');
    expect(v).toMatchObject({ value: '45', unit: '%', on: true });
  });
});
