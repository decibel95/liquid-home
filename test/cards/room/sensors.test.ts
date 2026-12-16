// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import { ICONS, classIcon, thresholdColour } from '@decibel95/liquid-core';
import '../../../src/cards/sheet';
import '../../../src/cards/room';
import { lightSheet } from '../../../src/cards/sheet/open';
import { TAGS } from '../../../src/const';
import { roomSensorLine } from '../../../src/cards/room/sensors';
import { multisensor } from '../../devices/fixtures';
import { defineStubLightCard, StubLightCard } from '../sheet/stub-light-card';
import { settle } from '../tile/helpers';
import { $, $$, AREA, makeHass, mountRoom, text, tiles, type AnyEl } from './helpers';

defineStubLightCard();
if (!customElements.get(TAGS.sensor)) customElements.define(TAGS.sensor, class extends StubLightCard {});

afterEach(() => {
  lightSheet()?.close();
  document.body.innerHTML = '';
});

const st = (id: string, state: string, attributes: Record<string, unknown>) => ({ entity_id: id, state, attributes, last_changed: '', last_updated: '', context: {} });
const meas = (device_class: string, unit: string, extra: Record<string, unknown> = {}) => ({ device_class, unit_of_measurement: unit, state_class: 'measurement', ...extra });

/** The Living Room with the fixture area sensors (plan 2.9): Outside Temperature and Humidity, the wet moisture fixture. */
function living(tweak?: (h: HomeAssistant) => void, glass: 'dark' | 'light' = 'dark') {
  const { hass } = makeHass([], (h) => {
    const add = (id: string, state: string, attributes: Record<string, unknown>, area: string | null = AREA) => {
      (h.states as Record<string, unknown>)[id] = st(id, state, attributes);
      h.entities[id] = { entity_id: id, platform: 'demo', ...(area ? { area_id: area } : {}) } as never;
    };
    add('sensor.outside_temperature', '15.6', meas('temperature', '°C', { friendly_name: 'Outside Temperature' }));
    add('sensor.outside_humidity', '54', meas('humidity', '%', { friendly_name: 'Outside Humidity' }));
    add('binary_sensor.lh_fixture_moisture_wet', 'on', { device_class: 'moisture', friendly_name: 'Basement Floor Wet' });
    h.formatEntityState = ((s: { state: string; attributes: Record<string, unknown> }) =>
      s.attributes.device_class === 'moisture' ? (s.state === 'on' ? 'Wet' : 'Dry') : s.state) as never;
    tweak?.(h);
  });
  return mountRoom({ source: 'area', area: AREA, look: { glass } }, hass);
}

const line = (c: AnyEl) => $$(c, '.rsi').map((e) => text(e));

