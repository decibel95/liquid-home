// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../src/index';
import { normalizeClusterConfig, normalizeTileConfig, pruneClusterConfig, sheetConfig } from '../../src/climate/config';
import { migrateConfig } from '../../src/migrate';
import { forgetModes } from '../../src/climate/shared/writer';
import type { HomeAssistant } from '../../src/climate/types';
import { AREAS, FLOORS, allFixtures, makeHass, mergeFixtures, type Fixture } from './fixtures';

const K = 'climate.keuken_airco'; // heat, fan_mode 2 of auto, quiet, 1 to 5
const N = 'climate.nagelsalon_airco'; // off
const NO_FAN = 'climate.no_fan'; // fan_modes listed, no FAN_MODE feature
type AnyEl = HTMLElement & Record<string, any>;

let fansWidth = 0;
beforeAll(() => {
  // Text is 8 px a character, so the plans below are sums by hand. Set before the first render: the context is kept.
  const ctx = { font: '', measureText: (s: string) => ({ width: 8 * s.length }) };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
});
beforeEach(() => {
  vi.useFakeTimers();
  forgetModes();
  fansWidth = 0;
  // happy-dom has no layout: the width of the .fans cell is whatever the test says.
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList?.contains('fans') ? fansWidth : 0;
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
  delete (HTMLElement.prototype as any).clientWidth;
  document.body.innerHTML = '';
});

function build(tag: 'liquid-climate-cluster' | 'liquid-climate-tile', raw: Record<string, unknown>, tweak?: (f: Fixture) => void, language?: string) {
  const f = mergeFixtures(allFixtures);
  tweak?.(f);
  const calls: { service: string; data: any }[] = [];
  const hass = makeHass(f, '°C', (_d, service, data) => void calls.push({ service, data: data as any }));
  hass.areas = structuredClone(AREAS);
  hass.floors = structuredClone(FLOORS);
  if (language) hass.language = language;
  const card = document.createElement(tag) as unknown as AnyEl;
  card.setConfig({ type: `custom:${tag}`, ...raw });
  card.hass = hass;
  document.body.append(card);
  return { card, hass, calls, f };
}
const cluster = (raw: Record<string, unknown> = {}, tweak?: (f: Fixture) => void) => build('liquid-climate-cluster', { entities: [K], ...raw }, tweak);
const tile = (raw: Record<string, unknown> = {}, tweak?: (f: Fixture) => void, language?: string) => build('liquid-climate-tile', { entity: K, ...raw }, tweak, language);

