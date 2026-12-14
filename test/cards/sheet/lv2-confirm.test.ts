// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LitElement, html } from 'lit';
import type { ConfirmOptions, HomeAssistant } from '@decibel95/liquid-core';
import '../../../src/cards/sheet';
import '../../../src/cards/lock';
import '../../../src/cards/alarm';
import { TAGS } from '../../../src/const';
import { resetSheetHistory, SHEET_STATE_KEY, sheetToken } from '../../../src/cards/sheet/history';
import { sheetCardTag, type LiquidHomeSheet } from '../../../src/cards/sheet/liquid-home-sheet';
import { closeLightSheet, confirmInSheet, lightSheet, openEntitySheet, openLightSheet, reconfigureLightSheet } from '../../../src/cards/sheet/open';
import { normalizeConfig } from '../../../src/cards/light/config';
import { fakeHass, settle } from '../tile/helpers';
import { defineStubLightCard } from './stub-light-card';
import { FakeHistory, installFakeHistory, tasks } from './fake-history';

defineStubLightCard();

class LvHost extends LitElement {
  static override properties = { hass: { attribute: false } };
  hass?: HomeAssistant;
  protected override render() {
    return html`<button class="start">start</button>`;
  }
}
customElements.define('test-lv2-host', LvHost);

const words: ConfirmOptions = { title: 'Are you sure?', text: 'Unlock the front door?', confirmText: 'OK', dismissText: 'Cancel', closeLabel: 'Close' };

function hassWithSecurity(): HomeAssistant {
  const fh = fakeHass();
  const hass = fh.hass as unknown as { states: Record<string, unknown> };
  hass.states['lock.front_door'] = { entity_id: 'lock.front_door', state: 'locked', attributes: { friendly_name: 'Front Door' } };
  hass.states['alarm_control_panel.home'] = { entity_id: 'alarm_control_panel.home', state: 'disarmed', attributes: { friendly_name: 'Home Alarm' } };
  hass.states['switch.kettle'] = { entity_id: 'switch.kettle', state: 'off', attributes: { friendly_name: 'Kettle' } };
  return fh.hass;
}

async function host() {
  const h = document.createElement('test-lv2-host') as LvHost;
  h.hass = hassWithSecurity();
  document.body.append(h);
  await h.updateComplete;
  return h;
}

const start = (h: LvHost) => h.renderRoot.querySelector('button.start') as HTMLButtonElement;
const light = (entity = 'light.kitchen_lights') => normalizeConfig({ entity });

async function ready(): Promise<LiquidHomeSheet> {
  await settle();
  const sheet = lightSheet()!;
  await sheet.updateComplete;
  await settle();
  return sheet;
}

const panel = (sheet: LiquidHomeSheet) => sheet.shadowRoot!.querySelector('div.confirm')?.shadowRoot?.querySelector('.lc-confirm') as HTMLElement | null;
const deepActive = (): Element | null => {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
};

let fake: FakeHistory;
let undo: () => void;

beforeEach(() => {
  resetSheetHistory();
  fake = new FakeHistory('/lovelace/0', { from: '/lovelace/home' });
  undo = installFakeHistory(fake);
});

afterEach(async () => {
  lightSheet()?.close();
  await tasks();
  undo();
  resetSheetHistory();
  document.body.innerHTML = '';
});

