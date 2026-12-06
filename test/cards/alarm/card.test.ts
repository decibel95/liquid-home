// @vitest-environment happy-dom
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CSSResult } from 'lit';
import { DISABLED_OPACITY, ICONS, KEYPAD, parseColor, PILL_MODES, rgba, thresholdColour, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import '../../../src/cards/alarm';
import type { LiquidHomeAlarmCard } from '../../../src/cards/alarm/card';
import { clearCodeCache } from '../../../src/locks';
import { lockCardStyles } from '../../../src/cards/lock/styles';
import { cssRules } from '../tile/helpers';
import { randomDigits } from '../lock/fixtures';
import { alarmCells, alarmEntity, FIXTURE_NOW, NUMBER_PANEL } from './fixtures';

/**
 * Plan 2.7.2 and 2.7.4 (card part), 2.15 and 2.16: every alarm state on both glasses, the mode and Disarm word buttons,
 * the in-flight guard, the keypad through the card (arm with a code, wrong code, idle clear, Escape twice, Backspace,
 * disconnect, no digit in the DOM after a send), the text code variant, the leak checks and aria. Every code is random
 * per run and never printed: assertions on it are booleans.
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
  const cards = new Set<LiquidHomeAlarmCard>();
  /** The HA error text of a failed call: random digits per run, so the strip test proves it never reaches the card. */
  const errorText = 'Invalid alarm control panel code ' + randomDigits(6);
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
      const el = document.createElement(TAGS.alarm) as LiquidHomeAlarmCard;
      el.setConfig({ type: CARD_TYPES.alarm, entity, ...config });
      el.hass = hass;
      cards.add(el);
      document.body.append(el);
      await settle(el);
      return el;
    },
  };
}

async function settle(el: LiquidHomeAlarmCard) {
  for (let i = 0; i < 4; i++) {
    await Promise.resolve();
    await el.updateComplete;
  }
}

