// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import '../../src/index';
import { CARD_TYPES, TAGS } from '../../src/const';
import { AREA, makeHass } from '../cards/room/helpers';

/** Liquid Home 1.1: the room editor with several areas, and the temperature and humidity sensor pickers. */

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;
type Picker = HTMLElement & { domains?: string[]; exclude?: string[]; value?: string; label: string; hint?: string };

const mounted: AnyEl[] = [];
afterEach(() => {
  document.body.replaceChildren();
  mounted.length = 0;
});

function hass(): HomeAssistant {
  const h = makeHass().hass;
  const add = (id: string, state: string, attributes: Record<string, unknown>) => {
    (h.states as Record<string, unknown>)[id] = { entity_id: id, state, attributes, last_changed: '', last_updated: '', context: {} };
  };
  add('sensor.temp_a', '20', { device_class: 'temperature', friendly_name: 'Temp A' });
  add('sensor.temp_b', '21', { device_class: 'temperature', friendly_name: 'Temp B' });
  add('sensor.hum_a', '40', { device_class: 'humidity', friendly_name: 'Hum A' });
  add('sensor.power', '3', { device_class: 'power', friendly_name: 'Power' });
  add('sensor.bare_c', '19', { unit_of_measurement: '°C', friendly_name: 'Bare C' });
  add('sensor.bare_f', '66', { unit_of_measurement: '°F', friendly_name: 'Bare F' });
  add('sensor.bare_k', '290', { unit_of_measurement: 'K', friendly_name: 'Bare K' });
  add('sensor.bare_pct', '55', { unit_of_measurement: '%', friendly_name: 'Bare pct' });
  add('sensor.bare_w', '5', { unit_of_measurement: 'W', friendly_name: 'Bare W' });
  add('sensor.nounit', '5', { friendly_name: 'No unit' });
  add('sensor.battery_pct', '50', { device_class: 'battery', unit_of_measurement: '%', friendly_name: 'Battery' });
  return h;
}

async function mount(config: Cfg) {
  const el = document.createElement(TAGS.roomEditor) as AnyEl;
  const fired: Cfg[] = [];
  el.addEventListener('config-changed', (e) => fired.push((e as CustomEvent).detail.config));
  el.hass = hass();
  el.setConfig(config);
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return { el, fired, last: () => fired[fired.length - 1] };
}

const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const selects = (el: AnyEl) => $$(el, 'select') as HTMLSelectElement[];
const allPickers = (el: AnyEl) => $$(el, 'liquid-home-entity-picker') as Picker[];
/** The sensor pickers and the power picker by label (a list room has its add picker first). */
const pickers = (el: AnyEl) => allPickers(el).filter((p) => ['Temperature sensor', 'Humidity sensor', 'Power entity'].includes(p.label));
/** The chosen option of a select: its `.value` ('' for the placeholder). */
const chosen = (s: HTMLSelectElement) => s.value;
const optionIds = (s: HTMLSelectElement) => [...s.options].filter((o) => o.value).map((o) => o.value);
async function choose(el: AnyEl, s: HTMLSelectElement, value: string) {
  s.value = value;
  s.dispatchEvent(new Event('change'));
  await el.updateComplete;
}
async function pick(el: AnyEl, p: Picker, id: string | undefined) {
  p.dispatchEvent(new CustomEvent('value-changed', { detail: { value: id }, bubbles: true, composed: true }));
  await el.updateComplete;
}