describe('room sensor line', () => {
  it('the average follows hass.locale.number_format (decimal_comma gives "15,6 °C")', async () => {
    const c = living((h) => {
      (h as unknown as { locale: unknown }).locale = { language: 'en', number_format: 'decimal_comma' };
    });
    await settle(c);
    expect(line(c)[0]).toBe('15,6 °C');
  });

  it('living_room: temperature then humidity under the title row, formatted with the unit', async () => {
    const c = living();
    await settle(c);
    expect(line(c)).toEqual(['15.6 °C', '54%']);
    const rs = $(c, '.rs')!;
    expect(rs.getAttribute('role')).toBe('group');
    expect(rs.getAttribute('aria-label')).toBe('Temperature 15.6\u00A0°C, Humidity 54%');
    // Under the title row: the title row and the line share one wrapper.
    expect($(c, '.rtl')!.firstElementChild!.classList.contains('title')).toBe(true);
    expect($(c, '.rtl')!.lastElementChild).toBe(rs);
    // 14 px stroke 2 icons, thermometer then drop.
    const svgs = $$(c, '.rsi svg');
    expect(svgs.map((s) => [s.getAttribute('width'), s.getAttribute('stroke-width'), s.querySelector('path')!.getAttribute('d')])).toEqual([
      ['14', '2', ICONS.thermometer],
      ['14', '2', ICONS.drop],
    ]);
  });

  it('sensors never count in the summary and are no tiles', async () => {
    const c = living();
    await settle(c);
    const base = mountRoom({ source: 'area', area: AREA, show_sensors: false }, makeHass().hass);
    await settle(base);
    expect(text($(c, '.sum'))).toBe(text($(base, '.sum')));
    expect(tiles(c).map((t) => text(t))).toEqual(tiles(base).map((t) => text(t)));
  });

  it('averages sensors that share the most common unit, ignores the others, rounds temperature to one decimal and humidity to none', async () => {
    const c = living((h) => {
      const add = (id: string, state: string, attrs: Record<string, unknown>) => {
        (h.states as Record<string, unknown>)[id] = st(id, state, attrs);
        h.entities[id] = { entity_id: id, platform: 'demo', area_id: AREA } as never;
      };
      add('sensor.t2', '16.0', meas('temperature', '°C'));
      add('sensor.t3', '16.0', meas('temperature', '°C'));
      add('sensor.t_f', '99', meas('temperature', '°F'));
      add('sensor.h2', '55', meas('humidity', '%'));
      add('sensor.t_unavailable', 'unavailable', meas('temperature', '°C'));
      (h.entities['sensor.t3'] as { hidden?: boolean }).hidden = true;
    });
    await settle(c);
    // (15.6 + 16.0) / 2 = 15.8 (the hidden t3, the Fahrenheit and the unavailable ones are out); (54 + 55) / 2 = 54.5 rounds to 55.
    expect(line(c)).toEqual(['15.8 °C', '55%']);
  });

  it('the unit with most sensors wins over the first unit', () => {
    const { hass } = makeHass([], (h) => {
      const add = (id: string, state: string, unit: string) => {
        (h.states as Record<string, unknown>)[id] = st(id, state, meas('temperature', unit));
        h.entities[id] = { entity_id: id, platform: 'demo', area_id: AREA } as never;
      };
      add('sensor.a', '70', '°F');
      add('sensor.b', '20', '°C');
      add('sensor.c', '21', '°C');
    });
    expect(roomSensorLine(hass, AREA)).toEqual([{ kind: 'temperature', text: '20.5\u00A0°C' }]);
  });

  it('takes the area of the entity, else of its device', async () => {
    const c = living((h) => {
      (h.states as Record<string, unknown>)['sensor.dev_t'] = st('sensor.dev_t', '20', meas('temperature', '°C'));
      h.devices.dev_t = { id: 'dev_t', area_id: AREA } as never;
      h.entities['sensor.dev_t'] = { entity_id: 'sensor.dev_t', platform: 'demo', device_id: 'dev_t' } as never;
      // Entity area wins over the device area.
      (h.states as Record<string, unknown>)['sensor.moved'] = st('sensor.moved', '40', meas('temperature', '°C'));
      h.devices.dev_m = { id: 'dev_m', area_id: AREA } as never;
      h.entities['sensor.moved'] = { entity_id: 'sensor.moved', platform: 'demo', device_id: 'dev_m', area_id: 'attic' } as never;
    });
    await settle(c);
    expect(line(c)[0]).toBe('17.8 °C');
  });

  it('kitchen: the Multisensor gives its temperature and humidity (the hidden raw value is skipped)', async () => {
    const hass = multisensor() as unknown as HomeAssistant;
    const c = mountRoom({ source: 'area', area: 'kitchen' }, hass);
    await settle(c);
    expect(line(c)).toEqual(['21.4 °C', '48%']);
    // Door and moisture are off, motion is no alert class: no chips.
    expect($(c, '.chips')).toBeNull();
  });

  it('a room without sensors draws no line and no wrapper (the 0.4 header)', async () => {
    const c = mountRoom({ source: 'area', area: AREA }, makeHass().hass);
    await settle(c);
    expect($(c, '.rs')).toBeNull();
    expect($(c, '.rtl')).toBeNull();
    expect($(c, 'header > .title')).not.toBeNull();
  });

  it('show_sensors false hides the line and the chips', async () => {
    const hide = living();
    hide.setConfig({ type: 'custom:liquid-home-room', source: 'area', area: AREA, show_sensors: false });
    await settle(hide);
    expect($(hide, '.rs')).toBeNull();
    expect($(hide, '.chips')).toBeNull();
    const on = living();
    await settle(on);
    expect($(on, '.rs')).not.toBeNull();
    expect($(on, '.chips')).not.toBeNull();
  });

  it('a list room draws no sensor line and no chips; a sensor in its entities still raises the setConfig error', async () => {
    const { hass } = makeHass([], (h) => {
      (h.states as Record<string, unknown>)['sensor.outside_temperature'] = st('sensor.outside_temperature', '15', meas('temperature', '°C'));
      h.entities['sensor.outside_temperature'] = { entity_id: 'sensor.outside_temperature', platform: 'demo', area_id: AREA } as never;
    });
    const c = mountRoom({ source: 'list', entities: ['light.ceiling_lights'], area: AREA }, hass);
    await settle(c);
    expect($(c, '.rs')).toBeNull();
    const el = document.createElement('liquid-home-room') as AnyEl;
    expect(() => el.setConfig({ type: 'custom:liquid-home-room', entities: ['sensor.outside_temperature'] })).toThrow('is not a light');
  });

  it('keeps the 0.4 members and summary with and without sensors in the area', async () => {
    const cfg = { source: 'area', area: AREA, domains: ['light', 'cover'] };
    const plain = mountRoom(cfg, makeHass().hass);
    const withSensors = living();
    withSensors.setConfig({ type: 'custom:liquid-home-room', ...cfg });
    await settle(plain);
    await settle(withSensors);
    expect(text($(withSensors, '.sum'))).toBe(text($(plain, '.sum')));
    expect(tiles(withSensors).map((t) => text(t))).toEqual(tiles(plain).map((t) => text(t)));
  });
});

