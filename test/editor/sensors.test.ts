// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import '../../src/index';
import { CARD_TYPES, DOCS_URL, TAGS } from '../../src/const';
import { ENTITY_DOMAINS, entityDomainOf } from '../../src/editor/base';
import { AREA, makeHass } from '../cards/room/helpers';
import { multisensor, outsideTemperature } from '../devices/fixtures';

/**
 * Plan 2.11.2 (H7): the sensor and device card editors, the sensor options of the tile and badge editors and the
 * room's show_sensors switch. Every option of plan section 4 is set through the editor and round-trips through YAML.
 */

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;

/** The room fixture hass plus the Multisensor (Kitchen) and Outside Temperature (no area) devices and their sensors. */
function sensorHass(): HomeAssistant {
  const base = makeHass().hass;
  const extra = [multisensor(), outsideTemperature()];
  const merge = (key: 'states' | 'entities' | 'devices' | 'areas') => Object.assign({}, base[key], ...extra.map((h) => h[key]));
  return { ...base, states: merge('states'), entities: merge('entities'), devices: merge('devices'), areas: merge('areas') } as HomeAssistant;
}

const mounted: AnyEl[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
  vi.restoreAllMocks();
});

async function mount(tag: string, config: Cfg, hass: HomeAssistant = sensorHass()) {
  const el = document.createElement(tag) as AnyEl;
  const fired: Cfg[] = [];
  el.addEventListener('config-changed', (e) => fired.push((e as CustomEvent).detail.config));
  el.hass = hass;
  el.setConfig(config);
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return { el, fired, last: () => fired[fired.length - 1] };
}

const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (n: Element) => n.textContent!.replace(/\s+/g, ' ').trim();
const button = (el: AnyEl, label: string) => {
  const b = $$(el, 'button').find((x) => text(x) === label || x.getAttribute('aria-label') === label);
  if (!b) throw new Error(`no button "${label}": ${$$(el, 'button').map(text).join(' | ')}`);
  return b as HTMLButtonElement;
};
const switchFor = (el: AnyEl, label: string) => $$(el, 'button[role="switch"]').find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement;
async function click(el: AnyEl, b: HTMLElement) {
  b.click();
  await el.updateComplete;
}
async function change(el: AnyEl, input: HTMLInputElement | HTMLSelectElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('change'));
  await el.updateComplete;
}
/** The input or select of the first field whose label is `label` (the n-th with `at`). */
const field = (el: AnyEl, label: string, at = 0) => {
  const hits = $$(el, '.field').filter((f) => {
    const lbl = [...f.children].find((c) => c.classList.contains('lbl'));
    return lbl && text(lbl) === label;
  });
  if (!hits[at]) throw new Error(`no field "${label}" #${at}`);
  return hits[at].querySelector('input, select') as HTMLInputElement & HTMLSelectElement;
};
const options = (s: HTMLSelectElement) => [...s.querySelectorAll('option')].map((o) => o.value);
/** The core entity picker of the editor, the ids it offers (its fallback option list) and a pick as the element reports it. */
const pickerOf = (el: AnyEl) => $$(el, 'liquid-home-entity-picker').find((x) => (x as AnyEl).label === 'Entity') as AnyEl;
const offered = (p: AnyEl): string[] => (p.options() as { value: string }[]).map((o) => o.value);
async function pick(el: AnyEl, p: AnyEl, id: string | undefined) {
  p.dispatchEvent(new CustomEvent('value-changed', { detail: { value: id }, bubbles: true, composed: true }));
  await el.updateComplete;
}
const rules = (el: AnyEl) => $$(el, '[data-rule]');
const helpLinks = (el: AnyEl) => $$(el, 'a.help').map((a) => a.getAttribute('href')!);

