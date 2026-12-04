import { ICONS, thresholdColour } from '@decibel95/liquid-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canLock, canOpen, canUnlock, clearCodeCache, codeMatches, hasDefaultCode, isWaiting, LOCK_STATES, lockState, lockTileParts, needsCode, supportsOpen } from '../../src/locks';
import type { PartsHass } from '../../src/toggles';

const WORDS: Record<string, string> = { locked: 'Locked', unlocked: 'Unlocked', jammed: 'Jammed', open: 'Open', opening: 'Opening', locking: 'Locking', unlocking: 'Unlocking', unavailable: 'Unavailable', unknown: 'Unknown' };
const hass = { language: 'en', formatEntityState: (s: { state: string }) => WORDS[s.state] ?? s.state } as unknown as PartsHass;
const lock = (state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: 'lock.front_door', state, attributes: { friendly_name: 'Front Door', ...attributes } }) as never;

describe('lock model', () => {
  it('lockState maps unknown words to unknown', () => {
    for (const s of LOCK_STATES) expect(lockState(lock(s))).toBe(s);
    expect(lockState(lock('on'))).toBe('unknown');
  });

  it('isWaiting is locking, unlocking, opening only', () => {
    const waiting = LOCK_STATES.filter((s) => isWaiting(lock(s)));
    expect(waiting).toEqual(['locking', 'unlocking', 'opening']);
  });

  it('canLock and canUnlock follow HA per state', () => {
    const table = Object.fromEntries(LOCK_STATES.map((s) => [s, [canLock(lock(s)), canUnlock(lock(s))]]));
    expect(table).toEqual({
      locked: [false, true],
      locking: [false, false],
      unlocked: [true, false],
      unlocking: [false, false],
      open: [true, true],
      opening: [false, false],
      jammed: [true, true],
      unavailable: [false, false],
      unknown: [true, true],
    });
  });

  it('assumed_state offers both, except unavailable', () => {
    for (const s of ['locked', 'unlocked', 'locking', 'jammed']) expect([canLock(lock(s, { assumed_state: true })), canUnlock(lock(s, { assumed_state: true }))]).toEqual([true, true]);
    expect(canLock(lock('unavailable', { assumed_state: true }))).toBe(false);
    expect(canUnlock(lock('unavailable', { assumed_state: true }))).toBe(false);
  });

  it('supportsOpen reads bit 1; canOpen needs it', () => {
    expect(supportsOpen(lock('locked', { supported_features: 1 }))).toBe(true);
    expect(supportsOpen(lock('locked', { supported_features: 0 }))).toBe(false);
    expect(supportsOpen(lock('locked'))).toBe(false);
    expect(canOpen(lock('locked'))).toBe(false);
    const open = (s: string, extra = {}) => canOpen(lock(s, { supported_features: 1, ...extra }));
    expect(LOCK_STATES.filter((s) => open(s))).toEqual(['locked', 'unlocked', 'jammed', 'unknown']);
    expect(open('open', { assumed_state: true })).toBe(true);
    expect(open('unavailable', { assumed_state: true })).toBe(false);
  });
});

const digits = (n: number): string => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
/** A random four-digit code per run and a different one of the same length (D-18: no fixed code in a test). */
const RIGHT = digits(4);
const WRONG = (() => {
  let w = digits(4);
  while (w === RIGHT) w = digits(4);
  return w;
})();

