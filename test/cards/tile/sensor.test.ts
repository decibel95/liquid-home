// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ICONS, PALETTE, SPARKLINE, TINT, UNAVAILABLE_POWER_OPACITY, classIcon, rgba, thresholdColour, tone, type HomeAssistant } from '@decibel95/liquid-core';
import '../../../src/cards/tile';
import '../../../src/cards/sensor';
import { lightSheet } from '../../../src/cards/sheet/open';
import { LiquidHomeTile } from '../../../src/cards/tile/liquid-home-tile';
import { normalizeConfig, pruneConfig, sheetConfig } from '../../../src/cards/tile/config';
import { tileDomain } from '../../../src/cards/tile/text';
import { cardStates, sensorCardHass, type CardState } from '../sensor/fixtures';
import { $, $$, cssRules, text, type AnyEl } from './helpers';

/**
 * Plan 2.8, the tile for sensors and binary sensors (P4-CHO-16 to 18, P4-CHO-32, P4-CHO-33, P4-TOK-2, GD8): the class
 * icon as a static span tinted by band at TINT.tile / TINT.tileEdge (the neutral for a normal reading), plain fg3 for an
 * off binary sensor, unavailable and unknown at UNAVAILABLE_POWER_OPACITY; the formatted value in the subline; the tile
 * sparkline 96 x 44 for numeric sensors, not focusable; the body opens the sheet with the sensor card, passing
 * thresholds and hours_to_show. States are the gate 1 SensorTiles states (test/cards/sensor/fixtures.ts).
 */

const ALL = cardStates();
const byKey = (key: string): CardState => ALL.find((c) => c.key === key)!;

/** Front Door closed (SensorTiles section 4, fixture lh_fixture_door off): derived from the door_open state. */
const DOOR_CLOSED: CardState = {
  ...byKey('door_open'),
  key: 'door_closed',
  stateObj: { ...byKey('door_open').stateObj, entity_id: 'binary_sensor.lh_fixture_door_closed', state: 'off' },
  expect: { value: 'Closed', spark: 'none', band: 'plain' },
};
const STATES = [...ALL, DOOR_CLOSED];
const state = (key: string) => STATES.find((c) => c.key === key)!;

const mounted: HTMLElement[] = [];
afterEach(() => {
  vi.useRealTimers();
  lightSheet()?.close();
  for (const el of mounted) el.remove();
  mounted.length = 0;
  vi.restoreAllMocks();
});

/** Lets the fake history connection answer, the hub's frame run and the tile render. */
async function settle(el: AnyEl): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 20));
    await el.updateComplete;
  }
}

async function mount(c: CardState, opts: { glass?: 'dark' | 'light'; config?: Record<string, unknown>; hass?: HomeAssistant } = {}) {
  const { hass, connection } = sensorCardHass(STATES);
  const tile = document.createElement('liquid-home-tile') as AnyEl;
  const look = { glass: opts.glass ?? 'dark', ...((opts.config?.look as object | undefined) ?? {}) };
  tile.setConfig({ type: 'custom:liquid-home-tile', entity: c.stateObj.entity_id, ...c.config, ...opts.config, look });
  tile.hass = opts.hass ?? hass;
  document.body.append(tile);
  mounted.push(tile);
  await settle(tile);
  return { tile, hass, connection };
}

const icon = (t: AnyEl) => $(t, '.power') as HTMLElement;
const spark = (t: AnyEl) => $(t, '.lc-spark') as HTMLElement | null;
/**
 * An inline style value: Lit's styleMap clears a property on a later render with `style[name] = null`, which a browser
 * treats as empty (LegacyNullToEmptyString) and happy-dom stores as "null".
 */
const inline = (v: string) => (v === 'null' ? '' : v);
const rgbaRe = (hex: string, a: number) => new RegExp(rgba(hex, a).replace(/[(),.]/g, (c) => `\\${c}`).replace(/,/g, ',\\s*'));