describe('room sensor line and chips: live updates, categories, sign, direction', () => {
  /** Push a new hass object in which only the listed states changed, as HA does on a state change. */
  function push(c: AnyEl, hass: HomeAssistant, changes: Record<string, { state: string; attributes?: Record<string, unknown> }>): void {
    const states = { ...hass.states } as Record<string, unknown>;
    for (const [id, ch] of Object.entries(changes)) {
      const old = hass.states[id];
      states[id] = st(id, ch.state, ch.attributes ?? old?.attributes ?? {});
    }
    c.hass = { ...hass, states } as HomeAssistant;
  }

  it('a push that only changes the area temperature updates the line', async () => {
    const { hass } = makeHass([], (h) => {
      (h.states as Record<string, unknown>)['sensor.t'] = st('sensor.t', '20.0', meas('temperature', '°C'));
      h.entities['sensor.t'] = { entity_id: 'sensor.t', platform: 'demo', area_id: AREA } as never;
    });
    const c = mountRoom({ source: 'area', area: AREA }, hass);
    await settle(c);
    expect(line(c)).toEqual(['20.0 °C']);
    push(c, hass, { 'sensor.t': { state: '22.5' } });
    await settle(c);
    expect(line(c)).toEqual(['22.5 °C']);
  });

  it('a leak binary sensor turning on draws the chip', async () => {
    const { hass } = makeHass([], (h) => {
      (h.states as Record<string, unknown>)['binary_sensor.leak'] = st('binary_sensor.leak', 'off', { device_class: 'moisture', friendly_name: 'Leak' });
      h.entities['binary_sensor.leak'] = { entity_id: 'binary_sensor.leak', platform: 'demo', area_id: AREA } as never;
    });
    const c = mountRoom({ source: 'area', area: AREA }, hass);
    await settle(c);
    expect($(c, '.chips')).toBeNull();
    push(c, hass, { 'binary_sensor.leak': { state: 'on' } });
    await settle(c);
    expect($$(c, 'button.chip').map((b) => b.getAttribute('aria-label'))).toEqual(['Leak, on']);
  });

  it('config and diagnostic entities are not averaged and raise no chip', async () => {
    const { hass } = makeHass([], (h) => {
      const add = (id: string, state: string, attrs: Record<string, unknown>, category?: string) => {
        (h.states as Record<string, unknown>)[id] = st(id, state, attrs);
        h.entities[id] = { entity_id: id, platform: 'demo', area_id: AREA, ...(category ? { entity_category: category } : {}) } as never;
      };
      add('sensor.room_t', '20', meas('temperature', '°C'));
      add('sensor.cpu_t', '70', meas('temperature', '°C'), 'diagnostic');
      add('sensor.cfg_t', '5', meas('temperature', '°C'), 'config');
      add('binary_sensor.low_battery', 'on', { device_class: 'battery', friendly_name: 'Low Battery' }, 'diagnostic');
      add('binary_sensor.cfg_smoke', 'on', { device_class: 'smoke', friendly_name: 'Cfg Smoke' }, 'config');
    });
    const c = mountRoom({ source: 'area', area: AREA }, hass);
    await settle(c);
    expect(line(c)).toEqual(['20.0 °C']);
    expect($(c, '.chips')).toBeNull();
    expect(roomSensorLine(hass, AREA)).toEqual([{ kind: 'temperature', text: '20.0\u00A0°C' }]);
  });

  it('a mean that rounds to zero prints "0.0 °C", never "-0.0 °C"', () => {
    const { hass } = makeHass([], (h) => {
      for (const [id, v] of [['sensor.a', '-0.04'], ['sensor.b', '-0.02']] as const) {
        (h.states as Record<string, unknown>)[id] = st(id, v, meas('temperature', '°C'));
        h.entities[id] = { entity_id: id, platform: 'demo', area_id: AREA } as never;
      }
    });
    expect(roomSensorLine(hass, AREA)).toEqual([{ kind: 'temperature', text: '0.0\u00A0°C' }]);
    (hass.states as Record<string, unknown>)['sensor.a'] = st('sensor.a', '-0.5', meas('temperature', '°C'));
    (hass.states as Record<string, unknown>)['sensor.b'] = st('sensor.b', '-0.3', meas('temperature', '°C'));
    expect(roomSensorLine(hass, AREA)).toEqual([{ kind: 'temperature', text: '-0.4\u00A0°C' }]);
  });

  it('the value of each line item sits in a left to right isolate so an RTL page keeps "21.3 °C"', async () => {
    const c = living();
    await settle(c);
    const bdis = $$(c, '.rsi bdi');
    expect(bdis.map((b) => [b.getAttribute('dir'), text(b)])).toEqual([['ltr', '15.6 °C'], ['ltr', '54%']]);
  });
});