describe('lock code rule (D-15)', () => {
  beforeEach(() => clearCodeCache());
  const withCode = lock('locked', { code_format: '[0-9]{4}' });
  const wsHass = (reply: unknown) => ({ ...hass, callWS: vi.fn(async () => reply) }) as never;

  it('no code_format: no code and no registry read', async () => {
    const h = wsHass({ options: {} });
    expect(await needsCode(h, lock('locked'))).toBe(false);
    expect(await needsCode(h, lock('locked', { code_format: null }))).toBe(false);
    expect(await needsCode(h, lock('locked', { code_format: '' }))).toBe(false);
    expect((h as { callWS: ReturnType<typeof vi.fn> }).callWS).not.toHaveBeenCalled();
  });

  it('code_format and no default_code: a code is needed; the registry is read once per entity', async () => {
    const h = wsHass({ options: { lock: {} } });
    expect(await needsCode(h, withCode)).toBe(true);
    expect(await needsCode(h, withCode)).toBe(true);
    const ws = (h as { callWS: ReturnType<typeof vi.fn> }).callWS;
    expect(ws).toHaveBeenCalledTimes(1);
    expect(ws).toHaveBeenCalledWith({ type: 'config/entity_registry/get', entity_id: 'lock.front_door' });
  });

  it('a default_code skips the code', async () => {
    expect(await needsCode(wsHass({ options: { lock: { default_code: RIGHT } } }), withCode)).toBe(false);
  });

  it('a default_code of another domain key does not count', async () => {
    expect(await needsCode(wsHass({ options: { alarm_control_panel: { default_code: RIGHT } } }), withCode)).toBe(true);
  });

  it('the registry read serves the alarm domain key too', async () => {
    const alarm = { entity_id: 'alarm_control_panel.security', state: 'disarmed', attributes: {} } as never;
    expect(await hasDefaultCode(wsHass({ options: { alarm_control_panel: { default_code: 'x' } } }), alarm)).toBe(true);
  });

  it('a rejected read is swallowed (a code is needed) and not cached', async () => {
    const ws = vi.fn().mockRejectedValueOnce(new Error('nope')).mockResolvedValueOnce({ options: { lock: { default_code: WRONG } } });
    const h = { ...hass, callWS: ws } as never;
    expect(await needsCode(h, withCode)).toBe(true);
    expect(await needsCode(h, withCode)).toBe(false);
    expect(ws).toHaveBeenCalledTimes(2);
  });

  it('without callWS or with a null entry a code is needed', async () => {
    expect(await needsCode(hass as never, withCode)).toBe(true);
    clearCodeCache();
    expect(await needsCode(wsHass(null), withCode)).toBe(true);
  });

  it('the registry reply is never returned', async () => {
    const r = await hasDefaultCode(wsHass({ options: { lock: { default_code: WRONG } } }), withCode);
    expect(r).toBe(true);
  });

  it('codeMatches is a full match, also for patterns without anchors', () => {
    expect(codeMatches(RIGHT, '[0-9]{4}')).toBe(true);
    expect(codeMatches(RIGHT + digits(1), '[0-9]{4}')).toBe(false);
    expect(codeMatches(`a${RIGHT}`, '[0-9]{4}')).toBe(false);
    expect(codeMatches(RIGHT.slice(1), '[0-9]{4}')).toBe(false);
    expect(codeMatches('', '[0-9]{4}')).toBe(false);
    expect(codeMatches(RIGHT.slice(0, 2), '^[0-9]{2}$')).toBe(true);
    expect(codeMatches('ab', '[0-9]{4}|ab')).toBe(true);
    expect(codeMatches('abx', '[0-9]{4}|ab')).toBe(false);
  });

  it('an invalid regex disables the check', () => {
    expect(codeMatches('x', '[')).toBe(true);
  });
});

describe('lock tile parts (P5-COL-2, P5-ICO-7)', () => {
  const dark = (k: 'normal' | 'warn' | 'alert') => thresholdColour(k, 'dark');
  const expected: Record<string, [string, string | null]> = {
    locked: ['lock', dark('normal')],
    locking: ['lock', dark('normal')],
    jammed: ['lock', dark('alert')],
    unlocked: ['lockOpen', dark('warn')],
    open: ['lockOpen', dark('warn')],
    unlocking: ['lockOpen', dark('normal')],
    opening: ['lockOpen', dark('normal')],
    unavailable: ['lock', null],
    unknown: ['lock', null],
  };
  it.each(LOCK_STATES)('%s', (s) => {
    const p = lockTileParts(hass, lock(s), new Date());
    const [glyph, tint] = expected[s];
    expect(p.glyph).toBe(ICONS[glyph as 'lock' | 'lockOpen']);
    expect(p.tint).toBe(tint);
    expect(p.sub).toBe(WORDS[s]);
    expect(p.steps).toBeNull();
    expect(p.unavailable).toBe(s === 'unavailable' || s === 'unknown');
    expect(p.icon.disabled).toBe(s === 'unavailable');
    expect(p.icon.button).toBe(true);
    expect(p.icon.pressed).toBeUndefined();
  });

  it('labels: Lock for an unlocked lock, else Show (the card opens)', () => {
    expect(lockTileParts(hass, lock('unlocked')).icon.label).toBe('Lock Front Door');
    expect(lockTileParts(hass, lock('locked')).icon.label).toBe('Show Front Door');
  });

  it('light glass uses the light tones', () => {
    expect(lockTileParts(hass, lock('jammed'), undefined, { glass: 'light' }).tint).toBe(thresholdColour('alert', 'light'));
  });

  it('the glyphs of lock and lockOpen differ', () => expect(ICONS.lock).not.toBe(ICONS.lockOpen));
});

describe('no lock or alarm state is labelled Open', () => {
  it('icon labels read Lock or Show', () => {
    for (const s of LOCK_STATES) expect(lockTileParts(hass, lock(s)).icon.label).toMatch(/^(Lock|Show) Front Door$/);
  });
});
