import { describe, expect, it } from 'vitest';
import { genericActive, TIMESTAMP_STATE_DOMAINS } from '../../src/generic';

/**
 * `genericActive` is HA's `stateActive` (frontend 20261028.6 `state_active.ts` 6 to 59, V0b (h)) with the 20261125.5
 * `timer_list` line. Every ported domain: its inactive words and one active word (plan 2.3.1, D-15, OD-2).
 */
const TABLE: { domain: string; inactive: string[]; active: string[] }[] = [
  { domain: 'alert', inactive: ['idle', 'unavailable', 'unknown'], active: ['on', 'off'] },
  { domain: 'device_tracker', inactive: ['not_home', 'unavailable', 'unknown', 'off'], active: ['home', 'Work'] },
  { domain: 'lawn_mower', inactive: ['docked', 'paused', 'idle', 'unavailable', 'unknown'], active: ['mowing', 'error', 'returning'] },
  { domain: 'valve', inactive: ['closed', 'unavailable', 'unknown'], active: ['open', 'opening', 'closing'] },
  { domain: 'timer', inactive: ['idle', 'paused', 'unavailable', 'unknown'], active: ['active'] },
  { domain: 'camera', inactive: ['idle', 'unavailable', 'unknown'], active: ['streaming', 'recording'] },
  { domain: 'plant', inactive: ['ok', 'unavailable', 'unknown'], active: ['problem'] },
  { domain: 'group', inactive: ['off', 'not_home', 'closed', 'unavailable', 'unknown'], active: ['on', 'home', 'open', 'locked', 'problem'] },
  { domain: 'climate', inactive: ['off', 'unavailable', 'unknown'], active: ['heat', 'cool', 'auto'] },
  { domain: 'water_heater', inactive: ['off', 'unavailable', 'unknown'], active: ['eco', 'electric'] },
  { domain: 'humidifier', inactive: ['off', 'unavailable', 'unknown'], active: ['on'] },
  { domain: 'update', inactive: ['off', 'unavailable', 'unknown'], active: ['on'] },
  { domain: 'siren', inactive: ['off', 'unavailable', 'unknown'], active: ['on'] },
  { domain: 'timer_list', inactive: ['0', 'off', 'unavailable'], active: ['1', '3'] },
  // The domains with their own badge mapping are in HA's function too.
  { domain: 'person', inactive: ['not_home', 'unknown'], active: ['home', 'Work'] },
  { domain: 'vacuum', inactive: ['idle', 'docked', 'paused', 'unavailable'], active: ['cleaning', 'returning', 'error'] },
  { domain: 'cover', inactive: ['closed', 'unavailable'], active: ['open', 'opening'] },
  { domain: 'lock', inactive: ['locked', 'unavailable'], active: ['unlocked', 'jammed'] },
  { domain: 'media_player', inactive: ['standby', 'off', 'unavailable'], active: ['playing', 'idle'] },
  { domain: 'alarm_control_panel', inactive: ['disarmed', 'unavailable'], active: ['armed_home', 'triggered'] },
];

describe('genericActive: HA stateActive per domain (frontend 20261028.6)', () => {
  for (const { domain, inactive, active } of TABLE) {
    it(`${domain}: inactive ${inactive.join(', ')}; active ${active.join(', ')}`, () => {
      for (const s of inactive) expect(genericActive(domain, s), `${domain} ${s}`).toBe(false);
      for (const s of active) expect(genericActive(domain, s), `${domain} ${s}`).toBe(true);
    });
  }

  it('lawn_mower follows 2026: returning is active, idle is inactive (20250109.2 had mowing and error only)', () => {
    expect(genericActive('lawn_mower', 'returning')).toBe(true);
    expect(genericActive('lawn_mower', 'idle')).toBe(false);
  });

  it('camera recording is active (20250109.2 had streaming only)', () => {
    expect(genericActive('camera', 'recording')).toBe(true);
    expect(genericActive('camera', 'streaming')).toBe(true);
  });

  it('every timestamp domain is active unless unavailable: unknown counts as active, as in HA', () => {
    expect([...TIMESTAMP_STATE_DOMAINS].sort()).toEqual(['ai_task', 'button', 'conversation', 'datetime', 'event', 'image', 'infrared', 'input_button', 'notify', 'radio_frequency', 'scene', 'stt', 'tag', 'tts', 'wake_word']);
    for (const domain of TIMESTAMP_STATE_DOMAINS) {
      expect(genericActive(domain, 'unknown'), `${domain} unknown`).toBe(true);
      expect(genericActive(domain, '2026-12-05T10:00:00+00:00'), `${domain} stamp`).toBe(true);
      expect(genericActive(domain, 'unavailable'), `${domain} unavailable`).toBe(false);
    }
    expect(genericActive('event', 'unknown')).toBe(true);
    expect(genericActive('conversation', 'unknown')).toBe(true);
    expect(genericActive('datetime', 'unknown')).toBe(true);
  });

  it('off is inactive except for an alert, whose off means acknowledged but still active', () => {
    expect(genericActive('alert', 'off')).toBe(true);
    expect(genericActive('switch', 'off')).toBe(false);
    expect(genericActive('climate', 'off')).toBe(false);
  });

  it('a domain nobody special-cased is active unless off, unavailable or unknown', () => {
    expect(genericActive('some_new_domain', 'anything')).toBe(true);
    expect(genericActive('some_new_domain', 'off')).toBe(false);
    expect(genericActive('some_new_domain', 'unknown')).toBe(false);
    expect(genericActive('some_new_domain', 'unavailable')).toBe(false);
  });
});
