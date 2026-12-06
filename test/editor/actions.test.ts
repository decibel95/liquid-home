// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import '../../src/index';
import { CARD_TYPES, TAGS } from '../../src/const';
import { writeAction } from '@decibel95/liquid-core';
import { LiquidHomeEditor } from '../../src/editor/base';
import type { PickerOptions } from '../../src/editor/pickers';
import { normalizeConfig as normalizeTile, pruneConfig as pruneTile } from '../../src/cards/tile/config';
import { makeMediaHass } from '../cards/room/helpers';

/**
 * The 0.6 editors (plan 2.11, P5-CHO-35, D-28, GD17): every tile option of plan section 4, the action editors of the
 * tile and the badge, and the lock and alarm card editors, driven the way a user does (selects, inputs, switches).
 */

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;

const entity = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

/** The media hass (lights, covers, fans, media players) plus a sensor, a switch, a script, two locks and two alarm panels. */
function hass(users = [{ id: 'u-admin', name: 'Admin' }, { id: 'u-guest', name: 'Guest' }, { id: 'u-system', name: 'Supervisor', system_generated: true }]): HomeAssistant {
  const h = makeMediaHass().hass;
  const states = h.states as Record<string, HassEntity>;
  for (const s of [
    entity('sensor.outside_temperature', '14.2', { friendly_name: 'Outside', unit_of_measurement: '°C', state_class: 'measurement' }),
    entity('switch.decorative_lights', 'on', { friendly_name: 'Decorative lights' }),
    entity('script.goodnight', 'off', { friendly_name: 'Goodnight' }),
    entity('lock.front_door', 'locked', { friendly_name: 'Front Door' }),
    entity('lock.kitchen_door', 'unlocked', { friendly_name: 'Kitchen Door' }),
    entity('alarm_control_panel.security', 'disarmed', { friendly_name: 'Security', supported_features: 63, code_format: 'number' }),
    entity('alarm_control_panel.home_away', 'disarmed', { friendly_name: 'Home and away', supported_features: 3 }),
  ])
    states[s.entity_id] = s;
  return { ...h, user: { id: 'u-admin', name: 'Admin', is_admin: true }, callWS: async <T,>(msg: Record<string, unknown>) => (msg.type === 'config/auth/list' ? users : {}) as T } as HomeAssistant;
}

const mounted: AnyEl[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

async function mount(tag: string, config: Cfg, h: HomeAssistant = hass()) {
  const el = document.createElement(tag) as AnyEl;
  const fired: Cfg[] = [];
  el.addEventListener('config-changed', (e) => fired.push((e as CustomEvent).detail.config));
  el.hass = h;
  el.setConfig(config);
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return { el, fired, last: () => fired[fired.length - 1] };
}

const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (n: Element) => n.textContent!.replace(/\s+/g, ' ').trim();
const select = (el: AnyEl, label: string) => $$(el, 'select').find((x) => x.getAttribute('aria-label') === label) as HTMLSelectElement | undefined;
/** The option the editor marks selected (happy-dom does not always move selectedness to a later `selected` option). */
const shown = (s: HTMLSelectElement) => text([...s.options].find((o) => o.hasAttribute('selected')) ?? s.selectedOptions[0]);
const options = (s: HTMLSelectElement) => [...s.options].map((o) => o.value);
/** The button with this visible text (first match). */
const button = (el: AnyEl, label: string) => {
  const b = $$(el, 'button').find((x) => text(x) === label);
  if (!b) throw new Error(`no button "${label}": ${$$(el, 'button').map(text).join(' | ')}`);
  return b as HTMLButtonElement;
};
/** The core entity picker of the editor, the ids it offers (its fallback option list) and a pick as the element reports it. */
const pickerOf = (el: AnyEl) => $$(el, 'liquid-home-entity-picker')[0] as AnyEl;
const offered = (p: AnyEl): string[] => (p.options() as { value: string }[]).map((o) => o.value);
async function pickEntity(el: AnyEl, id: string | undefined) {
  pickerOf(el).dispatchEvent(new CustomEvent('value-changed', { detail: { value: id }, bubbles: true, composed: true }));
  await el.updateComplete;
}
async function change(el: AnyEl, field: HTMLInputElement | HTMLSelectElement, value: string) {
  field.value = value;
  field.dispatchEvent(new Event('change'));
  await el.updateComplete;
}
async function click(el: AnyEl, b: HTMLElement) {
  b.click();
  await el.updateComplete;
}
const settle = async (el: AnyEl) => {
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;
  }
};

