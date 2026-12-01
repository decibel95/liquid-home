// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ICONS, STATUS_COLORS, TINT, classIcon, rgba, thresholdColour, tone, type HomeAssistant } from '@decibel95/liquid-core';
import '../../../src/cards/badge';
import '../../../src/cards/sensor';
import { lightSheet } from '../../../src/cards/sheet/open';
import { LiquidHomeBadge, badgeState } from '../../../src/cards/badge/liquid-home-badge';
import { normalizeConfig, pruneConfig, sheetConfig } from '../../../src/cards/badge/config';
import { cardStates, sensorCardHass, type CardState } from '../sensor/fixtures';
import { $, cssRules, settle, text, type AnyEl } from '../tile/helpers';

/**
 * Plan 2.8, the badge for sensors and binary sensors (P4-CHO-T5, P4-CHO-18, P2-CHO-21 option B, GD8): the value is
 * HA's formatted state, the pill icon circle is tinted by band at TINT.badge (status off grey for an off binary
 * sensor, unavailable and unknown), the round badge carries the band tint and is plain glass otherwise; the tap keeps
 * the default more-info and the badge never calls a service.
 */

const ALL = cardStates();
const byKey = (key: string): CardState => ALL.find((c) => c.key === key)!;

afterEach(() => {
  vi.useRealTimers();
  lightSheet()?.close();
  document.body.innerHTML = '';
});

function setup(c: CardState, cfg: Record<string, unknown> = {}) {
  const calls: unknown[][] = [];
  const { hass } = sensorCardHass(ALL);
  const h = { ...hass, callService: async (...a: unknown[]) => void calls.push(a) } as HomeAssistant;
  const badge = document.createElement('liquid-home-badge') as AnyEl;
  badge.setConfig({ type: 'custom:liquid-home-badge', entity: c.stateObj.entity_id, ...c.config, ...cfg });
  badge.hass = h;
  document.body.append(badge);
  return { badge, calls, hass: h };
}

const root = (b: AnyEl) => $(b, '.badge') as HTMLElement;
const rgbaRe = (hex: string, a: number) => new RegExp(rgba(hex, a).replace(/[(),.]/g, (c) => `\\${c}`).replace(/,/g, ',\\s*'));

/** The badge cases: the gate 1 SensorTiles badge states (section 5 and 6) and the remaining binary states. */
const CASES: { key: string; name: string; value: string; band: 'plain' | 'normal' | 'cool' | 'warn' | 'alert'; kind: 'on' | 'off' | 'unavailable' }[] = [
  { key: 'temperature', name: 'Outside Temperature', value: '15.6 °C', band: 'normal', kind: 'on' },
  { key: 'humidity', name: 'Outside Humidity', value: '54%', band: 'normal', kind: 'on' },
  { key: 'battery_12', name: 'Outside Temperature Battery', value: '12%', band: 'warn', kind: 'on' },
  { key: 'battery_8', name: 'Outside Temperature Battery', value: '8%', band: 'alert', kind: 'on' },
  { key: 'threshold_cool', name: 'Threshold sensor', value: '17.5 °C', band: 'cool', kind: 'on' },
  { key: 'threshold_warn', name: 'Threshold sensor', value: '22.5 °C', band: 'warn', kind: 'on' },
  { key: 'timestamp', name: 'Sun Next setting', value: 'in 5 hours', band: 'normal', kind: 'on' },
  { key: 'enum', name: 'Thermostat', value: 'Eco', band: 'normal', kind: 'on' },
  { key: 'motion_on', name: 'Movement Backyard', value: 'Detected', band: 'normal', kind: 'on' },
  { key: 'moisture_off', name: 'Basement Floor Wet', value: 'Dry', band: 'plain', kind: 'off' },
  { key: 'moisture_on', name: 'Basement Floor Wet', value: 'Wet', band: 'alert', kind: 'on' },
  { key: 'door_open', name: 'Front Door', value: 'Open', band: 'normal', kind: 'on' },
  { key: 'smoke', name: 'Hallway Smoke', value: 'Detected', band: 'alert', kind: 'on' },
  { key: 'battery_low', name: 'Smoke detector battery', value: 'Low', band: 'alert', kind: 'on' },
  { key: 'connectivity_off', name: 'Router', value: 'Disconnected', band: 'plain', kind: 'off' },
  { key: 'unavailable', name: 'Unavailable sensor', value: 'Unavailable', band: 'plain', kind: 'unavailable' },
  { key: 'binary_unavailable', name: 'Unavailable binary sensor', value: 'Unavailable', band: 'plain', kind: 'unavailable' },
  { key: 'unknown_empty', name: 'Backup Last successful automatic backup size', value: 'Unknown', band: 'plain', kind: 'unavailable' },
];

