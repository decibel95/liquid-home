// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PALETTE, thresholdColour, tone, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import '../../../src/cards/sensor';
import { LiquidHomeSensorCard } from '../../../src/cards/sensor/card';
import { defaultConfig, hoursToShow, normalizeConfig, pruneConfig } from '../../../src/cards/sensor/config';
import { zoneDateTime } from '../../../src/sensors';
import { zoneTime, type SensorHass } from '../../../src/sensors';
import { cardStates, RAMP, sensorCardHass, type CardState } from './fixtures';
import type { FakeHistoryConnection } from './fake-connection';
import { cssRules } from '../tile/helpers';

/**
 * The sensor card (plan 2.6). happy-dom has no layout, so the tests give every element the box of the card body
 * (`width` minus the 2 border and 44 padding: 354 on a 400 card, 274 on a 320 card, P4-TOK-1) and a readout width
 * model for the step-down; the real layout is checked on the dev harness in Chromium (report).
 */

let bodyWidth = 354;
const rect = () => ({ x: 0, y: 0, left: 0, top: 0, width: bodyWidth, height: 64, right: bodyWidth, bottom: 64, toJSON: () => ({}) });
/** Readout width model: px per character at 18cqw, step M (44 px) and step S (24 px). */
const PER_CHAR = { '': 35, m: 22, s: 12 };

/** happy-dom's ResizeObserver never fires: like a browser, this one reports once when an element is observed. */
class FakeResizeObserver {
  constructor(private readonly cb: ResizeObserverCallback) {}
  observe(): void {
    queueMicrotask(() => this.cb([], this as unknown as ResizeObserver));
  }
  unobserve(): void {}
  disconnect(): void {}
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(rect as () => DOMRect);
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
    configurable: true,
    get(this: HTMLElement) {
      if (!this.classList.contains('big')) return 0;
      const level = this.classList.contains('s') ? 's' : this.classList.contains('m') ? 'm' : '';
      return Math.min((this.textContent ?? '').length * PER_CHAR[level], level === 's' ? bodyWidth : Infinity);
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('big') ? bodyWidth : 0;
    },
  });
});

let mounted: LiquidHomeSensorCard[] = [];
afterEach(() => {
  for (const c of mounted) c.remove();
  mounted = [];
  vi.restoreAllMocks();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(rect as () => DOMRect);
});

/** Lets the fake connection answer, the hub's frame run and the card render. */
async function settle(card: LiquidHomeSensorCard): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 20));
    await card.updateComplete;
  }
}

interface Mounted {
  card: LiquidHomeSensorCard;
  hass: HomeAssistant;
  connection: FakeHistoryConnection;
  root: ShadowRoot;
}

async function mount(state: CardState, opts: { glass?: 'dark' | 'light'; width?: number; config?: Record<string, unknown>; all?: CardState[] } = {}): Promise<Mounted> {
  bodyWidth = (opts.width ?? 400) - 46;
  const { hass, connection } = sensorCardHass(opts.all ?? [state]);
  const card = document.createElement(TAGS.sensor) as LiquidHomeSensorCard;
  card.setConfig({ type: CARD_TYPES.sensor, entity: state.stateObj.entity_id, ...state.config, ...opts.config, look: { glass: opts.glass ?? 'dark' } });
  card.hass = hass;
  document.body.append(card);
  mounted.push(card);
  await settle(card);
  return { card, hass, connection, root: card.shadowRoot! };
}

const q = <T extends Element = HTMLElement>(root: ShadowRoot, sel: string) => root.querySelector<T>(sel as never) as T | null;
const text = (root: ShadowRoot, sel: string) => q(root, sel)?.textContent?.trim() ?? null;
const byKey = (key: string, now?: number) => cardStates(now).find((c) => c.key === key)!;

