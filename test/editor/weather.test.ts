// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { DISABLED_OPACITY, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, DOCS_URL, TAGS } from '../../src/const';
import { LiquidHomeWeatherCardEditor } from '../../src/editor/weather';
import { ACTION_EDITOR_TAG } from '../../src/editor/actions';

if (!customElements.get(TAGS.weatherEditor)) customElements.define(TAGS.weatherEditor, LiquidHomeWeatherCardEditor);

/** The weather editor (1.1 Weather board): Setup, Display, Actions and Look, a field for every option. */

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;

/** A valid 5 minute rain forecast from the slot that holds now (13 steps), and one in 15 minute steps. */
const SLOT = Math.floor(Date.now() / 300000) * 300000;
const BARS = Array.from({ length: 13 }, (_, i) => ({ datetime: new Date(SLOT + i * 300000).toISOString(), precipitation: 0 }));
const COARSE = Array.from({ length: 13 }, (_, i) => ({ datetime: new Date(SLOT + i * 900000).toISOString(), precipitation: 0 }));

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id, state, attributes });
const hass = (language = 'en') =>
  ({
    states: Object.fromEntries(
      [
        st('weather.home', 'cloudy', { friendly_name: 'Home', supported_features: 3 }),
        st('weather.cabin', 'sunny', { friendly_name: 'Cabin' }),
        st('sensor.rain_forecast', '0', { friendly_name: 'Rain forecast', unit_of_measurement: 'mm/h' }),
        st('sensor.rain_rate', '1.7', { friendly_name: 'Rain rate', unit_of_measurement: 'mm/h' }),
        st('sensor.rain_total', '3.4', { friendly_name: 'Rain total', unit_of_measurement: 'mm' }),
        st('sensor.buienradar', '0', { friendly_name: 'Rain forecast bars', unit_of_measurement: 'mm/h', forecast: BARS }),
        // A forecast attribute the card does not draw (15 minute steps): read as a total, as the card reads it.
        st('sensor.coarse', '1.2', { friendly_name: 'Coarse forecast', unit_of_measurement: 'mm', forecast: COARSE }),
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
const windowField = (el: AnyEl) => el.shadowRoot!.querySelector('input[data-field="rain_window"]') as HTMLInputElement;

describe('weather editor', () => {
  it('has the tabs Setup, Display, Actions and Look; saves nothing on setConfig', async () => {
    const { el, fired } = await mount();
    expect($$(el, '[role=tab]').map(text)).toEqual(['Setup', 'Display', 'Actions', 'Look']);
    expect($$(el, '[role=tab]').map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);
    expect(fired).toEqual([]);
  });

  it('Setup: the weather entity, the rain sensor, its average, the window, the temperature sensor and the sun entity', async () => {
    const { el } = await mount({ ...BASE, precipitation_entity: 'sensor.rain_forecast' });
    expect(pickers(el).map((p) => [p.label, p.domains, p.value])).toEqual([
      ['Entity', ['weather'], 'weather.home'],
      ['Rain (a sensor with the total in mm, or with a forecast)', ['sensor'], 'sensor.rain_forecast'],
      ['Rain: average in mm/h (optional)', ['sensor'], undefined],
      ['Temperature entity', ['sensor'], undefined],
      ['Sun entity', ['sun'], 'sun.sun'],
    ]);
    expect(pickers(el)[1].hint).toContain('5 minutes a step');
    expect(help(el)).toEqual([`${DOCS_URL}/cards/weather#weather-entity`, `${DOCS_URL}/cards/weather#weather-rain`]);
    expect($$(el, 'input[type="text"]').length).toBe(2);
    const win = windowField(el);
    expect(win.value).toBe('60');
    expect(text(win.closest('label')!.querySelector('.lbl')!)).toBe('Window in minutes (5 to 120)');
    expect(text(win.closest('label')!.querySelector('#rain-window-hint')!)).toContain('Buienradar');
  });

  it('writes and clears the optional entities', async () => {
    const { el, last } = await mount();
    await choose(el, 1, 'sensor.rain_forecast');
    expect(last()).toEqual({ ...BASE, rain_entity: 'sensor.rain_forecast', config_version: 2 });
    await choose(el, 2, 'sensor.rain_rate');
    expect(last()).toEqual({ ...BASE, rain_entity: 'sensor.rain_forecast', rain_rate_entity: 'sensor.rain_rate', config_version: 2 });
    await choose(el, 3, 'sensor.outside');
    expect(last()).toEqual({ ...BASE, rain_entity: 'sensor.rain_forecast', rain_rate_entity: 'sensor.rain_rate', temperature_entity: 'sensor.outside', config_version: 2 });
    await choose(el, 1, undefined);
    await choose(el, 2, undefined);
    expect(last()).toEqual({ ...BASE, temperature_entity: 'sensor.outside', config_version: 2 });
    await choose(el, 4, 'sun.other');
    expect(last().sun_entity).toBe('sun.other');
  });

  it('rain_window: a whole number from 5 to 120 is saved; other text is kept, aria-invalid, with the error hint', async () => {
    const { el, last, fired } = await mount({ ...BASE, rain_entity: 'sensor.rain_total' });
    const hint = () => text(el.shadowRoot!.querySelector('#rain-window-hint')!);
    const error = () => el.shadowRoot!.querySelector('#rain-window-error') as HTMLElement;
    const type = async (v: string) => {
      const win = windowField(el);
      win.value = v;
      win.dispatchEvent(new Event('change'));
      await el.updateComplete;
      return windowField(el).value;
    };
    expect(windowField(el).disabled).toBe(false);
    expect(windowField(el).getAttribute('aria-invalid')).toBe('false');
    expect(windowField(el).getAttribute('aria-describedby')).toBe('rain-window-error rain-window-hint');
    expect(hint()).toBe("The same as the Buienradar integration's time frame. Default 60. The card writes next hour, next 2 hours or next 45 minutes itself.");
    // The alert element is always there, empty while the text is valid, so a change is announced.
    expect(error().getAttribute('role')).toBe('alert');
    expect(text(error())).toBe('');
    // Empty, it takes back the column gap (no display none: the alert stays in place to be announced).
    expect(error().style.marginTop).toBe('-6px');
    expect(await type('120')).toBe('120');
    expect(last()).toEqual({ ...BASE, rain_entity: 'sensor.rain_total', rain_window: 120, config_version: 2 });
    expect(await type('5')).toBe('5');
    expect(last().rain_window).toBe(5);
    const n = fired.length;
    for (const bad of ['4', '121', '44,6', '45.0', 'soon', '-10']) {
      expect(await type(bad), bad).toBe(bad);
      expect(windowField(el).getAttribute('aria-invalid'), bad).toBe('true');
      expect(text(error()), bad).toBe('Enter a whole number from 5 to 120. Until then the card uses 5 minutes.');
      expect(error().getAttribute('role')).toBe('alert');
      expect(error().style.marginTop).toBe('');
      expect(hint()).toContain('Buienradar');
    }
    expect(fired).toHaveLength(n);
    expect(await type(' 45 ')).toBe('45');
    expect(windowField(el).getAttribute('aria-invalid')).toBe('false');
    expect(text(error())).toBe('');
    expect(last().rain_window).toBe(45);
    expect(await type('')).toBe('60');
    expect(last()).toEqual({ ...BASE, rain_entity: 'sensor.rain_total', config_version: 2 });
  });

  it('the average and the window apply to a total only: disabled without a rain sensor and for bars', async () => {
    const off = (el: AnyEl) => el.shadowRoot!.querySelectorAll('[data-off] liquid-home-entity-picker').length;
    const first = (el: AnyEl) => [...el.shadowRoot!.querySelectorAll('[data-hint="rain-first"]')].map(text);
    const dim = (el: AnyEl) => windowField(el).closest('label')!.style.opacity;
    const barsHint = (el: AnyEl) => [...el.shadowRoot!.querySelectorAll('[data-hint="rain-bars"]')].map(text);
    const none = await mount();
    expect([windowField(none.el).disabled, off(none.el)]).toEqual([true, 1]);
    // The core input style keeps a disabled input looking active: the whole field is dimmed.
    expect(dim(none.el)).toBe(String(DISABLED_OPACITY));
    expect(barsHint(none.el)).toEqual([]);
    expect(first(none.el)).toEqual(['Pick a rain sensor first.']);
    expect(none.el.shadowRoot!.querySelector('[data-off]')!.hasAttribute('aria-disabled')).toBe(false);
    expect(none.el.shadowRoot!.querySelector('[data-off]')!.hasAttribute('inert')).toBe(true);
    const bars = await mount({ ...BASE, rain_entity: 'sensor.buienradar' });
    expect([windowField(bars.el).disabled, off(bars.el)]).toEqual([true, 1]);
    expect(dim(bars.el)).toBe(String(DISABLED_OPACITY));
    expect(first(bars.el)).toEqual([]);
    expect(barsHint(bars.el)).toEqual(['Bars come from the forecast: no average, and always one hour.']);
    expect(text(bars.el.shadowRoot!.querySelector('#rain-window-hint')!)).toBe('A forecast in 5 minute steps is always one hour.');
    // A forecast the card does not draw as bars (15 minute steps) is a total, in the editor too.
    const coarse = await mount({ ...BASE, rain_entity: 'sensor.coarse' });
    expect([windowField(coarse.el).disabled, off(coarse.el)]).toEqual([false, 0]);
    const total = await mount({ ...BASE, rain_entity: 'sensor.rain_total' });
    expect([windowField(total.el).disabled, off(total.el)]).toEqual([false, 0]);
    expect(dim(total.el)).toBe('');
    expect(first(total.el)).toEqual([]);
    expect(barsHint(total.el)).toEqual([]);
    // A sensor HA does not know (yet): read as a total.
    const unknown = await mount({ ...BASE, rain_entity: 'sensor.gone' });
    expect(windowField(unknown.el).disabled).toBe(false);
  });

  it('refused window text goes when the window no longer applies (bars, or no rain sensor)', async () => {
    const { el } = await mount({ ...BASE, rain_entity: 'sensor.rain_total' });
    const win = windowField(el);
    win.value = '500';
    win.dispatchEvent(new Event('change'));
    await el.updateComplete;
    expect(windowField(el).getAttribute('aria-invalid')).toBe('true');
    // The sensor becomes a bars sensor: the field is disabled, valid and shows the saved window again.
    await choose(el, 1, 'sensor.buienradar');
    expect(windowField(el).disabled).toBe(true);
    expect(windowField(el).getAttribute('aria-invalid')).toBe('false');
    expect(windowField(el).value).toBe('60');
    expect(text(el.shadowRoot!.querySelector('#rain-window-error')!)).toBe('');
    // Back to a total: the refused text does not come back.
    await choose(el, 1, 'sensor.rain_total');
    expect(windowField(el).getAttribute('aria-invalid')).toBe('false');
    expect(windowField(el).value).toBe('60');
  });

  it('clearing the rain sensor goes through normalizeConfig: with nothing else on the conditions come back', async () => {
    const { el, last } = await mount({ ...BASE, rain_entity: 'sensor.rain_total', show_clock: false, show_current: false, show_hourly: false, show_daily: false });
    await choose(el, 1, undefined);
    expect(last()).toEqual({ ...BASE, show_clock: false, show_hourly: false, show_daily: false, config_version: 2 });
    await tab(el, 'Display');
    expect(sw(el, 'Current weather').getAttribute('aria-checked')).toBe('true');
  });

  it('a new weather entity keeps the options', async () => {
    const { el, last } = await mount({ ...BASE, forecast_days: 3 });
    await choose(el, 0, 'weather.cabin');
    expect(last()).toEqual({ type: CARD_TYPES.weather, entity: 'weather.cabin', forecast_days: 3, config_version: 2 });
  });

  it('Display: a switch per part, the 1.0 count buttons next to hours and days (W-9 A)', async () => {
    const { el, last, fired } = await mount();
    await tab(el, 'Display');
    expect(help(el)).toEqual([`${DOCS_URL}/cards/weather#weather-display`]);
    expect($$(el, 'button[role=switch]').map((b) => b.getAttribute('aria-label'))).toEqual(['Clock', 'Date', 'Current weather', 'Rain', 'Hourly forecast', 'Daily forecast']);
    expect($$(el, 'button[role=switch]').map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'true', 'true', 'false', 'true', 'true']);
    // Rain needs a rain sensor in Setup.
    expect(sw(el, 'Rain').disabled).toBe(true);
    expect(checked(el, 'Number of hours')).toEqual(['6 h']);
    expect(checked(el, 'Number of days')).toEqual(['7']);
    expect([...group(el, 'Number of hours').querySelectorAll('button')].map(text)).toEqual(['3 h', '6 h', '12 h']);
    expect([...group(el, 'Number of days').querySelectorAll('button')].map(text)).toEqual(['3', '5', '7']);

    radio(el, 'Number of hours', '3 h').click();
    await el.updateComplete;
    expect(last()).toEqual({ ...BASE, forecast_hours: 3, config_version: 2 });
    // The selected value again writes nothing.
    const n = fired.length;
    radio(el, 'Number of hours', '3 h').click();
    await el.updateComplete;
    expect(fired).toHaveLength(n);
    radio(el, 'Number of days', '5').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ forecast_days: 5 });
    sw(el, 'Hourly forecast').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ show_hourly: false });
    // The count buttons show while their part is on.
    expect(group(el, 'Number of hours')).toBeUndefined();
    sw(el, 'Daily forecast').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ show_daily: false });
    sw(el, 'Date').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ show_date: false });
    sw(el, 'Current weather').click();
    await el.updateComplete;
    expect(last()).toMatchObject({ show_current: false });
    expect($$(el, '[data-hint="title"]')).toHaveLength(0);
    sw(el, 'Clock').click();
    await el.updateComplete;
    // Everything off: normalizeConfig turns the conditions back on, so show_current is no longer written.
    expect(last()).toEqual({ ...BASE, forecast_hours: 3, forecast_days: 5, show_hourly: false, show_daily: false, show_date: false, show_clock: false, config_version: 2 });
    expect(sw(el, 'Current weather').getAttribute('aria-checked')).toBe('true');
    // Without the clock the date switch is off and disabled.
    expect(sw(el, 'Date').disabled).toBe(true);
    expect(sw(el, 'Date').getAttribute('aria-checked')).toBe('false');
  });

  it('Display: clock and current weather off shows the W-8 hint; rain switches with a rain sensor', async () => {
    const { el, last } = await mount({ ...BASE, show_clock: false, show_current: false, rain_entity: 'sensor.rain_forecast' });
    await tab(el, 'Display');
    expect($$(el, '[data-hint="title"]').map(text)).toEqual(['Clock and current weather off: the name becomes the card heading.']);
    expect(sw(el, 'Rain').disabled).toBe(false);
    expect(sw(el, 'Rain').getAttribute('aria-checked')).toBe('true');
    sw(el, 'Rain').click();
    await el.updateComplete;
    expect(last()).toEqual({ ...BASE, show_clock: false, show_current: false, rain_entity: 'sensor.rain_forecast', show_rain: false, config_version: 2 });
  });

  it('a 1.0 config opens as its 2 form: view and a count of 0 are switches', async () => {
    const { el, last } = await mount({ ...BASE, view: 'hourly', forecast_hours: 0, config_version: 1 });
    await tab(el, 'Display');
    expect(sw(el, 'Hourly forecast').getAttribute('aria-checked')).toBe('false');
    expect(sw(el, 'Daily forecast').getAttribute('aria-checked')).toBe('false');
    sw(el, 'Daily forecast').click();
    await el.updateComplete;
    expect(last()).toEqual({ ...BASE, show_hourly: false, config_version: 2 });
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
    expect(last()).toEqual({ ...BASE, hold_action: 'more-info', config_version: 2 });
    blocks[1].dispatchEvent(new CustomEvent('value-changed', { detail: {} }));
    await el.updateComplete;
    blocks[0].dispatchEvent(new CustomEvent('value-changed', { detail: { value: { action: 'navigate', navigation_path: '/weather' } } }));
    await el.updateComplete;
    expect(last()).toEqual({ ...BASE, tap_action: { action: 'navigate', navigation_path: '/weather' }, config_version: 2 });
    blocks[0].dispatchEvent(new CustomEvent('value-changed', { detail: {} }));
    await el.updateComplete;
    expect(last()).toEqual({ ...BASE, config_version: 2 });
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
    expect($$(el, 'button[role=switch]').map((b) => b.getAttribute('aria-label'))).toEqual(['Klok', 'Datum', 'Huidig weer', 'Regen', 'Uurverwachting', 'Dagverwachting']);
    expect([...group(el, 'Aantal uren').querySelectorAll('button')].map(text)).toEqual(['3 u', '6 u', '12 u']);
    await tab(el, 'Instellen');
    expect(text(windowField(el).closest('label')!.querySelector('.lbl')!)).toBe('Venster in minuten (5 tot 120)');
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
