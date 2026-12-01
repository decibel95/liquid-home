// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LitElement, html } from 'lit';
import type { HomeAssistant } from '@decibel95/liquid-core';
import '../../../src/cards/sheet';
import { lightSheet, openEntitySheet, reconfigureLightSheet } from '../../../src/cards/sheet/open';
import { sheetCardTag } from '../../../src/cards/sheet/liquid-home-sheet';
import { TAGS } from '../../../src/const';
import { settle } from '../tile/helpers';
import { defineStubLightCard } from './stub-light-card';
import '../../../src/cards/sensor';

defineStubLightCard();

type HostedSensor = HTMLElement & { updateComplete: Promise<unknown>; inSheet?: boolean; _config?: Record<string, unknown> };

class TestHost extends LitElement {
  static override properties = { hass: { attribute: false } };
  hass?: HomeAssistant;
  protected override render() {
    return html`<button class="open">open</button>`;
  }
}
customElements.define('test-sensor-sheet-host', TestHost);

const RAMP = 'sensor.lh_fixture_ramp';
const DOOR = 'binary_sensor.lh_fixture_door';
const LIGHT = 'light.kitchen_lights';

const st = (id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: id, state, attributes, last_changed: '', last_updated: '', context: {} });

function hass(): HomeAssistant {
  return {
    states: {
      [RAMP]: st(RAMP, '21.5', { friendly_name: 'Ramp', unit_of_measurement: 'C', device_class: 'temperature' }),
      [DOOR]: st(DOOR, 'on', { friendly_name: 'Door', device_class: 'door' }),
      [LIGHT]: st(LIGHT, 'on', { friendly_name: 'Lights' }),
    },
    entities: {},
    devices: {},
    areas: {},
    config: { unit_system: { temperature: 'C' } },
    language: 'en',
    locale: { language: 'en', number_format: 'language' },
    themes: { darkMode: true },
    callService: async () => undefined,
  } as unknown as HomeAssistant;
}

async function open(entity: string, extra: Record<string, unknown> = {}) {
  const h = document.createElement('test-sensor-sheet-host') as TestHost;
  h.hass = hass();
  document.body.append(h);
  await h.updateComplete;
  (h.renderRoot.querySelector('button.open') as HTMLButtonElement).focus();
  openEntitySheet(h, { type: 'custom:x', entity, ...extra });
  await settle();
  const sheet = lightSheet()!;
  await sheet.updateComplete;
  await settle();
  return { h, sheet };
}

const btn = (sheet: HTMLElement, cls: string) => sheet.shadowRoot!.querySelector(`button.${cls}`) as HTMLButtonElement | null;
const actions = (sheet: HTMLElement) => [...sheet.shadowRoot!.querySelectorAll('button[slot="header-action"]')].map((b) => b.className);

afterEach(() => {
  lightSheet()?.close();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('sensor in the sheet (plan 2.10)', () => {
  it('maps sensor and binary_sensor to the sensor card', () => {
    expect(sheetCardTag(RAMP)).toBe(TAGS.sensor);
    expect(sheetCardTag(DOOR)).toBe(TAGS.sensor);
  });

  it('hosts the sensor card with inSheet, History and Close, and hands it the tile options', async () => {
    const thresholds = [{ above: 30, colour: 'alert' }];
    const { sheet } = await open(RAMP, { thresholds, hours_to_show: 48 });
    const card = sheet.shadowRoot!.querySelector(TAGS.sensor) as HostedSensor;
    expect(card).not.toBeNull();
    await card.updateComplete;
    expect(card.inSheet).toBe(true);
    expect(card.shadowRoot!.querySelector('button.history')).toBeNull();
    expect(card.constructor).toBe(customElements.get('liquid-home-sensor-card'));
    expect(card._config!.historyEntityId).toBe(RAMP);
    expect(card._config!.thresholds).toEqual(thresholds);
    expect(card._config!.hours_to_show).toBe(48);
    expect(actions(sheet)).toEqual(['history', 'close']);

    const outside = document.createElement(TAGS.sensor) as HostedSensor & HTMLElement & { setConfig(c: Record<string, unknown>): void; hass?: HomeAssistant };
    outside.setConfig({ type: 'custom:x', entity: RAMP });
    outside.hass = hass();
    document.body.append(outside);
    await outside.updateComplete;
    expect(outside.inSheet).toBeFalsy();
    expect(outside.shadowRoot!.querySelector('button.history')).not.toBeNull();
  });

  it('a binary sensor opens the sensor card too', async () => {
    const { sheet } = await open(DOOR);
    expect(sheet.shadowRoot!.querySelector(TAGS.sensor)).not.toBeNull();
    expect(actions(sheet)).toEqual(['history', 'close']);
  });

  it('History closes the sheet, then pushes /history and fires location-changed, in that order', async () => {
    const { sheet } = await open(RAMP);
    const log: string[] = [];
    vi.spyOn(window.history, 'pushState').mockImplementation((_d, _t, u) => void log.push(`push ${u}:open=${sheet.isOpen}`));
    const onLoc = () => log.push('location-changed');
    window.addEventListener('location-changed', onLoc);
    btn(sheet, 'history')!.click();
    await settle();
    window.removeEventListener('location-changed', onLoc);
    expect(log).toEqual([`push /history?entity_id=${RAMP}:open=false`, 'location-changed']);
  });

  it('light to sensor reopens with the sensor card for the same owner (D-15)', async () => {
    const { h, sheet } = await open(LIGHT);
    expect(sheet.shadowRoot!.querySelector(TAGS.light)).not.toBeNull();
    reconfigureLightSheet(h, { type: 'custom:x', entity: RAMP } as never);
    await settle();
    await sheet.updateComplete;
    await settle();
    expect(sheet.isOpen).toBe(true);
    expect(sheet.owner).toBe(h);
    expect(sheet.shadowRoot!.querySelector(TAGS.light)).toBeNull();
    const card = sheet.shadowRoot!.querySelector(TAGS.sensor) as HostedSensor;
    expect(card._config!.entity).toBe(RAMP);
    expect(actions(sheet)).toEqual(['history', 'close']);
  });
});