/** The tile cases: the gate 1 SensorTiles states (numeric bands, binaries, unavailable, unknown, no sparkline kinds). */
const CASES: { key: string; name: string; sub: string; band: 'plain' | 'normal' | 'cool' | 'warn' | 'alert'; spark: boolean; dim?: boolean }[] = [
  { key: 'temperature', name: 'Outside Temperature', sub: '15.6 °C', band: 'normal', spark: true },
  { key: 'humidity', name: 'Outside Humidity', sub: '54%', band: 'normal', spark: true },
  { key: 'energy', name: 'Total energy 1', sub: '1,876.00 kWh', band: 'normal', spark: true },
  { key: 'negative', name: 'Grid power', sub: '-350 W', band: 'normal', spark: true },
  { key: 'ramp', name: 'Ramp', sub: '14.0 °C', band: 'normal', spark: true },
  { key: 'threshold_cool', name: 'Threshold sensor', sub: '17.5 °C', band: 'cool', spark: true },
  { key: 'threshold_normal', name: 'Threshold sensor', sub: '20.0 °C', band: 'normal', spark: true },
  { key: 'threshold_warn', name: 'Threshold sensor', sub: '22.5 °C', band: 'warn', spark: true },
  { key: 'battery_12', name: 'Outside Temperature Battery', sub: '12%', band: 'warn', spark: true },
  { key: 'battery_99', name: 'Carbon dioxide Battery', sub: '99%', band: 'normal', spark: true },
  { key: 'battery_8', name: 'Outside Temperature Battery', sub: '8%', band: 'alert', spark: true },
  { key: 'no_history', name: 'No history sensor', sub: '19.0 °C', band: 'normal', spark: true },
  { key: 'enum', name: 'Thermostat', sub: 'Eco', band: 'normal', spark: false },
  { key: 'timestamp', name: 'Sun Next setting', sub: 'in 5 hours', band: 'normal', spark: false },
  { key: 'text', name: 'Washing machine', sub: 'Washing cycle done', band: 'normal', spark: false },
  { key: 'long_value', name: 'Dishwasher', sub: 'Dishwasher finished the eco program, please empty the racks.', band: 'normal', spark: false },
  { key: 'no_unit', name: 'No unit sensor', sub: '42', band: 'normal', spark: false },
  { key: 'unavailable', name: 'Unavailable sensor', sub: 'Unavailable', band: 'plain', spark: false, dim: true },
  { key: 'unknown_empty', name: 'Backup Last successful automatic backup size', sub: 'Unknown', band: 'plain', spark: true, dim: true },
  { key: 'unknown_past', name: 'Ramp', sub: 'Unknown', band: 'plain', spark: true, dim: true },
  { key: 'motion_on', name: 'Movement Backyard', sub: 'Detected', band: 'normal', spark: false },
  { key: 'moisture_off', name: 'Basement Floor Wet', sub: 'Dry', band: 'plain', spark: false },
  { key: 'moisture_on', name: 'Basement Floor Wet', sub: 'Wet', band: 'alert', spark: false },
  { key: 'door_open', name: 'Front Door', sub: 'Open', band: 'normal', spark: false },
  { key: 'door_closed', name: 'Front Door', sub: 'Closed', band: 'plain', spark: false },
  { key: 'smoke', name: 'Hallway Smoke', sub: 'Detected', band: 'alert', spark: false },
  { key: 'battery_low', name: 'Smoke detector battery', sub: 'Low', band: 'alert', spark: false },
  { key: 'connectivity_off', name: 'Router', sub: 'Disconnected', band: 'plain', spark: false },
  { key: 'charging_off', name: 'Outside Temperature Battery Charging', sub: 'Not charging', band: 'plain', spark: false },
  { key: 'binary_unavailable', name: 'Unavailable binary sensor', sub: 'Unavailable', band: 'plain', spark: false, dim: true },
];

