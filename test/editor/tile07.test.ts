// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { editorStyles, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import '../../src/index';
import recorded from '../fixtures/configs-0.5.json';
import { CARD_TYPES, CONFIG_VERSION, TAGS } from '../../src/const';
import { LiquidHomeEditor } from '../../src/editor/base';
import type { PickerOptions } from '../../src/editor/pickers';
import * as light from '../../src/cards/light/config';
import * as cover from '../../src/cards/cover/config';
import * as fan from '../../src/cards/fan/config';
import * as media from '../../src/cards/media/config';
import * as sensor from '../../src/cards/sensor/config';
import * as device from '../../src/cards/device/config';
import * as lock from '../../src/cards/lock/config';
import * as alarm from '../../src/cards/alarm/config';
import * as tile from '../../src/cards/tile/config';
import * as badge from '../../src/cards/badge/config';
import * as room from '../../src/cards/room/config';
import { makeMediaHass } from '../cards/room/helpers';
import { effectList } from '../fixtures/lights';

/**
 * Liquid Home 0.7 tile editor (plan 2.4, H7b): the five tabs (P6-CHO-21 A), the Controls tab writing card_controls and
 * the legacy move (P6-CHO-22 A), the Row control and the huge range (GD7-5), the six action blocks with the select
 * fallbacks (P6-CHO-11 A), the data draft across tabs (GD7-16), and the migration of every 0.6 config (D-19).
 */

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;

const entity = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

/** The media hass plus a sensor, a switch, an alarm panel, numbers (one with a huge range) and a select. */
function hass(): HomeAssistant {
  const h = makeMediaHass().hass;
  const states = h.states as Record<string, HassEntity>;
  for (const s of [
    entity('sensor.outside_temperature', '14.2', { friendly_name: 'Outside', unit_of_measurement: '°C', state_class: 'measurement' }),
    entity('switch.decorative_lights', 'on', { friendly_name: 'Decorative lights' }),
    entity('alarm_control_panel.home_away', 'disarmed', { friendly_name: 'Home and away', supported_features: 3 }),
    entity('alarm_control_panel.night_only', 'disarmed', { friendly_name: 'Night only', supported_features: 4 }),
    entity('input_number.comfort', '19.5', { friendly_name: 'Comfort', min: 15, max: 25, step: 0.5, unit_of_measurement: '°C' }),
    entity('number.counter', '3', { friendly_name: 'Counter', min: 0, max: 9223372036854775807, step: 1 }),
    entity('number.edge', '0', { friendly_name: 'Edge', min: 0, max: 10000, step: 1 }),
    entity('select.speed', 'low', { friendly_name: 'Speed', options: ['low', 'medium', 'high'] }),
    entity('input_select.scene', 'day', { friendly_name: 'Scene', options: ['day', 'night'] }),
    effectList() as unknown as HassEntity,
  ])
    states[s.entity_id] = s;
  return { ...h, callWS: async <T,>() => [] as T } as HomeAssistant;
}

