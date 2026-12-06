// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import '../../src/index';
import { CARD_TYPES, TAGS } from '../../src/const';
import { LiquidHomeEditor } from '../../src/editor/base';
import type { PickerOptions } from '../../src/editor/pickers';
import * as badge from '../../src/cards/badge/config';
import { makeMediaHass } from '../cards/room/helpers';

/**
 * Liquid Home 0.7 badge editor (plan 2.4, H7b): one body (P6-CHO-8 A) with the icon picker (P6-CHO-20 A), the four show
 * switches (P6-CHO-6 A), the colour select (P6-CHO-7 A), icon_only read as an alias and replaced on the first save
 * (P6-CHO-2 A), the Tap, Hold and Double tap blocks (core, D-9) with the select fallback, and every domain in the picker.
 */

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;

const entity = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

function hass(): HomeAssistant {
  const h = makeMediaHass().hass;
  const states = h.states as Record<string, HassEntity>;
  for (const s of [
    entity('sensor.outside_temperature', '14.2', { friendly_name: 'Outside', unit_of_measurement: '°C', state_class: 'measurement' }),
    entity('select.speed', 'low', { friendly_name: 'Speed', options: ['low', 'medium', 'high'] }),
    entity('input_select.scene', 'day', { friendly_name: 'Scene', options: ['day', 'night'] }),
    entity('person.resident', 'home', { friendly_name: 'Resident' }),
    entity('input_number.comfort', '19.5', { friendly_name: 'Comfort', min: 15, max: 25, step: 0.5 }),
  ])
    states[s.entity_id] = s;
  return { ...h, callWS: async <T,>() => [] as T } as HomeAssistant;
}

const mounted: AnyEl[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

async function settle(el: AnyEl) {
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;
    for (const b of el.shadowRoot?.querySelectorAll('liquid-home-action-editor') ?? []) await (b as AnyEl).updateComplete;
  }
}

async function mount(config: Cfg) {
  const el = document.createElement(TAGS.badgeEditor) as AnyEl;
  const fired: Cfg[] = [];
  el.addEventListener('config-changed', (e) => fired.push((e as CustomEvent).detail.config));
  el.hass = hass();
  el.setConfig(config);
  document.body.append(el);
  mounted.push(el);
  await settle(el);
  return { el, fired, last: () => fired[fired.length - 1] };
}

const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (n: Element) => n.textContent!.replace(/\s+/g, ' ').trim();
const sw = (el: AnyEl, label: string) => $$(el, 'button[role="switch"]').find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement;
const on = (el: AnyEl, label: string) => sw(el, label).getAttribute('aria-checked') === 'true';
const colour = (el: AnyEl) => $$(el, 'select').find((s) => s.getAttribute('aria-label') === 'Colour') as HTMLSelectElement;
const hints = (el: AnyEl) => $$(el, '.hint').map(text);
async function click(el: AnyEl, b: HTMLElement) {
  b.click();
  await settle(el);
}
async function change(el: AnyEl, f: HTMLInputElement | HTMLSelectElement, value: string) {
  f.value = value;
  f.dispatchEvent(new Event('change'));
  await settle(el);
}

const pickerLog: { el: object; kind: string; value?: string; o: PickerOptions }[] = [];
const basePicker = (LiquidHomeEditor.prototype as unknown as Record<string, (...a: unknown[]) => unknown>)._picker;
vi.spyOn(LiquidHomeEditor.prototype as unknown as Record<string, (...a: unknown[]) => unknown>, '_picker').mockImplementation(function (this: object, ...a: unknown[]) {
  pickerLog.push({ el: this, kind: a[0] as string, value: a[1] as string | undefined, o: a[2] as PickerOptions });
  return basePicker.apply(this, a);
});
const pickerOf = (el: AnyEl, kind: string) => [...pickerLog].reverse().find((p) => p.el === el && p.kind === kind)!;
async function pick(el: AnyEl, kind: string, value: string | undefined) {
  pickerOf(el, kind).o.onChange(value);
  await settle(el);
}

