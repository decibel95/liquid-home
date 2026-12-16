// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import { ICONS } from '@decibel95/liquid-core';
import '../../../src/cards/room';
import { normalizeConfig, pruneConfig, roomAreas, sensorOverride } from '../../../src/cards/room/config';
import { compactGlyph } from '../../../src/cards/room/model';
import { needsSetup, roomMembers, roomTitle, firstAreaWithLights } from '../../../src/cards/room/members';
import { roomAlerts, roomAttention, roomAttentionIds, roomSensorIds, roomSensorLine } from '../../../src/cards/room/sensors';
import { $$, mountRoom, text, type AnyEl } from './helpers';

afterEach(() => {
  document.body.innerHTML = '';
});

const st = (id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: id, state, attributes, last_changed: '', last_updated: '', context: {} });

function hassOf(): HomeAssistant {
  const states: Record<string, unknown> = {};
  const entities: Record<string, unknown> = {};
  const devices: Record<string, unknown> = { dev_hob: { id: 'dev_hob', area_id: 'keuken' } };
  const add = (id: string, area: string | null, state: string, attributes: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => {
    states[id] = st(id, state, attributes);
    entities[id] = { entity_id: id, platform: 'demo', ...(area ? { area_id: area } : {}), ...extra };
  };
  add('light.zeta', 'woonkamer', 'off', { friendly_name: 'Zeta' });
  add('light.alpha', 'keuken', 'on', { friendly_name: 'Alpha' });
  add('light.mid', 'eetkamer', 'off', { friendly_name: 'Mid' });
  add('light.far', 'garage', 'off', { friendly_name: 'Far' });
  add('light.hob', null, 'off', { friendly_name: 'Hob' }, { device_id: 'dev_hob' });
  add('light.hidden', 'keuken', 'off', { friendly_name: 'Hidden' }, { hidden_by: 'user' });
  add('cover.blind', 'keuken', 'closed', { friendly_name: 'Blind' });
  add('sensor.t1', 'woonkamer', '20', { device_class: 'temperature', unit_of_measurement: '°C' });
  add('sensor.t2', 'woonkamer', '70', { device_class: 'temperature', unit_of_measurement: '°F' });
  add('sensor.t3', 'keuken', '24', { device_class: 'temperature', unit_of_measurement: '°C' });
  add('sensor.h1', 'woonkamer', '40', { device_class: 'humidity', unit_of_measurement: '%' });
  add('sensor.h2', 'keuken', '62', { device_class: 'humidity', unit_of_measurement: '%' });
  add('sensor.h3', 'eetkamer', '50', { device_class: 'humidity', unit_of_measurement: '%' });
  add('sensor.t_far', 'garage', '5', { device_class: 'temperature', unit_of_measurement: '°C' });
  add('binary_sensor.leak', 'eetkamer', 'on', { device_class: 'moisture', friendly_name: 'Leak' });
  add('binary_sensor.smoke', 'keuken', 'on', { device_class: 'smoke', friendly_name: 'Smoke' });
  add('lock.door', 'eetkamer', 'unlocked', { friendly_name: 'Door' });
  add('lock.gate', 'garage', 'unlocked', { friendly_name: 'Gate' });
  return {
    states,
    entities,
    devices,
    areas: {
      woonkamer: { area_id: 'woonkamer', name: 'Living Room', icon: 'mdi:sofa' },
      keuken: { area_id: 'keuken', name: 'Kitchen', icon: 'mdi:nonexistent-xyz' },
      eetkamer: { area_id: 'eetkamer', name: 'Dining Room' },
      garage: { area_id: 'garage', name: 'Garage' },
    },
    language: 'en',
    locale: { language: 'en' },
  } as never;
}

describe('roomAreas', () => {
  it('gives one id for a string, trimmed', () => {
    expect(roomAreas('woonkamer')).toEqual(['woonkamer']);
    expect(roomAreas('  woonkamer ')).toEqual(['woonkamer']);
  });
  it('keeps the order of a list, trims, drops blanks, repeats and non-strings', () => {
    expect(roomAreas([' keuken', 'woonkamer', '', '  ', 'keuken', 3, null, 'eetkamer', 'woonkamer'])).toEqual(['keuken', 'woonkamer', 'eetkamer']);
  });
  it('gives none for anything else', () => {
    for (const raw of [undefined, null, '', '   ', 5, {}, [], [''], true]) expect(roomAreas(raw)).toEqual([]);
  });
  it('sensorOverride trims and drops blanks and non-strings', () => {
    expect(sensorOverride(' sensor.a ')).toBe('sensor.a');
    for (const raw of [undefined, '', '  ', 4, null, ['sensor.a']]) expect(sensorOverride(raw)).toBeUndefined();
  });
});

describe('config: area list and sensor options', () => {
  it('normalizeConfig keeps area as given and the options untouched', () => {
    expect(normalizeConfig({ type: 'x', area: ['a', 'b'] }).area).toEqual(['a', 'b']);
    expect(normalizeConfig({ type: 'x', area: 'a' }).area).toBe('a');
    const n = normalizeConfig({ type: 'x', area: 'a', temperature_entity: 'sensor.t', humidity_entity: 'sensor.h' });
    expect(n.temperature_entity).toBe('sensor.t');
    expect(n.humidity_entity).toBe('sensor.h');
  });
  it('prune: a list of one is a string, longer lists stay lists, an empty list is dropped', () => {
    expect(pruneConfig(normalizeConfig({ type: 'x', area: ['keuken'] })).area).toBe('keuken');
    expect(pruneConfig(normalizeConfig({ type: 'x', area: [' keuken ', 'keuken'] })).area).toBe('keuken');
    expect(pruneConfig(normalizeConfig({ type: 'x', area: ['keuken', 'woonkamer', 'keuken'] })).area).toEqual(['keuken', 'woonkamer']);
    expect('area' in pruneConfig(normalizeConfig({ type: 'x', area: [] }))).toBe(false);
    expect('area' in pruneConfig(normalizeConfig({ type: 'x', area: ['', ' '] }))).toBe(false);
    expect(pruneConfig(normalizeConfig({ type: 'x', area: 'woonkamer' })).area).toBe('woonkamer');
  });
  it('prune: the entity options are written only when set', () => {
    const none = pruneConfig(normalizeConfig({ type: 'x', area: 'a', temperature_entity: '', humidity_entity: '  ' }));
    expect('temperature_entity' in none).toBe(false);
    expect('humidity_entity' in none).toBe(false);
    expect(pruneConfig(normalizeConfig({ type: 'x', area: 'a', temperature_entity: ' sensor.t ' })).temperature_entity).toBe('sensor.t');
    const both = pruneConfig(normalizeConfig({ type: 'x', source: 'list', entities: ['light.a'], temperature_entity: 'sensor.t', humidity_entity: 'sensor.h' }));
    expect(both.temperature_entity).toBe('sensor.t');
    expect(both.humidity_entity).toBe('sensor.h');
  });
  it('prune keeps the key order of a plain area config', () => {
    const out = pruneConfig(normalizeConfig({ type: 'x', area: 'a', title: 'T' }));
    expect(Object.keys(out)).toEqual(['type', 'area', 'title', 'config_version', 'source']);
  });
});

describe('members over several areas', () => {
  const hass = hassOf();
  const ids = (cfg: Record<string, unknown>) => roomMembers(hass, { source: 'area', ...cfg } as never).map((m) => m.entity);
  it('a string is one area, as before', () => {
    expect(ids({ area: 'keuken' })).toEqual(['light.alpha', 'light.hob']);
  });
  it('holds the lights of every listed area, sorted by name, hidden ones left out', () => {
    expect(ids({ area: ['woonkamer', 'keuken', 'eetkamer'] })).toEqual(['light.alpha', 'light.hob', 'light.mid', 'light.zeta']);
  });
  it('counts an entity of two listed areas once, and a repeated area adds nothing', () => {
    expect(ids({ area: ['keuken', 'keuken', ' keuken'] })).toEqual(['light.alpha', 'light.hob']);
  });
  it('keeps the domain order over all areas (lights, then covers)', () => {
    expect(ids({ area: ['keuken', 'woonkamer'], domains: ['light', 'cover'] })).toEqual(['light.alpha', 'light.hob', 'light.zeta', 'cover.blind']);
  });
  it('exclude and the power entity apply across areas', () => {
    expect(ids({ area: ['woonkamer', 'keuken'], exclude: ['light.alpha'], power_entity: 'light.zeta' })).toEqual(['light.hob']);
  });
  it('no usable area gives no members', () => {
    expect(ids({ area: [] })).toEqual([]);
    expect(ids({ area: ['', ' '] })).toEqual([]);
    expect(ids({})).toEqual([]);
  });
  it('needsSetup: an empty list is setup, a list with an area is not', () => {
    expect(needsSetup({ source: 'area', area: [] })).toBe(true);
    expect(needsSetup({ source: 'area', area: [' '] })).toBe(true);
    expect(needsSetup({ source: 'area', area: ['keuken'] })).toBe(false);
    expect(needsSetup({ source: 'area', area: 'keuken' })).toBe(false);
    expect(needsSetup({ source: 'area' })).toBe(true);
  });
  it('the title is the name of the first area; a title wins; a list room keeps "Lights"', () => {
    expect(roomTitle(hass, { source: 'area', area: ['keuken', 'woonkamer'] })).toBe('Kitchen');
    expect(roomTitle(hass, { source: 'area', area: ['unknown_area', 'keuken'] })).toBe('unknown_area');
    expect(roomTitle(hass, { source: 'area', area: ' woonkamer ' })).toBe('Living Room');
    expect(roomTitle(hass, { source: 'area', area: ['keuken'], title: 'Mine' })).toBe('Mine');
    expect(roomTitle(hass, { source: 'list', area: ['keuken'] })).toBe('Lights');
  });
  it('the compact glyph is the first area icon', () => {
    expect(compactGlyph(hass, ['woonkamer', 'keuken'])).toBe(ICONS.sofa);
    expect(compactGlyph(hass, ['keuken', 'woonkamer'])).toBe(ICONS.house);
    expect(compactGlyph(hass, [])).toBe(ICONS.house);
  });
  it('the picker stub still finds a single area', () => {
    expect(firstAreaWithLights(hass)).toBe('eetkamer');
  });
});

describe('sensor line over several areas', () => {
  const hass = hassOf();
  const line = (area: unknown, overrides = {}) => roomSensorLine(hass, area as never, overrides);
  it('the mean spans the sensors of all areas with the most common unit', () => {
    // 20 and 24 degrees C (the 70 F is another unit); humidity 40, 62 and 50
    expect(line(['woonkamer', 'keuken'])).toEqual([
      { kind: 'temperature', text: '22.0\u00A0°C' },
      { kind: 'humidity', text: '51%' },
    ]);
    expect(line(['woonkamer', 'keuken', 'eetkamer']).find((i) => i.kind === 'humidity')?.text).toBe('51%');
  });
  it('one area alone is unchanged', () => {
    expect(line('woonkamer')).toEqual([
      { kind: 'temperature', text: '20.0\u00A0°C' },
      { kind: 'humidity', text: '40%' },
    ]);
    expect(line(['eetkamer'])).toEqual([{ kind: 'humidity', text: '50%' }]);
  });
  it('areas without sensors and no area give no line', () => {
    expect(line([])).toEqual([]);
    expect(line(undefined)).toEqual([]);
    expect(line(['unknown_area'])).toEqual([]);
  });
  it('sensor ids, attention ids and alerts cover every area', () => {
    expect(roomSensorIds(hass, ['keuken', 'eetkamer']).sort()).toEqual(['binary_sensor.leak', 'binary_sensor.smoke', 'sensor.h2', 'sensor.h3', 'sensor.t3']);
    expect(roomSensorIds(hass, 'eetkamer').sort()).toEqual(['binary_sensor.leak', 'sensor.h3']);
    expect(roomSensorIds(hass, [])).toEqual([]);
    expect(roomAttentionIds(hass, ['eetkamer', 'garage'])).toEqual(['lock.door', 'lock.gate']);
    expect(roomAlerts(hass, ['eetkamer', 'keuken']).map((c) => c.entity)).toEqual(['binary_sensor.leak', 'binary_sensor.smoke']);
    expect(roomAttention(hass, ['eetkamer', 'garage']).map((c) => c.entity)).toEqual(['lock.door', 'lock.gate']);
    expect(roomAlerts(hass, [])).toEqual([]);
  });
});

describe('sensor overrides', () => {
  const withState = (id: string, state: string, attributes: Record<string, unknown>) => {
    const h = hassOf();
    (h.states as Record<string, unknown>)[id] = st(id, state, attributes);
    return h;
  };
  it('replace the mean, with the sensor unit and the usual decimals', () => {
    const h = withState('sensor.ext', '19.26', { unit_of_measurement: '°C' });
    expect(roomSensorLine(h, ['woonkamer', 'keuken'], { temperature: 'sensor.ext' })).toEqual([
      { kind: 'temperature', text: '19.3\u00A0°C' },
      { kind: 'humidity', text: '51%' },
    ]);
    const f = withState('sensor.ext', '68', { unit_of_measurement: '°F' });
    expect(roomSensorLine(f, 'woonkamer', { temperature: 'sensor.ext' })[0]).toEqual({ kind: 'temperature', text: '68.0\u00A0°F' });
  });
  it('humidity: no decimals, % against the number; the other item keeps its mean', () => {
    const h = withState('sensor.hum', '47.6', { unit_of_measurement: '%' });
    expect(roomSensorLine(h, 'woonkamer', { humidity: 'sensor.hum' })).toEqual([
      { kind: 'temperature', text: '20.0\u00A0°C' },
      { kind: 'humidity', text: '48%' },
    ]);
  });
  it('a sensor without a unit prints the bare number', () => {
    const h = withState('sensor.bare', '21', {});
    expect(roomSensorLine(h, [], { temperature: 'sensor.bare' })).toEqual([{ kind: 'temperature', text: '21.0' }]);
  });
  it('works without an area (a list room)', () => {
    const h = withState('sensor.hum', '30', { unit_of_measurement: '%' });
    expect(roomSensorLine(h, undefined, { humidity: 'sensor.hum' })).toEqual([{ kind: 'humidity', text: '30%' }]);
  });
  it('an unusable, empty, non-numeric or missing sensor leaves the item out (no fall back to the mean)', () => {
    for (const state of ['unavailable', 'unknown', '', '  ', 'abc', 'NaN', 'Infinity']) {
      const h = withState('sensor.ext', state, { unit_of_measurement: '°C' });
      expect(roomSensorLine(h, 'woonkamer', { temperature: 'sensor.ext' }), state).toEqual([{ kind: 'humidity', text: '40%' }]);
    }
    expect(roomSensorLine(hassOf(), 'woonkamer', { temperature: 'sensor.nope' })).toEqual([{ kind: 'humidity', text: '40%' }]);
  });
  it('honours the display_precision of the override sensor (0..20), else the default decimals', () => {
    const at = (precision: unknown) => {
      const h = withState('sensor.ext', '19.26', { unit_of_measurement: '°C' });
      (h.entities as Record<string, unknown>)['sensor.ext'] = { entity_id: 'sensor.ext', platform: 'demo', display_precision: precision };
      return roomSensorLine(h, [], { temperature: 'sensor.ext' })[0].text;
    };
    expect(at(0)).toBe('19\u00A0°C');
    expect(at(2)).toBe('19.26\u00A0°C');
    expect(at(3)).toBe('19.260\u00A0°C');
    expect(at(null)).toBe('19.3\u00A0°C');
    expect(at(1.5)).toBe('19.3\u00A0°C');
    expect(at(21)).toBe('19.3\u00A0°C');
    expect(at(-1)).toBe('19.3\u00A0°C');
    const hum = withState('sensor.hum', '47.64', { unit_of_measurement: '%' });
    (hum.entities as Record<string, unknown>)['sensor.hum'] = { entity_id: 'sensor.hum', platform: 'demo', display_precision: 1 };
    expect(roomSensorLine(hum, [], { humidity: 'sensor.hum' })[0].text).toBe('47.6%');
  });
  it('a negative value that rounds to zero never prints -0.0', () => {
    const h = withState('sensor.ext', '-0.04', { unit_of_measurement: '°C' });
    expect(roomSensorLine(h, [], { temperature: 'sensor.ext' })).toEqual([{ kind: 'temperature', text: '0.0\u00A0°C' }]);
  });
});

describe('the card with several areas and sensor options', () => {
  const items = (el: AnyEl) => $$(el, '.rs .rsi').map((n) => text(n));
  const withSensor = (id: string, state: string, attributes: Record<string, unknown>) => {
    const h = hassOf();
    (h.states as Record<string, unknown>)[id] = st(id, state, attributes);
    return h;
  };

  it('shows the members of all areas and the first area as the title', async () => {
    const el = mountRoom({ source: 'area', area: ['keuken', 'woonkamer'] }, hassOf());
    await el.updateComplete;
    expect($$(el, 'button.room').map((b) => text(b.querySelector('.rname')))).toEqual(['Alpha', 'Hob', 'Zeta']);
    expect(text(el.shadowRoot!.querySelector('.title,.ctitle,h2,h3'))).toContain('Kitchen');
    expect(items(el)).toEqual(['22.0 °C', '51%']);
  });

  it('an area room shows the override instead of the mean', async () => {
    const el = mountRoom({ source: 'area', area: ['woonkamer', 'keuken'], temperature_entity: 'sensor.ext' }, withSensor('sensor.ext', '18.04', { unit_of_measurement: '°C' }));
    await el.updateComplete;
    expect(items(el)).toEqual(['18.0 °C', '51%']);
  });

  it('a list room shows a line only with an override', async () => {
    const list = { source: 'list', entities: ['light.zeta'] };
    const none = mountRoom(list, hassOf());
    await none.updateComplete;
    expect(items(none)).toEqual([]);
    const some = mountRoom({ ...list, humidity_entity: 'sensor.hum', temperature_entity: 'sensor.t3' }, withSensor('sensor.hum', '33.4', { unit_of_measurement: '%' }));
    await some.updateComplete;
    expect(items(some)).toEqual(['24.0 °C', '33%']);
    const off = mountRoom({ ...list, humidity_entity: 'sensor.hum', show_sensors: false }, withSensor('sensor.hum', '33.4', { unit_of_measurement: '%' }));
    await off.updateComplete;
    expect(items(off)).toEqual([]);
  });

  it('a list room has no alert chips even with an override', async () => {
    const el = mountRoom({ source: 'list', entities: ['light.zeta'], area: 'eetkamer', temperature_entity: 'sensor.t3' }, hassOf());
    await el.updateComplete;
    expect(items(el)).toEqual(['24.0 °C']);
    expect($$(el, '.alerts .chip')).toHaveLength(0);
  });

  it('an area room without an area still shows its override', async () => {
    const el = mountRoom({ source: 'area', temperature_entity: 'sensor.t3' }, hassOf());
    await el.updateComplete;
    expect(items(el)).toEqual(['24.0 °C']);
  });

  it('alert and attention chips cover all areas', async () => {
    const el = mountRoom({ source: 'area', area: ['eetkamer', 'keuken'] }, hassOf());
    await el.updateComplete;
    expect($$(el, '.alerts .chip').map((c) => c.dataset.entity)).toEqual(['binary_sensor.leak', 'binary_sensor.smoke', 'lock.door']);
  });

  it('watches the sensors of all areas and both override entities, but not the overrides when the line is off', async () => {
    const cfg = { source: 'area', area: ['woonkamer', 'keuken'], temperature_entity: 'sensor.far_t', humidity_entity: 'sensor.far_h' };
    const el = mountRoom(cfg, hassOf());
    await el.updateComplete;
    const watched = el._watched as string[];
    for (const id of ['sensor.t1', 'sensor.t3', 'sensor.h2', 'binary_sensor.smoke', 'sensor.far_t', 'sensor.far_h', 'light.alpha', 'light.zeta']) expect(watched, id).toContain(id);
    expect(watched).not.toContain('sensor.t_far');
    const off = mountRoom({ ...cfg, show_sensors: false }, hassOf());
    await off.updateComplete;
    expect(off._watched).not.toContain('sensor.far_t');
    expect(off._watched).not.toContain('sensor.t1');
    const list = mountRoom({ source: 'list', entities: ['light.zeta'], temperature_entity: 'sensor.far_t' }, hassOf());
    await list.updateComplete;
    expect(list._watched).toContain('sensor.far_t');
    expect(list._watched).not.toContain('sensor.t1');
  });

  it('the override entity is not a room member', async () => {
    const el = mountRoom({ source: 'area', area: ['woonkamer'], domains: ['light', 'cover'], temperature_entity: 'light.alpha' }, hassOf());
    await el.updateComplete;
    expect($$(el, 'button.room').map((b) => text(b.querySelector('.rname')))).toEqual(['Zeta']);
  });
});