describe('sensor and binary sensor badges per state, both glasses, pill and round (plan 2.8)', () => {
  for (const glass of ['dark', 'light'] as const) {
    for (const c of CASES) {
      it(`${glass} glass, ${c.key}`, async () => {
        const cs = byKey(c.key);
        // SN-1: a timestamp sensor reads relative to now, so the clock stands 5 hours before it.
        if (c.key === 'timestamp') vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(cs.stateObj.state) - 5 * 3600000 });
        const domain = cs.stateObj.entity_id.startsWith('binary_sensor.') ? 'binary_sensor' : 'sensor';
        const glyph = ICONS[classIcon(domain, cs.stateObj.attributes.device_class as string | undefined)];
        const colour = c.band === 'plain' ? tone(STATUS_COLORS.off, glass) : thresholdColour(c.band, glass);

        const { badge: pill } = setup(cs, { look: { glass } });
        await settle(pill);
        const r = root(pill);
        expect(r.classList.contains('pill')).toBe(true);
        expect(r.classList.contains(`k-${c.kind}`)).toBe(true);
        expect(r.getAttribute('aria-label')).toBe(`${c.name}: ${c.value}`);
        expect(text($(pill, '.n'))).toBe(c.name);
        expect(text($(pill, '.v'))).toBe(c.value);
        // Value text never takes a band colour.
        expect(($(pill, '.v') as HTMLElement).style.color).toBe('');
        const ic = $(pill, '.ic') as HTMLElement;
        expect(ic.style.backgroundColor).toMatch(rgbaRe(colour, TINT.badge));
        expect(ic.classList.contains('band-motion')).toBe(true);
        expect(ic.querySelector('path')!.getAttribute('d')).toBe(glyph);

        // P2-CHO-21 option B: the round badge carries the band tint; plain glass for an off binary, unavailable, unknown.
        const { badge: round } = setup(cs, { look: { glass }, icon_only: true });
        await settle(round);
        const rr = root(round);
        expect(rr.classList.contains('round')).toBe(true);
        expect(rr.getAttribute('aria-label')).toBe(`${c.name}: ${c.value}`);
        // happy-dom drops linear-gradient from the style attribute (as test/cards/badge/domains.test.ts notes): the
        // round tint is checked through badgeState, the drawn circle in the dev harness screenshots.
        const { hass } = sensorCardHass(ALL);
        const st = badgeState(hass, cs.stateObj, glass, cs.stateObj.entity_id, normalizeConfig({ entity: cs.stateObj.entity_id, ...cs.config }).thresholds);
        expect(st).toMatchObject({ kind: c.kind, value: c.value, color: colour, glyph, roundTint: c.band !== 'plain', bandMotion: true });
        if (c.band === 'plain') expect(rr.getAttribute('style') ?? '').not.toContain('gradient');
        expect(($(round, '.ic') as HTMLElement).style.backgroundColor).toBe('');
      });
    }
  }
});

