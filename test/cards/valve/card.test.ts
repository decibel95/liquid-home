// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ICONS, TINT, rgba, thresholdColour, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { LH_ICONS } from '../../../src/icons';
import '../../../src/cards/valve';
import { ERROR_MS, HOLD_MS } from '../../../src/cards/valve/card';
import type { LiquidHomeValveCard } from '../../../src/cards/valve/card';
import { valveFixtures, valveEntity } from './fixtures';

/**
 * The valve card (gate 2 prototype 0.9, P7-COL-4, P7-TOK-7, P7-CHO-9 A, P7-CHO-10 A): every fixture valve, the pair, the
 * slider and Stop, the compact toggle, the services sent, the hold of a set position and the failure line.
 */

type Call = { domain: string; service: string; data: Record<string, unknown> };

function fakeHa(entities: HassEntity[], opts: { dark?: boolean } = {}) {
  const calls: Call[] = [];
  let reject = false;
  const cards = new Set<LiquidHomeValveCard>();
  let map = Object.fromEntries(entities.map((s) => [s.entity_id, s]));
  const build = (): HomeAssistant =>
    ({
      states: map,
      entities: {},
      language: 'en',
      locale: { language: 'en' },
      config: { time_zone: 'UTC' },
      themes: { darkMode: opts.dark ?? true },
      callService: (domain: string, service: string, data: Record<string, unknown>) => {
        calls.push({ domain, service, data });
        return reject ? Promise.reject(new Error('HA says no, code 8431')) : Promise.resolve();
      },
    }) as unknown as HomeAssistant;
  let hass = build();
  return {
    calls,
    failNext: (on = true) => (reject = on),
    get hass() {
      return hass;
    },
    set(s: HassEntity) {
      map = { ...map, [s.entity_id]: s };
      hass = build();
      for (const c of cards) c.hass = hass;
    },
    async mount(entity: string, config: Record<string, unknown> = {}) {
      const el = document.createElement(TAGS.valve) as LiquidHomeValveCard;
      el.setConfig({ type: CARD_TYPES.valve, entity, ...config });
      el.hass = hass;
      cards.add(el);
      document.body.append(el);
      await settle(el);
      return el;
    },
  };
}

async function settle(el: LiquidHomeValveCard) {
  for (let i = 0; i < 4; i++) {
    await Promise.resolve();
    await el.updateComplete;
  }
}