const $ = (el: AnyEl, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement | null;
const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (el: HTMLElement | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const fanButtons = (c: AnyEl) => $$(c, '.fans button.fan') as HTMLButtonElement[];
const settle = async (c: AnyEl) => {
  await c.updateComplete;
  await Promise.resolve();
  await c.updateComplete;
};

describe('options', () => {
  it('show_fan_modes is off and fan_labels automatic by default, on both cards', () => {
    expect(normalizeClusterConfig({}).show_fan_modes).toBe(false);
    expect(normalizeClusterConfig({}).fan_labels).toBe('auto');
    expect(normalizeTileConfig({ entity: K }).show_fan_modes).toBe(false);
    expect(normalizeTileConfig({ entity: K }).fan_labels).toBe('auto');
  });

  it('reads true and full only; anything else stays default', () => {
    for (const norm of [(r: any) => normalizeClusterConfig(r), (r: any) => normalizeTileConfig({ entity: K, ...r })]) {
      expect(norm({ show_fan_modes: true, fan_labels: 'full' })).toMatchObject({ show_fan_modes: true, fan_labels: 'full' });
      expect(norm({ show_fan_modes: 'yes', fan_labels: 'short' })).toMatchObject({ show_fan_modes: false, fan_labels: 'auto' });
    }
  });

  it('the editor output drops the defaults and keeps a change', () => {
    expect(pruneClusterConfig(normalizeClusterConfig({ show_fan_modes: false, fan_labels: 'auto' }))).not.toHaveProperty('show_fan_modes');
    const saved = pruneClusterConfig(normalizeClusterConfig({ show_fan_modes: true, fan_labels: 'full' }));
    expect(saved).toMatchObject({ show_fan_modes: true, fan_labels: 'full' });
    expect(saved).not.toHaveProperty('fan_labels', 'auto');
  });

  it('the dial sheet of a tile does not get the fan options', () => {
    const cfg = normalizeTileConfig(migrateConfig({ entity: K, show_fan_modes: true, fan_labels: 'full' }));
    expect(sheetConfig(cfg)).not.toHaveProperty('show_fan_modes');
    expect(sheetConfig(cfg)).not.toHaveProperty('fan_labels');
  });
});

describe('cluster with the option off (today)', () => {
  it('draws no fan row and the strip as before', async () => {
    const { card } = cluster();
    await settle(card);
    expect($(card, '.fans')).toBeNull();
    expect($(card, '.strip')!.getAttribute('class')).toBe('strip ');
    expect(text($(card, '.sverb'))).toBe('Heating');
  });
});

describe('cluster with show_fan_modes', () => {
  it('draws the fan glyph and one button per mode in the strip, the current one pressed with the neutral tint', async () => {
    const { card } = cluster({ show_fan_modes: true });
    await settle(card);
    const row = $(card, '.strip .fans')!;
    expect(row.getAttribute('role')).toBe('group');
    expect(row.getAttribute('aria-label')).toBe('Fan mode');
    expect($(card, '.strip')!.classList.contains('hasfans')).toBe(true);
    expect(row.querySelector('.fanglyph svg')).not.toBeNull();
    expect(fanButtons(card).map((b) => text(b))).toEqual(['Auto', 'Quiet', '1', '2', '3', '4', '5']);
    expect(fanButtons(card).map((b) => b.getAttribute('aria-label'))).toEqual(['Fan Auto', 'Fan Quiet', 'Fan 1', 'Fan 2', 'Fan 3', 'Fan 4', 'Fan 5']);
    expect(fanButtons(card).map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'true', 'false', 'false', 'false']);
    // Neutral (#9aa3b2) at the tile tint 0.24 and edge 0.45, not the heat colour.
    const style = fanButtons(card)[3].getAttribute('style')!;
    expect(style).toMatch(/rgba\(154,\s*163,\s*178,\s*0\.24\)/);
    expect(style).toMatch(/rgba\(154,\s*163,\s*178,\s*0\.45\)/);
    expect(style).not.toMatch(/255,\s*148,\s*71/);
    expect(fanButtons(card)[0].getAttribute('style') ?? '').toBe('');
    expect(fanButtons(card).every((b) => !b.disabled)).toBe(true);
  });

  it('the status line adds the fan mode', async () => {
    const { card } = cluster({ show_fan_modes: true });
    await settle(card);
    expect(text($(card, '.sverb'))).toBe('Heating, fan 2');
    expect($(card, 'button.who')!.getAttribute('aria-label')).toBe('Keuken, Heating, fan 2, open dial');
  });

  it('a press sets the fan mode through the shared writer after write_delay and shows at once', async () => {
    const { card, calls } = cluster({ show_fan_modes: true, write_delay: 1 });
    await settle(card);
    fanButtons(card)[1].click();
    await settle(card);
    expect(fanButtons(card).map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false', 'false', 'false', 'false']);
    expect(text($(card, '.sverb'))).toBe('Heating, fan quiet');
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1100);
    expect(calls).toEqual([{ service: 'set_fan_mode', data: { entity_id: K, fan_mode: 'quiet' } }]);
  });

  it('hvac off keeps the row dimmed, disabled and with nothing pressed; the line says the fan mode is kept', async () => {
    const { card, calls } = cluster({ entities: [N], show_fan_modes: true });
    await settle(card);
    expect(fanButtons(card)).toHaveLength(7);
    expect(fanButtons(card).every((b) => b.disabled)).toBe(true);
    expect(fanButtons(card).every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(fanButtons(card).every((b) => !(b.getAttribute('style') ?? '').includes('rgba'))).toBe(true);
    expect(text($(card, '.sverb'))).toBe('Off, fan 2 kept');
    fanButtons(card)[1].click();
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toEqual([]);
  });

  it('turning the unit off through a mode button disables the row at once', async () => {
    const { card } = cluster({ show_fan_modes: true });
    await settle(card);
    ($$(card, '.strip button.mode').find((b) => b.getAttribute('aria-label') === 'Off') as HTMLButtonElement).click();
    await settle(card);
    expect(fanButtons(card).every((b) => b.disabled)).toBe(true);
  });

  it('shows no row for a room without the FAN_MODE feature, without fan modes, or unavailable with no fan modes known', async () => {
    const a = cluster({ entities: [NO_FAN], show_fan_modes: true });
    await settle(a.card);
    expect($(a.card, '.fans')).toBeNull();
    expect($(a.card, '.strip')!.classList.contains('hasfans')).toBe(false);
    document.body.innerHTML = '';
    const b = cluster({ show_fan_modes: true }, (f) => (f.states[K].attributes.fan_modes = ['auto']));
    await settle(b.card);
    expect($(b.card, '.fans')).toBeNull();
    document.body.innerHTML = '';
    const c = cluster({ show_fan_modes: true }, (f) => (f.states[K].state = 'unavailable'));
    await settle(c.card);
    expect($(c.card, '.fans')).toBeNull();
  });

  it('follows the selected room', async () => {
    const { card } = cluster({ entities: [K, NO_FAN], show_fan_modes: true });
    await settle(card);
    expect(fanButtons(card)).toHaveLength(7);
    ($$(card, 'button.room')[1] as HTMLButtonElement).click();
    await settle(card);
    expect(fanButtons(card)).toHaveLength(0);
  });

  it('the fan ring switch of the controls does not hide the row', async () => {
    const { card } = cluster({ show_fan_modes: true, controls: { fan: false } });
    await settle(card);
    expect(fanButtons(card)).toHaveLength(7);
  });

  // Seven modes at 8 px a letter: full names with the glyph 20 + (56 + 64 + 5 * 44) + 6 * 7 = 402, short letters 7 * 44 + 6 * 6 = 344.
  const rowFor = async (width: number, raw: Record<string, unknown> = {}) => {
    fansWidth = width;
    const r = cluster({ show_fan_modes: true, ...raw });
    await settle(r.card);
    // The width is read after the first render and the card draws again.
    await settle(r.card);
    return r;
  };

  it('draws the full names with the glyph in 402 px', async () => {
    const { card } = await rowFor(402);
    expect(fanButtons(card).map((b) => text(b))).toEqual(['Auto', 'Quiet', '1', '2', '3', '4', '5']);
    expect($(card, '.fans .fanglyph')).not.toBeNull();
  });

  it('shortens to letters and numbers without the glyph one px below that, down to 344 px', async () => {
    for (const width of [401, 344]) {
      document.body.innerHTML = '';
      const { card } = await rowFor(width);
      expect(fanButtons(card).map((b) => text(b))).toEqual(['A', 'Q', '1', '2', '3', '4', '5']);
      expect($(card, '.fans .fanglyph')).toBeNull();
      // The full names stay in the labels.
      expect(fanButtons(card)[1].getAttribute('aria-label')).toBe('Fan Quiet');
      expect(fanButtons(card)[3].getAttribute('aria-pressed')).toBe('true');
    }
  });

  it('draws one chip with the current mode when even the short row does not fit, and opens a menu', async () => {
    const { card, calls } = await rowFor(343, { write_delay: 0 });
    expect($$(card, '.fans button.fan')).toHaveLength(1);
    const chip = $(card, '.fans .fanchip') as HTMLButtonElement;
    expect(text(chip)).toBe('2');
    expect(chip.getAttribute('aria-label')).toBe('Fan mode, 2');
    expect(chip.getAttribute('aria-haspopup')).toBe('menu');
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    chip.click();
    await settle(card);
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    const rows = $$(card, '[role="menuitemradio"]');
    expect(rows.map((r) => text(r))).toEqual(['Auto', 'Quiet', '1', '2', '3', '4', '5']);
    expect(rows.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false', 'true', 'false', 'false', 'false']);
    rows[2].click();
    await vi.advanceTimersByTimeAsync(10);
    expect(calls).toEqual([{ service: 'set_fan_mode', data: { entity_id: K, fan_mode: '1' } }]);
  });

  it('the chip is disabled while hvac is off', async () => {
    const { card } = await rowFor(343, { entities: [N] });
    expect(($(card, '.fans .fanchip') as HTMLButtonElement).disabled).toBe(true);
  });

  it('fan_labels full never shortens: full names without the glyph down to 376 px, then the chip', async () => {
    let r = await rowFor(376, { fan_labels: 'full' });
    expect(fanButtons(r.card).map((b) => text(b))).toEqual(['Auto', 'Quiet', '1', '2', '3', '4', '5']);
    expect($(r.card, '.fans .fanglyph')).toBeNull();
    document.body.innerHTML = '';
    r = await rowFor(375, { fan_labels: 'full' });
    expect($$(r.card, '.fans button.fan')).toHaveLength(1);
    expect($(r.card, '.fans .fanchip')).not.toBeNull();
  });

  it('uses the translation of the fan mode that hass knows', async () => {
    const f = mergeFixtures(allFixtures);
    const hass = makeHass(f) as HomeAssistant & Record<string, any>;
    hass.areas = structuredClone(AREAS);
    hass.floors = structuredClone(FLOORS);
    hass.formatEntityAttributeValue = (_s: unknown, attr: string, v: string) => (attr === 'fan_mode' && v === 'quiet' ? 'Fluisterstil' : v);
    const card = document.createElement('liquid-climate-cluster') as unknown as AnyEl;
    card.setConfig({ type: 'custom:liquid-climate-cluster', entities: [K], show_fan_modes: true });
    card.hass = hass;
    document.body.append(card);
    await settle(card);
    expect(text(fanButtons(card)[1])).toBe('Fluisterstil');
    expect(fanButtons(card)[1].getAttribute('aria-label')).toBe('Fan Fluisterstil');
  });
});

describe('tile with the option off (today)', () => {
  it('stays 96 high with no second row and the sub line as before', async () => {
    const { card } = tile();
    await settle(card);
    expect($(card, '.tile')!.classList.contains('withfans')).toBe(false);
    expect($(card, '.fans')).toBeNull();
    expect($(card, '.hd')).toBeNull();
    expect(text($(card, '.sub'))).toBe('Heating, 21.0° inside');
  });
});

describe('tile with show_fan_modes', () => {
  it('draws a second row under the power, name and steps, with the same buttons as the cluster', async () => {
    const { card } = tile({ show_fan_modes: true });
    await settle(card);
    expect($(card, '.tile')!.classList.contains('withfans')).toBe(true);
    expect($(card, '.hd button.power')).not.toBeNull();
    expect($(card, '.hd button.body')).not.toBeNull();
    expect($$(card, '.hd button.step')).toHaveLength(2);
    expect($(card, '.r2 .fans')!.getAttribute('aria-label')).toBe('Fan mode');
    expect(fanButtons(card).map((b) => text(b))).toEqual(['Auto', 'Quiet', '1', '2', '3', '4', '5']);
    expect(fanButtons(card).map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'true', 'false', 'false', 'false']);
    expect(fanButtons(card)[3].getAttribute('style')).toMatch(/rgba\(154,\s*163,\s*178,\s*0\.24\)/);
  });

  it('the status line names the fan mode while on', async () => {
    const { card } = tile({ show_fan_modes: true });
    await settle(card);
    expect(text($(card, '.sub'))).toBe('Heating, fan 2');
  });

  it('a press sets the fan mode through the writer after write_delay', async () => {
    const { card, calls } = tile({ show_fan_modes: true, write_delay: 1 });
    await settle(card);
    fanButtons(card)[4].click();
    await settle(card);
    expect(fanButtons(card)[4].getAttribute('aria-pressed')).toBe('true');
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1100);
    expect(calls).toEqual([{ service: 'set_fan_mode', data: { entity_id: K, fan_mode: '3' } }]);
  });

  it('hvac off: the row stays, disabled, nothing pressed, the status line unchanged', async () => {
    const { card } = tile({ entity: N, show_fan_modes: true });
    await settle(card);
    expect(fanButtons(card)).toHaveLength(7);
    expect(fanButtons(card).every((b) => b.disabled && b.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(text($(card, '.sub'))).toBe('Off, 24.0° inside');
  });

  it('a narrow tile shows the chip, which opens the menu and writes', async () => {
    fansWidth = 150;
    const { card, calls } = tile({ show_fan_modes: true, write_delay: 0 });
    await settle(card);
    await settle(card);
    const chip = $(card, '.r2 .fanchip') as HTMLButtonElement;
    expect(text(chip)).toBe('2');
    chip.click();
    await settle(card);
    const rows = $$(card, '[role="menuitemradio"]');
    expect(rows).toHaveLength(7);
    rows[0].click();
    await vi.advanceTimersByTimeAsync(10);
    expect(calls).toEqual([{ service: 'set_fan_mode', data: { entity_id: K, fan_mode: 'auto' } }]);
  });

  it('shows no row for an entity without fan modes, or a water heater, and stays 96 high', async () => {
    const a = tile({ entity: NO_FAN, show_fan_modes: true });
    await settle(a.card);
    expect($(a.card, '.fans')).toBeNull();
    expect($(a.card, '.tile')!.classList.contains('withfans')).toBe(false);
  });

  it('speaks the language: Dutch labels and group', async () => {
    const { card } = tile({ show_fan_modes: true }, undefined, 'nl');
    await settle(card);
    expect($(card, '.fans')!.getAttribute('aria-label')).toBe('Ventilatorstand');
    expect(fanButtons(card)[0].getAttribute('aria-label')).toBe('Ventilator Auto');
    expect(text($(card, '.sub'))).toMatch(/ventilator 2$/);
  });
});

describe('unavailable room (cluster)', () => {
  const unavailable = (card: AnyEl, hass: HomeAssistant) => {
    card.hass = { ...hass, states: { ...hass.states, [K]: { ...hass.states[K], state: 'unavailable' } } };
  };

  it('keeps the last known row, disabled, nothing pressed, in a dimmed inert strip', async () => {
    const { card, hass } = cluster({ show_fan_modes: true });
    await settle(card);
    expect(fanButtons(card)).toHaveLength(7);
    unavailable(card, hass);
    await settle(card);
    expect(fanButtons(card).map((b) => text(b))).toEqual(['Auto', 'Quiet', '1', '2', '3', '4', '5']);
    expect(fanButtons(card).every((b) => b.disabled && b.getAttribute('aria-pressed') === 'false')).toBe(true);
    const strip = $(card, '.strip')!;
    expect(strip.hasAttribute('inert')).toBe(true);
    expect(strip.getAttribute('aria-disabled')).toBe('true');
    expect(strip.getAttribute('style')).toBe('opacity: 0.5');
    expect(text($(card, '.sverb'))).toBe('Unavailable');
  });

  it('comes back enabled with the current mode when the room is available again', async () => {
    const { card, hass } = cluster({ show_fan_modes: true });
    await settle(card);
    unavailable(card, hass);
    await settle(card);
    card.hass = hass;
    await settle(card);
    expect($(card, '.strip')!.hasAttribute('inert')).toBe(false);
    expect($(card, '.strip')!.hasAttribute('style')).toBe(false);
    expect(fanButtons(card).map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'true', 'false', 'false', 'false']);
  });
});

describe('option off', () => {
  it('cluster and tile have no .fans, .hasfans or .withfans, and the strip class is as before', async () => {
    for (const off of [{}, { show_fan_modes: false }]) {
      document.body.innerHTML = '';
      const c = cluster(off);
      await settle(c.card);
      expect($(c.card, '.fans')).toBeNull();
      expect($(c.card, '.hasfans')).toBeNull();
      expect($(c.card, '.strip')!.getAttribute('class')).toBe('strip ');
      expect($(c.card, '.strip')!.hasAttribute('inert')).toBe(false);
      expect(c.card._fan).toBeUndefined();
      const t = tile(off);
      await settle(t.card);
      expect($(t.card, '.fans')).toBeNull();
      expect($(t.card, '.withfans')).toBeNull();
      expect(t.card._fan).toBeUndefined();
    }
  });

  it('observes nothing: no ResizeObserver is made while the option is off, one while it is on', async () => {
    let made = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor() {
          made++;
        }
        observe() {}
        disconnect() {}
      },
    );
    try {
      const a = cluster();
      await settle(a.card);
      const b = tile();
      await settle(b.card);
      expect(made).toBe(0);
      const c = cluster({ show_fan_modes: true });
      await settle(c.card);
      expect(made).toBe(1);
      // Turning the option off stops observing and drops the controller.
      c.card.setConfig({ type: 'custom:liquid-climate-cluster', entities: [K] });
      await settle(c.card);
      expect(c.card._fan).toBeUndefined();
      expect($(c.card, '.fans')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('chip menu', () => {
  it('closes when the row goes away while it is open', async () => {
    fansWidth = 343;
    const { card } = cluster({ show_fan_modes: true });
    await settle(card);
    await settle(card);
    ($(card, '.fanchip') as HTMLButtonElement).click();
    await settle(card);
    expect($$(card, '[role="menuitemradio"]')).toHaveLength(7);
    card.setConfig({ type: 'custom:liquid-climate-cluster', entities: [K] });
    await settle(card);
    expect($$(card, '[role="menuitemradio"]')).toHaveLength(0);
  });

  it('says None, in the label and the text, with no current mode', async () => {
    fansWidth = 343;
    const { card } = cluster({ show_fan_modes: true }, (f) => {
      f.states[K].attributes.fan_mode = undefined;
    });
    await settle(card);
    await settle(card);
    const chip = $(card, '.fanchip') as HTMLButtonElement;
    expect(text(chip)).toBe('None');
    expect(chip.getAttribute('aria-label')).toBe('Fan mode, None');
  });

  it('a constant width gives a constant plan, and the fans cell never sizes its track', async () => {
    fansWidth = 343;
    const { card } = cluster({ show_fan_modes: true });
    for (let i = 0; i < 4; i++) await settle(card);
    expect($$(card, '.fans button.fan')).toHaveLength(1);
    const css = (c: { styles: unknown }) => JSON.stringify(c.styles, (_k, v) => (v && typeof v === 'object' && 'cssText' in v ? v.cssText : v));
    const { LiquidClimateCluster } = await import('../../src/cards/climate-cluster/liquid-climate-cluster');
    const { LiquidClimateTile } = await import('../../src/cards/climate-tile/liquid-climate-tile');
    for (const c of [LiquidClimateCluster, LiquidClimateTile]) expect(css(c)).toMatch(/\.fans \{[^}]*contain: inline-size/);
  });
});