const $ = (el: HTMLElement, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement | null;
const $$ = (el: HTMLElement, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** The word buttons of the body (not the text entry's submit). */
const buttons = (el: HTMLElement) =>
  $$(el, '.body > .modes .mode').map((b) => ({
    label: text(b),
    aria: b.getAttribute('aria-label'),
    disabled: (b as HTMLButtonElement).disabled,
    action: b.dataset.action,
    pressed: b.getAttribute('aria-pressed'),
    glyph: b.querySelector('path')?.getAttribute('d') ?? null,
  }));
const btn = (el: HTMLElement, action: string) => $(el, `.mode[data-action="${action}"]`) as HTMLButtonElement;
const keypad = (el: HTMLElement) => $(el, '.entry .lc-keypad');
const hidden = (el: HTMLElement) => $(el, '.lc-keypad-input') as HTMLInputElement;
const key = (el: HTMLElement, label: string) => $(el, `.lc-keypad-key[aria-label="${label}"]`) as HTMLButtonElement;
/** The keypad's digit count (the only value of the code it exposes), read before the card re-renders. */
const count = (el: HTMLElement) => (el as unknown as { _keypad: { count: number } })._keypad.count;
const dots = (el: HTMLElement) => $$(el, '.lc-keypad-dot').length;
const field = (el: HTMLElement) => $(el, 'input.fin') as HTMLInputElement | null;
const rgbOf = (c: string) => parseColor(c).slice(0, 3).join(',');
const cell = (k: string) => alarmCells().find((c) => c.key === k)!.stateObj;
const press = (target: Element, k: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }));

/** Taps every digit of `code` on the keypad face; checks after each key that the hidden field stayed empty. */
async function tapCode(el: LiquidHomeAlarmCard, code: string): Promise<boolean> {
  let emptyEveryStep = true;
  for (const d of code) {
    key(el, d).click();
    await settle(el);
    emptyEveryStep &&= hidden(el).value === '';
  }
  return emptyEveryStep;
}
const typeField = (el: HTMLElement, value: string) => {
  const i = field(el)!;
  i.value = value;
  i.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
};

/** Every attribute value in the shadow tree. */
const attributes = (el: HTMLElement) => [...el.shadowRoot!.querySelectorAll('*')].flatMap((n) => [...n.attributes].map((a) => a.value));
/** Every input value in the shadow tree. */
const values = (el: HTMLElement) => [...el.shadowRoot!.querySelectorAll('input')].map((i) => i.value);
/** The shadow tree as markup without comments (Lit's part markers carry random digits of their own). */
const markup = (el: HTMLElement) => el.shadowRoot!.innerHTML.replace(/<!--[\s\S]*?-->/g, '');
/** Every run of `n` consecutive characters of `code`. */
const runs = (code: string, n: number) => Array.from({ length: code.length - n + 1 }, (_, i) => code.slice(i, i + n));
/** No run of 4 (or the whole code when shorter) in the markup, an attribute, an input value or the text. Boolean only. */
function leaks(el: HTMLElement, code: string): boolean {
  const parts = runs(code, Math.min(4, code.length));
  const hay = [markup(el), el.shadowRoot!.textContent ?? '', ...attributes(el), ...values(el)];
  return parts.some((p) => hay.some((h) => h.includes(p)));
}
/** A random code of `n` digits none of whose runs already occurs in the card (SVG path data holds digits too). */
function codeFor(el: HTMLElement, n = 4): string {
  for (;;) {
    const code = randomDigits(n);
    if (!leaks(el, code)) return code;
  }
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

const MODES5 = [
  ['Home', 'Arm home', 'armed_home', ICONS.house],
  ['Away', 'Arm away', 'armed_away', ICONS.away],
  ['Night', 'Arm night', 'armed_night', ICONS.moon],
  ['Vacation', 'Arm vacation', 'armed_vacation', ICONS.plane],
  ['Custom', 'Arm custom bypass', 'armed_custom_bypass', ICONS.shield],
] as const;

describe('alarm card: every state (plan 2.7.2, P5-COL-3, P5-CHO-27 A, P5-CHO-28)', () => {
  const NEUTRAL = { dark: thresholdColour('normal', 'dark'), light: thresholdColour('normal', 'light') };
  const WARN = { dark: thresholdColour('warn', 'dark'), light: thresholdColour('warn', 'light') };
  const ALERT = { dark: thresholdColour('alert', 'dark'), light: thresholdColour('alert', 'light') };
  type Row = [key: string, word: string, tint: Record<'dark' | 'light', string> | null, layout: 'modes' | 'disarm', disabled: boolean];
  const rows: Row[] = [
    ['disarmed', 'Disarmed', null, 'modes', false],
    ['armed_home', 'Armed home', NEUTRAL, 'disarm', false],
    ['armed_away', 'Armed away', NEUTRAL, 'disarm', false],
    ['armed_night', 'Armed night', NEUTRAL, 'disarm', false],
    ['armed_vacation', 'Armed vacation', NEUTRAL, 'disarm', false],
    ['armed_custom_bypass', 'Armed custom bypass', NEUTRAL, 'disarm', false],
    ['arming', 'Arming', WARN, 'disarm', false],
    ['pending', 'Pending', WARN, 'disarm', false],
    ['triggered', 'Triggered', ALERT, 'disarm', false],
    ['unavailable', '--', null, 'modes', true],
    ['disarming', 'Disarming', null, 'modes', true],
    ['unknown', 'Unknown', null, 'modes', false],
  ];

  for (const glass of ['dark', 'light'] as const) {
    for (const [k, word, tint, layout, disabled] of rows) {
      it(`${k} on ${glass} glass: word, shield, tint, buttons`, async () => {
        const s = cell(k);
        const ha = fakeHa([s]);
        const el = await ha.mount(s.entity_id, { look: { glass } });
        expect(text($(el, '.big'))).toBe(word);
        expect($(el, 'header .hicon path')!.getAttribute('d')).toBe(ICONS.shield);
        const band = $(el, '.hband')!.style.color;
        if (tint) expect(rgbOf(band)).toBe(rgbOf(tint[glass]));
        else expect(band).toBe('var(--lc-fg3)');
        expect($(el, 'header .hicon')!.classList.contains('un')).toBe(k === 'unavailable');
        expect($(el, '.rd')!.classList.contains('un')).toBe(k === 'unavailable');
        const b = buttons(el);
        if (layout === 'disarm') {
          expect(b.map((x) => [x.label, x.glyph, x.disabled])).toEqual([['Disarm', null, false]]);
        } else {
          expect(b.map((x) => [x.label, x.aria, x.action, x.glyph])).toEqual(MODES5.map((m) => [...m]));
          expect(b.every((x) => x.disabled === disabled)).toBe(true);
        }
        // Disabled buttons keep their label (plan 2.16) and draw at the disabled opacity.
        for (const d of $$(el, '.mode:disabled')) expect(d.style.opacity).toBe(String(DISABLED_OPACITY));
        // Only a triggered Disarm takes a tint (alert 0.20 / 0.45); every other button is plain.
        for (const m of $$(el, '.body > .modes .mode')) {
          if (k === 'triggered') {
            expect(rgbOf(m.style.background)).toBe(rgbOf(ALERT[glass]));
            expect(m.style.background).toBe(rgba(ALERT[glass], PILL_MODES.tint.fill).replace(/\s/g, '').replace(/,/g, ', '));
            expect(m.style.borderColor).toContain(String(PILL_MODES.tint.edge));
          } else {
            expect(m.style.background).toBe('');
          }
        }
        // Value text and names never take a state colour (P5-TOK-13); no keypad until a tap; no countdown (P5-CHO-28).
        expect($(el, '.big')!.getAttribute('style')).toBeNull();
        expect($(el, 'h2')!.getAttribute('style')).toBeNull();
        expect(keypad(el)).toBeNull();
        expect(field(el)).toBeNull();
        expect(text($(el, '.body'))).toBe(`State of Security: ${word} ${b.map((x) => x.label).join(' ')}`);
      });
    }
  }

  it('the subline: Updated with the time today, with the date before; HA word when unavailable', async () => {
    const ha = fakeHa([cell('arming'), cell('disarmed'), cell('unavailable')]);
    expect(text($(await ha.mount(cell('arming').entity_id), 'header .sub'))).toBe('Updated 14:02');
    expect(text($(await ha.mount(cell('disarmed').entity_id), 'header .sub'))).toBe('Updated Dec 1, 23:51');
    expect(text($(await ha.mount(cell('unavailable').entity_id), 'header .sub'))).toBe('Unavailable');
  });

  it('modes from supported_features in HA order; the modes option keeps a subset, never an unsupported mode', async () => {
    const s = cell('home_away_only');
    const ha = fakeHa([s, cell('disarmed')]);
    expect(buttons(await ha.mount(s.entity_id)).map((b) => b.label)).toEqual(['Home', 'Away']);
    expect(buttons(await ha.mount(s.entity_id, { modes: ['armed_away', 'armed_night'] })).map((b) => b.label)).toEqual(['Away']);
    const all = cell('disarmed').entity_id;
    expect(buttons(await ha.mount(all, { modes: ['armed_vacation', 'armed_home', 'trigger'] })).map((b) => b.label)).toEqual(['Home', 'Vacation']);
    expect(buttons(await ha.mount(all, { modes: [] })).map((b) => b.label)).toHaveLength(5);
    const none = alarmEntity('alarm_control_panel.lh_fixture_none', 'disarmed', { ...NUMBER_PANEL, supported_features: 8 });
    ha.set(none);
    expect($(await ha.mount(none.entity_id), '.body > .modes')).toBeNull();
  });

  it('HA words come first when hass.localize knows them', async () => {
    const s = cell('triggered');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    el.hass = { ...ha.hass, localize: (k: string) => (k === 'ui.card.alarm_control_panel.disarm' ? 'HA disarm' : '') } as unknown as HomeAssistant;
    await settle(el);
    expect(buttons(el).map((b) => b.label)).toEqual(['HA disarm']);
  });

  it('getGridOptions is CARD_GRID.alarm (min 8, GD16), a new object per call; no code option survives normalising', async () => {
    const card = document.createElement(TAGS.alarm) as LiquidHomeAlarmCard;
    expect(card.getGridOptions()).toEqual({ columns: 12, rows: 'auto', min_columns: 8 });
    expect(card.getGridOptions()).not.toBe(card.getGridOptions());
    const { normalizeConfig } = await import('../../../src/cards/alarm/config');
    expect('code' in normalizeConfig({ entity: 'alarm_control_panel.a', code: 'x' })).toBe(false);
  });

  it('a missing entity shows the not found text', async () => {
    const ha = fakeHa([]);
    const el = await ha.mount('alarm_control_panel.nowhere');
    expect(text($(el, '.unavailable'))).toBe('Entity not found: alarm_control_panel.nowhere');
  });

  it('five modes wrap to 3 + 2 when a button would be narrower than a keypad key (the 320 px board cells)', async () => {
    // A ResizeObserver that the test fires by hand (happy-dom lays nothing out).
    const observers: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private cb: () => void) {}
        observe() {
          observers.push(this.cb);
        }
        disconnect() {}
      },
    );
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    const body = $(el, '.body')!;
    const columns = () => $(el, '.body > .modes')!.style.gridTemplateColumns;
    expect(columns()).toBe('repeat(5, minmax(0, 1fr))');
    const gap = parseFloat(getComputedStyle($(el, '.body > .modes')!).columnGap) || 0;
    const resize = async (w: number) => {
      Object.defineProperty(body, 'clientWidth', { configurable: true, value: w });
      for (const cb of observers) cb();
      await settle(el);
    };
    // Narrower than five keys plus gaps: 3 + 2.
    await resize(5 * KEYPAD.key + 4 * gap - 1);
    expect(columns()).toBe('repeat(3, minmax(0, 1fr))');
    await resize(5 * KEYPAD.key + 4 * gap);
    expect(columns()).toBe('repeat(5, minmax(0, 1fr))');
    // Where only three keys fit: still 3 columns; one Disarm button never wraps.
    await resize(4 * KEYPAD.key + 3 * gap - 1);
    expect(columns()).toBe('repeat(3, minmax(0, 1fr))');
    ha.set({ ...s, state: 'armed_away' });
    await settle(el);
    expect(columns()).toBe('repeat(1, minmax(0, 1fr))');
    vi.unstubAllGlobals();
  });
});

