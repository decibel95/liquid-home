// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { LitElement, html } from 'lit';
import type { HomeAssistant } from '@decibel95/liquid-core';
import '../../../src/cards/sheet';
import '../../../src/cards/lock';
import { TAGS } from '../../../src/const';
import { resetSheetHistory, sheetToken } from '../../../src/cards/sheet/history';
import type { LiquidHomeSheet } from '../../../src/cards/sheet/liquid-home-sheet';
import { lightSheet, openLightSheet, reconfigureLightSheet } from '../../../src/cards/sheet/open';
import { lhDevForwardMoreInfo } from '../../../src/cards/sheet/dev-forward';
import { normalizeConfig } from '../../../src/cards/light/config';
import { fakeHass, settle } from '../tile/helpers';
import { defineStubLightCard } from './stub-light-card';
import { FakeHa, FakeHistory, installFakeHistory, tasks } from './fake-history';

defineStubLightCard();

/**
 * 0.6 V9 finding 1 (plan 0.7 2.3.4, D-20): a more-info forwarded from a card hosted in the sheet. HA stamps
 * `opensDialog` on whatever entry is current when its dialog opens and pushes its dialog entry on top; every HA pop of
 * that entry (its close, browser back, the "Show more" history link) lands on the stamped entry. The sheet must have
 * popped its own entry before HA opens, so the stamped entry is the dashboard's, as for a plain more-info.
 *
 * The history starts with an outside page (/blank) under the dashboard, so "one more back leaves the dashboard" is
 * checkable: nothing of ours is left behind.
 */
class Host extends LitElement {
  static override properties = { hass: { attribute: false } };
  hass?: HomeAssistant;
  protected override render() {
    return html`<button class="start">start</button>`;
  }
}
customElements.define('test-forward-host', Host);

const DASH = '/lovelace/0';
const light = (entity = 'light.kitchen_lights') => normalizeConfig({ entity });

async function host() {
  const h = document.createElement('test-forward-host') as Host;
  const hass = fakeHass().hass as unknown as { states: Record<string, unknown> };
  hass.states['lock.front_door'] = { entity_id: 'lock.front_door', state: 'locked', attributes: { friendly_name: 'Front Door' } };
  h.hass = hass as unknown as HomeAssistant;
  document.body.append(h);
  await h.updateComplete;
  return h;
}

async function ready(): Promise<LiquidHomeSheet> {
  await settle();
  const sheet = lightSheet()!;
  await sheet.updateComplete;
  await settle();
  return sheet;
}

/** The card the sheet hosts fires more-info, as a hosted card would (the sheet forwards it to <home-assistant>). */
const forward = (sheet: LiquidHomeSheet, entityId = 'light.kitchen_lights') =>
  sheet.shadowRoot!.querySelector('dialog > .frame')!.firstElementChild!.dispatchEvent(
    new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }),
  );

const markers = (f: FakeHistory) => f.entries.filter((e) => sheetToken(e.state) !== undefined).length;

let fake: FakeHistory;
let ha: FakeHa;
let undo: () => void;

beforeEach(() => {
  resetSheetHistory();
  fake = new FakeHistory('/blank', null);
  fake.pushState({ from: '/lovelace/home' }, '', DASH);
  fake.log = [];
  undo = installFakeHistory(fake);
  ha = new FakeHa(fake);
});

afterEach(async () => {
  lightSheet()?.close();
  await tasks();
  ha.remove();
  undo();
  resetSheetHistory();
  document.body.innerHTML = '';
});

/** Open the sheet over the dashboard and forward a more-info from its card; returns once HA's dialog is open. */
async function openAndForward(entityId?: string): Promise<LiquidHomeSheet> {
  const h = await host();
  openLightSheet(h, light());
  const sheet = await ready();
  expect(fake.index).toBe(2);
  forward(sheet, entityId);
  expect(sheet.isOpen).toBe(false);
  await tasks(6);
  return sheet;
}