describe('EntityDomain (D-20, 0.6 plan 2.5 to 2.7)', () => {
  it('the picker domains: the room seven, sensor and binary_sensor, the seven toggle domains, lock and alarm panel', () => {
    expect(ENTITY_DOMAINS).toEqual([
      'light',
      'cover',
      'fan',
      'media_player',
      'climate',
      'water_heater',
      'humidifier',
      'sensor',
      'binary_sensor',
      'switch',
      'input_boolean',
      'automation',
      'script',
      'button',
      'input_button',
      'scene',
      'lock',
      'alarm_control_panel',
      'number',
      'input_number',
      'select',
      'input_select',
    ]);
    const ids = ['light.a', 'cover.a', 'fan.a', 'media_player.a', 'climate.a', 'water_heater.a', 'humidifier.a', 'sensor.a', 'binary_sensor.a', 'switch.a', 'input_boolean.a', 'automation.a', 'script.a', 'button.a', 'input_button.a', 'scene.a', 'lock.a', 'alarm_control_panel.a', 'number.a', 'input_number.a', 'select.a', 'input_select.a'];
    expect(ids.map(entityDomainOf)).toEqual(ENTITY_DOMAINS);
    expect(['sensor.a.b', 'vacuum.a', 'lock.A', 7, undefined].map(entityDomainOf)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});

describe('sensor card editor', () => {
  const base = { type: CARD_TYPES.sensor, entity: 'sensor.multisensor_temperature' };

  it('Setup and Look tabs, no Controls tab, each with its docs link', async () => {
    const { el } = await mount(TAGS.sensorEditor, base);
    expect($$(el, '[role="tab"]').map(text)).toEqual(['Setup', 'Look']);
    expect(helpLinks(el)).toEqual([`${DOCS_URL}/cards/sensor#sensor-entity`]);
    await click(el, button(el, 'Look'));
    expect(helpLinks(el)).toEqual([`${DOCS_URL}/cards/sensor#sensor-look`]);
    expect($$(el, '.seg button').map(text)).toContain('Dark');
  });

  it('entity: a picker over sensors and binary sensors only; an empty config starts empty', async () => {
    const { el, fired, last } = await mount(TAGS.sensorEditor, { type: CARD_TYPES.sensor });
    const picker = pickerOf(el);
    expect(picker.value).toBeUndefined();
    expect(fired).toEqual([]);
    const values = offered(picker);
    expect(values.length).toBeGreaterThan(10);
    expect(values.every((v) => /^(binary_)?sensor\./.test(v))).toBe(true);
    // Sensors first, then binary sensors, in the picker's domains.
    expect(picker.domains).toEqual(['sensor', 'binary_sensor']);
    await pick(el, picker, 'sensor.outside_temperature');
    expect(last()).toEqual({ type: CARD_TYPES.sensor, entity: 'sensor.outside_temperature', config_version: 1 });
  });

  it('hours to show: 1 to 168 whole hours with the statistics hint; 24 and empty are not written; text is not saved', async () => {
    const { el, fired, last } = await mount(TAGS.sensorEditor, base);
    const input = field(el, 'Hours to show');
    expect(input.value).toBe('24');
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(text(input.closest('.field')!.querySelector('.hint')!)).toBe('Above 48 hours needs long-term statistics; sensors without them show at most 48 hours.');
    await change(el, input, '48');
    expect(last().hours_to_show).toBe(48);
    await change(el, field(el, 'Hours to show'), '500');
    expect(last().hours_to_show).toBe(168);
    expect(field(el, 'Hours to show').value).toBe('168');
    await change(el, field(el, 'Hours to show'), '0.4');
    expect(last().hours_to_show).toBe(1);
    const count = fired.length;
    await change(el, field(el, 'Hours to show'), 'abc');
    expect(fired.length).toBe(count);
    expect(field(el, 'Hours to show').value).toBe('1');
    await change(el, field(el, 'Hours to show'), '');
    expect(last()).not.toHaveProperty('hours_to_show');
    await change(el, field(el, 'Hours to show'), '24');
    expect(last()).not.toHaveProperty('hours_to_show');
  });

  it('thresholds: add, edit and remove rules; one grid row of 96px 1fr 96px 44px each; an empty list is not written', async () => {
    const { el, last } = await mount(TAGS.sensorEditor, base);
    expect(rules(el)).toHaveLength(0);
    // Add: a rule above the current value (21.4 rounds to 21), Warn; the new value field takes focus.
    await click(el, button(el, 'Add rule'));
    await el.updateComplete;
    expect(last().thresholds).toEqual([{ above: 21, colour: 'warn' }]);
    expect(el.shadowRoot!.activeElement).toBe(rules(el)[0].querySelector('[data-value]'));
    const row = rules(el)[0];
    expect(row.getAttribute('style')).toContain('grid-template-columns:96px 1fr 96px 44px');
    expect([...row.querySelectorAll('.lbl')].map(text)).toEqual(['When', 'Value (°C)', 'Colour']);
    expect(options(field(el, 'When'))).toEqual(['below', 'above']);
    expect([...field(el, 'Colour').querySelectorAll('option')].map(text)).toEqual(['Cool', 'Warn', 'Alert']);
    // Edit: when, value (a comma decimal and a negative number are numbers), colour.
    await change(el, field(el, 'When'), 'below');
    expect(last().thresholds).toEqual([{ below: 21, colour: 'warn' }]);
    await change(el, field(el, 'Value (°C)'), '-2,5');
    expect(last().thresholds).toEqual([{ below: -2.5, colour: 'warn' }]);
    await change(el, field(el, 'Colour'), 'cool');
    expect(last().thresholds).toEqual([{ below: -2.5, colour: 'cool' }]);
    // A value that is not a number is not saved; the field shows the saved value again.
    await change(el, field(el, 'Value (°C)'), 'warm');
    expect(last().thresholds).toEqual([{ below: -2.5, colour: 'cool' }]);
    expect(field(el, 'Value (°C)').value).toBe('-2.5');
    // A second rule, then remove the first: focus moves to the next rule's remove button.
    await click(el, button(el, 'Add rule'));
    await change(el, field(el, 'Colour', 1), 'alert');
    expect(last().thresholds).toEqual([
      { below: -2.5, colour: 'cool' },
      { above: 21, colour: 'alert' },
    ]);
    const remove = $$(el, '[data-remove]');
    expect(remove.map((b) => b.getAttribute('aria-label'))).toEqual(['Remove rule 1', 'Remove rule 2']);
    expect(remove[0].querySelector('path')!.getAttribute('d')).toBe('M6 6l12 12 M18 6L6 18');
    await click(el, remove[0]);
    await el.updateComplete;
    expect(last().thresholds).toEqual([{ above: 21, colour: 'alert' }]);
    expect(el.shadowRoot!.activeElement).toBe($$(el, '[data-remove]')[0]);
    // Removing the last rule drops the option and focuses Add rule.
    await click(el, $$(el, '[data-remove]')[0]);
    await el.updateComplete;
    expect(last()).toEqual({ ...base, config_version: 1 });
    expect(el.shadowRoot!.activeElement).toBe(button(el, 'Add rule'));
  });

  it('thresholds: removing the first rule leaves every remaining row showing its own When and Colour', async () => {
    const { el } = await mount(TAGS.sensorEditor, {
      ...base,
      thresholds: [
        { below: 1, colour: 'cool' },
        { above: 2, colour: 'warn' },
        { below: 3, colour: 'alert' },
      ],
    });
    await click(el, $$(el, '[data-remove]')[0]);
    await el.updateComplete;
    const rows = rules(el);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => (r.querySelectorAll('select')[0] as HTMLSelectElement).value)).toEqual(['above', 'below']);
    expect(rows.map((r) => (r.querySelectorAll('select')[1] as HTMLSelectElement).value)).toEqual(['warn', 'alert']);
    expect(rows[0].querySelector('[data-value]')!.hasAttribute('inputmode')).toBe(false);
  });

  it('thresholds: a decimal-comma language reads "1.000" as a thousand, "1.5" and "21,5" as decimals', async () => {
    const hass = { ...sensorHass(), language: 'nl', locale: { language: 'nl' } } as unknown as HomeAssistant;
    const { el, last } = await mount(TAGS.sensorEditor, { ...base, thresholds: [{ above: 5, colour: 'warn' }] }, hass);
    const input = el.shadowRoot!.querySelector('[data-value]') as HTMLInputElement;
    for (const [typed, want] of [['1.000', 1000], ['1.5', 1.5], ['21,5', 21.5], ['-2,5', -2.5]] as const) {
      await change(el, input, typed);
      expect(last().thresholds[0].above).toBe(want);
    }
  });

  it('thresholds: "0.500" is one half in a decimal-comma language (a lone leading 0 is no thousands group)', async () => {
    const hass = { ...sensorHass(), language: 'de', locale: { language: 'de' } } as unknown as HomeAssistant;
    const { el, last } = await mount(TAGS.sensorEditor, { ...base, thresholds: [{ above: 5, colour: 'warn' }] }, hass);
    const input = el.shadowRoot!.querySelector('[data-value]') as HTMLInputElement;
    for (const [typed, want] of [['0.500', 0.5], ['-0.500', -0.5], ['1.000', 1000], ['10.500', 10500], ['0,5', 0.5]] as const) {
      await change(el, input, typed);
      expect(last().thresholds[0].above).toBe(want);
    }
  });

  it('thresholds: in English "1.000" stays 1 and "0.500" is one half', async () => {
    const hass = { ...sensorHass(), language: 'en', locale: { language: 'en' } } as unknown as HomeAssistant;
    const { el, last } = await mount(TAGS.sensorEditor, { ...base, thresholds: [{ above: 5, colour: 'warn' }] }, hass);
    const input = el.shadowRoot!.querySelector('[data-value]') as HTMLInputElement;
    for (const [typed, want] of [['1.000', 1], ['0.500', 0.5]] as const) {
      await change(el, input, typed);
      expect(last().thresholds[0].above).toBe(want);
    }
  });

  it('thresholds: with no language set the number reads like English', async () => {
    const hass = { ...sensorHass(), language: undefined, locale: undefined } as unknown as HomeAssistant;
    const { el, last } = await mount(TAGS.sensorEditor, { ...base, thresholds: [{ above: 5, colour: 'warn' }] }, hass);
    const input = el.shadowRoot!.querySelector('[data-value]') as HTMLInputElement;
    for (const [typed, want] of [['1.000', 1], ['0.500', 0.5]] as const) {
      await change(el, input, typed);
      expect(last().thresholds[0].above).toBe(want);
    }
  });

  it('thresholds: every control is a native button, select or text field (mouse and keyboard alike)', async () => {
    const { el } = await mount(TAGS.sensorEditor, { ...base, thresholds: [{ below: 19, colour: 'cool' }] });
    const row = rules(el)[0];
    expect([...row.querySelectorAll('select, input, button')].map((n) => n.localName)).toEqual(['select', 'input', 'select', 'button']);
    expect(row.querySelector('button')!.getAttribute('type')).toBe('button');
    expect(button(el, 'Add rule').getAttribute('type')).toBe('button');
  });

  it('a binary sensor offers no hours or thresholds, and keeps them in the config', async () => {
    const { el, last } = await mount(TAGS.sensorEditor, { type: CARD_TYPES.sensor, entity: 'binary_sensor.multisensor_door', hours_to_show: 12 });
    expect(() => field(el, 'Hours to show')).toThrow();
    expect($$(el, '[data-add-rule]')).toHaveLength(0);
    await change(el, field(el, 'Name'), 'Door');
    expect(last()).toEqual({ type: CARD_TYPES.sensor, entity: 'binary_sensor.multisensor_door', name: 'Door', hours_to_show: 12, config_version: 1 });
  });

  it('round-trips every option of plan section 4 and keeps unknown keys', async () => {
    const yaml = {
      type: CARD_TYPES.sensor,
      entity: 'sensor.multisensor_temperature',
      name: 'Living room',
      hours_to_show: 72,
      thresholds: [
        { below: 19, colour: 'cool' },
        { above: 22, colour: 'warn' },
      ],
      look: { glass: 'light', blur: 24, motion: 'subtle' },
      grid_options: { columns: 6 },
      config_version: 1,
    };
    const { el, last } = await mount(TAGS.sensorEditor, yaml);
    expect(rules(el)).toHaveLength(2);
    expect(field(el, 'Hours to show').value).toBe('72');
    await click(el, button(el, 'Look'));
    // Picking the selected value again writes nothing (RH7b): change it away and back.
    await click(el, button(el, 'Dark'));
    await click(el, button(el, 'Light'));
    expect(last()).toEqual(yaml);
  });
});

describe('device card editor (P4-CHO-30)', () => {
  const base = { type: CARD_TYPES.device, device: 'multisensor' };

  it('Setup and Look tabs; Setup links to the device section', async () => {
    const { el } = await mount(TAGS.deviceEditor, base);
    expect($$(el, '[role="tab"]').map(text)).toEqual(['Setup', 'Look']);
    expect(helpLinks(el)).toEqual([`${DOCS_URL}/cards/device#device-device`]);
    await click(el, button(el, 'Look'));
    expect(helpLinks(el)).toEqual([`${DOCS_URL}/cards/device#device-look`]);
  });

  it('device: a native select grouped by area and sorted by area then name; devices without an area last', async () => {
    const { el, last } = await mount(TAGS.deviceEditor, { type: CARD_TYPES.device });
    const select = field(el, 'Device');
    expect(select.querySelector('option')!.textContent).toBe('Choose a device');
    const groups = [...select.querySelectorAll('optgroup')].map((g) => g.getAttribute('label'));
    expect(groups).toEqual([...groups].sort((a, b) => a!.localeCompare(b!)));
    expect(groups).toContain('Kitchen');
    expect([...select.querySelector('optgroup[label="Kitchen"]')!.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Multisensor', 'Socket']);
    // Socket is a child device without its own area: it sits under its parent's (Kitchen), as the device card shows it.
    // No effective area: outside any group, after the groups, by name.
    const loose = [...select.children].filter((c) => c.localName === 'option' && !(c as HTMLOptionElement).disabled).map((o) => o.textContent);
    expect(loose).toEqual(['Outside Temperature', 'Remote']);
    expect(select.lastElementChild!.textContent).toBe('Remote');
    await change(el, select, 'outside');
    expect(last()).toEqual({ type: CARD_TYPES.device, device: 'outside', config_version: 1 });
  });

  it('a device without entities is not offered; an unknown id stays shown', async () => {
    const hass = sensorHass();
    hass.devices = { ...hass.devices, empty: { id: 'empty', name: 'Empty hub' } };
    const { el } = await mount(TAGS.deviceEditor, { ...base, device: 'gone' }, hass);
    const select = field(el, 'Device');
    expect(options(select)).not.toContain('empty');
    expect(select.querySelector('option')!.textContent).toBe('gone');
  });

  it('name: the device name as placeholder, written only when set', async () => {
    const { el, last } = await mount(TAGS.deviceEditor, base);
    expect(field(el, 'Name').placeholder).toBe('Multisensor');
    expect(text(field(el, 'Name').closest('.field')!.querySelector('.hint')!)).toBe('Empty uses the device name.');
    await change(el, field(el, 'Name'), 'Hall sensor');
    expect(last().name).toBe('Hall sensor');
    await change(el, field(el, 'Name'), '');
    expect(last()).not.toHaveProperty('name');
  });

  it('switches Show diagnostic (on), Show hidden (off) and Sparklines (on): written only when not the default', async () => {
    const { el, last } = await mount(TAGS.deviceEditor, base);
    expect(['Show diagnostic', 'Show hidden', 'Sparklines'].map((l) => switchFor(el, l).getAttribute('aria-checked'))).toEqual(['true', 'false', 'true']);
    await click(el, switchFor(el, 'Show diagnostic'));
    await click(el, switchFor(el, 'Show hidden'));
    await click(el, switchFor(el, 'Sparklines'));
    expect(last()).toEqual({ ...base, show_diagnostic: false, show_hidden: true, sparklines: false, config_version: 1 });
    for (const l of ['Show diagnostic', 'Show hidden', 'Sparklines']) await click(el, switchFor(el, l));
    expect(last()).toEqual({ ...base, config_version: 1 });
  });

  it('round-trips every option of plan section 4 and keeps unknown keys', async () => {
    const yaml = {
      type: CARD_TYPES.device,
      device: 'multisensor',
      name: 'Outside',
      show_diagnostic: false,
      show_hidden: true,
      sparklines: false,
      look: { glass: 'light', blur: 24, motion: 'subtle' },
      grid_options: { columns: 12 },
      config_version: 1,
    };
    const { el, last } = await mount(TAGS.deviceEditor, yaml);
    await click(el, button(el, 'Look'));
    // Picking the selected value again writes nothing (RH7b): change it away and back.
    await click(el, button(el, 'Dark'));
    await click(el, button(el, 'Light'));
    expect(last()).toEqual(yaml);
  });
});

describe('tile and badge editors: sensors and binary sensors', () => {
  it('the tile offers sensors, then binary sensors, after the media players in its domains', async () => {
    const { el } = await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'light.ceiling_lights' });
    const picker = pickerOf(el);
    const ids = offered(picker).map((v) => v.split('.')[0]);
    expect(ids).toContain('sensor');
    expect(ids).toContain('binary_sensor');
    const domains = picker.domains as string[];
    expect(domains.indexOf('sensor')).toBeGreaterThan(domains.indexOf('media_player'));
    expect(domains.indexOf('binary_sensor')).toBeGreaterThan(domains.indexOf('sensor'));
  });

  it('the badge offers every domain (plan 2.4): sensors and binary sensors, and domains outside the tile list', async () => {
    const hass = sensorHass();
    const extra = (entity_id: string, state: string) => ({ entity_id, state, attributes: { friendly_name: entity_id }, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } });
    const states = hass.states as Record<string, unknown>;
    for (const s of [extra('person.resident', 'home'), extra('weather.home', 'sunny')]) states[s.entity_id] = s;
    const { el } = await mount(TAGS.badgeEditor, { type: CARD_TYPES.badge, entity: 'light.ceiling_lights' }, hass);
    const picker = pickerOf(el);
    expect(picker.domains).toEqual([]);
    const ids = offered(picker).map((v) => v.split('.')[0]);
    for (const d of ['sensor', 'binary_sensor', 'person', 'weather']) expect(ids, d).toContain(d);
  });

  it('a sensor tile offers hours to show and thresholds instead of the write hold; a binary sensor tile neither', async () => {
    const { el, last } = await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'sensor.multisensor_temperature' });
    await click(el, button(el, 'Look'));
    expect($$(el, '.lbl').map(text)).not.toContain('Show sent value for');
    await click(el, button(el, 'Display'));
    await change(el, field(el, 'Hours to show'), '6');
    await click(el, button(el, 'Add rule'));
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'sensor.multisensor_temperature', hours_to_show: 6, thresholds: [{ above: 21, colour: 'warn' }], config_version: 1 });
    const { el: bin } = await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'binary_sensor.multisensor_door' });
    await click(bin, button(bin, 'Display'));
    expect($$(bin, '.lbl').map(text)).not.toContain('Hours to show');
    expect($$(bin, '.lbl').map(text)).not.toContain('Show sent value for');
    expect($$(bin, '[data-add-rule]')).toHaveLength(0);
  });

  it('the sensor options sit on the Display tab (0.7: the tile hint is gone)', async () => {
    const { el } = await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'sensor.multisensor_temperature' });
    expect($$(el, '.lbl').map(text)).not.toContain('Hours to show');
    await click(el, button(el, 'Display'));
    expect($$(el, '.lbl').map(text)).toContain('Hours to show');
  });

  it('a sensor tile round-trips its options and its tap', async () => {
    const yaml = {
      type: CARD_TYPES.tile,
      entity: 'sensor.multisensor_temperature',
      name: 'Temp',
      tap_action: 'more-info',
      hours_to_show: 48,
      thresholds: [{ above: 25, colour: 'alert' }],
      look: { glass: 'dark', blur: 20, motion: 'minimal' },
      config_version: 1,
    };
    const { el, last } = await mount(TAGS.tileEditor, yaml);
    await click(el, button(el, 'Look'));
    // Picking the selected value again writes nothing (RH7b): change it away and back.
    await click(el, button(el, 'Light'));
    await click(el, button(el, 'Dark'));
    expect(last()).toEqual(yaml);
  });

  it('a sensor badge offers thresholds and round-trips them; a light badge does not', async () => {
    const yaml = { type: CARD_TYPES.badge, entity: 'sensor.multisensor_battery', thresholds: [{ below: 20, colour: 'alert' }], config_version: 1 };
    const { el, last } = await mount(TAGS.badgeEditor, yaml);
    expect(rules(el)).toHaveLength(1);
    await change(el, field(el, 'Value (%)'), '15');
    expect(last()).toEqual({ ...yaml, thresholds: [{ below: 15, colour: 'alert' }] });
    expect($$(el, '.lbl').map(text)).not.toContain('Hours to show');
    const { el: light } = await mount(TAGS.badgeEditor, { type: CARD_TYPES.badge, entity: 'light.ceiling_lights' });
    expect($$(light, '[data-add-rule]')).toHaveLength(0);
  });
});

