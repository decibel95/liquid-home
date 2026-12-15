import { describe, expect, it } from 'vitest';
import { normalizeRatio, PICTURE_RATIOS, pictureSource, ratioCss, showBadge } from '../../src/cameras/picture';

const ent = (state: string, attributes: Record<string, unknown> = {}) => ({ state, attributes });

describe('options', () => {
  it('lists the values', () => {
    expect(PICTURE_RATIOS).toEqual(['auto', '4:3', '16:9', '1:1']);
  });
  it('normalizeRatio keeps the four values and falls back to auto', () => {
    for (const r of PICTURE_RATIOS) expect(normalizeRatio(r)).toBe(r);
    expect(normalizeRatio('3:2')).toBe('auto');
    expect(normalizeRatio(undefined)).toBe('auto');
    expect(normalizeRatio(1)).toBe('auto');
  });
  it('ratioCss makes a CSS aspect-ratio, none for auto', () => {
    expect(ratioCss('auto')).toBeUndefined();
    expect(ratioCss('4:3')).toBe('4 / 3');
    expect(ratioCss('16:9')).toBe('16 / 9');
    expect(ratioCss('1:1')).toBe('1 / 1');
  });
});

describe('pictureSource', () => {
  it('prefers the configured image URL', () => {
    expect(pictureSource('https://x/y.jpg', ent('on', { entity_picture: '/api/z' }))).toBe('https://x/y.jpg');
    expect(pictureSource('  /local/a.jpg  ', undefined)).toBe('/local/a.jpg');
  });
  it('takes the entity picture without an image URL', () => {
    expect(pictureSource('', ent('2026-01-01T00:00:00+00:00', { entity_picture: ' /api/image_proxy/image.a?token=1 ' }))).toBe('/api/image_proxy/image.a?token=1');
    expect(pictureSource('   ', ent('home', { entity_picture: '/api/person.jpg' }))).toBe('/api/person.jpg');
  });
  it('is empty without any source', () => {
    expect(pictureSource('', undefined)).toBe('');
    expect(pictureSource('', ent('on'))).toBe('');
    expect(pictureSource('', ent('on', { entity_picture: 3 }))).toBe('');
  });
  it('gives no entity picture for an unavailable entity, but keeps the image URL', () => {
    expect(pictureSource('', ent('unavailable', { entity_picture: '/api/z' }))).toBe('');
    expect(pictureSource('/a.jpg', ent('unavailable', { entity_picture: '/api/z' }))).toBe('/a.jpg');
  });
});

describe('showBadge', () => {
  it('shows the badge for an existing entity with the option on', () => {
    expect(showBadge('sensor.a', ent('1'), true)).toBe(true);
    expect(showBadge('sensor.a', ent('1'), false)).toBe(false);
    expect(showBadge('', ent('1'), true)).toBe(false);
    expect(showBadge('sensor.a', undefined, true)).toBe(false);
  });
});
