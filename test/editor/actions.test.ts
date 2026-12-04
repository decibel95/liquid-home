// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import '../../src/index';
import { CARD_TYPES, TAGS } from '../../src/const';
import { writeAction } from '../../src/editor/actions';
import { dumpFlowYaml, parseYamlMap } from '../../src/editor/yaml';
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
/** The text input whose label reads `label`, inside the action group `group` when given. */
function input(el: AnyEl, label: string, group?: string): HTMLInputElement {
  const root = group ? $$(el, `[role="group"][aria-label="${group}"]`)[0] : el.shadowRoot!;
  for (const f of [...root.querySelectorAll('label.field, div.field')]) {
    const lbl = f.querySelector('.lbl');
    if (lbl && text(lbl) === label) return f.querySelector('input') as HTMLInputElement;
  }
  throw new Error(`no input "${label}"`);
}
const switchFor = (el: AnyEl, label: string) => $$(el, 'button[role="switch"]').find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined;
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

describe('writeAction (D-28)', () => {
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

describe('the Data field YAML (one line)', () => {
  it.each([
    ['brightness_pct: 100', { brightness_pct: 100 }],
    ['{ brightness_pct: 100, transition: 2 }', { brightness_pct: 100, transition: 2 }],
    ['{"rgb_color": [255, 0, 0], "flash": "short"}', { rgb_color: [255, 0, 0], flash: 'short' }],
    ['message: "Front door: open"', { message: 'Front door: open' }],
    ["title: 'it''s late'", { title: "it's late" }],
    ['{ entity_id: [light.a, light.b], on: true, off: false, none: null, t: ~ }', { entity_id: ['light.a', 'light.b'], on: true, off: false, none: null, t: null }],
    ['offset: -5', { offset: -5 }],
    ['', {}],
  ])('parses %j', (src, value) => {
    expect(parseYamlMap(src)).toEqual(value);
  });

  it('flow keys named like Object.prototype members parse; __proto__ stays an own key', () => {
    for (const k of ['constructor', 'toString', 'hasOwnProperty']) {
      const m = parseYamlMap(`{ ${k}: 1 }`)!;
      expect(Object.hasOwn(m, k)).toBe(true);
      expect(m[k]).toBe(1);
    }
    expect(parseYamlMap('{ constructor: 1, constructor: 2 }')).toBeUndefined();
    const p = parseYamlMap('{ "__proto__": 1, a: 2 }')!;
    expect(Object.hasOwn(p, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(p)).toBeNull();
    expect(({} as Record<string, unknown>).a).toBeUndefined();
  });

  it.each(['a: b: c', 'text only', '{a: 1', 'a: &anchor 1', 'a: 1 # comment', '- a', '[1, 2]', '{a: 1, a: 2}', 'a: "open'])('refuses %j', (src) => {
    expect(parseYamlMap(src)).toBeUndefined();
  });

  it.each([{ brightness_pct: 100 }, { a: 'yes' }, { a: '1' }, { a: 'true' }, { a: '' }, { a: '-x' }, { 'k k': 'v, w' }, { a: { b: [1, 'two', null] } }, { u: 'http://x.y/z' }, { a: 'x\ny' }, { a: 'a\tb' }])(
    'dumps %j to one line that parses back',
    (map) => {
      const line = dumpFlowYaml(map as never);
      expect(line).not.toContain('\n');
      expect(parseYamlMap(line)).toEqual(map);
    },
  );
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
    const { el, last } = await mount(TAGS.tileEditor, yaml);
    expect(shown(select(el, 'Size')!)).toBe('Compact');
    expect(shown(select(el, 'Controls')!)).toBe('Slider');
    expect(input(el, 'Icon').value).toBe('mdi:ceiling-light');
    expect(shown(select(el, 'Icon type')!)).toBe('Entity picture');
    expect(shown(select(el, 'Secondary info')!)).toBe('Last changed');
    expect(shown(select(el, 'Hold')!)).toBe('Perform action');
    expect(input(el, 'Action', 'Hold').value).toBe('light.turn_on');
    expect(input(el, 'Data (YAML)', 'Hold').value).toBe('brightness_pct: 100');
    expect(input(el, 'Confirmation text', 'Hold').value).toBe('Full brightness?');
    expect(input(el, 'Navigation path', 'Double tap').value).toBe('/lovelace/lights');
    await change(el, select(el, 'Secondary info')!, 'state');
    expect(last()).toEqual({ ...yaml, secondary_info: 'state' });
    await change(el, select(el, 'Secondary info')!, 'last-changed');
    expect(last()).toEqual(yaml);
    // Key order too: what the editor saves is the YAML as written (a byte-stable prune).
    expect(JSON.stringify(last())).toBe(JSON.stringify(yaml));
  });

  it('size: Compact and Default are written; not offered for lock and alarm tiles (GD17)', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    expect(options(select(el, 'Size')!)).toEqual(['compact', 'default']);
    await change(el, select(el, 'Size')!, 'compact');
    expect(last()).toEqual({ ...light, size: 'compact', config_version: 1 });
    for (const id of ['lock.front_door', 'alarm_control_panel.security']) {
      const { el: other } = await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: id, size: 'default' });
      expect(select(other, 'Size')).toBeUndefined();
    }
  });

  it('controls is written as the string; a 0.5 controls map stays as it is until Controls is changed, which replaces it', async () => {
    const yaml = { ...light, controls: { modes: ['white'], effects: false }, config_version: 1 };
    const { el, last } = await mount(TAGS.tileEditor, yaml);
    await change(el, select(el, 'Icon type')!, 'none');
    expect(last().controls).toEqual({ modes: ['white'], effects: false });
    await change(el, select(el, 'Controls')!, 'slider');
    expect(last().controls).toBe('slider');
    await change(el, select(el, 'Controls')!, 'none');
    expect(last().controls).toBe('none');
    // A fan has no slider; a sensor, switch, lock or alarm tile no Controls at all.
    expect(options(select((await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'fan.lh_fixture_ten' })).el, 'Controls')!)).toEqual(['steps', 'none']);
    for (const id of ['sensor.outside_temperature', 'switch.decorative_lights', 'lock.front_door', 'alarm_control_panel.security'])
      expect(select((await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: id })).el, 'Controls'), id).toBeUndefined();
  });

  it('icon: a Liquid key or a table mdi: name is kept; an unknown name says the default is used (P5-CHO-12 A)', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    const hint = () => text(el.shadowRoot!.getElementById('icon-hint')!);
    expect(hint()).toBe('Liquid key or mdi: name');
    await change(el, input(el, 'Icon'), ' mdi:lightbulb ');
    expect(last().icon).toBe('mdi:lightbulb');
    expect(hint()).toBe('Liquid key or mdi: name');
    await change(el, input(el, 'Icon'), 'thermometer');
    expect(last().icon).toBe('thermometer');
    await change(el, input(el, 'Icon'), 'mdi:no-such-icon');
    expect(last().icon).toBe('mdi:no-such-icon');
    expect(hint()).toBe('Unknown icon, using the default');
    await change(el, input(el, 'Icon'), '');
    expect(last()).toEqual({ ...light, config_version: 1 });
  });

  it('icon type and the info lines; Title and Artist only for a media player; Default writes nothing', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    expect(options(select(el, 'Icon type')!)).toEqual(['icon', 'entity-picture', 'none']);
    await change(el, select(el, 'Icon type')!, 'none');
    expect(last().icon_type).toBe('none');
    // No icon: the icon tap is ignored (P5-CHO-13), so it is not offered.
    expect(select(el, 'Icon tap')).toBeUndefined();
    await change(el, select(el, 'Icon type')!, 'icon');
    expect(last().icon_type).toBeUndefined();
    expect(options(select(el, 'Primary info')!)).toEqual(['default', 'name', 'state', 'last-changed', 'last-updated', 'none']);
    await change(el, select(el, 'Primary info')!, 'state');
    await change(el, select(el, 'Secondary info')!, 'name');
    expect(last()).toEqual({ ...light, primary_info: 'state', secondary_info: 'name', config_version: 1 });
    await change(el, select(el, 'Primary info')!, 'default');
    expect(last().primary_info).toBeUndefined();
    const media = (await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'media_player.kitchen' })).el;
    expect(options(select(media, 'Secondary info')!)).toEqual(['default', 'name', 'state', 'last-changed', 'last-updated', 'none', 'title', 'artist']);
    expect([...select(media, 'Secondary info')!.options].slice(-2).map(text)).toEqual(['Title', 'Artist']);
  });

  it('show sparkline: sensors only, Auto (unset), On (true) and Off (false); no icon tap on a sensor', async () => {
    const sensor = { type: CARD_TYPES.tile, entity: 'sensor.outside_temperature' };
    const { el, last } = await mount(TAGS.tileEditor, sensor);
    const spark = select(el, 'Show sparkline')!;
    expect([...spark.options].map(text)).toEqual(['Auto', 'On', 'Off']);
    expect(shown(spark)).toBe('Auto');
    await change(el, spark, 'on');
    expect(last().show_sparkline).toBe(true);
    await change(el, select(el, 'Show sparkline')!, 'off');
    expect(last().show_sparkline).toBe(false);
    await change(el, select(el, 'Show sparkline')!, 'auto');
    expect(last()).toEqual({ ...sensor, config_version: 1 });
    expect(select(el, 'Icon tap')).toBeUndefined();
    expect(select((await mount(TAGS.tileEditor, light)).el, 'Show sparkline')).toBeUndefined();
  });

  it('a new entity of another domain drops the old options (RE-8) and writes compact for the one-row domains (D-9)', async () => {
    const { el, last } = await mount(TAGS.tileEditor, { ...light, size: 'compact', controls: 'slider', write_hold: 30, secondary_info: 'state', hold_action: { action: 'toggle' } });
    const pick = (id: string) => change(el, $$(el, 'select')[0] as HTMLSelectElement, id);
    await pick('switch.decorative_lights');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'switch.decorative_lights', size: 'compact', secondary_info: 'state', hold_action: { action: 'toggle' }, config_version: 1 });
    await pick('lock.front_door');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'lock.front_door', secondary_info: 'state', hold_action: { action: 'toggle' }, config_version: 1 });
    await change(el, select(el, 'Icon tap')!, 'more-info');
    // A sensor drops the icon tap and every toggle action; it is never toggled.
    await pick('sensor.outside_temperature');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'sensor.outside_temperature', secondary_info: 'state', config_version: 1 });
    await change(el, select(el, 'Show sparkline')!, 'off');
    await change(el, select(el, 'Size')!, 'compact');
    // Another domain keeps the user's size.
    await pick('media_player.kitchen');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'media_player.kitchen', secondary_info: 'state', size: 'compact', config_version: 1 });
    await change(el, select(el, 'Secondary info')!, 'artist');
    await change(el, select(el, 'Double tap')!, 'toggle');
    await pick('light.ceiling_lights');
    expect(last()).toEqual({ ...light, size: 'compact', double_tap_action: { action: 'toggle' }, config_version: 1 });
    await pick('alarm_control_panel.security');
    expect(last()).toEqual({ type: CARD_TYPES.tile, entity: 'alarm_control_panel.security', config_version: 1 });
  });
});

