// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { CARD_TYPES, TAGS } from '../../src/const';
import { LiquidHomeChipsCardEditor } from '../../src/editor/chips';
import { $$, button, cleanup, click, entity, hass, mount as mountEditor, openTab, pick, pickers, tabs, text } from './g1-helpers';

afterEach(cleanup);
const states = [entity('person.anne', 'home', { friendly_name: 'Anne' }), entity('sensor.inside', '21', { friendly_name: 'Inside' }), entity('light.lamp', 'on', { friendly_name: 'Lamp' })];
const mount = (config: Record<string, unknown>) => mountEditor(TAGS.chipsEditor, LiquidHomeChipsCardEditor, { type: CARD_TYPES.chips, ...config }, hass(states));
const rows = (el: Parameters<typeof $$>[0]) => $$(el, '[data-row]');

describe('chips editor (P7-CHO-3)', () => {
  it('has the Setup and Look tabs', async () => {
    expect(tabs((await mount({})).el)).toEqual(['Setup', 'Look']);
  });

  it('lists the chips in order with their names', async () => {
    const { el } = await mount({ entities: ['person.anne', 'sensor.inside'] });
    expect(rows(el).map((r) => text(r.querySelector('span')))).toEqual(['Anne', 'Inside']);
  });

  it('the picker offers every domain and leaves out the chips already there', async () => {
    const { el } = await mount({ entities: ['person.anne', { entity: 'sensor.inside', name: 'X' }] });
    const [picker] = pickers(el);
    expect(picker!.domains).toEqual([]);
    expect(picker!.exclude).toEqual(['person.anne', 'sensor.inside']);
    expect(picker!.label).toBe('Add entity');
  });

  it('adding writes the id at the end; clearing the picker writes nothing', async () => {
    const { el, fired, last } = await mount({ entities: ['person.anne'] });
    await pick(el, pickers(el)[0]!, 'light.lamp');
    expect(last().entities).toEqual(['person.anne', 'light.lamp']);
    const n = fired.length;
    await pick(el, pickers(el)[0]!, undefined);
    expect(fired).toHaveLength(n);
  });

  it('removing a chip writes the rest, and the last one removes the key', async () => {
    const { el, last } = await mount({ entities: ['person.anne', 'light.lamp'] });
    await click(el, button(el, 'Remove Anne'));
    expect(last().entities).toEqual(['light.lamp']);
    await click(el, button(el, 'Remove Lamp'));
    expect(last().entities).toBeUndefined();
    expect(last()).toEqual({ type: CARD_TYPES.chips, config_version: 1 });
  });

  it('moving up and down reorders, and the ends are disabled', async () => {
    const { el, last } = await mount({ entities: ['person.anne', 'sensor.inside', 'light.lamp'] });
    expect((button(el, 'Move Anne up') as HTMLButtonElement).disabled).toBe(true);
    expect((button(el, 'Move Lamp down') as HTMLButtonElement).disabled).toBe(true);
    await click(el, button(el, 'Move Lamp up'));
    expect(last().entities).toEqual(['person.anne', 'light.lamp', 'sensor.inside']);
    await click(el, button(el, 'Move Anne down'));
    expect(last().entities).toEqual(['light.lamp', 'person.anne', 'sensor.inside']);
  });

  it('a chip that is a badge config keeps every option when moved and says so', async () => {
    const badge = { entity: 'sensor.inside', name: 'Indoors', show_state: false, tap_action: 'none' };
    const { el, last } = await mount({ entities: [badge, 'light.lamp'] });
    expect(text(rows(el)[0]!)).toContain('(options in YAML)');
    expect(text(rows(el)[1]!)).not.toContain('(options in YAML)');
    await click(el, button(el, 'Move Inside down'));
    expect(last().entities).toEqual(['light.lamp', badge]);
  });

  it('Look: writes the look of the row', async () => {
    const { el, last } = await mount({});
    await openTab(el, 'Look');
    await click(el, $$(el, '.seg button').find((b) => text(b) === 'Light')!);
    expect(last().look).toEqual({ glass: 'light' });
  });

  it('writes nothing on open', async () => {
    expect((await mount({ entities: ['person.anne'] })).fired).toEqual([]);
  });
});
