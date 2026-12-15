// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { NEW_ICONS } from '../../../src/icons';
import { ICONS } from '@decibel95/liquid-core';
import { migrateConfig } from '../../../src/migrate';
import '../../../src/cards/picture';
import { defaultConfig, isPictureEntity, normalizeConfig, pruneConfig } from '../../../src/cards/picture/config';
import type { LiquidHomePictureCard } from '../../../src/cards/picture/card';
import { pictureCardStyles } from '../../../src/cards/picture/styles';
import { entityOf, SCENE } from './fixtures';

const hassOf = (...states: HassEntity[]): HomeAssistant =>
  ({ states: Object.fromEntries(states.map((s) => [s.entity_id, s])), language: 'en', locale: { language: 'en' }, themes: { darkMode: true } }) as unknown as HomeAssistant;

async function mount(config: Record<string, unknown>, hass: HomeAssistant): Promise<LiquidHomePictureCard> {
  const el = document.createElement(TAGS.picture) as LiquidHomePictureCard;
  el.setConfig({ type: CARD_TYPES.picture, ...config });
  el.hass = hass;
  document.body.append(el);
  await el.updateComplete;
  return el;
}
const root = (el: HTMLElement) => el.shadowRoot!;
afterEach(() => document.body.replaceChildren());

const GARDEN = entityOf('image.garden', '2026-12-15T09:00:00+00:00', { friendly_name: 'Garden', entity_picture: '/api/image_proxy/image.garden?token=1' });
const TEMP = entityOf('sensor.temp', '21.4', { friendly_name: 'Garden temperature' });

describe('picture config', () => {
  it('has the documented defaults and the version stamp', () => {
    expect(defaultConfig).toMatchObject({ type: CARD_TYPES.picture, entity: '', image: '', aspect_ratio: 'auto', show_state: true, config_version: 1 });
    expect(defaultConfig).not.toHaveProperty('tap_action');
    expect(migrateConfig({ type: CARD_TYPES.picture }).config_version).toBe(1);
  });
  it('takes any entity id', () => {
    expect(isPictureEntity('image.a')).toBe(true);
    expect(isPictureEntity('person.anne')).toBe(true);
    expect(isPictureEntity('nope')).toBe(false);
    expect(isPictureEntity(1)).toBe(false);
  });
  it('fills defaults and normalises bad values', () => {
    expect(normalizeConfig({})).toMatchObject({ entity: '', image: '', aspect_ratio: 'auto', show_state: true });
    expect(normalizeConfig({})).not.toHaveProperty('tap_action');
    expect(normalizeConfig({ image: '  /a.jpg ', aspect_ratio: '16:9', show_state: false, tap_action: 'none' })).toMatchObject({ image: '/a.jpg', aspect_ratio: '16:9', show_state: false, tap_action: 'none' });
    expect(normalizeConfig({ aspect_ratio: '2:1', show_state: 0, tap_action: 'fly', hold_action: 4, image: 4 })).toMatchObject({ aspect_ratio: 'auto', show_state: true, image: '' });
    expect(normalizeConfig({ tap_action: 'fly', hold_action: 4 })).not.toHaveProperty('tap_action');
    expect(normalizeConfig({ tap_action: 'fly', hold_action: 4 })).not.toHaveProperty('hold_action');
    expect(normalizeConfig({ tap_action: { action: 'navigate', navigation_path: '/x' }, hold_action: 'more-info' })).toMatchObject({ tap_action: { action: 'navigate', navigation_path: '/x' }, hold_action: 'more-info' });
    expect(normalizeConfig({ entity: 'bad' }).entity).toBe('');
  });
  it('prunes defaults and the empty entity, keeps what differs', () => {
    expect(pruneConfig(normalizeConfig({}))).toEqual({ type: CARD_TYPES.picture, config_version: 1 });
    expect(pruneConfig(normalizeConfig({ entity: 'image.a', image: '/a.jpg', name: 'A', aspect_ratio: '1:1', show_state: false, tap_action: 'none', hold_action: 'more-info' }))).toEqual({
      type: CARD_TYPES.picture,
      entity: 'image.a',
      image: '/a.jpg',
      name: 'A',
      aspect_ratio: '1:1',
      show_state: false,
      tap_action: 'none',
      hold_action: 'more-info',
      config_version: 1,
    });
  });
  it('rejects a bad entity in setConfig but takes none', () => {
    const card = document.createElement(TAGS.picture) as LiquidHomePictureCard;
    expect(() => card.setConfig({ entity: 'nope' })).toThrow();
    expect(() => card.setConfig({ image: '/a.jpg' })).not.toThrow();
    expect(() => card.setConfig({ entity: '' })).not.toThrow();
  });
  it('offers a stub config with the first image or camera', () => {
    const ctor = customElements.get(TAGS.picture) as unknown as { getStubConfig(h?: HomeAssistant): Record<string, unknown> };
    expect(ctor.getStubConfig(hassOf(TEMP, GARDEN))).toEqual({ type: CARD_TYPES.picture, entity: 'image.garden', config_version: 1 });
    expect(ctor.getStubConfig(undefined)).toEqual({ type: CARD_TYPES.picture, config_version: 1 });
  });
});