describe('room editor: show_sensors (plan section 4)', () => {
  it('an area room has the switch, on by default; off writes false, on again writes nothing', async () => {
    const { el, last } = await mount(TAGS.roomEditor, { type: CARD_TYPES.room, area: AREA });
    const sw = () => switchFor(el, 'Show temperature, humidity and alerts');
    expect(sw().getAttribute('aria-checked')).toBe('true');
    await click(el, sw());
    expect(last().show_sensors).toBe(false);
    await click(el, sw());
    expect(last()).not.toHaveProperty('show_sensors');
  });

  it('a list room has the switch too (1.1: its line shows the chosen sensors)', async () => {
    const { el, last } = await mount(TAGS.roomEditor, { type: CARD_TYPES.room, entities: ['light.ceiling_lights'] });
    expect(switchFor(el, 'Show temperature and humidity').getAttribute('aria-checked')).toBe('true');
    await click(el, switchFor(el, 'Show temperature and humidity'));
    expect(last().show_sensors).toBe(false);
  });
});

describe('typed numbers and domain switches (bug hunt FX-D)', () => {
  const langHass = (language: string) => ({ ...sensorHass(), language, locale: { language } }) as unknown as HomeAssistant;
  const cases: [string, [string, number][]][] = [
    ['en', [['1,000', 1000], ['2,500.5', 2500.5], ['1.000', 1], ['0.500', 0.5], ['21,5', 21.5], ['.5', 0.5], [',5', 0.5], ['1.', 1], ['1,', 1], ['-.5', -0.5]]],
    ['nl', [['1.000,5', 1000.5], ['1.000', 1000], ['0.500', 0.5], ['21,5', 21.5], ['-2,5', -2.5], ['.5', 0.5], [',5', 0.5], ['1,', 1], ['1.', 1]]],
    ['de', [['1.000,5', 1000.5], ['10.500', 10500], ['0,5', 0.5]]],
  ];
  it.each(cases)('thresholds: %s typed numbers', async (language, rows) => {
    const { el, last } = await mount(TAGS.sensorEditor, { type: CARD_TYPES.sensor, entity: 'sensor.multisensor_temperature', thresholds: [{ above: 5, colour: 'warn' }] }, langHass(language));
    const input = el.shadowRoot!.querySelector('[data-value]') as HTMLInputElement;
    for (const [typed, want] of rows) {
      await change(el, input, typed);
      expect(last().thresholds[0].above).toBe(want);
    }
  });

  it('thresholds: a lone "-" or text is not saved and the field shows the saved value again', async () => {
    const { el, last } = await mount(TAGS.sensorEditor, { type: CARD_TYPES.sensor, entity: 'sensor.multisensor_temperature', thresholds: [{ above: 5, colour: 'warn' }] });
    const input = el.shadowRoot!.querySelector('[data-value]') as HTMLInputElement;
    for (const typed of ['-', 'abc', '1.2.3']) {
      await change(el, input, typed);
      expect(last()).toBeUndefined();
      expect(input.value).toBe('5');
    }
  });

  it('tile: a sensor to a light drops thresholds and hours; a light to a sensor drops write_hold and controls', async () => {
    const { el, last } = await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'sensor.multisensor_temperature', hours_to_show: 12, thresholds: [{ above: 5, colour: 'warn' }] });
    await pick(el, pickerOf(el), 'light.ceiling_lights');
    expect(last().thresholds).toBeUndefined();
    expect(last().hours_to_show).toBeUndefined();
    const lt = await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'light.ceiling_lights', write_hold: 30, controls: { effects: false } });
    await pick(lt.el, pickerOf(lt.el), 'sensor.multisensor_temperature');
    expect(lt.last().write_hold).toBeUndefined();
    expect(lt.last().controls).toBeUndefined();
  });

  it('badge: a sensor to a light drops thresholds', async () => {
    const { el, last } = await mount(TAGS.badgeEditor, { type: CARD_TYPES.badge, entity: 'sensor.multisensor_temperature', thresholds: [{ above: 5, colour: 'warn' }] });
    await pick(el, pickerOf(el), 'light.ceiling_lights');
    expect(last().thresholds).toBeUndefined();
  });

  it('device picker: a device without names reads as HA\'s "Unnamed device", never its id', async () => {
    const hass = sensorHass();
    hass.devices = { ...hass.devices, bare: { id: 'bare' } as never };
    hass.entities = { ...hass.entities, 'sensor.bare_x': { entity_id: 'sensor.bare_x', device_id: 'bare' } as never };
    const { el } = await mount(TAGS.deviceEditor, { type: CARD_TYPES.device, device: 'bare' }, hass);
    expect(text(field(el, 'Device').querySelector('option[value="bare"]')!)).toBe('Unnamed device');
    hass.localize = ((k: string) => (k === 'ui.components.device-picker.unnamed_device' ? 'Naamloos apparaat' : '')) as never;
    const nl = await mount(TAGS.deviceEditor, { type: CARD_TYPES.device, device: 'bare' }, hass);
    expect(text(nl.el.shadowRoot!.querySelector('option[value="bare"]')!)).toBe('Naamloos apparaat');
  });

  it('device picker: with no usable device only the disabled "Choose a device" option shows', async () => {
    const hass = { ...sensorHass(), devices: {} } as unknown as HomeAssistant;
    const { el } = await mount(TAGS.deviceEditor, { type: CARD_TYPES.device }, hass);
    expect(options(field(el, 'Device'))).toEqual(['']);
    expect(text(field(el, 'Device').querySelector('option')!)).toBe('Choose a device');
  });
});