describe('room editor: several areas', () => {
  const base = { type: CARD_TYPES.room, source: 'area', area: AREA };

  it('one area: its select and a select that adds another (the areas not listed yet)', async () => {
    const { el } = await mount(base);
    const [first, add] = selects(el);
    expect(chosen(first)).toBe(AREA);
    // by name: Attic, Hallway, Living Room
    expect(optionIds(first)).toEqual(['attic', 'hallway', AREA]);
    expect(optionIds(add)).toEqual(['attic', 'hallway']);
    expect(chosen(add)).toBe('');
    expect(first.getAttribute('aria-label')).toBe('Area');
    expect(add.getAttribute('aria-label')).toBe('Add another area');
    expect(selects(el)).toHaveLength(2);
  });

  it('adding writes a list; a third area extends it; exclude is kept', async () => {
    const { el, last } = await mount({ ...base, exclude: ['light.ceiling_lights'] });
    await choose(el, selects(el)[1], 'hallway');
    expect(last()).toEqual({ ...base, area: [AREA, 'hallway'], exclude: ['light.ceiling_lights'], config_version: 1 });
    expect(selects(el)).toHaveLength(3);
    expect(chosen(selects(el)[1])).toBe('hallway');
    expect(selects(el)[1].getAttribute('aria-label')).toBe('Area 2');
    await choose(el, selects(el)[2], 'attic');
    expect(last().area).toEqual([AREA, 'hallway', 'attic']);
    // every area is used: no add select is left
    expect(selects(el)).toHaveLength(3);
    expect(selects(el).every((s) => chosen(s) !== '')).toBe(true);
  });

  it('removing writes a string when one area is left, a list otherwise', async () => {
    const { el, last } = await mount({ ...base, area: [AREA, 'hallway', 'attic'] });
    const remove = (name: string) => $$(el, 'button').find((b) => b.getAttribute('aria-label') === `Remove ${name}`)!;
    remove('Hallway').click();
    await el.updateComplete;
    expect(last().area).toEqual([AREA, 'attic']);
    expect(selects(el).map((s) => s.value)).toEqual([AREA, 'attic', '']);
    remove('Attic').click();
    await el.updateComplete;
    expect(last().area).toBe(AREA);
    expect($$(el, 'button').some((b) => (b.getAttribute('aria-label') ?? '').startsWith('Remove '))).toBe(false);
  });

  it('after picking in the add select, the add select is empty and every area select shows its area', async () => {
    const { el } = await mount(base);
    await choose(el, selects(el)[1], 'hallway');
    const [first, second, add] = selects(el);
    expect([chosen(first), chosen(second)]).toEqual([AREA, 'hallway']);
    expect(chosen(add)).toBe('');
    expect(optionIds(add)).toEqual(['attic']);
    await choose(el, selects(el)[1], 'attic');
    expect(selects(el).map(chosen)).toEqual([AREA, 'attic', '']);
    expect(optionIds(selects(el)[2])).toEqual(['hallway']);
  });

  it('changing the second area replaces it in place and drops a repeat', async () => {
    const { el, last } = await mount({ ...base, area: [AREA, 'hallway'], exclude: ['light.ceiling_lights'] });
    await choose(el, selects(el)[1], 'attic');
    expect(last().area).toEqual([AREA, 'attic']);
    expect(last().exclude).toEqual(['light.ceiling_lights']);
    expect(optionIds(selects(el)[1])).not.toContain(AREA);
    await choose(el, selects(el)[0], 'attic');
    expect(last().area).toBe('attic');
    await choose(el, selects(el)[0], 'hallway');
    expect(last().area).toBe('hallway');
  });

  it('keeps the focus on an area select after it writes', async () => {
    const { el, last } = await mount({ ...base, area: [AREA, 'hallway'] });
    const second = selects(el)[1];
    second.focus();
    await choose(el, second, 'attic');
    expect(last().area).toEqual([AREA, 'attic']);
    const active = el.shadowRoot!.activeElement as HTMLSelectElement;
    expect(active.tagName).toBe('SELECT');
    expect(active).toBe(selects(el)[1]);
    expect(active.value).toBe('attic');
    const first = selects(el)[0];
    first.focus();
    await choose(el, first, 'hallway');
    expect(el.shadowRoot!.activeElement).toBe(selects(el)[0]);
    expect(selects(el)[0].value).toBe('hallway');
  });

  describe('exclude follows the area that leaves the list', () => {
    // ceiling_lights sits in Living Room (through its device), ceiling_lights_brightness in Hallway.
    const exclude = ['light.ceiling_lights', 'light.ceiling_lights_brightness', 'light.nowhere'];
    const two = { ...base, area: [AREA, 'hallway'], exclude };

    it('replacing the first area drops the excludes of that area and keeps the second area ones', async () => {
      const { el, last } = await mount(two);
      await choose(el, selects(el)[0], 'attic');
      expect(last().area).toEqual(['attic', 'hallway']);
      expect(last().exclude).toEqual(['light.ceiling_lights_brightness', 'light.nowhere']);
    });

    it('replacing the second area drops the excludes of the replaced area only', async () => {
      const { el, last } = await mount(two);
      await choose(el, selects(el)[1], 'attic');
      expect(last().area).toEqual([AREA, 'attic']);
      expect(last().exclude).toEqual(['light.ceiling_lights', 'light.nowhere']);
    });

    it('Remove drops the excludes of the removed area only', async () => {
      const { el, last } = await mount(two);
      $$(el, 'button').find((b) => b.getAttribute('aria-label') === 'Remove Hallway')!.click();
      await el.updateComplete;
      expect(last().area).toBe(AREA);
      expect(last().exclude).toEqual(['light.ceiling_lights', 'light.nowhere']);
    });

    it('adding an area keeps every exclude; with no exclude none is written', async () => {
      const added = await mount(two);
      await choose(added.el, selects(added.el)[2], 'attic');
      expect(added.last().exclude).toEqual(exclude);
      const bare = await mount({ ...base, area: [AREA, 'hallway'] });
      await choose(bare.el, selects(bare.el)[0], 'attic');
      expect(bare.last()).not.toHaveProperty('exclude');
    });
  });

  it('shows the lights of all listed areas with a switch each', async () => {
    const one = await mount(base);
    const oneNames = $$(one.el, 'button[role="switch"]').map((b) => b.getAttribute('aria-label'));
    const two = await mount({ ...base, area: [AREA, 'hallway'] });
    const twoNames = $$(two.el, 'button[role="switch"]').map((b) => b.getAttribute('aria-label'));
    expect(oneNames).toContain('Show Ceiling Lights');
    expect(twoNames).toContain('Show Ceiling Lights');
    expect(twoNames.length).toBe(oneNames.length + 1);
  });

  it('an area id that does not exist stays in YAML: the first select shows the placeholder', async () => {
    const { el } = await mount({ ...base, area: ['gone'] });
    expect(chosen(selects(el)[0])).toBe('');
    expect(selects(el)[0].options[0].disabled).toBe(true);
    expect(selects(el)[0].options[0].selected).toBe(true);
  });
});