describe('sheet routing (D-13)', () => {
  it('hosts the lock and alarm cards by tag; every other card domain as before', () => {
    expect(sheetCardTag('lock.front_door')).toBe(TAGS.lock);
    expect(sheetCardTag('alarm_control_panel.home')).toBe(TAGS.alarm);
    expect(sheetCardTag('light.a')).toBe(TAGS.light);
    expect(sheetCardTag('cover.a')).toBe(TAGS.cover);
    expect(sheetCardTag('fan.a')).toBe(TAGS.fan);
    expect(sheetCardTag('media_player.a')).toBe(TAGS.media);
    expect(sheetCardTag('sensor.a')).toBe(TAGS.sensor);
    expect(sheetCardTag('binary_sensor.a')).toBe(TAGS.sensor);
    // The climate dial hosts a climate, a water heater and a humidifier (Liquid Home 0.8).
    for (const d of ['climate', 'water_heater', 'humidifier']) expect(sheetCardTag(`${d}.a`), d).toBe(TAGS.climateDial);
  });

  it('no domain falls to the light card any more: the toggle domains have no Liquid card', () => {
    for (const d of ['switch', 'input_boolean', 'automation', 'script', 'scene', 'button', 'input_button', 'vacuum', 'toString', 'constructor']) {
      expect(sheetCardTag(`${d}.x`), d).toBeUndefined();
    }
  });

  it('a lock and an alarm open their Liquid card in the sheet', async () => {
    const h = await host();
    openEntitySheet(h, { type: `custom:${TAGS.lock}`, entity: 'lock.front_door' });
    let sheet = await ready();
    expect(sheet.shadowRoot!.querySelector(TAGS.lock)).not.toBeNull();
    expect(sheet.entity).toBe('lock.front_door');
    sheet.close();
    await tasks();
    openEntitySheet(h, { type: `custom:${TAGS.alarm}`, entity: 'alarm_control_panel.home' });
    sheet = await ready();
    expect(sheet.shadowRoot!.querySelector(TAGS.alarm)).not.toBeNull();
    expect(sheet.shadowRoot!.querySelector(TAGS.light)).toBeNull();
  });

  it('sheet on a toggle domain fires HA more-info from the host and opens nothing', async () => {
    const h = await host();
    const seen: unknown[] = [];
    document.body.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail));
    openEntitySheet(h, { type: 'custom:liquid-home-tile', entity: 'switch.kettle' });
    await settle();
    expect(seen).toEqual([{ entityId: 'switch.kettle' }]);
    expect(lightSheet()?.isOpen ?? false).toBe(false);
    expect(fake.log).toEqual([]);
  });
});