describe('sensor card config (plan 2.6 options)', () => {
  it('is registered under its tag and rejects a non-sensor entity', () => {
    expect(customElements.get(TAGS.sensor)).toBe(LiquidHomeSensorCard);
    const card = document.createElement(TAGS.sensor) as LiquidHomeSensorCard;
    expect(() => card.setConfig({ entity: 'light.a' })).toThrow(/sensor/);
    expect(() => card.setConfig({ entity: 'sensor.a' })).not.toThrow();
    expect(() => card.setConfig({ entity: 'binary_sensor.a' })).not.toThrow();
  });

  it('fills the defaults and prunes them again', () => {
    const cfg = normalizeConfig({ entity: 'sensor.a' });
    expect(cfg).toMatchObject({ type: CARD_TYPES.sensor, hours_to_show: 24, look: { glass: 'theme', blur: 30, motion: 'rich' }, config_version: 1 });
    expect(cfg).not.toHaveProperty('thresholds');
    expect(pruneConfig(cfg)).toEqual({ type: defaultConfig.type, entity: 'sensor.a', config_version: 1 });
  });

  it('hours_to_show: 1 to 168 whole hours, default 24 (D-8)', () => {
    expect([hoursToShow(1), hoursToShow(168), hoursToShow(0), hoursToShow(500), hoursToShow(6.4), hoursToShow('48'), hoursToShow('x'), hoursToShow(undefined)]).toEqual([1, 168, 1, 168, 6, 48, 24, 24]);
  });

  it('thresholds: invalid rules are dropped with a console warning, never a crash (P4-CHO-31)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const cfg = normalizeConfig({ entity: 'sensor.a', thresholds: [{ below: 19, colour: 'cool' }, { above: 22, colour: 'heat' }, { below: 1, above: 2, colour: 'warn' }, { above: 30, colour: 'alert' }] });
    expect(cfg.thresholds).toEqual([
      { below: 19, colour: 'cool' },
      { above: 30, colour: 'alert' },
    ]);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(normalizeConfig({ entity: 'sensor.a', thresholds: 'nope' }).thresholds).toEqual([]);
  });

  it('look: unknown values fall back to the default', () => {
    expect(normalizeConfig({ entity: 'sensor.a', look: { glass: 'pink', blur: -1, motion: 'fast' } }).look).toEqual({ glass: 'theme', blur: 30, motion: 'rich' });
    expect(normalizeConfig({ entity: 'sensor.a', look: { glass: 'light', blur: 12, motion: 'minimal' } }).look).toEqual({ glass: 'light', blur: 12, motion: 'minimal' });
  });
});

