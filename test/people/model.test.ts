import { describe, expect, it } from 'vitest';
import type { HassEntity } from '@decibel95/liquid-core';
import { batteryBand, batteryPercent, isUnusablePerson, personBattery, personPicture, personSub, personTrackers, type PersonHass } from '../../src/people/model';

const WORDS: Record<string, string> = { home: 'Home', not_home: 'Away', unknown: 'Unknown', unavailable: 'Unavailable' };
const ent = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, last_changed = ''): HassEntity =>
  ({ entity_id, state, attributes, last_changed, last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

function hassWith(states: HassEntity[], extra: Partial<PersonHass> = {}): PersonHass {
  return {
    states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
    entities: {},
    devices: {},
    language: 'en',
    locale: { language: 'en', time_zone: 'server', time_format: '24' },
    config: { time_zone: 'UTC' },
    formatEntityState: (s: HassEntity) => WORDS[s.state] ?? s.state,
    ...extra,
  } as unknown as PersonHass;
}

describe('battery band (P4-TOK-8: warn at 30 or less, alert at 10 or less)', () => {
  it('boundaries', () => {
    expect(batteryBand(100)).toBe('plain');
    expect(batteryBand(31)).toBe('plain');
    expect(batteryBand(30)).toBe('warn');
    expect(batteryBand(11)).toBe('warn');
    expect(batteryBand(10)).toBe('alert');
    expect(batteryBand(0)).toBe('alert');
  });
});

describe('battery percent', () => {
  it('reads a whole percentage, rounded', () => {
    expect(batteryPercent(ent('sensor.b', '84'))).toBe(84);
    expect(batteryPercent(ent('sensor.b', '84.6'))).toBe(85);
    expect(batteryPercent(ent('sensor.b', '0'))).toBe(0);
    expect(batteryPercent(ent('sensor.b', '100'))).toBe(100);
  });
  it('anything else is undefined', () => {
    for (const s of ['unavailable', 'unknown', '', ' ', '101', '-1', 'low', 'NaN']) expect(batteryPercent(ent('sensor.b', s))).toBeUndefined();
    expect(batteryPercent(undefined)).toBeUndefined();
  });
});

describe('sub line', () => {
  it('home with since from last_changed in the HA zone', () => {
    const s = ent('person.anne', 'home', {}, '2026-12-15T08:12:00+00:00');
    expect(personSub(hassWith([s]), s)).toBe('Home, since 08:12');
  });
  it('unknown, unavailable and no last_changed give the word alone', () => {
    expect(personSub(hassWith([]), ent('person.a', 'unknown', {}, '2026-12-15T08:12:00+00:00'))).toBe('Unknown');
    expect(personSub(hassWith([]), ent('person.a', 'unavailable', {}, '2026-12-15T08:12:00+00:00'))).toBe('Unavailable');
    expect(personSub(hassWith([]), ent('person.a', 'not_home', {}, ''))).toBe('Away');
    expect(personSub(hassWith([]), ent('person.a', 'not_home', {}, 'garbage'))).toBe('Away');
  });
  it('a zone name is its own word, with since from the time of day in the HA hour cycle', () => {
    expect(personSub(hassWith([]), ent('person.a', 'Work', {}, ''))).toBe('Work');
    expect(personSub(hassWith([]), ent('person.a', 'Work', {}, '2026-12-15T09:05:00+00:00'))).toBe('Work, since 09:05');
    expect(personSub(hassWith([], { locale: { language: 'en', time_zone: 'server', time_format: '12' } } as never), ent('person.a', 'not_home', {}, '2026-12-15T21:40:00+00:00'))).toBe('Away, since 9:40 PM');
    expect(personSub(hassWith([], { config: { time_zone: 'Asia/Tokyo' } } as never), ent('person.a', 'home', {}, '2026-12-15T09:05:00+00:00'))).toBe('Home, since 18:05');
  });
  it('unusable states', () => {
    expect(isUnusablePerson('unknown')).toBe(true);
    expect(isUnusablePerson('unavailable')).toBe(true);
    expect(isUnusablePerson('home')).toBe(false);
    expect(isUnusablePerson('not_home')).toBe(false);
  });
});

describe('trackers', () => {
  it('lists the string ids of device_trackers', () => {
    expect(personTrackers(ent('person.a', 'home', { device_trackers: ['device_tracker.a', 5, '', 'device_tracker.b'] }))).toEqual(['device_tracker.a', 'device_tracker.b']);
    expect(personTrackers(ent('person.a', 'home', { device_trackers: 'x' }))).toEqual([]);
    expect(personTrackers(ent('person.a', 'home'))).toEqual([]);
  });
});

describe('person battery (P7-TOK-1)', () => {
  const person = ent('person.anne', 'home', { device_trackers: ['device_tracker.phone_anne'] });
  const registry = {
    entities: {
      'device_tracker.phone_anne': { entity_id: 'device_tracker.phone_anne', device_id: 'dev1', platform: 'mobile_app' },
      'sensor.phone_anne_battery': { entity_id: 'sensor.phone_anne_battery', device_id: 'dev1', platform: 'mobile_app' },
      'sensor.phone_anne_charging': { entity_id: 'sensor.phone_anne_charging', device_id: 'dev1', platform: 'mobile_app' },
    },
    devices: { dev1: { id: 'dev1', name: 'Anne phone' } },
  };
  const battery = ent('sensor.phone_anne_battery', '18', { device_class: 'battery', friendly_name: 'Phone Anne battery' });

  it('the configured entity wins, labelled with its device', () => {
    const h = hassWith([person, battery, ent('sensor.other', '77', { friendly_name: 'Other' })], registry as never);
    expect(personBattery(h, person, 'sensor.other')).toEqual({ entityId: 'sensor.other', percent: 77, band: 'plain', label: 'Other' });
    expect(personBattery(h, person, 'sensor.phone_anne_battery')).toEqual({ entityId: 'sensor.phone_anne_battery', percent: 18, band: 'warn', label: 'Anne phone' });
  });
  it('a configured entity that is not a percentage has no pill, even with a tracker battery', () => {
    const h = hassWith([person, battery, ent('sensor.bad', 'unavailable')], registry as never);
    expect(personBattery(h, person, 'sensor.bad')).toBeUndefined();
    expect(personBattery(h, person, 'sensor.missing')).toBeUndefined();
  });
  it('without a configured entity: the battery sensor of the tracker device', () => {
    const h = hassWith([person, battery, ent('sensor.phone_anne_charging', 'on')], registry as never);
    expect(personBattery(h, person)).toEqual({ entityId: 'sensor.phone_anne_battery', percent: 18, band: 'warn', label: 'Anne phone' });
  });
  it('the band at 10 and below is alert', () => {
    const h = hassWith([person, ent('sensor.phone_anne_battery', '10', { device_class: 'battery' })], registry as never);
    expect(personBattery(h, person)).toMatchObject({ percent: 10, band: 'alert' });
  });
  it('the first tracker with a battery wins; trackers without a device or battery are skipped', () => {
    const p = ent('person.anne', 'home', { device_trackers: ['device_tracker.none', 'device_tracker.nodev', 'device_tracker.phone_anne'] });
    const reg = {
      entities: { ...registry.entities, 'device_tracker.nodev': { entity_id: 'device_tracker.nodev', device_id: 'dev9', platform: 'x' }, 'device_tracker.none': { entity_id: 'device_tracker.none', platform: 'x' } },
      devices: registry.devices,
    };
    expect(personBattery(hassWith([p, battery], reg as never), p)).toMatchObject({ entityId: 'sensor.phone_anne_battery' });
  });
  it('a binary battery has no percentage and is skipped', () => {
    const bin = ent('binary_sensor.phone_anne_battery', 'on', { device_class: 'battery' });
    const reg = { entities: { ...registry.entities, 'binary_sensor.phone_anne_battery': { entity_id: bin.entity_id, device_id: 'dev1', platform: 'x' } }, devices: registry.devices };
    const reg2 = { ...reg, entities: { 'device_tracker.phone_anne': reg.entities['device_tracker.phone_anne'], 'binary_sensor.phone_anne_battery': reg.entities['binary_sensor.phone_anne_battery'] } };
    expect(personBattery(hassWith([person, bin], reg2 as never), person)).toBeUndefined();
  });
  it('a battery that reads unavailable gives no pill', () => {
    expect(personBattery(hassWith([person, ent('sensor.phone_anne_battery', 'unavailable', { device_class: 'battery' })], registry as never), person)).toBeUndefined();
  });
  it('a device id with no device in the registry labels with the sensor name', () => {
    const h = hassWith([ent('sensor.b', '50', { friendly_name: 'Phone' })], { entities: { 'sensor.b': { entity_id: 'sensor.b', device_id: 'gone', platform: 'x' } }, devices: {} } as never);
    expect(personBattery(h, ent('person.x', 'home'), 'sensor.b')?.label).toBe('Phone');
  });
  it('no trackers: no pill; the label falls back to the sensor name, then its id', () => {
    expect(personBattery(hassWith([ent('person.x', 'home')]), ent('person.x', 'home'))).toBeUndefined();
    const named = hassWith([ent('sensor.b', '50', { friendly_name: 'Phone' }), ent('sensor.c', '60')]);
    expect(personBattery(named, ent('person.x', 'home'), 'sensor.b')?.label).toBe('Phone');
    expect(personBattery(named, ent('person.x', 'home'), 'sensor.c')?.label).toBe('sensor.c');
  });
});

describe('person picture', () => {
  it('prefers entity_picture_local, goes through hassUrl, and is undefined without one', () => {
    const url = { hassUrl: (p: string) => `https://ha${p}` };
    expect(personPicture(url, ent('person.a', 'home', { entity_picture: '/a.png', entity_picture_local: '/local.png' }))).toBe('https://ha/local.png');
    expect(personPicture(url, ent('person.a', 'home', { entity_picture: '/a.png' }))).toBe('https://ha/a.png');
    expect(personPicture({}, ent('person.a', 'home', { entity_picture: '/a.png' }))).toBe('/a.png');
    expect(personPicture(url, ent('person.a', 'home', { entity_picture: '' }))).toBeUndefined();
    expect(personPicture(url, ent('person.a', 'home', { entity_picture: 5 }))).toBeUndefined();
    expect(personPicture(url, ent('person.a', 'home'))).toBeUndefined();
    expect(personPicture(url, undefined)).toBeUndefined();
  });
});
