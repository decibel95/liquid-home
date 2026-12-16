// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ICONS, TINT, rgba, thresholdColour, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import '../../../src/cards/update';
import { ERROR_MS, LiquidHomeUpdateCard } from '../../../src/cards/update/card';
import { SKIP_HIDDEN_BELOW, updateCardStyles } from '../../../src/cards/update/styles';
import { F, updateEntity, updateFixtures } from './fixtures';

/**
 * The update card (gate 2 prototype 0.9, P7-COL-5, P7-TOK-8, P7-CHO-11 A, P7-CHO-12 A, P7-CON-2): every fixture update,
 * row 2, the Install and Release notes dialogs (focus, Escape, backdrop), the services and the websocket message, the
 * progress bar, the compact fall back and the hidden card.
 */

type Call = { domain: string; service: string; data: Record<string, unknown> };

const NOTES = '## 2026.12.2\n- Fixes for the demo integration.\n- **Faster** startup.\nOne breaking change.';

function fakeHa(entities: HassEntity[], opts: { dark?: boolean; notes?: string | null | 'fail' } = {}) {
  const calls: Call[] = [];
  const ws: Record<string, unknown>[] = [];
  let reject = false;
  const cards = new Set<LiquidHomeUpdateCard>();
  let map = Object.fromEntries(entities.map((s) => [s.entity_id, s]));
  const build = (): HomeAssistant =>
    ({
      states: map,
      entities: {},
      language: 'en',
      locale: { language: 'en' },
      config: { time_zone: 'UTC' },
      themes: { darkMode: opts.dark ?? true },
      callWS: async (msg: Record<string, unknown>) => {
        ws.push(msg);
        if (opts.notes === 'fail') throw new Error('unknown command');
        return opts.notes === undefined ? NOTES : opts.notes;
      },
      callService: (domain: string, service: string, data: Record<string, unknown>) => {
        calls.push({ domain, service, data });
        return reject ? Promise.reject(new Error('HA says no, code 8431')) : Promise.resolve();
      },
    }) as unknown as HomeAssistant;
  let hass = build();
  return {
    calls,
    ws,
    failNext: (on = true) => (reject = on),
    set(s: HassEntity) {
      map = { ...map, [s.entity_id]: s };
      hass = build();
      for (const c of cards) c.hass = hass;
    },
    async mount(entity: string, config: Record<string, unknown> = {}, props: Record<string, unknown> = {}) {
      const el = document.createElement(TAGS.update) as LiquidHomeUpdateCard;
      el.setConfig({ type: CARD_TYPES.update, entity, ...config });
      el.hass = hass;
      Object.assign(el, props);
      cards.add(el);
      document.body.append(el);
      await settle(el);
      return el;
    },
  };
}

async function settle(el: LiquidHomeUpdateCard) {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await el.updateComplete;
  }
}

