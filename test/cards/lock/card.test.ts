// @vitest-environment happy-dom
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CSSResult } from 'lit';
import { DISABLED_OPACITY, ICONS, parseColor, PILL_MODES, rgba, thresholdColour, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import '../../../src/cards/lock';
import { CONFIRM_MS, DONE_MS, type LiquidHomeLockCard } from '../../../src/cards/lock/card';
import { clearCodeCache } from '../../../src/locks';
import { lockCardStyles } from '../../../src/cards/lock/styles';
import { cssRules } from '../tile/helpers';
import { CODE_FORMAT, FIXTURE_NOW, lockCells, lockEntity, randomDigits } from './fixtures';

/**
 * Plan 2.6.2 and 2.6.4 (card part), 2.15 and 2.16: every lock state on both glasses, the word buttons, the in-flight
 * guard, the open flow timers (GD12, GD13), the code field and its clearing, the leak checks and aria.
 */

type Call = { domain: string; service: string; data: Record<string, unknown> };
type Deferred = { resolve: () => void; reject: (e: unknown) => void };

/** A fake HA: states, callService (answers at once unless `hold` is set), callWS for the registry read. */
function fakeHa(states: HassEntity[], opts: { registry?: unknown; registryFails?: boolean } = {}) {
  const calls: Call[] = [];
  const pending: Deferred[] = [];
  let hold = false;
  let fail = false;
  const ws = vi.fn(async () => {
    if (opts.registryFails) throw new Error('registry');
    return opts.registry ?? { options: {} };
  });
  const cards = new Set<LiquidHomeLockCard>();
  /** The HA error text of a failed call: random digits per run, so the strip test proves it never reaches the card. */
  const errorText = 'Invalid code ' + randomDigits(6);
  let map: Record<string, HassEntity> = Object.fromEntries(states.map((s) => [s.entity_id, s]));
  const connection = { addEventListener: vi.fn(), removeEventListener: vi.fn(), sendMessagePromise: vi.fn(), subscribeMessage: vi.fn() };
  const build = (): HomeAssistant =>
    ({
      states: map,
      entities: {},
      language: 'en',
      locale: { language: 'en', time_format: '24', time_zone: 'server' },
      config: { time_zone: 'UTC' },
      themes: { darkMode: true },
      connection,
      callWS: ws,
      callService: (domain: string, service: string, data: Record<string, unknown>) => {
        calls.push({ domain, service, data });
        if (fail) return Promise.reject(new Error(errorText));
        if (!hold) return Promise.resolve();
        return new Promise<void>((resolve, reject) => pending.push({ resolve, reject }));
      },
    }) as unknown as HomeAssistant;
  let hass = build();
  return {
    calls,
    pending,
    errorText,
    ws,
    connection,
    get hass() {
      return hass;
    },
    hold(on = true) {
      hold = on;
    },
    failNext(on = true) {
      fail = on;
    },
    set(stateObj: HassEntity) {
      map = { ...map, [stateObj.entity_id]: stateObj };
      hass = build();
      for (const c of cards) c.hass = hass;
    },
    async mount(entity: string, config: Record<string, unknown> = {}) {
      const el = document.createElement(TAGS.lock) as LiquidHomeLockCard;
      el.setConfig({ type: CARD_TYPES.lock, entity, ...config });
      el.hass = hass;
      cards.add(el);
      document.body.append(el);
      await settle(el);
      return el;
    },
  };
}

async function settle(el: LiquidHomeLockCard) {
  for (let i = 0; i < 4; i++) {
    await Promise.resolve();
    await el.updateComplete;
  }
}

const $ = (el: HTMLElement, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement | null;
const $$ = (el: HTMLElement, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const buttons = (el: HTMLElement) =>
  $$(el, '.modes .mode').map((b) => ({ label: text(b), aria: b.getAttribute('aria-label'), disabled: (b as HTMLButtonElement).disabled, action: b.dataset.action }));
const btn = (el: HTMLElement, action: string) => $(el, `.mode[data-action="${action}"]`) as HTMLButtonElement;
const input = (el: HTMLElement) => $(el, 'input.fin') as HTMLInputElement | null;
const type = (el: HTMLElement, value: string) => {
  const i = input(el)!;
  i.value = value;
  i.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
};
const rgbOf = (c: string) => parseColor(c).slice(0, 3).join(',');
const cell = (key: string) => lockCells().find((c) => c.key === key)!.stateObj;

/** Every attribute value in the shadow tree. */
const attributes = (el: HTMLElement) => [...el.shadowRoot!.querySelectorAll('*')].flatMap((n) => [...n.attributes].map((a) => a.value));
/** The shadow tree as markup without comments (Lit's part markers carry random digits of their own). */
const markup = (el: HTMLElement) => el.shadowRoot!.innerHTML.replace(/<!--[\s\S]*?-->/g, '');
/** Every run of `n` consecutive characters of `code`. */
const runs = (code: string, n: number) => Array.from({ length: code.length - n + 1 }, (_, i) => code.slice(i, i + n));
/** No run of 4 (or the whole code when shorter) appears in the markup, an attribute or the text. Boolean only: never prints the code. */
function leaks(el: HTMLElement, code: string): boolean {
  const parts = runs(code, Math.min(4, code.length));
  const hay = [markup(el), el.shadowRoot!.textContent ?? '', ...attributes(el)];
  return parts.some((p) => hay.some((h) => h.includes(p)));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date(FIXTURE_NOW));
  clearCodeCache();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('lock card: every state (plan 2.6.2, P5-COL-2, P5-CHO-22 A)', () => {
  const NEUTRAL = { dark: thresholdColour('normal', 'dark'), light: thresholdColour('normal', 'light') };
  const WARN = { dark: thresholdColour('warn', 'dark'), light: thresholdColour('warn', 'light') };
  const ALERT = { dark: thresholdColour('alert', 'dark'), light: thresholdColour('alert', 'light') };
  const rows: [string, string, 'lock' | 'lockOpen', Record<'dark' | 'light', string> | null, [string, boolean][]][] = [
    ['locked', 'Locked', 'lock', NEUTRAL, [['Unlock', false]]],
    ['unlocked', 'Unlocked', 'lockOpen', WARN, [['Lock', false]]],
    ['locking', 'Locking', 'lock', NEUTRAL, [['Lock', true]]],
    ['unlocking', 'Unlocking', 'lockOpen', NEUTRAL, [['Unlock', true]]],
    ['open', 'Open', 'lockOpen', WARN, [['Lock', false], ['Open door', true]]],
    ['opening', 'Opening', 'lockOpen', NEUTRAL, [['Lock', true], ['Open door', true]]],
    ['jammed', 'Jammed', 'lock', ALERT, [['Unlock', false], ['Lock', false]]],
    ['unavailable', '--', 'lock', null, [['Lock', true]]],
    ['openable', 'Locked', 'lock', NEUTRAL, [['Unlock', false], ['Open door', false]]],
    ['unknown', 'Unknown', 'lock', null, [['Unlock', false], ['Lock', false]]],
  ];

  for (const glass of ['dark', 'light'] as const) {
    for (const [key, word, glyph, tint, expected] of rows) {
      it(`${key} on ${glass} glass: word, glyph, tint, buttons`, async () => {
        const s = cell(key);
        const ha = fakeHa([s]);
        const el = await ha.mount(s.entity_id, { look: { glass } });
        expect(text($(el, '.big'))).toBe(word);
        expect($(el, 'header .hicon path')!.getAttribute('d')).toBe(ICONS[glyph]);
        const band = $(el, '.hband')!.style.color;
        if (tint) expect(rgbOf(band)).toBe(rgbOf(tint[glass]));
        else expect(band).toBe('var(--lc-fg3)');
        expect($(el, 'header .hicon')!.classList.contains('un')).toBe(key === 'unavailable');
        expect($(el, '.rd')!.classList.contains('un')).toBe(key === 'unavailable');
        expect(buttons(el).map((b) => [b.label, b.disabled])).toEqual(expected);
        // Disabled buttons keep their label and verb (plan 2.16); the label is the aria-label.
        for (const b of buttons(el)) expect(b.aria).toBe(b.label);
        for (const b of $$(el, '.mode:disabled')) expect(b.style.opacity).toBe(String(DISABLED_OPACITY));
        // Value text and names never take a state colour (P5-TOK-13).
        expect($(el, '.big')!.getAttribute('style')).toBeNull();
        expect($(el, 'h2')!.getAttribute('style')).toBeNull();
        expect(input(el)).toBeNull();
      });
    }
  }

  it('the subline: Updated with the time today, with the date before; HA word when unavailable', async () => {
    const ha = fakeHa([cell('locking'), cell('locked'), cell('unavailable')]);
    expect(text($(await ha.mount('lock.lh_fixture_locking'), 'header .sub'))).toBe('Updated 14:02');
    expect(text($(await ha.mount('lock.lh_fixture_front_door'), 'header .sub'))).toBe('Updated Dec 1, 23:51');
    expect(text($(await ha.mount('lock.lh_fixture_unavailable'), 'header .sub'))).toBe('Unavailable');
  });

  it('HA words come first when hass.localize knows them', async () => {
    const s = cell('openable');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    el.hass = { ...ha.hass, localize: (k: string) => (k === 'ui.card.lock.unlock' ? 'HA unlock' : '') } as unknown as HomeAssistant;
    await settle(el);
    expect(buttons(el).map((b) => b.label)).toEqual(['HA unlock', 'Open door']);
  });

  it("the confirm label is ours first only in our six languages: sv shows HA's word, de ours", async () => {
    const { t } = await import('../../../src/i18n');
    const s = cell('openable');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    const as = async (language: string) => {
      el.hass = { ...ha.hass, language, locale: { ...ha.hass.locale, language }, localize: (k: string) => (k === 'ui.card.lock.open_door_confirm' ? 'HA verkligen?' : '') } as unknown as HomeAssistant;
      await settle(el);
      return text(btn(el, 'open'));
    };
    await as('sv');
    btn(el, 'open').click();
    await settle(el);
    expect(await as('sv')).toBe('HA verkligen?');
    expect(await as('de')).toBe(t({ language: 'de' }, 'lock.reallyOpen'));
  });

  it('the open-flow confirm label is ours first (measured to fit the button); HA words stay first elsewhere', async () => {
    const s = cell('openable');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    const HA: Record<string, string> = { 'ui.card.lock.open_door_confirm': 'Wirklich öffnen?', 'ui.card.lock.open_door': 'HA open door' };
    el.hass = { ...ha.hass, localize: (k: string) => HA[k] ?? '' } as unknown as HomeAssistant;
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('HA open door');
    btn(el, 'open').click();
    await settle(el);
    // E5: the visible word stays ours first; the aria label takes HA's word first (as the alarm card).
    expect([text(btn(el, 'open')), btn(el, 'open').getAttribute('aria-label'), text($(el, '.body > .sr'))]).toEqual(['Really open?', 'Wirklich öffnen?', 'Really open?']);
  });

  it('getGridOptions is CARD_GRID.lock, a new object per call; no code option survives normalising', async () => {
    const card = document.createElement(TAGS.lock) as LiquidHomeLockCard;
    expect(card.getGridOptions()).toEqual({ columns: 12, rows: 'auto', min_columns: 6 });
    expect(card.getGridOptions()).not.toBe(card.getGridOptions());
    const { normalizeConfig } = await import('../../../src/cards/lock/config');
    expect('code' in normalizeConfig({ entity: 'lock.a', code: 'x' })).toBe(false);
  });

  it('a missing entity shows the not found text', async () => {
    const ha = fakeHa([]);
    const el = await ha.mount('lock.nowhere');
    expect(text($(el, '.unavailable'))).toBe('Entity not found: lock.nowhere');
  });
});

describe('lock card: word buttons and the in-flight guard', () => {
  it('Unlock calls lock.unlock once without a code key', async () => {
    const s = cell('locked');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'unlock').click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'lock', service: 'unlock', data: { entity_id: s.entity_id } }]);
  });

  it('a double tap sends one call; every button is disabled and keeps its label until HA answers', async () => {
    const s = cell('jammed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    ha.hold();
    btn(el, 'lock').click();
    btn(el, 'lock').click();
    btn(el, 'unlock').click();
    await settle(el);
    expect(ha.calls.map((c) => c.service)).toEqual(['lock']);
    expect(buttons(el).map((b) => [b.label, b.disabled])).toEqual([['Unlock', true], ['Lock', true]]);
    expect(btn(el, 'lock').getAttribute('aria-busy')).toBe('true');
    ha.pending[0].resolve();
    await settle(el);
    expect(buttons(el).map((b) => b.disabled)).toEqual([false, false]);
  });

  it('a failed call shows the fixed Command failed strip, never the HA error text, and logs nothing', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const s = cell('unlocked');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    ha.failNext();
    btn(el, 'lock').click();
    await settle(el);
    expect(text($(el, '.alert'))).toBe('Command failed');
    expect($(el, '.alert')!.getAttribute('role')).toBe('alert');
    expect(markup(el).includes(ha.errorText)).toBe(false);
    expect(leaks(el, ha.errorText.slice(-6))).toBe(false);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    ha.failNext(false);
    btn(el, 'lock').click();
    await settle(el);
    expect($(el, '.alert')).toBeNull();
  });
});

