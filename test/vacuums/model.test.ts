import { describe, expect, it } from 'vitest';
import type { HassEntity } from '@decibel95/liquid-core';
import {
  VACUUM_FEATURE,
  batteryCandidates,
  batteryLevel,
  currentFanSpeed,
  fanKey,
  fanLabel,
  fanSpeeds,
  hasFeature,
  isVacuumEntity,
  prettyFan,
  robotSubParts,
  vacuumControls,
  vacuumKind,
  type RobotHass,
} from '../../src/vacuums';

const ent = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes, last_changed: '', last_updated: '' }) as unknown as HassEntity;
const vac = (state: string, features: number, attributes: Record<string, unknown> = {}) => ent('vacuum.v', state, { supported_features: features, ...attributes });
const ALL = 4 + 8 + 16 + 32 + 4096 + 8192;
const ON = { dock: true, fan: true };

describe('vacuum model: ids, feature bits and kinds', () => {
  it('knows the HA VacuumEntityFeature bits it reads', () => {
    expect(VACUUM_FEATURE).toEqual({ PAUSE: 4, STOP: 8, RETURN_HOME: 16, FAN_SPEED: 32, STATE: 4096, START: 8192 });
  });

  it('accepts only vacuum.* ids of lower case, digits and underscores', () => {
    expect(isVacuumEntity('vacuum.demo_vacuum_0')).toBe(true);
    expect(isVacuumEntity('vacuum.')).toBe(false);
    expect(isVacuumEntity('vacuum.Demo')).toBe(false);
    expect(isVacuumEntity('xvacuum.demo')).toBe(false);
    expect(isVacuumEntity('vacuum.demo.x')).toBe(false);
    expect(isVacuumEntity(5)).toBe(false);
    expect(isVacuumEntity(undefined)).toBe(false);
  });

  it('tints cleaning and returning neutral, error alert and everything else plain (P7-COL-2)', () => {
    expect(vacuumKind('cleaning')).toBe('neutral');
    expect(vacuumKind('returning')).toBe('neutral');
    expect(vacuumKind('error')).toBe('alert');
    for (const s of ['docked', 'idle', 'paused', 'unavailable', 'unknown', 'mopping', '']) expect(vacuumKind(s)).toBe('plain');
  });

  it('reads one feature bit at a time and treats a missing or odd attribute as no feature', () => {
    for (const [bit, other] of [[4, 8], [8, 4], [16, 32], [32, 16], [4096, 8192], [8192, 4096]] as const) {
      expect(hasFeature(vac('docked', bit), bit)).toBe(true);
      expect(hasFeature(vac('docked', other), bit)).toBe(false);
    }
    expect(hasFeature(vac('docked', ALL), 8192)).toBe(true);
    expect(hasFeature(ent('vacuum.v', 'docked'), 4)).toBe(false);
    expect(hasFeature(ent('vacuum.v', 'docked', { supported_features: 'x' }), 4)).toBe(false);
    expect(hasFeature(ent('vacuum.v', 'docked', { supported_features: null }), 4)).toBe(false);
    expect(hasFeature(vac('docked', 0), 4)).toBe(false);
  });
});

describe('vacuum model: fan speeds', () => {
  it('lists the strings of fan_speed_list in order and nothing else', () => {
    expect(fanSpeeds(vac('docked', 0, { fan_speed_list: ['Min', 'Medium', 'Max'] }))).toEqual(['Min', 'Medium', 'Max']);
    expect(fanSpeeds(vac('docked', 0, { fan_speed_list: ['Min', 3, '', null, 'Max'] }))).toEqual(['Min', 'Max']);
    expect(fanSpeeds(vac('docked', 0, { fan_speed_list: 'Min' }))).toEqual([]);
    expect(fanSpeeds(vac('docked', 0))).toEqual([]);
  });

  it('reads the current fan speed only when it is a non-empty string', () => {
    expect(currentFanSpeed(vac('docked', 0, { fan_speed: 'Medium' }))).toBe('Medium');
    expect(currentFanSpeed(vac('docked', 0, { fan_speed: '' }))).toBeUndefined();
    expect(currentFanSpeed(vac('docked', 0, { fan_speed: 3 }))).toBeUndefined();
    expect(currentFanSpeed(vac('docked', 0))).toBeUndefined();
  });
});

