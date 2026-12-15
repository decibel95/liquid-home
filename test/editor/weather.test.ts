// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, DOCS_URL, TAGS } from '../../src/const';
import { LiquidHomeWeatherCardEditor } from '../../src/editor/weather';
import { ACTION_EDITOR_TAG } from '../../src/editor/actions';

if (!customElements.get(TAGS.weatherEditor)) customElements.define(TAGS.weatherEditor, LiquidHomeWeatherCardEditor);

/** The weather editor (gate 2 prototype): Setup, Display, Actions and Look, a field for every option. */

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });
const hass = (language = 'en') =>
  ({
    states: Object.fromEntries(
      [
        st('weather.home', 'cloudy', { friendly_name: 'Home', supported_features: 3 }),
        st('weather.cabin', 'sunny', { friendly_name: 'Cabin' }),
        st('sensor.rain_forecast', '0', { friendly_name: 'Rain forecast', unit_of_measurement: 'mm/h' }),
        st('sensor.outside', '4.2', { friendly_name: 'Outside', unit_of_measurement: '°C' }),
        st('sun.sun', 'above_horizon', { friendly_name: 'Sun' }),
      ].map((s) => [s.entity_id, s]),
    ),
    entities: {},
    devices: {},
    language,
    locale: { language },
    themes: {},
    config: { unit_system: { temperature: '°C' } },
  }) as unknown as HomeAssistant;