const $ = (el: HTMLElement, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement | null;
const $$ = (el: HTMLElement, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const sub = (el: HTMLElement) => text($(el, '.body .sub'));
const chip = (el: HTMLElement, which: string) => $(el, `.chip[data-action="${which}"]`) as HTMLButtonElement;
const slider = (el: HTMLElement) => $(el, '.lc-slider');
const bgOf = (e: HTMLElement | null) => e?.getAttribute('style') ?? '';
const glyphPath = (el: HTMLElement) => $(el, '.power svg path')!.getAttribute('d');
const NEUTRAL = { dark: thresholdColour('normal', 'dark'), light: thresholdColour('normal', 'light') };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('valve card: the pair (a valve without position)', () => {
  it('renders the tile frame with the name, the state word and Close and Open', async () => {
    const ha = fakeHa([valveFixtures.noPosition]);
    const el = await ha.mount('valve.front_garden');
    const section = $(el, 'section.lc.rim.tile.default')!;
    expect(section.getAttribute('aria-label')).toBe('Front Garden valve');
    expect(text($(el, '.name'))).toBe('Front Garden');
    expect(sub(el)).toBe('Open');
    expect($$(el, '.chip').map(text)).toEqual(['Close', 'Open']);
    expect(slider(el)).toBeNull();
    expect($(el, 'ha-card')).toBeNull();
  });

  it('tints only Open while the valve is open, on both glasses (P7-CHO-10 A)', async () => {
    for (const dark of [true, false]) {
      const ha = fakeHa([valveFixtures.noPosition], { dark });
      const el = await ha.mount('valve.front_garden');
      const colour = NEUTRAL[dark ? 'dark' : 'light'];
      expect(bgOf(chip(el, 'open'))).toContain(rgba(colour, TINT.tile).replace(/\s/g, ' '));
      expect(bgOf(chip(el, 'close'))).not.toContain('background');
      expect(chip(el, 'open').getAttribute('aria-pressed')).toBe('true');
      expect(chip(el, 'close').getAttribute('aria-pressed')).toBe('false');
      document.body.innerHTML = '';
    }
  });

  it('tints nothing while closed and presses Close', async () => {
    const ha = fakeHa([valveFixtures.noPositionClosed]);
    const el = await ha.mount('valve.front_garden');
    expect(bgOf(chip(el, 'open'))).not.toContain('background');
    expect(bgOf(chip(el, 'close'))).not.toContain('background');
    expect(chip(el, 'close').getAttribute('aria-pressed')).toBe('true');
    expect(chip(el, 'open').getAttribute('aria-pressed')).toBe('false');
    expect(sub(el)).toBe('Closed');
  });

  it('sends valve.open_valve and valve.close_valve with the entity', async () => {
    const ha = fakeHa([valveEntity('valve.v', 'closed', { supported_features: 3 })]);
    const el = await ha.mount('valve.v');
    chip(el, 'open').click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'valve', service: 'open_valve', data: { entity_id: 'valve.v' } }]);
    ha.set(valveEntity('valve.v', 'open', { supported_features: 3 }));
    await settle(el);
    chip(el, 'close').click();
    await settle(el);
    expect(ha.calls).toHaveLength(2);
    expect(ha.calls[1]).toEqual({ domain: 'valve', service: 'close_valve', data: { entity_id: 'valve.v' } });
  });

  it('sends nothing for Open on an open valve or Close on a closed one', async () => {
    const ha = fakeHa([valveFixtures.noPosition]);
    const el = await ha.mount('valve.front_garden');
    chip(el, 'open').click();
    ha.set(valveFixtures.noPositionClosed);
    await settle(el);
    chip(el, 'close').click();
    await settle(el);
    expect(ha.calls).toEqual([]);
  });

  it('allows reversing a valve that is opening or closing', async () => {
    const ha = fakeHa([valveEntity('valve.v', 'opening', { supported_features: 3 })]);
    const el = await ha.mount('valve.v');
    chip(el, 'close').click();
    await settle(el);
    expect(ha.calls.map((c) => c.service)).toEqual(['close_valve']);
  });

  it('disables a chip whose feature is missing', async () => {
    const ha = fakeHa([valveEntity('valve.v', 'closed', { supported_features: 1 })]);
    const el = await ha.mount('valve.v');
    expect(chip(el, 'open').disabled).toBe(false);
    expect(chip(el, 'close').disabled).toBe(true);
  });

  it('groups the pair under the name', async () => {
    const ha = fakeHa([valveFixtures.noPosition]);
    const el = await ha.mount('valve.front_garden');
    const group = $(el, '.pair')!;
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('Front Garden controls');
  });
});

