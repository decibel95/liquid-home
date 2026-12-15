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

describe('picture editor', () => {
  const base = { type: CARD_TYPES.picture, entity: 'image.garden' };

  it('has Setup and Look tabs with the entity picker on image, camera, person and sensors', async () => {
    const { el } = await mount(TAGS.pictureEditor, base);
    expect($$(el, '[role=tab]').map(text)).toEqual(['Setup', 'Actions', 'Look']);
    const picker = $$(el, 'liquid-home-entity-picker')[0] as AnyEl;
    expect(picker.domains).toEqual(['image', 'camera', 'person', 'sensor', 'binary_sensor']);
    expect(picker.value).toBe('image.garden');
  });

  it('offers every option in the card defaults', async () => {
    const { el } = await mount(TAGS.pictureEditor, base);
    expect($$(el, 'button[role=radio]').map((b) => `${text(b)}:${b.getAttribute('aria-checked')}`)).toEqual([
      'Image:true',
      '4:3:false',
      '16:9:false',
      '1:1:false',
    ]);
    expect(sw(el, 'State badge').getAttribute('aria-checked')).toBe('true');
    expect(($$(el, 'input[type=text]')[0] as HTMLInputElement).value).toBe('');
  });

  it('writes the image URL, trimmed, and removes it when emptied', async () => {
    const { el, last } = await mount(TAGS.pictureEditor, base);
    const input = $$(el, 'label.field input')[0] as HTMLInputElement;
    input.value = '  /local/a.jpg ';
    input.dispatchEvent(new Event('change'));
    expect(last()).toMatchObject({ image: '/local/a.jpg' });
    input.value = '';
    input.dispatchEvent(new Event('change'));
    expect(last()).toEqual({ type: CARD_TYPES.picture, entity: 'image.garden', config_version: 1 });
  });

  it('has tap and hold action blocks on the Actions tab, written per key', async () => {
    const { el, last } = await mount(TAGS.pictureEditor, base);
    const blocks = $$(el, 'liquid-home-action-editor') as AnyEl[];
    expect(blocks.map((b) => b.spec.key)).toEqual(['tap_action', 'hold_action']);
    expect(blocks.map((b) => b.spec.fallback)).toEqual(['more-info', 'none']);
    expect(blocks[0].spec.options).toEqual(['more-info', 'navigate', 'url', 'perform-action', 'none']);
    blocks[1].dispatchEvent(new CustomEvent('value-changed', { detail: { value: 'more-info' } }));
    expect(last()).toMatchObject({ hold_action: 'more-info' });
    blocks[0].dispatchEvent(new CustomEvent('value-changed', { detail: { value: { action: 'navigate', navigation_path: '/x' } } }));
    expect(last()).toMatchObject({ tap_action: { action: 'navigate', navigation_path: '/x' } });
  });

  it('writes aspect_ratio and show_state', async () => {
    const { el, last } = await mount(TAGS.pictureEditor, base);
    radio(el, '16:9').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ aspect_ratio: '16:9' });
    sw(el, 'State badge').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ aspect_ratio: '16:9', show_state: false });
  });

  it('writes a picked entity and clears it', async () => {
    const { el, last } = await mount(TAGS.pictureEditor, base);
    const picker = $$(el, 'liquid-home-entity-picker')[0];
    picker.dispatchEvent(new CustomEvent('value-changed', { detail: { value: 'camera.door' } }));
    expect(last()).toMatchObject({ entity: 'camera.door' });
    picker.dispatchEvent(new CustomEvent('value-changed', { detail: { value: undefined } }));
    expect(last().entity).toBeUndefined();
  });
});