describe('every fixture and demo state on both glasses at 400 and 320 px (research-demo 7, gate 1 Fixture data)', () => {
  const now = Date.now();
  const states = cardStates(now);
  const cases = states.flatMap((s) => (['dark', 'light'] as const).flatMap((glass) => (s.narrow ? [320] : [400, 320]).map((width) => ({ s, glass, width }))));

  it.each(cases.map((c) => [c.s.key, c.glass, c.width, c] as const))('%s on %s glass at %i px', async (_k, _g, _w, { s, glass, width }) => {
    const { root, hass } = await mount(s, { glass, width });
    const section = q(root, 'section')!;
    expect(section.className).toBe(`lc rim g-${glass} m-rich`);
    expect(text(root, 'header h2')).toBe(s.stateObj.attributes.friendly_name);
    // Readout: value and unit, value text never carries a colour of its own (P4-TOK-12).
    expect(text(root, '.rd .big')).toBe(s.expect.value);
    expect(text(root, '.rd .unit')).toBe(s.expect.unit ?? null);
    expect(q(root, '.rd .big')!.getAttribute('style')).toBeNull();
    expect(q(root, '.rd')!.classList.contains('un')).toBe(!!s.expect.dim);
    // Header icon: the band colour on the .hband wrapper only (P4-COL-1, P4-COL-2), with bandMotion (GD8).
    const hband = q(root, '.hband')!;
    expect(hband.classList.contains('band-motion')).toBe(true);
    expect(hband.dataset.band).toBe(s.expect.band);
    expect(hband.style.color).toBe(s.expect.band === 'plain' ? 'var(--lc-fg3)' : thresholdColour(s.expect.band, glass));
    expect(q(root, '.hicon')!.classList.contains('un')).toBe(s.stateObj.state === 'unavailable' || s.stateObj.state === 'unknown');
    // History 44 button with its label.
    expect(q(root, 'button.press.power.history')!.getAttribute('aria-label')).toBe('History');
    // Sparkline: numeric only, body width x 64, nothing drawn for empty data (P4-CHO-4 A), none when unavailable.
    const spark = q(root, '.lc-spark');
    if (s.expect.spark === 'none') {
      expect(spark).toBeNull();
    } else {
      expect(spark!.getAttribute('role')).toBe('img');
      expect(spark!.getAttribute('tabindex')).toBe('0');
      const svg = spark!.querySelector('svg')!;
      expect([svg.getAttribute('width'), svg.getAttribute('height')]).toEqual([String(width - 46), '64']);
      expect(svg.getAttribute('style')).toBe(`color: ${tone(PALETTE.neutral, glass)}`);
      const d = spark!.querySelector('path')!.getAttribute('d');
      if (s.expect.spark === 'line') expect(d).toMatch(/^M/);
      else expect(d).toBe('');
    }
    // Subline (P4-CHO-8, P4-CHO-12, P4-CHO-15, P4-CHO-33).
    const sub = text(root, 'header .sub')!;
    const st = s.stateObj;
    if (st.state === 'unavailable') expect(sub).toBe('Unavailable');
    else if (st.state === 'unknown') expect(sub).toBe('Unknown');
    else if (s.key === 'timestamp') expect(sub).toBe('Today');
    else if (st.last_changed === '2026-11-28T08:57:00.000Z') expect(sub).toBe(st.entity_id.startsWith('binary_sensor.') ? 'Since Nov 28, 09:57' : 'Updated Nov 28, 09:57');
    else expect(sub).toBe(`${st.entity_id.startsWith('binary_sensor.') ? 'Since' : 'Updated'} ${zoneTime(hass as unknown as SensorHass, new Date(now))}`);
  });

  it('labels the sparkline as the gate 1 boards (P4-CHO-6), following the drawn data', async () => {
    const label = async (key: string) => q((await mount(byKey(key, now))).root, '.lc-spark')!.getAttribute('aria-label');
    expect(await label('ramp')).toBe('Ramp, last 24 hours, from 14.0 to 17.9 °C');
    expect(await label('temperature')).toBe('Outside Temperature, last 24 hours, constant at 15.6 °C');
    expect(await label('energy')).toBe('Total energy 1, last 24 hours, from 1,732.00 to 1,876.00 kWh');
    expect(await label('gas')).toBe('Total gas 2, last 24 hours, from 101.44 to 106.24 m³');
    expect(await label('negative')).toBe('Grid power, last 24 hours, from -350 to 50 W');
    expect(await label('no_history')).toBe('No history sensor, no history in the last 24 hours');
    expect(await label('unknown_empty')).toBe('Backup Last successful automatic backup size, no history in the last 24 hours');
    const unknownAt = Date.parse(byKey('unknown_past', now).stateObj.last_changed!);
    const { root, hass } = await mount(byKey('unknown_past', now));
    expect(q(root, '.lc-spark')!.getAttribute('aria-label')).toBe(`Ramp, last 24 hours, from 14.3 to 17.9 °C, unknown since ${zoneTime(hass as unknown as SensorHass, new Date(unknownAt))}`);
    expect(await label('energy_7d')).toMatch(/^Total energy 1, last 7 days, from /);
  });

  it('has exactly one backdrop-filter, on the glass surface (plan 2.14)', () => {
    const css = LiquidHomeSensorCard.styles.flat().map((s) => (s as { cssText: string }).cssText).join('\n');
    expect(css.match(/(?<!-webkit-)backdrop-filter\s*:/g)).toHaveLength(1);
  });

  it('a binary sensor and a text sensor open no history key; a numeric one opens one per window (D-24)', async () => {
    const m1 = await mount(byKey('motion_on'));
    expect(m1.connection.subscriptions).toHaveLength(0);
    const m2 = await mount(byKey('unavailable'));
    expect(m2.connection.subscriptions).toHaveLength(0);
    const m3 = await mount(byKey('ramp'));
    expect(m3.connection.open('sensor.lh_fixture_ramp')).toHaveLength(1);
    const m4 = await mount(byKey('energy_7d'));
    expect(m4.connection.commands.map((c) => c.type)).toEqual(['recorder/statistics_during_period']);
  });
});