describe('alarm card: chips at the real minimum width (FX-H1 B2/F1, E1, B4)', () => {
  const observers: (() => void)[] = [];
  const stubObserver = () =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private cb: () => void) {}
        observe() {
          observers.push(this.cb);
        }
        disconnect() {}
      },
    );

  it('B2/F1: where only two keys fit in a row the five modes go 2 + 2 + 1, not 3 + 2 (the 200 to 216 px cards)', async () => {
    observers.length = 0;
    stubObserver();
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    const body = $(el, '.body')!;
    const columns = () => $(el, '.body > .modes')!.style.gridTemplateColumns;
    const gap = parseFloat(getComputedStyle($(el, '.body > .modes')!).columnGap) || 0;
    const resize = async (w: number) => {
      Object.defineProperty(body, 'clientWidth', { configurable: true, value: w });
      for (const cb of observers) cb();
      await settle(el);
    };
    await resize(3 * KEYPAD.key + 2 * gap - 1);
    expect(columns()).toBe('repeat(2, minmax(0, 1fr))');
    await resize(2 * KEYPAD.key + gap - 1);
    expect(columns()).toBe('repeat(2, minmax(0, 1fr))');
    await resize(3 * KEYPAD.key + 2 * gap);
    expect(columns()).toBe('repeat(3, minmax(0, 1fr))');
    vi.unstubAllGlobals();
  });

  it('E1: a modes option that shares nothing with the panel shows every supported mode, not an empty card', async () => {
    const s = alarmEntity('alarm_control_panel.b', 'disarmed', { ...NUMBER_PANEL, supported_features: 2 });
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id, { modes: ['armed_night'] });
    expect(buttons(el).map((b) => b.action)).toEqual(['armed_away']);
    const both = await ha.mount(s.entity_id, { modes: ['armed_night', 'armed_away'] });
    expect(buttons(both).map((b) => b.action)).toEqual(['armed_away']);
  });

  it('B4: focus returns to a mode button after a successful disarm when HA echoes the new state before the call resolves', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('pointer: fine'), media: q, addEventListener() {}, removeEventListener() {} }));
    const s = cell('armed_night');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'disarm').click();
    await settle(el);
    const code = codeFor(el, 4);
    await tapCode(el, code);
    ha.hold();
    press(hidden(el), 'Enter');
    await settle(el);
    expect(ha.calls.map((c) => c.service)).toEqual(['alarm_disarm']);
    // The echo comes first: the panel is disarmed while the call is still out (every button disabled).
    ha.set({ ...s, state: 'disarmed' });
    await settle(el);
    expect(buttons(el).every((b) => b.disabled)).toBe(true);
    ha.pending[0].resolve();
    await settle(el);
    expect(buttons(el).every((b) => !b.disabled)).toBe(true);
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.classList.contains('mode')).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe('alarm card: a pending focus return never lingers (FX-H1 r2)', () => {
  it('cleared once the call is over with nothing enabled, and by a focusin elsewhere', async () => {
    const s = cell('armed_night');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    const priv = el as unknown as { _refocus?: string };
    priv._refocus = 'armed_home';
    document.dispatchEvent(new Event('focusin'));
    expect(priv._refocus).toBeUndefined();
    // Unavailable: every button disabled, no call out: one attempt, then the wish is dropped.
    ha.set({ ...s, state: 'unavailable' });
    await settle(el);
    priv._refocus = 'armed_home';
    el.requestUpdate();
    await settle(el);
    expect(priv._refocus).toBeUndefined();
  });
});

