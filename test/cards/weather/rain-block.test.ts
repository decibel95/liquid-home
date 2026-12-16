// @vitest-environment happy-dom
import { render } from 'lit';
import { describe, expect, it } from 'vitest';
import { t } from '../../../src/i18n';
import { numberLocale, zoneTime } from '../../../src/sensors/format';
import type { SensorHass } from '../../../src/sensors';
import { renderRainBlock, renderRainLine, rainBlockStyles, type RainRenderOptions } from '../../../src/cards/weather/rain-block';
import { rainView, type RainHass, type RainOptions } from '../../../src/weather/rain';

const M = 60000;
const START = Date.parse('2026-12-15T13:00:00+01:00');
const NOW = START + 2 * M;
const NBSP = ' ';

const local = (ms: number) => `${new Date(ms + 3600000).toISOString().slice(0, 19)}+01:00`;
const st = (state: string, unit: string, extra: Record<string, unknown> = {}) => ({ state, attributes: { unit_of_measurement: unit, ...extra } });

function hassOf(language: string, states: RainHass['states']) {
  return {
    language,
    locale: { language, number_format: 'language', time_zone: 'server', time_format: '24' },
    config: { time_zone: 'Europe/Amsterdam' },
    states,
    entities: {},
  } as unknown as SensorHass & RainHass;
}

function opts(hass: SensorHass, long?: boolean): RainRenderOptions {
  return {
    hass,
    t: (key, vars) => t(hass, `weather.${key}`, vars),
    time: (ms) => zoneTime(hass, new Date(ms)),
    locale: numberLocale(hass),
    long,
  };
}

function draw(
  language: string,
  states: RainHass['states'],
  options: RainOptions,
  what: 'block' | 'line',
  long?: boolean,
): HTMLElement {
  const hass = hassOf(language, states);
  const view = rainView(hass, options, NOW);
  if (!view) throw new Error('hidden');
  const host = document.createElement('div');
  render(what === 'block' ? renderRainBlock(view, opts(hass)) : renderRainLine(view, opts(hass, long)), host);
  return host;
}

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const TOTAL = { rain_entity: 'sensor.total', rain_rate_entity: 'sensor.rate', rain_window: 120 };
const two = { 'sensor.total': st('3.4', 'mm'), 'sensor.rate': st('1.7', 'mm/h') };

