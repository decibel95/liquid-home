// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import '../../../src/cards/camera';
import { defaultConfig, normalizeConfig, pruneConfig, isCameraEntity } from '../../../src/cards/camera/config';
import type { LiquidHomeCameraCard } from '../../../src/cards/camera/card';
import { cameraCardStyles } from '../../../src/cards/camera/styles';
import { cameraEntity, SCENE, STREAM } from './fixtures';

const ID = 'camera.front_door';

const hassOf = (...states: HassEntity[]): HomeAssistant =>
  ({ states: Object.fromEntries(states.map((s) => [s.entity_id, s])), language: 'en', locale: { language: 'en', time_format: '24', time_zone: 'server' }, config: { time_zone: 'UTC' }, themes: { darkMode: true } }) as unknown as HomeAssistant;

async function mount(config: Record<string, unknown>, hass: HomeAssistant): Promise<LiquidHomeCameraCard> {
  const el = document.createElement(TAGS.camera) as LiquidHomeCameraCard;
  el.setConfig({ type: CARD_TYPES.camera, entity: ID, ...config });
  el.hass = hass;
  document.body.append(el);
  await el.updateComplete;
  return el;
}
const root = (el: HTMLElement) => el.shadowRoot!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-15T10:00:00Z'));
});
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('camera config', () => {
  it('has the documented defaults and the version stamp', () => {
    expect(defaultConfig).toMatchObject({ type: CARD_TYPES.camera, entity: '', view: 'live', show_name: true, config_version: 1 });
    expect(migrateConfig({ type: CARD_TYPES.camera }).config_version).toBe(1);
  });
  it('accepts camera entities only', () => {
    expect(isCameraEntity('camera.a_1')).toBe(true);
    expect(isCameraEntity('light.a')).toBe(false);
    expect(isCameraEntity('camera.')).toBe(false);
    expect(isCameraEntity(5)).toBe(false);
  });
  it('fills defaults and normalises bad option values', () => {
    expect(normalizeConfig({ entity: ID })).toMatchObject({ entity: ID, view: 'live', show_name: true, config_version: 1 });
    expect(normalizeConfig({ entity: ID, view: 'snapshot', show_name: false })).toMatchObject({ view: 'snapshot', show_name: false });
    expect(normalizeConfig({ entity: ID, view: 'x', show_name: 'no' })).toMatchObject({ view: 'live', show_name: true });
    expect(normalizeConfig({ entity: 'light.a' }).entity).toBe('');
    expect(normalizeConfig({ entity: ID, name: '  ' }).name).toBeUndefined();
    expect(normalizeConfig({ entity: ID, name: 'Door' }).name).toBe('Door');
  });
  it('prunes defaults and keeps what differs', () => {
    expect(pruneConfig(normalizeConfig({ entity: ID }))).toEqual({ type: CARD_TYPES.camera, entity: ID, config_version: 1 });
    expect(pruneConfig(normalizeConfig({ entity: ID, view: 'snapshot', show_name: false, name: 'Door' }))).toEqual({
      type: CARD_TYPES.camera,
      entity: ID,
      view: 'snapshot',
      show_name: false,
      name: 'Door',
      config_version: 1,
    });
  });
  it('checks the entity in setConfig and offers a stub config', () => {
    const card = document.createElement(TAGS.camera) as LiquidHomeCameraCard;
    expect(() => card.setConfig({ entity: 'light.a' })).toThrow();
    expect(() => card.setConfig({})).toThrow();
    const ctor = customElements.get(TAGS.camera) as unknown as { getStubConfig(h?: HomeAssistant): Record<string, unknown> };
    expect(ctor.getStubConfig(hassOf(cameraEntity(ID, 'idle')))).toEqual({ type: CARD_TYPES.camera, entity: ID, config_version: 1 });
    expect(ctor.getStubConfig(undefined).entity).toBe('camera.example');
  });
});

