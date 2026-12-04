// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import '../../../src/cards/sheet';
import '../../../src/cards/room';
import { lightSheet } from '../../../src/cards/sheet/open';
import { TAGS } from '../../../src/const';
import { defineStubLightCard, StubLightCard } from '../sheet/stub-light-card';
import { settle } from '../tile/helpers';
import { $, $$, AREA, makeHass, mountRoom, type AnyEl } from './helpers';

defineStubLightCard();
for (const tag of [TAGS.lock, TAGS.alarm, TAGS.sensor]) if (!customElements.get(tag)) customElements.define(tag, class extends StubLightCard {});

afterEach(() => {
  lightSheet()?.close();
  document.body.innerHTML = '';
});

const st = (id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: id, state, attributes, last_changed: '', last_updated: '', context: {} });

function room() {
  const { hass } = makeHass([], (h) => {
    (h.states as Record<string, unknown>)['lock.front_door'] = st('lock.front_door', 'jammed', { friendly_name: 'Front door' });
    h.entities['lock.front_door'] = { entity_id: 'lock.front_door', platform: 'demo', area_id: AREA } as never;
    h.formatEntityState = ((s: { state: string }) => s.state) as never;
  });
  const raw = { source: 'area', area: AREA, look: { glass: 'dark' } };
  return { hass, raw, c: mountRoom(raw, hass) };
}
const chip = (c: AnyEl) => $$(c, 'button.chip')[0];
const focused = (c: AnyEl) => c.shadowRoot!.activeElement;

describe('room chips and the sheet (BH-D 6, 7)', () => {
  it('a chip takes focus before it opens the sheet, and gets it back on close', async () => {
    const { c } = room();
    await settle(c);
    // A click that does not focus a button (Safari, Firefox on macOS): the chip focuses itself before the sheet opens.
    let focusedBeforeOpen = false;
    chip(c).addEventListener('focus', () => (focusedBeforeOpen = !lightSheet()?.isOpen));
    chip(c).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle(c);
    expect(focusedBeforeOpen).toBe(true);
    expect(lightSheet()!.isOpen).toBe(true);
    lightSheet()!.close();
    await settle(c);
    expect(focused(c)).toBe(chip(c));
  });

  it('a chip that is gone when the sheet closes hands focus to the card, not the page', async () => {
    const { hass, c } = room();
    await settle(c);
    chip(c).click();
    await settle(c);
    expect(lightSheet()!.isOpen).toBe(true);
    c.hass = { ...hass, states: { ...hass.states, 'lock.front_door': st('lock.front_door', 'locked', { friendly_name: 'Front door' }) } } as HomeAssistant;
    await settle(c);
    expect($(c, '.chips')).toBeNull();
    lightSheet()!.close();
    await settle(c);
    expect(focused(c)).toBe($(c, 'section.cluster'));
  });

  it('a chip element that now shows another entity does not take the focus back: the card does (BH-A 7 LOW 3)', async () => {
    const { hass, c } = room();
    (hass.states as Record<string, unknown>)['lock.back_door'] = st('lock.back_door', 'unlocked', { friendly_name: 'Back door' });
    (hass.entities as Record<string, unknown>)['lock.back_door'] = { entity_id: 'lock.back_door', platform: 'demo', area_id: AREA };
    c.hass = { ...hass } as HomeAssistant;
    await settle(c);
    expect($$(c, 'button.chip')).toHaveLength(2);
    expect(chip(c).dataset.entity).toBe('lock.front_door');
    chip(c).click();
    await settle(c);
    expect(lightSheet()!.isOpen).toBe(true);
    // The jammed lock clears: Lit reuses the first chip element for the remaining entity.
    c.hass = { ...hass, states: { ...hass.states, 'lock.front_door': st('lock.front_door', 'locked', { friendly_name: 'Front door' }) } } as HomeAssistant;
    await settle(c);
    expect($$(c, 'button.chip')).toHaveLength(1);
    expect(chip(c).dataset.entity).toBe('lock.back_door');
    lightSheet()!.close();
    await settle(c);
    expect(focused(c)).toBe($(c, 'section.cluster'));
  });

  it('setConfig keeps a sheet opened from a chip open and follows the chip entity with the new look', async () => {
    const { raw, c } = room();
    await settle(c);
    chip(c).click();
    await settle(c);
    const sheet = lightSheet()!;
    expect(sheet.isOpen).toBe(true);
    expect(sheet.entity).toBe('lock.front_door');
    c.setConfig({ type: 'custom:liquid-home-room', ...raw, look: { glass: 'light' } });
    await settle(c);
    expect(sheet.isOpen).toBe(true);
    expect(sheet.entity).toBe('lock.front_door');
    const card = sheet.shadowRoot!.querySelector(TAGS.lock) as StubLightCard;
    expect(card.config!.look.glass).toBe('light');
  });
});
