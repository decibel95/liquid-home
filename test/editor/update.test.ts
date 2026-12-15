// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import '../../src/editor/index';
import anchors from '../../docs/anchors.json';
import { CARD_TYPES, DOCS_URL, TAGS } from '../../src/const';
import { defaultConfig } from '../../src/cards/update/config';
import { updateFixtures } from '../cards/update/fixtures';

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;

const hass = (language = 'en'): HomeAssistant =>
  ({ states: Object.fromEntries(Object.values(updateFixtures).map((s: HassEntity) => [s.entity_id, s])), entities: {}, devices: {}, areas: {}, language, locale: { language }, config: {}, themes: { darkMode: true } }) as unknown as HomeAssistant;

const mounted: AnyEl[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

async function mount(config: Cfg, h: HomeAssistant = hass()) {
  const el = document.createElement(TAGS.updateEditor) as AnyEl;
  const fired: Cfg[] = [];
  el.addEventListener('config-changed', (e) => fired.push((e as CustomEvent).detail.config));
  el.hass = h;
  el.setConfig(config);
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return { el, last: () => fired[fired.length - 1] };
}

const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (n: Element) => n.textContent!.replace(/\s+/g, ' ').trim();
async function click(el: AnyEl, b: HTMLElement) {
  b.click();
  await el.updateComplete;
}
const tab = (el: AnyEl, i: number) => click(el, $$(el, '[role="tab"]')[i]);
const base = { type: CARD_TYPES.update, entity: 'update.home_assistant_core' };

describe('update editor', () => {
  it('has Setup, Controls and Look, and an update entity picker', async () => {
    const { el } = await mount(base);
    expect($$(el, '[role="tab"]').map(text)).toEqual(['Setup', 'Controls', 'Look']);
    expect(($$(el, 'liquid-home-entity-picker')[0] as AnyEl).domains).toEqual(['update']);
  });

  it('has a switch for every option, each writing the opposite of its default and back', async () => {
    const options = Object.keys(defaultConfig).filter((k) => !['type', 'entity', 'look', 'config_version'].includes(k));
    expect(options.sort()).toEqual(['ask', 'backup', 'hide_up_to_date', 'skip']);
    const { el, last } = await mount(base);
    await tab(el, 1);
    const names = ['Ask before installing', 'Back up first, default', 'Skip button', 'Hide when up to date'];
    expect($$(el, '[role="switch"]').map((s) => s.getAttribute('aria-label'))).toEqual(names);
    const expected = [{ ask: false }, { backup: false }, { skip: false }, { hide_up_to_date: true }];
    for (let i = 0; i < 4; i++) {
      await click(el, $$(el, '[role="switch"]')[i]);
      expect(last()).toEqual({ ...base, ...expected[i], config_version: 1 });
      await click(el, $$(el, '[role="switch"]')[i]);
      expect(last()).toEqual({ ...base, config_version: 1 });
    }
  });

  it('writes the name', async () => {
    const { el, last } = await mount(base);
    const input = el.shadowRoot!.querySelector('input[type="text"]') as HTMLInputElement;
    input.value = 'Core';
    input.dispatchEvent(new Event('change'));
    expect(last()).toMatchObject({ name: 'Core' });
  });

  it('help links point at documented anchors of the update page', async () => {
    const { el } = await mount(base);
    const known = new Set(Object.values(anchors.anchors));
    for (let i = 0; i < 3; i++) {
      await tab(el, i);
      for (const a of $$(el, 'a.help')) {
        const href = a.getAttribute('href')!;
        expect(href.startsWith(`${DOCS_URL}/cards/update#update-`)).toBe(true);
        expect(known.has(href.slice(DOCS_URL.length)), href).toBe(true);
      }
    }
  });

  it('speaks Dutch', async () => {
    const { el } = await mount(base, hass('nl'));
    await tab(el, 1);
    expect($$(el, '[role="switch"]')[0].getAttribute('aria-label')).toBe('Eerst bevestigen bij installeren');
  });
});
