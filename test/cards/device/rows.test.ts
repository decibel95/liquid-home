import { describe, expect, it } from 'vitest';
import { classIcon, thresholdColour, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES } from '../../../src/const';
import { rowColour, rowIcon, rowTap, rowValue, sheetCardType } from '../../../src/cards/device/rows';
import { formatEntityState } from './helpers';

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({ entity_id, state, attributes });
const hass = { states: {}, entities: {}, language: 'en', formatEntityState } as unknown as HomeAssistant;

describe('row icons (plan 2.7)', () => {
  it.each([
    ['light.a', undefined, 'bulb'],
    ['switch.a', undefined, 'power'],
    ['number.a', undefined, 'gauge'],
    ['select.a', undefined, 'gauge'],
    ['update.a', undefined, 'rotateCw'],
    ['cover.a', undefined, 'blinds'],
    ['fan.a', undefined, 'fan'],
    ['media_player.a', undefined, 'speaker'],
    ['button.a', undefined, 'gauge'],
    ['lock.a', undefined, 'gauge'],
  ])('%s draws %s', (id, cls, icon) => {
    expect(rowIcon(id, st(id, 'on', cls ? { device_class: cls } : {}))).toBe(icon);
  });

  it('sensors and binary sensors use classIcon; a number with a device class uses the class icon', () => {
    expect(rowIcon('sensor.t', st('sensor.t', '1', { device_class: 'temperature' }))).toBe(classIcon('sensor', 'temperature'));
    expect(rowIcon('sensor.x', st('sensor.x', '1'))).toBe('gauge');
    expect(rowIcon('binary_sensor.m', st('binary_sensor.m', 'on', { device_class: 'moisture' }))).toBe(classIcon('binary_sensor', 'moisture'));
    expect(rowIcon('binary_sensor.x', undefined)).toBe('none');
    expect(rowIcon('number.t', st('number.t', '1', { device_class: 'temperature' }))).toBe(classIcon('sensor', 'temperature'));
  });
});

describe('row taps (P4-CHO-26, D-10)', () => {
  it('light, cover, fan, media player, sensor and binary sensor open the sheet; everything else more-info', () => {
    expect(sheetCardType('light.a')).toBe(CARD_TYPES.light);
    expect(sheetCardType('cover.a')).toBe(CARD_TYPES.cover);
    expect(sheetCardType('fan.a')).toBe(CARD_TYPES.fan);
    expect(sheetCardType('media_player.a')).toBe(CARD_TYPES.media);
    expect(sheetCardType('sensor.a')).toBe(CARD_TYPES.sensor);
    expect(sheetCardType('binary_sensor.a')).toBe(CARD_TYPES.sensor);
    for (const id of ['switch.a', 'button.a', 'number.a', 'select.a', 'update.a', 'lock.a', 'climate.a']) expect(rowTap(id)).toBe('more-info');
  });
});

describe('row colours (D-15, P4-CHO-32)', () => {
  it('battery bands and alert classes only; off is fg3; unusable keeps the neutral (drawn at 0.3)', () => {
    const c = (s: HassEntity) => rowColour(hass, s.entity_id, s, 'light');
    expect(c(st('sensor.b', '9', { device_class: 'battery', unit_of_measurement: '%' }))).toBe(thresholdColour('alert', 'light'));
    expect(c(st('sensor.b', '30', { device_class: 'battery', unit_of_measurement: '%' }))).toBe(thresholdColour('warn', 'light'));
    expect(c(st('sensor.b', '31', { device_class: 'battery', unit_of_measurement: '%' }))).toBe(thresholdColour('normal', 'light'));
    expect(c(st('sensor.co2', '2500', { device_class: 'carbon_dioxide', unit_of_measurement: 'ppm' }))).toBe(thresholdColour('normal', 'light'));
    expect(c(st('binary_sensor.s', 'on', { device_class: 'smoke' }))).toBe(thresholdColour('alert', 'light'));
    expect(c(st('binary_sensor.d', 'on', { device_class: 'door' }))).toBe(thresholdColour('normal', 'light'));
    expect(c(st('binary_sensor.d', 'off', { device_class: 'door' }))).toBe('var(--lc-fg3)');
    expect(c(st('switch.a', 'off'))).toBe('var(--lc-fg3)');
    expect(c(st('switch.a', 'on'))).toBe(thresholdColour('normal', 'light'));
    expect(c(st('sensor.b', 'unavailable', { device_class: 'battery' }))).toBe(thresholdColour('normal', 'light'));
  });
});

describe('row values (P4-TOK-9, P4-CHO-33)', () => {
  it('HA words and units; a missing state is "--"', () => {
    expect(rowValue(hass, st('sensor.t', '21.4', { unit_of_measurement: '°C' }))).toBe('21.4 °C');
    expect(rowValue(hass, st('switch.a', 'unavailable'))).toBe('Unavailable');
    expect(rowValue(hass, undefined)).toBe('--');
  });
});