const mounted: AnyEl[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

const BASE = { type: CARD_TYPES.weather, entity: 'weather.home' };

async function mount(config: Cfg = BASE, language = 'en') {
  const el = document.createElement(TAGS.weatherEditor) as AnyEl;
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
const tab = async (el: AnyEl, label: string) => {
  const t = $$(el, '[role=tab]').find((x) => text(x) === label);
  if (!t) throw new Error(`no tab ${label}: ${$$(el, '[role=tab]').map(text).join('|')}`);
  t.click();
  await el.updateComplete;
};
const sw = (el: AnyEl, label: string) => $$(el, 'button[role=switch]').find((x) => x.getAttribute('aria-label') === label) as HTMLButtonElement;
const group = (el: AnyEl, label: string) => $$(el, '[role=radiogroup]').find((g) => g.getAttribute('aria-label') === label)!;
const radio = (el: AnyEl, groupLabel: string, label: string) => [...group(el, groupLabel).querySelectorAll('button[role=radio]')].find((x) => text(x) === label) as HTMLButtonElement;
const checked = (el: AnyEl, groupLabel: string) => [...group(el, groupLabel).querySelectorAll('button[aria-checked="true"]')].map(text);
const pickers = (el: AnyEl) => $$(el, 'liquid-home-entity-picker') as (HTMLElement & { label: string; domains?: string[]; value?: string; hint?: string })[];
const choose = async (el: AnyEl, i: number, value: string | undefined) => {
  pickers(el)[i].dispatchEvent(new CustomEvent('value-changed', { detail: { value } }));
  await el.updateComplete;
};
const help = (el: AnyEl) => $$(el, 'a.help').map((a) => a.getAttribute('href'));

describe('weather editor', () => {
  it('has the tabs Setup, Display, Actions and Look; saves nothing on setConfig', async () => {
    const { el, fired } = await mount();
    expect($$(el, '[role=tab]').map(text)).toEqual(['Setup', 'Display', 'Actions', 'Look']);
    expect($$(el, '[role=tab]').map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);
    expect(fired).toEqual([]);
  });

  it('Setup: the weather entity, the rain sensor, the temperature sensor and the sun entity', async () => {
    const { el } = await mount({ ...BASE, precipitation_entity: 'sensor.rain_forecast' });
    expect(pickers(el).map((p) => [p.label, p.domains, p.value])).toEqual([
      ['Entity', ['weather'], 'weather.home'],
      ['Entity', ['sensor'], 'sensor.rain_forecast'],
      ['Temperature entity', ['sensor'], undefined],
      ['Sun entity', ['sun'], 'sun.sun'],
    ]);
    expect(pickers(el)[1].hint).toContain('5 minute steps');
    expect(help(el)).toEqual([`${DOCS_URL}/cards/weather#weather-entity`, `${DOCS_URL}/cards/weather#weather-rain`]);
    expect($$(el, 'input[type="text"]').length).toBe(1);
  });

  it('writes and clears the optional entities', async () => {
    const { el, last } = await mount();
    await choose(el, 1, 'sensor.rain_forecast');
    expect(last()).toEqual({ ...BASE, precipitation_entity: 'sensor.rain_forecast', config_version: 1 });
    await choose(el, 2, 'sensor.outside');
    expect(last()).toEqual({ ...BASE, precipitation_entity: 'sensor.rain_forecast', temperature_entity: 'sensor.outside', config_version: 1 });
    await choose(el, 1, undefined);
    expect(last()).toEqual({ ...BASE, temperature_entity: 'sensor.outside', config_version: 1 });
    await choose(el, 3, 'sun.other');
    expect(last().sun_entity).toBe('sun.other');
  });

  it('a new weather entity keeps the options', async () => {
    const { el, last } = await mount({ ...BASE, forecast_days: 3 });
    await choose(el, 0, 'weather.cabin');
    expect(last()).toEqual({ type: CARD_TYPES.weather, entity: 'weather.cabin', forecast_days: 3, config_version: 1 });
  });

  it('Display: clock, date, view, hours and days', async () => {
    const { el, last, fired } = await mount();
    await tab(el, 'Display');
    expect(help(el)).toEqual([`${DOCS_URL}/cards/weather#weather-display`]);
    expect(sw(el, 'Clock').getAttribute('aria-checked')).toBe('true');
    expect(sw(el, 'Date').getAttribute('aria-checked')).toBe('true');
    expect(checked(el, 'Forecast shown')).toEqual(['Both']);
    expect(checked(el, 'Hourly forecast')).toEqual(['6 h']);
    expect(checked(el, 'Days')).toEqual(['7']);
    expect([...group(el, 'Hourly forecast').querySelectorAll('button')].map(text)).toEqual(['Off', '6 h', '12 h']);
    expect([...group(el, 'Days').querySelectorAll('button')].map(text)).toEqual(['3', '5', '7']);

    radio(el, 'Forecast shown', 'Daily').click();
    await el.updateComplete;
    expect(last()).toEqual({ ...BASE, view: 'daily', config_version: 1 });
    radio(el, 'Hourly forecast', 'Off').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ forecast_hours: 0 });
    radio(el, 'Hourly forecast', '12 h').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ forecast_hours: 12 });
    radio(el, 'Days', '3').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ forecast_days: 3 });
    sw(el, 'Date').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ show_date: false });
    sw(el, 'Clock').click();
    await el.updateComplete;
    expect(last()).toEqual({ ...BASE, view: 'daily', forecast_hours: 12, forecast_days: 3, show_date: false, show_clock: false, config_version: 1 });
    // Without the clock the date switch is off and disabled.
    expect(sw(el, 'Date').disabled).toBe(true);
    expect(sw(el, 'Date').getAttribute('aria-checked')).toBe('false');
    // The selected value again writes nothing.
    const n = fired.length;
    radio(el, 'Days', '3').click();
    await el.updateComplete;
    expect(fired).toHaveLength(n);
  });

  it('Actions: a tap block (more-info) and a hold block (none), no toggle', async () => {
    const { el, last } = await mount();
    await tab(el, 'Actions');
    const blocks = $$(el, ACTION_EDITOR_TAG) as (HTMLElement & { spec: Record<string, unknown> })[];
    expect(blocks).toHaveLength(2);
    const options = ['more-info', 'navigate', 'url', 'perform-action', 'none'];
    expect(blocks[0].spec).toEqual({ key: 'tap_action', docs: 'tap-action', options, fallback: 'more-info' });
    expect(blocks[1].spec).toEqual({ key: 'hold_action', docs: 'hold-action', options, fallback: 'none' });
    expect(help(el)[0]).toBe(`${DOCS_URL}/cards/weather#weather-actions`);
    blocks[1].dispatchEvent(new CustomEvent('value-changed', { detail: { value: 'more-info' } }));
    await el.updateComplete;
    expect(last()).toEqual({ ...BASE, hold_action: 'more-info', config_version: 1 });
    blocks[1].dispatchEvent(new CustomEvent('value-changed', { detail: {} }));
    await el.updateComplete;
    blocks[0].dispatchEvent(new CustomEvent('value-changed', { detail: { value: { action: 'navigate', navigation_path: '/weather' } } }));
    await el.updateComplete;
    expect(last()).toEqual({ ...BASE, tap_action: { action: 'navigate', navigation_path: '/weather' }, config_version: 1 });
    blocks[0].dispatchEvent(new CustomEvent('value-changed', { detail: {} }));
    await el.updateComplete;
    expect(last()).toEqual({ ...BASE, config_version: 1 });
  });

  it('Look: the core look section, keeping a newer version and unknown keys', async () => {
    const { el, last } = await mount({ ...BASE, config_version: 6, look: { glass: 'dark', future: 'x' } });
    await tab(el, 'Look');
    expect(help(el)).toEqual([`${DOCS_URL}/cards/weather#weather-look`]);
    $$(el, 'button').find((b) => text(b) === 'Light')!.click();
    await el.updateComplete;
    expect(last().config_version).toBe(6);
    expect(last().look).toEqual({ glass: 'light', future: 'x' });
  });

  it('speaks Dutch', async () => {
    const { el } = await mount(BASE, 'nl');
    await tab(el, 'Weergave');
    expect(sw(el, 'Klok')).toBeTruthy();
    expect([...group(el, 'Voorspelling getoond').querySelectorAll('button')].map(text)).toEqual(['Beide', 'Per uur', 'Per dag']);
  });

  it('every control has a name', async () => {
    const { el } = await mount();
    for (const t of $$(el, '[role=tab]')) {
      t.click();
      await el.updateComplete;
      for (const b of $$(el, 'button')) expect(b.getAttribute('aria-label') || text(b), b.outerHTML).not.toBe('');
      for (const a of $$(el, 'a.help')) expect(a.getAttribute('aria-label')).toMatch(/^Help: .+/);
    }
  });
});