describe('lock card: open flow (P5-CHO-25 A, GD12, GD13)', () => {
  const openable = () => cell('openable');

  it('first tap: "Really open?" in the warn tint for 5 s, no call; then back to Open door', async () => {
    const ha = fakeHa([openable()]);
    const el = await ha.mount(openable().entity_id);
    btn(el, 'open').click();
    await settle(el);
    const b = btn(el, 'open');
    expect(text(b)).toBe('Really open?');
    expect(b.getAttribute('aria-label')).toBe('Really open?');
    expect(rgbOf(b.style.background)).toBe(rgbOf(rgba(thresholdColour('warn', 'dark'), PILL_MODES.tint.fill)));
    expect(b.style.background).toContain(String(PILL_MODES.tint.fill));
    expect(b.style.borderColor).toContain(String(PILL_MODES.tint.edge));
    expect(b.querySelector('path')!.getAttribute('d')).toBe(ICONS.door);
    expect(text($(el, '.body > .sr'))).toBe('Really open?');
    expect(ha.calls).toEqual([]);
    vi.advanceTimersByTime(CONFIRM_MS - 1);
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Really open?');
    vi.advanceTimersByTime(1);
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Open door');
    expect(ha.calls).toEqual([]);
  });

  it('second tap calls lock.open once, then "Done" (neutral, no glyph) for 2 s', async () => {
    const ha = fakeHa([openable()]);
    const el = await ha.mount(openable().entity_id);
    btn(el, 'open').click();
    await settle(el);
    ha.hold();
    btn(el, 'open').click();
    btn(el, 'open').click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'lock', service: 'open', data: { entity_id: openable().entity_id } }]);
    // In flight: disabled, label kept, the 5 s timer no longer runs.
    expect([text(btn(el, 'open')), btn(el, 'open').disabled]).toEqual(['Really open?', true]);
    vi.advanceTimersByTime(CONFIRM_MS + 100);
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Really open?');
    ha.pending[0].resolve();
    await settle(el);
    const done = btn(el, 'open');
    expect(text(done)).toBe('Done');
    expect(done.querySelector('svg')).toBeNull();
    expect(rgbOf(done.style.background)).toBe(rgbOf(thresholdColour('normal', 'dark')));
    expect(text($(el, '.body > .sr'))).toBe('Done');
    done.click();
    await settle(el);
    expect(ha.calls).toHaveLength(1);
    vi.advanceTimersByTime(DONE_MS);
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Open door');
    expect(text($(el, '.body > .sr'))).toBe('');
  });

  it('the lock goes to opening while lock.open is out: "Really open?" stays until HA answers, then "Done" (never "Open door")', async () => {
    const ha = fakeHa([openable()]);
    const el = await ha.mount(openable().entity_id);
    btn(el, 'open').click();
    await settle(el);
    ha.hold();
    btn(el, 'open').click();
    await settle(el);
    ha.set({ ...openable(), state: 'opening' });
    await settle(el);
    expect([text(btn(el, 'open')), btn(el, 'open').disabled]).toEqual(['Really open?', true]);
    vi.advanceTimersByTime(1_900);
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Really open?');
    ha.pending[0].resolve();
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Done');
    ha.set({ ...openable(), state: 'open' });
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Done');
    vi.advanceTimersByTime(DONE_MS);
    await settle(el);
    expect([text(btn(el, 'open')), btn(el, 'open').disabled]).toEqual(['Open door', true]);
    expect(ha.calls.map((c) => c.service)).toEqual(['open']);
  });

  it('a state change outside a call takes back a confirm that can no longer be sent', async () => {
    const ha = fakeHa([openable()]);
    const el = await ha.mount(openable().entity_id);
    btn(el, 'open').click();
    await settle(el);
    ha.set({ ...openable(), state: 'open' });
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Open door');
  });

  it('a failed open shows the strip and no "Done"', async () => {
    const ha = fakeHa([openable()]);
    const el = await ha.mount(openable().entity_id);
    btn(el, 'open').click();
    await settle(el);
    ha.failNext();
    btn(el, 'open').click();
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Open door');
    expect(text($(el, '.alert'))).toBe('Command failed');
  });

  it('a tap outside the card or a scroll changes nothing (GD13)', async () => {
    const ha = fakeHa([openable()]);
    const el = await ha.mount(openable().entity_id);
    btn(el, 'open').click();
    await settle(el);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    window.dispatchEvent(new Event('scroll'));
    document.dispatchEvent(new Event('scroll'));
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Really open?');
  });

  it('keeps "Really open?" and its 5 s timer through a disconnect and re-parent; only the timer changes the label (F4, GD13)', async () => {
    const ha = fakeHa([openable()]);
    const el = await ha.mount(openable().entity_id);
    btn(el, 'open').click();
    await settle(el);
    vi.advanceTimersByTime(CONFIRM_MS - 1_000);
    const holder = document.createElement('div');
    document.body.append(holder);
    holder.append(el);
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Really open?');
    expect(ha.calls).toHaveLength(0);
    vi.advanceTimersByTime(999);
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Really open?');
    vi.advanceTimersByTime(1);
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Open door');
  });

  it('a disconnect still drops the failed strip', async () => {
    const ha = fakeHa([openable()]);
    const el = await ha.mount(openable().entity_id);
    ha.failNext();
    btn(el, 'unlock').click();
    await settle(el);
    expect($(el, '.alert')).not.toBeNull();
    el.remove();
    document.body.append(el);
    await settle(el);
    expect($(el, '.alert')).toBeNull();
  });

  it('is absent without the OPEN feature and disabled in open, opening, locking, unlocking, unavailable', async () => {
    const plain = cell('locked');
    const ha = fakeHa([plain]);
    expect(btn(await ha.mount(plain.entity_id), 'open')).toBeNull();
    for (const state of ['open', 'opening', 'locking', 'unlocking', 'unavailable']) {
      const s = lockEntity(`lock.lh_fixture_open_${state}`, state, { supported_features: 1 });
      ha.set(s);
      const el = await ha.mount(s.entity_id);
      expect(btn(el, 'open').disabled).toBe(true);
      btn(el, 'open').click();
      await settle(el);
      expect(text(btn(el, 'open'))).toBe('Open door');
    }
  });
});

