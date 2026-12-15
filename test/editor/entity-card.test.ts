// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { CARD_TYPES, TAGS } from '../../src/const';
import { LiquidHomeEntityCardEditor } from '../../src/editor/entity';
import { $$, actionBlocks, cleanup, click, entity, field, hass, mount as mountEditor, openTab, pick, pickers, segButton, tabs, text, type } from './g1-helpers';

afterEach(cleanup);
const mount = (config: Record<string, unknown>) =>
  mountEditor(TAGS.entityEditor, LiquidHomeEntityCardEditor, { type: CARD_TYPES.entity, entity: 'timer.laundry', ...config }, hass([entity('timer.laundry', 'idle', { friendly_name: 'Laundry' })]));

describe('entity editor (P7-CHO-5)', () => {
  it('has the Setup, Display and Look tabs', async () => {
    expect(tabs((await mount({})).el)).toEqual(['Setup', 'Display', 'Actions', 'Look']);
  });

  it('Setup: any domain in the entity picker, name, icon picker and the three action blocks', async () => {
    const { el, last } = await mount({});
    const [entityPicker, iconPicker] = [pickers(el)[0]!, pickers(el, 'icon')[0]!];
    expect(entityPicker.domains).toEqual([]);
    expect(entityPicker.value).toBe('timer.laundry');
    const name = field(el, 'Name')!.querySelector('input') as HTMLInputElement;
    expect(name.placeholder).toBe('Laundry');
    await type(el, name, 'Dryer');
    expect(last().name).toBe('Dryer');
    await pick(el, iconPicker, ' gauge ');
    expect(last().icon).toBe('gauge');
    await pick(el, pickers(el, 'icon')[0]!, undefined);
    expect(last().icon).toBeUndefined();
  });

  it('Setup: the behaviour line is read only and follows the domain', async () => {
    const line = (el: Parameters<typeof text>[0]) => text((el as HTMLElement).shadowRoot!.querySelector('[data-behaviour]'));
    const timer = await mount({});
    expect(line(timer.el)).toBe('Value (from the timer domain)');
    expect(timer.el.shadowRoot!.querySelector('[data-behaviour]')!.getAttribute('data-behaviour')).toBe('value');
    expect(line((await mount({ entity: 'input_boolean.guest' })).el)).toBe('Switch (from the input_boolean domain)');
    expect(line((await mount({ entity: 'button.router' })).el)).toBe('Press (from the button domain)');
    expect((await mount({ entity: '' })).el.shadowRoot!.querySelector('[data-behaviour]')).toBeNull();
  });

  it('picking another entity writes it; clearing writes nothing', async () => {
    const { el, fired, last } = await mount({ size: 'default', icon: 'gauge' });
    await pick(el, pickers(el)[0]!, 'counter.coffees');
    expect(last()).toMatchObject({ entity: 'counter.coffees', size: 'default', icon: 'gauge' });
    const n = fired.length;
    await pick(el, pickers(el)[0]!, undefined);
    expect(fired).toHaveLength(n);
  });

  it('Display: the size, with the hint that only timer and counter have default controls', async () => {
    const { el, last } = await mount({});
    await openTab(el, 'Display');
    await click(el, segButton(el, 'Size', 'Default'));
    expect(last().size).toBe('default');
    expect(text(el.shadowRoot!.querySelector('.body .hint'))).toContain('timer');
    await click(el, segButton(el, 'Size', 'Compact'));
    expect(last().size).toBeUndefined();
  });

  it('Actions: the tap, hold and double tap blocks stay mounted, shown only on the Actions tab', async () => {
    const { el } = await mount({});
    expect(actionBlocks(el)).toEqual(['tap_action', 'hold_action', 'double_tap_action']);
    const wrap = () => (el.shadowRoot!.querySelector('liquid-home-action-editor')!.parentElement as HTMLElement).style.display;
    expect(wrap()).toBe('none');
    await openTab(el, 'Actions');
    expect(wrap()).toBe('');
  });

  it('the toggle action is offered for a toggle domain only', async () => {
    const options = (el: Parameters<typeof actionBlocks>[0]) => ($$(el, 'liquid-home-action-editor')[0] as unknown as { spec: { options: string[] } }).spec.options;
    expect(options((await mount({})).el)).not.toContain('toggle');
    expect(options((await mount({ entity: 'button.router' })).el)).not.toContain('toggle');
    expect(options((await mount({ entity: 'input_boolean.guest' })).el)).toContain('toggle');
  });

  it('Look: glass', async () => {
    const { el, last } = await mount({});
    await openTab(el, 'Look');
    await click(el, $$(el, '.seg button').find((b) => text(b) === 'Light')!);
    expect(last().look).toEqual({ glass: 'light' });
  });

  it('writes nothing on open', async () => {
    expect((await mount({})).fired).toEqual([]);
  });
});