describe('the action editors (P5-CHO-35, D-28)', () => {
  const light = { type: CARD_TYPES.tile, entity: 'light.ceiling_lights' };

  it('the tile offers Tap, Icon tap, Hold and Double tap; Icon tap starts at Default on a light, at Toggle on a switch', async () => {
    const { el } = await mount(TAGS.tileEditor, light);
    expect($$(el, '[data-action]').map((g) => g.getAttribute('aria-label'))).toEqual(['Tap', 'Icon tap', 'Hold', 'Double tap']);
    expect(options(select(el, 'Icon tap')!)).toEqual(['default', 'sheet', 'more-info', 'toggle', 'navigate', 'url', 'perform-action', 'none']);
    const sw = (await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'switch.decorative_lights' })).el;
    expect(shown(select(sw, 'Icon tap')!)).toBe('Toggle');
    // A switch has no Liquid card: no "Open card" (D-13); its tap starts at More info.
    expect(options(select(sw, 'Tap')!)).not.toContain('sheet');
    expect(shown(select(sw, 'Tap')!)).toBe('More info');
    // An alarm panel is never toggled; its icon opens the card.
    const alarm = (await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'alarm_control_panel.security' })).el;
    expect(options(select(alarm, 'Icon tap')!)).not.toContain('toggle');
    expect(shown(select(alarm, 'Icon tap')!)).toBe('Open card');
  });

  it('every action type: the fields under it, written as HA objects; picking the default again writes nothing', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    await change(el, select(el, 'Hold')!, 'toggle');
    expect(last().hold_action).toEqual({ action: 'toggle' });
    await change(el, select(el, 'Hold')!, 'navigate');
    expect(last().hold_action).toEqual({ action: 'navigate' });
    await change(el, input(el, 'Navigation path', 'Hold'), '/lovelace/lights');
    expect(last().hold_action).toEqual({ action: 'navigate', navigation_path: '/lovelace/lights' });
    await change(el, select(el, 'Hold')!, 'url');
    expect(last().hold_action).toEqual({ action: 'url' });
    await change(el, input(el, 'URL', 'Hold'), 'https://www.home-assistant.io');
    expect(last().hold_action).toEqual({ action: 'url', url_path: 'https://www.home-assistant.io' });
    await change(el, select(el, 'Hold')!, 'perform-action');
    await change(el, input(el, 'Action', 'Hold'), 'light.turn_on');
    await change(el, input(el, 'Target entity', 'Hold'), 'light.ceiling_lights, light.kitchen_lights');
    await change(el, input(el, 'Data (YAML)', 'Hold'), '{ brightness_pct: 100, transition: 2 }');
    expect(last().hold_action).toEqual({
      action: 'perform-action',
      perform_action: 'light.turn_on',
      target: { entity_id: ['light.ceiling_lights', 'light.kitchen_lights'] },
      data: { brightness_pct: 100, transition: 2 },
    });
    await change(el, input(el, 'Target entity', 'Hold'), 'light.kitchen_lights');
    expect(last().hold_action.target).toEqual({ entity_id: 'light.kitchen_lights' });
    await change(el, input(el, 'Target entity', 'Hold'), '');
    expect(last().hold_action.target).toBeUndefined();
    await change(el, select(el, 'Hold')!, 'more-info');
    expect(last().hold_action).toBe('more-info');
    await change(el, select(el, 'Hold')!, 'sheet');
    expect(last().hold_action).toBe('sheet');
    await change(el, select(el, 'Hold')!, 'none');
    expect(last()).toEqual({ ...light, config_version: 1 });
    await change(el, select(el, 'Icon tap')!, 'none');
    expect(last().icon_tap_action).toBe('none');
    await change(el, select(el, 'Icon tap')!, 'default');
    expect(last()).toEqual({ ...light, config_version: 1 });
  });

  it('invalid Data is not saved: the text stays with an error hint until it is valid', async () => {
    const { el, fired, last } = await mount(TAGS.tileEditor, { ...light, double_tap_action: { action: 'perform-action', perform_action: 'light.toggle' } });
    const before = fired.length;
    await change(el, input(el, 'Data (YAML)', 'Double tap'), 'brightness: {');
    expect(fired.length).toBe(before);
    const data = input(el, 'Data (YAML)', 'Double tap');
    expect(data.getAttribute('aria-invalid')).toBe('true');
    expect(data.value).toBe('brightness: {');
    expect(text(data.parentElement!.querySelector('.hint')!)).toBe('Not valid YAML, so it was not saved.');
    await change(el, data, 'brightness: 10');
    expect(last().double_tap_action).toEqual({ action: 'perform-action', perform_action: 'light.toggle', data: { brightness: 10 } });
    expect(input(el, 'Data (YAML)', 'Double tap').getAttribute('aria-invalid')).toBe('false');
  });

  it('call-service with service and service_data shows as Perform action and is kept as written until edited', async () => {
    const legacy = { action: 'call-service', service: 'script.turn_on', service_data: { variables: { x: 1 } } };
    const { el, last } = await mount(TAGS.tileEditor, { ...light, hold_action: legacy });
    expect(shown(select(el, 'Hold')!)).toBe('Perform action');
    expect(input(el, 'Action', 'Hold').value).toBe('script.turn_on');
    await change(el, select(el, 'Size')!, 'compact');
    expect(last().hold_action).toEqual(legacy);
    await change(el, input(el, 'Action', 'Hold'), 'script.goodnight');
    expect(last().hold_action).toEqual({ action: 'perform-action', perform_action: 'script.goodnight', data: { variables: { x: 1 } } });
  });

  it('confirmation per action: the switch writes true, a text makes it an object, exemptions list the users (not system ones)', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    expect(switchFor(el, 'Tap confirmation')).toBeDefined();
    expect(switchFor(el, 'Hold confirmation')).toBeUndefined(); // Hold is none: core never asks for it.
    await click(el, switchFor(el, 'Tap confirmation')!);
    // sheet with a confirmation is no longer bare (D-28).
    expect(last().tap_action).toEqual({ action: 'sheet', confirmation: true });
    await settle(el);
    expect($$(el, '[role="group"][aria-label="Not asked"] button[role="switch"]').map((b) => b.getAttribute('aria-label'))).toEqual(['Do not ask Admin', 'Do not ask Guest']);
    await change(el, input(el, 'Confirmation text', 'Tap'), 'Open the kitchen card?');
    expect(last().tap_action).toEqual({ action: 'sheet', confirmation: { text: 'Open the kitchen card?' } });
    await click(el, switchFor(el, 'Do not ask Guest')!);
    expect(last().tap_action.confirmation).toEqual({ text: 'Open the kitchen card?', exemptions: [{ user: 'u-guest' }] });
    // The confirmation stays when the action changes, never on none.
    await change(el, select(el, 'Tap')!, 'toggle');
    expect(last().tap_action).toEqual({ action: 'toggle', confirmation: { text: 'Open the kitchen card?', exemptions: [{ user: 'u-guest' }] } });
    await click(el, switchFor(el, 'Do not ask Guest')!);
    await change(el, input(el, 'Confirmation text', 'Tap'), '');
    expect(last().tap_action).toEqual({ action: 'toggle', confirmation: true });
    await click(el, switchFor(el, 'Tap confirmation')!);
    expect(last().tap_action).toEqual({ action: 'toggle' });
    await change(el, select(el, 'Tap')!, 'sheet');
    expect(last()).toEqual({ ...light, config_version: 1 });
  });

  it('a confirmation whose exemptions is not a list still renders (hand-written YAML)', async () => {
    const { el } = await mount(TAGS.tileEditor, { ...light, hold_action: { action: 'toggle', confirmation: { exemptions: 'u-guest' } } });
    await settle(el);
    expect($$(el, '[role="group"][aria-label="Not asked"]').length).toBe(1);
  });

  it('exemptions of users HA does not list (no admin, or another instance) stay switchable by id; title and button words are kept', async () => {
    const conf = { title: 'Sure?', confirm_text: 'Yes', exemptions: [{ user: 'u-elsewhere' }] };
    const { el, last } = await mount(TAGS.tileEditor, { ...light, hold_action: { action: 'toggle', confirmation: conf } }, hass([]));
    await settle(el);
    expect($$(el, '[role="group"][aria-label="Not asked"] button[role="switch"]').map((b) => b.getAttribute('aria-label'))).toEqual(['Do not ask u-elsewhere']);
    await change(el, input(el, 'Confirmation text', 'Hold'), 'Toggle it?');
    expect(last().hold_action.confirmation).toEqual({ ...conf, text: 'Toggle it?' });
    await click(el, switchFor(el, 'Do not ask u-elsewhere')!);
    expect(last().hold_action.confirmation).toEqual({ title: 'Sure?', confirm_text: 'Yes', text: 'Toggle it?' });
  });

  it('a config/auth/list the user may not read (unauthorized): no unhandled rejection, the exempt ids in the config stay listed', async () => {
    const h = { ...hass(), callWS: () => Promise.reject({ code: 'unauthorized', message: 'Unauthorized' }) } as unknown as HomeAssistant;
    const { el, last } = await mount(TAGS.tileEditor, { ...light, hold_action: { action: 'toggle', confirmation: { exemptions: [{ user: 'u-guest' }] } } }, h);
    await settle(el);
    expect($$(el, '[role="group"][aria-label="Not asked"] button[role="switch"]').map((b) => b.getAttribute('aria-label'))).toEqual(['Do not ask u-guest']);
    await click(el, switchFor(el, 'Do not ask u-guest')!);
    expect(last().hold_action).toEqual({ action: 'toggle', confirmation: true });
  });

  it('the badge: Tap, Hold and Double tap with the same fields; hold and double tap start at Nothing (D-29)', async () => {
    const base = { type: CARD_TYPES.badge, entity: 'switch.decorative_lights' };
    const { el, last } = await mount(TAGS.badgeEditor, base);
    expect($$(el, '[data-action]').map((g) => g.getAttribute('aria-label'))).toEqual(['Tap', 'Hold', 'Double tap']);
    expect(shown(select(el, 'Tap')!)).toBe('More info');
    await change(el, select(el, 'Double tap')!, 'perform-action');
    await change(el, input(el, 'Action', 'Double tap'), 'switch.toggle');
    expect(last()).toEqual({ ...base, double_tap_action: { action: 'perform-action', perform_action: 'switch.toggle' }, config_version: 1 });
  });

  it('the badge drops toggle actions when the entity becomes a sensor or an alarm panel, keeps other actions', async () => {
    const base = { type: CARD_TYPES.badge, entity: 'switch.decorative_lights', tap_action: { action: 'toggle' }, hold_action: 'toggle', double_tap_action: { action: 'navigate', navigation_path: '/x' } };
    const { el, last } = await mount(TAGS.badgeEditor, base);
    await change(el, $$(el, 'select')[0] as HTMLSelectElement, 'sensor.outside_temperature');
    expect(last().tap_action).toBeUndefined();
    expect(last().hold_action).toBeUndefined();
    expect(last().double_tap_action).toEqual({ action: 'navigate', navigation_path: '/x' });
    const b2 = await mount(TAGS.badgeEditor, base);
    await change(b2.el, $$(b2.el, 'select')[0] as HTMLSelectElement, 'alarm_control_panel.security');
    expect(b2.last().tap_action).toBeUndefined();
    expect(b2.last().hold_action).toBeUndefined();
  });

  it('works by keyboard: every action control is a native select, input or switch button in tab order', async () => {
    const { el } = await mount(TAGS.tileEditor, { ...light, hold_action: { action: 'perform-action', confirmation: true } });
    await settle(el);
    const group = $$(el, '[role="group"][aria-label="Hold"]')[0];
    const controls = [...group.querySelectorAll('select, input, button, a')].map((n) => `${n.localName}${n.getAttribute('role') ? `[${n.getAttribute('role')}]` : ''}`);
    expect(controls).toEqual(['a', 'select', 'input', 'input', 'input', 'button[switch]', 'input', 'button[switch]', 'button[switch]']);
    // None is taken out of the tab order (the real Tab walk is the Playwright check of the dev page).
    for (const n of group.querySelectorAll('select, input, button')) expect(n.hasAttribute('tabindex')).toBe(false);
  });

  it('the editor output normalises back to itself (a saved config is a fixed point)', async () => {
    const { el, last } = await mount(TAGS.tileEditor, light);
    await change(el, select(el, 'Hold')!, 'navigate');
    await change(el, input(el, 'Navigation path', 'Hold'), '/lovelace/0');
    await click(el, switchFor(el, 'Hold confirmation')!);
    expect(pruneTile(normalizeTile(last()))).toEqual(last());
  });
});