/** Every `_picker` call of the editors (entity and icon fields), so a test can pick through the picker's onChange. */
const pickerLog: { el: object; kind: string; value?: string; o: PickerOptions }[] = [];
const basePicker = (LiquidHomeEditor.prototype as unknown as Record<string, (...a: unknown[]) => unknown>)._picker;
vi.spyOn(LiquidHomeEditor.prototype as unknown as Record<string, (...a: unknown[]) => unknown>, '_picker').mockImplementation(function (this: object, ...a: unknown[]) {
  pickerLog.push({ el: this, kind: a[0] as string, value: a[1] as string | undefined, o: a[2] as PickerOptions });
  return basePicker.apply(this, a);
});
/** The last `_picker` call of `kind` on this editor: its value and options (also when the field's tab is closed). */
const pickerCall = (el: AnyEl, kind: string) => {
  const hit = [...pickerLog].reverse().find((p) => p.el === el && p.kind === kind);
  if (!hit) throw new Error(`no ${kind} picker`);
  return hit;
};
/** A pick through the entity picker's onChange, from any tab. */
async function pickVia(el: AnyEl, id: string) {
  pickerCall(el, 'entity').o.onChange(id);
  await settle(el);
}
async function tab(el: AnyEl, name: string) {
  await click(el, $$(el, '[role="tab"]').find((t) => text(t) === name)!);
}
const pressed = (el: AnyEl, group: string) =>
  $$(el, `[aria-label="${group}"] button`)
    .filter((b) => b.getAttribute('aria-checked') === 'true' || b.getAttribute('aria-pressed') === 'true')
    .map(text);

/** The core action block of `key` (D-9) and what is inside it. */
const block = (el: AnyEl, key: string) => el.shadowRoot!.querySelector(`liquid-home-action-editor[data-key="${key}"]`) as AnyEl | null;
const keys = (el: AnyEl) => $$(el, 'liquid-home-action-editor').map((b) => b.getAttribute('data-key'));
const q = <T extends Element = HTMLInputElement>(el: AnyEl, key: string, sel: string) => block(el, key)!.shadowRoot!.querySelector(sel) as T | null;
const actionOf = (el: AnyEl, key: string) => q<HTMLSelectElement>(el, key, 'select[name="action"]')!;
const actionOptions = (el: AnyEl, key: string) => options(actionOf(el, key));
const shownAction = (el: AnyEl, key: string) => shown(actionOf(el, key));
async function pickAction(el: AnyEl, key: string, value: string) {
  await change(el, actionOf(el, key), value);
  await settle(el);
}
/** Type into the block's field `name` (a change event, or `input` for the data textarea). */
async function typeIn(el: AnyEl, key: string, name: string, value: string, type = 'change') {
  const f = q<HTMLInputElement>(el, key, `[name="${name}"]`)!;
  f.value = value;
  f.dispatchEvent(new Event(type));
  await settle(el);
}
/** What a picker row in the block (target, more-info entity, navigation path) sends. */
async function send(el: AnyEl, key: string, dataKey: string, value: unknown) {
  q(el, key, `[data-key="${dataKey}"]`)!.dispatchEvent(new CustomEvent('value-changed', { detail: { value } }));
  await settle(el);
}
async function press(el: AnyEl, key: string, sel: string) {
  q<HTMLButtonElement>(el, key, sel)!.click();
  await settle(el);
}
const blockSwitch = (el: AnyEl, key: string, label: string) =>
  [...block(el, key)!.shadowRoot!.querySelectorAll('button[role="switch"]')].find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined;

describe('writeAction (core, D-28)', () => {
  it('sheet, more-info and none alone are bare strings; every other action and any extra key is an object', () => {
    expect(writeAction({ action: 'sheet' })).toBe('sheet');
    expect(writeAction({ action: 'more-info' })).toBe('more-info');
    expect(writeAction({ action: 'none' })).toBe('none');
    expect(writeAction({ action: 'toggle' })).toEqual({ action: 'toggle' });
    expect(writeAction({ action: 'navigate', navigation_path: '/x' })).toEqual({ action: 'navigate', navigation_path: '/x' });
    expect(writeAction({ action: 'sheet', confirmation: true })).toEqual({ action: 'sheet', confirmation: true });
    expect(writeAction({ action: 'more-info', navigation_path: undefined })).toBe('more-info');
  });
});

describe('the Data textarea (core block, P6-CHO-24 A)', () => {
  const light = { type: CARD_TYPES.tile, entity: 'light.ceiling_lights' };

  it.each([
    ['brightness_pct: 100', { brightness_pct: 100 }],
    ['brightness_pct: 100\ntransition: 2', { brightness_pct: 100, transition: 2 }],
    ['{ brightness_pct: 100, transition: 2 }', { brightness_pct: 100, transition: 2 }],
    ['rgb_color:\n  - 255\n  - 0\n  - 0', { rgb_color: [255, 0, 0] }],
    ['message: "Front door: open"', { message: 'Front door: open' }],
  ])('block YAML on input: %j is written as data', async (src, data) => {
    const { el, last } = await mount(TAGS.tileEditor, { ...light, hold_action: { action: 'perform-action', perform_action: 'light.turn_on' } });
    await settle(el);
    await typeIn(el, 'hold_action', 'data', src, 'input');
    expect(last().hold_action).toEqual({ action: 'perform-action', perform_action: 'light.turn_on', data });
  });

  it('a configured data map shows in block form', async () => {
    const { el } = await mount(TAGS.tileEditor, { ...light, hold_action: { action: 'perform-action', perform_action: 'light.turn_on', data: { brightness_pct: 100, transition: 2 } } });
    await settle(el);
    expect(q<HTMLTextAreaElement>(el, 'hold_action', 'textarea[name="data"]')!.value).toBe('brightness_pct: 100\ntransition: 2');
  });
});