const block = (el: AnyEl, key: string) => el.shadowRoot!.querySelector(`liquid-home-action-editor[data-key="${key}"]`) as AnyEl;
const keys = (el: AnyEl) => $$(el, 'liquid-home-action-editor').map((b) => b.getAttribute('data-key'));
const actionSelect = (el: AnyEl, key: string) => block(el, key).shadowRoot!.querySelector('select[name="action"]') as HTMLSelectElement;
const actionOptions = (el: AnyEl, key: string) => [...actionSelect(el, key).options].map((o) => o.value);
const shownAction = (el: AnyEl, key: string) => {
  const s = actionSelect(el, key);
  return text([...s.options].find((o) => o.hasAttribute('selected')) ?? s.selectedOptions[0]);
};

const base = { type: CARD_TYPES.badge, entity: 'light.ceiling_lights' };

describe('one body (P6-CHO-8 A)', () => {
  it('no tabs: Setup head, entity, name, icon, the show switches, colour, the three action blocks, the Look head', async () => {
    const { el, fired } = await mount(base);
    expect($$(el, '[role="tab"]')).toHaveLength(0);
    expect($$(el, '.body')).toHaveLength(1);
    expect(pickerOf(el, 'entity').o.domains).toEqual([]);
    expect(pickerOf(el, 'entity').o.placeholder).toBe('Choose an entity of any domain');
    expect(pickerOf(el, 'icon').o.label).toBe('Icon');
    expect($$(el, 'button[role="switch"]').map((b) => b.getAttribute('aria-label'))).toEqual(['Show name', 'Show state', 'Show icon', 'Show entity picture']);
    expect(colour(el)).toBeDefined();
    expect(keys(el)).toEqual(['tap_action', 'hold_action', 'double_tap_action']);
    expect($$(el, '.lbl').map(text)).toEqual(expect.arrayContaining(['Setup', 'Name', 'Colour', 'Actions', 'Look']));
    expect(fired).toEqual([]);
  });

  it('the icon picker writes the trimmed icon; clearing it removes the key', async () => {
    const { el, last } = await mount(base);
    await pick(el, 'icon', ' mdi:lamp ');
    expect(last()).toEqual({ ...base, icon: 'mdi:lamp', config_version: 1 });
    await pick(el, 'icon', '');
    expect(last()).toEqual({ ...base, config_version: 1 });
  });

  it('every domain is a badge: a person, a number and a select can be picked; clearing the entity writes nothing', async () => {
    const { el, last, fired } = await mount(base);
    for (const id of ['person.resident', 'input_number.comfort', 'select.speed']) {
      await pick(el, 'entity', id);
      expect(last().entity).toBe(id);
    }
    const n = fired.length;
    await pick(el, 'entity', undefined);
    expect(fired).toHaveLength(n);
  });
});

describe('the show switches (P6-CHO-6 A)', () => {
  it('off writes false, back on removes the key; Show entity picture writes true and is disabled while the icon is off', async () => {
    const { el, last } = await mount(base);
    expect(['Show name', 'Show state', 'Show icon'].map((l) => on(el, l))).toEqual([true, true, true]);
    expect(on(el, 'Show entity picture')).toBe(false);
    await click(el, sw(el, 'Show name'));
    expect(last()).toEqual({ ...base, show_name: false, config_version: 1 });
    await click(el, sw(el, 'Show entity picture'));
    expect(last()).toEqual({ ...base, show_name: false, show_entity_picture: true, config_version: 1 });
    await click(el, sw(el, 'Show icon'));
    expect(last()).toEqual({ ...base, show_name: false, show_icon: false, show_entity_picture: true, config_version: 1 });
    expect(sw(el, 'Show entity picture').disabled).toBe(true);
    expect(on(el, 'Show entity picture')).toBe(false);
    await click(el, sw(el, 'Show icon'));
    await click(el, sw(el, 'Show name'));
    await click(el, sw(el, 'Show entity picture'));
    expect(last()).toEqual({ ...base, config_version: 1 });
  });

  it('a disabled Show entity picture writes nothing when clicked', async () => {
    const { el, fired } = await mount({ ...base, show_icon: false });
    await click(el, sw(el, 'Show entity picture'));
    expect(fired).toEqual([]);
  });
});