const $ = (el: HTMLElement, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement | null;
const $$ = (el: HTMLElement, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const sub = (el: HTMLElement) => text($(el, '.body .sub'));
const action = (el: HTMLElement, which: string) => $(el, `[data-action="${which}"]`) as HTMLButtonElement;
const dialog = (el: HTMLElement) => $(el, 'dialog') as HTMLDialogElement | null;
const focused = (el: HTMLElement) => el.shadowRoot!.activeElement as HTMLElement | null;
const NEUTRAL = { dark: thresholdColour('normal', 'dark'), light: thresholdColour('normal', 'light') };
const allOpen = updateFixtures.available;
const CORE = 'update.home_assistant_core';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('update card: an available update', () => {
  it('renders the tile with the version line and row 2: Release notes, Skip, Install', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    expect($(el, 'section.lc.rim.tile.default')!.getAttribute('aria-label')).toBe('Home Assistant Core update');
    expect($(el, 'ha-card')).toBeNull();
    expect(text($(el, '.name'))).toBe('Home Assistant Core');
    expect(sub(el)).toBe('Update 2026.12.2 available');
    expect($$(el, '.r2 .chip').map(text)).toEqual(['Release notes', 'Skip', 'Install']);
    expect(action(el, 'install').getAttribute('aria-label')).toBe('Install Home Assistant Core');
    expect(action(el, 'skip').getAttribute('aria-label')).toBe('Skip Home Assistant Core');
    expect(action(el, 'install').hasAttribute('disabled')).toBe(false);
  });

  it('tints the slot in the neutral on both glasses and never uses warn or alert (P7-COL-5)', async () => {
    for (const dark of [true, false]) {
      const ha = fakeHa([allOpen], { dark });
      const el = await ha.mount(CORE);
      const colour = NEUTRAL[dark ? 'dark' : 'light'];
      const style = $(el, '.power')!.getAttribute('style')!;
      expect(style).toContain(rgba(colour, TINT.tile));
      expect(style).toContain(rgba(colour, TINT.tileEdge));
      const markup = el.shadowRoot!.innerHTML;
      for (const g of ['dark', 'light'] as const) for (const band of ['warn', 'alert'] as const) expect(markup).not.toContain(thresholdColour(band, g));
      document.body.innerHTML = '';
    }
  });

  it('draws the rotate glyph', async () => {
    const el = await fakeHa([allOpen]).mount(CORE);
    expect($(el, '.power svg path')!.getAttribute('d')).toBe(ICONS.rotateCw);
  });

  it('shows the Release notes chip only with the RELEASE_NOTES feature', async () => {
    const ha = fakeHa([updateFixtures.bulb]);
    const el = await ha.mount('update.living_room_bulb');
    expect($$(el, '.r2 .chip').map(text)).toEqual(['Skip', 'Install']);
    expect(action(el, 'notes')).toBeNull();
  });

  it('hides the Skip button with skip: false', async () => {
    const el = await fakeHa([allOpen]).mount(CORE, { skip: false });
    expect($$(el, '.r2 .chip').map(text)).toEqual(['Release notes', 'Install']);
  });

  it('hides the Install chip without the INSTALL feature, the other chips stay', async () => {
    const ha = fakeHa([updateFixtures.noInstall]);
    const el = await ha.mount('update.demo_no_install');
    expect(action(el, 'install')).toBeNull();
    expect($$(el, '.r2 .chip').map(text)).toEqual(['Skip']);
    expect($$(el, 'button[disabled]')).toHaveLength(0);
    expect(dialog(el)).toBeNull();
    expect(ha.calls).toEqual([]);
  });

  it('draws no row 2 at all when no chip shows (no INSTALL, no RELEASE_NOTES, skip: false)', async () => {
    const el = await fakeHa([updateFixtures.noInstall]).mount('update.demo_no_install', { skip: false });
    expect($(el, 'section.tile.default')).not.toBeNull();
    expect($(el, '.r2')).toBeNull();
    expect(sub(el)).toBe('Update 1.94.2 available');
    expect($(el, 'section.tile')!.children).toHaveLength(1);
  });

  it('a default tile without row 2 centres its header: the single class', async () => {
    const none = await fakeHa([updateFixtures.noInstall]).mount('update.demo_no_install', { skip: false });
    expect($(none, 'section.tile')!.classList.contains('default')).toBe(true);
    expect($(none, 'section.tile')!.classList.contains('single')).toBe(true);
    const withRow = await fakeHa([allOpen]).mount(CORE);
    expect($(withRow, 'section.tile')!.classList.contains('single')).toBe(false);
    const installing = await fakeHa([updateFixtures.installingProgress]).mount(CORE);
    expect($(installing, 'section.tile')!.classList.contains('single')).toBe(false);
    expect(updateCardStyles.cssText).toMatch(/\.tile\.default\.single\s*\{\s*justify-content:\s*center/);
  });

  it('hides a row 2 that holds only Skip below the Skip width', async () => {
    const el = await fakeHa([updateFixtures.noInstall]).mount('update.demo_no_install');
    expect($$(el, '.r2 > *').map(text)).toEqual(['Skip']);
    const css = updateCardStyles.cssText.replace(/\s+/g, ' ');
    expect(css).toContain(`@container (width < ${SKIP_HIDDEN_BELOW}px) {`);
    expect(css).toMatch(/\.r2:has\(> \.skip:only-child\) \{ display: none; \}/);
    // the header then sits in the middle of the tile, inside the same container query
    const block = css.slice(css.indexOf('@container'), css.indexOf('.tile.default.single'));
    expect(block).toMatch(/\.tile\.default:has\(> \.r2 > \.skip:only-child\) \{ justify-content: center; \}/);
  });

  it('keeps row 2 with only the Install chip when notes and skip are off', async () => {
    const el = await fakeHa([updateEntity('update.nb', 'on', { supported_features: F.INSTALL })]).mount('update.nb', { skip: false });
    expect($$(el, '.r2 .chip').map(text)).toEqual(['Install']);
  });

  it('the body button takes its name from its text: no aria-label, a hidden separator between name and line', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    const body = $(el, 'button.body')!;
    expect(body.hasAttribute('aria-label')).toBe(false);
    expect($(el, 'button.body > .name + .sr')!.textContent).toBe(', ');
    expect($(el, 'button.body > .name + .sr + .sub')).not.toBeNull();
  });

  it('Skip sends update.skip', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'skip').click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'update', service: 'skip', data: { entity_id: CORE } }]);
  });

  it('opens more-info from the name', async () => {
    const el = await fakeHa([allOpen]).mount(CORE);
    const seen: unknown[] = [];
    el.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail));
    ($(el, 'button.body') as HTMLButtonElement).click();
    expect(seen).toEqual([{ entityId: CORE }]);
  });

  it('says "Command failed" for a refused call, without the error text, for ERROR_MS', async () => {
    const ha = fakeHa([allOpen]);
    ha.failNext();
    const el = await ha.mount(CORE);
    action(el, 'skip').click();
    await settle(el);
    expect(sub(el)).toBe('Command failed');
    expect(el.shadowRoot!.textContent).not.toContain('8431');
    vi.advanceTimersByTime(ERROR_MS + 1);
    await settle(el);
    expect(sub(el)).toBe('Update 2026.12.2 available');
  });
});

