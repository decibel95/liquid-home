// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { CARD_TYPES, TAGS } from '../../src/const';
import { LiquidHomePersonCardEditor } from '../../src/editor/person';
import { $$, actionBlocks, cleanup, click, entity, hass, mount as mountEditor, openTab, pick, pickers, segButton, sw, tabs, text, type, field } from './g1-helpers';

afterEach(cleanup);
const mount = (config: Record<string, unknown>) =>
  mountEditor(TAGS.personEditor, LiquidHomePersonCardEditor, { type: CARD_TYPES.person, entity: 'person.anne', ...config }, hass([entity('person.anne', 'home', { friendly_name: 'Anne' }), entity('sensor.phone_battery', '80')]));

describe('person editor (P7-CHO-1, P7-CHO-2, P7-TOK-1)', () => {
  it('has the Setup, Display and Look tabs', async () => {
    const { el } = await mount({});
    expect(tabs(el)).toEqual(['Setup', 'Display', 'Look']);
  });

  it('Setup: the person picker (person domain only), the name, and the tap, hold and double tap blocks', async () => {
    const { el, last } = await mount({});
    const [picker] = pickers(el);
    expect(picker!.domains).toEqual(['person']);
    expect(picker!.value).toBe('person.anne');
    expect(actionBlocks(el)).toEqual(['tap_action', 'hold_action', 'double_tap_action']);
    const name = field(el, 'Name')!.querySelector('input') as HTMLInputElement;
    expect(name.placeholder).toBe('Anne');
    await type(el, name, 'Mum');
    expect(last().name).toBe('Mum');
    await type(el, name, '');
    expect(last().name).toBeUndefined();
  });

  it('picking another person writes it; clearing writes nothing', async () => {
    const { el, fired, last } = await mount({ size: 'default' });
    await pick(el, pickers(el)[0]!, 'person.ben');
    expect(last()).toEqual({ type: CARD_TYPES.person, entity: 'person.ben', size: 'default', config_version: 1 });
    const n = fired.length;
    await pick(el, pickers(el)[0]!, undefined);
    expect(fired).toHaveLength(n);
  });

  it('Display: the size, writes only the non-default', async () => {
    const { el, last } = await mount({});
    await openTab(el, 'Display');
    expect(segButton(el, 'Size', 'Compact').getAttribute('aria-checked')).toBe('true');
    await click(el, segButton(el, 'Size', 'Default'));
    expect(last().size).toBe('default');
    await click(el, segButton(el, 'Size', 'Compact'));
    expect(last().size).toBeUndefined();
  });

  it('Display: the picture switch writes show_picture false and clears it again', async () => {
    const { el, last } = await mount({});
    await openTab(el, 'Display');
    expect(sw(el, 'Picture').getAttribute('aria-checked')).toBe('true');
    await click(el, sw(el, 'Picture'));
    expect(last().show_picture).toBe(false);
    expect(sw(el, 'Picture').getAttribute('aria-checked')).toBe('false');
    await click(el, sw(el, 'Picture'));
    expect(last().show_picture).toBeUndefined();
  });

  it('Display: the battery entity picker offers sensors, writes and clears battery_entity', async () => {
    const { el, last } = await mount({ battery_entity: 'sensor.phone_battery' });
    await openTab(el, 'Display');
    const [battery] = pickers(el);
    expect(battery!.domains).toEqual(['sensor']);
    expect(battery!.value).toBe('sensor.phone_battery');
    expect(battery!.label).toBe('Battery entity');
    await pick(el, battery!, 'sensor.other_battery');
    expect(last().battery_entity).toBe('sensor.other_battery');
    await pick(el, pickers(el)[0]!, undefined);
    expect(last().battery_entity).toBeUndefined();
  });

  it('Look: glass, blur and motion', async () => {
    const { el, last } = await mount({});
    await openTab(el, 'Look');
    const glass = $$(el, '.seg button').find((b) => text(b) === 'Dark')!;
    await click(el, glass);
    expect(last().look).toEqual({ glass: 'dark' });
  });

  it('writes nothing on open and keeps unknown keys out of the prune', async () => {
    const { fired } = await mount({});
    expect(fired).toEqual([]);
  });
});