describe('lock card: code field (P5-CHO-23 A, plan 2.15)', () => {
  const code = randomDigits(4);
  const codeLock = () => cell('code');

  it('needs a code: password field, disabled until a full match of code_format, the code only in the call', async () => {
    const ha = fakeHa([codeLock()]);
    const el = await ha.mount(codeLock().entity_id);
    expect(ha.ws).toHaveBeenCalledWith({ type: 'config/entity_registry/get', entity_id: codeLock().entity_id });
    const i = input(el)!;
    expect([i.type, i.getAttribute('autocomplete'), i.getAttribute('inputmode'), i.getAttribute('aria-label')]).toEqual(['password', 'one-time-code', 'text', 'Code']);
    // SEC1 L1: the password-manager opt-outs of the core keypad, and no name or id a manager could match.
    expect(['data-1p-ignore', 'data-lpignore', 'data-bwignore', 'data-form-type'].map((a) => i.getAttribute(a))).toEqual(['', 'true', '', 'other']);
    expect([i.hasAttribute('name'), i.hasAttribute('id')]).toEqual([false, false]);
    expect(text($(el, '.flbl'))).toBe('Code');
    expect(btn(el, 'unlock').disabled).toBe(true);
    type(el, code.slice(0, 3));
    await settle(el);
    expect(btn(el, 'unlock').disabled).toBe(true);
    // Full match: a pattern without $ still refuses a longer code.
    type(el, code + '0');
    await settle(el);
    expect(btn(el, 'unlock').disabled).toBe(true);
    type(el, code);
    await settle(el);
    expect(btn(el, 'unlock').disabled).toBe(false);
    ha.hold();
    btn(el, 'unlock').click();
    // Emptied in the same tick as the send, before HA answers.
    expect(input(el)!.value === '').toBe(true);
    await settle(el);
    expect(ha.calls).toHaveLength(1);
    expect(ha.calls[0].service).toBe('unlock');
    expect(ha.calls[0].data.code === code).toBe(true);
    expect(leaks(el, code)).toBe(false);
    ha.pending[0].resolve();
    await settle(el);
    expect(input(el)!.value === '').toBe(true);
    expect(leaks(el, code)).toBe(false);
    expect(btn(el, 'unlock').disabled).toBe(true);
  });

  it('Enter sends the primary action', async () => {
    const ha = fakeHa([codeLock()]);
    const el = await ha.mount(codeLock().entity_id);
    type(el, code);
    await settle(el);
    input(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    await settle(el);
    expect(ha.calls.map((c) => [c.service, c.data.code === code])).toEqual([['unlock', true]]);
    expect(input(el)!.value === '').toBe(true);
  });

  it('cleared on a failed call, after 30 s idle, on a state change and on disconnect', async () => {
    const ha = fakeHa([codeLock()]);
    const el = await ha.mount(codeLock().entity_id);
    // Failed call.
    type(el, code);
    await settle(el);
    ha.failNext();
    btn(el, 'unlock').click();
    await settle(el);
    expect([input(el)!.value === '', text($(el, '.alert'))]).toEqual([true, 'Command failed']);
    expect(leaks(el, code)).toBe(false);
    ha.failNext(false);
    // Idle 30 s (KEYPAD.idleMs), restarted by typing.
    type(el, code);
    vi.advanceTimersByTime(29_000);
    type(el, code);
    vi.advanceTimersByTime(29_000);
    expect(input(el)!.value === code).toBe(true);
    vi.advanceTimersByTime(1_000);
    await settle(el);
    expect(input(el)!.value === '').toBe(true);
    expect(btn(el, 'unlock').disabled).toBe(true);
    // State change.
    type(el, code);
    ha.set({ ...codeLock(), state: 'jammed' });
    await settle(el);
    expect(input(el)!.value === '').toBe(true);
    // Disconnect.
    type(el, code);
    const field = input(el)!;
    el.remove();
    expect(field.value === '').toBe(true);
    expect(ha.calls).toHaveLength(1);
  });

  it('the open flow sends the code with the second tap', async () => {
    const s = lockEntity('lock.lh_fixture_code_open', 'locked', { code_format: CODE_FORMAT, supported_features: 1 });
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    expect(btn(el, 'open').disabled).toBe(true);
    type(el, code);
    await settle(el);
    btn(el, 'open').click();
    await settle(el);
    expect(input(el)!.value === code).toBe(true);
    btn(el, 'open').click();
    expect(input(el)!.value === '').toBe(true);
    await settle(el);
    expect(ha.calls.map((c) => [c.service, c.data.code === code])).toEqual([['open', true]]);
    expect(text(btn(el, 'open'))).toBe('Done');
    expect(leaks(el, code)).toBe(false);
  });

  it('a text code: no run of the code in the markup, any attribute or the text after the send', async () => {
    const long = randomDigits(10);
    const s = lockEntity('lock.lh_fixture_text_code', 'unlocked', { code_format: '\\d{6,12}' });
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    type(el, long);
    await settle(el);
    btn(el, 'lock').click();
    await settle(el);
    expect(ha.calls[0].data.code === long).toBe(true);
    expect(input(el)!.value === '').toBe(true);
    expect(leaks(el, long)).toBe(false);
  });

  it('a registry default_code: no field, no code key (HA adds the default)', async () => {
    const ha = fakeHa([codeLock()], { registry: { options: { lock: { default_code: randomDigits(4) } } } });
    const el = await ha.mount(codeLock().entity_id);
    expect(input(el)).toBeNull();
    btn(el, 'unlock').click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'lock', service: 'unlock', data: { entity_id: codeLock().entity_id } }]);
  });

  it('a failed registry read counts as no default code: the field shows', async () => {
    const ha = fakeHa([codeLock()], { registryFails: true });
    const el = await ha.mount(codeLock().entity_id);
    expect(input(el)).not.toBeNull();
  });

  it('an invalid code_format disables the check (HA validates): any non-empty code enables', async () => {
    const s = lockEntity('lock.lh_fixture_bad_regex', 'locked', { code_format: '[0-9' });
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    expect(btn(el, 'unlock').disabled).toBe(true);
    type(el, 'x');
    await settle(el);
    expect(btn(el, 'unlock').disabled).toBe(false);
  });

  it('a re-read of the code need (connection ready) empties the field and disables the buttons', async () => {
    const s = lockEntity('lock.lh_fixture_code_jammed', 'jammed', { code_format: CODE_FORMAT, supported_features: 1 });
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    type(el, code);
    await settle(el);
    expect(buttons(el).map((b) => b.disabled)).toEqual([false, false, false]);
    const ready = ha.connection.addEventListener.mock.calls.find((c) => c[0] === 'ready')![1] as () => void;
    ha.hold();
    ready();
    await el.updateComplete;
    expect(input(el)?.value ?? '').toBe('');
    expect(buttons(el).map((b) => b.disabled)).toEqual([true, true, true]);
    await settle(el);
    expect(input(el)!.value === '').toBe(true);
    expect(buttons(el).map((b) => b.disabled)).toEqual([true, true, true]);
    expect(ha.calls).toHaveLength(0);
  });

  it('Enter sends the last primary button: Lock when jammed, Unlock for an assumed_state lock that is unlocking', async () => {
    const jam = lockEntity('lock.lh_fixture_enter_jammed', 'jammed', { code_format: CODE_FORMAT });
    const assumed = lockEntity('lock.lh_fixture_enter_assumed', 'unlocking', { code_format: CODE_FORMAT, assumed_state: true });
    const ha = fakeHa([jam, assumed]);
    for (const s of [jam, assumed]) {
      const el = await ha.mount(s.entity_id);
      type(el, code);
      await settle(el);
      input(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
      await settle(el);
    }
    expect(ha.calls.map((c) => [c.data.entity_id, c.service])).toEqual([
      [jam.entity_id, 'lock'],
      [assumed.entity_id, 'unlock'],
    ]);
  });

  it('setConfig to another lock while lock.open is out: the new card shows no "Done"', async () => {
    const a = lockEntity('lock.lh_fixture_open_a', 'locked', { supported_features: 1 });
    const b = lockEntity('lock.lh_fixture_open_b', 'locked', { supported_features: 1 });
    const ha = fakeHa([a, b]);
    const el = await ha.mount(a.entity_id);
    btn(el, 'open').click();
    await settle(el);
    ha.hold();
    btn(el, 'open').click();
    await settle(el);
    el.setConfig({ type: CARD_TYPES.lock, entity: b.entity_id });
    ha.pending[0].resolve();
    await settle(el);
    expect(text(btn(el, 'open'))).toBe('Open door');
  });

  it('a reconnect (connection ready) reads the registry again', async () => {
    const ha = fakeHa([codeLock()]);
    const el = await ha.mount(codeLock().entity_id);
    expect(ha.ws).toHaveBeenCalledTimes(1);
    const ready = ha.connection.addEventListener.mock.calls.find((c) => c[0] === 'ready')![1] as () => void;
    ready();
    await settle(el);
    expect(ha.ws).toHaveBeenCalledTimes(2);
    el.remove();
    expect(ha.connection.removeEventListener).toHaveBeenCalledWith('ready', ready);
  });
});