describe('room editor: temperature and humidity sensors', () => {
  const area = { type: CARD_TYPES.room, source: 'area', area: AREA };
  const list = { type: CARD_TYPES.room, source: 'list', entities: ['light.ceiling_lights'] };

  it.each([
    ['area', area],
    ['list', list],
  ])('%s: two sensor pickers, temperature then humidity, before the power entity', async (_n, cfg) => {
    const { el } = await mount(cfg);
    const [t, h, power] = pickers(el);
    expect(t.label).toBe('Temperature sensor');
    expect(h.label).toBe('Humidity sensor');
    expect(t.domains).toEqual(['sensor']);
    expect(h.domains).toEqual(['sensor']);
    expect(power.domains).toEqual(['light']);
    expect(t.hint).toBe("Optional. Replaces the average of the area's sensors in the line under the title.");
  });

  it('each picker offers the sensors of its device class, and sensors without one whose unit fits', async () => {
    const { el } = await mount(area);
    const [t, h] = pickers(el);
    const sensors = Object.keys(el.hass.states).filter((id) => id.startsWith('sensor.'));
    const offered = (p: Picker) => sensors.filter((id) => !p.exclude!.includes(id)).sort();
    expect(offered(t)).toEqual(['sensor.bare_c', 'sensor.bare_f', 'sensor.bare_k', 'sensor.temp_a', 'sensor.temp_b']);
    expect(offered(h)).toEqual(['sensor.bare_pct', 'sensor.hum_a']);
    // only sensors are listed: the picker's domain filter handles the rest
    expect(t.exclude!.every((id) => id.startsWith('sensor.'))).toBe(true);
  });

  it('builds the exclude lists once while the states object stays the same', async () => {
    const { el } = await mount(area);
    const first = pickers(el)[0].exclude;
    el.requestUpdate();
    await el.updateComplete;
    expect(pickers(el)[0].exclude).toBe(first);
  });

  it('a pick writes the option, a clear removes it, the two are independent', async () => {
    const { el, last } = await mount(list);
    await pick(el, pickers(el)[0], 'sensor.temp_a');
    expect(last()).toEqual({ ...list, temperature_entity: 'sensor.temp_a', config_version: 1 });
    await pick(el, pickers(el)[1], 'sensor.hum_a');
    expect(last().temperature_entity).toBe('sensor.temp_a');
    expect(last().humidity_entity).toBe('sensor.hum_a');
    await pick(el, pickers(el)[0], undefined);
    expect(last()).not.toHaveProperty('temperature_entity');
    expect(last().humidity_entity).toBe('sensor.hum_a');
  });

  it('shows the picked sensors as the values', async () => {
    const { el } = await mount({ ...area, temperature_entity: 'sensor.temp_b', humidity_entity: 'sensor.hum_a' });
    expect(pickers(el)[0].value).toBe('sensor.temp_b');
    expect(pickers(el)[1].value).toBe('sensor.hum_a');
  });

  it('round-trips the options for both sources', async () => {
    for (const cfg of [{ ...area, temperature_entity: 'sensor.temp_a', humidity_entity: 'sensor.hum_a', area: [AREA, 'hallway'] }, { ...list, temperature_entity: 'sensor.temp_a' }]) {
      const { el, last } = await mount({ ...cfg, config_version: 1 });
      const name = cfg.source === 'list' ? 'Show temperature and humidity' : 'Show temperature, humidity and alerts';
      const sw = () => $$(el, 'button[role="switch"]').find((b) => b.getAttribute('aria-label') === name)!;
      sw().click();
      await el.updateComplete;
      expect(last().show_sensors).toBe(false);
      sw().click();
      await el.updateComplete;
      expect(last()).toEqual({ ...cfg, config_version: 1 });
    }
  });
});