const mounted: AnyEl[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

async function mount(config: Cfg, h: HomeAssistant = hass()) {
  const el = document.createElement(TAGS.tileEditor) as AnyEl;
  const fired: Cfg[] = [];
  el.addEventListener('config-changed', (e) => fired.push((e as CustomEvent).detail.config));
  el.hass = h;
  el.setConfig(config);
  document.body.append(el);
  mounted.push(el);
  await settle(el);
  return { el, fired, last: () => fired[fired.length - 1] };
}

const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (n: Element) => n.textContent!.replace(/\s+/g, ' ').trim();
const tabs = (el: AnyEl) => $$(el, '[role="tab"]').map(text);
const button = (el: AnyEl, label: string) => {
  const b = $$(el, 'button').find((x) => text(x) === label || x.getAttribute('aria-label') === label);
  if (!b) throw new Error(`no button "${label}": ${$$(el, 'button').map(text).join(' | ')}`);
  return b as HTMLButtonElement;
};
const group = (el: AnyEl, label: string) => $$(el, `[aria-label="${label}"] button`);
const pressed = (el: AnyEl, label: string) => group(el, label).filter((b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true').map(text);
const switchFor = (el: AnyEl, label: string) => $$(el, 'button[role="switch"]').find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined;
const moved = (el: AnyEl) => $$(el, '.body > .hint[role="status"]').map(text);
async function settle(el: AnyEl) {
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;
    for (const b of el.shadowRoot?.querySelectorAll('liquid-home-action-editor') ?? []) await (b as AnyEl).updateComplete;
  }
}
async function click(el: AnyEl, b: HTMLElement) {
  b.click();
  await settle(el);
}
async function tab(el: AnyEl, name: string) {
  await click(el, $$(el, '[role="tab"]').find((t) => text(t) === name)!);
}
async function change(el: AnyEl, f: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string, type = 'change') {
  f.value = value;
  f.dispatchEvent(new Event(type));
  await settle(el);
}
const selectOf = (el: AnyEl, label: string) => $$(el, 'select').find((s) => s.getAttribute('aria-label') === label) as HTMLSelectElement;

/** Every `_picker` call (entity and icon fields), so a test can pick through the picker's onChange. */
const pickerLog: { el: object; kind: string; value?: string; o: PickerOptions }[] = [];
const basePicker = (LiquidHomeEditor.prototype as unknown as Record<string, (...a: unknown[]) => unknown>)._picker;
vi.spyOn(LiquidHomeEditor.prototype as unknown as Record<string, (...a: unknown[]) => unknown>, '_picker').mockImplementation(function (this: object, ...a: unknown[]) {
  pickerLog.push({ el: this, kind: a[0] as string, value: a[1] as string | undefined, o: a[2] as PickerOptions });
  return basePicker.apply(this, a);
});
const pickerOf = (el: AnyEl, kind: string) => [...pickerLog].reverse().find((p) => p.el === el && p.kind === kind)!;
async function pickEntity(el: AnyEl, id: string) {
  pickerOf(el, 'entity').o.onChange(id);
  await settle(el);
}

/** The core action block of `key` and its parts. */
const block = (el: AnyEl, key: string) => el.shadowRoot!.querySelector(`liquid-home-action-editor[data-key="${key}"]`) as AnyEl | null;
const keys = (el: AnyEl) => $$(el, 'liquid-home-action-editor').map((b) => b.getAttribute('data-key'));
const q = <T extends Element = HTMLInputElement>(el: AnyEl, key: string, sel: string) => block(el, key)!.shadowRoot!.querySelector(sel) as T;
const actionOptions = (el: AnyEl, key: string) => [...q<HTMLSelectElement>(el, key, 'select[name="action"]').options].map((o) => o.value);
const shownAction = (el: AnyEl, key: string) => {
  const s = q<HTMLSelectElement>(el, key, 'select[name="action"]');
  return text([...s.options].find((o) => o.hasAttribute('selected')) ?? s.selectedOptions[0]);
};
async function pickAction(el: AnyEl, key: string, value: string) {
  await change(el, q<HTMLSelectElement>(el, key, 'select[name="action"]'), value);
}

const base = { type: CARD_TYPES.tile, entity: 'light.ceiling_lights' };

describe('tabs (P6-CHO-21 A)', () => {
  it.each([
    ['light.ceiling_lights', ['Setup', 'Display', 'Controls', 'Actions', 'Look']],
    ['fan.lh_fixture_ten', ['Setup', 'Display', 'Controls', 'Actions', 'Look']],
    ['media_player.kitchen', ['Setup', 'Display', 'Controls', 'Actions', 'Look']],
    ['alarm_control_panel.home_away', ['Setup', 'Display', 'Controls', 'Actions', 'Look']],
    ['cover.hall_window', ['Setup', 'Display', 'Actions', 'Look']],
    ['sensor.outside_temperature', ['Setup', 'Display', 'Actions', 'Look']],
    ['switch.decorative_lights', ['Setup', 'Display', 'Actions', 'Look']],
    ['input_number.comfort', ['Setup', 'Display', 'Actions', 'Look']],
    ['number.counter', ['Setup', 'Display', 'Actions', 'Look']],
    ['select.speed', ['Setup', 'Display', 'Actions', 'Look']],
    ['input_select.scene', ['Setup', 'Display', 'Actions', 'Look']],
  ])('%s has the tabs %j', async (id, expected) => {
    const { el, fired } = await mount({ type: CARD_TYPES.tile, entity: id });
    expect(tabs(el)).toEqual(expected);
    expect(fired).toEqual([]);
  });

  it('each field sits on its tab: Setup (entity, name, icon, icon type, size), Display (info, Row control), Look (look, write hold)', async () => {
    const { el } = await mount(base);
    expect(pickerOf(el, 'entity')).toBeDefined();
    expect(pickerOf(el, 'icon')).toBeDefined();
    expect(selectOf(el, 'Icon type')).toBeDefined();
    expect(group(el, 'Size').map(text)).toEqual(['Compact', 'Default']);
    expect(selectOf(el, 'Primary info')).toBeUndefined();
    await tab(el, 'Display');
    expect(selectOf(el, 'Primary info')).toBeDefined();
    expect(group(el, 'Row control').map(text)).toEqual(['Steps', 'Slider', 'None']);
    expect(group(el, 'Size')).toHaveLength(0);
    await tab(el, 'Look');
    expect(button(el, 'Dark')).toBeDefined();
    expect($$(el, '.lbl').some((l) => text(l).startsWith('Show sent value for'))).toBe(true);
    // Number and select tiles have no write hold in 0.7.
    for (const id of ['number.counter', 'select.speed']) {
      const other = (await mount({ type: CARD_TYPES.tile, entity: id })).el;
      await tab(other, 'Look');
      expect($$(other, '.lbl').some((l) => text(l).startsWith('Show sent value for')), id).toBe(false);
    }
  });

  it('the tab buttons are native buttons in the tab order (mouse and keyboard alike), the open one marked', async () => {
    const { el } = await mount(base);
    for (const t of $$(el, '[role="tab"]')) {
      expect(t.localName).toBe('button');
      expect(t.hasAttribute('tabindex')).toBe(false);
    }
    await tab(el, 'Actions');
    expect($$(el, '[role="tab"][aria-selected="true"]').map(text)).toEqual(['Actions']);
  });

  it('a new entity without a Controls tab while it is open goes back to Setup', async () => {
    const { el } = await mount(base);
    await tab(el, 'Controls');
    await pickEntity(el, 'cover.hall_window');
    expect($$(el, '[role="tab"][aria-selected="true"]').map(text)).toEqual(['Setup']);
  });
});

describe('the tab row: labels never truncate, the row scrolls (round 2)', () => {
  const css = () => (editorStyles as unknown as { cssText: string }).cssText;

  it('the tab buttons keep their width and the row scrolls sideways; the focus ring sits inside the button (core editorStyles, C1x-3)', () => {
    // The tile keeps exactly core's sheet (the uniformity guard in editors.test.ts); the rules come from core dev.6.
    expect((customElements.get(TAGS.tileEditor) as unknown as { styles: unknown }).styles).toBe(editorStyles);
    expect(css()).toMatch(/\.tabs\s*\{[^}]*overflow-x:\s*auto/);
    expect(css()).toMatch(/\.tabs button\s*\{[^}]*flex:\s*0 0 auto/);
    expect(css()).toMatch(/\.tabs button:focus-visible\s*\{[^}]*outline-offset:\s*-2px/);
  });

  /** A 300 px tab row whose tabs are 80 px wide each, scrolled by the row's scrollLeft. */
  function layout(el: AnyEl) {
    return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const row = el.shadowRoot!.querySelector('.tabs') as HTMLElement;
      if (this === row) return { left: 0, right: 300, top: 0, bottom: 44, width: 300, height: 44 } as DOMRect;
      const i = [...row.querySelectorAll('[role="tab"]')].indexOf(this);
      const left = i * 84 - row.scrollLeft;
      return { left, right: left + 80, top: 0, bottom: 44, width: 80, height: 44 } as DOMRect;
    });
  }

  it('the open tab is scrolled into view on a tab change and on keyboard focus, only sideways', async () => {
    const { el } = await mount(base);
    const spy = layout(el);
    const row = el.shadowRoot!.querySelector('.tabs') as HTMLElement;
    const page = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    await tab(el, 'Look');
    // Look is the fifth tab: 4 * 84 + 80 = 416, so the row scrolls by 116.
    expect(row.scrollLeft).toBe(116);
    await tab(el, 'Setup');
    expect(row.scrollLeft).toBe(0);
    // Keyboard: Tab moves the focus to a tab out of view; the row follows the focus.
    $$(el, '[role="tab"]')[3].focus();
    await settle(el);
    expect(row.scrollLeft).toBe(4 * 84 - 300 + 80 - 84);
    expect(page).not.toHaveBeenCalled();
    spy.mockRestore();
    page.mockRestore();
  });

  it('HA handing back the saved config does not move the row; a later tab change does', async () => {
    const { el } = await mount(base);
    const spy = layout(el);
    await tab(el, 'Actions');
    const row = el.shadowRoot!.querySelector('.tabs') as HTMLElement;
    row.scrollLeft = 0;
    el.setConfig({ ...base, name: 'Ceiling' });
    await settle(el);
    expect(row.scrollLeft).toBe(0);
    await tab(el, 'Actions');
    expect(row.scrollLeft).toBe(0);
    await tab(el, 'Look');
    expect(row.scrollLeft).toBe(116);
    spy.mockRestore();
  });
});

