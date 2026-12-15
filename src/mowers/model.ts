import type { HassEntity } from '@decibel95/liquid-core';
import type { TintKind } from '../generic';
import { hasFeature, type RobotControls } from '../vacuums/model';

export { batteryCandidates, batteryLevel, robotSubParts } from '../vacuums/model';

/** `lawn_mower.*` entity ids. */
export const isMowerEntity = (id: unknown): id is string => typeof id === 'string' && /^lawn_mower\.[a-z0-9_]+$/.test(id);

/**
 * The tint kind of a lawn mower state (P7-COL-3): mowing and returning neutral, docked, paused and any other state plain,
 * error alert. Unavailable and unknown are plain.
 */
export const mowerKind = (state: string): TintKind => (state === 'mowing' || state === 'returning' ? 'neutral' : state === 'error' ? 'alert' : 'plain');

/** HA's `LawnMowerEntityFeature` bits (START_MOWING 1, PAUSE 2, DOCK 4). */
export const MOWER_FEATURE = { START_MOWING: 1, PAUSE: 2, DOCK: 4 } as const;

/**
 * Which buttons the mower card shows and which are enabled (P7-CHO-8 A, P7-CHO-7 A). While mowing the first button is
 * Pause (the PAUSE feature); without PAUSE there is none (lawn_mower has no stop service). In every other state it is
 * Start (START_MOWING). Unavailable disables everything; Dock is also disabled while docked or returning. No fan chip.
 */
export function mowerControls(stateObj: HassEntity, options: { dock: boolean }): RobotControls<'start' | 'pause'> {
  const state = stateObj.state;
  const unavailable = state === 'unavailable';
  let primary: RobotControls<'start' | 'pause'>['primary'] = null;
  if (state === 'mowing') {
    if (hasFeature(stateObj, MOWER_FEATURE.PAUSE)) primary = 'pause';
  } else if (hasFeature(stateObj, MOWER_FEATURE.START_MOWING)) {
    primary = 'start';
  }
  return {
    primary,
    primaryEnabled: !unavailable,
    dock: options.dock && hasFeature(stateObj, MOWER_FEATURE.DOCK),
    dockEnabled: !unavailable && state !== 'docked' && state !== 'returning',
    fan: false,
    fanEnabled: false,
  };
}
