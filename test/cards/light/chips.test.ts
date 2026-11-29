// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { $, $$, fakeHass, ids } from './helpers';
import type { LiquidHomeLightCard } from '../../../src/cards/light/card';
import { lightSheet } from '../../../src/cards/sheet/open';
import { LiquidHomeSheet } from '../../../src/cards/sheet/liquid-home-sheet';

/**
 * D-1 on a dashboard: a tap on a group's member chip switches that member (one call), a long press of 500 ms (or a
 * contextmenu) opens the member's own card in the sheet and switches nothing.
 */

const CEILING = 'light.ceiling_lights';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
});
afterEach(async () => {
  lightSheet()?.close();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  await vi.runOnlyPendingTimersAsync();
  vi.useRealTimers();
});

const tick = async (ms: number, el?: LiquidHomeLightCard) => {
  await vi.advanceTimersByTimeAsync(ms);
  if (el) await el.updateComplete;
};

/** The first member chip (Ceiling Lights, on at 71 %). */
const chip = (el: LiquidHomeLightCard) => $$(el, '.chip')[0]!;

function ptr(target: HTMLElement, type: string, x = 20, y = 20, extra: PointerEventInit = {}) {
  target.dispatchEvent(new PointerEvent(type, { pointerId: 7, isPrimary: true, pointerType: 'touch', button: 0, clientX: x, clientY: y, bubbles: true, composed: true, cancelable: true, ...extra }));
}

function menu(target: HTMLElement): MouseEvent {
  const e = new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(e);
  return e;
}

async function group() {
  const h = fakeHass({ echoMs: null });
  const el = await h.mount(ids.group);
  return { h, el };
}