describe('Controls tab: card_controls (P6-CHO-21 A, P6-CHO-22 A)', () => {
  it('light: the mode chips (P6-TOK-13) and the Effects switch write card_controls; all modes on writes nothing', async () => {
    const base = { type: CARD_TYPES.tile, entity: 'light.bed_light' };
    const { el, last } = await mount(base);
    await tab(el, 'Controls');
    const chips = () => $$(el, '.chips[aria-label="Modes on the card"] button.chip');
    expect(chips().map(text)).toEqual(['Brightness', 'White', 'Colour']);
    expect(chips().every((c) => c.getAttribute('aria-pressed') === 'true' && c.querySelector('svg'))).toBe(true);
    await click(el, chips()[2]);
    expect(last()).toEqual({ ...base, card_controls: { modes: ['brightness', 'white'] }, config_version: 1 });
    expect(chips()[2].getAttribute('aria-pressed')).toBe('false');
    await click(el, switchFor(el, 'Effects')!);
    expect(last()).toEqual({ ...base, card_controls: { modes: ['brightness', 'white'], effects: false }, config_version: 1 });
    await click(el, chips()[2]);
    await click(el, switchFor(el, 'Effects')!);
    expect(last()).toEqual({ ...base, config_version: 1 });
    expect('controls' in last()).toBe(false);
  });

  it('light: the last mode cannot be switched off', async () => {
    const { el, last } = await mount({ ...base, card_controls: { modes: ['white'] } });
    await tab(el, 'Controls');
    await click(el, $$(el, '.chips button.chip').find((c) => text(c) === 'White')!);
    expect(last()).toBeUndefined();
  });

  it('light and alarm: the last selected mode chip is disabled, the others are not (BH-E 4)', async () => {
    const l = await mount({ ...base, card_controls: { modes: ['white'] } });
    await tab(l.el, 'Controls');
    const lightChips = $$(l.el, '.chips[aria-label="Modes on the card"] button.chip');
    expect(lightChips.map((c) => [text(c), (c as HTMLButtonElement).disabled])).toEqual([
      ['Brightness', false],
      ['White', true],
      ['Colour', false],
    ]);
    const id = 'alarm_control_panel.home_away';
    const a = await mount({ type: CARD_TYPES.tile, entity: id, modes: ['armed_away'] });
    await tab(a.el, 'Controls');
    const alarmChips = $$(a.el, '.chips[aria-label="Modes"] button.chip');
    expect(alarmChips.map((c) => [text(c), (c as HTMLButtonElement).disabled])).toEqual([
      ['Home', false],
      ['Away', true],
    ]);
  });

  it('fan: the Presets switch; media player: Sources and Sound modes', async () => {
    const f = await mount({ type: CARD_TYPES.tile, entity: 'fan.lh_fixture_ten' });
    await tab(f.el, 'Controls');
    await click(f.el, switchFor(f.el, 'Presets')!);
    expect(f.last()).toEqual({ type: CARD_TYPES.tile, entity: 'fan.lh_fixture_ten', card_controls: { presets: false }, config_version: 1 });
    // A TV with sources but no sound modes: Sound modes is off and disabled (not supported); a click writes nothing.
    const tv = { type: CARD_TYPES.tile, entity: 'media_player.lh_fixture_tv_sources' };
    const m = await mount(tv);
    await tab(m.el, 'Controls');
    expect(switchFor(m.el, 'Sound modes')!.disabled).toBe(true);
    await click(m.el, switchFor(m.el, 'Sources')!);
    expect(m.last()).toEqual({ ...tv, card_controls: { sources: false }, config_version: 1 });
    await click(m.el, switchFor(m.el, 'Sources')!);
    expect(m.last()).toEqual({ ...tv, config_version: 1 });
    const k = await mount({ type: CARD_TYPES.tile, entity: 'media_player.kitchen' });
    await tab(k.el, 'Controls');
    await click(k.el, switchFor(k.el, 'Sound modes')!);
    expect(k.last()).toEqual({ type: CARD_TYPES.tile, entity: 'media_player.kitchen', card_controls: { sound_modes: false }, config_version: 1 });
  });

  it('alarm panel: mode chips over the supported modes write the top-level modes, not card_controls', async () => {
    const id = 'alarm_control_panel.home_away';
    const { el, last } = await mount({ type: CARD_TYPES.tile, entity: id });
    await tab(el, 'Controls');
    const chips = () => $$(el, '.chips[aria-label="Modes"] button.chip');
    expect(chips().map(text)).toEqual(['Home', 'Away']);
    await click(el, chips()[0]);
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: id, modes: ['armed_away'], config_version: 1 });
    await click(el, chips()[0]);
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: id, config_version: 1 });
  });

  it('a legacy object controls is read on the Controls tab; nothing is written on open', async () => {
    const { el, fired } = await mount({ ...base, controls: { modes: ['white', 'colour'], effects: false } });
    expect(fired).toEqual([]);
    expect(moved(el)).toEqual([]);
    await tab(el, 'Controls');
    expect(pressed(el, 'Modes on the card')).toEqual(['White', 'Colour']);
    expect(switchFor(el, 'Effects')!.getAttribute('aria-checked')).toBe('false');
    expect(fired).toEqual([]);
  });

  it.each([
    ['Setup (name)', async (el: AnyEl) => change(el, $$(el, 'label.field input')[0] as HTMLInputElement, 'Ceiling'), { name: 'Ceiling' }],
    ['Display (Row control)', async (el: AnyEl) => (await tab(el, 'Display'), click(el, button(el, 'Slider'))), { controls: 'slider' }],
    ['Actions (Hold)', async (el: AnyEl) => (await tab(el, 'Actions'), pickAction(el, 'hold_action', 'toggle')), { hold_action: { action: 'toggle' } }],
    ['Look (glass)', async (el: AnyEl) => (await tab(el, 'Look'), click(el, button(el, 'Dark'))), { look: { glass: 'dark' } }],
  ])('the first write on %s moves the object controls to card_controls before the edit, with "Moved from controls"', async (_name, act, edit) => {
    const legacy = { modes: ['white', 'colour'], effects: false };
    const { el, last, fired } = await mount({ ...base, controls: legacy, config_version: 1 });
    await act(el);
    expect(fired).toHaveLength(1);
    expect(last()).toEqual({ ...base, card_controls: legacy, ...edit, config_version: 1 });
    expect(typeof last().controls === 'object').toBe(false);
    expect(moved(el)).toEqual(['Moved from controls']);
    // The line stays on every tab and after HA hands the saved config back (setConfig).
    el.setConfig(last());
    await settle(el);
    for (const t of tabs(el)) {
      await tab(el, t);
      expect(moved(el), t).toEqual(['Moved from controls']);
    }
  });

  it('both keys: card_controls wins; the object is dropped (not moved) on the first write, so no "Moved" line (RH7b)', async () => {
    const { el, last } = await mount({ ...base, controls: { modes: ['white'] }, card_controls: { modes: ['brightness'], effects: false } });
    await tab(el, 'Controls');
    expect(pressed(el, 'Modes on the card')).toEqual(['Brightness']);
    await tab(el, 'Display');
    await click(el, button(el, 'None'));
    expect(last()).toEqual({ ...base, card_controls: { modes: ['brightness'], effects: false }, controls: 'none', config_version: 1 });
    expect(moved(el)).toEqual([]);
    for (const t of tabs(el)) {
      await tab(el, t);
      expect(moved(el), t).toEqual([]);
    }
  });

  it('picking the selected value again writes nothing and leaves the legacy controls unmoved, without the line (RH7b)', async () => {
    const yaml = { ...base, controls: { modes: ['white'], effects: false }, config_version: 1 };
    const { el, fired } = await mount(yaml);
    await tab(el, 'Look');
    await click(el, button(el, 'Auto'));
    await tab(el, 'Setup');
    await change(el, selectOf(el, 'Icon type'), selectOf(el, 'Icon type').value);
    expect(fired).toEqual([]);
    expect(moved(el)).toEqual([]);
    // The first changing write still moves it.
    await click(el, button(el, 'Compact'));
    expect(fired).toHaveLength(1);
    expect(fired[0]).toEqual({ ...base, card_controls: { modes: ['white'], effects: false }, size: 'compact', config_version: 1 });
    expect(moved(el)).toEqual(['Moved from controls']);
  });

  it('a string controls and card_controls live side by side; the Row control never touches card_controls', async () => {
    const yaml = { ...base, controls: 'slider', card_controls: { modes: ['white'], effects: false }, config_version: 1 };
    const { el, last } = await mount(yaml);
    await tab(el, 'Display');
    expect(pressed(el, 'Row control')).toEqual(['Slider']);
    await click(el, button(el, 'Steps'));
    expect(last()).toEqual({ ...yaml, controls: 'steps' });
    expect(moved(el)).toEqual([]);
    expect(last().config_version).toBe(CONFIG_VERSION);
  });

  it('RH5: a new entity of another kind drops card_controls (and the alarm modes)', async () => {
    const { el, last } = await mount({ ...base, card_controls: { effects: false } });
    await pickEntity(el, 'fan.lh_fixture_ten');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'fan.lh_fixture_ten', config_version: 1 });
    const a = await mount({ type: CARD_TYPES.tile, entity: 'alarm_control_panel.home_away', modes: ['armed_away'] });
    await pickEntity(a.el, 'light.ceiling_lights');
    expect(a.last()).toEqual({ ...base, config_version: 1 });
  });
});