describe('badge tint level, thresholds and motion (GD8, P4-CHO-31, D-15)', () => {
  it('the badge tint is TINT.badge 0.30, the neutral for a normal reading', () => {
    expect(TINT.badge).toBe(0.3);
    const { hass } = sensorCardHass(ALL);
    for (const glass of ['dark', 'light'] as const) {
      const st = badgeState(hass, byKey('temperature').stateObj, glass);
      expect(st).toMatchObject({ kind: 'on', value: '15.6 °C', color: thresholdColour('normal', glass), roundTint: true });
    }
  });

  it('the badge `thresholds` option picks the band; invalid rules are dropped', async () => {
    const cs = byKey('temperature');
    const { badge } = setup(cs, { thresholds: [{ below: 16, colour: 'cool' }, { below: 'x', colour: 'warn' }] });
    await settle(badge);
    expect(($(badge, '.ic') as HTMLElement).style.backgroundColor).toMatch(rgbaRe(thresholdColour('cool', 'dark'), TINT.badge));
    expect(normalizeConfig({ entity: cs.stateObj.entity_id, thresholds: [{ above: 1, colour: 'alert' }, 3] }).thresholds).toEqual([{ above: 1, colour: 'alert' }]);
    expect(normalizeConfig({ entity: 'light.a' }).thresholds).toBeUndefined();
  });

  it('a band change keeps the same pill circle (bandMotion); minimal motion marks the badge', async () => {
    const cs = byKey('threshold_warn');
    const { badge, hass } = setup(cs);
    await settle(badge);
    const ic = $(badge, '.ic') as HTMLElement;
    badge.hass = { ...hass, states: { ...hass.states, [cs.stateObj.entity_id]: { ...cs.stateObj, state: '17.5' } } };
    await settle(badge);
    expect($(badge, '.ic')).toBe(ic);
    expect(ic.style.backgroundColor).toMatch(rgbaRe(thresholdColour('cool', 'dark'), TINT.badge));
    expect(root(badge).classList.contains('m-rich')).toBe(true);
    const { badge: minimal } = setup(cs, { look: { motion: 'minimal' } });
    await settle(minimal);
    expect(root(minimal).classList.contains('m-minimal')).toBe(true);
    const sheets = (LiquidHomeBadge.styles as unknown as { cssText: string }[]).map((s) => s.cssText).join('\n');
    expect(cssRules(sheets)['.m-minimal .band-motion']).toEqual({ transition: 'none' });
  });
});

describe('badge tap: more-info by default, never a service (P4-CHO-18, D-10)', () => {
  it('the default tap fires hass-more-info for the entity and calls no service', async () => {
    const cs = byKey('smoke');
    const { badge, calls } = setup(cs);
    await settle(badge);
    const seen: string[] = [];
    badge.addEventListener('hass-more-info', (e: Event) => seen.push((e as CustomEvent).detail.entityId));
    (root(badge) as HTMLButtonElement).click();
    await settle(badge);
    expect(seen).toEqual([cs.stateObj.entity_id]);
    expect(calls).toEqual([]);
    expect(lightSheet()?.isOpen ?? false).toBe(false);
  });

  it('tap_action sheet opens the sensor card with the badge thresholds; still no service call; none does nothing', async () => {
    const cs = byKey('door_open');
    const thresholds = [{ above: 1, colour: 'warn' }];
    const { badge, calls } = setup(cs, { tap_action: 'sheet', thresholds, icon_only: true });
    await settle(badge);
    (root(badge) as HTMLButtonElement).click();
    await settle(badge);
    const sheet = lightSheet()!;
    await sheet.updateComplete;
    await settle(badge);
    const card = sheet.shadowRoot!.querySelector('liquid-home-sensor-card') as AnyEl;
    expect(card).not.toBeNull();
    expect(card._config).toMatchObject({ type: 'custom:liquid-home-sensor-card', entity: cs.stateObj.entity_id, thresholds });
    expect(card._config.icon_only).toBeUndefined();
    expect(calls).toEqual([]);
    expect(sheetConfig(normalizeConfig({ entity: 'sensor.a', thresholds })).type).toBe('custom:liquid-home-sensor-card');

    const { badge: none, calls: c2 } = setup(cs, { tap_action: 'none' });
    await settle(none);
    expect(root(none).tagName).toBe('DIV');
    root(none).click();
    expect(c2).toEqual([]);
  });

  it('accepts sensor.* and binary_sensor.*; prune keeps only non-default options', () => {
    const badge = document.createElement('liquid-home-badge') as AnyEl;
    expect(() => badge.setConfig({ entity: 'sensor.a' })).not.toThrow();
    expect(() => badge.setConfig({ entity: 'binary_sensor.a' })).not.toThrow();
    expect(pruneConfig(normalizeConfig({ type: 'custom:liquid-home-badge', entity: 'sensor.a' }))).toEqual({ type: 'custom:liquid-home-badge', entity: 'sensor.a', config_version: 1 });
  });

  it('a missing sensor reads Unavailable with the fallback icon and a plain round badge', () => {
    const { hass } = sensorCardHass([]);
    const st = badgeState(hass, undefined, 'dark', 'binary_sensor.gone');
    expect(st).toMatchObject({ kind: 'unavailable', value: 'Unavailable', glyph: ICONS[classIcon('binary_sensor')], roundTint: false });
  });
});