describe('tile editor: the options of plan section 4', () => {
  const light = { type: CARD_TYPES.tile, entity: 'light.ceiling_lights' };

  it('round-trips the plan section 4 example unchanged through the editor (only the touched option changes)', async () => {
    const yaml = {
      type: CARD_TYPES.tile,
      entity: 'light.kitchen_lights',
      size: 'compact',
      controls: 'slider',
      icon: 'mdi:ceiling-light',
      icon_type: 'entity-picture',
      primary_info: 'name',
      secondary_info: 'last-changed',
      tap_action: 'more-info',
      icon_tap_action: { action: 'toggle' },
      hold_action: { action: 'perform-action', perform_action: 'light.turn_on', data: { brightness_pct: 100 }, confirmation: { text: 'Full brightness?' } },
      double_tap_action: { action: 'navigate', navigation_path: '/lovelace/lights' },
      icon_hold_action: { action: 'url', url_path: 'https://example.org' },
      icon_double_tap_action: 'none',
      look: { glass: 'dark' },
      config_version: 1,
    };
    const { el, last, fired } = await mount(TAGS.tileEditor, yaml);
    await settle(el);
    expect(fired).toEqual([]);
    expect(pressed(el, 'Size')).toEqual(['Compact']);
    expect(pickerCall(el, 'icon').value).toBe('mdi:ceiling-light');
    expect(shown(select(el, 'Icon type')!)).toBe('Entity picture');
    expect(shownAction(el, 'hold_action')).toBe('Perform action');
    expect(q(el, 'hold_action', 'input[name="perform_action"]')!.value).toBe('light.turn_on');
    expect(q<HTMLTextAreaElement>(el, 'hold_action', 'textarea[name="data"]')!.value).toBe('brightness_pct: 100');
    expect(q(el, 'hold_action', 'input[name="text"]')!.value).toBe('Full brightness?');
    expect((q(el, 'double_tap_action', '[data-key="navigation_path"]') as unknown as AnyEl).value).toBe('/lovelace/lights');
    expect(q(el, 'icon_hold_action', 'input[name="url_path"]')!.value).toBe('https://example.org');
    expect(shownAction(el, 'icon_double_tap_action')).toBe('Nothing');
    await tab(el, 'Display');
    expect(pressed(el, 'Row control')).toEqual(['Slider']);
    expect(shown(select(el, 'Secondary info')!)).toBe('Last changed');
    await change(el, select(el, 'Secondary info')!, 'state');
    expect(last()).toEqual({ ...yaml, secondary_info: 'state' });
    await change(el, select(el, 'Secondary info')!, 'last-changed');
    expect(last()).toEqual(yaml);
    // Key order too: what the editor saves is the YAML as written (a byte-stable prune).
    expect(JSON.stringify(last())).toBe(JSON.stringify(yaml));
  });

  it('size: Compact and Default are written; not offered for lock and alarm tiles (GD17)', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    expect($$(el, '[aria-label="Size"] button').map(text)).toEqual(['Compact', 'Default']);
    await click(el, button(el, 'Compact'));
    expect(last()).toEqual({ ...light, size: 'compact', config_version: 1 });
    for (const id of ['lock.front_door', 'alarm_control_panel.security']) {
      const { el: other } = await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: id, size: 'default' });
      expect($$(other, '[aria-label="Size"]')).toHaveLength(0);
    }
  });

  it('Row control writes the string controls; a fan has no slider; a sensor, switch, lock, alarm or select tile has no Row control', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    await tab(el, 'Display');
    expect($$(el, '[aria-label="Row control"] button').map(text)).toEqual(['Steps', 'Slider', 'None']);
    await click(el, button(el, 'Slider'));
    expect(last().controls).toBe('slider');
    await click(el, button(el, 'None'));
    expect(last().controls).toBe('none');
    const fan = (await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'fan.lh_fixture_ten' })).el;
    await tab(fan, 'Display');
    expect($$(fan, '[aria-label="Row control"] button').map(text)).toEqual(['Steps', 'None']);
    for (const id of ['sensor.outside_temperature', 'switch.decorative_lights', 'lock.front_door', 'alarm_control_panel.security', 'select.speed']) {
      const other = (await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: id })).el;
      await tab(other, 'Display');
      expect($$(other, '[aria-label="Row control"]'), id).toHaveLength(0);
    }
  });

  it('icon: the icon picker (P6-CHO-20 A) writes what it sends, trimmed; empty removes the key', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    const icon = pickerCall(el, 'icon');
    expect(icon.o.label).toBe('Icon');
    expect(icon.value).toBeUndefined();
    icon.o.onChange(' mdi:lightbulb ');
    expect(last().icon).toBe('mdi:lightbulb');
    pickerCall(el, 'icon').o.onChange('thermometer');
    expect(last().icon).toBe('thermometer');
    pickerCall(el, 'icon').o.onChange(undefined);
    expect(last()).toEqual({ ...light, config_version: 1 });
  });

  it('icon type and the info lines; Title and Artist only for a media player; Default writes nothing', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    expect(options(select(el, 'Icon type')!)).toEqual(['icon', 'entity-picture', 'none']);
    await change(el, select(el, 'Icon type')!, 'none');
    expect(last().icon_type).toBe('none');
    // No icon: the icon actions are ignored (P5-CHO-13), so they are not offered.
    expect(keys(el)).toEqual(['tap_action', 'hold_action', 'double_tap_action']);
    await change(el, select(el, 'Icon type')!, 'icon');
    expect(last().icon_type).toBeUndefined();
    await tab(el, 'Display');
    expect(options(select(el, 'Primary info')!)).toEqual(['default', 'name', 'state', 'last-changed', 'last-updated', 'none']);
    await change(el, select(el, 'Primary info')!, 'state');
    await change(el, select(el, 'Secondary info')!, 'name');
    expect(last()).toEqual({ ...light, primary_info: 'state', secondary_info: 'name', config_version: 1 });
    await change(el, select(el, 'Primary info')!, 'default');
    expect(last().primary_info).toBeUndefined();
    const media = (await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'media_player.kitchen' })).el;
    await tab(media, 'Display');
    expect(options(select(media, 'Secondary info')!)).toEqual(['default', 'name', 'state', 'last-changed', 'last-updated', 'none', 'title', 'artist']);
    expect([...select(media, 'Secondary info')!.options].slice(-2).map(text)).toEqual(['Title', 'Artist']);
  });

  it('show sparkline: sensors only, on Display, Auto (unset), On (true) and Off (false); no icon actions on a sensor', async () => {
    const sensor = { type: CARD_TYPES.tile, entity: 'sensor.outside_temperature' };
    const { el, last } = await mount(TAGS.tileEditor, sensor);
    await tab(el, 'Display');
    const spark = select(el, 'Show sparkline')!;
    expect([...spark.options].map(text)).toEqual(['Auto', 'On', 'Off']);
    expect(shown(spark)).toBe('Auto');
    await change(el, spark, 'on');
    expect(last().show_sparkline).toBe(true);
    await change(el, select(el, 'Show sparkline')!, 'off');
    expect(last().show_sparkline).toBe(false);
    await change(el, select(el, 'Show sparkline')!, 'auto');
    expect(last()).toEqual({ ...sensor, config_version: 1 });
    expect(keys(el)).toEqual(['tap_action', 'hold_action', 'double_tap_action']);
    const lightEl = (await mount(TAGS.tileEditor, light)).el;
    await tab(lightEl, 'Display');
    expect(select(lightEl, 'Show sparkline')).toBeUndefined();
  });

  it('a new entity of another domain drops the old options (RE-8) and writes compact for the one-row domains (D-9)', async () => {
    const { el, last } = await mount(TAGS.tileEditor, { ...light, size: 'compact', controls: 'slider', write_hold: 30, secondary_info: 'state', hold_action: { action: 'toggle' } });
    await pickEntity(el, 'switch.decorative_lights');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'switch.decorative_lights', size: 'compact', secondary_info: 'state', hold_action: { action: 'toggle' }, config_version: 1 });
    await pickEntity(el, 'lock.front_door');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'lock.front_door', secondary_info: 'state', hold_action: { action: 'toggle' }, config_version: 1 });
    await pickAction(el, 'icon_tap_action', 'more-info');
    await pickAction(el, 'icon_hold_action', 'more-info');
    // A sensor drops the icon actions and every toggle action; it is never toggled.
    await pickVia(el, 'sensor.outside_temperature');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'sensor.outside_temperature', secondary_info: 'state', config_version: 1 });
    await tab(el, 'Display');
    await change(el, select(el, 'Show sparkline')!, 'off');
    await tab(el, 'Setup');
    await click(el, button(el, 'Compact'));
    // Another domain keeps the user's size.
    await pickVia(el, 'media_player.kitchen');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'media_player.kitchen', secondary_info: 'state', size: 'compact', config_version: 1 });
    await tab(el, 'Display');
    await change(el, select(el, 'Secondary info')!, 'artist');
    await pickAction(el, 'double_tap_action', 'toggle');
    await pickVia(el, 'light.ceiling_lights');
    expect(last()).toEqual({ ...light, size: 'compact', double_tap_action: { action: 'toggle' }, config_version: 1 });
    await pickVia(el, 'alarm_control_panel.security');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'alarm_control_panel.security', config_version: 1 });
  });

  it('clearing the entity picker writes nothing (a card always has an entity)', async () => {
    const { el, fired } = await mount(TAGS.tileEditor, light);
    pickerCall(el, 'entity').o.onChange(undefined);
    await settle(el);
    expect(fired).toEqual([]);
  });
});

