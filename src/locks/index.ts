import { ICONS, type HassEntity } from '@decibel95/liquid-core';
import { kindTint, partsName, stateWord, type PartsHass, type TilePartsProducer } from '../toggles';
import { t } from '../i18n';

/**
 * Lock model (plan 2.6.1): `canLock`, `canUnlock`, `canOpen`, `isWaiting` as HA's `src/data/lock.ts`, the code rule, the tile parts.
 * No code is ever stored, logged or returned here.
 */

/** The lock states (research-ha 1.1). */
export type LockState = 'locked' | 'locking' | 'unlocked' | 'unlocking' | 'open' | 'opening' | 'jammed' | 'unavailable' | 'unknown';

export const LOCK_STATES: readonly LockState[] = ['locked', 'locking', 'unlocked', 'unlocking', 'open', 'opening', 'jammed', 'unavailable', 'unknown'];

/** `lock.*` entity ids. */
export const isLockEntity = (id: unknown): id is string => typeof id === 'string' && /^lock\.[a-z0-9_]+$/.test(id);

/** The state as a LockState; anything else is `unknown`. */
export const lockState = (stateObj: HassEntity): LockState => (LOCK_STATES.includes(stateObj.state as LockState) ? (stateObj.state as LockState) : 'unknown');

/** `supported_features & 1` (LockEntityFeature.OPEN). */
export const supportsOpen = (stateObj: HassEntity): boolean => (Number(stateObj.attributes.supported_features) & 1) === 1;

const isAssumed = (stateObj: HassEntity): boolean => stateObj.attributes.assumed_state === true;

/** The lock is waiting for a result: locking, unlocking, opening (HA's isWaiting). */
export const isWaiting = (stateObj: HassEntity): boolean => ['opening', 'unlocking', 'locking'].includes(stateObj.state);

/** Lock is offered: not unavailable; always with assumed_state; else not locked and not waiting (HA's canLock). */
export const canLock = (stateObj: HassEntity): boolean => {
  if (stateObj.state === 'unavailable') return false;
  if (isAssumed(stateObj)) return true;
  return stateObj.state !== 'locked' && !isWaiting(stateObj);
};

/** Unlock is offered: not unavailable; always with assumed_state; else not unlocked and not waiting (HA's canUnlock, so `open` and `jammed` can be unlocked). */
export const canUnlock = (stateObj: HassEntity): boolean => {
  if (stateObj.state === 'unavailable') return false;
  if (isAssumed(stateObj)) return true;
  return stateObj.state !== 'unlocked' && !isWaiting(stateObj);
};

/** Open door is offered: the OPEN feature, and HA's canOpen (not unavailable; unless assumed_state not open and not waiting). */
export const canOpen = (stateObj: HassEntity): boolean => {
  if (!supportsOpen(stateObj) || stateObj.state === 'unavailable') return false;
  return isAssumed(stateObj) || (stateObj.state !== 'open' && !isWaiting(stateObj));
};

type CallWS = (msg: Record<string, unknown>) => Promise<unknown>;
type CodeHass = PartsHass & { callWS?: CallWS };

/** The answers of the registry read, per entity id and domain key (read once per entity, plan 2.6.1). */
const DEFAULT_CODE = new Map<string, Promise<boolean>>();

/** Forget the cached registry reads (a reconnect, or a test). */
export const clearCodeCache = (): void => DEFAULT_CODE.clear();

/**
 * Whether the entity registry holds a `default_code` for this lock or alarm panel
 * (`options.<domain>.default_code`), read once per entity through `config/entity_registry/get`; any error counts as
 * "none" and is not cached. Never reads or returns the code itself.
 */
export function hasDefaultCode(hass: CodeHass, stateObj: HassEntity): Promise<boolean> {
  const id = stateObj.entity_id;
  const cached = DEFAULT_CODE.get(id);
  if (cached) return cached;
  if (typeof hass.callWS !== 'function') return Promise.resolve(false);
  const domain = id.split('.')[0];
  const read = hass
    .callWS({ type: 'config/entity_registry/get', entity_id: id })
    .then((entry) => {
      const options = (entry as { options?: Record<string, { default_code?: unknown } | undefined> } | null)?.options;
      const code = options?.[domain]?.default_code;
      return code !== undefined && code !== null && code !== '';
    })
    .catch(() => {
      if (DEFAULT_CODE.get(id) === read) DEFAULT_CODE.delete(id);
      return false;
    });
  DEFAULT_CODE.set(id, read);
  return read;
}

/** Whether a code is needed: `attributes.code_format` is present and the registry has no `default_code` (plan 2.6.1; shared with the alarm model). */
export async function needsCode(hass: CodeHass, stateObj: HassEntity): Promise<boolean> {
  const format = stateObj.attributes.code_format;
  if (typeof format !== 'string' || format === '') return false;
  return !(await hasDefaultCode(hass, stateObj));
}

/** Full match of `code` against HA's `code_format` regex; an invalid regex disables the check (HA validates). */
export function codeMatches(code: string, format: string): boolean {
  try {
    return new RegExp(`^(?:${format})$`).test(code);
  } catch {
    return true;
  }
}

/** The glyph of a lock state (P5-ICO-7): `lock` while locked, locking and jammed, `lockOpen` otherwise. */
export const lockGlyph = (state: LockState): string => (['unlocked', 'unlocking', 'open', 'opening'].includes(state) ? ICONS.lockOpen : ICONS.lock);

/**
 * Tile parts of a lock entity (plan 2.6.3: compact only). The tint comes from STATE_KIND (locked, locking, unlocking
 * and opening neutral; unlocked and open warn; jammed alert; unavailable and unknown plain). The icon is a button
 * except while unavailable; its label is "Lock {name}" for an unlocked lock (the one-tap action), else "Open {name}"
 * (the tap opens the lock card, H1 decides per state and `needsCode`). The icon never carries `pressed`.
 */
export const lockTileParts: TilePartsProducer = (hass, stateObj, _now, options) => {
  const state = lockState(stateObj);
  const name = partsName(stateObj, options);
  return {
    glyph: lockGlyph(state),
    tint: kindTint('lock', state, options?.glass ?? 'dark'),
    icon: { button: true, label: t(hass, state === 'unlocked' ? 'tile.iconLock' : 'tile.iconShow', { name }), disabled: state === 'unavailable' },
    unavailable: state === 'unavailable' || state === 'unknown',
    sub: stateWord(hass, stateObj),
    steps: null,
  };
};