describe('lock card: FX-H1 B5 guard and B3/F2 stacked buttons', () => {
  it('B5: a call that fails after setConfig moved the card, or after a disconnect, shows no strip', async () => {
    const a = lockEntity('lock.lh_fixture_a', 'locked');
    const b = lockEntity('lock.lh_fixture_b', 'locked');
    const ha = fakeHa([a, b]);
    const el = await ha.mount(a.entity_id);
    ha.hold();
    btn(el, 'unlock').click();
    await settle(el);
    el.setConfig({ type: CARD_TYPES.lock, entity: b.entity_id });
    ha.pending[0].reject(new Error('x'));
    await settle(el);
    expect($(el, '.alert')).toBeNull();
    btn(el, 'unlock').click();
    await settle(el);
    el.remove();
    ha.pending[1].reject(new Error('x'));
    await settle(el);
    document.body.append(el);
    await settle(el);
    expect($(el, '.alert')).toBeNull();
  });

  /** happy-dom lays nothing out: a word is cut (scrollWidth over clientWidth) while its row is side by side. */
  // The measure is sub-pixel (BHF-1): the word's text is 0.39 px wider than its box side by side, narrower when stacked.
  const cutWhenSideBySide = () => {
    const inRow = (n: Element | null) => !!n?.closest('.mode span') && !n.closest('.modes')!.classList.contains('stack');
    const own = (proto: object) => Object.getOwnPropertyDescriptor(proto, 'getBoundingClientRect');
    const elRect = own(Element.prototype);
    const rangeRect = own(Range.prototype);
    const rect = (width: number) => ({ width, height: 0, x: 0, y: 0, top: 0, left: 0, right: width, bottom: 0, toJSON: () => ({}) });
    Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      value(this: Element) {
        return rect(this.matches('.mode span') ? 50 : 0);
      },
    });
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value(this: Range) {
        const node = this.startContainer;
        return rect(inRow(node instanceof Element ? node : node.parentElement) ? 50.39 : 40);
      },
    });
    return () => {
      if (elRect) Object.defineProperty(Element.prototype, 'getBoundingClientRect', elRect);
      if (rangeRect) Object.defineProperty(Range.prototype, 'getBoundingClientRect', rangeRect);
      else delete (Range.prototype as unknown as Record<string, unknown>).getBoundingClientRect;
    };
  };

  it('B3/F2: two buttons whose word would be cut stack one per row; one button never stacks; words that fit stay side by side', async () => {
    const restore = cutWhenSideBySide();
    try {
      const jam = cell('jammed');
      const ha = fakeHa([jam]);
      const el = await ha.mount(jam.entity_id);
      await settle(el);
      expect($(el, '.modes')!.classList.contains('stack')).toBe(true);
      const one = cell('locked');
      const ha2 = fakeHa([one]);
      const el2 = await ha2.mount(one.entity_id);
      await settle(el2);
      expect($(el2, '.modes')!.classList.contains('stack')).toBe(false);
    } finally {
      restore();
    }
    const jam = cell('jammed');
    const ha3 = fakeHa([jam]);
    const el3 = await ha3.mount(jam.entity_id);
    await settle(el3);
    expect($(el3, '.modes')!.classList.contains('stack')).toBe(false);
  });
});