describe('camera card render', () => {
  it('draws the glass section with the name, a snapshot and the Snapshot line', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: SCENE })));
    const section = root(el).querySelector('section.lc.rim.cam')!;
    expect(section.getAttribute('aria-label')).toBe('Front door camera');
    expect(root(el).querySelector('.nm')!.textContent).toBe('Front door');
    const img = root(el).querySelector('.shot img') as HTMLImageElement;
    expect(img.getAttribute('src')).toMatch(/^data:image\/svg\+xml;utf8,.*[?&]_lh=\d+$/);
    expect(root(el).querySelector('.sb')!.textContent).toBe('Snapshot, 10:00');
    expect(root(el).querySelector('ha-camera-stream')).toBeNull();
    expect(root(el).querySelectorAll('ha-card').length).toBe(0);
  });

  it('uses the name option over the friendly name', async () => {
    const el = await mount({ name: 'Porch' }, hassOf(cameraEntity(ID, 'idle', { picture: SCENE })));
    expect(root(el).querySelector('.nm')!.textContent).toBe('Porch');
  });

  it('refreshes the snapshot every 10 seconds with a new cache buster and time', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: '/api/camera_proxy/camera.front_door?token=abc' })));
    const src = () => root(el).querySelector('.shot img')!.getAttribute('src')!;
    const first = src();
    expect(first).toBe(`/api/camera_proxy/camera.front_door?token=abc&_lh=${Date.now()}`);
    await vi.advanceTimersByTimeAsync(9_000);
    await el.updateComplete;
    expect(src()).toBe(first);
    await vi.advanceTimersByTimeAsync(1_000);
    await el.updateComplete;
    expect(src()).toBe(`/api/camera_proxy/camera.front_door?token=abc&_lh=${Date.now()}`);
    expect(src()).not.toBe(first);
    expect(root(el).querySelector('.sb')!.textContent).toBe('Snapshot, 10:00');
    await vi.advanceTimersByTimeAsync(60_000);
    await el.updateComplete;
    expect(root(el).querySelector('.sb')!.textContent).toBe('Snapshot, 10:01');
  });

  it('stops refreshing when the card leaves the page', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    expect(vi.getTimerCount()).toBe(1);
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not refresh while the page is hidden', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    const first = root(el).querySelector('.shot img')!.getAttribute('src');
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    await vi.advanceTimersByTimeAsync(30_000);
    await el.updateComplete;
    expect(root(el).querySelector('.shot img')!.getAttribute('src')).toBe(first);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  });

  it('shows the cctv glyph and no timer for an idle camera without a picture', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: '' })));
    expect(root(el).querySelector('.shot img')).toBeNull();
    expect(root(el).querySelector('.shot svg path')!.getAttribute('d')).toContain('M16.75 12h3.632');
    expect(root(el).querySelector('.sb')!.textContent).toBe('Idle');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows the glyph, the word and a disabled full screen button when unavailable', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'unavailable', { picture: '' })));
    expect(root(el).querySelector('.shot')!.textContent).toContain('Camera unavailable');
    expect(root(el).querySelector('.sb')!.textContent).toBe('Unavailable');
    expect((root(el).querySelector('.power') as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows the entity not found message', async () => {
    const el = await mount({}, hassOf());
    expect(root(el).querySelector('section')!.textContent).toContain('Entity not found: camera.front_door');
  });

  it('hides the name row and keeps the full screen button right aligned', async () => {
    const el = await mount({ show_name: false }, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    expect(root(el).querySelector('.nm')).toBeNull();
    expect(root(el).querySelector('.hd.end .power')).not.toBeNull();
  });

  it('opens more-info of the camera from the full screen button (44 px round, labelled)', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    const seen: string[] = [];
    el.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    const btn = root(el).querySelector('button.power') as HTMLButtonElement;
    expect(btn.getAttribute('aria-label')).toBe('Full screen');
    expect(btn.disabled).toBe(false);
    btn.click();
    expect(seen).toEqual([ID]);
  });

  it('falls back to the glyph when the snapshot fails to load', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    root(el).querySelector('.shot img')!.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(root(el).querySelector('.shot img')).toBeNull();
    expect(root(el).querySelector('.shot svg')).not.toBeNull();
  });

  it('renders the glass of the look option on the outer card only', async () => {
    const el = await mount({ look: { glass: 'light' } }, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    expect(root(el).querySelectorAll('.rim').length).toBe(1);
    expect(root(el).querySelector('section')!.className).toContain('g-light');
  });
});