describe('sensor and binary sensor tile per state, both glasses (plan 2.8)', () => {
  for (const glass of ['dark', 'light'] as const) {
    for (const c of CASES) {
      it(`${glass} glass, ${c.key}`, async () => {
        const cs = state(c.key);
        // SN-1: a timestamp sensor reads relative to now, so the clock stands 5 hours before it.
        if (c.key === 'timestamp') vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(cs.stateObj.state) - 5 * 3600000 });
        const { tile } = await mount(cs, { glass });
        const article = $(tile, 'article.tile')!;
        expect(article.classList.contains(`g-${glass}`)).toBe(true);
        expect(article.getAttribute('aria-label')).toBe(`${c.name} sensor`);
        expect(text($(tile, '.name'))).toBe(c.name);
        expect(text($(tile, '.sub'))).toBe(c.sub);

        // P4-CHO-18: a static span, never a button; no steps on a sensor.
        const ic = icon(tile);
        expect(ic.tagName).toBe('SPAN');
        expect(ic.classList.contains('static')).toBe(true);
        expect(ic.classList.contains('band-motion')).toBe(true);
        expect(ic.getAttribute('aria-hidden')).toBe('true');
        expect($(tile, 'button.power')).toBeNull();
        expect($$(tile, 'button.step')).toHaveLength(0);
        expect($(tile, '.steps')).toBeNull();

        const domain = cs.stateObj.entity_id.startsWith('binary_sensor.') ? 'binary_sensor' : 'sensor';
        expect(ic.querySelector('path')!.getAttribute('d')).toBe(ICONS[classIcon(domain, cs.stateObj.attributes.device_class as string | undefined)]);

        if (c.band === 'plain') {
          // P4-CHO-32, P4-CHO-T2: no tint, the fg3 icon; unavailable and unknown at UNAVAILABLE_POWER_OPACITY.
          expect(ic.style.background).toBe('');
          expect(ic.style.borderColor).toBe('');
          expect(ic.style.color).toBe('var(--lc-fg3)');
        } else {
          const colour = thresholdColour(c.band, glass);
          expect(ic.style.background).toMatch(rgbaRe(colour, TINT.tile));
          expect(ic.style.borderColor).toMatch(rgbaRe(colour, TINT.tileEdge));
          expect(ic.style.color).toBe('var(--lc-bright)');
        }
        expect(inline(ic.style.opacity)).toBe(c.dim ? String(UNAVAILABLE_POWER_OPACITY) : '');
        // Value text never takes a band colour.
        expect(($(tile, '.sub') as HTMLElement).style.color).toBe('');

        const sp = spark(tile);
        if (c.spark) {
          expect(sp, 'the tile sparkline').not.toBeNull();
          expect(sp!.classList.contains('lc-spark-tile')).toBe(true);
          expect(sp!.getAttribute('role')).toBe('img');
          expect(sp!.hasAttribute('tabindex')).toBe(false);
          const svg = sp!.querySelector('svg')!;
          expect([svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('viewBox')]).toEqual([
            String(SPARKLINE.tile.width),
            String(SPARKLINE.tile.height),
            `0 0 ${SPARKLINE.tile.width} ${SPARKLINE.tile.height}`,
          ]);
          // The line is always the neutral (P4-CHO-2 A).
          expect(svg.getAttribute('style')).toContain(tone(PALETTE.neutral, glass));
        } else {
          expect(sp, 'right side empty').toBeNull();
        }
      });
    }
  }
});

describe('tint levels (P4-CHO-17 A, P4-TOK, GD8)', () => {
  it('the tile tint is TINT.tile 0.24 and the edge TINT.tileEdge 0.45, the neutral for a normal reading', async () => {
    expect([TINT.tile, TINT.tileEdge]).toEqual([0.24, 0.45]);
    for (const glass of ['dark', 'light'] as const) {
      const { tile } = await mount(state('temperature'), { glass });
      const ic = icon(tile);
      expect(ic.style.background).toMatch(rgbaRe(tone(PALETTE.neutral, glass), 0.24));
      expect(ic.style.borderColor).toMatch(rgbaRe(tone(PALETTE.neutral, glass), 0.45));
      expect(thresholdColour('normal', glass)).toBe(tone(PALETTE.neutral, glass));
    }
  });

  it('a band change keeps the same icon span (core bandMotion fades the tint); minimal motion marks the tile', async () => {
    const c = state('threshold_warn');
    const { tile, hass } = await mount(c);
    const before = icon(tile);
    expect(before.style.background).toMatch(rgbaRe(thresholdColour('warn', 'dark'), TINT.tile));
    const next = { ...hass, states: { ...hass.states, [c.stateObj.entity_id]: { ...c.stateObj, state: '17.5' } } } as HomeAssistant;
    tile.hass = next;
    await settle(tile);
    expect(icon(tile)).toBe(before);
    expect(before.style.background).toMatch(rgbaRe(thresholdColour('cool', 'dark'), TINT.tile));
    expect($(tile, 'article.tile')!.classList.contains('m-rich')).toBe(true);
    const { tile: minimal } = await mount(c, { config: { look: { motion: 'minimal' } } });
    expect($(minimal, 'article.tile')!.classList.contains('m-minimal')).toBe(true);
    const sheets = (LiquidHomeTile.styles as unknown as { cssText: string }[]).map((s) => s.cssText).join('\n');
    expect(cssRules(sheets)['.band-motion']).toBeDefined();
    expect(cssRules(sheets)['.m-minimal .band-motion']).toEqual({ transition: 'none' });
  });

  it('thresholds on the tile pick the band (first match wins)', async () => {
    const c = state('temperature');
    const { tile } = await mount(c, { config: { thresholds: [{ below: 16, colour: 'cool' }, { below: 20, colour: 'alert' }] } });
    expect(icon(tile).style.background).toMatch(rgbaRe(thresholdColour('cool', 'dark'), TINT.tile));
  });

  it('shouldUpdate: a hass where only the connection or the loaded components change still updates a sensor tile', async () => {
    const { tile, hass } = await mount(state('ramp'));
    const shouldUpdate = (prev: HomeAssistant) => (tile as unknown as { shouldUpdate(c: Map<string, unknown>): boolean }).shouldUpdate(new Map([['hass', prev]]));
    // Same states, same connection, same components: nothing to draw.
    tile.hass = { ...hass };
    expect(shouldUpdate(hass)).toBe(false);
    // After an HA restart: a new connection, or a new components list (history loaded later), with the same states.
    tile.hass = { ...hass, connection: { ...(hass.connection as object) } } as HomeAssistant;
    expect(shouldUpdate(hass)).toBe(true);
    tile.hass = { ...hass, config: { ...hass.config, components: [...(hass.config?.components ?? []), 'recorder'] } } as HomeAssistant;
    expect(shouldUpdate(hass)).toBe(true);
  });
});

