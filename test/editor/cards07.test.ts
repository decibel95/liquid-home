// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import '../../src/index';
import recorded from '../fixtures/configs-0.5.json';
import { CARD_TYPES, TAGS } from '../../src/const';
import { ENTITY_DOMAINS, entityDomainOf } from '../../src/editor/base';
import { GROUP, makeMediaHass } from '../cards/room/helpers';

/**
 * Liquid Home 0.7 H7a (plan 2.4): the Look blur presets, the write hold presets, the entity pickers in every card editor,
 * the room pickers, the `card_controls` drop and the 0.6 round trip.
 */

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;
type Picker = HTMLElement & { domains?: string[]; exclude?: string[]; value?: string; label: string };

const entity = (entity_id: string, state: string, attributes: Record<string, unknown>) =>
  ({ entity_id, state, attributes, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

/** Lights, covers, fans and media players plus a sensor, a switch, a lock, an alarm panel, a number and a select. */
function hass(language?: string): HomeAssistant {
  const h = makeMediaHass().hass;
  const states = h.states as Record<string, HassEntity>;
  for (const s of [
    entity('sensor.outside_temperature', '14.2', { friendly_name: 'Outside', unit_of_measurement: '°C', state_class: 'measurement' }),
    entity('switch.decorative_lights', 'on', { friendly_name: 'Decorative lights' }),
    entity('lock.front_door', 'locked', { friendly_name: 'Front Door' }),
    entity('alarm_control_panel.security', 'disarmed', { friendly_name: 'Security', supported_features: 63 }),
    entity('number.volume', '3', { friendly_name: 'Volume', min: 0, max: 10, step: 1 }),
    entity('select.mode', 'a', { friendly_name: 'Mode', options: ['a', 'b'] }),
  ])
    states[s.entity_id] = s;
  return (language ? { ...h, language, locale: { language, number_format: 'comma_decimal' } } : h) as HomeAssistant;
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
const button = (el: AnyEl, label: string) => {
  const b = $$(el, 'button').find((x) => text(x) === label);
  if (!b) throw new Error(`no button "${label}": ${$$(el, 'button').map(text).join(' | ')}`);
  return b as HTMLButtonElement;
};
async function click(el: AnyEl, b: HTMLElement) {
  b.click();
  await el.updateComplete;
}
/** Open a tab when the editor has tabs. */
async function openTab(el: AnyEl, name: 'Controls' | 'Look') {
  const tabs = $$(el, '[role="tab"]');
  const tab = name === 'Look' ? tabs[tabs.length - 1] : tabs[1];
  if (tab) await click(el, tab);
}

const pickers = (el: AnyEl) => $$(el, 'liquid-home-entity-picker') as Picker[];
async function pick(el: AnyEl, picker: Picker, id: string | undefined) {
  picker.dispatchEvent(new CustomEvent('value-changed', { detail: { value: id }, bubbles: true, composed: true }));
  await el.updateComplete;
}

/** The preset number field of `label` ("Blur", "Write hold"): its input and preset buttons. */
function numberField(el: AnyEl, label?: string) {
  const field = $$(el, '[data-preset-number]').find((f) => label === undefined || text(f.querySelector('.lbl > span')!) === label);
  if (!field) throw new Error(`no field "${label}"`);
  const input = field.querySelector('input') as HTMLInputElement;
  return { input, presets: [...field.querySelectorAll('button')] as HTMLButtonElement[] };
}
async function enter(el: AnyEl, input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('change'));
  await el.updateComplete;
}

const CARDS: readonly (readonly [string, string, string])[] = [
  [TAGS.lightEditor, CARD_TYPES.light, 'light.bed_light'],
  [TAGS.coverEditor, CARD_TYPES.cover, 'cover.hall_window'],
  [TAGS.fanEditor, CARD_TYPES.fan, 'fan.lh_fixture_ten'],
  [TAGS.mediaEditor, CARD_TYPES.media, 'media_player.kitchen'],
  [TAGS.sensorEditor, CARD_TYPES.sensor, 'sensor.outside_temperature'],
  [TAGS.lockEditor, CARD_TYPES.lock, 'lock.front_door'],
  [TAGS.alarmEditor, CARD_TYPES.alarm, 'alarm_control_panel.security'],
  [TAGS.tileEditor, CARD_TYPES.tile, 'light.ceiling_lights'],
  [TAGS.badgeEditor, CARD_TYPES.badge, 'light.ceiling_lights'],
  [TAGS.roomEditor, CARD_TYPES.room, ''],
  [TAGS.deviceEditor, CARD_TYPES.device, ''],
];
const config = (type: string, entity: string): Cfg => (entity ? { type, entity } : { type, ...(type === CARD_TYPES.room ? { source: 'area', area: 'living_room' } : { device: 'x' }) });

describe('Look blur: presets 8, 30, 60 plus a free whole number (row 1, D-39)', () => {
  it.each(CARDS)('%s: presets and the free field write look.blur', async (tag, type, id) => {
    const { el, last } = await mount(tag, { ...config(type, id), look: { blur: 18 } });
    await openTab(el, 'Look');
    const { input, presets } = numberField(el, 'Blur');
    expect(presets.map(text)).toEqual(['8', '30', '60']);
    // A stored 18 shows in the free field and selects no preset.
    expect(input.value).toBe('18');
    expect(presets.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false']);
    await click(el, presets[2]);
    expect(last().look).toEqual({ blur: 60 });
    await enter(el, numberField(el, 'Blur').input, '45');
    expect(last().look).toEqual({ blur: 45 });
  });

  it('a stored 30 selects the preset and is the default, so it is not written', async () => {
    const { el, last } = await mount(TAGS.lightEditor, { ...config(CARD_TYPES.light, 'light.bed_light'), look: { blur: 8 } });
    await openTab(el, 'Look');
    await click(el, numberField(el, 'Blur').presets[1]);
    expect(last().look).toBeUndefined();
    expect(numberField(el, 'Blur').presets[1].getAttribute('aria-pressed')).toBe('true');
  });

  it('edges: 0 is written, a negative number clamps to 0, a big number has no maximum, empty and text write nothing', async () => {
    const { el, fired, last } = await mount(TAGS.lightEditor, config(CARD_TYPES.light, 'light.bed_light'));
    await openTab(el, 'Look');
    const field = () => numberField(el, 'Blur').input;
    await enter(el, field(), '0');
    expect(last().look).toEqual({ blur: 0 });
    await enter(el, field(), '-5');
    expect(fired).toHaveLength(1);
    expect(field().value).toBe('0');
    await enter(el, field(), '250');
    expect(last().look).toEqual({ blur: 250 });
    const n = fired.length;
    await enter(el, field(), '');
    await enter(el, field(), 'abc');
    expect(fired).toHaveLength(n);
    expect(field().value).toBe('250');
    // Whole numbers: a fraction rounds.
    await enter(el, field(), '12.4');
    expect(last().look).toEqual({ blur: 12 });
  });

  it('a decimal comma language reads "1.000" as a thousand and "12,6" as 13', async () => {
    const { el, last } = await mount(TAGS.lightEditor, config(CARD_TYPES.light, 'light.bed_light'), hass('nl'));
    await openTab(el, 'Look');
    await enter(el, numberField(el).input, '12,6');
    expect(last().look).toEqual({ blur: 13 });
    await enter(el, numberField(el).input, '1.000');
    expect(last().look).toEqual({ blur: 1000 });
  });
});

describe('write_hold: presets 10, 30, 60 plus whole seconds 0 to 3600 (row 2, GD7-15)', () => {
  const WRITERS = CARDS.filter(([, type]) => [CARD_TYPES.light, CARD_TYPES.cover, CARD_TYPES.fan, CARD_TYPES.media].includes(type as never));
  it.each(WRITERS)('%s: presets and the free field', async (tag, type, id) => {
    const base = config(type, id);
    const { el, last } = await mount(tag, base);
    await openTab(el, 'Controls');
    const f = () => numberField(el);
    expect(f().presets.map(text)).toEqual(['10', '30', '60']);
    expect(f().presets[0].getAttribute('aria-pressed')).toBe('true');
    await click(el, f().presets[1]);
    expect(last().write_hold).toBe(30);
    await enter(el, f().input, '90');
    expect(last().write_hold).toBe(90);
    // 0 is a value: it is written and means no hold.
    await enter(el, f().input, '0');
    expect(last().write_hold).toBe(0);
    await enter(el, f().input, '9999');
    expect(last().write_hold).toBe(3600);
    await enter(el, f().input, '-4');
    expect(last().write_hold).toBe(0);
    // Back to 10 (the default): the key is not written.
    await click(el, f().presets[0]);
    expect(last()).toEqual({ ...base, config_version: 1 });
  });

  it('empty is the default 10 and is not written; text writes nothing; a comma rounds in nl', async () => {
    const base = config(CARD_TYPES.light, 'light.bed_light');
    const { el, fired, last } = await mount(TAGS.lightEditor, { ...base, write_hold: 45 }, hass('nl'));
    await openTab(el, 'Controls');
    const f = () => numberField(el).input;
    expect(f().value).toBe('45');
    await enter(el, f(), 'abc');
    expect(fired).toHaveLength(0);
    expect(f().value).toBe('45');
    await enter(el, f(), '1,5');
    expect(last().write_hold).toBe(2);
    await enter(el, f(), '');
    expect(last()).toEqual({ ...base, config_version: 1 });
  });

  it('keeps the docs link of the write hold', async () => {
    const { el } = await mount(TAGS.coverEditor, config(CARD_TYPES.cover, 'cover.hall_window'));
    await openTab(el, 'Controls');
    expect($$(el, 'a.help').map((a) => a.getAttribute('href'))).toContain('https://decibel95.github.io/liquid-home/cards/cover#cover-write-hold');
  });
});

describe('entity picker in every card editor (rows 3 and 5)', () => {
  const DOMAINS: Record<string, string[]> = {
    [TAGS.lightEditor]: ['light'],
    [TAGS.coverEditor]: ['cover'],
    [TAGS.fanEditor]: ['fan'],
    [TAGS.mediaEditor]: ['media_player'],
    [TAGS.sensorEditor]: ['sensor', 'binary_sensor'],
    [TAGS.lockEditor]: ['lock'],
    [TAGS.alarmEditor]: ['alarm_control_panel'],
  };
  it.each(Object.entries(DOMAINS))('%s offers only its domains and has no native entity select', async (tag, domains) => {
    const type = CARDS.find(([t]) => t === tag)![1];
    const id = CARDS.find(([t]) => t === tag)![2];
    const { el } = await mount(tag, config(type, id));
    const [picker] = pickers(el);
    expect(picker.domains).toEqual(domains);
    expect(picker.value).toBe(id);
    expect(picker.label).toBe('Entity');
    expect($$(el, 'select')).toHaveLength(0);
  });

  it.each(CARDS.slice(0, 7))('%s: a pick writes the pruned config, a clear writes nothing', async (tag, type, id) => {
    const { el, fired, last } = await mount(tag, config(type, id));
    const [picker] = pickers(el);
    const other = Object.keys(hass().states).find((k) => k !== id && picker.domains!.includes(k.split('.')[0]));
    await pick(el, picker, undefined);
    expect(fired).toHaveLength(0);
    expect(picker.value).toBe(id);
    if (other) {
      await pick(el, picker, other);
      expect(last()).toMatchObject({ type, entity: other, config_version: 1 });
    }
  });

  it('the tile offers number, input_number, select and input_select besides the older domains', async () => {
    const { el } = await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'light.ceiling_lights' });
    const domains = pickers(el)[0].domains!;
    for (const d of ['light', 'cover', 'fan', 'media_player', 'sensor', 'binary_sensor', 'switch', 'lock', 'alarm_control_panel', 'number', 'input_number', 'select', 'input_select'])
      expect(domains).toContain(d);
  });

  it('the badge offers every domain (plan 2.4): no domain filter, and entities of domains outside the tile list are offered', async () => {
    const h = hass();
    const states = h.states as Record<string, HassEntity>;
    for (const s of [entity('person.resident', 'home', { friendly_name: 'Resident' }), entity('weather.home', 'sunny', { friendly_name: 'Home' })]) states[s.entity_id] = s;
    const { el } = await mount(TAGS.badgeEditor, { type: CARD_TYPES.badge, entity: 'light.ceiling_lights' }, h);
    const [picker] = pickers(el);
    expect(picker.domains).toEqual([]);
    const ids = (picker as unknown as { options(): { value: string }[] }).options().map((o) => o.value);
    expect(ids).toContain('person.resident');
    expect(ids).toContain('weather.home');
    for (const d of ['light', 'number', 'select']) expect(ids.some((v) => v.startsWith(`${d}.`)), d).toBe(true);
  });

  it('ENTITY_DOMAINS and entityDomainOf know the number and select domains', () => {
    for (const d of ['number', 'input_number', 'select', 'input_select']) {
      expect(ENTITY_DOMAINS).toContain(d);
      expect(entityDomainOf(`${d}.x`)).toBe(d);
    }
    expect(entityDomainOf('number')).toBeUndefined();
    expect(entityDomainOf('numbers.x')).toBeUndefined();
    expect(entityDomainOf('light.x')).toBe('light');
  });

  it('a tile entity pick to a number entity is written', async () => {
    const { el, last } = await mount(TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'light.ceiling_lights' });
    await pick(el, pickers(el)[0], 'number.volume');
    expect(last()).toMatchObject({ type: CARD_TYPES.tile, entity: 'number.volume' });
  });
});