describe('group member chips (D-1, dashboard)', () => {
  it('a chip says whether the member is on and that a long press opens it; the visible chip is unchanged', async () => {
    const { el } = await group();
    const c = chip(el);
    expect(c.getAttribute('aria-pressed')).toBe('true');
    expect(c.getAttribute('aria-label')).toBe('Ceiling Lights: 71%');
    const hint = $(el, `#${c.getAttribute('aria-describedby')}`)!;
    expect(hint.hidden).toBe(true);
    expect(hint.textContent).toBe('Long press to open the light');
    expect(c.querySelector('.k')!.textContent).toBe('Ceiling Lights');
  });

  it('a tap switches that member: exactly one call, and the sheet stays closed', async () => {
    const { h, el } = await group();
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(120, el);
    ptr(c, 'pointerup');
    c.click();
    await tick(0, el);
    expect(h.calls).toEqual([{ domain: 'light', service: 'turn_off', data: { entity_id: CEILING } }]);
    await tick(1000, el);
    expect(h.calls).toHaveLength(1);
    expect(lightSheet()?.isOpen ?? false).toBe(false);
  });

  it('a second tap before Home Assistant answers switches the member back on', async () => {
    const { h, el } = await group();
    chip(el).click();
    await tick(0, el);
    expect(chip(el).getAttribute('aria-pressed')).toBe('false');
    chip(el).click();
    await tick(400, el);
    expect(h.calls.map((c) => `${c.service} ${c.data.entity_id}`)).toEqual([`turn_off ${CEILING}`, `turn_on ${CEILING}`]);
  });

  it('a hold of 500 ms opens the member in the sheet and the click of the release switches nothing', async () => {
    const { h, el } = await group();
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(499, el);
    expect(lightSheet()?.isOpen ?? false).toBe(false);
    await tick(1, el);
    const sheet = lightSheet()!;
    expect(sheet.isOpen).toBe(true);
    expect(sheet.entity).toBe(CEILING);
    expect(sheet.owner).toBe(el);
    ptr(c, 'pointerup');
    c.click();
    await tick(500, el);
    expect(h.calls).toEqual([]);
  });

  it('moving more than 10 px before the hold fires is neither a hold nor a tap', async () => {
    const { h, el } = await group();
    const c = chip(el);
    ptr(c, 'pointerdown', 20, 20);
    ptr(c, 'pointermove', 20, 31);
    await tick(800, el);
    ptr(c, 'pointerup', 20, 31);
    c.click();
    await tick(0, el);
    expect(lightSheet()?.isOpen ?? false).toBe(false);
    expect(h.calls).toEqual([]);
  });

  it('moving within 10 px keeps the hold', async () => {
    const { el } = await group();
    const c = chip(el);
    ptr(c, 'pointerdown', 20, 20);
    ptr(c, 'pointermove', 26, 27);
    await tick(500, el);
    expect(lightSheet()?.entity).toBe(CEILING);
  });

  it('a pointercancel (the page scrolls) ends the hold: nothing opens, nothing is sent', async () => {
    const { h, el } = await group();
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(200, el);
    ptr(c, 'pointercancel');
    await tick(800, el);
    expect(lightSheet()?.isOpen ?? false).toBe(false);
    expect(h.calls).toEqual([]);
  });

  it('a contextmenu (right click, menu key) opens the member once and shows no menu', async () => {
    const { h, el } = await group();
    const open = vi.spyOn(LiquidHomeSheet.prototype, 'openFor');
    const e = menu(chip(el));
    await tick(0, el);
    expect(e.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    expect(lightSheet()?.entity).toBe(CEILING);
    expect(h.calls).toEqual([]);
  });

  it('a hold followed by the contextmenu of the same long press opens once', async () => {
    const { h, el } = await group();
    const open = vi.spyOn(LiquidHomeSheet.prototype, 'openFor');
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(520, el);
    const e = menu(c);
    await tick(100, el);
    ptr(c, 'pointerup');
    expect(e.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    expect(h.calls).toEqual([]);
  });

  it('a contextmenu before the hold fires (Android) opens once; the hold timer does not open again', async () => {
    const { el } = await group();
    const open = vi.spyOn(LiquidHomeSheet.prototype, 'openFor');
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(400, el);
    menu(c);
    await tick(400, el);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('Enter switches the member, also right after a touch long press that sent no click', async () => {
    const { h, el } = await group();
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(500, el);
    ptr(c, 'pointerup');
    lightSheet()!.close();
    // The button's native Enter: keydown, then the click it activates.
    c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    c.click();
    await tick(0, el);
    expect(h.calls).toEqual([{ domain: 'light', service: 'turn_off', data: { entity_id: CEILING } }]);
  });

  it('an unavailable member: a tap sends nothing, a long press still opens its card', async () => {
    const { h, el } = await group();
    h.set(CEILING, 'unavailable');
    await el.updateComplete;
    const c = chip(el);
    expect(c.getAttribute('aria-pressed')).toBe('false');
    c.click();
    await tick(0, el);
    expect(h.calls).toEqual([]);
    ptr(c, 'pointerdown');
    await tick(500, el);
    expect(lightSheet()?.entity).toBe(CEILING);
  });

  // ---- Review fixes (0.4.1) ----

  /** The power button of the card the sheet now shows (what a release click may hit-test into). */
  const sheetPower = () => lightSheet()!.shadowRoot!.querySelector('liquid-home-light-card')!.shadowRoot!.querySelector('button.power') as HTMLButtonElement;

  it('F1: the click of a hold release is swallowed wherever it lands, also in the sheet that just opened', async () => {
    const { h, el } = await group();
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(500, el);
    ptr(c, 'pointerup');
    sheetPower().click();
    await tick(0, el);
    expect(h.calls).toEqual([]);
    expect(lightSheet()!.isOpen).toBe(true);
  });

  it('F1: the swallow ends 400 ms after that pointer lifts, and at the next pointerdown', async () => {
    const { h, el } = await group();
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(500, el);
    ptr(c, 'pointerup');
    await tick(401, el);
    sheetPower().click();
    await tick(0, el);
    expect(h.calls).toEqual([{ domain: 'light', service: 'turn_off', data: { entity_id: CEILING } }]);
    lightSheet()!.close();
    h.calls.length = 0;
    ptr(c, 'pointerdown');
    await tick(500, el);
    ptr(c, 'pointerup');
    lightSheet()!.close();
    // A new gesture starts: its click is a tap again.
    ptr(c, 'pointerdown', 20, 20, { pointerId: 8 });
    ptr(c, 'pointerup', 20, 20, { pointerId: 8 });
    c.click();
    await tick(0, el);
    expect(h.calls).toHaveLength(1);
  });

  it('F5: a contextmenu before the hold fires (Android, ~400 ms) guards the release the same way', async () => {
    const { h, el } = await group();
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(400, el);
    menu(c);
    await tick(0, el);
    ptr(c, 'pointerup');
    sheetPower().click();
    await tick(500, el);
    expect(h.calls).toEqual([]);
  });

  it('F6: a late contextmenu is stopped for the guard\'s whole life; one after a pointerdown or keydown opens again', async () => {
    const { el } = await group();
    const open = vi.spyOn(LiquidHomeSheet.prototype, 'openFor');
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(500, el);
    const late = menu(document.body);
    expect(late.defaultPrevented).toBe(true);
    ptr(c, 'pointerup');
    await tick(50, el);
    const afterUp = menu(document.body);
    expect(afterUp.defaultPrevented).toBe(true);
    lightSheet()!.close();
    ptr(c, 'pointerdown');
    menu(chip(el));
    await tick(0, el);
    expect(open).toHaveBeenCalledTimes(2);
    lightSheet()!.close();
    ptr(c, 'pointerup');
    await tick(500, el);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, composed: true }));
    menu(chip(el));
    await tick(0, el);
    expect(open).toHaveBeenCalledTimes(3);
  });

  it('a hold opens, pointerup, a contextmenu 50 ms later is prevented and opens nothing', async () => {
    const { el } = await group();
    const open = vi.spyOn(LiquidHomeSheet.prototype, 'openFor');
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(500, el);
    expect(open).toHaveBeenCalledTimes(1);
    ptr(c, 'pointerup');
    await tick(50, el);
    const late = menu(c);
    await tick(0, el);
    expect(late.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('F13: no guard is left behind when the card leaves the page', async () => {
    const { el } = await group();
    const c = chip(el);
    ptr(c, 'pointerdown');
    await tick(500, el);
    document.body.removeChild(el);
    const seen = vi.fn();
    document.body.addEventListener('click', seen);
    document.body.click();
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('F4: each member keeps its own sent value: tap A, tap B, tap A before Home Assistant answers', async () => {
    const { h, el } = await group();
    const [a, b] = $$(el, '.chip');
    a!.click();
    await tick(0, el);
    b!.click();
    await tick(0, el);
    $$(el, '.chip')[0]!.click();
    await tick(400, el);
    expect(h.calls.map((c) => `${c.service} ${c.data.entity_id}`)).toEqual([`turn_off ${CEILING}`, 'turn_off light.living_room_rgbww_lights', `turn_on ${CEILING}`]);
  });

  it('F7: a running hold ends when the card gets another entity, or when that member leaves the group', async () => {
    const { h, el } = await group();
    ptr(chip(el), 'pointerdown');
    await tick(200, el);
    el.setConfig({ type: 'custom:liquid-home-light-card', entity: CEILING });
    await tick(600, el);
    expect(lightSheet()?.isOpen ?? false).toBe(false);

    const g = await h.mount(ids.group);
    ptr(chip(g), 'pointerdown');
    await tick(200, g);
    h.set(ids.group, 'on', { entity_id: ['light.living_room_rgbww_lights', 'light.entrance_color_white_lights'] });
    await tick(600, g);
    expect(lightSheet()?.isOpen ?? false).toBe(false);
  });

  it("F9: the member's card gets the group card's write_hold", async () => {
    const h = fakeHass({ echoMs: null });
    const el = await h.mount(ids.group, { write_hold: 30 });
    ptr(chip(el), 'pointerdown');
    await tick(500, el);
    const hosted = lightSheet()!.shadowRoot!.querySelector('liquid-home-light-card') as unknown as { _config: { entity: string; write_hold: number } };
    expect(hosted._config).toMatchObject({ entity: CEILING, write_hold: 30 });
  });
});
