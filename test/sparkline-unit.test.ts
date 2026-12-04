import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { tileSparkLabel } from '../src/cards/tile/sensor';

/**
 * Core CS-F2 (C4 part 2): sparklineLabel() strips the exact `unit` from the lower value of a range. Without it the
 * shared tail without digits counts as the unit, so "kWh/100km" read "from 12.3 kWh/100 to 15.0 kWh/100km". Home
 * passes `unit_of_measurement` in its three callers: the tile, the sensor card and the device card.
 */

const FROM = Date.parse('2026-12-03T00:00:00Z');

function hass(unit: string): HomeAssistant {
  return {
    states: {},
    locale: { language: 'en', number_format: 'language', time_format: '24' },
    language: 'en',
    config: { time_zone: 'UTC' },
    formatEntityState: (_s: HassEntity, v?: string) => `${Number(v).toFixed(1)} ${unit}`,
  } as unknown as HomeAssistant;
}

const consumption = (unit: string): HassEntity =>
  ({
    entity_id: 'sensor.consumption',
    state: '15.0',
    attributes: { friendly_name: 'Consumption', unit_of_measurement: unit, state_class: 'measurement' },
    last_changed: '2026-12-03T12:00:00Z',
    last_updated: '2026-12-03T12:00:00Z',
    context: { id: '', parent_id: null, user_id: null },
  }) as HassEntity;

const data = {
  points: [
    { t: FROM, v: 12.3 },
    { t: FROM + 3_600_000, v: 15.0 },
  ],
  from: FROM,
  hours: 24,
  dp: 1,
};

describe('sparklineLabel gets the unit (C4 CS-F2)', () => {
  it('the tile label reads a unit with digits correctly: "kWh/100km"', () => {
    expect(tileSparkLabel(hass('kWh/100km'), consumption('kWh/100km'), 'Consumption', data)).toBe('Consumption, last 24 hours, from 12.3 to 15.0 kWh/100km');
    expect(tileSparkLabel(hass('°C'), consumption('°C'), 'Consumption', data)).toBe('Consumption, last 24 hours, from 12.3 to 15.0 °C');
  });

  it.each(['src/cards/tile/sensor.ts', 'src/cards/sensor/card.ts', 'src/cards/device/card.ts'])('%s passes unit_of_measurement to its sparklineLabel call', (file) => {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const call = src.slice(src.indexOf('sparklineLabel(hass, {'));
    const body = call.slice(0, call.indexOf('});'));
    expect(body).toMatch(/\n\s+unit: typeof \w+\??\.attributes\.unit_of_measurement === 'string' \? \w+\??\.attributes\.unit_of_measurement : undefined,/);
  });
});