describe('Row control (P6-CHO-22 A) and the huge range (GD7-5)', () => {
  it('a number tile offers Steps, Slider and None; a range over 10,000 steps hides Slider with the hint', async () => {
    const small = await mount({ type: CARD_TYPES.tile, entity: 'input_number.comfort' });
    await tab(small.el, 'Display');
    expect(group(small.el, 'Row control').map(text)).toEqual(['Steps', 'Slider', 'None']);
    await click(small.el, button(small.el, 'Slider'));
    expect(small.last()).toEqual({ type: CARD_TYPES.tile, entity: 'input_number.comfort', controls: 'slider', config_version: 1 });
    // Exactly 10,000 steps is not huge.
    const edge = await mount({ type: CARD_TYPES.tile, entity: 'number.edge' });
    await tab(edge.el, 'Display');
    expect(group(edge.el, 'Row control').map(text)).toContain('Slider');
    const huge = await mount({ type: CARD_TYPES.tile, entity: 'number.counter', controls: 'slider' });
    await tab(huge.el, 'Display');
    expect(group(huge.el, 'Row control').map(text)).toEqual(['Steps', 'None']);
    expect(text(huge.el.shadowRoot!.querySelector('.body')!)).toContain('The range is too large for a slider, so the tile keeps the steps.');
    expect(huge.fired).toEqual([]);
  });

  it('a compact number without controls shows Steps (the number model default) and writes nothing on open', async () => {
    for (const id of ['number.edge', 'input_number.comfort']) {
      const { el, fired } = await mount({ type: CARD_TYPES.tile, entity: id, size: 'compact' });
      await tab(el, 'Display');
      expect(pressed(el, 'Row control')).toEqual(['Steps']);
      expect(fired).toEqual([]);
    }
  });

  it('a huge range with controls: slider shows Steps pressed', async () => {
    const { el, fired } = await mount({ type: CARD_TYPES.tile, entity: 'number.counter', controls: 'slider', size: 'compact' });
    await tab(el, 'Display');
    expect(pressed(el, 'Row control')).toEqual(['Steps']);
    expect(fired).toEqual([]);
  });

  it('a compact light without controls still shows None', async () => {
    const { el } = await mount({ ...base, size: 'compact' });
    await tab(el, 'Display');
    expect(pressed(el, 'Row control')).toEqual(['None']);
  });

  it('BH-E 3: an alarm to alarm entity change drops the modes', async () => {
    const { el, last } = await mount({ type: CARD_TYPES.tile, entity: 'alarm_control_panel.home_away', modes: ['armed_home'] });
    await pickEntity(el, 'alarm_control_panel.night_only');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'alarm_control_panel.night_only', config_version: 1 });
  });

  it('a select tile has the info lines only on Display', async () => {
    const { el } = await mount({ type: CARD_TYPES.tile, entity: 'select.speed' });
    await tab(el, 'Display');
    expect(group(el, 'Row control')).toHaveLength(0);
    expect(selectOf(el, 'Primary info')).toBeDefined();
    expect(selectOf(el, 'Secondary info')).toBeDefined();
  });
});

