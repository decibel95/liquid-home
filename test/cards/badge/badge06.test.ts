// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ICONS, TINT, rgba, thresholdColour } from '@decibel95/liquid-core';
import '../../../src/cards/badge';
import { lightSheet } from '../../../src/cards/sheet/open';
import { badgeState } from '../../../src/cards/badge/liquid-home-badge';
import { normalizeConfig, sheetConfig } from '../../../src/cards/badge/config';
import { $, FAKE_CLOCK, settle, type AnyEl } from '../tile/helpers';
import { boardHass, type BoardHass, type BoardKey } from '../tile/board06';
import { defineStubLightCard } from '../sheet/stub-light-card';

defineStubLightCard();

/** Liquid Home 0.6 badge: the new domains (P5-CHO-20) and tap, hold and double tap (D-29). */

function mount(key: BoardKey, cfg: Record<string, unknown> = {}, bh: BoardHass = boardHass()) {
  const badge = document.createElement('liquid-home-badge') as AnyEl;
  badge.setConfig({ type: 'custom:liquid-home-badge', entity: bh.ids[key], ...cfg });
  badge.hass = bh.hass;
  document.body.append(badge);
  return { badge, bh };
}

afterEach(() => {
  lightSheet()?.close();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('badge state of the new domains (P5-CHO-20, P5-COL-1 to 3)', () => {
  const rows: [BoardKey, string, string, 'normal' | 'warn' | 'alert' | null][] = [
    ['swon', 'On', ICONS.power, 'normal'],
    ['swoff', 'Off', ICONS.power, null],
    ['scr', 'On', ICONS.play, 'normal'],
    ['scri', 'Off', ICONS.play, null],
    ['btn', 'Unknown', ICONS.power, null],
    ['scn', '5 hours ago', ICONS.play, null],
    ['lkl', 'Locked', ICONS.lock, 'normal'],
    ['lku', 'Unlocked', ICONS.lockOpen, 'warn'],
    ['lkj', 'Jammed', ICONS.lock, 'alert'],
    ['alm', 'Disarmed', ICONS.shield, null],
    ['alma', 'Armed away', ICONS.shield, 'normal'],
    ['almr', 'Arming', ICONS.shield, 'warn'],
    ['almt', 'Triggered', ICONS.shield, 'alert'],
  ];
  for (const glass of ['dark', 'light'] as const) {
    for (const [key, value, glyph, kind] of rows) {
      it(`${glass}, ${key}`, async () => {
        const bh = boardHass();
        const st = badgeState(bh.hass, bh.hass.states[bh.ids[key]], glass, bh.ids[key]);
        expect(st.value).toBe(value);
        expect(st.glyph).toBe(glyph);
        if (kind) {
          expect(st.color).toBe(thresholdColour(kind, glass));
          expect(st.roundTint).toBe(true);
        } else expect(st.roundTint).toBe(false);
        const { badge } = mount(key, { look: { glass } }, bh);
        await settle(badge);
        const ic = $(badge, '.ic')!.getAttribute('style') ?? '';
        if (kind) expect(ic).toContain(rgba(thresholdColour(kind, glass), TINT.badge).replace(/\s/g, ''));
      });
    }
  }

  it('an unavailable switch and a missing lock read Unavailable, plain', () => {
    const bh = boardHass();
    expect(badgeState(bh.hass, bh.hass.states[bh.ids.una], 'dark', bh.ids.una)).toMatchObject({ kind: 'unavailable', value: 'Unavailable', roundTint: false });
    expect(badgeState(bh.hass, undefined, 'dark', 'lock.gone')).toMatchObject({ kind: 'unavailable', value: 'Unavailable', glyph: ICONS.lock });
  });
});

describe('badge actions (D-29)', () => {
  it('default tap is more-info, also for a lock or a switch; never a toggle', async () => {
    for (const key of ['swon', 'lkl', 'lamp'] as const) {
      const { badge, bh } = mount(key);
      await settle(badge);
      const seen: string[] = [];
      document.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId), { once: true });
      ($(badge, 'button.badge') as HTMLElement).click();
      await settle(badge);
      expect(seen, key).toEqual([bh.ids[key]]);
      expect(bh.calls).toHaveLength(0);
      badge.remove();
    }
  });

  it('tap_action sheet opens the card; on a toggle domain more-info (D-13)', async () => {
    const lamp = mount('lamp', { tap_action: 'sheet' }).badge;
    await settle(lamp);
    ($(lamp, 'button.badge') as HTMLElement).click();
    await settle(lamp);
    expect(lightSheet()!.isOpen).toBe(true);
    lightSheet()!.close();
    const sw = mount('swon', { tap_action: 'sheet' }).badge;
    await settle(sw);
    const seen: string[] = [];
    document.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId), { once: true });
    ($(sw, 'button.badge') as HTMLElement).click();
    await settle(sw);
    expect(seen).toEqual(['switch.decorative_lights']);
  });

  it('hold and double tap run their own keys; tap none with no other action draws the image role', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { badge, bh } = mount('swon', { tap_action: 'none', hold_action: { action: 'toggle' }, double_tap_action: { action: 'perform-action', perform_action: 'switch.turn_on', data: { entity_id: 'switch.decorative_lights' } } });
    await settle(badge);
    const b = $(badge, 'button.badge')!;
    const ev = (type: string) => b.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, button: 0, pointerType: 'touch' }));
    ev('pointerdown');
    await vi.advanceTimersByTimeAsync(550);
    ev('pointerup');
    await settle(badge);
    expect(bh.calls.map((c) => `${c.domain}.${c.service}`)).toEqual(['switch.turn_off']);
    for (let i = 0; i < 2; i++) {
      ev('pointerdown');
      ev('pointerup');
      b.click();
      await vi.advanceTimersByTimeAsync(60);
    }
    await vi.advanceTimersByTimeAsync(300);
    expect(bh.calls.map((c) => `${c.domain}.${c.service}`)).toEqual(['switch.turn_off', 'switch.turn_on']);
    const none = mount('swoff', { tap_action: 'none' }).badge;
    await settle(none);
    expect($(none, 'button.badge')).toBeNull();
    expect($(none, '[role="img"]')).not.toBeNull();
  });

  it("confirmation asks in the sheet's confirm mode; Cancel runs nothing", async () => {
    const { badge, bh } = mount('swon', { tap_action: { action: 'toggle', confirmation: true } });
    await settle(badge);
    ($(badge, 'button.badge') as HTMLElement).click();
    await settle(badge);
    await lightSheet()!.updateComplete;
    await settle(badge);
    const panel = lightSheet()!.shadowRoot!.querySelector('div.confirm')?.shadowRoot?.querySelector('.lc-confirm') as HTMLElement;
    (panel.querySelector('button.cancel') as HTMLButtonElement).click();
    await settle(badge);
    expect(bh.calls).toHaveLength(0);
  });

  it('config: actions are kept as written, invalid ones dropped; the sheet config has no badge keys', () => {
    const n = normalizeConfig({ entity: 'light.a', hold_action: { action: 'more-info' }, double_tap_action: 'bogus' });
    expect(n.hold_action).toEqual({ action: 'more-info' });
    expect(n.double_tap_action).toBeUndefined();
    expect(n.tap_action).toBe('more-info');
    const s = sheetConfig(n);
    expect(s.hold_action).toBeUndefined();
    expect(s.tap_action).toBeUndefined();
  });
});

describe('RH1 round 2 (badge)', () => {
  it('an explicit toggle on a lock that needs a code opens the lock card, no failing unlock (P5-CHO-26)', async () => {
    const { badge, bh } = mount('lkc', { tap_action: { action: 'toggle' } });
    await settle(badge);
    ($(badge, 'button.badge') as HTMLElement).click();
    await settle(badge);
    await settle(badge);
    expect(bh.calls).toHaveLength(0);
    expect(lightSheet()!.isOpen).toBe(true);
    const plain = mount('lkl', { tap_action: { action: 'toggle' } });
    await settle(plain.badge);
    ($(plain.badge, 'button.badge') as HTMLElement).click();
    await settle(plain.badge);
    await settle(plain.badge);
    expect(plain.bh.calls.map((c) => c.service)).toEqual(['unlock']);
  });
});
