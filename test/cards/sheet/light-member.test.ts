// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LitElement, html } from 'lit';
import type { HomeAssistant } from '@decibel95/liquid-core';
import '../../../src/cards/sheet';
import { LiquidHomeSheet } from '../../../src/cards/sheet/liquid-home-sheet';
import { lightSheet, openLightSheet } from '../../../src/cards/sheet/open';
import { normalizeConfig } from '../../../src/cards/light/config';
import type { LiquidHomeLightCard } from '../../../src/cards/light/card';
import { fakeHass, ids } from '../light/helpers';
import { settle } from '../tile/helpers';

/**
 * D-1 in the sheet: the real light card of a group hosted by the sheet. A member chip tap switches that member; a long
 * press (or a contextmenu) makes the sheet show the member's card for the same owner, with its own History.
 */

class Owner extends LitElement {
  static override properties = { hass: { attribute: false } };
  hass?: HomeAssistant;
  protected override render() {
    return html`<button class="open">open</button>`;
  }
}
customElements.define('test-member-owner', Owner);

const CEILING = 'light.ceiling_lights';

afterEach(async () => {
  lightSheet()?.close();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function openGroup() {
  const h = fakeHass({ echoMs: null });
  const owner = document.createElement('test-member-owner') as Owner;
  owner.hass = h.hass;
  document.body.append(owner);
  await owner.updateComplete;
  (owner.renderRoot.querySelector('button.open') as HTMLButtonElement).focus();
  openLightSheet(owner, normalizeConfig({ entity: ids.group }));
  await settle();
  const sheet = lightSheet()!;
  await sheet.updateComplete;
  await settle();
  const card = sheet.shadowRoot!.querySelector('liquid-home-light-card') as LiquidHomeLightCard;
  await card.updateComplete;
  return { h, owner, sheet, card };
}

const chip = (card: LiquidHomeLightCard) => card.shadowRoot!.querySelectorAll<HTMLButtonElement>('.chip')[0]!;
const title = (card: LiquidHomeLightCard) => card.shadowRoot!.querySelector('h2')!.textContent;

function ptr(target: HTMLElement, type: string) {
  target.dispatchEvent(new PointerEvent(type, { pointerId: 3, isPrimary: true, pointerType: 'touch', button: 0, clientX: 30, clientY: 30, bubbles: true, composed: true, cancelable: true }));
}

describe('member chips of a group card in the sheet (D-1)', () => {
  it('the hosted card knows it is in the sheet', async () => {
    const { card } = await openGroup();
    expect(card.inSheet).toBe(true);
    expect(title(card)).toBe('Living Room Lights');
  });

  it('a tap switches the member with exactly one call; the sheet keeps the group', async () => {
    const { h, sheet, card } = await openGroup();
    const c = chip(card);
    ptr(c, 'pointerdown');
    ptr(c, 'pointerup');
    c.click();
    await settle(card);
    expect(h.calls).toEqual([{ domain: 'light', service: 'turn_off', data: { entity_id: CEILING } }]);
    expect(sheet.entity).toBe(ids.group);
  });

  it('a hold of 500 ms swaps the sheet to the member: same owner and card, member History, no call', async () => {
    const { h, owner, sheet, card } = await openGroup();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    const reconfigure = vi.spyOn(LiquidHomeSheet.prototype, 'reconfigureFor');
    const c = chip(card);
    ptr(c, 'pointerdown');
    await vi.advanceTimersByTimeAsync(500);
    await card.updateComplete;
    expect(reconfigure).toHaveBeenCalledTimes(1);
    expect(sheet.isOpen).toBe(true);
    expect(sheet.entity).toBe(CEILING);
    expect(sheet.owner).toBe(owner);
    expect(sheet.shadowRoot!.querySelector('liquid-home-light-card')).toBe(card);
    expect(title(card)).toBe('Ceiling Lights');
    // The release: its click lands on the card that now shows the member and switches nothing.
    ptr(c, 'pointerup');
    c.click();
    card.shadowRoot!.querySelector('section')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await vi.advanceTimersByTimeAsync(500);
    expect(h.calls).toEqual([]);
    vi.useRealTimers();
    const push = vi.spyOn(window.history, 'pushState').mockImplementation(() => undefined);
    (sheet.shadowRoot!.querySelector('button.history') as HTMLButtonElement).click();
    await settle();
    expect(push).toHaveBeenCalledWith(expect.anything(), '', `/history?entity_id=${CEILING}`);
  });

  it('a contextmenu swaps to the member once, also when it follows the hold of the same long press', async () => {
    const { h, sheet, card } = await openGroup();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    const reconfigure = vi.spyOn(LiquidHomeSheet.prototype, 'reconfigureFor');
    const c = chip(card);
    ptr(c, 'pointerdown');
    await vi.advanceTimersByTimeAsync(510);
    await card.updateComplete;
    // The chip is gone now: Android's contextmenu goes to what is under the finger, and shows no menu there either.
    const late = new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true });
    card.shadowRoot!.querySelector('section')!.dispatchEvent(late);
    expect(late.defaultPrevented).toBe(true);
    expect(reconfigure).toHaveBeenCalledTimes(1);
    expect(sheet.entity).toBe(CEILING);
    expect(h.calls).toEqual([]);
  });

  it('a contextmenu alone (menu key or right click) swaps to the member once', async () => {
    const { sheet, card } = await openGroup();
    const reconfigure = vi.spyOn(LiquidHomeSheet.prototype, 'reconfigureFor');
    const e = new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true });
    chip(card).dispatchEvent(e);
    await card.updateComplete;
    expect(e.defaultPrevented).toBe(true);
    expect(reconfigure).toHaveBeenCalledTimes(1);
    expect(sheet.entity).toBe(CEILING);
  });

  it('Close after the swap returns focus to the control that opened the group', async () => {
    const { owner, sheet, card } = await openGroup();
    chip(card).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }));
    await card.updateComplete;
    (card.querySelector('button.close') as HTMLButtonElement).click();
    await settle();
    expect(sheet.isOpen).toBe(false);
    expect(owner.shadowRoot!.activeElement).toBe(owner.renderRoot.querySelector('button.open'));
  });

  it('F2: the menu key (or Shift+F10) on a focused chip swaps to the member and puts focus on Close, not the page', async () => {
    const { sheet, card } = await openGroup();
    const c = chip(card);
    c.focus();
    c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }));
    await card.updateComplete;
    await settle(card);
    expect(sheet.entity).toBe(CEILING);
    const close = card.querySelector('button.close') as HTMLButtonElement;
    expect(sheet.shadowRoot!.activeElement).toBe(close);
  });

  it('F2: a swap while focus is elsewhere leaves focus alone', async () => {
    const { owner, sheet, card } = await openGroup();
    const outside = owner.renderRoot.querySelector('button.open') as HTMLButtonElement;
    outside.focus();
    chip(card).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }));
    await settle(card);
    expect(sheet.entity).toBe(CEILING);
    expect(owner.shadowRoot!.activeElement).toBe(outside);
  });
});
