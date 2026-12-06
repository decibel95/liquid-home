// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { LitElement, html } from 'lit';
import type { HomeAssistant } from '@decibel95/liquid-core';
import '../../../src/cards/sheet';
import { lightSheet, openEntitySheet } from '../../../src/cards/sheet/open';
import { TAGS } from '../../../src/const';
import { settle } from '../tile/helpers';
import { defineStubLightCard, StubLightCard } from './stub-light-card';
import { FakeHistory, installFakeHistory, tasks } from './fake-history';
import { resetSheetHistory } from '../../../src/cards/sheet/history';

defineStubLightCard();

class Host extends LitElement {
  static override properties = { hass: { attribute: false } };
  hass?: HomeAssistant;
  protected override render() {
    return html`<button>open</button>`;
  }
}
customElements.define('test-fx3-host', Host);

afterEach(() => {
  lightSheet()?.close();
  document.body.innerHTML = '';
});

const hass = { states: { 'light.a': { entity_id: 'light.a', state: 'on', attributes: {}, last_changed: '', last_updated: '', context: {} } }, entities: {}, devices: {}, areas: {}, config: {}, language: 'en', locale: { language: 'en' }, themes: { darkMode: true } } as unknown as HomeAssistant;

async function open() {
  const ha = document.createElement('home-assistant');
  const seen: { type: string; detail: unknown; sheetOpen: boolean }[] = [];
  for (const type of ['hass-more-info', 'hass-notification']) ha.addEventListener(type, (e) => seen.push({ type, detail: (e as CustomEvent).detail, sheetOpen: lightSheet()!.isOpen }));
  document.body.append(ha);
  const host = document.createElement('test-fx3-host') as Host;
  host.hass = hass;
  document.body.append(host);
  await host.updateComplete;
  openEntitySheet(host, { type: 'custom:x', entity: 'light.a' });
  await settle();
  const sheet = lightSheet()!;
  await sheet.updateComplete;
  const card = sheet.shadowRoot!.querySelector(TAGS.light) as StubLightCard;
  return { ha, sheet, card, seen };
}

describe('events of a hosted card reach Home Assistant (BH-D 1)', () => {
  it('hass-notification is forwarded to <home-assistant> with its detail, the sheet stays open', async () => {
    const { sheet, card, seen } = await open();
    const outside: string[] = [];
    document.body.addEventListener('hass-notification', () => outside.push('body'));
    card.dispatchEvent(new CustomEvent('hass-notification', { detail: { message: 'Hi' }, bubbles: true, composed: true }));
    expect(seen).toEqual([{ type: 'hass-notification', detail: { message: 'Hi' }, sheetOpen: true }]);
    // The original is stopped: the body listener sees the forwarded copy only (it bubbles from <home-assistant>).
    expect(outside).toHaveLength(1);
    expect(sheet.isOpen).toBe(true);
  });

  it("hass-more-info closes the sheet first, then reaches <home-assistant> once the sheet's history entry is popped", async () => {
    resetSheetHistory();
    const fake = new FakeHistory();
    const undo = installFakeHistory(fake);
    try {
      const { sheet, card, seen } = await open();
      card.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: 'light.a' }, bubbles: true, composed: true }));
      expect(sheet.isOpen).toBe(false);
      expect(seen).toEqual([]);
      await tasks();
      expect(fake.log).toEqual(['push same', 'go -1']);
      expect(seen).toEqual([{ type: 'hass-more-info', detail: { entityId: 'light.a' }, sheetOpen: false }]);
    } finally {
      undo();
      resetSheetHistory();
    }
  });

  it('without a <home-assistant> the event is left alone', async () => {
    const { ha, card } = await open();
    ha.remove();
    let reached = false;
    document.body.addEventListener('hass-more-info', () => (reached = true));
    card.dispatchEvent(new CustomEvent('hass-more-info', { detail: {}, bubbles: true, composed: true }));
    expect(reached).toBe(true);
  });
});