describe('lock card: state word fit after the font loads (P5-CHO-29)', () => {
  it('measures again on fonts loadingdone: a word stepped down before Liquid Inter loaded goes back up', async () => {
    const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() });
    const had = Object.getOwnPropertyDescriptor(document, 'fonts');
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
    // Fallback font: the word is wider than its box at every level; Liquid Inter: it fits at 18cqw.
    let loaded = false;
    const widths = (el: HTMLElement) => {
      Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 300 });
      Object.defineProperty(el, 'scrollWidth', { configurable: true, get: () => (loaded ? 280 : 400) });
    };
    try {
      const s = cell('locked');
      const ha = fakeHa([s]);
      const el = document.createElement(TAGS.lock) as LiquidHomeLockCard;
      el.setConfig({ type: CARD_TYPES.lock, entity: s.entity_id });
      el.hass = ha.hass;
      document.body.append(el);
      await el.updateComplete;
      widths($(el, '.big')!);
      fonts.dispatchEvent(new Event('loadingdone'));
      expect($(el, '.big')!.classList.contains('s')).toBe(true);
      loaded = true;
      fonts.dispatchEvent(new Event('loadingdone'));
      expect([...$(el, '.big')!.classList].filter((c) => c === 'm' || c === 's')).toEqual([]);
      // Disconnected: the listener is removed.
      const remove = vi.spyOn(fonts, 'removeEventListener');
      el.remove();
      expect(remove).toHaveBeenCalledWith('loadingdone', expect.any(Function));
      loaded = false;
      fonts.dispatchEvent(new Event('loadingdone'));
      expect([...$(el, '.big')!.classList].filter((c) => c === 'm' || c === 's')).toEqual([]);
    } finally {
      if (had) Object.defineProperty(document, 'fonts', had);
      else delete (document as unknown as { fonts?: unknown }).fonts;
    }
  });
});