describe('camera card reconnect, visibility, live region and actions', () => {
  it('has no live region on the state line', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: SCENE })));
    expect(root(el).querySelector('.sb')!.hasAttribute('aria-live')).toBe(false);
    expect(root(el).querySelector('[aria-live]')).toBeNull();
  });

  it('starts the snapshot timer again after a disconnect and reconnect', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
    document.body.append(el);
    await el.updateComplete;
    expect(vi.getTimerCount()).toBe(1);
    const first = root(el).querySelector('.shot img')!.getAttribute('src');
    await vi.advanceTimersByTimeAsync(10_000);
    await el.updateComplete;
    expect(root(el).querySelector('.shot img')!.getAttribute('src')).not.toBe(first);
  });

  it('refreshes the snapshot at once when the page becomes visible again', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    const first = root(el).querySelector('.shot img')!.getAttribute('src');
    await vi.advanceTimersByTimeAsync(4_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await el.updateComplete;
    expect(root(el).querySelector('.shot img')!.getAttribute('src')).toBe(`/p?_lh=${Date.now()}`);
    expect(root(el).querySelector('.shot img')!.getAttribute('src')).not.toBe(first);
    el.remove();
    document.dispatchEvent(new Event('visibilitychange'));
  });

  it('has a tap button by default; tap_action none and hold_action none remove it', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    expect(root(el).querySelector('.shot button.tap')).not.toBeNull();
    const none = await mount({ tap_action: 'none' }, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    expect(root(none).querySelector('button.tap')).toBeNull();
    const hold = await mount({ tap_action: 'none', hold_action: 'more-info' }, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    expect(root(hold).querySelector('button.tap')).not.toBeNull();
  });

  it('a tap on the image opens more-info by default and runs navigate when configured', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    const seen: string[] = [];
    el.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    (root(el).querySelector('button.tap') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(500);
    expect(seen).toEqual([ID]);
    const nav = await mount({ tap_action: { action: 'navigate', navigation_path: '/cams' } }, hassOf(cameraEntity(ID, 'idle', { picture: '/p' })));
    let path = '';
    window.addEventListener('location-changed', () => (path = location.pathname), { once: true });
    (root(nav).querySelector('button.tap') as HTMLButtonElement).click();
    await vi.advanceTimersByTimeAsync(500);
    expect(path).toBe('/cams');
  });

  it('normalises tap_action and hold_action, dropping what is not an action', () => {
    expect(normalizeConfig({ entity: ID })).not.toHaveProperty('tap_action');
    expect(normalizeConfig({ entity: ID, tap_action: 'none', hold_action: { action: 'url', url_path: 'https://x.test' } })).toMatchObject({ tap_action: 'none', hold_action: { action: 'url', url_path: 'https://x.test' } });
    const odd = normalizeConfig({ entity: ID, tap_action: 'fly', hold_action: 5 });
    expect(odd).not.toHaveProperty('tap_action');
    expect(odd).not.toHaveProperty('hold_action');
    expect(pruneConfig(normalizeConfig({ entity: ID, hold_action: 'more-info' }))).toMatchObject({ hold_action: 'more-info' });
  });
});

