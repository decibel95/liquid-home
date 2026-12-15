// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import '../../src/index';
import { CARD_TYPES, TAGS } from '../../src/const';

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;

const ent = (id: string, state = 'on') => ({ entity_id: id, state, attributes: { friendly_name: id }, last_changed: '', last_updated: '' });
const hass = (language = 'en') =>
  ({ states: Object.fromEntries(["camera.door", "image.garden", "todo.shopping_list", "sensor.t"].map((id) => [id, ent(id)])), entities: {}, devices: {}, language, locale: { language }, themes: {}, config: {} }) as unknown as HomeAssistant;

const mounted: AnyEl[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

async function mount(tag: string, config: Cfg, language = 'en') {
  const el = document.createElement(tag) as AnyEl;
  const fired: Cfg[] = [];
  el.addEventListener('config-changed', (e) => fired.push((e as CustomEvent).detail.config));
  el.hass = hass(language);
  el.setConfig(config);
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return { el, fired, last: () => fired[fired.length - 1] };
}

const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (n: Element) => n.textContent!.replace(/\s+/g, ' ').trim();
const sw = (el: AnyEl, label: string) => $$(el, 'button[role=switch]').find((x) => x.getAttribute('aria-label') === label) as HTMLButtonElement;
const radio = (el: AnyEl, label: string) => $$(el, 'button[role=radio]').find((x) => text(x) === label) as HTMLButtonElement;
const checked = (el: AnyEl) => $$(el, 'button[role=radio]').filter((b) => b.getAttribute('aria-checked') === 'true').map(text);

describe('todo editor', () => {
  const base = { type: CARD_TYPES.todo, entity: 'todo.shopping_list' };

  it('has Setup and Look tabs with the entity picker on the todo domain', async () => {
    const { el } = await mount(TAGS.todoEditor, base);
    expect($$(el, '[role=tab]').map(text)).toEqual(['Setup', 'Look']);
    const picker = $$(el, 'liquid-home-entity-picker')[0] as AnyEl;
    expect(picker.domains).toEqual(['todo']);
    expect(picker.value).toBe('todo.shopping_list');
  });

  it('offers every option in the card defaults', async () => {
    const { el } = await mount(TAGS.todoEditor, base);
    expect($$(el, 'button[role=radio]').map((b) => `${text(b)}:${b.getAttribute('aria-checked')}`)).toEqual(['Collapsed:true', 'Hidden:false']);
    expect(sw(el, 'Add field').getAttribute('aria-checked')).toBe('true');
    expect(sw(el, 'Due dates').getAttribute('aria-checked')).toBe('true');
  });

  it('writes completed, show_add and show_due, and prunes them at the default', async () => {
    const { el, last } = await mount(TAGS.todoEditor, base);
    radio(el, 'Hidden').click();
    await el.updateComplete;
    expect(last()).toEqual({ type: CARD_TYPES.todo, entity: 'todo.shopping_list', completed: 'hidden', config_version: 1 });
    sw(el, 'Add field').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ completed: 'hidden', show_add: false });
    sw(el, 'Due dates').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ show_add: false, show_due: false });
    radio(el, 'Collapsed').click();
    await el.updateComplete;
    sw(el, 'Add field').click();
    await el.updateComplete;
    sw(el, 'Due dates').click();
    await el.updateComplete;
    expect(last()).toEqual({ type: CARD_TYPES.todo, entity: 'todo.shopping_list', config_version: 1 });
  });

  it('writes the name and shows the Dutch words', async () => {
    const { el, last } = await mount(TAGS.todoEditor, { ...base, completed: 'hidden' }, 'nl');
    expect(checked(el)).toEqual(['Verborgen']);
    expect(sw(el, 'Toevoegveld').getAttribute('aria-checked')).toBe('true');
    const name = $$(el, 'label.field input')[0] as HTMLInputElement;
    name.value = 'Boodschappen';
    name.dispatchEvent(new Event('change'));
    expect(last()).toMatchObject({ name: 'Boodschappen', completed: 'hidden' });
  });
});
