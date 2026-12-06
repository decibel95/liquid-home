// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import '../../src/index';
import { CARD_TYPES, TAGS } from '../../src/const';
import { makeHass } from '../cards/room/helpers';
import { multisensor, outsideTemperature } from '../devices/fixtures';

/** BH-E 2 and BH-E 6: typed text survives a hass push; the badge colour select follows a custom colour. */

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;

function sensorHass(): HomeAssistant {
  const base = makeHass().hass;
  const extra = [multisensor(), outsideTemperature()];
  const merge = (key: 'states' | 'entities' | 'devices' | 'areas') => Object.assign({}, base[key], ...extra.map((h) => h[key]));
  return { ...base, states: merge('states'), entities: merge('entities'), devices: merge('devices'), areas: merge('areas') } as HomeAssistant;
}

const mounted: AnyEl[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

async function mount(tag: string, config: Cfg) {
  const el = document.createElement(tag) as AnyEl;
  const fired: Cfg[] = [];
  el.addEventListener('config-changed', (e) => fired.push((e as CustomEvent).detail.config));
  el.hass = sensorHass();
  el.setConfig(config);
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return { el, fired };
}

const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const hours = (el: AnyEl) => $$(el, 'input').find((i) => i.closest('.field')?.querySelector('.lbl')?.textContent === 'Hours to show') as HTMLInputElement;
const value = (el: AnyEl) => $$(el, '[data-value]')[0] as HTMLInputElement;
const colourSelect = (el: AnyEl) => $$(el, 'select').find((s) => s.getAttribute('aria-label') === 'Colour') as HTMLSelectElement;
const shown = (s: HTMLSelectElement) => s.selectedOptions[0]?.value;
async function commit(el: AnyEl, input: HTMLInputElement, text: string) {
  input.value = text;
  input.dispatchEvent(new Event('change'));
  await el.updateComplete;
}

const base = { type: CARD_TYPES.sensor, entity: 'sensor.outside_temperature', thresholds: [{ above: 5, colour: 'warn' }] };

describe('typed text survives a hass push', () => {
  it('hours to show and threshold value keep uncommitted text', async () => {
    const { el, fired } = await mount(TAGS.sensorEditor, base);
    hours(el).value = '4';
    value(el).value = '12';
    el.hass = { ...el.hass };
    await el.updateComplete;
    expect(hours(el).value).toBe('4');
    expect(value(el).value).toBe('12');
    expect(fired.length).toBe(0);
  });

  it('a refused value is reset after commit; a valid commit writes once', async () => {
    const { el, fired } = await mount(TAGS.sensorEditor, base);
    await commit(el, hours(el), 'abc');
    expect(hours(el).value).toBe('24');
    await commit(el, value(el), 'xyz');
    expect(value(el).value).toBe('5');
    expect(fired.length).toBe(0);
    await commit(el, hours(el), '48');
    expect(fired.length).toBe(1);
    expect(fired[0].hours_to_show).toBe(48);
    expect(hours(el).value).toBe('48');
  });
});

describe('badge colour select with custom colours', () => {
  it('shows the right option after each setConfig', async () => {
    const cfg = (color?: string) => ({ type: CARD_TYPES.badge, entity: 'sensor.outside_temperature', ...(color ? { color } : {}) });
    const { el } = await mount(TAGS.badgeEditor, cfg('red'));
    expect(shown(colourSelect(el))).toBe('red');
    for (const [c, want] of [['blue', 'blue'], ['state', 'state'], [undefined, '']] as const) {
      el.setConfig(cfg(c));
      await el.updateComplete;
      expect(shown(colourSelect(el))).toBe(want);
    }
  });
});