describe('headline block', () => {
  it('shows head, total, unit, average and a meter at 41.4 percent (nl)', () => {
    const host = draw('nl', two, TOTAL, 'block');
    expect(norm(host.querySelector('.mhead')?.textContent)).toBe('Regen komende 2 uur, licht');
    expect(host.querySelector('.big')?.textContent).toBe('3,4');
    expect(host.querySelector('.u')?.textContent).toBe('mm');
    expect(host.querySelector('.g')?.textContent).toBe(`gem. 1,7${NBSP}mm/h`);
    expect(host.querySelector('.rmeter')?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector<HTMLElement>('.rmeter b')?.style.width).toBe('41.4%');
    const group = host.querySelector('[role="group"]');
    expect(group?.getAttribute('aria-label')).toBe(`Regen komende 2 uur, licht, 3,4${NBSP}mm`);
  });

  it('reads in English', () => {
    const host = draw('en', two, TOTAL, 'block');
    expect(norm(host.querySelector('.mhead')?.textContent)).toBe('Rain next 2 hours, light');
    expect(host.querySelector('.g')?.textContent).toBe(`avg. 1.7${NBSP}mm/h`);
  });

  it('drops the average without a rate entity but keeps word and meter', () => {
    const host = draw('en', { 'sensor.total': st('8.6', 'mm') }, { rain_entity: 'sensor.total', rain_window: 120 }, 'block');
    expect(norm(host.querySelector('.mhead')?.textContent)).toBe('Rain next 2 hours, moderate');
    expect(host.querySelector('.g')).toBeNull();
    expect(host.querySelector<HTMLElement>('.rmeter b')?.style.width).toBe('69.5%');
  });

  it('heavy rain fills the meter', () => {
    const host = draw('en', { 'sensor.total': st('26', 'mm'), 'sensor.rate': st('13', 'mm/h') }, TOTAL, 'block');
    expect(norm(host.querySelector('.mhead')?.textContent)).toBe('Rain next 2 hours, heavy');
    expect(host.querySelector('.big')?.textContent).toBe('26');
    expect(host.querySelector('.g')?.textContent).toBe(`avg. 13${NBSP}mm/h`);
    expect(host.querySelector<HTMLElement>('.rmeter b')?.style.width).toBe('100.0%');
  });

  it('dry: Dry, 0, an empty meter and "no rain expected"', () => {
    const host = draw('nl', { 'sensor.total': st('0', 'mm'), 'sensor.rate': st('0', 'mm/h') }, TOTAL, 'block');
    expect(norm(host.querySelector('.mhead')?.textContent)).toBe('Droog komende 2 uur');
    expect(host.querySelector('.big')?.textContent).toBe('0');
    expect(host.querySelector('.g')?.textContent).toBe('geen regen verwacht');
    expect(host.querySelector<HTMLElement>('.rmeter b')?.style.width).toBe('0.0%');
    expect(host.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe(`Droog komende 2 uur, 0${NBSP}mm`);
  });

  it('inches keep their own unit', () => {
    const host = draw('en', { 'sensor.total': st('0.13', 'in'), 'sensor.rate': st('0.07', 'in/h') }, { ...TOTAL, rain_window: 60 }, 'block');
    expect(norm(host.querySelector('.mhead')?.textContent)).toBe('Rain next hour, light');
    expect(host.querySelector('.big')?.textContent).toBe('0.13');
    expect(host.querySelector('.u')?.textContent).toBe('in');
    expect(host.querySelector('.g')?.textContent).toBe(`avg. 0.07${NBSP}in/h`);
  });

  it('a 45 minute window', () => {
    const host = draw('en', { 'sensor.total': st('2', 'mm') }, { rain_entity: 'sensor.total', rain_window: 45 }, 'block');
    expect(norm(host.querySelector('.mhead')?.textContent)).toBe('Rain next 45 minutes, moderate');
  });

  it('German puts a blank before the unit like HA', () => {
    const host = draw('de', two, TOTAL, 'block');
    expect(host.querySelector('.g')?.textContent).toBe(`Ø 1,7${NBSP}mm/h`);
  });
});

describe('bars block', () => {
  const forecast = Array.from({ length: 13 }, (_, i) => ({ datetime: local(START + i * 5 * M), precipitation: i >= 4 && i < 8 ? 3 : 0 }));
  const bars = { 'sensor.total': st('0', 'mm/h', { forecast }) };

  it('draws the head, 12 bars, the axis and the aria label', () => {
    const host = draw('en', bars, { rain_entity: 'sensor.total' }, 'block');
    expect(norm(host.querySelector('.mhead')?.textContent)).toBe('Rain from 13:20, moderate');
    expect(host.querySelectorAll('.rain i')).toHaveLength(12);
    expect(host.querySelectorAll('.rain i.z')).toHaveLength(8);
    expect(host.querySelector('.rain')?.getAttribute('aria-label')).toBe('Rain in the next hour: Rain from 13:20, moderate, heaviest around 13:20');
    expect([...host.querySelectorAll('.raxis span')].map((n) => n.textContent)).toEqual(['Now', '13:20', '13:40', '14:00']);
    expect(host.querySelector('.raxis')?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.rmeter')).toBeNull();
  });

  it('a dry hour reads No rain', () => {
    const dry = forecast.map((f) => ({ ...f, precipitation: 0 }));
    const host = draw('en', { 'sensor.total': st('0', 'mm/h', { forecast: dry }) }, { rain_entity: 'sensor.total' }, 'block');
    expect(norm(host.querySelector('.mhead')?.textContent)).toBe('No rain in the next hour');
    expect(host.querySelector('.rain')?.getAttribute('aria-label')).toBe('Rain in the next hour: No rain in the next hour');
  });
});

describe('line', () => {
  it('long text with the total (from 294 px)', () => {
    const host = draw('nl', two, TOTAL, 'line', true);
    expect(norm(host.querySelector('.rl')?.textContent)).toBe('Regen komende 2 uur');
    expect(host.querySelector('.rv')?.textContent).toBe(`3,4${NBSP}mm`);
    expect(host.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.mrow')).not.toBeNull();
  });

  it('short text below 294 px', () => {
    const host = draw('nl', two, TOTAL, 'line', false);
    expect(norm(host.querySelector('.rl')?.textContent)).toBe('Regen 2 u');
    const hour = draw('en', { 'sensor.total': st('3.4', 'mm') }, { rain_entity: 'sensor.total' }, 'line');
    expect(norm(hour.querySelector('.rl')?.textContent)).toBe('Rain 1 h');
    const min = draw('en', { 'sensor.total': st('3.4', 'mm') }, { rain_entity: 'sensor.total', rain_window: 45 }, 'line');
    expect(norm(min.querySelector('.rl')?.textContent)).toBe('Rain 45 min');
  });

  it('dry reads Dry with 0', () => {
    const host = draw('en', { 'sensor.total': st('0', 'mm') }, { rain_entity: 'sensor.total' }, 'line', true);
    expect(norm(host.querySelector('.rl')?.textContent)).toBe('Dry next hour');
    expect(host.querySelector('.rv')?.textContent).toBe(`0${NBSP}mm`);
  });

  it('bars give their headline and no total', () => {
    const forecast = Array.from({ length: 13 }, (_, i) => ({ datetime: local(START + i * 5 * M), precipitation: i >= 4 ? 3 : 0 }));
    const host = draw('en', { 'sensor.total': st('0', 'mm/h', { forecast }) }, { rain_entity: 'sensor.total' }, 'line');
    expect(norm(host.querySelector('.rl')?.textContent)).toBe('Rain from 13:20, moderate');
    expect(host.querySelector('.rv')).toBeNull();
  });
});

describe('styles', () => {
  it('are a css block without em or en dashes and with no hex colours', () => {
    const text = rainBlockStyles.cssText;
    expect(text).toContain('.rmeter');
    expect(text).not.toMatch(/[\u2013\u2014]/);
    expect(text).not.toMatch(/#[0-9a-f]{3,6}/i);
  });
});