describe('the tile sparkline (P4-TOK-2, P4-CHO-6, P4-CHO-16)', () => {
  it('draws the ramp line with the card label, over the configured window', async () => {
    const { tile } = await mount(state('ramp'));
    const sp = spark(tile)!;
    expect(sp.getAttribute('aria-label')).toBe('Ramp, last 24 hours, from 14.0 to 17.9 °C');
    expect(sp.querySelector('path')!.getAttribute('d')).toMatch(/^M/);
    const { tile: six, connection } = await mount(state('ramp'), { config: { hours_to_show: 6 } });
    expect(spark(six)!.getAttribute('aria-label')).toMatch(/^Ramp, last 6 hours, from /);
    expect(connection.subscriptions.length).toBeGreaterThan(0);
  });

  it('an unknown sensor keeps its past points (", unknown since"); an empty history draws nothing in the reserved box', async () => {
    const { tile } = await mount(state('unknown_past'));
    expect(spark(tile)!.getAttribute('aria-label')).toMatch(/, unknown since \d\d:\d\d$/);
    const { tile: empty } = await mount(state('no_history'));
    expect(spark(empty)!.querySelector('path')!.getAttribute('d')).toBe('');
    expect(spark(empty)!.getAttribute('aria-label')).toBe('No history sensor, no history in the last 24 hours');
  });

  it('holds no history key for an unavailable or non numeric sensor, and a light tile holds none at all', async () => {
    const { connection } = await mount(state('unavailable'));
    expect(connection.subscriptions).toHaveLength(0);
    const { connection: c2 } = await mount(state('motion_on'));
    expect(c2.subscriptions).toHaveLength(0);
    const { hass, connection: c3 } = sensorCardHass(STATES);
    const light = document.createElement('liquid-home-tile') as AnyEl;
    light.setConfig({ type: 'custom:liquid-home-tile', entity: 'light.x' });
    light.hass = hass;
    document.body.append(light);
    mounted.push(light);
    await settle(light);
    expect((light as unknown as { _spark?: unknown })._spark).toBeUndefined();
    expect(c3.subscriptions).toHaveLength(0);
  });

  it('a reconfigure to a light drops the controller and its history key', async () => {
    const { tile, connection } = await mount(state('ramp'));
    expect(connection.subscriptions.filter((s) => !s.unsubscribed).length).toBeGreaterThan(0);
    tile.setConfig({ type: 'custom:liquid-home-tile', entity: 'light.x' });
    await settle(tile);
    expect(spark(tile)).toBeNull();
    expect((tile as unknown as { _spark?: unknown })._spark).toBeUndefined();
  });
});