describe('camera card loads the stream element through HA', () => {
  const win = window as unknown as { loadCardHelpers?: unknown };
  afterEach(() => {
    delete win.loadCardHelpers;
  });

  it('creates a picture-entity card in live view once when a streaming camera finds no ha-camera-stream', async () => {
    if (customElements.get('ha-camera-stream')) return;
    const createCardElement = vi.fn();
    const loadCardHelpers = vi.fn(async () => ({ createCardElement }));
    win.loadCardHelpers = loadCardHelpers;
    const el = await mount({}, hassOf(cameraEntity(ID, 'streaming', { features: STREAM, picture: '/p' })));
    await vi.advanceTimersByTimeAsync(0);
    expect(loadCardHelpers).toHaveBeenCalledTimes(1);
    expect(createCardElement).toHaveBeenCalledTimes(1);
    expect(createCardElement).toHaveBeenCalledWith({ type: 'picture-entity', entity: ID, camera_image: ID, camera_view: 'live' });
    // The snapshot shows until the element exists, and a re-render does not ask again.
    expect(root(el).querySelector('.shot img')).not.toBeNull();
    el.hass = hassOf(cameraEntity(ID, 'streaming', { features: STREAM, picture: '/p' }));
    await el.updateComplete;
    expect(loadCardHelpers).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing for view snapshot, a camera without stream, or without helpers', async () => {
    if (customElements.get('ha-camera-stream')) return;
    const loadCardHelpers = vi.fn(async () => ({ createCardElement: vi.fn() }));
    win.loadCardHelpers = loadCardHelpers;
    await mount({ view: 'snapshot' }, hassOf(cameraEntity(ID, 'streaming', { features: STREAM, picture: '/p' })));
    await mount({}, hassOf(cameraEntity(ID, 'idle', { features: 0, picture: '/p' })));
    expect(loadCardHelpers).not.toHaveBeenCalled();
    delete win.loadCardHelpers;
    await expect(mount({}, hassOf(cameraEntity(ID, 'streaming', { features: STREAM, picture: '/p' })))).resolves.toBeDefined();
  });

  it('survives a failing loadCardHelpers', async () => {
    if (customElements.get('ha-camera-stream')) return;
    win.loadCardHelpers = vi.fn(async () => {
      throw new Error('no');
    });
    const el = await mount({}, hassOf(cameraEntity(ID, 'streaming', { features: STREAM, picture: '/p' })));
    await vi.advanceTimersByTimeAsync(0);
    expect(root(el).querySelector('.shot img')).not.toBeNull();
  });
});

describe('camera card live view', () => {
  class FakeStream extends HTMLElement {}

  afterEach(() => {
    // A defined custom element stays; later tests rely on it being defined only here.
  });

  it('uses HA ha-camera-stream when defined and the camera supports a stream, with the Live word', async () => {
    if (!customElements.get('ha-camera-stream')) customElements.define('ha-camera-stream', FakeStream);
    const states = cameraEntity(ID, 'streaming', { features: STREAM, picture: SCENE });
    const el = await mount({}, hassOf(states));
    const stream = root(el).querySelector('ha-camera-stream') as HTMLElement & { stateObj?: HassEntity; controls?: boolean };
    expect(stream).not.toBeNull();
    expect(stream.stateObj).toBe(states);
    expect(stream.controls).toBe(false);
    expect(root(el).querySelector('.shot img')).toBeNull();
    const live = root(el).querySelector('.sb .live')!;
    expect(live.textContent!.trim()).toBe('Live');
    expect(live.querySelector('.live-dot')).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows a snapshot for view snapshot even when a stream is available', async () => {
    const el = await mount({ view: 'snapshot' }, hassOf(cameraEntity(ID, 'streaming', { features: STREAM, picture: SCENE })));
    expect(root(el).querySelector('ha-camera-stream')).toBeNull();
    expect(root(el).querySelector('.shot img')).not.toBeNull();
    expect(root(el).querySelector('.sb')!.textContent).toBe('Snapshot, 10:00');
  });

  it('shows a snapshot for a camera without stream support', async () => {
    const el = await mount({}, hassOf(cameraEntity(ID, 'idle', { features: 0, picture: SCENE })));
    expect(root(el).querySelector('ha-camera-stream')).toBeNull();
    expect(root(el).querySelector('.shot img')).not.toBeNull();
  });
});

describe('camera card styles', () => {
  const css = cameraCardStyles.cssText.replace(/\s+/g, ' ');
  it('has the card radius 40 with padding 8, the image radius 32 and the footer sizes', () => {
    expect(css).toContain('--lc-radius-default: 40px');
    expect(css).toMatch(/\.lc\.cam \{[^}]*padding: 8px/);
    expect(css).toMatch(/\.shot \{[^}]*border-radius: 32px/);
    expect(css).toMatch(/\.nm \{[^}]*font-size: 15px; font-weight: 600/);
    expect(css).toMatch(/\.sb \{[^}]*font-size: 12px/);
    expect(css).toMatch(/\.live-dot \{[^}]*var\(--lc-bright\)/);
  });
  it('contains no red', () => {
    expect(css).not.toMatch(/red|#f00|#ef4444|#dc2626/i);
  });
});
