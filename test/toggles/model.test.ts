import { ICONS, PALETTE, thresholdColour } from '@decibel95/liquid-core';
import { describe, expect, it } from 'vitest';
import { toggleDomain, toggleTileParts, TOGGLE_DOMAINS, type PartsHass, type ToggleDomain } from '../../src/toggles';

const NOW = new Date('2026-12-02T14:02:00Z');
const WORDS: Record<string, string> = { on: 'On', off: 'Off', unavailable: 'Unavailable', unknown: 'Unknown', idle: 'Idle' };
const hass = { language: 'en', locale: { language: 'en' }, formatEntityState: (s: { state: string }) => WORDS[s.state] ?? s.state } as unknown as PartsHass;
const ent = (id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: id, state, attributes: { friendly_name: 'Chime', ...attributes } }) as never;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe('toggleDomain', () => {
  it('accepts exactly the seven domains', () => {
    expect([...TOGGLE_DOMAINS]).toEqual(['switch', 'input_boolean', 'automation', 'script', 'button', 'input_button', 'scene']);
    for (const d of TOGGLE_DOMAINS) expect(toggleDomain(`${d}.x`)).toBe(d);
    for (const id of ['light.x', 'lock.x', 'switch', 'switch.', 'switch.A', 42, undefined]) expect(toggleDomain(id)).toBeUndefined();
  });
});

describe('toggle tile parts (P5-COL-1, P5-ICO-7, P5-CHO-19)', () => {
  const neutral = { dark: thresholdColour('normal', 'dark'), light: thresholdColour('normal', 'light') };

  it('the neutral is the palette neutral', () => expect(neutral.dark).toBe(PALETTE.neutral));

  it.each(['switch', 'input_boolean', 'automation'] as ToggleDomain[])('%s: power glyph, neutral while on, plain while off', (d) => {
    const on = toggleTileParts(hass, ent(`${d}.a`, 'on'), NOW);
    const off = toggleTileParts(hass, ent(`${d}.a`, 'off'), NOW);
    expect(on.glyph).toBe(ICONS.power);
    expect(on.tint).toBe(neutral.dark);
    expect(on.icon).toEqual({ button: true, label: 'Toggle Chime', pressed: true, disabled: false });
    expect(on.sub).toBe('On');
    expect(off.tint).toBeNull();
    expect(off.icon.pressed).toBe(false);
    expect(off.sub).toBe('Off');
    expect(on.steps).toBeNull();
    expect(on.unavailable).toBe(false);
  });

  it('tints through the glass option', () => {
    expect(toggleTileParts(hass, ent('switch.a', 'on'), NOW, { glass: 'light' }).tint).toBe(neutral.light);
    expect(neutral.light).not.toBe(neutral.dark);
  });

  it('script: play glyph, running is on, Run and Stop labels', () => {
    const run = toggleTileParts(hass, ent('script.a', 'on'), NOW);
    const idle = toggleTileParts(hass, ent('script.a', 'off'), NOW);
    expect(run.glyph).toBe(ICONS.play);
    expect(run.tint).toBe(neutral.dark);
    expect(run.icon.label).toBe('Stop Chime');
    expect(idle.tint).toBeNull();
    expect(idle.icon.label).toBe('Run Chime');
    expect(idle.sub).toBe('Off');
  });

  it.each([
    ['button', 'power', 'Press Chime'],
    ['input_button', 'power', 'Press Chime'],
    ['scene', 'play', 'Activate Chime'],
  ] as const)('%s: always plain, glyph %s, label %s, relative time', (d, glyph, label) => {
    const recent = toggleTileParts(hass, ent(`${d}.a`, ago(0)), NOW);
    expect(recent.glyph).toBe(ICONS[glyph]);
    expect(recent.tint).toBeNull();
    expect(recent.icon).toEqual({ button: true, label, disabled: false });
    expect(recent.sub).toBe('now');
    expect(toggleTileParts(hass, ent(`${d}.a`, ago(12 * 60000)), NOW).sub).toBe('12 minutes ago');
    expect(toggleTileParts(hass, ent(`${d}.a`, ago(5 * 3600000)), NOW).sub).toBe('5 hours ago');
    expect(toggleTileParts(hass, ent(`${d}.a`, ago(30000)), NOW).sub).toBe('30 seconds ago');
  });

  it('relative time ticks with the clock', () => {
    const s = ent('input_button.a', ago(0));
    expect(toggleTileParts(hass, s, NOW).sub).toBe('now');
    expect(toggleTileParts(hass, s, new Date(NOW.getTime() + 3 * 60000)).sub).toBe('3 minutes ago');
  });

  it('timestamp states are never shown as a raw ISO string', () => {
    for (const d of ['button', 'input_button', 'scene']) {
      const s = ent(`${d}.a`, '2026-12-02T14:00:00+00:00');
      expect(toggleTileParts(hass, s, NOW).sub).toBe('2 minutes ago');
      expect(toggleTileParts(hass, ent(`${d}.a`, 'garbage'), NOW).sub).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
  });

  it('a timestamp domain before the first press: Unknown, not unavailable, still pressable', () => {
    const p = toggleTileParts(hass, ent('input_button.a', 'unknown'), NOW);
    expect(p.sub).toBe('Unknown');
    expect(p.unavailable).toBe(false);
    expect(p.icon.disabled).toBe(false);
    expect(p.tint).toBeNull();
  });

  it.each(TOGGLE_DOMAINS)('%s unavailable: unavailable look, disabled icon, no tint', (d) => {
    const p = toggleTileParts(hass, ent(`${d}.a`, 'unavailable'), NOW);
    expect(p.unavailable).toBe(true);
    expect(p.icon.disabled).toBe(true);
    expect(p.tint).toBeNull();
    expect(p.sub).toBe('Unavailable');
  });

  it.each(['switch', 'input_boolean', 'automation', 'script'] as ToggleDomain[])('%s unknown: unavailable look, no tint, word Unknown', (d) => {
    const p = toggleTileParts(hass, ent(`${d}.a`, 'unknown'), NOW);
    expect(p.unavailable).toBe(true);
    expect(p.tint).toBeNull();
    expect(p.sub).toBe('Unknown');
  });

  it('without formatEntityState the raw state is humanized, never empty', () => {
    const bare = { language: 'en' } as unknown as PartsHass;
    expect(toggleTileParts(bare, ent('switch.a', 'on'), NOW).sub).toBe('On');
  });

  it('the icon name falls back to the friendly name, then the id, and the option wins', () => {
    expect(toggleTileParts(hass, { entity_id: 'switch.a', state: 'on', attributes: {} } as never, NOW).icon.label).toBe('Toggle switch.a');
    expect(toggleTileParts(hass, ent('switch.a', 'on'), NOW, { name: 'Lamp' }).icon.label).toBe('Toggle Lamp');
  });
});