describe('alarm card: arm and disarm without a code', () => {
  it('no code_format: a mode tap sends at once, without a code key; nothing opens', async () => {
    const s = cell('no_code');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    expect(ha.ws).not.toHaveBeenCalled();
    btn(el, 'armed_night').click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'alarm_control_panel', service: 'alarm_arm_night', data: { entity_id: s.entity_id } }]);
    expect(keypad(el)).toBeNull();
    expect(field(el)).toBeNull();
  });

  it('code_arm_required false: arming sends at once, disarming still opens the keypad (D-16)', async () => {
    const s = alarmEntity('alarm_control_panel.lh_fixture_arm_free', 'disarmed', { ...NUMBER_PANEL, code_arm_required: false });
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'armed_away').click();
    await settle(el);
    expect(ha.calls.map((c) => [c.service, 'code' in c.data])).toEqual([['alarm_arm_away', false]]);
    ha.set({ ...s, state: 'armed_away' });
    await settle(el);
    btn(el, 'disarm').click();
    await settle(el);
    expect(keypad(el)).not.toBeNull();
    expect(ha.calls).toHaveLength(1);
  });

  it('a registry default_code: no keypad, no code key (HA adds the default); a failed read counts as none', async () => {
    const s = cell('armed_home');
    const ha = fakeHa([s], { registry: { options: { alarm_control_panel: { default_code: randomDigits(4) } } } });
    const el = await ha.mount(s.entity_id);
    expect(ha.ws).toHaveBeenCalledWith({ type: 'config/entity_registry/get', entity_id: s.entity_id });
    btn(el, 'disarm').click();
    await settle(el);
    expect(keypad(el)).toBeNull();
    expect(ha.calls).toEqual([{ domain: 'alarm_control_panel', service: 'alarm_disarm', data: { entity_id: s.entity_id } }]);
    clearCodeCache();
    const failing = fakeHa([s], { registryFails: true });
    const el2 = await failing.mount(s.entity_id);
    btn(el2, 'disarm').click();
    await settle(el2);
    expect(keypad(el2)).not.toBeNull();
  });

  it('while the registry read is out every button is disabled and keeps its label', async () => {
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    let answer: (v: { options: Record<string, unknown> }) => void = () => undefined;
    ha.ws.mockImplementationOnce(() => new Promise<{ options: Record<string, unknown> }>((r) => (answer = r)));
    const el = await ha.mount(s.entity_id);
    expect(buttons(el).map((b) => [b.label, b.disabled])).toEqual(MODES5.map((m) => [m[0], true]));
    answer({ options: {} });
    await settle(el);
    expect(buttons(el).every((b) => !b.disabled)).toBe(true);
  });

  it('a failed call shows the fixed Command failed strip, never the HA error text, and logs nothing', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const s = cell('no_code');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    ha.failNext();
    btn(el, 'armed_home').click();
    await settle(el);
    expect(text($(el, '.alert'))).toBe('Command failed');
    expect($(el, '.alert')!.getAttribute('role')).toBe('alert');
    expect(markup(el).includes(ha.errorText)).toBe(false);
    expect(leaks(el, ha.errorText.slice(-6))).toBe(false);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    ha.failNext(false);
    btn(el, 'armed_home').click();
    await settle(el);
    expect($(el, '.alert')).toBeNull();
  });

  it('in flight: a double tap sends one call; every button is disabled, keeps its label and is aria-busy', async () => {
    const s = cell('no_code');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    ha.hold();
    btn(el, 'armed_home').click();
    btn(el, 'armed_home').click();
    btn(el, 'armed_away').click();
    await settle(el);
    expect(ha.calls.map((c) => c.service)).toEqual(['alarm_arm_home']);
    expect(buttons(el).map((b) => [b.label, b.disabled])).toEqual(MODES5.map((m) => [m[0], true]));
    expect(btn(el, 'armed_home').getAttribute('aria-busy')).toBe('true');
    expect($(el, 'section')!.getAttribute('aria-busy')).toBe('true');
    ha.pending[0].resolve();
    await settle(el);
    expect(buttons(el).every((b) => !b.disabled)).toBe(true);
  });
});