describe('the six action blocks (P6-CHO-21 A, plan 2.4)', () => {
  it('Icon hold and Icon double tap are blocks with the sensor and icon_type: none guard', async () => {
    const { el, last } = await mount(base);
    expect(keys(el)).toEqual(['tap_action', 'icon_tap_action', 'icon_hold_action', 'icon_double_tap_action', 'hold_action', 'double_tap_action']);
    await pickAction(el, 'icon_hold_action', 'navigate');
    expect(last().icon_hold_action).toEqual({ action: 'navigate' });
    await pickAction(el, 'icon_double_tap_action', 'more-info');
    expect(last().icon_double_tap_action).toBe('more-info');
    await pickAction(el, 'icon_double_tap_action', 'none');
    expect('icon_double_tap_action' in last()).toBe(false);
    for (const cfg of [{ ...base, icon_type: 'none' }, { type: CARD_TYPES.tile, entity: 'sensor.outside_temperature' }]) {
      const other = (await mount(cfg)).el;
      expect(keys(other)).toEqual(['tap_action', 'hold_action', 'double_tap_action']);
    }
  });

  it('_dropForeign deletes the three icon actions when the entity becomes a sensor', async () => {
    const { el, last } = await mount({ ...base, icon_tap_action: 'more-info', icon_hold_action: { action: 'url', url_path: 'https://example.org' }, icon_double_tap_action: 'none' });
    await pickEntity(el, 'sensor.outside_temperature');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'sensor.outside_temperature', config_version: 1 });
  });

  it('a select tile: choice is offered and is the tap fallback; hold falls back to more-info (H5b); icon tap none', async () => {
    const sel = { type: CARD_TYPES.tile, entity: 'select.speed' };
    const { el, last, fired } = await mount(sel);
    expect(fired).toEqual([]);
    expect(actionOptions(el, 'tap_action')).toEqual(['choice', 'more-info', 'navigate', 'url', 'perform-action', 'none']);
    expect(shownAction(el, 'tap_action')).toBe('Choice list');
    expect(shownAction(el, 'hold_action')).toBe('More info');
    expect(shownAction(el, 'icon_tap_action')).toBe('Nothing');
    await pickAction(el, 'tap_action', 'more-info');
    expect(last()).toEqual({ ...sel, tap_action: 'more-info', config_version: 1 });
    await pickAction(el, 'tap_action', 'choice');
    expect(last()).toEqual({ ...sel, config_version: 1 });
    await pickAction(el, 'hold_action', 'none');
    expect(last()).toEqual({ ...sel, hold_action: 'none', config_version: 1 });
    await pickAction(el, 'hold_action', 'more-info');
    expect(last()).toEqual({ ...sel, config_version: 1 });
    // input_select reads the same.
    const inp = (await mount({ type: CARD_TYPES.tile, entity: 'input_select.scene' })).el;
    expect(shownAction(inp, 'tap_action')).toBe('Choice list');
  });

  it('choice is offered for select and input_select only; every other domain keeps its tap fallback', async () => {
    for (const [id, fallback] of [
      ['light.ceiling_lights', 'Open card'],
      ['switch.decorative_lights', 'More info'],
      ['input_number.comfort', 'More info'],
      ['number.counter', 'More info'],
      ['sensor.outside_temperature', 'Open card'],
    ] as const) {
      const { el } = await mount({ type: CARD_TYPES.tile, entity: id });
      expect(actionOptions(el, 'tap_action'), id).not.toContain('choice');
      expect(shownAction(el, 'tap_action'), id).toBe(fallback);
    }
    // A number is never toggled.
    const n = (await mount({ type: CARD_TYPES.tile, entity: 'input_number.comfort' })).el;
    expect(actionOptions(n, 'tap_action')).not.toContain('toggle');
    expect(shownAction(n, 'icon_tap_action')).toBe('Nothing');
  });

  it('a choice action goes when the entity is no longer a select', async () => {
    const { el, last } = await mount({ type: CARD_TYPES.tile, entity: 'select.speed', double_tap_action: { action: 'choice' } });
    await pickEntity(el, 'switch.decorative_lights');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'switch.decorative_lights', size: 'compact', config_version: 1 });
  });

  it('GD7-16: the action blocks stay mounted on a tab switch, so an invalid data draft survives while other tabs keep writing', async () => {
    const yaml = { ...base, hold_action: { action: 'perform-action', perform_action: 'light.turn_on', data: { brightness_pct: 50 } } };
    const { el, last, fired } = await mount(yaml);
    await tab(el, 'Actions');
    const area = () => q<HTMLTextAreaElement>(el, 'hold_action', 'textarea[name="data"]');
    await change(el, area(), 'brightness_pct: 100\n  bad: [', 'input');
    const n = fired.length;
    expect(q(el, 'hold_action', '.vline[role="alert"]')).not.toBeNull();
    await tab(el, 'Display');
    // The blocks are hidden, not removed.
    expect(block(el, 'hold_action')!.isConnected).toBe(true);
    expect((el.shadowRoot!.querySelector('[data-tab="actions"]') as HTMLElement).style.display).toBe('none');
    await change(el, selectOf(el, 'Secondary info'), 'state');
    expect(fired.length).toBe(n + 1);
    // The invalid data is not written: the last valid data stays.
    expect(last()).toEqual({ ...yaml, secondary_info: 'state', config_version: 1 });
    await tab(el, 'Actions');
    expect(area().value).toBe('brightness_pct: 100\n  bad: [');
    expect(q(el, 'hold_action', '.vline[role="alert"]')).not.toBeNull();
    await change(el, area(), 'brightness_pct: 100', 'input');
    expect(last().hold_action.data).toEqual({ brightness_pct: 100 });
  });
});