describe('LV-2: browser back closes the sheet', () => {
  it('open pushes one same-URL entry with the private marker, keeping the page state minus HA dialog keys', async () => {
    fake.replaceState({ from: '/lovelace/home', opensDialog: true, root: true }, '');
    fake.log = [];
    const h = await host();
    openLightSheet(h, light());
    await ready();
    expect(fake.log).toEqual(['push same']);
    expect(fake.length).toBe(2);
    expect(fake.url).toBe('/lovelace/0');
    const s = fake.state as Record<string, unknown>;
    expect(s).toEqual({ from: '/lovelace/home', root: true, [SHEET_STATE_KEY]: sheetToken(s) });
    for (const k of ['dialog', 'dialogData', 'opensDialog']) expect(k in s).toBe(false);
  });

  it('open and back: the sheet closes, no extra step, focus returns', async () => {
    const h = await host();
    start(h).focus();
    openLightSheet(h, light());
    const sheet = await ready();
    fake.back();
    await tasks();
    expect(sheet.isOpen).toBe(false);
    expect(fake.index).toBe(0);
    expect(fake.log).toEqual(['push same', 'go -1']);
    expect(deepActive()).toBe(start(h));
  });

  it('open and close, then back: close pops the entry, so one back leaves the page (one step)', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    (sheet.shadowRoot!.querySelector(`${TAGS.light} button.close`) as HTMLButtonElement).click();
    await tasks();
    expect(fake.index).toBe(0);
    expect(fake.log).toEqual(['push same', 'go -1']);
    // Escape and a backdrop press take the same path.
    openLightSheet(h, light());
    await ready();
    sheet.shadowRoot!.querySelector('dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tasks();
    expect(fake.index).toBe(0);
    expect(fake.entries[0].state).toEqual({ from: '/lovelace/home' });
  });

  it('History: close, then /history is pushed at once; back from /history skips the left entry and lands on the page', async () => {
    const h = await host();
    openLightSheet(h, light('light.ceiling_lights'));
    const sheet = await ready();
    const changed: string[] = [];
    const onLoc = () => changed.push(`location-changed open=${sheet.isOpen}`);
    window.addEventListener('location-changed', onLoc);
    (sheet.shadowRoot!.querySelector('button.history') as HTMLButtonElement).click();
    window.removeEventListener('location-changed', onLoc);
    expect(sheet.isOpen).toBe(false);
    expect(changed).toEqual(['location-changed open=false']);
    await tasks();
    // No history.back() in flight that would undo the push: /history stays on top, HA's back arrow has `from`.
    expect(fake.log).toEqual(['push same', 'push /history?entity_id=light.ceiling_lights']);
    expect(fake.url).toBe('/history?entity_id=light.ceiling_lights');
    expect((fake.state as { from?: string }).from).toBeDefined();
    // HA's back arrow (history.back()): one press lands on the dashboard entry.
    fake.back();
    await tasks(6);
    expect(fake.index).toBe(0);
    expect(fake.url).toBe('/lovelace/0');
    expect(sheet.isOpen).toBe(false);
  });

  it('two quick opens: close and reopen in one task reuse the entry; a reopen during the pop waits for it', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    sheet.close();
    openLightSheet(h, light('light.ceiling_lights'));
    await ready();
    await tasks();
    expect(sheet.isOpen).toBe(true);
    expect(fake.log).toEqual(['push same']);
    expect(fake.index).toBe(1);
    // Close, let the pop start, open again before it lands: the new entry is pushed after the pop.
    sheet.close();
    await new Promise((r) => setTimeout(r, 0));
    openLightSheet(h, light());
    await ready();
    expect(fake.log).toEqual(['push same', 'go -1']);
    await tasks();
    expect(fake.log).toEqual(['push same', 'go -1', 'push same']);
    expect(sheet.isOpen).toBe(true);
    expect(fake.index).toBe(1);
    expect(sheetToken(fake.state)).toBeDefined();
    fake.back();
    await tasks();
    expect(sheet.isOpen).toBe(false);
    expect(fake.index).toBe(0);
  });

  it('a popstate that does not land where our own pop goes does not count as it: a reopen still waits', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    sheet.close();
    await new Promise((r) => setTimeout(r, 0));
    expect(fake.log).toEqual(['push same', 'go -1']);
    // A foreign popstate (another script's step, landing on an HA dialog entry) arrives before ours.
    // (happy-dom's PopStateEvent drops its state init, so the state is set on a plain event.)
    window.dispatchEvent(Object.assign(new Event('popstate'), { state: { dialog: 'ha-more-info-dialog' } }));
    openLightSheet(h, light());
    await ready();
    expect(fake.log).toEqual(['push same', 'go -1']);
    await tasks();
    expect(fake.log).toEqual(['push same', 'go -1', 'push same']);
    expect(fake.index).toBe(1);
  });

  it('owner removal closes the sheet and pops its entry', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    h.remove();
    await settle();
    await tasks();
    expect(sheet.isOpen).toBe(false);
    expect(fake.index).toBe(0);
    expect(fake.log).toEqual(['push same', 'go -1']);
  });

  it('closeFor and a cross-domain reconfigure keep the history right (one entry, popped once)', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    reconfigureLightSheet(h, { ...light(), entity: 'lock.front_door' } as never);
    await ready();
    expect(sheet.shadowRoot!.querySelector(TAGS.lock)).not.toBeNull();
    expect(fake.log).toEqual(['push same']);
    closeLightSheet(h);
    await tasks();
    expect(fake.log).toEqual(['push same', 'go -1']);
    expect(fake.index).toBe(0);
  });

  it('HA more-info over the sheet, then back twice: more-info first (inherited opensDialog kept), then the sheet', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    fake.haOpenDialog();
    expect(fake.length).toBe(3);
    expect(sheetToken(fake.entries[1].state)).toBeDefined();
    expect((fake.entries[1].state as Record<string, unknown>).opensDialog).toBe(true);
    fake.back();
    await tasks();
    expect(fake.index).toBe(1);
    expect(sheet.isOpen).toBe(true);
    fake.back();
    await tasks();
    expect(fake.index).toBe(0);
    expect(sheet.isOpen).toBe(false);
    expect(fake.log.filter((l) => l.startsWith('go'))).toEqual(['go -1', 'go -1']);
  });

  it('a forward step onto the entry of a closed sheet (stale) goes straight back', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    fake.back();
    await tasks();
    expect(sheet.isOpen).toBe(false);
    fake.forward();
    await tasks(6);
    expect(fake.index).toBe(0);
    expect(sheet.isOpen).toBe(false);
  });

  it('a forward step onto an HA dialog entry above the open sheet is left to HA', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    fake.haOpenDialog();
    fake.back();
    await tasks();
    fake.forward();
    await tasks();
    expect(fake.index).toBe(2);
    expect(sheet.isOpen).toBe(true);
  });
});