describe('alarm card: keypad through the card (P5-CHO-23 A, P5-TOK-12, GD8, GD9, GD11, P5-CHO-24, plan 2.15)', () => {
  it('arm with a code: tap a mode, the keypad opens in place, the code goes once with the call, then it closes', async () => {
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'armed_home').click();
    await settle(el);
    // Selected: neutral tint 0.20 / 0.45, aria-pressed; the keypad below the buttons, submit hidden until a digit.
    const home = btn(el, 'armed_home');
    expect(home.getAttribute('aria-pressed')).toBe('true');
    expect(rgbOf(home.style.background)).toBe(rgbOf(thresholdColour('normal', 'dark')));
    expect(home.style.borderColor).toContain(String(PILL_MODES.tint.edge));
    expect(btn(el, 'armed_away').getAttribute('aria-pressed')).toBe('false');
    expect(keypad(el)!.getAttribute('aria-label')).toBe('Code');
    expect(text($(el, '.lc-keypad-hint'))).toBe('Code');
    expect(($(el, '.lc-keypad-submit') as HTMLButtonElement).hidden).toBe(true);
    const i = hidden(el);
    expect([i.type, i.getAttribute('inputmode'), i.getAttribute('autocomplete')]).toEqual(['password', 'numeric', 'one-time-code']);
    const code = codeFor(el, 6);
    expect(await tapCode(el, code)).toBe(true);
    expect(dots(el)).toBe(6);
    expect($(el, '.lc-keypad-well')!.getAttribute('aria-label')).toBe('Digits entered: 6');
    const submit = $(el, '.lc-keypad-submit') as HTMLButtonElement;
    expect([submit.hidden, text(submit), submit.getAttribute('aria-label')]).toEqual([false, 'Arm', 'Arm']);
    expect(leaks(el, code)).toBe(false);
    ha.hold();
    submit.click();
    // Emptied in the same tick as the send, before HA answers.
    expect(count(el)).toBe(0);
    expect(hidden(el).value === '').toBe(true);
    await settle(el);
    expect(ha.calls).toHaveLength(1);
    expect([ha.calls[0].domain, ha.calls[0].service, ha.calls[0].data.entity_id]).toEqual(['alarm_control_panel', 'alarm_arm_home', s.entity_id]);
    expect(ha.calls[0].data.code === code).toBe(true);
    // In flight: keys and buttons disabled, labels kept.
    expect(key(el, '1').disabled).toBe(true);
    expect(buttons(el).every((b) => b.disabled)).toBe(true);
    expect(leaks(el, code)).toBe(false);
    ha.pending[0].resolve();
    await settle(el);
    expect(keypad(el)).toBeNull();
    expect(btn(el, 'armed_home').getAttribute('aria-pressed')).toBe('false');
    expect(leaks(el, code)).toBe(false);
  });

  it('disarm: the Disarm button opens the keypad with the Disarm submit key; triggered keeps the alert tint', async () => {
    const s = cell('triggered');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'disarm').click();
    await settle(el);
    expect(btn(el, 'disarm').getAttribute('aria-pressed')).toBe('true');
    expect(rgbOf(btn(el, 'disarm').style.background)).toBe(rgbOf(thresholdColour('alert', 'dark')));
    const code = codeFor(el, 4);
    await tapCode(el, code);
    expect(text($(el, '.lc-keypad-submit'))).toBe('Disarm');
    press(hidden(el), 'Enter');
    await settle(el);
    expect(ha.calls.map((c) => [c.service, c.data.code === code])).toEqual([['alarm_disarm', true]]);
    expect(keypad(el)).toBeNull();
    expect(leaks(el, code)).toBe(false);
  });

  it('wrong code (GD11): the keypad stays open, the dots are cleared, the strip shows; the next digit hides it', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const s = cell('armed_away');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'disarm').click();
    await settle(el);
    const code = codeFor(el, 5);
    await tapCode(el, code);
    ha.failNext();
    ($(el, '.lc-keypad-submit') as HTMLButtonElement).click();
    await settle(el);
    expect(keypad(el)).not.toBeNull();
    expect(dots(el)).toBe(0);
    expect(text($(el, '.lc-keypad-hint'))).toBe('Code');
    expect(text($(el, '.alert'))).toBe('Command failed');
    expect(markup(el).includes(ha.errorText)).toBe(false);
    expect(leaks(el, code)).toBe(false);
    expect(hidden(el).value === '').toBe(true);
    expect(key(el, '1').disabled).toBe(false);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    ha.failNext(false);
    key(el, code[0]).click();
    await settle(el);
    expect($(el, '.alert')).toBeNull();
    expect(dots(el)).toBe(1);
  });

  it('idle: KEYPAD.idleMs (30 s) without a key clears the code; every key restarts the timer', async () => {
    expect(KEYPAD.idleMs).toBe(30_000);
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'armed_away').click();
    await settle(el);
    const code = codeFor(el, 4);
    await tapCode(el, code.slice(0, 2));
    vi.advanceTimersByTime(29_000);
    key(el, code[2]).click();
    vi.advanceTimersByTime(29_000);
    await settle(el);
    expect(dots(el)).toBe(3);
    vi.advanceTimersByTime(1_000);
    await settle(el);
    expect(dots(el)).toBe(0);
    expect(keypad(el)).not.toBeNull();
    expect(ha.calls).toHaveLength(0);
  });

  it('Backspace deletes one digit (GD8); Escape clears, a second Escape closes; nothing is sent (GD9)', async () => {
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'armed_night').click();
    await settle(el);
    const code = codeFor(el, 4);
    for (const d of code) press(hidden(el), d);
    await settle(el);
    expect(dots(el)).toBe(4);
    press(hidden(el), 'Backspace');
    await settle(el);
    expect(dots(el)).toBe(3);
    // Clear on the face (the face has no backspace key).
    expect($(el, '.lc-keypad-clear')!.getAttribute('aria-label')).toBe('Clear code');
    press(hidden(el), 'Escape');
    await settle(el);
    expect(dots(el)).toBe(0);
    expect(keypad(el)).not.toBeNull();
    press(hidden(el), 'Escape');
    await settle(el);
    expect(keypad(el)).toBeNull();
    expect(btn(el, 'armed_night').getAttribute('aria-pressed')).toBe('false');
    expect(ha.calls).toHaveLength(0);
  });

  it('hardware keys reach the open keypad from a word button inside the card; Enter on that button stays a tap', async () => {
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'armed_home').click();
    await settle(el);
    const code = codeFor(el, 4);
    for (const d of code) press(btn(el, 'armed_away'), d);
    await settle(el);
    expect(dots(el)).toBe(4);
    press(btn(el, 'armed_away'), 'Backspace');
    await settle(el);
    expect(dots(el)).toBe(3);
    // Enter on a focused button is the button's own click (native), never a submit.
    press(btn(el, 'armed_away'), 'Enter');
    await settle(el);
    expect(ha.calls).toHaveLength(0);
    // A key outside the card does not reach the keypad.
    press(document.body, code[0]);
    await settle(el);
    expect(dots(el)).toBe(3);
    press(btn(el, 'armed_away'), 'Escape');
    press(btn(el, 'armed_away'), 'Escape');
    await settle(el);
    expect(keypad(el)).toBeNull();
  });

  it('the same button again closes the entry; another button drops the code and opens its own', async () => {
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'armed_home').click();
    await settle(el);
    await tapCode(el, codeFor(el, 3));
    btn(el, 'armed_vacation').click();
    await settle(el);
    expect(dots(el)).toBe(0);
    expect(buttons(el).filter((b) => b.pressed === 'true').map((b) => b.action)).toEqual(['armed_vacation']);
    await tapCode(el, codeFor(el, 3));
    btn(el, 'armed_vacation').click();
    await settle(el);
    expect(keypad(el)).toBeNull();
    btn(el, 'armed_vacation').click();
    await settle(el);
    expect(dots(el)).toBe(0);
    expect(ha.calls).toHaveLength(0);
  });

  it('disconnect clears the code and closes the entry; the card comes back at rest', async () => {
    const s = cell('armed_night');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'disarm').click();
    await settle(el);
    const code = codeFor(el, 4);
    await tapCode(el, code);
    const input = hidden(el);
    el.remove();
    expect(input.value === '').toBe(true);
    document.body.append(el);
    await settle(el);
    expect(keypad(el)).toBeNull();
    btn(el, 'disarm').click();
    await settle(el);
    expect(dots(el)).toBe(0);
    expect(ha.calls).toHaveLength(0);
    expect(leaks(el, code)).toBe(false);
  });

  it('a state change that removes the selected action closes the entry and drops the code', async () => {
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'armed_home').click();
    await settle(el);
    const code = codeFor(el, 4);
    await tapCode(el, code);
    ha.set({ ...s, state: 'arming' });
    await settle(el);
    expect(keypad(el)).toBeNull();
    expect(buttons(el).map((b) => b.label)).toEqual(['Disarm']);
    btn(el, 'disarm').click();
    await settle(el);
    expect(dots(el)).toBe(0);
    // A change that keeps the action (pending to triggered) keeps the entry and what was typed.
    ha.set({ ...s, state: 'pending' });
    await settle(el);
    await tapCode(el, code.slice(0, 2));
    ha.set({ ...s, state: 'triggered' });
    await settle(el);
    expect(dots(el)).toBe(2);
    ha.set({ ...s, state: 'unavailable' });
    await settle(el);
    expect(keypad(el)).toBeNull();
    expect(ha.calls).toHaveLength(0);
  });

  it('disarming draws the mode buttons disabled; a tap does nothing (D-16)', async () => {
    const s = cell('disarming');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'armed_home').click();
    await settle(el);
    expect(keypad(el)).toBeNull();
    expect(ha.calls).toHaveLength(0);
  });

  it('a reconnect (connection ready) reads the registry again and closes an open entry', async () => {
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    expect(ha.ws).toHaveBeenCalledTimes(1);
    btn(el, 'armed_home').click();
    await settle(el);
    await tapCode(el, codeFor(el, 3));
    const ready = ha.connection.addEventListener.mock.calls.find((c) => c[0] === 'ready')![1] as () => void;
    ready();
    await settle(el);
    expect(ha.ws).toHaveBeenCalledTimes(2);
    expect(keypad(el)).toBeNull();
    el.remove();
    expect(ha.connection.removeEventListener).toHaveBeenCalledWith('ready', ready);
  });

  it('setConfig to another panel while a call is out: the new panel shows no strip and no entry', async () => {
    const a = cell('armed_away');
    const b = cell('armed_home');
    const ha = fakeHa([a, b]);
    const el = await ha.mount(a.entity_id);
    btn(el, 'disarm').click();
    await settle(el);
    await tapCode(el, codeFor(el, 4));
    ha.hold();
    ($(el, '.lc-keypad-submit') as HTMLButtonElement).click();
    await settle(el);
    el.setConfig({ type: CARD_TYPES.alarm, entity: b.entity_id });
    ha.pending[0].reject(new Error('x'));
    await settle(el);
    expect($(el, '.alert')).toBeNull();
    expect(keypad(el)).toBeNull();
  });
});