describe('vacuum model: which buttons show and which are enabled (P7-CHO-6 A, P7-CHO-7 A, P7-CON-4)', () => {
  it('shows Pause while cleaning when the entity can pause', () => {
    const c = vacuumControls(vac('cleaning', ALL), ON);
    expect(c.primary).toBe('pause');
    expect(c.primaryEnabled).toBe(true);
  });

  it('shows Stop while cleaning only when PAUSE is missing and STOP is there', () => {
    expect(vacuumControls(vac('cleaning', ALL - 4), ON).primary).toBe('stop');
    expect(vacuumControls(vac('cleaning', 8 + 8192), ON).primary).toBe('stop');
    // PAUSE wins over STOP; there is no option that forces Stop.
    expect(vacuumControls(vac('cleaning', 4 + 8), ON).primary).toBe('pause');
    expect(vacuumControls(vac('cleaning', 4), ON).primary).toBe('pause');
    // neither: no button; START does not matter while cleaning
    expect(vacuumControls(vac('cleaning', 8192 + 16), ON).primary).toBeNull();
  });

  it('shows Start in every other state when the entity has START, and nothing without it', () => {
    for (const state of ['docked', 'idle', 'paused', 'returning', 'error', 'unknown', 'unavailable']) {
      expect(vacuumControls(vac(state, 8192), ON).primary, state).toBe('start');
      expect(vacuumControls(vac(state, ALL - 8192), ON).primary, state).toBeNull();
    }
  });

  it('enables the first button except when unavailable', () => {
    expect(vacuumControls(vac('docked', ALL), ON).primaryEnabled).toBe(true);
    expect(vacuumControls(vac('paused', ALL), ON).primaryEnabled).toBe(true);
    expect(vacuumControls(vac('error', ALL), ON).primaryEnabled).toBe(true);
    expect(vacuumControls(vac('unknown', ALL), ON).primaryEnabled).toBe(true);
    expect(vacuumControls(vac('unavailable', ALL), ON).primaryEnabled).toBe(false);
  });

  it('shows Return to dock with the option and the RETURN_HOME bit', () => {
    expect(vacuumControls(vac('cleaning', ALL), ON).dock).toBe(true);
    expect(vacuumControls(vac('cleaning', ALL - 16), ON).dock).toBe(false);
    expect(vacuumControls(vac('cleaning', ALL), { dock: false, fan: true }).dock).toBe(false);
  });

  it('dims and disables Return to dock while docked, returning or unavailable only', () => {
    for (const [state, enabled] of [['docked', false], ['returning', false], ['unavailable', false], ['cleaning', true], ['paused', true], ['idle', true], ['error', true], ['unknown', true]] as const) {
      expect(vacuumControls(vac(state, ALL), ON).dockEnabled, state).toBe(enabled);
    }
  });

  it('shows the fan chip with the option, the FAN_SPEED bit and a non-empty list', () => {
    const list = { fan_speed_list: ['Min', 'Max'] };
    expect(vacuumControls(vac('docked', ALL, list), ON).fan).toBe(true);
    expect(vacuumControls(vac('docked', ALL - 32, list), ON).fan).toBe(false);
    expect(vacuumControls(vac('docked', ALL, list), { dock: true, fan: false }).fan).toBe(false);
    expect(vacuumControls(vac('docked', ALL, { fan_speed_list: [] }), ON).fan).toBe(false);
    expect(vacuumControls(vac('docked', ALL), ON).fan).toBe(false);
  });

  it('enables the fan chip except when unavailable', () => {
    const list = { fan_speed_list: ['Min'] };
    expect(vacuumControls(vac('cleaning', ALL, list), ON).fanEnabled).toBe(true);
    expect(vacuumControls(vac('unavailable', ALL, list), ON).fanEnabled).toBe(false);
  });

  it('shows nothing for an entity without features', () => {
    expect(vacuumControls(vac('docked', 0), ON)).toEqual({ primary: null, primaryEnabled: true, dock: false, dockEnabled: false, fan: false, fanEnabled: true });
  });
});

describe('vacuum model: the sub line parts', () => {
  it('keeps the battery after the word in the states where it means something', () => {
    for (const state of ['docked', 'cleaning', 'paused', 'idle', 'mowing']) expect(robotSubParts(state, 80, true), state).toEqual({ battery: 80, alert: false });
  });

  it('drops the battery for unavailable, unknown, error and returning', () => {
    for (const state of ['unavailable', 'unknown', 'error', 'returning']) expect(robotSubParts(state, 80, true).battery, state).toBeNull();
  });

  it('drops the battery without the option or without a level, and keeps zero', () => {
    expect(robotSubParts('docked', 80, false).battery).toBeNull();
    expect(robotSubParts('docked', null, true).battery).toBeNull();
    expect(robotSubParts('docked', 0, true).battery).toBe(0);
  });

  it('flags the error word for the warn text style, and only that', () => {
    expect(robotSubParts('error', 50, true).alert).toBe(true);
    for (const state of ['docked', 'cleaning', 'returning', 'paused', 'unavailable', 'unknown']) expect(robotSubParts(state, 50, true).alert, state).toBe(false);
  });
});