describe('the action blocks (core, D-9; P5-CHO-35, D-28)', () => {
  const light = { type: CARD_TYPES.tile, entity: 'light.ceiling_lights' };

  it('the tile has six blocks in the board order; Icon tap starts at Default on a light, at Toggle on a switch', async () => {
    const { el } = await mount(TAGS.tileEditor, light);
    await settle(el);
    expect(keys(el)).toEqual(['tap_action', 'icon_tap_action', 'icon_hold_action', 'icon_double_tap_action', 'hold_action', 'double_tap_action']);
    // Labels come from the spec key (core.action.*).
    expect(keys(el).map((k) => q(el, k!, '[role="group"]')!.getAttribute('aria-label'))).toEqual(['Tap', 'Icon tap', 'Icon hold', 'Icon double tap', 'Hold', 'Double tap']);
    expect(actionOptions(el, 'icon_tap_action')).toEqual(['default', 'sheet', 'more-info', 'toggle', 'navigate', 'url', 'perform-action', 'none']);
    expect(shownAction(el, 'icon_hold_action')).toBe('Nothing');
    const sw = (await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'switch.decorative_lights' })).el;
    await settle(sw);
    expect(shownAction(sw, 'icon_tap_action')).toBe('Toggle');
    // A switch has no Liquid card: no "Open card" (D-13); its tap starts at More info.
    expect(actionOptions(sw, 'tap_action')).not.toContain('sheet');
    expect(shownAction(sw, 'tap_action')).toBe('More info');
    // An alarm panel is never toggled; its icon opens the card.
    const alarm = (await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'alarm_control_panel.security' })).el;
    await settle(alarm);
    expect(actionOptions(alarm, 'icon_tap_action')).not.toContain('toggle');
    expect(shownAction(alarm, 'icon_tap_action')).toBe('Open card');
    // choice only on a select (plan 2.4).
    expect(actionOptions(el, 'tap_action')).not.toContain('choice');
  });

  it('every action type: the fields under it, written as HA objects per key; picking the default again writes nothing', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    await settle(el);
    await pickAction(el, 'hold_action', 'toggle');
    expect(last().hold_action).toEqual({ action: 'toggle' });
    await pickAction(el, 'hold_action', 'navigate');
    expect(last().hold_action).toEqual({ action: 'navigate' });
    await send(el, 'hold_action', 'navigation_path', '/lovelace/lights');
    expect(last().hold_action).toEqual({ action: 'navigate', navigation_path: '/lovelace/lights' });
    await press(el, 'hold_action', 'button[name="navigation_replace"]');
    expect(last().hold_action).toEqual({ action: 'navigate', navigation_path: '/lovelace/lights', navigation_replace: true });
    await pickAction(el, 'hold_action', 'url');
    expect(last().hold_action).toEqual({ action: 'url' });
    await typeIn(el, 'hold_action', 'url_path', 'https://www.home-assistant.io');
    expect(last().hold_action).toEqual({ action: 'url', url_path: 'https://www.home-assistant.io' });
    await pickAction(el, 'hold_action', 'perform-action');
    await typeIn(el, 'hold_action', 'perform_action', 'light.turn_on');
    await send(el, 'hold_action', 'target.entity_id', ['light.ceiling_lights', 'light.kitchen_lights']);
    await send(el, 'hold_action', 'target.area_id', ['kitchen']);
    await typeIn(el, 'hold_action', 'data', 'brightness_pct: 100\ntransition: 2', 'input');
    expect(last().hold_action).toEqual({
      action: 'perform-action',
      perform_action: 'light.turn_on',
      target: { entity_id: ['light.ceiling_lights', 'light.kitchen_lights'], area_id: 'kitchen' },
      data: { brightness_pct: 100, transition: 2 },
    });
    await send(el, 'hold_action', 'target.entity_id', ['light.kitchen_lights']);
    expect(last().hold_action.target).toEqual({ entity_id: 'light.kitchen_lights', area_id: 'kitchen' });
    await send(el, 'hold_action', 'target.entity_id', []);
    await send(el, 'hold_action', 'target.area_id', undefined);
    expect(last().hold_action.target).toBeUndefined();
    await pickAction(el, 'hold_action', 'more-info');
    expect(last().hold_action).toBe('more-info');
    await send(el, 'hold_action', 'entity', 'light.kitchen_lights');
    expect(last().hold_action).toEqual({ action: 'more-info', entity: 'light.kitchen_lights' });
    await pickAction(el, 'hold_action', 'sheet');
    expect(last().hold_action).toBe('sheet');
    await pickAction(el, 'hold_action', 'none');
    expect(last()).toEqual({ ...light, config_version: 1 });
    await pickAction(el, 'icon_tap_action', 'none');
    expect(last().icon_tap_action).toBe('none');
    await pickAction(el, 'icon_tap_action', 'default');
    expect(last()).toEqual({ ...light, config_version: 1 });
    await pickAction(el, 'icon_double_tap_action', 'toggle');
    expect(last().icon_double_tap_action).toEqual({ action: 'toggle' });
  });

  it('a change that leaves the value as it is writes nothing; the value-changed of a block does not leave the editor', async () => {
    const { el, fired } = await mount(TAGS.tileEditor, { ...light, hold_action: { action: 'url', url_path: 'https://example.org' } });
    await settle(el);
    const outside: Event[] = [];
    document.body.addEventListener('value-changed', (e) => outside.push(e));
    await typeIn(el, 'hold_action', 'url_path', 'https://example.org');
    await pickAction(el, 'hold_action', 'url');
    expect(fired).toEqual([]);
    await typeIn(el, 'hold_action', 'url_path', 'https://example.net');
    expect(fired).toHaveLength(1);
    expect(outside).toEqual([]);
  });

  it('invalid Data is not saved: the draft stays with the core.yaml line (line number, no data echoed) until it is valid', async () => {
    const { el, fired, last } = await mount(TAGS.tileEditor, { ...light, double_tap_action: { action: 'perform-action', perform_action: 'light.toggle' } });
    await settle(el);
    const before = fired.length;
    await typeIn(el, 'double_tap_action', 'data', 'brightness: 10\nbad line {', 'input');
    expect(fired.length).toBe(before);
    const data = q<HTMLTextAreaElement>(el, 'double_tap_action', 'textarea[name="data"]')!;
    expect(data.getAttribute('aria-invalid')).toBe('true');
    expect(data.value).toBe('brightness: 10\nbad line {');
    const line = text(q(el, 'double_tap_action', '.vline[role="alert"]')!);
    expect(line).toMatch(/line 2/);
    expect(line).not.toContain('bad line');
    await typeIn(el, 'double_tap_action', 'data', 'brightness: 10', 'input');
    expect(last().double_tap_action).toEqual({ action: 'perform-action', perform_action: 'light.toggle', data: { brightness: 10 } });
    expect(q(el, 'double_tap_action', 'textarea[name="data"]')!.getAttribute('aria-invalid')).toBe('false');
  });

  it('call-service with service and service_data shows as Perform action and is kept as written until edited', async () => {
    const legacy = { action: 'call-service', service: 'script.turn_on', service_data: { variables: { x: 1 } } };
    const { el, last } = await mount(TAGS.tileEditor, { ...light, hold_action: legacy });
    await settle(el);
    expect(shownAction(el, 'hold_action')).toBe('Perform action');
    expect(q(el, 'hold_action', 'input[name="perform_action"]')!.value).toBe('script.turn_on');
    await click(el, button(el, 'Compact'));
    expect(last().hold_action).toEqual(legacy);
    await typeIn(el, 'hold_action', 'perform_action', 'script.goodnight');
    expect(last().hold_action).toEqual({ action: 'perform-action', perform_action: 'script.goodnight', data: { variables: { x: 1 } } });
  });

  it('confirmation per action: switch true, a text makes it an object, title and button words (P6-CHO-25 A), exemptions list users', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    await settle(el);
    expect(blockSwitch(el, 'tap_action', 'Tap confirmation')).toBeDefined();
    expect(blockSwitch(el, 'hold_action', 'Hold confirmation')).toBeUndefined(); // Hold is none: core never asks for it.
    await press(el, 'tap_action', 'button[name="confirmation"]');
    // sheet with a confirmation is no longer bare (D-28).
    expect(last().tap_action).toEqual({ action: 'sheet', confirmation: true });
    await settle(el);
    expect([...block(el, 'tap_action')!.shadowRoot!.querySelectorAll('button[name="exemption"]')].map((b) => b.getAttribute('aria-label'))).toEqual(['Do not ask Admin', 'Do not ask Guest']);
    await typeIn(el, 'tap_action', 'text', 'Open the kitchen card?');
    expect(last().tap_action).toEqual({ action: 'sheet', confirmation: { text: 'Open the kitchen card?' } });
    await typeIn(el, 'tap_action', 'title', 'Kitchen');
    await typeIn(el, 'tap_action', 'confirm_text', 'Open');
    await typeIn(el, 'tap_action', 'dismiss_text', 'Stay');
    expect(last().tap_action.confirmation).toEqual({ text: 'Open the kitchen card?', title: 'Kitchen', confirm_text: 'Open', dismiss_text: 'Stay' });
    expect(block(el, 'tap_action')!.shadowRoot!.textContent).toContain('Shown by the Liquid confirm panel.');
    await typeIn(el, 'tap_action', 'title', '');
    await typeIn(el, 'tap_action', 'confirm_text', '');
    await typeIn(el, 'tap_action', 'dismiss_text', '');
    await press(el, 'tap_action', 'button[aria-label="Do not ask Guest"]');
    expect(last().tap_action.confirmation).toEqual({ text: 'Open the kitchen card?', exemptions: [{ user: 'u-guest' }] });
    // The confirmation stays when the action changes, never on none.
    await pickAction(el, 'tap_action', 'toggle');
    expect(last().tap_action).toEqual({ action: 'toggle', confirmation: { text: 'Open the kitchen card?', exemptions: [{ user: 'u-guest' }] } });
    await press(el, 'tap_action', 'button[aria-label="Do not ask Guest"]');
    await typeIn(el, 'tap_action', 'text', '');
    expect(last().tap_action).toEqual({ action: 'toggle', confirmation: true });
    await press(el, 'tap_action', 'button[name="confirmation"]');
    expect(last().tap_action).toEqual({ action: 'toggle' });
    await pickAction(el, 'tap_action', 'sheet');
    expect(last()).toEqual({ ...light, config_version: 1 });
  });

  it('exemptions of users HA does not list stay switchable by id; an unauthorized user list rejects quietly', async () => {
    const conf = { title: 'Sure?', confirm_text: 'Yes', exemptions: [{ user: 'u-elsewhere' }] };
    const { el, last } = await mount(TAGS.tileEditor, { ...light, hold_action: { action: 'toggle', confirmation: conf } }, hass([]));
    await settle(el);
    expect([...block(el, 'hold_action')!.shadowRoot!.querySelectorAll('button[name="exemption"]')].map((b) => b.getAttribute('aria-label'))).toEqual(['Do not ask u-elsewhere']);
    await typeIn(el, 'hold_action', 'text', 'Toggle it?');
    expect(last().hold_action.confirmation).toEqual({ ...conf, text: 'Toggle it?' });
    await press(el, 'hold_action', 'button[aria-label="Do not ask u-elsewhere"]');
    expect(last().hold_action.confirmation).toEqual({ title: 'Sure?', confirm_text: 'Yes', text: 'Toggle it?' });
    const h = { ...hass(), callWS: () => Promise.reject({ code: 'unauthorized', message: 'Unauthorized' }) } as unknown as HomeAssistant;
    const b = await mount(TAGS.tileEditor, { ...light, hold_action: { action: 'toggle', confirmation: { exemptions: [{ user: 'u-guest' }] } } }, h);
    await settle(b.el);
    await press(b.el, 'hold_action', 'button[aria-label="Do not ask u-guest"]');
    expect(b.last().hold_action).toEqual({ action: 'toggle', confirmation: true });
  });

  it('the badge: Tap, Hold and Double tap with the same fields; hold and double tap start at Nothing (D-29)', async () => {
    const base = { type: CARD_TYPES.badge, entity: 'switch.decorative_lights' };
    const { el, last } = await mount(TAGS.badgeEditor, base);
    await settle(el);
    expect(keys(el)).toEqual(['tap_action', 'hold_action', 'double_tap_action']);
    expect(shownAction(el, 'tap_action')).toBe('More info');
    await pickAction(el, 'double_tap_action', 'perform-action');
    await typeIn(el, 'double_tap_action', 'perform_action', 'switch.toggle');
    expect(last()).toEqual({ ...base, double_tap_action: { action: 'perform-action', perform_action: 'switch.toggle' }, config_version: 1 });
  });

  it('the badge drops toggle actions when the entity becomes a sensor or an alarm panel, keeps other actions', async () => {
    const base = { type: CARD_TYPES.badge, entity: 'switch.decorative_lights', tap_action: { action: 'toggle' }, hold_action: 'toggle', double_tap_action: { action: 'navigate', navigation_path: '/x' } };
    const { el, last } = await mount(TAGS.badgeEditor, base);
    await pickEntity(el, 'sensor.outside_temperature');
    expect(last().tap_action).toBeUndefined();
    expect(last().hold_action).toBeUndefined();
    expect(last().double_tap_action).toEqual({ action: 'navigate', navigation_path: '/x' });
    const b2 = await mount(TAGS.badgeEditor, base);
    await pickEntity(b2.el, 'alarm_control_panel.security');
    expect(b2.last().tap_action).toBeUndefined();
    expect(b2.last().hold_action).toBeUndefined();
  });

  it('works by keyboard: every control of a block is a native select, input, textarea or switch button in tab order', async () => {
    const { el } = await mount(TAGS.tileEditor, { ...light, hold_action: { action: 'perform-action', confirmation: true } });
    await settle(el);
    const root = block(el, 'hold_action')!.shadowRoot!;
    const controls = [...root.querySelectorAll('select, input, textarea, button, a, [data-key]')].map(
      (n) => `${n.localName}${n.getAttribute('role') ? `[${n.getAttribute('role')}]` : ''}${n.getAttribute('data-key') ? `(${n.getAttribute('data-key')})` : ''}`,
    );
    expect(controls).toEqual([
      'a',
      'select',
      'input',
      'liquid-home-entity-picker(target.entity_id)',
      'liquid-home-area-picker(target.area_id)',
      'liquid-home-device-picker(target.device_id)',
      'liquid-home-label-picker(target.label_id)',
      'textarea',
      'button[switch]',
      'input',
      'input',
      'input',
      'input',
      'button[switch]',
      'button[switch]',
    ]);
    // None is taken out of the tab order.
    for (const n of root.querySelectorAll('select, input, textarea, button')) expect(n.hasAttribute('tabindex')).toBe(false);
  });

  it('the editor output normalises back to itself (a saved config is a fixed point)', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    await settle(el);
    await pickAction(el, 'hold_action', 'navigate');
    await send(el, 'hold_action', 'navigation_path', '/lovelace/0');
    await press(el, 'hold_action', 'button[name="confirmation"]');
    expect(pruneTile(normalizeTile(last()))).toEqual(last());
  });
});