describe('a more-info forwarded from the sheet (0.6 V9 finding 1)', () => {
  it('HA opens over a history without our marker: the dashboard entry carries opensDialog, the dialog entry is on top', async () => {
    await openAndForward();
    expect(ha.open).toBe(true);
    expect(ha.opened).toEqual([{ entityId: 'light.kitchen_lights' }]);
    // Our own pop lands first, then HA stamps the dashboard entry and pushes its dialog entry (dropping our old entry).
    expect(fake.log).toEqual(['push same', 'go -1', 'replace same', 'push same']);
    expect(fake.trace()).toBe(`/blank null | ${DASH} {"from":"/lovelace/home","opensDialog":true} | *${DASH} {"dialog":"ha-more-info-dialog"}`);
    expect(markers(fake)).toBe(0);
  });

  it('"Show more" (HA navigate) lands on the history page and stays; back returns to the dashboard; one more back leaves it', async () => {
    await openAndForward();
    await ha.navigate('/history?entity_id=light.kitchen_lights');
    await tasks(10);
    expect(fake.url).toBe('/history?entity_id=light.kitchen_lights');
    expect(fake.trace()).toBe(
      `/blank null | ${DASH} {"from":"/lovelace/home","opensDialog":true} | */history?entity_id=light.kitchen_lights {"from":"${DASH}"}`,
    );
    expect(ha.open).toBe(false);
    // HA's back arrow (history.back() when `from` is set), or the browser's back: one press, the dashboard.
    fake.back();
    await tasks(6);
    expect(fake.url).toBe(DASH);
    expect(fake.index).toBe(1);
    expect(lightSheet()!.isOpen).toBe(false);
    fake.back();
    await tasks(6);
    expect(fake.url).toBe('/blank');
    expect(fake.log.filter((l) => l.startsWith('go'))).toEqual(['go -1', 'go -1', 'go -1', 'go -1']);
  });

  it("HA's own close leaves no extra entry: the dashboard, one more back leaves it", async () => {
    await openAndForward();
    ha.close();
    await tasks(6);
    expect(fake.index).toBe(1);
    expect(fake.url).toBe(DASH);
    expect(markers(fake)).toBe(0);
    fake.back();
    await tasks(6);
    expect(fake.url).toBe('/blank');
  });

  it('browser back closes more-info and stays on the dashboard; one more back leaves it', async () => {
    const sheet = await openAndForward();
    fake.back();
    await tasks(6);
    expect(ha.open).toBe(false);
    expect(fake.index).toBe(1);
    expect(sheet.isOpen).toBe(false);
    // No stale marker left in the session history (the old code left one between the dashboard and HA's entry).
    expect(markers(fake)).toBe(0);
    fake.back();
    await tasks(6);
    expect(fake.url).toBe('/blank');
    expect(fake.log.filter((l) => l.startsWith('go'))).toEqual(['go -1', 'go -1', 'go -1']);
  });

  it('two quick forwards: both reach HA after our pop, in order; one dialog entry, no marker', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    const card = sheet.shadowRoot!.querySelector('dialog > .frame')!.firstElementChild!;
    forward(sheet, 'light.a');
    // The second comes from the same card in the same task (the sheet is already closing).
    card.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: 'light.b' }, bubbles: true, composed: true }));
    expect(ha.opened).toEqual([]);
    await tasks(6);
    expect(ha.opened).toEqual([{ entityId: 'light.a' }, { entityId: 'light.b' }]);
    expect(fake.log).toEqual(['push same', 'go -1', 'replace same', 'push same', 'replace same']);
    expect(fake.length).toBe(3);
    expect(markers(fake)).toBe(0);
    fake.back();
    await tasks(6);
    expect(fake.url).toBe(DASH);
    fake.back();
    await tasks(6);
    expect(fake.url).toBe('/blank');
  });

  it('a forward right after a cross-domain reconfigure (same entry, swapped card) behaves the same', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    reconfigureLightSheet(h, { ...light(), entity: 'lock.front_door' } as never);
    await ready();
    expect(sheet.shadowRoot!.querySelector(TAGS.lock)).not.toBeNull();
    forward(sheet, 'lock.front_door');
    await tasks(6);
    expect(ha.opened).toEqual([{ entityId: 'lock.front_door' }]);
    expect(fake.log).toEqual(['push same', 'go -1', 'replace same', 'push same']);
    expect(markers(fake)).toBe(0);
    await ha.navigate('/history?entity_id=lock.front_door');
    await tasks(10);
    expect(fake.url).toBe('/history?entity_id=lock.front_door');
  });

  it('a forward in the same task as a reconfigure of the same domain behaves the same', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    forward(sheet);
    reconfigureLightSheet(h, light('light.ceiling_lights'));
    await tasks(6);
    expect(sheet.isOpen).toBe(false);
    expect(ha.opened).toEqual([{ entityId: 'light.kitchen_lights' }]);
    expect(fake.log).toEqual(['push same', 'go -1', 'replace same', 'push same']);
    expect(markers(fake)).toBe(0);
  });

  it('hass-notification is still forwarded at once and the sheet stays open (no history step)', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    const seen: unknown[] = [];
    ha.el.addEventListener('hass-notification', (e) => seen.push((e as CustomEvent).detail));
    sheet.shadowRoot!.querySelector('dialog > .frame')!.firstElementChild!.dispatchEvent(
      new CustomEvent('hass-notification', { detail: { message: 'Hi' }, bubbles: true, composed: true }),
    );
    expect(seen).toEqual([{ message: 'Hi' }]);
    expect(sheet.isOpen).toBe(true);
    await tasks();
    expect(fake.log).toEqual(['push same']);
  });

  it('the plain HA more-info over an open sheet (not forwarded) keeps its 0.6 behaviour', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    ha.el.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: 'light.x' }, bubbles: true, composed: true }));
    expect(sheet.isOpen).toBe(true);
    expect((fake.entries[2].state as Record<string, unknown>).opensDialog).toBe(true);
    fake.back();
    await tasks(6);
    expect(fake.index).toBe(2);
    expect(sheet.isOpen).toBe(true);
    fake.back();
    await tasks(6);
    expect(fake.index).toBe(1);
    expect(sheet.isOpen).toBe(false);
  });
});

describe('the dev-only forward hook (LA1)', () => {
  it('fires more-info from the hosted card through the sheet; false (nothing fired) without an open card', async () => {
    expect(lhDevForwardMoreInfo('light.kitchen_lights')).toBe(false);
    const h = await host();
    openLightSheet(h, light());
    await ready();
    expect(lhDevForwardMoreInfo('light.kitchen_lights')).toBe(true);
    await tasks(6);
    expect(ha.opened).toEqual([{ entityId: 'light.kitchen_lights' }]);
    expect(markers(fake)).toBe(0);
    expect(lhDevForwardMoreInfo('light.kitchen_lights')).toBe(false);
  });

  it('is self-contained (runs from its source text alone) and no file under src/ imports it', () => {
    const src = readFileSync(join(__dirname, '../../../src/cards/sheet/dev-forward.ts'), 'utf8');
    expect(src).not.toMatch(/^import /m);
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.ts$/.test(name)) files.push(p);
      }
    };
    walk(join(__dirname, '../../../src'));
    const importers = files.filter((f) => !f.endsWith('dev-forward.ts') && /dev-forward|lhDevForwardMoreInfo/.test(readFileSync(f, 'utf8')));
    expect(importers).toEqual([]);
  });
});