describe('alarm card: focus, keys and size (RH4)', () => {
  /** A fine pointer (mouse): the entry takes focus on every open. */
  const finePointer = () =>
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('pointer: fine'), media: q, addEventListener() {}, removeEventListener() {} }));
  const active = (el: HTMLElement) => el.shadowRoot!.activeElement as HTMLElement | null;

  it('switching modes with the keypad open moves focus into the keypad again; Enter then sends once', async () => {
    finePointer();
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'armed_home').click();
    await settle(el);
    expect(active(el)?.classList.contains('lc-keypad-input')).toBe(true);
    btn(el, 'armed_away').focus();
    btn(el, 'armed_away').click();
    await settle(el);
    expect(active(el)?.classList.contains('lc-keypad-input')).toBe(true);
    const code = codeFor(el, 4);
    for (const d of code) press(active(el)!, d);
    press(active(el)!, 'Enter');
    await settle(el);
    expect(ha.calls.map((c) => [c.service, c.data.code === code])).toEqual([['alarm_arm_away', true]]);
    vi.unstubAllGlobals();
  });

  it('the text field takes focus on open with a fine pointer', async () => {
    finePointer();
    const s = cell('text_code');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'armed_night').click();
    await settle(el);
    expect(active(el)).toBe(field(el));
    vi.unstubAllGlobals();
  });

  it('hardware keys reach the open keypad from the header History button too', async () => {
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    btn(el, 'armed_home').click();
    await settle(el);
    const code = codeFor(el, 3);
    for (const d of code) press($(el, '.history')!, d);
    await settle(el);
    expect(dots(el)).toBe(3);
    expect(ha.calls).toHaveLength(0);
  });

  it('getCardSize: 3 at rest, 12 with the keypad, 5 with the password field', async () => {
    const ha = fakeHa([cell('disarmed'), cell('text_code')]);
    const kp = await ha.mount(cell('disarmed').entity_id);
    expect(kp.getCardSize()).toBe(3);
    btn(kp, 'armed_home').click();
    await settle(kp);
    expect(kp.getCardSize()).toBe(12);
    const tx = await ha.mount(cell('text_code').entity_id);
    btn(tx, 'armed_home').click();
    await settle(tx);
    expect(tx.getCardSize()).toBe(5);
  });

  it('visible mode words: ours first (measured to fit); aria labels, Arm, Code and Modes: HA first (plan 2.12)', async () => {
    const HA: Record<string, string> = {
      // HA's wider words (the de and nl cases that were cut in the 58 px chip box).
      'ui.card.alarm_control_panel.modes.armed_home': 'HA Home much too wide',
      'ui.card.alarm_control_panel.modes.armed_custom_bypass': 'Mit Bypass',
      'ui.card.alarm_control_panel.arm_home': 'HA Arm home',
      'ui.card.alarm_control_panel.arm_custom_bypass': 'HA Custom bypass',
      'ui.card.alarm_control_panel.arm': 'HA Arm',
      'ui.card.alarm_control_panel.code': 'HA Code',
      'ui.card.alarm_control_panel.modes_label': 'HA Modes',
    };
    const s = cell('text_code');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    el.hass = { ...ha.hass, localize: (k: string) => HA[k] ?? '' } as unknown as HomeAssistant;
    await settle(el);
    expect(buttons(el).map((b) => [b.label, b.aria])).toEqual([
      ['Home', 'HA Arm home'],
      ['Away', 'Arm away'],
      ['Night', 'Arm night'],
      ['Vacation', 'Arm vacation'],
      // HA's arm_custom_bypass has no verb, so this aria label stays ours (plan 2.16).
      ['Custom', 'Arm custom bypass'],
    ]);
    expect($(el, '.body > .modes')!.getAttribute('aria-label')).toBe('HA Modes');
    btn(el, 'armed_home').click();
    await settle(el);
    expect([text($(el, '.flbl')), field(el)!.getAttribute('aria-label'), text(btn(el, 'submit'))]).toEqual(['HA Code', 'HA Code', 'HA Arm']);
  });

  it("ours-first visible words only in our six languages: sv shows HA's word, de (and de-CH) ours", async () => {
    const { t } = await import('../../../src/i18n');
    const HA: Record<string, string> = { 'ui.card.alarm_control_panel.modes.armed_custom_bypass': 'HA anpassad', 'ui.card.alarm_control_panel.modes.armed_home': 'HA hemma' };
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    const as = async (language: string) => {
      el.hass = { ...ha.hass, language, locale: { ...ha.hass.locale, language }, localize: (k: string) => HA[k] ?? '' } as unknown as HomeAssistant;
      await settle(el);
      return buttons(el).map((b) => b.label);
    };
    // Not one of ours: HA's localized word first, ours (English) only where HA has none.
    expect(await as('sv')).toEqual(['HA hemma', 'Away', 'Night', 'Vacation', 'HA anpassad']);
    const de = ['modeHome', 'modeAway', 'modeNight', 'modeVacation', 'modeCustom'].map((k) => t({ language: 'de' }, `alarm.${k}`));
    expect(await as('de')).toEqual(de);
    expect(await as('de-CH')).toEqual(de);
  });

  it('a font that finishes loading after connect fits the state word again (loadingdone)', async () => {
    const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() });
    const had = Object.getOwnPropertyDescriptor(document, 'fonts');
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
    try {
      const s = cell('armed_home');
      const ha = fakeHa([s]);
      const el = await ha.mount(s.entity_id);
      const big = $(el, '.big')!;
      expect(big.className).toBe('big');
      // The late font is wider: the word no longer fits its line, so the ladder steps down.
      Object.defineProperty(big, 'scrollWidth', { configurable: true, get: () => big.clientWidth + 100 });
      fonts.dispatchEvent(new Event('loadingdone'));
      expect(big.classList.contains('s')).toBe(true);
      // And it fits again once the width is back (the event is the only trigger: the text did not change).
      Object.defineProperty(big, 'scrollWidth', { configurable: true, get: () => big.clientWidth });
      fonts.dispatchEvent(new Event('loadingdone'));
      expect(big.className).toBe('big');
      el.remove();
      Object.defineProperty(big, 'scrollWidth', { configurable: true, get: () => big.clientWidth + 100 });
      fonts.dispatchEvent(new Event('loadingdone'));
      expect(big.className).toBe('big');
    } finally {
      if (had) Object.defineProperty(document, 'fonts', had);
      else delete (document as unknown as { fonts?: unknown }).fonts;
    }
  });
});

