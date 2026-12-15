// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import { ICONS, PALETTE, TILE, TINT, rgba, thresholdColour, tone } from '@decibel95/liquid-core';
import '../../../src/cards/sheet';
import '../../../src/cards/room';
import { lightSheet } from '../../../src/cards/sheet/open';
import { TAGS } from '../../../src/const';
import { defineStubLightCard, StubLightCard } from '../sheet/stub-light-card';
import { settle } from '../tile/helpers';
import { $, $$, AREA, makeHass, mountRoom, text, type AnyEl, type Call } from './helpers';

defineStubLightCard();
if (!customElements.get(TAGS.sensor)) customElements.define(TAGS.sensor, class extends StubLightCard {});

afterEach(() => {
  lightSheet()?.close();
  document.body.innerHTML = '';
});

const st = (id: string, state: string, attributes: Record<string, unknown>) => ({ entity_id: id, state, attributes, last_changed: '', last_updated: '', context: {} });

/** The Living Room with Outside Temperature and Humidity and the wet moisture fixture, as the sensors tests. */
function sensors(h: HomeAssistant) {
  const add = (id: string, state: string, attributes: Record<string, unknown>) => {
    (h.states as Record<string, unknown>)[id] = st(id, state, attributes);
    h.entities[id] = { entity_id: id, platform: 'demo', area_id: AREA } as never;
  };
  add('sensor.t', '15.6', { device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' });
  add('sensor.h', '54', { device_class: 'humidity', unit_of_measurement: '%', state_class: 'measurement' });
  add('binary_sensor.wet', 'on', { device_class: 'moisture', friendly_name: 'Basement Floor Wet' });
  h.formatEntityState = ((s: { state: string; attributes: Record<string, unknown> }) => (s.attributes.device_class === 'moisture' ? 'Wet' : s.state)) as never;
}

const compact = (extra: Record<string, unknown> = {}, tweak?: (h: HomeAssistant, ids: Record<string, string>) => void, calls: Call[] = []) => {
  const { hass, ids } = makeHass(calls, tweak as never);
  return { c: mountRoom({ source: 'area', area: AREA, layout: 'compact', look: { glass: 'dark' }, ...extra }, hass), hass, ids, calls };
};
const half = async (c: AnyEl, width = 180) => {
  c._width = width;
  await settle(c);
};

describe('room compact layout', () => {
  it('the full card is untouched without layout, and with layout: full', async () => {
    for (const extra of [{}, { layout: 'full' }]) {
      const c = mountRoom({ source: 'area', area: AREA, ...extra }, makeHass().hass);
      await settle(c);
      expect($(c, '.ctile')).toBeNull();
      expect($(c, 'section.cluster h2')).not.toBeNull();
      expect($(c, '.rooms')).not.toBeNull();
    }
  });

  it('a room with lights and nothing else is one 56 px row: slot, name with chevron, power', async () => {
    const { c } = compact({ title: 'Living Room' });
    await settle(c);
    const tile = $(c, 'section.ctile')!;
    expect(tile.classList.contains('small')).toBe(true);
    expect(tile.classList.contains('rim') && tile.classList.contains('cluster')).toBe(true);
    expect($(c, '.cr2')).toBeNull();
    expect($(c, 'h2')).toBeNull();
    expect($(c, '.rooms')).toBeNull();
    expect(text($(c, '.cname'))).toBe('Living Room');
    expect($(c, '.cname svg')!.getAttribute('width')).toBe('16');
    expect($(c, '.cname svg')!.getAttribute('stroke-width')).toBe('2');
    const slot = $(c, '.cslot')!;
    expect(slot.tagName).toBe('SPAN');
    expect(slot.getAttribute('aria-hidden')).toBe('true');
    expect(slot.querySelector('svg')!.getAttribute('width')).toBe('18');
    expect(slot.querySelector('path')!.getAttribute('d')).toBe(ICONS.house);
    expect($(c, '.cpower')).not.toBeNull();
  });

  it('the title follows the area name and the body reads "<room>, open room" from its text', async () => {
    const { c } = compact();
    await settle(c);
    expect(text($(c, '.cname'))).toBe('Living Room');
    const body = $(c, '.cbody')!;
    expect(body.hasAttribute('aria-label')).toBe(false);
    expect([...body.querySelectorAll(':scope > .sr')].map((e) => e.textContent)).toContain(', open room');
    expect(text(body)).toMatch(/^Living Room.*, open room$/);
    expect($(c, 'section')!.getAttribute('aria-label')).toBe('Living Room');
  });

  it('the sub line "x of y on" shows only while a light is on', async () => {
    const { c, hass, ids } = compact({ power_entity: undefined });
    await settle(c);
    const on = Object.values(hass.states).filter((s) => s.entity_id.startsWith('light.') && s.state === 'on').length;
    expect(on).toBeGreaterThan(0);
    expect(text($(c, '.csub'))).toMatch(/^\d+ of \d+ on$/);
    // Every light off: no sub line.
    const states: Record<string, unknown> = {};
    for (const s of Object.values(hass.states)) states[s.entity_id] = s.entity_id.startsWith('light.') ? { ...s, state: 'off' } : s;
    c.hass = { ...hass, states } as HomeAssistant;
    await settle(c);
    expect($(c, '.csub')).toBeNull();
    expect(ids.off).toBeTruthy();
  });

  it('list room: 1 of 3 on, then half width reads 1 of 3', async () => {
    const { hass, ids } = makeHass();
    const c = mountRoom({ title: 'Living Room', layout: 'compact', entities: [ids.colourTemp, ids.off, ids.unavailable] }, hass);
    await settle(c);
    expect(text($(c, '.csub'))).toBe('1 of 3 on');
    await half(c);
    expect(text($(c, '.csub'))).toBe('1 of 3');
  });

  it('figures and one alert make the 120 tile: thermometer and drop 16/2 at 13/500, the pill with the alert glyph', async () => {
    const { c } = compact({}, (h) => sensors(h));
    await settle(c);
    const tile = $(c, 'section.ctile')!;
    expect(tile.classList.contains('small')).toBe(false);
    expect($$(c, '.cfig .rsi').map(text)).toEqual(['15.6 °C', '54%']);
    expect($$(c, '.cfig svg').map((s) => [s.getAttribute('width'), s.getAttribute('stroke-width'), s.querySelector('path')!.getAttribute('d')])).toEqual([
      ['16', '2', ICONS.thermometer],
      ['16', '2', ICONS.drop],
    ]);
    expect($(c, '.cfig')!.getAttribute('aria-label')).toBe('Temperature 15.6 °C, Humidity 54%');
    const pill = $(c, '.cpill')!;
    expect(text(pill)).toBe('Wet');
    expect(pill.getAttribute('aria-label')).toBe('Basement Floor Wet, Wet');
    expect(pill.dataset.kind).toBe('alert');
    expect(($(c, '.cpill .chip-icon') as HTMLElement).style.color).toBe(thresholdColour('alert', 'dark'));
    expect($$(c, '.cpill svg').length).toBe(1);
    expect($$(c, '.cpill svg')[0].getAttribute('width')).toBe('18');
  });

  it('a lock that is unlocked is the warn glyph colour when it is the only alert', async () => {
    const { c } = compact({}, (h) => {
      (h.states as Record<string, unknown>)['lock.back'] = st('lock.back', 'unlocked', { friendly_name: 'Back Door' });
      h.entities['lock.back'] = { entity_id: 'lock.back', platform: 'demo', area_id: AREA } as never;
    });
    await settle(c);
    const pill = $(c, '.cpill')!;
    expect(pill.dataset.kind).toBe('warn');
    expect(($(c, '.cpill .chip-icon') as HTMLElement).style.color).toBe(thresholdColour('warn', 'dark'));
    expect(pill.getAttribute('aria-label')).toMatch(/^Back Door, /);
  });

  it('show_sensors: false drops the figures and the sensor alert (the card is the plain row again)', async () => {
    const { c } = compact({ show_sensors: false }, (h) => sensors(h));
    await settle(c);
    expect($(c, '.cr2')).toBeNull();
    expect($(c, 'section.ctile')!.classList.contains('small')).toBe(true);
  });

  it('list rooms have no figures and no sensor alert', async () => {
    const { hass, ids } = makeHass(undefined, (h) => sensors(h));
    const c = mountRoom({ layout: 'compact', entities: [ids.colourTemp] }, hass);
    await settle(c);
    expect($(c, '.cr2')).toBeNull();
  });

  it('the pill opens the sensor card in the sheet', async () => {
    const { c } = compact({}, (h) => sensors(h));
    await settle(c);
    $(c, '.cpill')!.click();
    await settle(c);
    expect(lightSheet()?.entity).toBe('binary_sensor.wet');
  });

  it('power: toggles the room lights as the full card, aria-label and aria-pressed follow the state, tinted neutral while on', async () => {
    const calls: Call[] = [];
    const { c, ids } = compact({}, undefined, calls);
    await settle(c);
    const power = $(c, '.cpower') as HTMLButtonElement;
    expect(power.getAttribute('aria-label')).toBe('Turn off the lights in Living Room');
    expect(power.getAttribute('aria-pressed')).toBe('true');
    expect(power.style.background).toBe(rgba(tone(PALETTE.neutral, 'dark'), TINT.tile).replace(/,/g, ', '));
    expect(power.style.borderColor).toBe(rgba(tone(PALETTE.neutral, 'dark'), TINT.tileEdge).replace(/,/g, ', '));
    power.click();
    await settle(c);
    expect(calls.map((x) => [x.domain, x.service])).toEqual([['light', 'turn_off']]);
    expect(Array.isArray(calls[0].data.entity_id)).toBe(true);
    expect(ids.unavailable).toBeTruthy();
    expect(calls[0].data.entity_id as string[]).not.toContain(ids.unavailable);
  });

  it('power with every light off: untinted, "Turn on", one turn_on call', async () => {
    const calls: Call[] = [];
    const { hass, ids } = makeHass(calls);
    const c = mountRoom({ layout: 'compact', title: 'Hall', entities: [ids.off] }, hass);
    await settle(c);
    const power = $(c, '.cpower') as HTMLButtonElement;
    expect(power.getAttribute('aria-label')).toBe('Turn on the lights in Hall');
    expect(power.getAttribute('aria-pressed')).toBe('false');
    expect(power.style.background).toBe('');
    expect($(c, '.csub')).toBeNull();
    power.click();
    await settle(c);
    expect(calls).toEqual([{ domain: 'light', service: 'turn_on', data: { entity_id: [ids.off] } }]);
  });

  it('a room without lights has no power button, and no sub line', async () => {
    const { hass } = makeHass(undefined, (h) => {
      (h.states as Record<string, unknown>)['cover.c1'] = st('cover.c1', 'open', { friendly_name: 'Blind', current_position: 40, supported_features: 15 });
      h.entities['cover.c1'] = { entity_id: 'cover.c1', platform: 'demo', area_id: AREA } as never;
    });
    const c = mountRoom({ layout: 'compact', area: AREA, domains: ['cover'] }, hass);
    await settle(c);
    expect($(c, '.cpower')).toBeNull();
    expect($(c, '.csub')).toBeNull();
    expect($(c, '.cname')).not.toBeNull();
  });

  it('the tile navigates to navigation_path through the core navigate action', async () => {
    const { c } = compact({ navigation_path: '/lovelace/living-room' });
    await settle(c);
    const before = lightSheet();
    const seen: { path: string; replace?: boolean }[] = [];
    c.addEventListener('hass-navigate', (e: Event) => {
      seen.push((e as CustomEvent).detail);
      e.preventDefault();
    });
    ($(c, '.cbody') as HTMLElement).click();
    await settle(c);
    expect(seen).toHaveLength(1);
    expect(seen[0].path).toBe('/lovelace/living-room');
    expect(lightSheet()).toBe(before);
  });

  it('without a path the tap opens the first member in the sheet (the strip name button)', async () => {
    const { c } = compact();
    await settle(c);
    ($(c, '.cbody') as HTMLElement).click();
    await settle(c);
    expect(lightSheet()?.entity).toMatch(/^light\./);
  });

  it('half width: the slot is the lights button, no right power, the humidity is dropped, the alert is a glyph', async () => {
    const calls: Call[] = [];
    const { c } = compact({}, (h) => sensors(h), calls);
    await half(c);
    const tile = $(c, 'section.ctile')!;
    expect(tile.classList.contains('half')).toBe(true);
    expect($(c, '.cpower')).toBeNull();
    const slot = $(c, 'button.cslot') as HTMLButtonElement;
    expect(slot.getAttribute('aria-label')).toBe('Turn off the lights in Living Room');
    expect(slot.getAttribute('aria-pressed')).toBe('true');
    expect(slot.style.background).not.toBe('');
    expect($$(c, '.cfig .rsi').map(text)).toEqual(['15.6 °C']);
    const pill = $(c, '.cpill')!;
    expect(pill.classList.contains('glyph')).toBe(true);
    expect(text(pill)).toBe('');
    expect(pill.getAttribute('aria-label')).toBe('Basement Floor Wet, Wet');
    slot.click();
    await settle(c);
    expect(calls.map((x) => x.service)).toEqual(['turn_off']);
  });

  it('half width without lights keeps the plain slot', async () => {
    const { hass } = makeHass();
    const c = mountRoom({ layout: 'compact', area: AREA, domains: ['cover'] }, hass);
    await half(c);
    expect($(c, 'span.cslot')).not.toBeNull();
    expect($(c, 'button.cslot')).toBeNull();
  });

  it('the width threshold is the tile fold width', async () => {
    const { c } = compact();
    await half(c, TILE.foldBelow);
    expect($(c, 'section.ctile')!.classList.contains('half')).toBe(false);
    await half(c, TILE.foldBelow - 1);
    expect($(c, 'section.ctile')!.classList.contains('half')).toBe(true);
  });

  it('an area room without an area asks for one', async () => {
    const c = mountRoom({ layout: 'compact', source: 'area' }, makeHass().hass);
    await settle(c);
    expect(text($(c, '.csub'))).toBe('Choose an area in the card editor.');
  });

  it('light and dark glass, motion and grid options', async () => {
    for (const glass of ['dark', 'light'] as const) {
      const { c } = compact({ look: { glass } });
      await settle(c);
      expect($(c, 'section.ctile')!.classList.contains(`g-${glass}`)).toBe(true);
    }
    const { c } = compact();
    expect(c.getGridOptions()).toEqual({ columns: 12, rows: 2, min_columns: 3, min_rows: 1 });
    expect(c.getCardSize()).toBe(2);
    const full = mountRoom({ area: AREA }, makeHass().hass);
    expect(full.getGridOptions()).toEqual({ columns: 'full', rows: 'auto', min_columns: 12 });
    expect(full.getCardSize()).toBe(7);
  });

  it('a failed power call speaks through the alert span', async () => {
    const { hass, ids } = makeHass();
    (hass as { callService: unknown }).callService = async () => {
      throw new Error('nope');
    };
    const c = mountRoom({ layout: 'compact', title: 'Hall', entities: [ids.off] }, hass);
    await settle(c);
    ($(c, '.cpower') as HTMLButtonElement).click();
    await settle(c);
    expect(text($(c, 'span[role="alert"]'))).toMatch(/^Hall: /);
  });
});

describe('room compact width observer', () => {
  it('observes the host, sets the width from borderBoxSize or contentRect, and disconnects on removal', async () => {
    const observe = vi.fn();
    const disconnect = vi.fn();
    let cb: (e: unknown[]) => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(fn: (e: unknown[]) => void) {
          cb = fn;
        }
        observe = observe;
        disconnect = disconnect;
      },
    );
    try {
      const { c } = compact();
      await settle(c);
      expect(observe).toHaveBeenCalledWith(c);
      cb([{ borderBoxSize: [{ inlineSize: 200 }], contentRect: { width: 999 } }]);
      await settle(c);
      expect(c._width).toBe(200);
      expect($(c, 'section.ctile')!.classList.contains('half')).toBe(true);
      cb([{ contentRect: { width: 384 } }]);
      await settle(c);
      expect(c._width).toBe(384);
      expect($(c, 'section.ctile')!.classList.contains('half')).toBe(false);
      c.remove();
      expect(disconnect).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a full layout ignores the width', async () => {
    let cb: (e: unknown[]) => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(fn: (e: unknown[]) => void) {
          cb = fn;
        }
        observe() {}
        disconnect() {}
      },
    );
    try {
      const c = mountRoom({ area: AREA }, makeHass().hass);
      await settle(c);
      cb([{ contentRect: { width: 100 } }]);
      expect(c._width).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