describe('room editor yamlHint (P6-CHO-27 A)', () => {
  // The approved wording, written out (not read from the locale file), so a changed or lost hint fails here.
  const HINT = "A tile in this room opens its card with the tile's name and this look only. Modes, effects, presets, sources and write hold are not passed on: set them on a tile card of the same entity instead.";

  it.each([
    ['area', { type: CARD_TYPES.room, source: 'area', area: 'living_room' }],
    ['list', { type: CARD_TYPES.room, source: 'list', entities: ['light.ceiling_lights'], domains: ['light'] }],
  ])('the %s room editor ends with the hint, once', async (_, cfg) => {
    const { el } = await mount(TAGS.roomEditor, cfg);
    const hints = $$(el, '.hint').filter((h) => text(h) === HINT);
    expect(hints).toHaveLength(1);
    const body = hints[0]!.parentElement!;
    expect(body.classList.contains('body')).toBe(true);
    expect(body.lastElementChild).toBe(hints[0]);
  });
});

describe('room pickers (row 4)', () => {
  const area = { type: CARD_TYPES.room, source: 'area', area: 'living_room', power_entity: GROUP };

  it('power_entity is a light picker: a pick and a clear are written, an unknown light is not', async () => {
    const { el, fired, last } = await mount(TAGS.roomEditor, area);
    // The temperature and humidity pickers come first (1.1), then the power entity.
    const power = pickers(el)[2];
    expect(power.domains).toEqual(['light']);
    expect(power.value).toBe(GROUP);
    expect($$(el, 'datalist')).toHaveLength(0);
    await pick(el, power, 'light.kitchen_lights');
    expect(last().power_entity).toBe('light.kitchen_lights');
    await pick(el, power, undefined);
    expect(last().power_entity).toBeUndefined();
    const n = fired.length;
    await pick(el, power, 'light.not_there');
    expect(fired).toHaveLength(n);
    expect(text(el.shadowRoot!.querySelector('.hint[role="alert"]')!)).toContain('not saved');
    await pick(el, power, 'light.kitchen_lights');
    expect(el.shadowRoot!.querySelector('.hint[role="alert"]')).toBeNull();
  });

  it('add-entity is an entity picker of the room domains that leaves out the listed ids and empties after a pick', async () => {
    const list = { type: CARD_TYPES.room, source: 'list', entities: ['light.ceiling_lights'], domains: ['light', 'cover'] };
    const { el, fired, last } = await mount(TAGS.roomEditor, list);
    const add = () => pickers(el).find((p) => p.label === 'Add an entity')!;
    expect(add().domains).toEqual(['light', 'cover']);
    expect(add().exclude).toEqual(['light.ceiling_lights']);
    expect($$(el, 'datalist')).toHaveLength(0);
    await pick(el, add(), 'cover.hall_window');
    expect(last().entities).toEqual(['light.ceiling_lights', 'cover.hall_window']);
    expect(add().exclude).toEqual(['light.ceiling_lights', 'cover.hall_window']);
    expect(add().value).toBeUndefined();
    const n = fired.length;
    await pick(el, add(), 'light.not_there');
    await pick(el, add(), 'cover.hall_window');
    await pick(el, add(), 'switch.decorative_lights');
    expect(fired).toHaveLength(n);
  });
});

