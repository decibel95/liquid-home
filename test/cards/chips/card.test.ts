// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import { defaultConfig, normalizeConfig, pruneConfig, LiquidHomeChipsCard } from '../../../src/cards/chips';
import { badgeConfig } from '../../../src/cards/chips/badges';
import { chipEntity, isChipEntity, normalizeItems } from '../../../src/cards/chips/config';
import { STEPS } from '../../../src/cards/chips/migrate';

type El = LiquidHomeChipsCard & HTMLElement;
type Badge = HTMLElement & { _config?: Record<string, any>; hass?: HomeAssistant };
const WORDS: Record<string, string> = { home: 'Home', not_home: 'Away' };
const ent = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

function makeHass(states: HassEntity[]): HomeAssistant {
  return {
    states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
    entities: {},
    devices: {},
    language: 'en',
    locale: { language: 'en' },
    config: { unit_system: { temperature: '°C' } },
    themes: { darkMode: true },
    formatEntityState: (s: HassEntity) => WORDS[s.state] ?? s.state,
    callService: async () => undefined,
  } as unknown as HomeAssistant;
}
const STATES = [ent('person.anne', 'home', { friendly_name: 'Anne' }), ent('sensor.inside', '21.4', { friendly_name: 'Inside', unit_of_measurement: '°C', device_class: 'temperature' }), ent('light.a', 'on', { friendly_name: 'Lamp' })];

const mounted: El[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});
async function mount(config: Record<string, unknown>, states = STATES) {
  const el = document.createElement(TAGS.chips) as El;
  el.setConfig({ type: CARD_TYPES.chips, ...config });
  el.hass = makeHass(states);
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return el;
}
const badges = (el: El) => [...el.shadowRoot!.querySelectorAll("liquid-home-badge")] as unknown as Badge[];

describe('config', () => {
  it('has the documented defaults', () => {
    expect(customElements.get(TAGS.chips)).toBe(LiquidHomeChipsCard);
    expect(Object.keys(defaultConfig)).toEqual(['type', 'entities', 'look', 'config_version']);
  });
  it('checks its entities option: a list or nothing', () => {
    const card = new LiquidHomeChipsCard();
    expect(() => card.setConfig({ entities: 'light.a' })).toThrow('list');
    expect(() => card.setConfig({ entities: { a: 1 } })).toThrow();
    expect(() => card.setConfig({ entities: ['light.a'] })).not.toThrow();
    expect(() => card.setConfig({})).not.toThrow();
    expect(() => card.setConfig(undefined as never)).not.toThrow();
  });
  it('entity ids', () => {
    for (const ok of ['light.a', 'sensor.a_b1']) expect(isChipEntity(ok)).toBe(true);
    for (const bad of ['Light.a', 'light', 'light.', '.a', 'a b.c', 5, undefined]) expect(isChipEntity(bad)).toBe(false);
  });
  it('keeps ids and badge configs in order, drops the rest', () => {
    const src = { entity: 'sensor.t', name: 'T', tap_action: 'none' };
    const items = normalizeItems(['light.a', 'bad', src, { name: 'x' }, 5, null, ['light.b'], 'person.b']);
    expect(items).toEqual(['light.a', { entity: 'sensor.t', name: 'T', tap_action: 'none' }, 'person.b']);
    expect(items[1]).not.toBe(src);
    expect(normalizeItems('light.a')).toEqual([]);
    expect(normalizeItems(undefined)).toEqual([]);
    expect(chipEntity('light.a')).toBe('light.a');
    expect(chipEntity({ entity: 'light.b' })).toBe('light.b');
  });
  it('fills every default and stamps the version', () => {
    expect(normalizeConfig({})).toEqual({ type: CARD_TYPES.chips, entities: [], look: { glass: 'theme', blur: 30, motion: 'rich' }, config_version: 1 });
    expect(normalizeConfig({ entities: ['light.a', 'bad', 5] })).toMatchObject({ entities: ['light.a'] });
  });
  it('prunes to the changed options', () => {
    const base = { type: CARD_TYPES.chips, config_version: 1 };
    expect(pruneConfig(normalizeConfig({}))).toEqual(base);
    expect(pruneConfig(normalizeConfig({ entities: ['light.a', { entity: 'sensor.t', name: 'T' }], look: { glass: 'dark' } }))).toEqual({ ...base, entities: ['light.a', { entity: 'sensor.t', name: 'T' }], look: { glass: 'dark' } });
  });
  it('migrates: an unversioned config is only stamped', () => {
    expect(migrateConfig({ type: CARD_TYPES.chips }).config_version).toBe(1);
    expect(STEPS[0]({ entities: [] })).toEqual({ entities: [], config_version: 1 });
    expect(Object.keys(STEPS)).toEqual(['0']);
  });
  it('offers a stub config of its own type', () => {
    expect(LiquidHomeChipsCard.getStubConfig(undefined)).toEqual({ type: CARD_TYPES.chips, entities: ['sensor.example'], config_version: 1 });
    expect(LiquidHomeChipsCard.getStubConfig({ states: { 'light.a': {}, 'light.b': {}, 'light.c': {}, 'light.d': {} } } as never)).toMatchObject({ entities: ['light.a', 'light.b', 'light.c'] });
  });
});