describe('picture card render', () => {
  it('draws the image of an image entity inside one glass section with the edge on top', async () => {
    const el = await mount({ entity: 'image.garden' }, hassOf(GARDEN));
    const section = root(el).querySelector('section.lc.pic')!;
    expect(section.getAttribute('aria-label')).toBe('Garden');
    const img = root(el).querySelector('img.picture') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/api/image_proxy/image.garden?token=1');
    expect(img.getAttribute('alt')).toBe('');
    expect(root(el).querySelector('.edge')).not.toBeNull();
    expect(root(el).querySelectorAll('.rim').length).toBe(0);
    expect(root(el).querySelectorAll('ha-card').length).toBe(0);
  });

  it('prefers the image URL to the entity picture', async () => {
    const el = await mount({ entity: 'image.garden', image: '/local/own.jpg' }, hassOf(GARDEN));
    expect(root(el).querySelector('img.picture')!.getAttribute('src')).toBe('/local/own.jpg');
  });

  it('works from an image URL alone, with the name as label', async () => {
    const el = await mount({ image: SCENE, name: 'Porch' }, hassOf());
    expect(root(el).querySelector('img.picture')!.getAttribute('src')).toBe(SCENE);
    expect(root(el).querySelector('section')!.getAttribute('aria-label')).toBe('Porch');
    expect(root(el).querySelector('.badge')).toBeNull();
    expect(root(el).querySelector('button.tap')).toBeNull();
  });

  it('draws the state badge only, no name, over a sensor entity with an image URL', async () => {
    const el = await mount({ entity: 'sensor.temp', image: SCENE }, hassOf(TEMP));
    const badge = root(el).querySelector('.ovl .badge')!;
    expect(badge.textContent).toBe('21.4');
    expect(root(el).querySelector('.ovl')!.textContent).not.toContain('Garden temperature');
  });

  it('draws the glyph of the entity before the state: thermometer for a temperature sensor, the camera glyph for a camera', async () => {
    const temp = entityOf('sensor.temp', '21.4', { device_class: 'temperature', unit_of_measurement: '°C' });
    const el = await mount({ entity: 'sensor.temp', image: SCENE }, hassOf(temp));
    const path = root(el).querySelector('.badge svg path')!.getAttribute('d');
    expect(path).toBe(ICONS.thermometer);
    expect(root(el).querySelector('.badge')!.textContent!.trim()).toBe('21.4');
    expect(root(el).querySelector('.badge svg')!.getAttribute('aria-hidden')).toBe('true');
    const cam = await mount({ entity: 'camera.door', image: SCENE }, hassOf(entityOf('camera.door', 'idle')));
    expect(root(cam).querySelector('.badge svg path')!.getAttribute('d')).toBe(NEW_ICONS.cctv);
  });

  it('draws the icon attribute of the entity when it maps, and no glyph when nothing maps', async () => {
    const named = await mount({ entity: 'sensor.x', image: SCENE }, hassOf(entityOf('sensor.x', '3', { icon: 'mdi:lock' })));
    expect(root(named).querySelector('.badge svg path')!.getAttribute('d')).toBe(ICONS.lock);
    const plain = await mount({ entity: 'person.anne', image: SCENE }, hassOf(entityOf('person.anne', 'home')));
    expect(root(plain).querySelector('.badge svg')).toBeNull();
    expect(root(plain).querySelector('.badge')!.textContent!.trim()).toBe('Home');
  });

  it('hides the badge with show_state false', async () => {
    const el = await mount({ entity: 'sensor.temp', image: SCENE, show_state: false }, hassOf(TEMP));
    expect(root(el).querySelector('.badge')).toBeNull();
  });

  it('applies the aspect ratio option to the image', async () => {
    const el = await mount({ entity: 'image.garden', aspect_ratio: '16:9' }, hassOf(GARDEN));
    expect((root(el).querySelector('img.picture') as HTMLElement).style.aspectRatio).toBe('16 / 9');
    const auto = await mount({ entity: 'image.garden' }, hassOf(GARDEN));
    expect((root(auto).querySelector('img.picture') as HTMLElement).style.aspectRatio).toBe('');
  });

  it('opens more-info of the entity on tap, with a label', async () => {
    const el = await mount({ entity: 'image.garden' }, hassOf(GARDEN));
    const seen: string[] = [];
    el.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    const tap = root(el).querySelector('button.tap') as HTMLButtonElement;
    expect(tap.getAttribute('aria-label')).toBe('Garden');
    tap.click();
    await new Promise((r) => setTimeout(r, 400));
    expect(seen).toEqual(['image.garden']);
  });

  it('has no tap button for tap_action none, but one when a hold action is set', async () => {
    const el = await mount({ entity: 'image.garden', tap_action: 'none' }, hassOf(GARDEN));
    expect(root(el).querySelector('button.tap')).toBeNull();
    const hold = await mount({ entity: 'image.garden', tap_action: 'none', hold_action: 'more-info' }, hassOf(GARDEN));
    expect(root(hold).querySelector('button.tap')).not.toBeNull();
  });

  it('treats an explicit more-info without an entity as none: no button, no event', async () => {
    const el = await mount({ image: SCENE, tap_action: 'more-info' }, hassOf());
    expect(root(el).querySelector('button.tap')).toBeNull();
    const hold = await mount({ image: SCENE, tap_action: 'more-info', hold_action: { action: 'more-info' } }, hassOf());
    expect(root(hold).querySelector('button.tap')).toBeNull();
  });

  it('has no tap button without an entity by default, and runs navigate when configured', async () => {
    const el = await mount({ image: SCENE }, hassOf());
    expect(root(el).querySelector('button.tap')).toBeNull();
    const nav = await mount({ image: SCENE, tap_action: { action: 'navigate', navigation_path: '/pics' } }, hassOf());
    let path = '';
    window.addEventListener('location-changed', () => (path = location.pathname), { once: true });
    (root(nav).querySelector('button.tap') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 400));
    expect(path).toBe('/pics');
  });

  it('shows a placeholder with a word when there is no image, another when the entity is unavailable', async () => {
    const none = await mount({ entity: 'image.none' }, hassOf(entityOf('image.none', 'unknown')));
    expect(root(none).querySelector('img')).toBeNull();
    expect(root(none).querySelector('.ph')!.textContent).toContain('No image');
    const off = await mount({ entity: 'image.off' }, hassOf(entityOf('image.off', 'unavailable', { entity_picture: '/x' })));
    expect(root(off).querySelector('.ph')!.textContent).toContain('Image unavailable');
    expect(root(off).querySelector('.badge')!.classList.contains('un')).toBe(true);
  });

  it('falls back to the placeholder when the image fails to load', async () => {
    const el = await mount({ entity: 'image.garden' }, hassOf(GARDEN));
    root(el).querySelector('img.picture')!.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(root(el).querySelector('img')).toBeNull();
    expect(root(el).querySelector('.ph')).not.toBeNull();
  });

  it('says the entity was not found when there is nothing else to draw', async () => {
    const el = await mount({ entity: 'image.gone' }, hassOf());
    expect(root(el).querySelector('section')!.textContent).toContain('Entity not found: image.gone');
  });
});

describe('picture card styles', () => {
  const css = pictureCardStyles.cssText.replace(/\s+/g, ' ');
  it('has the image radius 26, the edge and shine of the glass tokens and the badge 12 px from the corner', () => {
    expect(css).toContain('--lc-radius-default: 26px');
    expect(css).toMatch(/\.edge \{[^}]*border: 1px solid var\(--lc-edge\)[^}]*inset 0 1px 0 var\(--lc-shine\)/);
    expect(css).toMatch(/\.ovl \{[^}]*left: 12px; bottom: 12px/);
  });
  it('draws no glass blur on the outer frame', () => {
    expect(css).toMatch(/\.lc\.pic \{[^}]*backdrop-filter: none/);
  });
});