describe('update card: the Install dialog (P7-CHO-11 A, P7-CHO-12 A)', () => {
  it('asks first: a modal dialog "Install 2026.12.2?" with the name and the installed version', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'install').click();
    await settle(el);
    expect(ha.calls).toEqual([]);
    const d = dialog(el)!;
    expect(d.open).toBe(true);
    expect(text($(el, 'dialog h2'))).toBe('Install 2026.12.2?');
    expect(d.getAttribute('aria-labelledby')).toBe('dlg-title');
    expect(el.shadowRoot!.getElementById('dlg-title')).toBe($(el, 'dialog h2'));
    expect(text($(el, 'dialog .s'))).toBe('Home Assistant Core, now 2026.12.1');
    expect(text(action(el, 'cancel'))).toBe('Cancel');
    expect(text(action(el, 'confirm'))).toBe('Install');
  });

  it('puts the focus on Cancel', async () => {
    const el = await fakeHa([allOpen]).mount(CORE);
    action(el, 'install').click();
    await settle(el);
    expect(focused(el)).toBe(action(el, 'cancel'));
  });

  it('shows the Back up first switch, on by default, when the entity supports backups', async () => {
    const el = await fakeHa([allOpen]).mount(CORE);
    action(el, 'install').click();
    await settle(el);
    const sw = action(el, 'backup');
    expect(sw.getAttribute('role')).toBe('switch');
    expect(sw.getAttribute('aria-label')).toBe('Back up first');
    expect(sw.getAttribute('aria-checked')).toBe('true');
  });

  it('starts the switch off with backup: false', async () => {
    const el = await fakeHa([allOpen]).mount(CORE, { backup: false });
    action(el, 'install').click();
    await settle(el);
    expect(action(el, 'backup').getAttribute('aria-checked')).toBe('false');
  });

  it('has no switch for an entity without backup support', async () => {
    const ha = fakeHa([updateEntity('update.nb', 'on', { supported_features: F.INSTALL })]);
    const el = await ha.mount('update.nb');
    action(el, 'install').click();
    await settle(el);
    expect(dialog(el)).not.toBeNull();
    expect(action(el, 'backup')).toBeNull();
  });

  it('Install sends update.install with backup true and closes the dialog', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'install').click();
    await settle(el);
    action(el, 'confirm').click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'update', service: 'install', data: { entity_id: CORE, backup: true } }]);
    expect(dialog(el)).toBeNull();
  });

  it('sends backup false after the switch is turned off, and the switch follows the click', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'install').click();
    await settle(el);
    action(el, 'backup').click();
    await settle(el);
    expect(action(el, 'backup').getAttribute('aria-checked')).toBe('false');
    action(el, 'confirm').click();
    await settle(el);
    expect(ha.calls[0].data).toEqual({ entity_id: CORE, backup: false });
  });

  it('sends no backup key for an entity without backup support', async () => {
    const ha = fakeHa([updateEntity('update.nb', 'on', { supported_features: F.INSTALL })]);
    const el = await ha.mount('update.nb');
    action(el, 'install').click();
    await settle(el);
    action(el, 'confirm').click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'update', service: 'install', data: { entity_id: 'update.nb' } }]);
  });

  it('Install does not send when the entity lost the INSTALL feature while the dialog was open', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'install').click();
    await settle(el);
    ha.set(updateEntity(CORE, 'on', { installed_version: '2026.12.1', latest_version: '2026.12.2', supported_features: F.NOTES }));
    action(el, 'confirm').click();
    await settle(el);
    expect(ha.calls).toEqual([]);
    expect(dialog(el)).toBeNull();
  });

  it('Install does not send when the latest version changed while the dialog was open', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'install').click();
    await settle(el);
    expect(text($(el, 'dialog h2'))).toBe('Install 2026.12.2?');
    ha.set(updateEntity(CORE, 'on', { installed_version: '2026.12.1', latest_version: '2026.12.3', supported_features: F.INSTALL | F.PROGRESS | F.BACKUP | F.NOTES }));
    action(el, 'confirm').click();
    await settle(el);
    expect(ha.calls).toEqual([]);
    expect(dialog(el)).toBeNull();
  });

  it('Install does not send when the update left available before the card re-rendered', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'install').click();
    await settle(el);
    const confirm = action(el, 'confirm');
    ha.set(updateFixtures.installingProgress);
    confirm.click();
    await settle(el);
    expect(ha.calls).toEqual([]);
    expect(dialog(el)).toBeNull();
  });

  it('Cancel closes without a call and returns the focus to Install', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    const install = action(el, 'install');
    install.focus();
    install.click();
    await settle(el);
    action(el, 'cancel').click();
    await settle(el);
    expect(dialog(el)).toBeNull();
    expect(ha.calls).toEqual([]);
    expect(focused(el)).toBe(install);
  });

  it('Escape closes the dialog and returns the focus to Install', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    const install = action(el, 'install');
    install.focus();
    install.click();
    await settle(el);
    dialog(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await settle(el);
    expect(dialog(el)).toBeNull();
    expect(ha.calls).toEqual([]);
    expect(focused(el)).toBe(install);
  });

  it('the native cancel event (Escape in a browser) closes it too, and is prevented', async () => {
    const el = await fakeHa([allOpen]).mount(CORE);
    const install = action(el, 'install');
    install.focus();
    install.click();
    await settle(el);
    const ev = new Event('cancel', { cancelable: true });
    dialog(el)!.dispatchEvent(ev);
    await settle(el);
    expect(ev.defaultPrevented).toBe(true);
    expect(dialog(el)).toBeNull();
    expect(focused(el)).toBe(install);
  });

  it('a click on the backdrop closes it, a click inside does not', async () => {
    const el = await fakeHa([allOpen]).mount(CORE);
    action(el, 'install').click();
    await settle(el);
    ($(el, 'dialog .panel') as HTMLElement).click();
    await settle(el);
    expect(dialog(el)).not.toBeNull();
    dialog(el)!.click();
    await settle(el);
    expect(dialog(el)).toBeNull();
  });

  it('installs at once with ask: false, with the backup option as the value', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE, { ask: false });
    action(el, 'install').click();
    await settle(el);
    expect(dialog(el)).toBeNull();
    expect(ha.calls).toEqual([{ domain: 'update', service: 'install', data: { entity_id: CORE, backup: true } }]);
    document.body.innerHTML = '';
    const again = await ha.mount(CORE, { ask: false, backup: false });
    action(again, 'install').click();
    await settle(again);
    expect(ha.calls[1].data).toEqual({ entity_id: CORE, backup: false });
  });

  it('installs at once without a backup key for an entity that cannot back up', async () => {
    const ha = fakeHa([updateFixtures.bulb]);
    const el = await ha.mount('update.living_room_bulb', { ask: false });
    action(el, 'install').click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'update', service: 'install', data: { entity_id: 'update.living_room_bulb' } }]);
  });

  it('closes when the update is no longer available behind the dialog', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'install').click();
    await settle(el);
    ha.set(updateFixtures.installingProgress);
    await settle(el);
    expect(dialog(el)).toBeNull();
  });

  it('keeps the glass on the panel only: the dialog and its rows paint no backdrop filter', () => {
    const css = (LiquidHomeUpdateCard.styles as { cssText: string }[]).map((s) => s.cssText).join('\n');
    const rule = (sel: string) => new RegExp(`(?:^|[}\\n])\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
    expect(rule('.panel')).toContain('backdrop-filter');
    for (const sel of ['dialog', '.mpanel', '.mrow', '.chip', '.answers', '.panel .badge', '.sw']) expect(rule(sel), sel).not.toContain('backdrop-filter');
    expect(rule('dialog')).toContain('background: transparent');
  });
});

describe('update card: the Release notes dialog', () => {
  it('reads the notes through update/release_notes and shows them as text rows', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'notes').click();
    await settle(el);
    expect(ha.ws).toEqual([{ type: 'update/release_notes', entity_id: CORE }]);
    expect(dialog(el)!.open).toBe(true);
    expect(text($(el, 'dialog h2'))).toBe('Release notes');
    expect(text($(el, 'dialog .s'))).toBe('Home Assistant Core 2026.12.2');
    expect($$(el, 'dialog .mrow').map(text)).toEqual(['2026.12.2', 'Fixes for the demo integration.', 'Faster startup.', 'One breaking change.']);
    expect($$(el, 'dialog .mrow').map((r) => r.className.replace('mrow', '').trim())).toEqual(['h', 'item', 'item', '']);
    expect(action(el, 'notes').getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('never interprets markup in the notes', async () => {
    const ha = fakeHa([allOpen], { notes: '<img src=x onerror=alert(1)> <b>bold</b> [x](javascript:alert(1))' });
    const el = await ha.mount(CORE);
    action(el, 'notes').click();
    await settle(el);
    expect($(el, 'dialog img')).toBeNull();
    expect($(el, 'dialog b')).toBeNull();
    expect($(el, 'dialog a')).toBeNull();
    expect(text($(el, 'dialog .mpanel'))).toBe('bold x');
  });

  it('puts the focus on Close, and Close and Escape return it to the chip', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    const chip = action(el, 'notes');
    chip.focus();
    chip.click();
    await settle(el);
    expect(focused(el)).toBe(action(el, 'close'));
    action(el, 'close').click();
    await settle(el);
    expect(dialog(el)).toBeNull();
    expect(focused(el)).toBe(chip);
    chip.click();
    await settle(el);
    dialog(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await settle(el);
    expect(dialog(el)).toBeNull();
    expect(focused(el)).toBe(chip);
  });

  it('has Skip this update for an available update, and it calls update.skip and closes', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'notes').click();
    await settle(el);
    expect(text(action(el, 'skip-notes'))).toBe('Skip this update');
    action(el, 'skip-notes').click();
    await settle(el);
    expect(ha.calls).toEqual([{ domain: 'update', service: 'skip', data: { entity_id: CORE } }]);
    expect(dialog(el)).toBeNull();
  });

  it('has no Skip this update while the update installs', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'notes').click();
    await settle(el);
    ha.set(updateFixtures.installingProgress);
    await settle(el);
    expect(dialog(el)).not.toBeNull();
    expect(action(el, 'skip-notes')).toBeNull();
    expect(action(el, 'close')).not.toBeNull();
  });

  it('shows the loading text until the answer comes', async () => {
    const ha = fakeHa([allOpen]);
    let release: (v: string) => void = () => undefined;
    const hass = (document.body.appendChild(document.createElement('div')), undefined);
    void hass;
    const el = await ha.mount(CORE);
    (el.hass as unknown as { callWS: unknown }).callWS = () => new Promise<string>((r) => (release = r));
    action(el, 'notes').click();
    await settle(el);
    expect(text($(el, 'dialog .mpanel'))).toBe('Loading release notes');
    expect($(el, 'dialog .mpanel')!.getAttribute('aria-busy')).toBe('true');
    release('- late');
    await settle(el);
    expect(text($(el, 'dialog .mpanel'))).toBe('late');
    expect($(el, 'dialog .mpanel')!.getAttribute('aria-busy')).toBe('false');
  });

  it('falls back to the release summary when the call fails or has nothing, else says there are none', async () => {
    const withSummary = updateEntity(CORE, 'on', { supported_features: F.INSTALL | F.NOTES, release_summary: 'Summary text', latest_version: '2' });
    for (const notes of ['fail', null] as const) {
      const ha = fakeHa([withSummary], { notes });
      const el = await ha.mount(CORE);
      action(el, 'notes').click();
      await settle(el);
      expect(text($(el, 'dialog .mpanel'))).toBe('Summary text');
      document.body.innerHTML = '';
    }
    const bare = updateEntity(CORE, 'on', { supported_features: F.INSTALL | F.NOTES, latest_version: '2' });
    const ha = fakeHa([bare], { notes: null });
    const el = await ha.mount(CORE);
    action(el, 'notes').click();
    await settle(el);
    expect(text($(el, 'dialog .mpanel'))).toBe('No release notes available.');
  });

  it('drops the answer of an earlier read', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    const answers: ((v: string) => void)[] = [];
    (el.hass as unknown as { callWS: unknown }).callWS = () => new Promise<string>((r) => answers.push(r));
    action(el, 'notes').click();
    await settle(el);
    action(el, 'close').click();
    await settle(el);
    action(el, 'notes').click();
    await settle(el);
    answers[1]('- second');
    await settle(el);
    answers[0]('- first');
    await settle(el);
    expect(text($(el, 'dialog .mpanel'))).toBe('second');
  });
});

describe('update card: installing (P7-TOK-8)', () => {
  it('shows the read-only core bar and the percentage when PROGRESS reports one', async () => {
    const ha = fakeHa([updateFixtures.installingProgress]);
    const el = await ha.mount(CORE);
    expect(sub(el)).toBe('Installing 2026.12.2');
    const bar = $(el, '.lc-slider')!;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.classList.contains('lc-slider-h')).toBe(true);
    expect(bar.getAttribute('aria-valuenow')).toBe('40');
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-label')).toBe('Home Assistant Core installing');
    expect(bar.hasAttribute('tabindex')).toBe(false);
    expect(bar.querySelector('.lc-slider-fill')!.getAttribute('style')).toContain('width:40%');
    expect(text($(el, '.pct'))).toBe('40%');
    expect($(el, '.pct.word')).toBeNull();
    expect($$(el, '.r2 .chip')).toHaveLength(0);
  });

  it('follows the older numeric in_progress', async () => {
    const old = updateEntity(CORE, 'on', { in_progress: 72, supported_features: F.INSTALL | F.PROGRESS, latest_version: '3' });
    const el = await fakeHa([old]).mount(CORE);
    expect(text($(el, '.pct'))).toBe('72%');
    expect($(el, '.lc-slider')!.getAttribute('aria-valuenow')).toBe('72');
  });

  it('ignores gestures: nothing can be set on the bar', async () => {
    const ha = fakeHa([updateFixtures.installingProgress]);
    const el = await ha.mount(CORE);
    const bar = $(el, '.lc-slider')!;
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    bar.click();
    await settle(el);
    expect(ha.calls).toEqual([]);
    expect($(el, '.lc-slider')!.getAttribute('aria-valuenow')).toBe('40');
  });

  it('holds an indeterminate 28 % segment without a percentage, with the word Installing', async () => {
    const ha = fakeHa([updateFixtures.installingNoProgress]);
    const el = await ha.mount('update.living_room_bulb');
    const bar = $(el, '.lc-slider')!;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.hasAttribute('aria-valuenow')).toBe(false);
    expect(bar.getAttribute('aria-label')).toBe('Living Room Bulb firmware installing');
    expect(bar.querySelector('.lc-slider-fill.ind')).not.toBeNull();
    expect(text($(el, '.pct.word'))).toBe('Installing');
    expect(sub(el)).toBe('Installing 1.0.3');
  });

  it('uses the indeterminate bar for PROGRESS without a reported percentage', async () => {
    const e = updateEntity(CORE, 'on', { in_progress: true, update_percentage: null, supported_features: F.INSTALL | F.PROGRESS });
    const el = await fakeHa([e]).mount(CORE);
    expect($(el, '.lc-slider-fill.ind')).not.toBeNull();
  });

  it('draws the indeterminate segment 28 % wide and standing still with reduced motion and minimal motion', () => {
    const css = (LiquidHomeUpdateCard.styles as { cssText: string }[]).map((s) => s.cssText).join('\n');
    expect(css).toMatch(/\.lc-slider-fill\.ind \{[^}]*width: 28%/);
    expect(css).toMatch(/\.lc-slider-fill\.ind \{[^}]*animation: lhInd/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.lc-slider-fill\.ind \{\s*animation: none/);
    expect(css).toMatch(/\.m-minimal \.lc-slider-fill\.ind \{\s*animation: none/);
  });

  it('tints the slot while installing and gives no Install button', async () => {
    const el = await fakeHa([updateFixtures.installingProgress]).mount(CORE);
    expect($(el, '.power')!.getAttribute('style')).toContain(rgba(NEUTRAL.dark, TINT.tile));
    expect(action(el, 'install')).toBeNull();
  });
});

describe('update card: the compact fall back', () => {
  it('shows an up to date entity as one row with the installed version, plain', async () => {
    const el = await fakeHa([updateFixtures.upToDate]).mount(CORE);
    expect($(el, 'section.tile.compact')).not.toBeNull();
    expect($(el, '.r2')).toBeNull();
    expect(sub(el)).toBe('Up to date, 2026.12.2');
    expect($(el, '.power')!.getAttribute('style') ?? '').not.toContain('background');
  });

  it('shows a skipped entity with the skipped version, plain', async () => {
    const el = await fakeHa([updateFixtures.skipped]).mount('update.living_room_bulb');
    expect($(el, 'section.tile.compact')).not.toBeNull();
    expect(sub(el)).toBe('1.0.3 skipped');
    expect($(el, '.power')!.getAttribute('style') ?? '').not.toContain('background');
  });

  it('shows an unavailable entity dimmed with HA\'s word', async () => {
    const el = await fakeHa([updateFixtures.unavailable]).mount('update.zigbee_router');
    expect($(el, 'section.tile.compact')).not.toBeNull();
    expect($(el, '.power')!.classList.contains('una')).toBe(true);
    expect(sub(el)).toBe('Unavailable');
  });

  it('grows back to the default tile when an update becomes available', async () => {
    const ha = fakeHa([updateFixtures.upToDate]);
    const el = await ha.mount(CORE);
    expect(el.getGridOptions()).toEqual({ columns: 6, rows: 1, min_columns: 4 });
    expect(el.getCardSize()).toBe(1);
    ha.set(allOpen);
    await settle(el);
    expect($(el, 'section.tile.default')).not.toBeNull();
    expect(el.getGridOptions()).toEqual({ columns: 12, rows: 2, min_columns: 6 });
    expect(el.getCardSize()).toBe(2);
  });
});

describe('update card: hide_up_to_date', () => {
  it('draws nothing for an up to date entity and marks the host hidden', async () => {
    const el = await fakeHa([updateFixtures.upToDate]).mount(CORE, { hide_up_to_date: true });
    expect($(el, 'section')).toBeNull();
    expect(el.hasAttribute('hidden')).toBe(true);
    expect(el.hidden).toBe(true);
    expect(el.getCardSize()).toBe(0);
  });

  it('fires card-visibility-changed (what hui-card listens for) once per change, in both directions', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE, { hide_up_to_date: true });
    const seen: boolean[] = [];
    el.addEventListener('card-visibility-changed', (e) => seen.push((e as CustomEvent).detail.value));
    expect(el.hidden).toBe(false);
    ha.set(updateFixtures.upToDate);
    await settle(el);
    expect(seen).toEqual([false]);
    expect(el.hidden).toBe(true);
    // Another report of the same state: no second event.
    ha.set({ ...updateFixtures.upToDate, last_updated: 'later' });
    await settle(el);
    el.requestUpdate();
    await settle(el);
    expect(seen).toEqual([false]);
    ha.set(allOpen);
    await settle(el);
    expect(seen).toEqual([false, true]);
    expect(el.hidden).toBe(false);
    ha.set(updateFixtures.installingProgress);
    await settle(el);
    expect(seen).toEqual([false, true]);
  });

  it('fires nothing for a card that stays visible, nor in the editor preview', async () => {
    const seen: boolean[] = [];
    const listen = (el: HTMLElement) => el.addEventListener('card-visibility-changed', (e) => seen.push((e as CustomEvent).detail.value));
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE, { hide_up_to_date: true });
    listen(el);
    ha.set(updateFixtures.installingProgress);
    await settle(el);
    document.body.innerHTML = '';
    const pv = fakeHa([updateFixtures.upToDate]);
    const preview = await pv.mount(CORE, { hide_up_to_date: true }, { preview: true });
    listen(preview);
    pv.set({ ...updateFixtures.upToDate, last_updated: 'later' });
    await settle(preview);
    expect(seen).toEqual([]);
    expect(preview.hidden).toBe(false);
  });

  it('draws a skipped, unavailable or available entity as usual', async () => {
    for (const [e, id] of [[updateFixtures.skipped, 'update.living_room_bulb'], [updateFixtures.unavailable, 'update.zigbee_router'], [allOpen, CORE]] as const) {
      const el = await fakeHa([e]).mount(id, { hide_up_to_date: true });
      expect($(el, 'section')).not.toBeNull();
      expect(el.hasAttribute('hidden')).toBe(false);
      document.body.innerHTML = '';
    }
  });

  it('shows the card in the editor preview, and when an update arrives', async () => {
    const preview = await fakeHa([updateFixtures.upToDate]).mount(CORE, { hide_up_to_date: true }, { preview: true });
    expect($(preview, 'section')).not.toBeNull();
    expect(preview.hasAttribute('hidden')).toBe(false);
    document.body.innerHTML = '';
    const ha = fakeHa([updateFixtures.upToDate]);
    const el = await ha.mount(CORE, { hide_up_to_date: true });
    ha.set(allOpen);
    await settle(el);
    expect($(el, 'section')).not.toBeNull();
    expect(el.hasAttribute('hidden')).toBe(false);
  });

  it('has the host rule that hides it', () => {
    const css = (LiquidHomeUpdateCard.styles as { cssText: string }[]).map((s) => s.cssText).join('\n');
    expect(css).toMatch(/:host\(\[hidden\]\) \{\s*display: none/);
  });
});

describe('update card: set up and look', () => {
  it('uses the name option', async () => {
    const el = await fakeHa([allOpen]).mount(CORE, { name: 'HA' });
    expect(text($(el, '.name'))).toBe('HA');
    expect($(el, 'section')!.getAttribute('aria-label')).toBe('HA update');
    expect(action(el, 'install').getAttribute('aria-label')).toBe('Install HA');
  });

  it('says so when the entity is missing', async () => {
    const el = await fakeHa([]).mount('update.nope');
    expect(text($(el, 'section'))).toContain('Entity not found: update.nope');
  });

  it('rejects a config without an update entity and shows the loading text before hass', async () => {
    const el = document.createElement(TAGS.update) as LiquidHomeUpdateCard;
    expect(() => el.setConfig({ entity: 'valve.a' })).toThrow('update');
    expect(() => el.setConfig({})).toThrow();
    el.setConfig({ entity: 'update.a' });
    document.body.append(el);
    await el.updateComplete;
    expect(text($(el, '.sub'))).toBe('Loading');
  });

  it('follows look.glass, look.blur and look.motion', async () => {
    const el = await fakeHa([allOpen]).mount(CORE, { look: { glass: 'light', blur: 12, motion: 'minimal' } });
    const section = $(el, 'section')!;
    expect(section.classList.contains('g-light')).toBe(true);
    expect(section.classList.contains('m-minimal')).toBe(true);
    expect(section.getAttribute('style')).toContain('--_blur:12px');
  });

  it('puts the glass class and motion on the dialog too', async () => {
    const el = await fakeHa([allOpen]).mount(CORE, { look: { glass: 'light', motion: 'minimal' } });
    action(el, 'install').click();
    await settle(el);
    expect(dialog(el)!.classList.contains('g-light')).toBe(true);
    expect(dialog(el)!.classList.contains('m-minimal')).toBe(true);
  });

  it('offers a stub config of its own type, an update that is available first', () => {
    const hass = { states: { 'update.a': updateFixtures.upToDate, 'update.b': updateFixtures.bulb } } as unknown as HomeAssistant;
    expect(LiquidHomeUpdateCard.getStubConfig(hass)).toEqual({ type: CARD_TYPES.update, entity: 'update.b', config_version: 1 });
    expect(LiquidHomeUpdateCard.getStubConfig(undefined)).toEqual({ type: CARD_TYPES.update, entity: 'update.example', config_version: 1 });
  });

  it('closes a dialog and drops a failure when it moves to another entity', async () => {
    const ha = fakeHa([allOpen, updateFixtures.bulb]);
    const el = await ha.mount(CORE);
    action(el, 'install').click();
    await settle(el);
    el.setConfig({ type: CARD_TYPES.update, entity: 'update.living_room_bulb' });
    await settle(el);
    expect(dialog(el)).toBeNull();
  });

  it('is released when removed: no timers fire afterwards', async () => {
    const ha = fakeHa([allOpen]);
    ha.failNext();
    const el = await ha.mount(CORE);
    action(el, 'skip').click();
    await settle(el);
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
  });
});


describe('update card: dialogs, focus and the Skip breakpoint', () => {
  const cssText = () => (LiquidHomeUpdateCard.styles as { cssText: string }[]).map((x) => x.cssText).join('\n');

  it('dims the page behind a dialog with a scrim and no blur', () => {
    const css = cssText();
    expect(css).toMatch(/dialog::backdrop \{\s*background: rgba\(0, 0, 0, 0\.5\);\s*\}/);
    expect(css.split('dialog::backdrop')[1].split('}')[0]).not.toContain('blur');
  });

  it('hides the Skip button below 384 px in every state (P7-TOK-8)', () => {
    expect(SKIP_HIDDEN_BELOW).toBe(384);
    expect(cssText()).toMatch(/@container \(width < 384px\) \{\s*\.r2 \.skip \{\s*display: none;/);
  });

  it('after Install the focus goes to the name, as the Install chip leaves', async () => {
    const ha = fakeHa([allOpen]);
    const el = await ha.mount(CORE);
    action(el, 'install').focus();
    action(el, 'install').click();
    await settle(el);
    action(el, 'confirm').click();
    ha.set(updateFixtures.installingProgress);
    await settle(el);
    expect(action(el, 'install')).toBeNull();
    expect(focused(el)).toBe($(el, 'button.body'));
  });

  it('the release notes panel is a focusable, named region', async () => {
    const el = await fakeHa([allOpen]).mount(CORE);
    action(el, 'notes').click();
    await settle(el);
    const panel = $(el, 'dialog .mpanel')!;
    expect(panel.getAttribute('tabindex')).toBe('0');
    expect(panel.getAttribute('role')).toBe('region');
    expect(panel.getAttribute('aria-label')).toBe('Release notes');
  });
});