describe('tap and config (P4-CHO-18, D-10, D-15)', () => {
  it('the body opens the sheet with the sensor card, passing thresholds and hours_to_show, with History; no service call', async () => {
    const thresholds = [{ below: 19, colour: 'cool' }];
    const c = state('ramp');
    const calls: unknown[] = [];
    const { hass } = sensorCardHass(STATES);
    const h = { ...hass, callService: async (...a: unknown[]) => void calls.push(a) } as HomeAssistant;
    const { tile } = await mount(c, { config: { thresholds, hours_to_show: 48, name: 'Ramp sensor' }, hass: h });
    const body = $(tile, 'button.body') as HTMLButtonElement;
    expect(body.getAttribute('aria-haspopup')).toBe('dialog');
    body.click();
    await settle(tile);
    const sheet = lightSheet()!;
    await sheet.updateComplete;
    await settle(tile);
    expect(sheet.isOpen).toBe(true);
    expect(sheet.owner).toBe(tile);
    const card = sheet.shadowRoot!.querySelector('liquid-home-sensor-card') as AnyEl;
    expect(card).not.toBeNull();
    expect(card._config).toMatchObject({ type: 'custom:liquid-home-sensor-card', entity: c.stateObj.entity_id, thresholds, hours_to_show: 48, name: 'Ramp sensor' });
    expect(card._config.tap_action).toBeUndefined();
    expect(card.inSheet).toBe(true);
    expect(sheet.shadowRoot!.querySelector('button.history')).not.toBeNull();
    expect(calls).toEqual([]);
  });

  it('a binary sensor tile opens the sensor card too; tap_action more-info fires hass-more-info', async () => {
    const { tile } = await mount(state('door_open'));
    ($(tile, 'button.body') as HTMLButtonElement).click();
    await settle(tile);
    expect(lightSheet()!.shadowRoot!.querySelector('liquid-home-sensor-card')).not.toBeNull();
    lightSheet()!.close();
    const { tile: info } = await mount(state('door_open'), { config: { tap_action: 'more-info' } });
    const seen: string[] = [];
    info.addEventListener('hass-more-info', (e: Event) => seen.push((e as CustomEvent).detail.entityId));
    ($(info, 'button.body') as HTMLButtonElement).click();
    expect(seen).toEqual(['binary_sensor.lh_fixture_door']);
  });

  it('accepts sensor.* and binary_sensor.*; the config keeps thresholds and hours_to_show; prune drops the 24 h default', () => {
    expect(tileDomain('sensor.a')).toBe('sensor');
    expect(tileDomain('binary_sensor.a')).toBe('sensor');
    const tile = document.createElement('liquid-home-tile') as AnyEl;
    expect(() => tile.setConfig({ entity: 'sensor.a' })).not.toThrow();
    expect(() => tile.setConfig({ entity: 'binary_sensor.a' })).not.toThrow();
    expect(() => tile.setConfig({ entity: 'switch.a' })).toThrow('a sensor (sensor.*) or a binary sensor (binary_sensor.*)');
    const n = normalizeConfig({ type: 'custom:liquid-home-tile', entity: 'sensor.a', thresholds: [{ above: 30, colour: 'warn' }, { above: 'x' }], hours_to_show: 500 });
    expect(n).toMatchObject({ entity: 'sensor.a', thresholds: [{ above: 30, colour: 'warn' }], hours_to_show: 168, tap_action: 'sheet' });
    expect(sheetConfig(n)).toMatchObject({ type: 'custom:liquid-home-sensor-card', entity: 'sensor.a', thresholds: [{ above: 30, colour: 'warn' }], hours_to_show: 168 });
    const d = normalizeConfig({ type: 'custom:liquid-home-tile', entity: 'sensor.a' });
    expect(d.hours_to_show).toBe(24);
    expect(pruneConfig(d)).toEqual({ type: 'custom:liquid-home-tile', entity: 'sensor.a', config_version: 1 });
  });

  it('a missing sensor draws the fallback class icon at the unavailable opacity and "not found"', async () => {
    const { hass } = sensorCardHass([]);
    const tile = document.createElement('liquid-home-tile') as AnyEl;
    tile.setConfig({ type: 'custom:liquid-home-tile', entity: 'sensor.gone' });
    tile.hass = hass;
    document.body.append(tile);
    mounted.push(tile);
    await settle(tile);
    expect(icon(tile).querySelector('path')!.getAttribute('d')).toBe(ICONS.gauge);
    expect(icon(tile).style.opacity).toBe(String(UNAVAILABLE_POWER_OPACITY));
    expect(text($(tile, '.sub'))).toMatch(/sensor\.gone/);
    expect(spark(tile)).toBeNull();
  });

  it('one backdrop-filter per tile: the sparkline adds none', () => {
    const sheets = (LiquidHomeTile.styles as unknown as { cssText: string }[]).map((s) => s.cssText).join('\n');
    const rules = Object.entries(cssRules(sheets)).filter(([, d]) => 'backdrop-filter' in d);
    expect(rules.map(([s]) => s)).toEqual(['.tile']);
  });
});

