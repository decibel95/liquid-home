import { describe, expect, it } from 'vitest';
import type { HassEntity } from '@decibel95/liquid-core';
import { MOWER_FEATURE, isMowerEntity, mowerControls, mowerKind } from '../../src/mowers';

const mow = (state: string, features: number | undefined) =>
  ({ entity_id: 'lawn_mower.m', state, attributes: features === undefined ? {} : { supported_features: features }, last_changed: '', last_updated: '' }) as unknown as HassEntity;
const ALL = 1 + 2 + 4;
const ON = { dock: true };

describe('mower model', () => {
  it('knows the HA LawnMowerEntityFeature bits', () => {
    expect(MOWER_FEATURE).toEqual({ START_MOWING: 1, PAUSE: 2, DOCK: 4 });
  });

  it('accepts only lawn_mower.* ids', () => {
    expect(isMowerEntity('lawn_mower.demo_lawn_mower')).toBe(true);
    expect(isMowerEntity('lawn_mower.')).toBe(false);
    expect(isMowerEntity('lawn_mower.Demo')).toBe(false);
    expect(isMowerEntity('vacuum.demo')).toBe(false);
    expect(isMowerEntity('xlawn_mower.demo')).toBe(false);
    expect(isMowerEntity(null)).toBe(false);
  });

  it('tints mowing and returning neutral, error alert and everything else plain (P7-COL-3)', () => {
    expect(mowerKind('mowing')).toBe('neutral');
    expect(mowerKind('returning')).toBe('neutral');
    expect(mowerKind('error')).toBe('alert');
    for (const s of ['docked', 'paused', 'idle', 'unavailable', 'unknown', 'cleaning', '']) expect(mowerKind(s)).toBe('plain');
  });

  it('shows Pause while mowing with PAUSE, and no button without it (no stop service exists)', () => {
    expect(mowerControls(mow('mowing', ALL), ON).primary).toBe('pause');
    expect(mowerControls(mow('mowing', 2), ON).primary).toBe('pause');
    expect(mowerControls(mow('mowing', 1 + 4), ON).primary).toBeNull();
    expect(mowerControls(mow('mowing', 0), ON).primary).toBeNull();
  });

  it('shows Start in every other state with START_MOWING, and nothing without it', () => {
    for (const state of ['docked', 'paused', 'returning', 'error', 'idle', 'unknown', 'unavailable']) {
      expect(mowerControls(mow(state, 1), ON).primary, state).toBe('start');
      expect(mowerControls(mow(state, 2 + 4), ON).primary, state).toBeNull();
    }
  });

  it('enables the first button except when unavailable', () => {
    expect(mowerControls(mow('docked', ALL), ON).primaryEnabled).toBe(true);
    expect(mowerControls(mow('mowing', ALL), ON).primaryEnabled).toBe(true);
    expect(mowerControls(mow('unknown', ALL), ON).primaryEnabled).toBe(true);
    expect(mowerControls(mow('unavailable', ALL), ON).primaryEnabled).toBe(false);
  });

  it('shows Dock with the option and the DOCK bit', () => {
    expect(mowerControls(mow('mowing', ALL), ON).dock).toBe(true);
    expect(mowerControls(mow('mowing', 1 + 2), ON).dock).toBe(false);
    expect(mowerControls(mow('mowing', 4), ON).dock).toBe(true);
    expect(mowerControls(mow('mowing', ALL), { dock: false }).dock).toBe(false);
  });

  it('dims and disables Dock while docked, returning or unavailable only', () => {
    for (const [state, enabled] of [['docked', false], ['returning', false], ['unavailable', false], ['mowing', true], ['paused', true], ['error', true], ['idle', true], ['unknown', true]] as const) {
      expect(mowerControls(mow(state, ALL), ON).dockEnabled, state).toBe(enabled);
    }
  });

  it('never has a fan chip', () => {
    const c = mowerControls(mow('mowing', 255), ON);
    expect(c.fan).toBe(false);
    expect(c.fanEnabled).toBe(false);
  });

  it('has no features without the attribute', () => {
    expect(mowerControls(mow('docked', undefined), ON)).toEqual({ primary: null, primaryEnabled: true, dock: false, dockEnabled: false, fan: false, fanEnabled: false });
  });
});