describe('badge config', () => {
  it('a string is the entity of a badge of the badge type, with the row look', () => {
    expect(badgeConfig('light.a')).toEqual({ type: CARD_TYPES.badge, entity: 'light.a' });
    expect(badgeConfig('light.a', { glass: 'dark' })).toEqual({ type: CARD_TYPES.badge, look: { glass: 'dark' }, entity: 'light.a' });
  });
  it('every option of an object passes through and its own look wins', () => {
    expect(badgeConfig({ entity: 'sensor.t', name: 'T', show_state: false, tap_action: { action: 'none' }, look: { glass: 'light' } }, { glass: 'dark', blur: 10 })).toEqual({
      type: CARD_TYPES.badge,
      look: { glass: 'light' },
      entity: 'sensor.t',
      name: 'T',
      show_state: false,
      tap_action: { action: 'none' },
    });
  });
});

describe('the row (P7-TOK-2, P7-CHO-3 A)', () => {
  it('is one liquid-home-badge per entity, in order, with no glass behind the row', async () => {
    const el = await mount({ entities: ['person.anne', 'sensor.inside', 'light.a'] });
    const list = badges(el);
    expect(list.map((b) => b._config!.entity)).toEqual(['person.anne', 'sensor.inside', 'light.a']);
    expect(el.shadowRoot!.querySelector('.rim')).toBeNull();
    expect(el.shadowRoot!.querySelector('.lc')).toBeNull();
    expect(el.shadowRoot!.querySelector('ha-card')).toBeNull();
    expect(el.shadowRoot!.querySelector('.chips')!.getAttribute('role')).toBe('group');
  });

  it('wraps with a gap of 8', () => {
    const css = (LiquidHomeChipsCard.styles as unknown as Array<{ cssText?: string }>).map((s) => s.cssText ?? '').join('');
    expect(css).toMatch(/\.chips\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap;[^}]*gap:\s*8px/);
  });

  it('every badge gets the hass and draws its own state', async () => {
    const el = await mount({ entities: ['person.anne'] });
    const badge = badges(el)[0]!;
    expect(badge.hass).toBe(el.hass);
    await (badge as unknown as { updateComplete: Promise<void> }).updateComplete;
    expect(badge.shadowRoot!.textContent).toContain('Anne');
    expect(badge.shadowRoot!.textContent).toContain('Home');
  });

  it('badges keep their own options: name, show switches, actions and look', async () => {
    const el = await mount({ entities: [{ entity: 'sensor.inside', name: 'Indoors', show_name: false, tap_action: 'none', look: { glass: 'light' } }], look: { glass: 'dark' } });
    const cfg = badges(el)[0]!._config!;
    expect(cfg).toMatchObject({ entity: 'sensor.inside', name: 'Indoors', show_name: false, tap_action: 'none', look: { glass: 'light' } });
    await (badges(el)[0] as unknown as { updateComplete: Promise<void> }).updateComplete;
    expect(badges(el)[0]!.shadowRoot!.querySelector('.rim')!.classList.contains('g-light')).toBe(true);
  });

  it('the look of the row reaches the badges that have none of their own', async () => {
    const el = await mount({ entities: ['person.anne'], look: { glass: 'light', blur: 12, motion: 'minimal' } });
    expect(badges(el)[0]!._config!.look).toEqual({ glass: 'light', blur: 12, motion: 'minimal' });
  });

  it('a tap on a badge opens more-info of its entity', async () => {
    const el = await mount({ entities: ['person.anne'] });
    const badge = badges(el)[0]!;
    await (badge as unknown as { updateComplete: Promise<void> }).updateComplete;
    const events: unknown[] = [];
    el.addEventListener('hass-more-info', (e) => events.push((e as CustomEvent).detail));
    (badge.shadowRoot!.querySelector('button') as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual([{ entityId: 'person.anne' }]);
  });

  it('a redraw keeps the badge elements and does not set an unchanged config again', async () => {
    const el = await mount({ entities: ['person.anne', 'light.a'] });
    const first = badges(el);
    const cfgs = first.map((b) => b._config);
    el.hass = makeHass([...STATES, ent('sensor.other', '1')]);
    await el.updateComplete;
    const again = badges(el);
    expect(again).toEqual(first);
    expect(again.map((b) => b._config)).toEqual(cfgs);
    expect(again[0]!._config).toBe(cfgs[0]);
  });

  it('a new config list updates the badges in place', async () => {
    const el = await mount({ entities: ['person.anne', 'light.a'] });
    el.setConfig({ entities: ['light.a'] });
    await el.updateComplete;
    expect(badges(el).map((b) => b._config!.entity)).toEqual(['light.a']);
    el.setConfig({ entities: ['sensor.inside', 'light.a', 'person.anne'] });
    await el.updateComplete;
    expect(badges(el).map((b) => b._config!.entity)).toEqual(['sensor.inside', 'light.a', 'person.anne']);
  });

  it('a changed row look reaches the badges', async () => {
    const el = await mount({ entities: ['person.anne'], look: { glass: 'dark' } });
    el.setConfig({ entities: ['person.anne'], look: { glass: 'light' } });
    await el.updateComplete;
    expect(badges(el)[0]!._config!.look.glass).toBe('light');
  });

  it('an empty list draws an empty row; before hass nothing draws', async () => {
    expect(badges(await mount({ entities: [] }))).toEqual([]);
    const el = document.createElement(TAGS.chips) as El;
    el.setConfig({ entities: ['light.a'] });
    document.body.append(el);
    mounted.push(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.chips')).toBeNull();
  });

  it('grid options: the full width, one row', async () => {
    expect((await mount({})).getGridOptions()).toEqual({ columns: 12, rows: 1, min_columns: 4 });
    expect((await mount({})).getCardSize()).toBe(1);
  });

  it('getConfigElement makes the editor', async () => {
    expect((await LiquidHomeChipsCard.getConfigElement()).localName).toBe(TAGS.chipsEditor);
  });
});