describe('readout step-down (P4-TOK-7, P4-CHO-11)', () => {
  it('steps the 60 character value down to 24 px in two lines at 400 and 320 px', async () => {
    for (const width of [400, 320]) {
      const { root } = await mount(byKey('long_value'), { width });
      expect(q(root, '.big')!.className).toBe('big s');
    }
  });

  it('keeps short values at 18cqw and takes 44 px for a word that only fits there', async () => {
    expect(q((await mount(byKey('motion_on'))).root, '.big')!.className).toBe('big');
    expect(q((await mount(byKey('connectivity_off'))).root, '.big')!.className).toBe('big m');
  });

  it('steps the unit with the value, from the existing sizes', async () => {
    const wide = await mount(byKey('energy'));
    expect([q(wide.root, '.big')!.className, q(wide.root, '.unit')!.className]).toEqual(['big', 'unit']);
    const stepM = await mount(byKey('energy'), { width: 320 });
    expect([q(stepM.root, '.big')!.className, q(stepM.root, '.unit')!.className]).toEqual(['big m', 'unit m']);
    const stepS = await mount(byKey('energy'), { width: 200 });
    expect([q(stepS.root, '.big')!.className, q(stepS.root, '.unit')!.className]).toEqual(['big s', 'unit s']);
    const css = LiquidHomeSensorCard.styles.flat().map((s) => (s as { cssText: string }).cssText).join('\n');
    expect(css).toMatch(/\.big\.m \{\s*font-size: 44px;/);
    expect(css).toMatch(/\.unit\.m \{\s*font-size: 18px;/);
    expect(css).toMatch(/\.big\.s \{\s*font-size: 24px;\s*font-weight: 300;\s*letter-spacing: -0\.03em;[\s\S]*?-webkit-line-clamp: 2;/);
    expect(css).toMatch(/\.unit\.s \{\s*font-size: 13px;/);
  });
});

describe('hass forwarding after an HA restart', () => {
  it('renders when only config.components or the connection changed, so the controller sees them', async () => {
    const { card, hass } = await mount(byKey('energy'));
    const should = (prev: HomeAssistant) => (card as unknown as { shouldUpdate(c: Map<string, unknown>): boolean }).shouldUpdate(new Map([['hass', prev]]));
    card.hass = { ...hass };
    expect(should(hass)).toBe(false);
    card.hass = { ...hass, config: { ...hass.config, components: [...(hass.config.components ?? []), 'history'] } };
    expect(should(hass)).toBe(true);
    card.hass = { ...hass, connection: Object.create(hass.connection!) as HomeAssistant['connection'] };
    expect(should(hass)).toBe(true);
  });
});

describe('scrub through the card (GD1 to GD4, GD5 note, D-25)', () => {
  const pointer = (el: Element, type: string, x: number, pointerType = 'mouse') =>
    el.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType, clientX: x, clientY: 30, bubbles: true, button: 0 }));
  const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

  let now = 0;
  beforeEach(() => {
    now = Date.now();
  });

  it('pointer: readout and subline follow, the marker shows, release and leave return to live', async () => {
    const { card, root } = await mount(byKey('ramp', now));
    const spark = q(root, '.lc-spark')!;
    expect(text(root, '.big')).toBe('14.0');
    pointer(spark, 'pointerdown', 177);
    await card.updateComplete;
    // The middle of the window: the ramp's top (17.9) at hour 12 (index 24 of 49).
    expect(text(root, '.big')).toBe('17.9');
    expect(text(root, '.unit')).toBe('°C');
    expect(text(root, 'header .sub')).toMatch(/^\d\d:\d\d, min 14\.0, max 17\.9$/);
    expect(spark.querySelector('.lc-spark-hair')!.getAttribute('display')).toBeNull();
    expect(spark.querySelector('.lc-spark-dot')!.getAttribute('display')).toBeNull();
    // The live region is filled on keyboard moves only (GD4).
    expect(text(root, '.lc-spark-live')).toBe('');
    pointer(spark, 'pointermove', 300);
    await card.updateComplete;
    expect(text(root, '.big')).not.toBe('17.9');
    pointer(spark, 'pointerup', 300);
    pointer(spark, 'pointerleave', 300);
    await card.updateComplete;
    expect(text(root, '.big')).toBe('14.0');
    expect(text(root, 'header .sub')).toMatch(/^Updated /);
    expect(spark.querySelector('.lc-spark-hair')!.getAttribute('display')).toBe('none');
  });

  it('touch: a vertical move gives up, a horizontal 8 px move scrubs, lifting returns to live', async () => {
    const { card, root } = await mount(byKey('ramp', now));
    const spark = q(root, '.lc-spark')!;
    const touch = (type: string, x: number, y: number) => spark.dispatchEvent(new PointerEvent(type, { pointerId: 2, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    touch('pointerdown', 100, 30);
    touch('pointermove', 101, 40);
    touch('pointermove', 200, 40);
    await card.updateComplete;
    expect(text(root, 'header .sub')).toMatch(/^Updated /);
    touch('pointerup', 200, 40);
    touch('pointerdown', 100, 30);
    touch('pointermove', 109, 31);
    await card.updateComplete;
    expect(text(root, 'header .sub')).toMatch(/, min 14\.0, max 17\.9$/);
    touch('pointerup', 109, 31);
    await card.updateComplete;
    expect(text(root, 'header .sub')).toMatch(/^Updated /);
  });

  it('keyboard: Left starts at the newest, steps back, Home, Escape and blur return to live; the live region speaks', async () => {
    const { card, root, hass } = await mount(byKey('ramp', now));
    const spark = q(root, '.lc-spark')!;
    spark.focus();
    key(spark, 'ArrowLeft');
    await card.updateComplete;
    const newest = text(root, 'header .sub')!;
    expect(text(root, '.big')).toBe('14.0');
    expect(newest).toMatch(/^\d\d:\d\d, min 14\.0, max 17\.9$/);
    const time = newest.slice(0, 5);
    expect(text(root, '.lc-spark-live')).toBe(`14.0 °C, ${time}`);
    key(spark, 'ArrowLeft');
    await card.updateComplete;
    expect(text(root, 'header .sub')).not.toBe(newest);
    key(spark, 'Home');
    await card.updateComplete;
    expect(text(root, '.big')).toBe(String(RAMP[0]));
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    spark.dispatchEvent(esc);
    await card.updateComplete;
    expect(esc.defaultPrevented).toBe(true);
    expect(text(root, 'header .sub')).toMatch(/^Updated /);
    expect(text(root, '.lc-spark-live')).toBe('');
    key(spark, 'End');
    await card.updateComplete;
    expect(text(root, 'header .sub')).toMatch(/, min /);
    spark.dispatchEvent(new FocusEvent('blur'));
    await card.updateComplete;
    expect(text(root, 'header .sub')).toBe(`Updated ${zoneTime(hass as unknown as SensorHass, new Date(now))}`);
  });

  it('statistics (168 h): the hour mean in the readout, that hour min and max in the subline (D-25), one hour per key', async () => {
    const state = byKey('ramp_7d', now);
    const { card, root } = await mount(state);
    const spark = q(root, '.lc-spark')!;
    key(spark, 'ArrowLeft'); // the "now" point (the current state)
    key(spark, 'ArrowLeft'); // the newest full hour
    await card.updateComplete;
    const row = state.stats![state.stats!.length - 1];
    expect(text(root, '.big')).toBe(row.mean!.toFixed(1));
    expect(text(root, 'header .sub')).toMatch(new RegExp(`, min ${row.min!.toFixed(1)}, max ${row.max!.toFixed(1)}$`));
    expect(text(root, 'header .sub')).toMatch(/^[A-Z][a-z]{2} \d+, \d\d:\d\d, /);
    key(spark, 'ArrowLeft');
    await card.updateComplete;
    const prev = state.stats![state.stats!.length - 2];
    expect(text(root, '.big')).toBe(prev.mean!.toFixed(1));
  });

  it('back to live resets the fit cache: a stepped-down level of the same text is measured again', async () => {
    const { card, root } = await mount(byKey('ramp', now));
    const spark = q(root, '.lc-spark')!;
    spark.focus();
    key(spark, 'ArrowLeft'); // the newest point: the same text as live
    await card.updateComplete;
    for (const el of [q(root, '.big')!, q(root, '.unit')!]) el.classList.add('m');
    spark.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await card.updateComplete;
    expect(q(root, '.big')!.className).toBe('big');
  });

  it('a live value keeps the line and moves the readout; a window switch keeps the old line until the new data (GD6)', async () => {
    const state = byKey('ramp', now);
    const { card, root, hass, connection } = await mount(state);
    const before = q(root, '.lc-spark path')!.getAttribute('d');
    connection.delay = 200;
    card.setConfig({ type: CARD_TYPES.sensor, entity: state.stateObj.entity_id, hours_to_show: 6 });
    await settle(card);
    expect(q(root, '.lc-spark path')!.getAttribute('d')).toBe(before);
    expect(q(root, '.lc-spark')!.getAttribute('aria-label')).toMatch(/last 24 hours/);
    await new Promise((r) => setTimeout(r, 250));
    await settle(card);
    expect(q(root, '.lc-spark path')!.getAttribute('d')).not.toBe(before);
    expect(q(root, '.lc-spark')!.getAttribute('aria-label')).toBe('Ramp, last 6 hours, from 14.0 to 16.3 °C');
    // A new state: the readout follows at once.
    card.hass = { ...hass, states: { ...hass.states, [state.stateObj.entity_id]: { ...state.stateObj, state: '14.2', last_changed: new Date().toISOString() } } };
    await settle(card);
    expect(text(root, '.big')).toBe('14.2');
  });
});

describe('band colours on the header icon only (P4-COL-2, P4-TOK-12, GD8, GD9)', () => {
  it('a threshold band colours the header icon; value, unit and line stay as they are', async () => {
    for (const glass of ['dark', 'light'] as const) {
      const { root } = await mount(byKey('threshold_warn'), { glass });
      expect(q(root, '.hband')!.style.color).toBe(thresholdColour('warn', glass));
      for (const el of root.querySelectorAll('[style]')) {
        if (el.classList.contains('hband') || el.tagName.toLowerCase() === 'section') continue;
        expect(el.getAttribute('style')).not.toContain(thresholdColour('warn', glass));
      }
      expect(q(root, '.lc-spark svg')!.getAttribute('style')).toBe(`color: ${tone(PALETTE.neutral, glass)}`);
    }
  });

  it('bands on the displayed number, no hysteresis (GD9)', async () => {
    const state = byKey('threshold_warn');
    const { card, root, hass } = await mount(state);
    const bands: string[] = [];
    for (const v of ['21.94', '21.96', '22.02', '21.95', '21.9']) {
      card.hass = { ...hass, states: { ...hass.states, [state.stateObj.entity_id]: { ...state.stateObj, state: v } } };
      await card.updateComplete;
      bands.push(`${text(root, '.big')} ${q(root, '.hband')!.dataset.band}`);
    }
    expect(bands).toEqual(['21.9 normal', '22.0 warn', '22.0 warn', '22.0 warn', '21.9 normal']);
  });

  it('the band colour fades with bandMotion (0.8 s), instant under look.motion minimal', () => {
    const css = LiquidHomeSensorCard.styles.flat().map((s) => (s as { cssText: string }).cssText).join('\n');
    expect(css).toMatch(/\.band-motion \{\s*transition:\s*color 800ms ease/);
    expect(css).toMatch(/\.m-minimal \.band-motion \{\s*transition: none;/);
  });
});

describe('History and the sheet', () => {
  it('History opens the history page of the entity; it is hidden while hosted in the sheet', async () => {
    const { card, root } = await mount(byKey('ramp'));
    const on = vi.fn();
    window.addEventListener('location-changed', on);
    q(root, 'button.history')!.click();
    window.removeEventListener('location-changed', on);
    expect(on).toHaveBeenCalledTimes(1);
    expect(window.location.pathname + window.location.search).toBe('/history?entity_id=sensor.lh_fixture_ramp');
    card.inSheet = true;
    await card.updateComplete;
    expect(q(root, 'button.history')).toBeNull();
    expect(q(root, 'slot[name="header-action"]')).not.toBeNull();
  });

  it('shows the not found text for a missing entity and a loading text without hass', async () => {
    const card = document.createElement(TAGS.sensor) as LiquidHomeSensorCard;
    card.setConfig({ entity: 'sensor.missing' });
    document.body.append(card);
    mounted.push(card);
    await card.updateComplete;
    expect(card.shadowRoot!.textContent).toContain('Loading');
    card.hass = sensorCardHass([]).hass;
    await card.updateComplete;
    expect(card.shadowRoot!.textContent).toContain('Entity not found: sensor.missing');
  });
});

describe('reattach and long-window times', () => {
  it('a reattached card measures its body again and the sparkline follows the new width', async () => {
    const { card, root } = await mount(byKey('ramp'));
    const width = () => q(root, '.lc-spark svg')!.getAttribute('width');
    expect(width()).toBe('354');
    card.remove();
    bodyWidth = 274;
    document.body.append(card);
    await settle(card);
    expect(width()).toBe('274');
  });

  it('a new card with cached hub data draws the sparkline at the measured width in its first update cycle, never 0', async () => {
    const { hass } = await mount(byKey('ramp'));
    // A ResizeObserver that never reports: the width must come from the synchronous measure in updated().
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    try {
      const card = document.createElement(TAGS.sensor) as LiquidHomeSensorCard;
      card.setConfig({ type: CARD_TYPES.sensor, entity: byKey('ramp').stateObj.entity_id, look: { glass: 'dark' } });
      card.hass = hass;
      const widths: (string | null)[] = [];
      card.addController({ hostUpdated: () => widths.push(card.shadowRoot!.querySelector('.lc-spark svg')?.getAttribute('width') ?? null) });
      document.body.append(card);
      mounted.push(card);
      // Lit resolves updateComplete per cycle; the re-render that updated() asks for runs in the same microtask turn.
      while (!(await card.updateComplete));
      expect(card.shadowRoot!.querySelector('.lc-spark svg')!.getAttribute('width')).toBe('354');
      expect(card.shadowRoot!.querySelector('.lc-spark svg path')!.getAttribute('d')).toMatch(/^M/);
      // The cycle settles on the measured width before any frame; only the pre-measure first render can carry 0.
      expect(widths[widths.length - 1]).toBe('354');
      expect(widths.slice(1).every((w) => w !== '0')).toBe(true);
    } finally {
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    }
  });

  it('formats a time beyond 24 hours as one date and time in HA language and hour cycle', () => {
    const d = new Date('2026-11-28T13:05:00Z');
    const hass = (locale: Record<string, string>) => ({ locale: { time_zone: 'server', ...locale }, config: { time_zone: 'Europe/Amsterdam' } }) as unknown as SensorHass;
    expect(zoneDateTime(hass({ language: 'en', time_format: '24' }), d)).toBe('Nov 28, 14:05');
    expect(zoneDateTime(hass({ language: 'en', time_format: '12' }), d)).toMatch(/^Nov 28, 2:05\sPM$/);
    expect(zoneDateTime(hass({ language: 'de', time_format: '24' }), d)).toMatch(/^28\. Nov\.?,? 14:05$/);
  });
});

describe('long units, -0 and decimals (SN-3, CS-F3, SN-4)', () => {
  const now = Date.now();
  const series = (c: CardState, rows: { t: number; s: string }[], state: string): CardState => ({ ...c, stateObj: { ...c.stateObj, state }, dp: undefined, raw: rows });

  it('SN-3: the unit shrinks and ends in an ellipsis, at most half the readout; the value keeps its room', () => {
    const css = LiquidHomeSensorCard.styles.flat().map((s) => (s as { cssText: string }).cssText).join('\n');
    expect(cssRules(css)['.unit']).toEqual({ flex: '0 1 auto', 'min-width': '0', 'max-width': '50%', overflow: 'hidden', 'text-overflow': 'ellipsis', 'white-space': 'nowrap' });
  });

  it('CS-F3: a sparkline that stays between -0.04 and 0.03 says "constant at 0.0 °C", never "-0.0"', async () => {
    const base = byKey('ramp', now);
    const c = series(base, [-0.04, 0.03, -0.01, 0.02, -0.04].map((v, i) => ({ t: now - (4 - i) * 30 * 60_000, s: String(v) })), '-0.04');
    c.dp = 1;
    const { root } = await mount(c);
    const label = q(root, '.lc-spark')!.getAttribute('aria-label')!;
    expect(label).toBe('Ramp, last 24 hours, constant at 0.0 °C');
    expect(text(root, '.big')).toBe('0.0');
  });

  it('SN-4: without display_precision the label uses the most decimals of the state and the drawn points', async () => {
    const base = byKey('ramp', now);
    const c = series(base, [21.53, 21.6, 21.5].map((v, i) => ({ t: now - (2 - i) * 30 * 60_000, s: String(v) })), '21.5');
    const { root } = await mount(c);
    expect(q(root, '.lc-spark')!.getAttribute('aria-label')).toBe('Ramp, last 24 hours, from 21.50 to 21.60 °C');
  });
});

describe('sensor card stub config', () => {
  const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) => [entity_id, { entity_id, state, attributes }] as const;
  const stub = (...e: (readonly [string, unknown])[]) =>
    LiquidHomeSensorCard.getStubConfig({ states: Object.fromEntries(e) } as unknown as HomeAssistant).entity;

  it('skips unknown and unavailable sensors', () => {
    expect(stub(st('sensor.backup', 'unknown', { unit_of_measurement: 'x' }), st('sensor.b', 'unavailable'), st('sensor.ok', '5', { unit_of_measurement: 'W' }))).toBe('sensor.ok');
  });
  it('prefers a measured temperature, then any measured sensor', () => {
    const w = st('sensor.w', '5', { unit_of_measurement: 'W', state_class: 'measurement' });
    const t = st('sensor.t', '21', { unit_of_measurement: 'C', state_class: 'measurement', device_class: 'temperature' });
    const u = st('sensor.u', '1', { unit_of_measurement: 'x' });
    expect(stub(u, w, t)).toBe('sensor.t');
    expect(stub(u, w)).toBe('sensor.w');
  });
  it('falls back to a usable non-numeric sensor, then any sensor, then the placeholder', () => {
    expect(stub(st('sensor.a', 'unknown'), st('sensor.b', 'on'))).toBe('sensor.b');
    expect(stub(st('sensor.a', 'unknown'))).toBe('sensor.a');
    expect(stub()).toBe('sensor.example');
  });
});