describe('look is checked as on the sensor card (SN-7)', () => {
  it('unknown glass, blur and motion fall back to the defaults; valid values stay', () => {
    expect(normalizeConfig({ entity: 'sensor.a', look: { glass: 'pink', blur: -1, motion: 'fast' } }).look).toEqual({ glass: 'theme', blur: 30, motion: 'rich' });
    expect(normalizeConfig({ entity: 'sensor.a', look: { glass: 'light', blur: '12', motion: 'minimal' } }).look).toEqual({ glass: 'light', blur: 12, motion: 'minimal' });
    expect(normalizeConfig({ entity: 'sensor.a', look: 'dark' }).look).toEqual({ glass: 'theme', blur: 30, motion: 'rich' });
    expect(normalizeConfig({ entity: 'sensor.a' }).look).toEqual({ glass: 'theme', blur: 30, motion: 'rich' });
  });

  it('a bad look draws the default glass and motion, not a broken class', async () => {
    const { badge } = setup(byKey('temperature'), { look: { glass: 'pink', motion: 'fast', blur: 'x' } });
    await settle(badge);
    expect(root(badge).className).toContain('m-rich');
    expect(root(badge).className).not.toContain('pink');
    expect(root(badge).style.getPropertyValue('--_blur')).toBe('30px');
  });
});

describe('a timestamp sensor reads relative and stays right (SN-1)', () => {
  const T0 = Date.parse('2026-12-01T12:00:00Z');
  async function mountAt(offsetSeconds: number) {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: T0 });
    const base = byKey('timestamp');
    const cs = { ...base, stateObj: { ...base.stateObj, state: new Date(T0 + offsetSeconds * 1000).toISOString() } };
    const { hass } = sensorCardHass([cs]);
    const badge = document.createElement('liquid-home-badge') as AnyEl;
    badge.setConfig({ type: 'custom:liquid-home-badge', entity: cs.stateObj.entity_id });
    badge.hass = hass;
    document.body.append(badge);
    await vi.advanceTimersByTimeAsync(50);
    await badge.updateComplete;
    return { badge, value: () => text($(badge, '.v')) };
  }

  it('ticks every minute, then every second under a minute, and stops when the badge leaves the page', async () => {
    const { badge, value } = await mountAt(150);
    expect(value()).toBe('in 3 minutes');
    await vi.advanceTimersByTimeAsync(120_000);
    expect(value()).toBe('in 30 seconds');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(value()).toBe('in 29 seconds');
    badge.remove();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('days', async () => {
    const { value } = await mountAt(3 * 86400);
    expect(value()).toBe('in 3 days');
  });
});

describe('never "-0.0" on the badge (CS-F3)', () => {
  it('a sensor at -0.04 reads 0.0 °C', () => {
    const base = byKey('ramp');
    const s = { ...base.stateObj, state: '-0.04' };
    const { hass } = sensorCardHass([{ ...base, stateObj: s }]);
    expect(badgeState(hass, s, 'dark', s.entity_id).value).toBe('0.0 °C');
  });
});