describe('colour (P6-CHO-7 A)', () => {
  it('Automatic writes nothing, Neutral tint when active writes primary', async () => {
    const { el, last, fired } = await mount(base);
    expect([...colour(el).options].map((o) => [o.value, text(o)])).toEqual([
      ['', 'Automatic'],
      ['primary', 'Neutral tint when active'],
    ]);
    expect(hints(el)).toContain('Automatic uses the colour of the entity. A warning or an alert always shows.');
    await change(el, colour(el), 'primary');
    expect(last()).toEqual({ ...base, color: 'primary', config_version: 1 });
    await change(el, colour(el), '');
    expect(last()).toEqual({ ...base, config_version: 1 });
    expect(fired).toHaveLength(2);
  });

  it.each([
    ['accent', 'accent (Neutral tint when active)'],
    ['state', 'state (Automatic)'],
  ])('a pasted %s is one more row, selected and kept until changed', async (value, label) => {
    const yaml = { ...base, color: value, config_version: 1 };
    const { el, last, fired } = await mount(yaml);
    expect(fired).toEqual([]);
    expect([...colour(el).options].map(text)).toEqual(['Automatic', 'Neutral tint when active', label]);
    // The row of the pasted value is the selected one (happy-dom reads selectedness from the attribute).
    expect([...colour(el).options].filter((o) => o.hasAttribute('selected')).map((o) => o.value)).toEqual([value]);
    await click(el, sw(el, 'Show state'));
    expect(last()).toEqual({ ...yaml, show_state: false });
    await change(el, colour(el), 'primary');
    expect(last().color).toBe('primary');
  });
});

describe('icon_only, the alias (P6-CHO-2 A)', () => {
  it('is read as name and state off, with the deprecation line; nothing is written on open', async () => {
    const { el, fired } = await mount({ ...base, icon_only: true, config_version: 1 });
    expect(fired).toEqual([]);
    expect([on(el, 'Show name'), on(el, 'Show state'), on(el, 'Show icon')]).toEqual([false, false, true]);
    expect(hints(el)).toContain('The icon only option is replaced by the show switches.');
  });

  it('the first changing save writes the show keys in its place and drops it; the line goes', async () => {
    const yaml = { ...base, icon_only: true, tap_action: 'toggle', config_version: 1 };
    const { el, last } = await mount(yaml);
    await change(el, colour(el), 'primary');
    expect(last()).toEqual({ ...base, show_name: false, show_state: false, tap_action: 'toggle', color: 'primary', config_version: 1 });
    expect(Object.keys(last()).slice(0, 5)).toEqual(['type', 'entity', 'show_name', 'show_state', 'tap_action']);
    expect('icon_only' in last()).toBe(false);
    el.setConfig(last());
    await settle(el);
    expect(hints(el)).not.toContain('The icon only option is replaced by the show switches.');
    expect([on(el, 'Show name'), on(el, 'Show state')]).toEqual([false, false]);
  });

  it('picking the selected value again writes nothing and keeps icon_only (RH7b)', async () => {
    const yaml = { ...base, icon_only: true, config_version: 1 };
    const { el, fired, last } = await mount(yaml);
    await change(el, colour(el), '');
    await click(el, $$(el, 'button').find((b) => text(b) === 'Auto')!);
    expect(fired).toEqual([]);
    expect(hints(el)).toContain('The icon only option is replaced by the show switches.');
    // The first changing save replaces it.
    await change(el, colour(el), 'primary');
    expect(fired).toHaveLength(1);
    expect(last()).toEqual({ ...base, show_name: false, show_state: false, color: 'primary', config_version: 1 });
  });

  it('an explicit show key wins over the alias and is kept as written', async () => {
    const { el, last } = await mount({ ...base, icon_only: true, show_name: true });
    expect([on(el, 'Show name'), on(el, 'Show state')]).toEqual([true, false]);
    await click(el, sw(el, 'Show state'));
    expect(last()).toEqual({ ...base, show_name: true, config_version: 1 });
  });
});