describe('alarm card: text code (P5-CHO-23 A, plan 2.15)', () => {
  const textPanel = () => cell('text_code');

  it('a tap opens the password field in place; submit disabled until typed; the code only in the call', async () => {
    const ha = fakeHa([textPanel()]);
    const el = await ha.mount(textPanel().entity_id);
    btn(el, 'armed_home').click();
    await settle(el);
    expect(keypad(el)).toBeNull();
    const i = field(el)!;
    expect([i.type, i.getAttribute('autocomplete'), i.getAttribute('inputmode'), i.getAttribute('aria-label')]).toEqual(['password', 'one-time-code', 'text', 'Code']);
    // SEC1 L1: the password-manager opt-outs of the core keypad, and no name or id a manager could match.
    expect(['data-1p-ignore', 'data-lpignore', 'data-bwignore', 'data-form-type'].map((a) => i.getAttribute(a))).toEqual(['', 'true', '', 'other']);
    expect([i.hasAttribute('name'), i.hasAttribute('id')]).toEqual([false, false]);
    expect(text($(el, '.flbl'))).toBe('Code');
    const submit = () => btn(el, 'submit');
    expect([text(submit()), submit().disabled]).toEqual(['Arm', true]);
    const code = codeFor(el, 8);
    typeField(el, code);
    await settle(el);
    expect(submit().disabled).toBe(false);
    ha.hold();
    submit().click();
    // Emptied in the same tick as the send, before HA answers.
    expect(field(el)!.value === '').toBe(true);
    await settle(el);
    expect(ha.calls.map((c) => [c.service, c.data.code === code])).toEqual([['alarm_arm_home', true]]);
    expect(leaks(el, code)).toBe(false);
    ha.pending[0].resolve();
    await settle(el);
    expect(field(el)).toBeNull();
    expect(leaks(el, code)).toBe(false);
  });

  it('Enter sends; a failed call keeps the field open and empty with the strip; idle, Escape twice and disconnect clear', async () => {
    const ha = fakeHa([textPanel()]);
    const el = await ha.mount(textPanel().entity_id);
    btn(el, 'armed_away').click();
    await settle(el);
    const code = codeFor(el, 6);
    typeField(el, code);
    ha.failNext();
    press(field(el)!, 'Enter');
    await settle(el);
    expect(ha.calls.map((c) => [c.service, c.data.code === code])).toEqual([['alarm_arm_away', true]]);
    expect([field(el)!.value === '', text($(el, '.alert')), btn(el, 'submit').disabled]).toEqual([true, 'Command failed', true]);
    expect(leaks(el, code)).toBe(false);
    ha.failNext(false);
    // Idle 30 s, restarted by typing.
    typeField(el, code);
    await settle(el);
    expect($(el, '.alert')).toBeNull();
    vi.advanceTimersByTime(29_000);
    typeField(el, code);
    vi.advanceTimersByTime(29_000);
    expect(field(el)!.value === code).toBe(true);
    vi.advanceTimersByTime(1_000);
    await settle(el);
    expect(field(el)!.value === '').toBe(true);
    expect(btn(el, 'submit').disabled).toBe(true);
    // Escape clears, a second Escape closes.
    typeField(el, code);
    press(field(el)!, 'Escape');
    await settle(el);
    expect(field(el)!.value === '').toBe(true);
    press(field(el)!, 'Escape');
    await settle(el);
    expect(field(el)).toBeNull();
    // Disconnect.
    btn(el, 'armed_away').click();
    await settle(el);
    typeField(el, code);
    const input = field(el)!;
    el.remove();
    expect(input.value === '').toBe(true);
    expect(ha.calls).toHaveLength(1);
  });
});