describe('vacuum model: the battery lookup', () => {
  const sensor = (id: string, state: string, device_class: string | null = 'battery') => [id, ent(id, state, device_class ? { device_class } : {})] as const;
  const hass = (extra: Record<string, HassEntity>, entities: Record<string, { device_id?: string | null }>): RobotHass => ({ states: extra, entities });

  it('uses the configured battery_entity alone, whatever the device has', () => {
    const h = hass(Object.fromEntries([sensor('sensor.own', '41', null), sensor('sensor.dev_battery', '99')]), {
      'vacuum.v': { device_id: 'd1' },
      'sensor.dev_battery': { device_id: 'd1' },
    });
    expect(batteryCandidates(h, 'vacuum.v', 'sensor.own')).toEqual(['sensor.own']);
    expect(batteryLevel(h, 'vacuum.v', 'sensor.own')).toBe(41);
    // a configured sensor that has no number shows no battery; the device's sensor is not a fallback
    expect(batteryLevel(hass({ 'sensor.own': ent('sensor.own', 'unavailable') }, { 'vacuum.v': { device_id: 'd1' }, 'sensor.dev_battery': { device_id: 'd1' } }), 'vacuum.v', 'sensor.own')).toBeNull();
    expect(batteryLevel(hass({}, {}), 'vacuum.v', 'sensor.gone')).toBeNull();
  });

  it('finds the battery sensor on the same device, sorted by id, and only sensors with device_class battery', () => {
    const states = Object.fromEntries([
      sensor('sensor.z_battery', '10'),
      sensor('sensor.a_battery', '70'),
      sensor('sensor.other_device', '5'),
      sensor('sensor.not_battery', '33', 'temperature'),
      sensor('sensor.no_class', '34', null),
      sensor('binary_sensor.low', 'off'),
    ]);
    const entities = {
      'vacuum.v': { device_id: 'd1' },
      'sensor.z_battery': { device_id: 'd1' },
      'sensor.a_battery': { device_id: 'd1' },
      'sensor.other_device': { device_id: 'd2' },
      'sensor.not_battery': { device_id: 'd1' },
      'sensor.no_class': { device_id: 'd1' },
      'binary_sensor.low': { device_id: 'd1' },
    };
    const h = hass(states, entities);
    expect(batteryCandidates(h, 'vacuum.v')).toEqual(['sensor.a_battery', 'sensor.z_battery']);
    expect(batteryLevel(h, 'vacuum.v')).toBe(70);
  });

  it('looks the device up once per entities object, and again for a new one', () => {
    const entities: Record<string, { device_id?: string | null }> = { 'vacuum.v': { device_id: 'd' }, 'sensor.b': { device_id: 'd' } };
    const states = Object.fromEntries([sensor('sensor.b', '50'), sensor('sensor.c', '60')]);
    expect(batteryCandidates({ states, entities }, 'vacuum.v')).toEqual(['sensor.b']);
    // the same entities object is not scanned again: a sensor added in place is not seen
    entities['sensor.c'] = { device_id: 'd' };
    expect(batteryCandidates({ states, entities }, 'vacuum.v')).toEqual(['sensor.b']);
    // HA replaces the object on a registry change: the new one is read
    expect(batteryCandidates({ states, entities: { ...entities } }, 'vacuum.v')).toEqual(['sensor.b', 'sensor.c']);
    // the device class is read from the states on every call
    expect(batteryCandidates({ states: { ...states, 'sensor.b': ent('sensor.b', '50', { device_class: 'temperature' }) }, entities }, 'vacuum.v')).toEqual([]);
  });

  it('takes the next candidate when the first has no number', () => {
    const h = hass(Object.fromEntries([sensor('sensor.a', 'unavailable'), sensor('sensor.b', '55')]), { 'vacuum.v': { device_id: 'd' }, 'sensor.a': { device_id: 'd' }, 'sensor.b': { device_id: 'd' } });
    expect(batteryLevel(h, 'vacuum.v')).toBe(55);
  });

  it('finds nothing without a registry entry, a device or a sensor', () => {
    expect(batteryCandidates({ states: {} }, 'vacuum.v')).toEqual([]);
    expect(batteryCandidates(hass({}, {}), 'vacuum.v')).toEqual([]);
    expect(batteryCandidates(hass({}, { 'vacuum.v': { device_id: null } }), 'vacuum.v')).toEqual([]);
    expect(batteryCandidates(hass({}, { 'vacuum.v': { device_id: 'd' } }), 'vacuum.v')).toEqual([]);
    expect(batteryLevel(hass({}, { 'vacuum.v': {} }), 'vacuum.v')).toBeNull();
  });

  it('reads a level as a whole percentage between 0 and 100', () => {
    const level = (state: string) => batteryLevel(hass({ 'sensor.b': ent('sensor.b', state) }, {}), 'vacuum.v', 'sensor.b');
    expect(level('80')).toBe(80);
    expect(level('79.6')).toBe(80);
    expect(level('79.4')).toBe(79);
    expect(level('0')).toBe(0);
    expect(level('100')).toBe(100);
    expect(level('130')).toBe(100);
    expect(level('-5')).toBe(0);
    expect(level('')).toBeNull();
    expect(level('  ')).toBeNull();
    expect(level('unknown')).toBeNull();
    expect(level('abc')).toBeNull();
  });
});