describe('the action blocks (D-9, D-29)', () => {
  it('a select badge: choice is offered first and is the tap fallback; hold and double tap fall back to none', async () => {
    const sel = { type: CARD_TYPES.badge, entity: 'select.speed' };
    const { el, last, fired } = await mount(sel);
    expect(fired).toEqual([]);
    expect(actionOptions(el, 'tap_action')).toEqual(['choice', 'more-info', 'navigate', 'url', 'perform-action', 'none']);
    expect(shownAction(el, 'tap_action')).toBe('Choice list');
    expect(shownAction(el, 'hold_action')).toBe('Nothing');
    await change(el, actionSelect(el, 'tap_action'), 'more-info');
    expect(last()).toEqual({ ...sel, tap_action: 'more-info', config_version: 1 });
    await change(el, actionSelect(el, 'tap_action'), 'choice');
    expect(last()).toEqual({ ...sel, config_version: 1 });
    expect(shownAction((await mount({ type: CARD_TYPES.badge, entity: 'input_select.scene' })).el, 'tap_action')).toBe('Choice list');
  });

  it.each([
    ['light.ceiling_lights', ['more-info', 'sheet', 'toggle', 'navigate', 'url', 'perform-action', 'none']],
    ['sensor.outside_temperature', ['more-info', 'sheet', 'navigate', 'url', 'perform-action', 'none']],
    ['person.resident', ['more-info', 'navigate', 'url', 'perform-action', 'none']],
    ['input_number.comfort', ['more-info', 'navigate', 'url', 'perform-action', 'none']],
  ])('%s offers %j and taps into more-info', async (id, options) => {
    const { el } = await mount({ type: CARD_TYPES.badge, entity: id });
    expect(actionOptions(el, 'tap_action')).toEqual(options);
    expect(shownAction(el, 'tap_action')).toBe('More info');
  });

  it('a new entity drops a choice (no longer a select) and a toggle (never toggled) action', async () => {
    const s = await mount({ type: CARD_TYPES.badge, entity: 'select.speed', hold_action: 'choice' });
    await pick(s.el, 'entity', 'light.ceiling_lights');
    expect(s.last()).toEqual({ ...base, config_version: 1 });
    const l = await mount({ ...base, double_tap_action: { action: 'toggle' } });
    await pick(l.el, 'entity', 'person.resident');
    expect(l.last()).toEqual({ type: CARD_TYPES.badge, entity: 'person.resident', config_version: 1 });
  });

  it('by keyboard: the action select is a native select in the tab order; a pick writes that key only', async () => {
    const { el, last } = await mount(base);
    const s = actionSelect(el, 'hold_action');
    expect(s.localName).toBe('select');
    expect(s.hasAttribute('tabindex')).toBe(false);
    s.focus();
    await change(el, s, 'toggle');
    expect(last()).toEqual({ ...base, hold_action: { action: 'toggle' }, config_version: 1 });
  });
});

describe('YAML equals GUI (round trips)', () => {
  it.each([
    [{ type: CARD_TYPES.badge, entity: 'light.ceiling_lights', name: 'Ceiling', icon: 'mdi:lamp', show_state: false, show_entity_picture: true, color: 'primary', tap_action: 'sheet', look: { glass: 'dark' }, config_version: 1 }],
    [{ type: CARD_TYPES.badge, entity: 'select.speed', show_name: false, tap_action: 'more-info', hold_action: { action: 'choice' }, look: { glass: 'dark' }, config_version: 1 }],
    [{ type: CARD_TYPES.badge, entity: 'person.resident', show_icon: false, color: 'accent', double_tap_action: { action: 'navigate', navigation_path: '/x' }, look: { glass: 'dark' }, config_version: 1 }],
  ])('%j survives an edit and its undo byte for byte', async (yaml) => {
    const { el, last } = await mount(yaml);
    await click(el, $$(el, 'button').find((b) => text(b) === 'Light')!);
    await click(el, $$(el, 'button').find((b) => text(b) === 'Dark')!);
    expect(JSON.stringify(last())).toBe(JSON.stringify(yaml));
    expect(JSON.stringify(badge.pruneConfig(badge.normalizeConfig(last())))).toBe(JSON.stringify(yaml));
  });
});