describe('alarm card: aria (plan 2.16)', () => {
  it('section label, the state word in a polite live region, the Modes group, buttons with their verb', async () => {
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    expect($(el, 'section')!.getAttribute('aria-label')).toBe('Security alarm control panel');
    const rd = $(el, '.rd')!;
    expect([rd.getAttribute('aria-live'), rd.getAttribute('aria-atomic')]).toEqual(['polite', 'true']);
    expect(text(rd)).toBe('State of Security: Disarmed');
    expect([$(el, '.body > .modes')!.getAttribute('role'), $(el, '.body > .modes')!.getAttribute('aria-label')]).toEqual(['group', 'Arm modes']);
    expect($(el, 'header .hicon')!.getAttribute('aria-hidden')).toBe('true');
    btn(el, 'armed_home').click();
    await settle(el);
    // Each key a button with an aria-label; the well an img labelled with the count only; a polite live region.
    expect($$(el, '.lc-keypad-key').map((k) => k.tagName)).toEqual(Array(12).fill('BUTTON'));
    expect($$(el, '.lc-keypad-key').every((k) => k.getAttribute('aria-label'))).toBe(true);
    expect($(el, '.lc-keypad-well')!.getAttribute('role')).toBe('img');
    expect($(el, '.lc-keypad-live')!.getAttribute('aria-live')).toBe('polite');
  });

  it('inSheet hides History', async () => {
    const s = cell('disarmed');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id);
    expect($(el, '.history')).not.toBeNull();
    el.inSheet = true;
    await settle(el);
    expect($(el, '.history')).toBeNull();
  });
});

describe('no console in the alarm card code path (plan 2.15)', () => {
  const dir = join(__dirname, '../../../src/cards/alarm');
  const files = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? files(join(d, n)) : [join(d, n)]));
  it('src/cards/alarm has no console.', () => {
    const hits = files(dir).filter((f) => /\bconsole\./.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
});

describe('alarm card: the state word line height (P5-TOK-11)', () => {
  /** Every stylesheet of the alarm card as one text, in cascade order. */
  const alarmSheet = () => (customElements.get(TAGS.alarm) as unknown as { styles: CSSResult[] }).styles;

  it('the alarm card reuses the lock card word rule: lockCardStyles is in its styles, with .big:not(.s) at 1.15', () => {
    expect(alarmSheet()).toContain(lockCardStyles);
    expect(cssRules(lockCardStyles.cssText)['.big:not(.s)']).toEqual({ 'line-height': '1.15' });
  });

  it('the 24 px two-line step keeps its own 1.2: .big.s has line-height 1.2 in the sheet the alarm card ships', () => {
    const rules = cssRules(alarmSheet().map((x) => x.cssText).join('\n'));
    expect(rules['.big.s']['line-height']).toBe('1.2');
  });

  it('the Disarming word computes a line-height of 1.15', async () => {
    const s = cell('disarming');
    const ha = fakeHa([s]);
    const el = await ha.mount(s.entity_id, { look: { glass: 'dark' } });
    const big = $(el, '.big')!;
    expect(text(big)).toBe('Disarming');
    expect(big.classList.contains('s')).toBe(false);
    expect(getComputedStyle(big).lineHeight).toBe('1.15');
  });
});