describe('a sensor tile never writes', () => {
  it('acquires no writer and calls no service on a click anywhere', async () => {
    const calls: unknown[] = [];
    const { hass } = sensorCardHass(STATES);
    const h = { ...hass, callService: async (...a: unknown[]) => void calls.push(a) } as HomeAssistant;
    const { tile } = await mount(state('smoke'), { hass: h, config: { tap_action: 'none' } });
    icon(tile).click();
    ($(tile, '.body') as HTMLElement).click();
    await settle(tile);
    expect(calls).toEqual([]);
    expect((tile as unknown as { _writer(): unknown })._writer()).toBeUndefined();
  });
});

describe('a timestamp sensor reads relative and stays right (SN-1)', () => {
  const T0 = Date.parse('2026-12-01T12:00:00Z');
  async function mountAt(offsetSeconds: number) {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: T0 });
    const base = state('timestamp');
    const cs = { ...base, stateObj: { ...base.stateObj, state: new Date(T0 + offsetSeconds * 1000).toISOString() } };
    const { hass } = sensorCardHass([cs]);
    const tile = document.createElement('liquid-home-tile') as AnyEl;
    tile.setConfig({ type: 'custom:liquid-home-tile', entity: cs.stateObj.entity_id, look: { glass: 'dark' } });
    tile.hass = hass;
    document.body.append(tile);
    mounted.push(tile);
    await vi.advanceTimersByTimeAsync(50);
    await tile.updateComplete;
    return { tile, sub: () => text($(tile, '.sub')) };
  }

  it('ticks every minute while a minute or more away, then every second under a minute', async () => {
    const { sub } = await mountAt(150);
    expect(sub()).toBe('in 3 minutes');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sub()).toBe('in 2 minutes');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sub()).toBe('in 30 seconds');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sub()).toBe('in 29 seconds');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sub()).toBe('in 19 seconds');
  });

  it('shows days as HA does and stops its timer when the tile leaves the page', async () => {
    const { tile, sub } = await mountAt(-4 * 86400);
    expect(sub()).toBe('4 days ago');
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    tile.remove();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a tile that returns renders again and sets its timer again', async () => {
    const { tile, sub } = await mountAt(150);
    tile.remove();
    vi.setSystemTime(T0 + 120_000);
    document.body.append(tile);
    await vi.advanceTimersByTimeAsync(10);
    expect(sub()).toBe('in 30 seconds');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sub()).toBe('in 25 seconds');
  });

  it('other sensors set no timer', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: T0 });
    const { tile } = await mountAt(0);
    tile.remove();
    const { hass } = sensorCardHass([state('motion_on')]);
    const t2 = document.createElement('liquid-home-tile') as AnyEl;
    t2.setConfig({ type: 'custom:liquid-home-tile', entity: state('motion_on').stateObj.entity_id });
    t2.hass = hass;
    document.body.append(t2);
    mounted.push(t2);
    const before = vi.getTimerCount();
    await t2.updateComplete;
    expect(vi.getTimerCount()).toBe(before);
  });
});

describe('the sparkline gives way on a narrow tile (SN-5)', () => {
  it('the tile is its own container and hides the 96 px sparkline below 220 px', () => {
    const css = (LiquidHomeTile.styles as unknown as { cssText: string }[]).map((s) => s.cssText).join('\n');
    expect(cssRules(css)[':host']).toMatchObject({ 'container-type': 'inline-size' });
    expect(css).toMatch(/@container \(max-width: 281px\)\s*\{\s*\.lc-spark-tile\s*\{\s*display: none;/);
  });
});

describe('never "-0.0" on the tile (CS-F3)', () => {
  it('the sparkline label and the subline of a sensor at -0.04 read 0.0', async () => {
    const base = state('ramp');
    const cs: CardState = { ...base, stateObj: { ...base.stateObj, state: '-0.04' }, raw: [{ t: Date.now() - 3600_000, s: '0.03' }, { t: Date.now(), s: '-0.04' }] };
    const { tile } = await mount(cs, { hass: sensorCardHass([cs]).hass });
    expect(text($(tile, '.sub'))).toBe('0.0 °C');
    expect(spark(tile)!.getAttribute('aria-label')).toMatch(/0\.0 °C/);
    expect(spark(tile)!.getAttribute('aria-label')).not.toMatch(/-0\.0/);
  });
});
