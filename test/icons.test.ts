import { describe, expect, it } from 'vitest';
import { ICONS } from '@decibel95/liquid-core';
import { LH_ICONS, NEW_ICONS } from '../src/icons';

describe('NEW_ICONS', () => {
  it('adds exactly the ten 1.0 icons', () => {
    expect(Object.keys(NEW_ICONS).sort()).toEqual(['cctv', 'cloud', 'cloudFog', 'cloudLightning', 'cloudMoon', 'cloudRain', 'cloudSnow', 'cloudSun', 'listTodo', 'sprout']);
  });

  it('does not override any core key', () => {
    for (const key of Object.keys(NEW_ICONS)) expect(Object.keys(ICONS)).not.toContain(key);
  });

  it('holds non-empty path data', () => {
    for (const [key, d] of Object.entries(NEW_ICONS)) {
      expect(d.length, key).toBeGreaterThan(10);
      expect(d, key).toMatch(/^M[-\d.\sMmLlHhVvCcSsQqTtAaZz,]+$/);
    }
  });

  it('LH_ICONS is core plus the new ones', () => {
    expect(Object.keys(LH_ICONS).length).toBe(Object.keys(ICONS).length + Object.keys(NEW_ICONS).length);
    expect(LH_ICONS.close).toBe(ICONS.close);
    expect(LH_ICONS.cloud).toBe(NEW_ICONS.cloud);
  });
});