describe('valve card: the slider (a valve with a position)', () => {
  it('draws the core horizontal slider at the reported position with "Open, 40%"', async () => {
    const ha = fakeHa([valveFixtures.position]);
    const el = await ha.mount('valve.back_garden');
    const s = slider(el)!;
    expect(s.getAttribute('role')).toBe('slider');
    expect(s.classList.contains('lc-slider-h')).toBe(true);
    expect(s.getAttribute('aria-valuenow')).toBe('40');
    expect(s.getAttribute('aria-label')).toBe('Back Garden position');
    expect(s.querySelector('.lc-slider-fill')!.getAttribute('style')).toContain('width:40%');
    expect(sub(el)).toBe('Open, 40%');
    expect($$(el, '.chip')).toHaveLength(0);
  });

  it('shows no Stop while the valve is still', async () => {
    const ha = fakeHa([valveFixtures.position]);
    const el = await ha.mount('valve.back_garden');
    expect($(el, '.rbtn')).toBeNull();
  });

  it('shows Stop while the valve moves and sends valve.stop_valve (P7-TOK-7)', async () => {
    const ha = fakeHa([valveFixtures.moving]);
    const el = await ha.mount('valve.back_garden');
    expect(sub(el)).toBe('Opening, 40%');
    const stop = $(el, '.rbtn') as HTMLButtonElement;
    expect(stop.getAttribute('aria-label')).toBe('Stop Back Garden');
    expect(stop.dataset.action).toBe('stop');
    stop.click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'valve', service: 'stop_valve', data: { entity_id: 'valve.back_garden' } }]);
  });

  it('shows Stop for a closing valve too, and not with stop: false or without the STOP feature', async () => {
    const closing = valveEntity('valve.back_garden', 'closing', { supported_features: 15, reports_position: true, current_position: 70 });
    const ha = fakeHa([closing]);
    expect($(await ha.mount('valve.back_garden'), '.rbtn')).not.toBeNull();
    document.body.innerHTML = '';
    expect($(await ha.mount('valve.back_garden', { stop: false }), '.rbtn')).toBeNull();
    document.body.innerHTML = '';
    ha.set(valveEntity('valve.back_garden', 'closing', { supported_features: 7, reports_position: true, current_position: 70 }));
    expect($(await ha.mount('valve.back_garden'), '.rbtn')).toBeNull();
  });

  it('sends one set_valve_position when a key gesture ends', async () => {
    const ha = fakeHa([valveFixtures.position]);
    const el = await ha.mount('valve.back_garden');
    const s = slider(el)!;
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true, cancelable: true }));
    await settle(el);
    expect(ha.calls).toEqual([]);
    expect(sub(el)).toBe('Open, 50%');
    s.dispatchEvent(new KeyboardEvent('keyup', { key: 'PageUp', bubbles: true }));
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'valve', service: 'set_valve_position', data: { entity_id: 'valve.back_garden', position: 50 } }]);
  });

  it('previews 0 as Closed while dragging', async () => {
    const ha = fakeHa([valveFixtures.position]);
    const el = await ha.mount('valve.back_garden');
    const s = slider(el)!;
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    await settle(el);
    expect(sub(el)).toBe('Closed');
    s.dispatchEvent(new KeyboardEvent('keyup', { key: 'Home', bubbles: true }));
    await settle(el);
    expect(ha.calls[0].data.position).toBe(0);
  });

  it('keeps the position the user set until HA reports it', async () => {
    const ha = fakeHa([valveFixtures.position]);
    const el = await ha.mount('valve.back_garden');
    const s = slider(el)!;
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    s.dispatchEvent(new KeyboardEvent('keyup', { key: 'End', bubbles: true }));
    await settle(el);
    expect(slider(el)!.getAttribute('aria-valuenow')).toBe('100');
    // HA answers with the old position first, then moves.
    ha.set(valveEntity('valve.back_garden', 'opening', { supported_features: 15, reports_position: true, current_position: 40 }));
    await settle(el);
    expect(slider(el)!.getAttribute('aria-valuenow')).toBe('100');
    ha.set(valveEntity('valve.back_garden', 'open', { supported_features: 15, reports_position: true, current_position: 100 }));
    await settle(el);
    expect(slider(el)!.getAttribute('aria-valuenow')).toBe('100');
    // The hold is gone: a later report moves the slider again.
    ha.set(valveEntity('valve.back_garden', 'closing', { supported_features: 15, reports_position: true, current_position: 60 }));
    await settle(el);
    expect(slider(el)!.getAttribute('aria-valuenow')).toBe('60');
  });

  it('gives the hold up after HOLD_MS', async () => {
    const ha = fakeHa([valveFixtures.position]);
    const el = await ha.mount('valve.back_garden');
    const s = slider(el)!;
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    s.dispatchEvent(new KeyboardEvent('keyup', { key: 'End', bubbles: true }));
    await settle(el);
    vi.advanceTimersByTime(HOLD_MS - 1);
    await settle(el);
    expect(slider(el)!.getAttribute('aria-valuenow')).toBe('100');
    vi.advanceTimersByTime(2);
    await settle(el);
    expect(slider(el)!.getAttribute('aria-valuenow')).toBe('40');
  });

  it('takes the held position back and says "Command failed" when the call fails, without the error text', async () => {
    const ha = fakeHa([valveFixtures.position]);
    ha.failNext();
    const el = await ha.mount('valve.back_garden');
    const s = slider(el)!;
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    s.dispatchEvent(new KeyboardEvent('keyup', { key: 'End', bubbles: true }));
    await settle(el);
    expect(slider(el)!.getAttribute('aria-valuenow')).toBe('40');
    expect(sub(el)).toBe('Command failed');
    expect($(el, '.sub')!.classList.contains('err')).toBe(true);
    expect(el.shadowRoot!.textContent).not.toContain('8431');
    vi.advanceTimersByTime(ERROR_MS + 1);
    await settle(el);
    expect(sub(el)).toBe('Open, 40%');
  });

  it('draws a valve without a reported position as the pair under auto, and as a slider under controls: position', async () => {
    const noReport = valveEntity('valve.v', 'open', { supported_features: 15, reports_position: false });
    const ha = fakeHa([noReport]);
    const auto = await ha.mount('valve.v');
    expect(slider(auto)).toBeNull();
    expect($$(auto, '.chip')).toHaveLength(2);
    document.body.innerHTML = '';
    const forced = await ha.mount('valve.v', { controls: 'position' });
    expect(slider(forced)!.getAttribute('aria-valuenow')).toBe('100');
    expect(sub(forced)).toBe('Open');
  });

  it('draws the pair for a valve with a position under controls: pair, and falls back to it under controls: position without SET_POSITION', async () => {
    const ha = fakeHa([valveFixtures.position, valveFixtures.noPosition]);
    expect($$(await ha.mount('valve.back_garden', { controls: 'pair' }), '.chip')).toHaveLength(2);
    document.body.innerHTML = '';
    const plain = await ha.mount('valve.front_garden', { controls: 'position' });
    expect(slider(plain)).toBeNull();
    expect($$(plain, '.chip')).toHaveLength(2);
  });
});