describe('lock card editor (plan 2.11)', () => {
  const base = { type: CARD_TYPES.lock, entity: 'lock.front_door' };

  it('Setup (locks only, name) and Look; round-trips; never writes a code', async () => {
    const yaml = { ...base, name: 'Front', look: { glass: 'dark', blur: 20, motion: 'subtle' }, config_version: 1 };
    const { el, last } = await mount(TAGS.lockEditor, { ...yaml, code: 'x' });
    expect($$(el, '[role="tab"]').map(text)).toEqual(['Setup', 'Look']);
    const entities = $$(el, 'select')[0] as HTMLSelectElement;
    expect(options(entities)).toEqual(['lock.front_door', 'lock.kitchen_door']);
    await change(el, entities, 'lock.kitchen_door');
    expect(last()).toEqual({ ...yaml, entity: 'lock.kitchen_door' });
    expect(JSON.stringify(last())).not.toContain('code');
    const empty = (await mount(TAGS.lockEditor, { type: CARD_TYPES.lock })).el;
    expect(text(($$(empty, 'select')[0] as HTMLSelectElement).options[0])).toBe('Choose a lock');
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
    expect(options($$(el, 'select')[0] as HTMLSelectElement)).toEqual(['alarm_control_panel.home_away', 'alarm_control_panel.security']);
    await click(el, $$(el, '[role="tab"]').find((t) => text(t) === 'Look')!);
    await click(el, $$(el, 'button').find((b) => text(b) === 'Dark')!);
    expect(last()).toEqual({ ...yaml, look: { glass: 'dark', motion: 'minimal' } });
  });
});