describe('confirm mode', () => {
  async function ask(h: LvHost, opts = words) {
    start(h).focus();
    let result: boolean | undefined;
    const p = confirmInSheet(h, opts).then((r) => (result = r));
    const sheet = await ready();
    await settle();
    return { sheet, p, result: () => result };
  }

  it('opens core renderConfirm in the sheet: dialog named by the title, focus on Cancel, group without aria-labelledby (title announced once)', async () => {
    const h = await host();
    const { sheet } = await ask(h);
    const dialog = sheet.shadowRoot!.querySelector('dialog')!;
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute('aria-label')).toBe('Are you sure?');
    const p = panel(sheet)!;
    expect(p.querySelector('h2')!.textContent).toBe('Are you sure?');
    expect(p.hasAttribute('aria-labelledby')).toBe(false);
    expect(deepActive()?.classList.contains('cancel')).toBe(true);
    expect(sheet.confirming).toBe(true);
    expect(sheet.owner).toBeUndefined();
    expect(sheet.shadowRoot!.querySelector('button.history')).toBeNull();
    // Styles: the panel's shadow root adopts glassTokens and confirmStyles.
    const root = sheet.shadowRoot!.querySelector('div.confirm')!.shadowRoot!;
    const css = [...root.adoptedStyleSheets].map((s) => [...s.cssRules].map((r) => r.cssText).join('')).join('') + [...root.querySelectorAll('style')].map((s) => s.textContent).join('');
    expect(css).toContain('.lc-confirm');
    expect(css).toContain('.g-dark');
  });

  it('OK resolves true, closes, returns focus to the starting element and pops the entry', async () => {
    const h = await host();
    const { sheet, p } = await ask(h);
    expect(fake.log).toEqual(['push same']);
    (panel(sheet)!.querySelector('button.ok') as HTMLButtonElement).click();
    expect(await p).toBe(true);
    expect(sheet.isOpen).toBe(false);
    expect(deepActive()).toBe(start(h));
    await tasks();
    expect(fake.index).toBe(0);
  });

  for (const [what, act] of [
    ['Cancel', (s: LiquidHomeSheet) => (panel(s)!.querySelector('button.cancel') as HTMLButtonElement).click()],
    ['the close button', (s: LiquidHomeSheet) => (panel(s)!.querySelector('button.close') as HTMLButtonElement).click()],
    ['Escape', (s: LiquidHomeSheet) => s.shadowRoot!.querySelector('dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))],
    [
      'a backdrop press',
      (s: LiquidHomeSheet) => {
        const d = s.shadowRoot!.querySelector('dialog')!;
        d.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
        d.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
        d.click();
      },
    ],
  ] as const) {
    it(`${what} resolves false and returns focus`, async () => {
      const h = await host();
      const { sheet, p } = await ask(h);
      act(sheet);
      expect(await p).toBe(false);
      expect(sheet.isOpen).toBe(false);
      expect(deepActive()).toBe(start(h));
      await tasks();
      expect(fake.index).toBe(0);
    });
  }

  describe('the pressing element (ActionHost.confirm second argument; a touch tap leaves no focus on it)', () => {
    const pressedOf = (h: LvHost) => {
      const el = document.createElement('button');
      el.className = 'pressed';
      h.renderRoot.append(el);
      return el;
    };

    for (const [what, act] of [
      ['OK', (s: LiquidHomeSheet) => (panel(s)!.querySelector('button.ok') as HTMLButtonElement).click()],
      ['Cancel', (s: LiquidHomeSheet) => (panel(s)!.querySelector('button.cancel') as HTMLButtonElement).click()],
      ['Escape', (s: LiquidHomeSheet) => s.shadowRoot!.querySelector('dialog')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))],
    ] as const) {
      it(`${what} returns focus to the pressed element when nothing had focus`, async () => {
        const h = await host();
        const pressed = pressedOf(h);
        (document.activeElement as HTMLElement | null)?.blur();
        const p = confirmInSheet(h, words, undefined, pressed);
        const sheet = await ready();
        await settle();
        act(sheet);
        await p;
        expect(sheet.isOpen).toBe(false);
        expect(deepActive()).toBe(pressed);
      });
    }

    it('the pressed element wins over a different focused control', async () => {
      const h = await host();
      const pressed = pressedOf(h);
      start(h).focus();
      const p = confirmInSheet(h, words, undefined, pressed);
      const sheet = await ready();
      await settle();
      (panel(sheet)!.querySelector('button.cancel') as HTMLButtonElement).click();
      await p;
      expect(deepActive()).toBe(pressed);
    });

    it('Back returns focus to the pressed element when nothing had focus', async () => {
      const h = await host();
      const pressed = pressedOf(h);
      (document.activeElement as HTMLElement | null)?.blur();
      const p = confirmInSheet(h, words, undefined, pressed);
      const sheet = await ready();
      await settle();
      fake.back();
      await tasks();
      expect(await p).toBe(false);
      expect(sheet.isOpen).toBe(false);
      expect(deepActive()).toBe(pressed);
    });
  });

  it('confirm and back: resolves false and closes', async () => {
    const h = await host();
    const { sheet, p } = await ask(h);
    fake.back();
    await tasks();
    expect(await p).toBe(false);
    expect(sheet.isOpen).toBe(false);
    expect(fake.index).toBe(0);
    expect(fake.log).toEqual(['push same', 'go -1']);
  });

  it('OK, then a navigation a few awaits later (an async action host): the answer waits for the pop, the push stays, back lands on the page in one press', async () => {
    const h = await host();
    const wrapped = async () => {
      const ok = await (async () => await confirmInSheet(h, words))();
      await Promise.resolve();
      await Promise.resolve();
      if (ok) window.history.pushState({ from: '/lovelace/0' }, '', '/lovelace/target');
      return ok;
    };
    const p = wrapped();
    const sheet = await ready();
    await settle();
    (panel(sheet)!.querySelector('button.ok') as HTMLButtonElement).click();
    expect(await p).toBe(true);
    await tasks();
    // BH-S 1, 2: the confirm's entry is popped before the answer, so the navigation pushes over the page's own entry.
    expect(fake.log).toEqual(['push same', 'go -1', 'push /lovelace/target']);
    expect(fake.url).toBe('/lovelace/target');
    fake.back();
    await tasks(6);
    expect(fake.index).toBe(0);
    expect(fake.url).toBe('/lovelace/0');
  });

  it('a second confirm in the same task as OK opens a task after the first answer, on the page entry (no reuse of the closing entry)', async () => {
    const h = await host();
    const seen: string[] = [];
    const p1 = confirmInSheet(h, words).then((ok) => seen.push(`first ${ok} ${sheetToken(fake.state) ?? 'page'} confirming=${lightSheet()!.confirming}`));
    const sheet = await ready();
    (panel(sheet)!.querySelector('button.ok') as HTMLButtonElement).click();
    const p2 = confirmInSheet(h, { ...words, title: 'Second' }).then((ok) => seen.push(`second ${ok}`));
    await p1;
    expect(seen).toEqual(['first true page confirming=false']);
    expect(fake.log).toEqual(['push same', 'go -1']);
    await tasks();
    await ready();
    expect(sheet.confirming).toBe(true);
    expect(fake.log).toEqual(['push same', 'go -1', 'push same']);
    expect(sheetToken(fake.state)).toBeDefined();
    (panel(sheet)!.querySelector('button.cancel') as HTMLButtonElement).click();
    await p2;
    expect(seen).toEqual(['first true page confirming=false', 'second false']);
    await tasks();
    expect(fake.index).toBe(0);
  });

  it('a second confirm while the pop is in flight waits for it: the first answer lands on the page entry, then the second opens', async () => {
    const h = await host();
    const seen: string[] = [];
    const p1 = confirmInSheet(h, words).then((ok) => seen.push(`first ${ok} ${sheetToken(fake.state) ?? 'page'} confirming=${lightSheet()!.confirming}`));
    const sheet = await ready();
    const go = fake.go.bind(fake);
    let release: (() => void) | undefined;
    fake.go = (delta = 0) => {
      release = () => go(delta);
    };
    (panel(sheet)!.querySelector('button.ok') as HTMLButtonElement).click();
    await tasks(1);
    expect(release).toBeDefined();
    const p2 = confirmInSheet(h, { ...words, title: 'Second' }).then((ok) => seen.push(`second ${ok}`));
    await ready();
    expect(sheet.confirming).toBe(false);
    expect(seen).toEqual([]);
    fake.go = go;
    release!();
    await p1;
    expect(seen).toEqual(['first true page confirming=false']);
    await tasks();
    await ready();
    expect(sheet.confirming).toBe(true);
    expect(fake.log).toEqual(['push same', 'go -1', 'push same']);
    (panel(sheet)!.querySelector('button.cancel') as HTMLButtonElement).click();
    await p2;
    expect(seen).toEqual(['first true page confirming=false', 'second false']);
  });

  describe('a second confirm whose sheet or owner leaves the page while it waits for the first answer resolves false and opens nothing', () => {
    for (const leaving of ['owner', 'sheet'] as const) {
      it(leaving, async () => {
        const h = await host();
        const second = await host();
        const p1 = confirmInSheet(h, words);
        const sheet = await ready();
        const go = fake.go.bind(fake);
        let release: (() => void) | undefined;
        fake.go = (delta = 0) => {
          release = () => go(delta);
        };
        (panel(sheet)!.querySelector('button.ok') as HTMLButtonElement).click();
        await tasks(1);
        let answer: boolean | undefined;
        const p2 = confirmInSheet(second, { ...words, title: 'Second' }).then((ok) => (answer = ok));
        if (leaving === 'owner') second.remove();
        else sheet.remove();
        fake.go = go;
        release!();
        expect(await p1).toBe(true);
        await tasks();
        await settle();
        await p2;
        expect(answer).toBe(false);
        expect(sheet.confirming).toBe(false);
        expect(sheet.isOpen).toBe(false);
        expect(fake.log).toEqual(['push same', 'go -1']);
        expect(fake.index).toBe(0);
      });
    }
  });

  it('a pop whose popstate never comes: OK still resolves true, after the POP_WAIT_MS fallback (1000 ms)', async () => {
    const h = await host();
    let answer: boolean | undefined;
    const p = confirmInSheet(h, words).then((ok) => (answer = ok));
    const sheet = await ready();
    fake.go = (delta = 0) => {
      fake.log.push(`go ${delta} (lost)`);
    };
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      (panel(sheet)!.querySelector('button.ok') as HTMLButtonElement).click();
      await vi.advanceTimersByTimeAsync(300);
      expect(fake.log).toEqual(['push same', 'go -1 (lost)']);
      expect(answer).toBeUndefined();
      await vi.advanceTimersByTimeAsync(600);
      expect(answer).toBeUndefined();
      await vi.advanceTimersByTimeAsync(200);
      expect(answer).toBe(true);
      await p;
    } finally {
      vi.useRealTimers();
    }
  });

  it('owner removal resolves false', async () => {
    const h = await host();
    const { sheet, p } = await ask(h);
    h.remove();
    await settle();
    await tasks();
    expect(await p).toBe(false);
    expect(sheet.isOpen).toBe(false);
    expect(fake.index).toBe(0);
  });

  it('a second confirm while one is open resolves false at once and stacks nothing', async () => {
    const h = await host();
    const { sheet, p } = await ask(h);
    expect(await confirmInSheet(h, { ...words, title: 'Second' })).toBe(false);
    expect(panel(sheet)!.querySelector('h2')!.textContent).toBe('Are you sure?');
    expect(fake.log).toEqual(['push same']);
    (panel(sheet)!.querySelector('button.ok') as HTMLButtonElement).click();
    expect(await p).toBe(true);
  });

  it('no hass anywhere: resolves false without opening', async () => {
    const h = await host();
    openLightSheet(h, light());
    (await ready()).close();
    await tasks();
    fake.log = [];
    lightSheet()!.hass = undefined;
    const bare = document.createElement('div');
    document.body.append(bare);
    expect(await confirmInSheet(bare, words)).toBe(false);
    expect(lightSheet()!.isOpen).toBe(false);
    expect(fake.log).toEqual([]);
  });

  it('a confirm while a card is open replaces the card view and restores it on the answer', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    expect(sheet.owner).toBe(h);
    let result: boolean | undefined;
    const p = confirmInSheet(h, words).then((r) => (result = r));
    await ready();
    expect(sheet.shadowRoot!.querySelector(TAGS.light)).toBeNull();
    expect(panel(sheet)).not.toBeNull();
    expect(sheet.shadowRoot!.querySelectorAll('dialog')).toHaveLength(1);
    expect(fake.log).toEqual(['push same', 'push same']);
    (panel(sheet)!.querySelector('button.ok') as HTMLButtonElement).click();
    await p;
    expect(result).toBe(true);
    // BH-S 1, 2: the answer comes once the confirm's entry is popped and the card's entry is on top again.
    expect(fake.index).toBe(1);
    expect(fake.log).toEqual(['push same', 'push same', 'go -1']);
    await ready();
    expect(sheet.shadowRoot!.querySelector(TAGS.light)).not.toBeNull();
    expect(sheet.owner).toBe(h);
    await tasks();
    expect(fake.index).toBe(1);
    expect(fake.log).toEqual(['push same', 'push same', 'go -1']);
    // The card's own entry is still there: back closes the card.
    fake.back();
    await tasks();
    expect(sheet.isOpen).toBe(false);
    expect(fake.index).toBe(0);
  });

  it('back during a confirm stacked on a card answers false and keeps the card', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    const p = confirmInSheet(h, words);
    await ready();
    fake.back();
    await tasks();
    expect(await p).toBe(false);
    await ready();
    expect(sheet.isOpen).toBe(true);
    expect(sheet.shadowRoot!.querySelector(TAGS.light)).not.toBeNull();
    expect(fake.index).toBe(1);
    fake.back();
    await tasks();
    expect(sheet.isOpen).toBe(false);
    expect(fake.index).toBe(0);
  });

  it('closeFor the card owner during a stacked confirm answers false and pops both entries in one step', async () => {
    const h = await host();
    openLightSheet(h, light());
    const sheet = await ready();
    const p = confirmInSheet(h, words);
    await ready();
    closeLightSheet(h);
    expect(await p).toBe(false);
    await tasks();
    expect(sheet.isOpen).toBe(false);
    expect(fake.log).toEqual(['push same', 'push same', 'go -2']);
    expect(fake.index).toBe(0);
  });
});