describe('lock card: aria (plan 2.16)', () => {
  it('section label, the state word in a polite live region, buttons with their verb', async () => {
    const s = cell('locked');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    expect($(el, 'section')!.getAttribute('aria-label')).toBe('Front Door lock');
    const rd = $(el, '.rd')!;
    expect([rd.getAttribute('aria-live'), rd.getAttribute('aria-atomic')]).toEqual(['polite', 'true']);
    expect(text(rd)).toBe('State of Front Door: Locked');
    expect($(el, '.body > .sr')!.getAttribute('aria-live')).toBe('polite');
    expect(btn(el, 'unlock').getAttribute('aria-label')).toBe('Unlock');
    expect($(el, 'header .hicon')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('inSheet hides History', async () => {
    const s = cell('locked');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    expect($(el, '.history')).not.toBeNull();
    el.inSheet = true;
    await settle(el);
    expect($(el, '.history')).toBeNull();
  });
});

describe('no console in the lock card code path (plan 2.15)', () => {
  const dir = join(__dirname, '../../../src/cards/lock');
  const files = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? files(join(d, n)) : [join(d, n)]));
  it('src/cards/lock has no console.', () => {
    const hits = files(dir).filter((f) => /\bconsole\./.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
});

describe('lock card: the state word line height (P5-TOK-11)', () => {
  /** Every stylesheet of the lock card as one text, in cascade order. */
  const lockSheet = () => ((customElements.get(TAGS.lock) as unknown as { styles: CSSResult[] }).styles).map((s) => s.cssText).join('\n');

  it('a state word keeps its descenders: .big:not(.s) has line-height 1.15 in the lock card styles', () => {
    expect(cssRules(lockCardStyles.cssText)['.big:not(.s)']).toEqual({ 'line-height': '1.15' });
  });

  it('the 24 px two-line step keeps its own 1.2: .big.s has line-height 1.2 in the sheet the lock card ships', () => {
    expect(cssRules(lockSheet())['.big.s']['line-height']).toBe('1.2');
  });

  it('the lock card ships the word rule, so the Unlocking word computes a line-height of 1.15', async () => {
    const s = cell('unlocking');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id, { look: { glass: 'dark' } });
    const big = $(el, '.big')!;
    expect(text(big)).toBe('Unlocking');
    expect(big.classList.contains('s')).toBe(false);
    const cs = getComputedStyle(big);
    expect(cs.lineHeight).toBe('1.15');
  });
});