describe('valve card: the compact size', () => {
  it('is one row without row 2, and the slot is the toggle button', async () => {
    const ha = fakeHa([valveFixtures.gas]);
    const el = await ha.mount('valve.gas_main', { size: 'compact' });
    expect($(el, 'section.tile.compact')).not.toBeNull();
    expect($(el, '.r2')).toBeNull();
    const slot = $(el, 'button.power') as HTMLButtonElement;
    expect(slot.getAttribute('aria-label')).toBe('Close Gas main');
    expect(slot.getAttribute('aria-pressed')).toBe('true');
    expect(sub(el)).toBe('Open');
  });

  it('closes an open valve and opens a closed one from the slot', async () => {
    const ha = fakeHa([valveFixtures.gas]);
    const el = await ha.mount('valve.gas_main', { size: 'compact' });
    ($(el, 'button.power') as HTMLButtonElement).click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'valve', service: 'close_valve', data: { entity_id: 'valve.gas_main' } }]);
    ha.set(valveEntity('valve.gas_main', 'closed', { supported_features: 3, device_class: 'gas', friendly_name: 'Gas main' }));
    await settle(el);
    const slot = $(el, 'button.power') as HTMLButtonElement;
    expect(slot.getAttribute('aria-label')).toBe('Open Gas main');
    expect(slot.getAttribute('aria-pressed')).toBe('false');
    slot.click();
    await settle(el);
    expect(ha.calls[1].service).toBe('open_valve');
  });

  it('shows no percentage on the compact size, even for a valve with a position', async () => {
    const ha = fakeHa([valveFixtures.position]);
    const el = await ha.mount('valve.back_garden', { size: 'compact' });
    expect(sub(el)).toBe('Open');
  });

  it('has a plain, non-button slot at the default size', async () => {
    const ha = fakeHa([valveFixtures.noPosition]);
    const el = await ha.mount('valve.front_garden');
    expect($(el, 'button.power')).toBeNull();
    expect($(el, 'span.power')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('asks HA for the compact grid options, and the default ones', async () => {
    const ha = fakeHa([valveFixtures.gas]);
    const compact = await ha.mount('valve.gas_main', { size: 'compact' });
    expect(compact.getGridOptions()).toEqual({ columns: 6, rows: 1, min_columns: 4 });
    expect(compact.getCardSize()).toBe(1);
    const full = await ha.mount('valve.gas_main');
    expect(full.getGridOptions()).toEqual({ columns: 12, rows: 2, min_columns: 6 });
    expect(full.getCardSize()).toBe(2);
  });
});

describe('valve card: tint, glyph and unavailable (P7-COL-4, P7-CHO-9 A)', () => {
  it('tints the slot for open, opening and closing, plain for closed, on both glasses', async () => {
    for (const dark of [true, false]) {
      const colour = NEUTRAL[dark ? 'dark' : 'light'];
      for (const [state, tinted] of [['open', true], ['opening', true], ['closing', true], ['closed', false]] as const) {
        const ha = fakeHa([valveEntity('valve.v', state, { supported_features: 3 })], { dark });
        const el = await ha.mount('valve.v');
        const style = bgOf($(el, '.power'));
        if (tinted) {
          expect(style, `${state} ${dark}`).toContain(rgba(colour, TINT.tile));
          expect(style).toContain(rgba(colour, TINT.tileEdge));
        } else expect(style, `${state} ${dark}`).not.toContain('background');
        document.body.innerHTML = '';
      }
    }
  });

  it('never draws a warning or alert colour', async () => {
    const warn = [thresholdColour('warn', 'dark'), thresholdColour('alert', 'dark'), thresholdColour('warn', 'light'), thresholdColour('alert', 'light')];
    for (const s of ['open', 'closed', 'opening', 'unavailable', 'unknown']) {
      const ha = fakeHa([valveEntity('valve.v', s, { supported_features: 15, reports_position: true, current_position: 10 })]);
      const el = await ha.mount('valve.v');
      const markup = el.shadowRoot!.innerHTML;
      for (const c of warn) expect(markup).not.toContain(c);
      document.body.innerHTML = '';
    }
  });

  it('draws a drop, a gauge for gas, and the icon option wins', async () => {
    const drop = LH_ICONS.drop;
    const gauge = ICONS.gauge;
    const ha = fakeHa([valveFixtures.noPosition, valveFixtures.gas]);
    expect(glyphPath(await ha.mount('valve.front_garden'))).toBe(drop);
    document.body.innerHTML = '';
    expect(glyphPath(await ha.mount('valve.gas_main'))).toBe(gauge);
    document.body.innerHTML = '';
    expect(glyphPath(await ha.mount('valve.gas_main', { icon: 'drop' }))).toBe(drop);
    document.body.innerHTML = '';
    expect(glyphPath(await ha.mount('valve.front_garden', { icon: 'gauge' }))).toBe(gauge);
  });

  it('dims the slot, disables the controls and says Unavailable', async () => {
    const ha = fakeHa([valveFixtures.unavailable]);
    const el = await ha.mount('valve.orchard');
    expect($(el, '.power')!.classList.contains('una')).toBe(true);
    expect(sub(el)).toBe('Unavailable');
    expect($$(el, '.chip').every((c) => (c as HTMLButtonElement).disabled)).toBe(true);
    ($$(el, '.chip')[1] as HTMLButtonElement).click();
    await settle(el);
    expect(ha.calls).toEqual([]);
  });

  it('dims the compact slot and does not toggle when unavailable', async () => {
    const ha = fakeHa([valveFixtures.unavailable]);
    const el = await ha.mount('valve.orchard', { size: 'compact' });
    const slot = $(el, 'button.power') as HTMLButtonElement;
    expect(slot.disabled).toBe(true);
    expect(slot.classList.contains('una')).toBe(true);
  });

  it('marks the slider of an unavailable valve as unavailable', async () => {
    const ha = fakeHa([valveEntity('valve.v', 'unavailable', { supported_features: 15, reports_position: true })]);
    const el = await ha.mount('valve.v');
    expect(slider(el)!.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('valve card: name, more-info, set up and look', () => {
  it('uses the name option over the friendly name', async () => {
    const ha = fakeHa([valveFixtures.noPosition]);
    const el = await ha.mount('valve.front_garden', { name: 'Hose' });
    expect(text($(el, '.name'))).toBe('Hose');
    expect($(el, 'section')!.getAttribute('aria-label')).toBe('Hose valve');
  });

  it('opens more-info from the name', async () => {
    const ha = fakeHa([valveFixtures.noPosition]);
    const el = await ha.mount('valve.front_garden');
    const seen: unknown[] = [];
    el.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail));
    ($(el, 'button.body') as HTMLButtonElement).click();
    expect(seen).toEqual([{ entityId: 'valve.front_garden' }]);
  });

  it('the body button takes its name from its text: no aria-label, a hidden separator between name and state', async () => {
    const ha = fakeHa([valveFixtures.noPosition]);
    const el = await ha.mount('valve.front_garden');
    const body = $(el, 'button.body')!;
    expect(body.hasAttribute('aria-label')).toBe(false);
    expect($(el, 'button.body > .name + .sr')!.textContent).toBe(', ');
    expect($(el, 'button.body > .name + .sr + .sub')).not.toBeNull();
    expect(text(body)).toBe('Front Garden, Open');
  });

  it('runs tap_action on the name: navigate goes to the path, none does nothing', async () => {
    const ha = fakeHa([valveFixtures.noPosition]);
    const el = await ha.mount('valve.front_garden', { tap_action: { action: 'navigate', navigation_path: '/garden' } });
    let path = '';
    window.addEventListener('location-changed', () => (path = location.pathname), { once: true });
    ($(el, 'button.body') as HTMLButtonElement).click();
    await settle(el);
    expect(path).toBe('/garden');
    document.body.innerHTML = '';
    const none = await ha.mount('valve.front_garden', { tap_action: 'none' });
    let more = false;
    none.addEventListener('hass-more-info', () => (more = true));
    ($(none, 'button.body') as HTMLButtonElement).click();
    await settle(none);
    expect(more).toBe(false);
  });

  it('keeps more-info as the tap with only a hold_action set', async () => {
    const ha = fakeHa([valveFixtures.noPosition]);
    const el = await ha.mount('valve.front_garden', { hold_action: 'none' });
    let more = 0;
    el.addEventListener('hass-more-info', () => more++);
    ($(el, 'button.body') as HTMLButtonElement).click();
    await settle(el);
    expect(more).toBe(1);
  });

  it('says so when the entity is missing', async () => {
    const ha = fakeHa([]);
    const el = await ha.mount('valve.nope');
    expect(text($(el, 'section'))).toContain('Entity not found: valve.nope');
  });

  it('rejects a config without a valve entity, and shows the loading text before hass', async () => {
    const el = document.createElement(TAGS.valve) as LiquidHomeValveCard;
    expect(() => el.setConfig({ entity: 'light.a' })).toThrow('valve');
    expect(() => el.setConfig({})).toThrow();
    el.setConfig({ entity: 'valve.a' });
    document.body.append(el);
    await el.updateComplete;
    expect(text($(el, '.sub'))).toBe('Loading');
  });

  it('follows look.glass and look.blur', async () => {
    const ha = fakeHa([valveFixtures.noPosition]);
    const light = await ha.mount('valve.front_garden', { look: { glass: 'light', blur: 12 } });
    const section = $(light, 'section')!;
    expect(section.classList.contains('g-light')).toBe(true);
    expect(section.getAttribute('style')).toContain('--_blur:12px');
    expect(section.classList.contains('m-rich')).toBe(true);
  });

  it('offers a stub config of its own type, with a valve that has a position first', () => {
    const hass = { states: { 'valve.a': valveFixtures.noPosition, 'valve.b': valveFixtures.position } } as unknown as HomeAssistant;
    const Card = customElements.get(TAGS.valve) as unknown as { getStubConfig(h: unknown): Record<string, unknown> };
    expect(Card.getStubConfig(hass)).toEqual({ type: CARD_TYPES.valve, entity: 'valve.b', config_version: 1 });
    expect(Card.getStubConfig(undefined)).toEqual({ type: CARD_TYPES.valve, entity: 'valve.example', config_version: 1 });
  });

  it('moves to another entity without carrying a failure or a held position', async () => {
    const ha = fakeHa([valveFixtures.position, valveFixtures.noPosition]);
    ha.failNext();
    const el = await ha.mount('valve.back_garden');
    const s = slider(el)!;
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    s.dispatchEvent(new KeyboardEvent('keyup', { key: 'End', bubbles: true }));
    await settle(el);
    expect(sub(el)).toBe('Command failed');
    el.setConfig({ type: CARD_TYPES.valve, entity: 'valve.front_garden' });
    await settle(el);
    expect(sub(el)).toBe('Open');
  });

  it('is released when removed: no timers fire afterwards', async () => {
    const ha = fakeHa([valveFixtures.position]);
    ha.failNext();
    const el = await ha.mount('valve.back_garden');
    const s = slider(el)!;
    s.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    s.dispatchEvent(new KeyboardEvent('keyup', { key: 'End', bubbles: true }));
    await settle(el);
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});
