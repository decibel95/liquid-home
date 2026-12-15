// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import '../../src/editor/index';
import anchors from '../../docs/anchors.json';
import { CARD_TYPES, DOCS_URL, TAGS } from '../../src/const';
import { defaultConfig } from '../../src/cards/valve/config';
import { valveFixtures } from '../cards/valve/fixtures';

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;

const hass = (states: HassEntity[] = Object.values(valveFixtures), language = 'en'): HomeAssistant =>
  ({ states: Object.fromEntries(states.map((s) => [s.entity_id, s])), entities: {}, devices: {}, areas: {}, language, locale: { language }, config: {}, themes: { darkMode: true } }) as unknown as HomeAssistant;

const mounted: AnyEl[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

async function mount(config: Cfg, h: HomeAssistant = hass()) {
  const el = document.createElement(TAGS.valveEditor) as AnyEl;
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
const tab = async (el: AnyEl, i: number) => click(el, $$(el, '[role="tab"]')[i]);
const base = { type: CARD_TYPES.valve, entity: 'valve.back_garden' };

describe('valve editor', () => {
  it('has the Setup, Controls, Actions and Look tabs', async () => {
    const { el } = await mount(base);
    expect($$(el, '[role="tab"]').map(text)).toEqual(['Setup', 'Controls', 'Actions', 'Look']);
  });

  it('Setup: a valve entity picker and the name field', async () => {
    const { el, last } = await mount(base);
    const picker = $$(el, 'liquid-home-entity-picker')[0] as AnyEl;
    expect(picker.domains).toEqual(['valve']);
    expect(picker.value).toBe('valve.back_garden');
    const input = el.shadowRoot!.querySelector('input[type="text"]') as HTMLInputElement;
    expect(input.placeholder).toBe('Back Garden');
    input.value = 'Hose';
    input.dispatchEvent(new Event('change'));
    expect(last()).toMatchObject({ name: 'Hose' });
  });

  it('Controls: Size writes size and Default writes nothing more than the defaults', async () => {
    const { el, last } = await mount(base);
    await tab(el, 1);
    await click(el, button(el, 'Compact'));
    expect(last()).toEqual({ ...base, size: 'compact', config_version: 1 });
    await click(el, button(el, 'Default'));
    expect(last()).toEqual({ ...base, config_version: 1 });
  });

  it('Controls: the three controls choices', async () => {
    const { el, last } = await mount(base);
    await tab(el, 1);
    await click(el, button(el, 'Close / Open'));
    expect(last().controls).toBe('pair');
    await click(el, button(el, 'Position'));
    expect(last().controls).toBe('position');
    // Automatic appears in Controls and in Icon: the first is the controls choice.
    const autos = $$(el, 'button').filter((b) => text(b) === 'Automatic');
    await click(el, autos[0]);
    expect(last()).not.toHaveProperty('controls');
  });

  it('Controls: the pressed segment follows the config', async () => {
    const { el } = await mount({ ...base, controls: 'pair', size: 'compact', icon: 'gauge' });
    await tab(el, 1);
    const on = $$(el, '[role="radio"][aria-checked="true"]').map(text);
    expect(on).toEqual(['Compact', 'Close / Open', 'Gauge']);
  });

  it('Controls: the stop switch writes stop: false and back', async () => {
    const { el, last } = await mount(base);
    await tab(el, 1);
    const sw = $$(el, '[role="switch"]')[0] as HTMLButtonElement;
    expect(sw.getAttribute('aria-label')).toBe('Stop while moving');
    expect(sw.getAttribute('aria-checked')).toBe('true');
    await click(el, sw);
    expect(last().stop).toBe(false);
    await click(el, $$(el, '[role="switch"]')[0]);
    expect(last()).not.toHaveProperty('stop');
  });

  it('Controls: the stop switch is disabled and off for a valve without STOP', async () => {
    const { el } = await mount({ ...base, entity: 'valve.front_garden' });
    await tab(el, 1);
    const sw = $$(el, '[role="switch"]')[0] as HTMLButtonElement;
    expect(sw.disabled).toBe(true);
    expect(sw.getAttribute('aria-checked')).toBe('false');
  });

  it('Controls: the stop switch is enabled while no entity is chosen yet', async () => {
    const { el } = await mount({ type: CARD_TYPES.valve, entity: '' });
    await tab(el, 1);
    expect(($$(el, '[role="switch"]')[0] as HTMLButtonElement).disabled).toBe(false);
  });

  it('Controls: Icon writes drop and gauge, and Automatic takes the option away', async () => {
    const { el, last } = await mount(base);
    await tab(el, 1);
    await click(el, button(el, 'Gauge'));
    expect(last().icon).toBe('gauge');
    await click(el, button(el, 'Drop'));
    expect(last().icon).toBe('drop');
    const autos = $$(el, 'button').filter((b) => text(b) === 'Automatic');
    await click(el, autos[1]);
    expect(last()).not.toHaveProperty('icon');
  });

  it('has a field for every option of the card', async () => {
    const options = Object.keys(defaultConfig).filter((k) => !['type', 'entity', 'look', 'config_version'].includes(k));
    expect(options.sort()).toEqual(['controls', 'size', 'stop']);
    const { el } = await mount(base);
    await tab(el, 1);
    const labels = $$(el, '.lbl').map(text);
    expect(labels).toEqual(expect.arrayContaining(['Size', 'Controls', 'Icon']));
    expect($$(el, '[role="switch"]')).toHaveLength(1);
  });

  it('Look: the shared look fields', async () => {
    const { el, last } = await mount(base);
    await tab(el, 3);
    await click(el, button(el, 'Dark'));
    expect(last().look).toEqual({ glass: 'dark' });
  });

  it('every help link points to a documented anchor of the valve page', async () => {
    const { el } = await mount(base);
    const known = new Set(Object.values(anchors.anchors));
    const hrefs = new Set<string>();
    for (let i = 0; i < 4; i++) {
      await tab(el, i);
      for (const a of $$(el, 'a.help')) hrefs.add(a.getAttribute('href')!);
    }
    expect(hrefs.size).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect(href.startsWith(`${DOCS_URL}/cards/valve#valve-`), href).toBe(true);
      expect(known.has(href.slice(DOCS_URL.length)), href).toBe(true);
    }
  });

  it('speaks the language of Home Assistant', async () => {
    const { el } = await mount(base, hass(undefined, 'nl'));
    await tab(el, 1);
    expect($$(el, '.lbl').map(text)).toEqual(expect.arrayContaining(['Grootte', 'Bediening', 'Icoon']));
    expect($$(el, '[role="switch"]')[0].getAttribute('aria-label')).toBe('Stoppen tijdens bewegen');
  });

  it('Actions: a Tap and a Hold block that stay mounted, writing their own key', async () => {
    const { el, last } = await mount(base);
    await tab(el, 2);
    const blocks = $$(el, 'liquid-home-action-editor') as AnyEl[];
    expect(blocks.map((b) => b.dataset.key)).toEqual(['tap_action', 'hold_action']);
    expect(blocks.map((b) => b.spec.fallback)).toEqual(['more-info', 'none']);
    expect(blocks.map((b) => b.spec.docs)).toEqual(['tap-action', 'hold-action']);
    expect($$(el, 'a.help')[0].getAttribute('href')).toMatch(/\/cards\/valve#valve-actions$/);
    blocks[0].dispatchEvent(new CustomEvent('value-changed', { detail: { value: { action: 'navigate', navigation_path: '/x' } } }));
    expect(last()).toMatchObject({ tap_action: { action: 'navigate', navigation_path: '/x' } });
    blocks[1].dispatchEvent(new CustomEvent('value-changed', { detail: { value: 'more-info' } }));
    expect(last()).toMatchObject({ hold_action: 'more-info', tap_action: { action: 'navigate' } });
    await tab(el, 0);
    expect($$(el, 'liquid-home-action-editor')).toHaveLength(2);
    expect(($$(el, 'liquid-home-action-editor')[0].parentElement as HTMLElement).style.display).toBe('none');
  });
});
