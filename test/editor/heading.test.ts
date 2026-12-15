// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { CARD_TYPES, TAGS } from '../../src/const';
import { LiquidHomeHeadingCardEditor } from '../../src/editor/heading';
import { $$, button, cleanup, click, entity, field, hass, mount as mountEditor, openTab, pick, pickers, segButton, tabs, text, type } from './g1-helpers';

afterEach(cleanup);
const states = [entity('light.group', 'on', { friendly_name: 'Lights' }), entity('sensor.temp', '21', { friendly_name: 'Temperature' }), entity('sensor.hum', '54', { friendly_name: 'Humidity' }), entity('person.anne', 'home', { friendly_name: 'Anne' })];
const mount = (config: Record<string, unknown>) => mountEditor(TAGS.headingEditor, LiquidHomeHeadingCardEditor, { type: CARD_TYPES.heading, title: 'Living Room', ...config }, hass(states));
const title = (el: Parameters<typeof field>[0]) => field(el, 'Title')!.querySelector('input') as HTMLInputElement;

describe('heading editor (P7-CHO-4, P7-TOK-3)', () => {
  it('has the Setup and Look tabs', async () => {
    expect(tabs((await mount({})).el)).toEqual(['Setup', 'Look']);
  });

  it('title: shows the text and writes it, including an empty one', async () => {
    const { el, last } = await mount({});
    expect(title(el).value).toBe('Living Room');
    await type(el, title(el), 'Garden');
    expect(last().title).toBe('Garden');
    await type(el, title(el), '');
    expect(last().title).toBeUndefined();
  });

  it('style: Title is the default and not written, Subtitle is', async () => {
    const { el, last } = await mount({});
    expect(segButton(el, 'Style', 'Title').getAttribute('aria-checked')).toBe('true');
    await click(el, segButton(el, 'Style', 'Subtitle'));
    expect(last().style).toBe('subtitle');
    await click(el, segButton(el, 'Style', 'Title'));
    expect(last().style).toBeUndefined();
  });

  it('icon: the icon picker writes and clears', async () => {
    const { el, last } = await mount({ icon: 'sofa' });
    expect(pickers(el, 'icon')[0]!.value).toBe('sofa');
    await pick(el, pickers(el, 'icon')[0]!, 'sprout');
    expect(last().icon).toBe('sprout');
    await pick(el, pickers(el, 'icon')[0]!, undefined);
    expect(last().icon).toBeUndefined();
  });

  it('tap opens: the path writes, trims and clears', async () => {
    const { el, last } = await mount({ navigation_path: '/home/living-room' });
    const input = field(el, 'Tap opens')!.querySelector('input') as HTMLInputElement;
    expect(input.value).toBe('/home/living-room');
    await type(el, input, '  /home/garden ');
    expect(last().navigation_path).toBe('/home/garden');
    await type(el, input, '');
    expect(last().navigation_path).toBeUndefined();
  });

  it('right side: None, Text, Figures and Badges, and only the open one shows its fields', async () => {
    const { el, last } = await mount({});
    expect(['None', 'Text', 'Figures', 'Badges'].map((v) => segButton(el, 'Right side', v).getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false']);
    expect(pickers(el)).toHaveLength(0);
    await click(el, segButton(el, 'Right side', 'Text'));
    expect(last().right).toBe('text');
    expect(pickers(el).map((p) => p.label)).toEqual(['Text from entity']);
    await click(el, segButton(el, 'Right side', 'Figures'));
    expect(pickers(el).map((p) => p.label)).toEqual(['Add sensor']);
    await click(el, segButton(el, 'Right side', 'Badges'));
    expect(pickers(el).map((p) => p.label)).toEqual(['Add entity']);
    await click(el, segButton(el, 'Right side', 'None'));
    expect(last().right).toBeUndefined();
    expect(pickers(el)).toHaveLength(0);
  });

  it('text: the entity picker offers every domain and writes text_entity', async () => {
    const { el, last } = await mount({ right: 'text', text_entity: 'light.group' });
    const [picker] = pickers(el);
    expect(picker!.domains).toEqual([]);
    expect(picker!.value).toBe('light.group');
    await pick(el, picker!, 'sensor.temp');
    expect(last().text_entity).toBe('sensor.temp');
    await pick(el, pickers(el)[0]!, undefined);
    expect(last().text_entity).toBeUndefined();
  });

  it('figures: sensors only, add, move and remove', async () => {
    const { el, last } = await mount({ right: 'figures', figures: ['sensor.temp'] });
    expect(pickers(el)[0]!.domains).toEqual(['sensor', 'binary_sensor']);
    expect(pickers(el)[0]!.exclude).toEqual(['sensor.temp']);
    await pick(el, pickers(el)[0]!, 'sensor.hum');
    expect(last().figures).toEqual(['sensor.temp', 'sensor.hum']);
    await click(el, button(el, 'Move Humidity up'));
    expect(last().figures).toEqual(['sensor.hum', 'sensor.temp']);
    await click(el, button(el, 'Remove Temperature'));
    expect(last().figures).toEqual(['sensor.hum']);
    await click(el, button(el, 'Remove Humidity'));
    expect(last().figures).toBeUndefined();
  });

  it('badges: any domain, add and remove, an object chip is kept', async () => {
    const chip = { entity: 'sensor.temp', name: 'Cold' };
    const { el, last } = await mount({ right: 'badges', badges: [chip] });
    expect(pickers(el)[0]!.domains).toEqual([]);
    await pick(el, pickers(el)[0]!, 'person.anne');
    expect(last().badges).toEqual([chip, 'person.anne']);
    await click(el, button(el, 'Move Anne up'));
    expect(last().badges).toEqual(['person.anne', chip]);
  });

  it('the lists of the other modes are kept while another mode is open', async () => {
    const { el, last } = await mount({ right: 'figures', figures: ['sensor.temp'], badges: ['person.anne'] });
    await click(el, segButton(el, 'Right side', 'Badges'));
    expect(last()).toMatchObject({ right: 'badges', figures: ['sensor.temp'], badges: ['person.anne'] });
  });

  it('Look: glass', async () => {
    const { el, last } = await mount({});
    await openTab(el, 'Look');
    await click(el, $$(el, '.seg button').find((b) => text(b) === 'Dark')!);
    expect(last().look).toEqual({ glass: 'dark' });
  });

  it('Look shows only the glass segment, and all of it with badges on the right', async () => {
    const plain = await mount({});
    await openTab(plain.el, 'Look');
    expect($$(plain.el, '.seg')).toHaveLength(1);
    expect($$(plain.el, '[data-preset-number]')).toHaveLength(0);
    const badges = await mount({ right: 'badges' });
    await openTab(badges.el, 'Look');
    expect($$(badges.el, '[data-preset-number]').length).toBeGreaterThan(0);
  });

  it('writes nothing on open', async () => {
    expect((await mount({ right: 'text', text_entity: 'light.group' })).fired).toEqual([]);
  });
});
