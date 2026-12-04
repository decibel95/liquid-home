import type { HassEntity } from '@decibel95/liquid-core';
import type { AlarmAction } from '../../../src/cards/alarm/card';

/**
 * Alarm card fixtures: the alarm rows of the gate 1 "Fixture data" table and the AlarmCard board, cells 1 to 18, plus
 * disarming (D-16) and unknown. Names are never production names. No code exists anywhere in the fixtures (plan 2.15,
 * D-18): the panels carry `code_format` only; tests make up a random code per run.
 */
export interface AlarmCell {
  /** Board cell number. */
  board: string;
  key: string;
  stateObj: HassEntity;
  /** Draw at 320 px (board cells 16 to 18). */
  narrow?: boolean;
  /** The button tapped for the board frame with an open code entry (cells 2, 8, 13 and 17). */
  open?: AlarmAction;
}

/** Frozen clock of the gate 1 fixtures: 14:02 today (UTC in the tests and the harness). */
export const FIXTURE_NOW = '2026-12-03T14:02:00Z';
/** "Updated 1 Dec, 23:51" of the real demo panel on the board. */
const EARLIER = '2026-12-01T23:51:00Z';

/** The demo panel's attributes (facts 8): features 63, a number code, a code needed to arm. */
export const NUMBER_PANEL = { friendly_name: 'Security', supported_features: 63, code_format: 'number', code_arm_required: true } as const;

export function alarmEntity(entity_id: string, state: string, attributes: Record<string, unknown> = NUMBER_PANEL, changed = FIXTURE_NOW): HassEntity {
  return { entity_id, state, attributes: { ...attributes }, last_changed: changed, last_updated: changed } as unknown as HassEntity;
}

const id = (name: string) => `alarm_control_panel.lh_fixture_${name}`;

export function alarmCells(): AlarmCell[] {
  return [
    { board: '1', key: 'disarmed', stateObj: alarmEntity(id('security'), 'disarmed', NUMBER_PANEL, EARLIER) },
    { board: '2', key: 'disarmed-keypad', open: 'armed_home', stateObj: alarmEntity(id('security'), 'disarmed', NUMBER_PANEL, EARLIER) },
    { board: '3', key: 'armed_home', stateObj: alarmEntity(id('armed_home'), 'armed_home') },
    { board: '4', key: 'armed_away', stateObj: alarmEntity(id('armed_away'), 'armed_away') },
    { board: '5', key: 'armed_night', stateObj: alarmEntity(id('armed_night'), 'armed_night') },
    { board: '6', key: 'armed_vacation', stateObj: alarmEntity(id('armed_vacation'), 'armed_vacation') },
    { board: '7', key: 'armed_custom_bypass', stateObj: alarmEntity(id('armed_custom_bypass'), 'armed_custom_bypass') },
    { board: '8', key: 'armed_away-keypad', open: 'disarm', stateObj: alarmEntity(id('armed_away'), 'armed_away') },
    { board: '9', key: 'arming', stateObj: alarmEntity(id('arming'), 'arming') },
    { board: '10', key: 'pending', stateObj: alarmEntity(id('pending'), 'pending') },
    { board: '11', key: 'triggered', stateObj: alarmEntity(id('triggered'), 'triggered') },
    { board: '12', key: 'unavailable', stateObj: alarmEntity(id('unavailable'), 'unavailable') },
    { board: '13', key: 'text_code', open: 'armed_home', stateObj: alarmEntity(id('text_code'), 'disarmed', { ...NUMBER_PANEL, code_format: 'text' }) },
    { board: '14', key: 'no_code', stateObj: alarmEntity(id('no_code'), 'disarmed', { ...NUMBER_PANEL, code_format: null }) },
    { board: '15', key: 'home_away_only', stateObj: alarmEntity(id('home_away_only'), 'disarmed', { ...NUMBER_PANEL, supported_features: 3 }) },
    { board: '16', key: 'disarmed-320', narrow: true, stateObj: alarmEntity(id('security'), 'disarmed', NUMBER_PANEL, EARLIER) },
    { board: '17', key: 'keypad-320', narrow: true, open: 'armed_away', stateObj: alarmEntity(id('security'), 'disarmed', NUMBER_PANEL, EARLIER) },
    { board: '18', key: 'armed_vacation-320', narrow: true, stateObj: alarmEntity(id('armed_vacation'), 'armed_vacation') },
    { board: '-', key: 'disarming', stateObj: alarmEntity(id('disarming'), 'disarming') },
    { board: '-', key: 'unknown', stateObj: alarmEntity(id('unknown'), 'unknown') },
  ];
}