describe('room alert chips', () => {
  for (const glass of ['dark', 'light'] as const) {
    it(`one chip per alert binary sensor that is on, icon in the alert colour, text in fg (${glass} glass)`, async () => {
      const c = living(undefined, glass);
      await settle(c);
      const chips = $$(c, 'button.chip');
      expect(chips).toHaveLength(1);
      const chip = chips[0];
      expect(chip.classList.contains('press')).toBe(true);
      expect(chip.getAttribute('aria-haspopup')).toBe('dialog');
      expect(chip.getAttribute('aria-label')).toBe('Basement Floor Wet, Wet');
      expect([text(chip.querySelector('.k')), text(chip.querySelector('.v'))]).toEqual(['Basement Floor Wet', 'Wet']);
      const icon = chip.querySelector('.chip-icon') as HTMLElement;
      expect(icon.style.color).toBe(thresholdColour('alert', glass));
      expect(icon.querySelector('path')!.getAttribute('d')).toBe(ICONS[classIcon('binary_sensor', 'moisture')]);
      const svg = icon.querySelector('svg')!;
      expect([svg.getAttribute('width'), svg.getAttribute('stroke-width')]).toEqual(['17', '2']);
      // No red on the chip itself or its text.
      expect(chip.style.color).toBe('');
      expect(chip.style.background).toBe('');
      expect((chip.querySelector('.txt') as HTMLElement).style.color).toBe('');
      expect(chip.querySelectorAll('[style]')).toHaveLength(1);
    });
  }

  it('no alert, no chip row; an off sensor, a non-alert class and a sensor of another area draw none', async () => {
    const c = living((h) => {
      (h.states as Record<string, unknown>)['binary_sensor.lh_fixture_moisture_wet'] = st('binary_sensor.lh_fixture_moisture_wet', 'off', { device_class: 'moisture', friendly_name: 'Basement Floor Wet' });
      (h.states as Record<string, unknown>)['binary_sensor.motion'] = st('binary_sensor.motion', 'on', { device_class: 'motion', friendly_name: 'Motion' });
      h.entities['binary_sensor.motion'] = { entity_id: 'binary_sensor.motion', platform: 'demo', area_id: AREA } as never;
      (h.states as Record<string, unknown>)['binary_sensor.smoke_attic'] = st('binary_sensor.smoke_attic', 'on', { device_class: 'smoke', friendly_name: 'Smoke' });
      h.entities['binary_sensor.smoke_attic'] = { entity_id: 'binary_sensor.smoke_attic', platform: 'demo', area_id: 'attic' } as never;
    });
    await settle(c);
    expect($(c, '.chips')).toBeNull();
  });

  it('chips use core chipStyles and the one backdrop-filter stays the card glass', () => {
    const el = customElements.get('liquid-home-room') as unknown as { styles: { cssText: string }[] };
    const css = el.styles.map((s) => s.cssText).join('\n');
    expect(css).toMatch(/\.chip \.k\s*{[^}]*font-size:\s*11px/);
    expect(css.match(/(?<!-)backdrop-filter:/g)).toHaveLength(1);
  });

  it('a chip tap opens the Liquid sheet with the sensor card for that binary sensor and Close returns focus to the chip', async () => {
    const c = living();
    await settle(c);
    const chip = $(c, 'button.chip') as HTMLButtonElement;
    chip.focus();
    chip.click();
    await settle();
    const sheet = lightSheet()!;
    await sheet.updateComplete;
    await settle();
    expect(sheet.isOpen).toBe(true);
    const card = sheet.shadowRoot!.querySelector(TAGS.sensor) as StubLightCard;
    expect(card.config!.entity).toBe('binary_sensor.lh_fixture_moisture_wet');
    (sheet.shadowRoot!.querySelector('button.close') as HTMLButtonElement).click();
    await settle();
    expect(sheet.isOpen).toBe(false);
    expect(c.shadowRoot!.activeElement).toBe(chip);
  });
});
