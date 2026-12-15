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

describe('camera editor', () => {
  const base = { type: CARD_TYPES.camera, entity: 'camera.door' };

  it('has Setup and Look tabs with the entity picker on the camera domain', async () => {
    const { el } = await mount(TAGS.cameraEditor, base);
    expect($$(el, '[role=tab]').map(text)).toEqual(['Setup', 'Actions', 'Look']);
    const picker = $$(el, 'liquid-home-entity-picker')[0] as AnyEl;
    expect(picker.domains).toEqual(['camera']);
    expect(picker.value).toBe('camera.door');
  });

  it('offers every option in the card defaults: the view and the name row', async () => {
    const { el } = await mount(TAGS.cameraEditor, base);
    expect($$(el, 'button[role=radio]').map(text)).toEqual(['Live', 'Snapshot']);
    expect(checked(el)).toEqual(['Live']);
    expect(sw(el, 'Name row').getAttribute('aria-checked')).toBe('true');
  });

  it('has tap and hold action blocks on the Actions tab, written per key', async () => {
    const { el, last } = await mount(TAGS.cameraEditor, base);
    const blocks = $$(el, 'liquid-home-action-editor') as AnyEl[];
    expect(blocks.map((b) => b.spec.key)).toEqual(['tap_action', 'hold_action']);
    expect(blocks.map((b) => b.spec.fallback)).toEqual(['more-info', 'none']);
    blocks[0].dispatchEvent(new CustomEvent('value-changed', { detail: { value: 'none' } }));
    expect(last()).toMatchObject({ tap_action: 'none' });
    blocks[1].dispatchEvent(new CustomEvent('value-changed', { detail: { value: undefined } }));
    expect(last().hold_action).toBeUndefined();
  });

  it('writes view and show_name, and prunes them again at the default', async () => {
    const { el, last } = await mount(TAGS.cameraEditor, base);
    radio(el, 'Snapshot').click();
    await el.updateComplete;
    expect(last()).toEqual({ type: CARD_TYPES.camera, entity: 'camera.door', view: 'snapshot', config_version: 1 });
    sw(el, 'Name row').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ view: 'snapshot', show_name: false });
    radio(el, 'Live').click();
    await el.updateComplete;
    sw(el, 'Name row').click();
    await el.updateComplete;
    expect(last()).toEqual({ type: CARD_TYPES.camera, entity: 'camera.door', config_version: 1 });
  });

  it('shows the saved options and the Dutch words', async () => {
    const { el } = await mount(TAGS.cameraEditor, { ...base, view: 'snapshot', show_name: false }, 'nl');
    expect(checked(el)).toEqual(['Momentopname']);
    expect(sw(el, 'Naamrij').getAttribute('aria-checked')).toBe('false');
  });
});