describe('lock card editor (plan 2.11)', () => {
  const base = { type: CARD_TYPES.lock, entity: 'lock.front_door' };

  it('Setup (locks only, name) and Look; round-trips; never writes a code', async () => {
    const yaml = { ...base, name: 'Front', look: { glass: 'dark', blur: 20, motion: 'subtle' }, config_version: 1 };
    const { el, last } = await mount(TAGS.lockEditor, { ...yaml, code: 'x' });
    expect($$(el, '[role="tab"]').map(text)).toEqual(['Setup', 'Look']);
    expect(pickerOf(el).domains).toEqual(['lock']);
    expect(offered(pickerOf(el)).sort()).toEqual(['lock.front_door', 'lock.kitchen_door']);
    await pickEntity(el, 'lock.kitchen_door');
    expect(last()).toEqual({ ...yaml, entity: 'lock.kitchen_door' });
    expect(JSON.stringify(last())).not.toContain('code');
    const empty = (await mount(TAGS.lockEditor, { type: CARD_TYPES.lock })).el;
    expect(pickerOf(empty).value).toBeUndefined();
  });
});

describe('alarm card editor (plan 2.11)', () => {
  const base = { type: CARD_TYPES.alarm, entity: 'alarm_control_panel.security' };
  const modes = (el: AnyEl) => $$(el, '[role="group"][aria-label="Modes"] button');

  it('Modes: the supported modes as a multiple choice; all picked writes nothing; the last one cannot be switched off', async () => {
    const { el, last } = await mount(TAGS.alarmEditor, base);
    expect(modes(el).map(text)).toEqual(['Home', 'Away', 'Night', 'Vacation', 'Custom']);
    expect(modes(el).every((b) => b.getAttribute('aria-pressed') === 'true')).toBe(true);
    await click(el, modes(el)[3]);
    await click(el, modes(el)[4]);
    expect(last()).toEqual({ ...base, modes: ['armed_home', 'armed_away', 'armed_night'], config_version: 1 });
    await click(el, modes(el)[3]);
    await click(el, modes(el)[4]);
    expect(last()).toEqual({ ...base, config_version: 1 });
    for (const i of [1, 2, 3, 4]) await click(el, modes(el)[i]);
    expect(last().modes).toEqual(['armed_home']);
    expect((modes(el)[0] as HTMLButtonElement).disabled).toBe(true);
  });

  it('a panel with fewer modes offers only those; the entity picker lists alarm panels only; round-trips', async () => {
    const yaml = { type: CARD_TYPES.alarm, entity: 'alarm_control_panel.home_away', name: 'House', modes: ['armed_away'], look: { motion: 'minimal' }, config_version: 1 };
    const { el, last } = await mount(TAGS.alarmEditor, yaml);
    expect(modes(el).map(text)).toEqual(['Home', 'Away']);
    expect(pickerOf(el).domains).toEqual(['alarm_control_panel']);
    expect(offered(pickerOf(el)).sort()).toEqual(['alarm_control_panel.home_away', 'alarm_control_panel.security']);
    await click(el, $$(el, '[role="tab"]').find((t) => text(t) === 'Look')!);
    await click(el, $$(el, 'button').find((b) => text(b) === 'Dark')!);
    expect(last()).toEqual({ ...yaml, look: { glass: 'dark', motion: 'minimal' } });
  });
});