describe('the action blocks are keyed by their action key (RH7b)', () => {
  it('icon_type none removes the icon blocks without shifting the others: an open Hold data draft stays', async () => {
    const yaml = { ...base, hold_action: { action: 'perform-action', perform_action: 'light.turn_on', data: { brightness_pct: 50 } } };
    const { el, last } = await mount(yaml);
    await tab(el, 'Actions');
    const hold = block(el, 'hold_action')!;
    const area = () => q<HTMLTextAreaElement>(el, 'hold_action', 'textarea[name="data"]');
    await change(el, area(), 'brightness_pct: 100\n  bad: [', 'input');
    await tab(el, 'Setup');
    await change(el, selectOf(el, 'Icon type'), 'none');
    expect(last().icon_type).toBe('none');
    expect(keys(el)).toEqual(['tap_action', 'hold_action', 'double_tap_action']);
    // The same element, with its draft and its line.
    expect(block(el, 'hold_action')).toBe(hold);
    await tab(el, 'Actions');
    expect(area().value).toBe('brightness_pct: 100\n  bad: [');
    expect(q(el, 'hold_action', '.vline[role="alert"]')).not.toBeNull();
    expect(last().hold_action.data).toEqual({ brightness_pct: 50 });
  });
});

describe('YAML equals GUI (round trips)', () => {
  it.each([
    [{ type: CARD_TYPES.tile, entity: 'input_number.comfort', name: 'Comfort', size: 'compact', controls: 'slider', icon: 'thermometer', look: { glass: 'dark' }, config_version: 1 }],
    [{ type: CARD_TYPES.tile, entity: 'select.speed', name: 'Speed', tap_action: 'more-info', hold_action: 'none', look: { glass: 'dark' }, config_version: 1 }],
    [{ type: CARD_TYPES.tile, entity: 'light.ceiling_lights', controls: 'none', write_hold: 0, look: { glass: 'dark' }, config_version: 1, card_controls: { effects: false, modes: ['white'] } }],
    [{ type: CARD_TYPES.tile, entity: 'fan.lh_fixture_ten', icon_hold_action: { action: 'navigate', navigation_path: '/x', navigation_replace: true }, look: { glass: 'dark' }, config_version: 1, card_controls: { presets: false } }],
    [{ type: CARD_TYPES.tile, entity: 'alarm_control_panel.home_away', modes: ['armed_away'], icon_double_tap_action: { action: 'more-info', entity: 'light.ceiling_lights' }, look: { glass: 'dark' }, config_version: 1 }],
  ])('%j survives an edit and its undo byte for byte', async (yaml) => {
    const { el, last } = await mount(yaml);
    await tab(el, 'Look');
    await click(el, button(el, 'Light'));
    await click(el, button(el, 'Dark'));
    expect(JSON.stringify(last())).toBe(JSON.stringify(yaml));
    // What the GUI saved normalises back to itself.
    expect(JSON.stringify(tile.pruneConfig(tile.normalizeConfig(last())))).toBe(JSON.stringify(yaml));
  });
});

