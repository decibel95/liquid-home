// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../src/cards/tile';
import { lightSheet } from '../../../src/cards/sheet/open';
import { LiquidHomeTile } from '../../../src/cards/tile/liquid-home-tile';
import { $, settle, text, type AnyEl } from './helpers';
import { boardHass, type BoardHass, type BoardKey } from './board06';
import { defineStubLightCard } from '../sheet/stub-light-card';

defineStubLightCard();

/** Bug hunt findings of the tile (BH-C 4 to 10, BH-D 3, 4 and E4), Liquid Home 0.6 FX-H3. */

function mount(key: BoardKey | string, cfg: Record<string, unknown> = {}, bh: BoardHass = boardHass()) {
  const tile = document.createElement('liquid-home-tile') as AnyEl;
  tile.setConfig({ type: 'custom:liquid-home-tile', entity: key in bh.ids ? bh.ids[key as BoardKey] : key, ...cfg });
  tile.hass = bh.hass;
  document.body.append(tile);
  return { tile, bh };
}
const sub = (t: AnyEl) => text($(t, '.sub'));
const light = (bh: BoardHass) => bh.calls.filter((c) => c.domain === 'light');

afterEach(() => {
  lightSheet()?.close();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const PERFORM = { tap_action: { action: 'perform-action', perform_action: 'light.turn_on', target: { entity_id: 'light.x' } } };

describe('the Command failed line (BH-C 7, BH-D 3)', () => {
  it('a successful retry that changes no entity state clears the line at once', async () => {
    vi.useFakeTimers();
    let fail = true;
    const { tile } = mount('swon', PERFORM, boardHass({ fail: () => fail }));
    await settle(tile);
    $(tile, '.body')!.click();
    await vi.advanceTimersByTimeAsync(10);
    await settle(tile);
    expect(sub(tile)).toBe('Command failed');
    fail = false;
    $(tile, '.body')!.click();
    await vi.advanceTimersByTimeAsync(10);
    await settle(tile);
    expect(sub(tile)).toBe('On');
  });

  it('the line of a missing entity goes after 6 s, and the timer ends with the tile', async () => {
    vi.useFakeTimers();
    const { tile } = mount('switch.missing', PERFORM, boardHass({ fail: () => true }));
    await settle(tile);
    $(tile, '.body')!.click();
    await vi.advanceTimersByTimeAsync(10);
    await settle(tile);
    expect(sub(tile)).toBe('Command failed');
    await vi.advanceTimersByTimeAsync(5900);
    await settle(tile);
    expect(sub(tile)).toBe('Command failed');
    await vi.advanceTimersByTimeAsync(200);
    await settle(tile);
    expect(sub(tile)).not.toBe('Command failed');
    // A new failure arms the timer again; leaving the page clears it.
    $(tile, '.body')!.click();
    await vi.advanceTimersByTimeAsync(10);
    tile.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('slider key state (BH-C 4, 5)', () => {
  it('an entity change in setConfig drops a key burst waiting for its write (no write to the new entity)', async () => {
    vi.useFakeTimers();
    const { tile, bh } = mount('lamp', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const cb = (tile as LiquidHomeTile).slider.callbacks;
    cb.onStart!('key');
    cb.onPreview!(40, 'key');
    cb.onEnd!(40, 'key');
    tile.setConfig({ type: 'custom:liquid-home-tile', entity: bh.ids.ct, size: 'compact', controls: 'slider' });
    await vi.advanceTimersByTimeAsync(600);
    expect(light(bh)).toHaveLength(0);
  });

  it('an entity change gives the cover writer its own schedule back', async () => {
    const { tile, bh } = mount('cov', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const t = tile as unknown as { _coverSchedule?: unknown };
    (tile as LiquidHomeTile).slider.callbacks.onStart!('pointer');
    expect(t._coverSchedule).toBeDefined();
    tile.setConfig({ type: 'custom:liquid-home-tile', entity: bh.ids.covc, size: 'compact', controls: 'slider' });
    expect(t._coverSchedule).toBeUndefined();
  });

  it('a pointer press ends a key burst still waiting: its value is not written mid-drag', async () => {
    vi.useFakeTimers();
    const { tile, bh } = mount('lamp', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const cb = (tile as LiquidHomeTile).slider.callbacks;
    cb.onStart!('key');
    cb.onPreview!(40, 'key');
    cb.onEnd!(40, 'key');
    cb.onStart!('pointer');
    await vi.advanceTimersByTimeAsync(600);
    expect(light(bh)).toHaveLength(0);
  });
});

describe('thin media tile (GD6, BH-C 6)', () => {
  it('shows the volume while dragging only, then its media subline again', async () => {
    const { tile } = mount('med', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const idle = sub(tile);
    expect(idle).not.toMatch(/%/);
    const slider = (tile as LiquidHomeTile).slider;
    slider.dragging = true;
    slider.preview = 35;
    tile.requestUpdate();
    await settle(tile);
    expect(sub(tile)).toBe('35%');
    slider.dragging = false;
    slider.preview = undefined;
    tile.requestUpdate();
    await settle(tile);
    expect(sub(tile)).toBe(idle);
  });
});

describe('forced sparkline without the icon (BH-C 8)', () => {
  it('icon_type none gives the slot and its gap back to the text column', async () => {
    const withIcon = mount('spk', { size: 'compact', show_sparkline: true }).tile as LiquidHomeTile;
    const none = mount('spk', { size: 'compact', show_sparkline: true, icon_type: 'none' }).tile as LiquidHomeTile;
    expect(withIcon.forcedSparkShows(206, 100)).toBe(false);
    expect(none.forcedSparkShows(206, 100)).toBe(true);
    expect(none.forcedSparkShows(206, 120)).toBe(false);
  });
});

describe('the value without a state line (BH-C 9)', () => {
  it('stays in the accessible name as sr-only text when neither info line is the state', async () => {
    const { tile } = mount('lamp', { size: 'compact', primary_info: 'name', secondary_info: 'last-updated' });
    (tile as unknown as { _width: number })._width = 280;
    await settle(tile);
    expect(text($(tile, 'button.body'))).toContain('71%');
    expect($(tile, 'button.body .sr')).not.toBeNull();
    const plain = mount('lamp', { size: 'compact' }).tile;
    (plain as unknown as { _width: number })._width = 280;
    await settle(plain);
    expect($(plain, 'button.body .sr')).toBeNull();
    expect(text($(plain, 'button.body'))).toBe('Kitchen Lights On, 71%');
  });
});

describe('default tile steps below the fit width (BH-C 10, BH-F 3)', () => {
  it('a 148 px default tile has no steps row and centres its head; from the fit width the steps are back', async () => {
    const { tile } = mount('lamp');
    (tile as unknown as { _width: number })._width = 148;
    await settle(tile);
    expect($(tile, '.steps')).toBeNull();
    expect($(tile, '.r2')).toBeNull();
    expect($(tile, 'article')!.classList.contains('single')).toBe(true);
    (tile as unknown as { _width: number })._width = 173;
    await settle(tile);
    expect($(tile, '.steps')).toBeNull();
    (tile as unknown as { _width: number })._width = 174;
    await settle(tile);
    expect($(tile, '.steps')).not.toBeNull();
    expect($(tile, 'article')!.classList.contains('single')).toBe(false);
  });
});

describe('script icon (BH-D 4) and HA icon words (E4)', () => {
  it('a script icon has no aria-pressed; a switch keeps it', async () => {
    const scr = mount('scr').tile;
    await settle(scr);
    expect($(scr, 'button.power')!.hasAttribute('aria-pressed')).toBe(false);
    expect($(scr, 'button.power')!.getAttribute('aria-label')).toBe('Stop Goodnight');
    const sw = mount('swon').tile;
    await settle(sw);
    expect($(sw, 'button.power')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('HA words first when localize returns them, ours otherwise; scripts keep ours', async () => {
    const bh = boardHass();
    const words: Record<string, string> = { 'ui.card.tile.icon_toggle': 'HA toggle {name}', 'ui.card.tile.icon_press': 'HA press {name}', 'ui.card.tile.icon_activate': 'HA activate {name}' };
    (bh.hass as unknown as { localize: unknown }).localize = (k: string, v?: { name: string }) => (words[k] ? words[k].replace('{name}', v?.name ?? '') : '');
    const label = async (key: BoardKey) => {
      const { tile } = mount(key, {}, bh);
      await settle(tile);
      return $(tile, 'button.power')!.getAttribute('aria-label');
    };
    expect(await label('swon')).toBe('HA toggle Decorative Lights');
    expect(await label('btn')).toBe('HA press Push');
    expect(await label('scn')).toBe('HA activate Evening');
    expect(await label('scr')).toBe('Stop Goodnight');
    const plain = boardHass();
    const { tile } = mount('swon', {}, plain);
    await settle(tile);
    expect($(tile, 'button.power')!.getAttribute('aria-label')).toBe('Toggle Decorative Lights');
    // A localize that leaves the placeholder in (no object form) counts as no word.
    (plain.hass as unknown as { localize: unknown }).localize = () => 'Toggle {name}';
    tile.hass = { ...plain.hass };
    await settle(tile);
    expect($(tile, 'button.power')!.getAttribute('aria-label')).toBe('Toggle Decorative Lights');
  });
});
