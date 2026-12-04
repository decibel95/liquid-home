import type { HassEntity } from '@decibel95/liquid-core';

/**
 * Lock card fixtures (gate 1 "Fixture data" table and the LockCard board, cells 1 to 19). Names are never production
 * names. The code lock carries `code_format` only: no code exists anywhere in the fixtures (plan 2.15, D-18).
 */
export interface LockCell {
  /** Board cell number and caption. */
  board: string;
  key: string;
  stateObj: HassEntity;
  /** Draw at 320 px (board cells 17 to 19). */
  narrow?: boolean;
}

/** Frozen clock of the gate 1 fixtures: 14:02 today (UTC in the tests and the harness). */
export const FIXTURE_NOW = '2026-12-03T14:02:00Z';
/** "Updated 1 Dec, 23:51" of the real demo locks on the board. */
const EARLIER = '2026-12-01T23:51:00Z';

export function lockEntity(entity_id: string, state: string, attributes: Record<string, unknown> = {}, changed = FIXTURE_NOW): HassEntity {
  return { entity_id, state, attributes, last_changed: changed, last_updated: changed } as unknown as HassEntity;
}

/** `[0-9]{4}`: the lh_fixture_code format (a four digit code, no anchors, as HA writes it). */
export const CODE_FORMAT = '[0-9]{4}';

export function lockCells(): LockCell[] {
  return [
    { board: '1', key: 'locked', stateObj: lockEntity('lock.lh_fixture_front_door', 'locked', { friendly_name: 'Front Door', supported_features: 0 }, EARLIER) },
    { board: '2', key: 'unlocked', stateObj: lockEntity('lock.lh_fixture_kitchen_door', 'unlocked', { friendly_name: 'Kitchen Door' }, EARLIER) },
    { board: '3', key: 'locking', stateObj: lockEntity('lock.lh_fixture_locking', 'locking', { friendly_name: 'Kitchen Door' }) },
    { board: '4', key: 'unlocking', stateObj: lockEntity('lock.lh_fixture_unlocking', 'unlocking', { friendly_name: 'Front Door' }) },
    { board: '5', key: 'open', stateObj: lockEntity('lock.lh_fixture_open', 'open', { friendly_name: 'Openable Lock', supported_features: 1 }) },
    { board: '6', key: 'opening', stateObj: lockEntity('lock.lh_fixture_opening', 'opening', { friendly_name: 'Openable Lock', supported_features: 1 }) },
    { board: '7', key: 'jammed', stateObj: lockEntity('lock.lh_fixture_jammed', 'jammed', { friendly_name: 'Poorly Installed Door' }) },
    { board: '8', key: 'unavailable', stateObj: lockEntity('lock.lh_fixture_unavailable', 'unavailable', { friendly_name: 'Front Door' }) },
    { board: '9', key: 'openable', stateObj: lockEntity('lock.lh_fixture_openable', 'locked', { friendly_name: 'Openable Lock', supported_features: 1 }, EARLIER) },
    { board: '13', key: 'code', stateObj: lockEntity('lock.lh_fixture_code', 'locked', { friendly_name: 'Back Door', code_format: CODE_FORMAT }) },
    { board: '-', key: 'unknown', stateObj: lockEntity('lock.lh_fixture_unknown', 'unknown', { friendly_name: 'Side Door' }) },
    { board: '17', key: 'locked-320', narrow: true, stateObj: lockEntity('lock.lh_fixture_front_door', 'locked', { friendly_name: 'Front Door' }, EARLIER) },
    { board: '18', key: 'jammed-320', narrow: true, stateObj: lockEntity('lock.lh_fixture_jammed', 'jammed', { friendly_name: 'Poorly Installed Door' }) },
    { board: '19', key: 'code-320', narrow: true, stateObj: lockEntity('lock.lh_fixture_code', 'locked', { friendly_name: 'Back Door', code_format: CODE_FORMAT }) },
  ];
}

/** A random code per run that full-matches `[0-9]{4}`; never a real or demo code, never printed. */
export function randomDigits(n: number): string {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => String(b % 10)).join('');
}