describe('card_controls drop on an entity kind change (row 6)', () => {
  const controls = { modes: ['white'] };
  it('a new entity kind drops card_controls; the same kind keeps it', async () => {
    const base = { type: CARD_TYPES.light, entity: 'light.bed_light', card_controls: controls };
    const { el, last } = await mount(TAGS.lightEditor, base);
    expect(last()).toBeUndefined();
    await pick(el, pickers(el)[0], 'light.kitchen_lights');
    expect(last()).toEqual({ ...base, entity: 'light.kitchen_lights', config_version: 1 });
    await pick(el, pickers(el)[0], 'fan.lh_fixture_ten');
    expect(last().card_controls).toBeUndefined();
    expect(last().entity).toBe('fan.lh_fixture_ten');
  });

  it('becoming a sensor also drops write_hold and controls, as before', async () => {
    const base = { type: CARD_TYPES.light, entity: 'light.bed_light', write_hold: 30, controls: { effects: false }, card_controls: controls };
    const { el, last } = await mount(TAGS.lightEditor, base);
    await pick(el, pickers(el)[0], 'sensor.outside_temperature');
    expect(last()).toEqual({ type: CARD_TYPES.light, entity: 'sensor.outside_temperature', config_version: 1 });
  });
});

describe('the editors write nothing on open (row 10) and every 0.5 and 0.6 config saves unchanged', () => {
  it.each(CARDS)('%s writes nothing on open', async (tag, type, id) => {
    const { fired } = await mount(tag, config(type, id));
    expect(fired).toEqual([]);
  });

  const TAGS_BY_CARD: Record<string, string> = {
    light: TAGS.lightEditor,
    cover: TAGS.coverEditor,
    fan: TAGS.fanEditor,
    media: TAGS.mediaEditor,
    sensor: TAGS.sensorEditor,
    device: TAGS.deviceEditor,
    tile: TAGS.tileEditor,
    badge: TAGS.badgeEditor,
    room: TAGS.roomEditor,
  };
  const rows = Object.entries(recorded.cards).flatMap(([card, list]) => (list as { config: Cfg; pruned: Cfg }[]).map((r, i) => [card, i, r] as const));
  /**
   * The recorded pruned config as the 0.7 editor's first save writes it: a tile's legacy object `controls` becomes
   * `card_controls` in its place (P6-CHO-22 A), a badge's `icon_only: true` becomes the show keys in its place
   * (P6-CHO-2 A). Every other key and value stays byte for byte.
   */
  const firstSave = (card: string, c: Cfg): Cfg =>
    Object.fromEntries(
      Object.entries(c).flatMap(([k, v]): [string, unknown][] => {
        if (card === 'tile' && k === 'controls' && v && typeof v === 'object') return [['card_controls', v]];
        if (card === 'badge' && k === 'icon_only' && v === true)
          return [...(c.show_name === undefined ? [['show_name', false] as [string, unknown]] : []), ...(c.show_state === undefined ? [['show_state', false] as [string, unknown]] : [])];
        return [[k, v]];
      }),
    );
  it.each(rows)('%s config %i opens without a write and saves as the recorded pruned config (0.7 first-save form)', async (card, _i, r) => {
    const { el, fired, last } = await mount(TAGS_BY_CARD[card], structuredClone(r.config));
    expect(fired).toEqual([]);
    await openTab(el, 'Look');
    const glass = ['dark', 'light'].includes(r.config.look?.glass) ? (r.config.look.glass as string) : 'theme';
    const label = glass === 'theme' ? 'Auto' : glass === 'dark' ? 'Dark' : 'Light';
    // Picking the selected value again writes nothing (RH7b): change it away and back; the first changing save is the 0.7 form.
    await click(el, button(el, label === 'Dark' ? 'Light' : 'Dark'));
    await click(el, button(el, label));
    expect(JSON.stringify(last())).toBe(JSON.stringify(firstSave(card, r.pruned)));
  });
});