describe('migration: every 0.6 config normalises unchanged (D-19, config_version stays 1)', () => {
  type Card = { normalizeConfig(raw: Cfg): Cfg; pruneConfig(c: never): Cfg };
  const CARDS: Record<string, Card> = { light, cover, fan, media, sensor, device, lock, alarm, tile, badge, room } as unknown as Record<string, Card>;
  /** Configs as the 0.6 editors save them: the 0.5 corpus as 0.5.0 pruned it, plus every option 0.6 added. */
  const V06: [string, Cfg][] = [
    ...Object.entries(recorded.cards).flatMap(([card, list]) => (list as { pruned: Cfg }[]).map((r) => [card, r.pruned] as [string, Cfg])),
    ['tile', { type: CARD_TYPES.tile, entity: 'light.kitchen', size: 'compact', controls: 'slider', icon: 'mdi:ceiling-light', icon_type: 'entity-picture', primary_info: 'name', secondary_info: 'last-changed', config_version: 1 }],
    ['tile', { type: CARD_TYPES.tile, entity: 'light.kitchen', controls: { modes: ['white'], effects: false }, write_hold: 30, config_version: 1 }],
    [
      'tile',
      {
        type: CARD_TYPES.tile,
        entity: 'light.kitchen',
        tap_action: 'more-info',
        icon_tap_action: { action: 'toggle' },
        hold_action: { action: 'perform-action', perform_action: 'light.turn_on', data: { brightness_pct: 100 }, confirmation: { text: 'Sure?' } },
        double_tap_action: { action: 'navigate', navigation_path: '/lovelace/lights' },
        icon_hold_action: { action: 'url', url_path: 'https://example.org' },
        icon_double_tap_action: 'none',
        config_version: 1,
      },
    ],
    ['tile', { type: CARD_TYPES.tile, entity: 'sensor.outside', show_sparkline: false, hours_to_show: 12, thresholds: [{ above: 25, colour: 'alert' }], config_version: 1 }],
    ['tile', { type: CARD_TYPES.tile, entity: 'switch.decorative', size: 'compact', config_version: 1 }],
    ['tile', { type: CARD_TYPES.tile, entity: 'lock.front', icon_tap_action: 'none', config_version: 1 }],
    ['tile', { type: CARD_TYPES.tile, entity: 'alarm_control_panel.house', modes: ['armed_away'], config_version: 1 }],
    ['tile', { type: CARD_TYPES.tile, entity: 'media_player.lounge', secondary_info: 'artist', controls: { sources: false }, config_version: 1 }],
    ['badge', { type: CARD_TYPES.badge, entity: 'light.kitchen', name: 'K', icon_only: true, tap_action: 'sheet', hold_action: { action: 'toggle' }, config_version: 1 }],
    ['badge', { type: CARD_TYPES.badge, entity: 'sensor.battery', thresholds: [{ below: 20, colour: 'alert' }], double_tap_action: 'more-info', config_version: 1 }],
    ['badge', { type: CARD_TYPES.badge, entity: 'lock.front', tap_action: 'none', look: { glass: 'light' }, config_version: 1 }],
    ['room', { type: CARD_TYPES.room, source: 'area', area: 'living_room', domains: ['light', 'cover'], show_sensors: false, config_version: 1 }],
    ['room', { type: CARD_TYPES.room, source: 'list', entities: ['light.a', { entity: 'fan.b', name: 'Fan' }], domains: ['light', 'fan'], config_version: 1 }],
    ['lock', { type: CARD_TYPES.lock, entity: 'lock.front', name: 'Front', look: { motion: 'subtle' }, config_version: 1 }],
    ['alarm', { type: CARD_TYPES.alarm, entity: 'alarm_control_panel.house', modes: ['armed_home', 'armed_away'], config_version: 1 }],
    ['device', { type: CARD_TYPES.device, device: 'abc', show_diagnostic: false, show_hidden: true, config_version: 1 }],
    ['media', { type: CARD_TYPES.media, entity: 'media_player.lounge', controls: { sound_modes: false }, write_hold: 60, config_version: 1 }],
  ];

  const RECORDED = new Set(V06.slice(0, Object.values(recorded.cards).flat().length).map(([, c]) => c));
  /**
   * Every value comes back unchanged; the recorded saves byte for byte. A hand-written key order may come back in the
   * pruner's order (as 0.6 wrote it on the first save), which is then a fixed point.
   */
  it.each(V06)('%s %j: pruneConfig(normalizeConfig()) gives it back unchanged', (card, cfg) => {
    const c = CARDS[card];
    const pass = (x: Cfg) => c.pruneConfig(c.normalizeConfig(structuredClone(x)) as never);
    const out = pass(cfg);
    expect(out).toEqual(cfg);
    if (RECORDED.has(cfg)) expect(JSON.stringify(out)).toBe(JSON.stringify(cfg));
    expect(JSON.stringify(pass(out))).toBe(JSON.stringify(out));
    expect(out.config_version).toBe(1);
  });

  const EDITORS: Record<string, string> = {
    light: TAGS.lightEditor,
    cover: TAGS.coverEditor,
    fan: TAGS.fanEditor,
    media: TAGS.mediaEditor,
    sensor: TAGS.sensorEditor,
    device: TAGS.deviceEditor,
    lock: TAGS.lockEditor,
    alarm: TAGS.alarmEditor,
    tile: TAGS.tileEditor,
    badge: TAGS.badgeEditor,
    room: TAGS.roomEditor,
  };
  it.each(V06)('%s %j: its editor writes nothing on open', async (card, cfg) => {
    const el = document.createElement(EDITORS[card]) as AnyEl;
    const fired: unknown[] = [];
    el.addEventListener('config-changed', (e) => fired.push(e));
    el.hass = hass();
    el.setConfig(structuredClone(cfg));
    document.body.append(el);
    mounted.push(el);
    await settle(el);
    expect(fired).toEqual([]);
  });
});