describe('vacuum model: fan speed labels', () => {
  const words: Record<string, string> = { 'vacuum.fanSpeeds.quiet': 'Rustig', 'vacuum.fanSpeeds.max_plus': 'Max+' };
  const translate = (key: string) => words[key];

  it('prettifies: underscores and hyphens become spaces, the first letter is a capital, the rest stays as given', () => {
    expect(prettyFan('max_plus')).toBe('Max plus');
    expect(prettyFan('super-quiet')).toBe('Super quiet');
    expect(prettyFan('Turbo_PLUS')).toBe('Turbo PLUS');
    expect(prettyFan('a__b--c')).toBe('A b c');
    expect(prettyFan('_x_')).toBe('X');
    expect(prettyFan('eco')).toBe('Eco');
    expect(prettyFan('')).toBe('');
  });

  it('builds the translation key from the normalised value', () => {
    expect(fanKey('Quiet')).toBe('vacuum.fanSpeeds.quiet');
    expect(fanKey(' Max Plus ')).toBe('vacuum.fanSpeeds.max_plus');
    expect(fanKey('max-plus')).toBe('vacuum.fanSpeeds.max_plus');
    expect(fanKey('MAX__PLUS')).toBe('vacuum.fanSpeeds.max_plus');
    expect(fanKey('Level 2')).toBe('vacuum.fanSpeeds.level_2');
    expect(fanKey('Max+')).toBeNull();
    expect(fanKey('a.b')).toBeNull();
    expect(fanKey('')).toBeNull();
  });

  it('translates a common value, case-insensitively after normalising', () => {
    expect(fanLabel('quiet', undefined, translate)).toBe('Rustig');
    expect(fanLabel('Quiet', undefined, translate)).toBe('Rustig');
    expect(fanLabel('QUIET', undefined, translate)).toBe('Rustig');
    expect(fanLabel('Max-Plus', undefined, translate)).toBe('Max+');
  });

  it('prettifies a value without a translation, and without a translate function', () => {
    expect(fanLabel('eco_boost', undefined, translate)).toBe('Eco boost');
    expect(fanLabel('quiet')).toBe('Quiet');
    expect(fanLabel('max_plus', {}, () => undefined)).toBe('Max plus');
    expect(fanLabel('Max+', undefined, translate)).toBe('Max+');
  });

  it('lets fan_labels win over the translation and the prettifying, matched on the raw value', () => {
    expect(fanLabel('quiet', { quiet: 'Night' }, translate)).toBe('Night');
    expect(fanLabel('eco_boost', { eco_boost: 'Eco' }, translate)).toBe('Eco');
    expect(fanLabel('Quiet', { quiet: 'Night' }, translate)).toBe('Rustig');
  });

  it('ignores a blank override and one that is only on the prototype', () => {
    expect(fanLabel('quiet', { quiet: '  ' }, translate)).toBe('Rustig');
    expect(fanLabel('quiet', { quiet: '' }, translate)).toBe('Rustig');
    expect(fanLabel('constructor', {}, translate)).toBe('Constructor');
    expect(fanLabel('toString', {})).toBe('ToString');
  });

  it('gives the raw value for a value that is only separators', () => {
    expect(fanLabel('_', undefined, translate)).toBe('_');
    expect(fanLabel('', undefined, translate)).toBe('');
  });
});