describe('picking the selected entity again writes nothing (H10 guard, every editor with an entity picker)', () => {
  const WITH_ENTITY = CARDS.filter(([, , id]) => id !== '');
  it.each(WITH_ENTITY)('%s: the same entity from the picker saves no config', async (tag, type, id) => {
    const { el, fired } = await mount(tag, config(type, id));
    await pick(el, pickers(el)[0], id);
    expect(fired).toEqual([]);
  });

  it('a different entity does write (the guard is not a dead picker)', async () => {
    const { el, fired } = await mount(TAGS.lightEditor, config(CARD_TYPES.light, 'light.bed_light'));
    await pick(el, pickers(el)[0], 'light.kitchen_lights');
    expect(fired).toHaveLength(1);
  });
});

describe('Escape inside an open picker panel (row 9)', () => {
  it('closes only the panel: the keydown does not reach the dialog around the editor', async () => {
    const { el } = await mount(TAGS.lightEditor, config(CARD_TYPES.light, 'light.bed_light'));
    let outer = 0;
    document.addEventListener('keydown', () => outer++);
    const picker = pickers(el)[0] as Picker & { shadowRoot: ShadowRoot; updateComplete: Promise<unknown> };
    await picker.updateComplete;
    const input = picker.shadowRoot.querySelector('input') as HTMLInputElement;
    input.focus();
    input.click();
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('true');
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
    input.dispatchEvent(event);
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(event.defaultPrevented).toBe(true);
    expect(outer).toBe(0);
  });
});
