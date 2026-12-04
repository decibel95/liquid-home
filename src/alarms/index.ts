import { ICONS, type HassEntity } from '@decibel95/liquid-core';
import { kindTint, partsName, stateWord, type TilePartsProducer } from '../toggles';
import { t } from '../i18n';

/**
 * Alarm control panel model (plan 2.7.1). The registry `default_code` read is shared with the lock model
 * (`hasDefaultCode` in `src/locks`). No code is ever stored, logged or returned here.
 */

/** The panel states (research-ha 2.1). */
export type AlarmState =
  | 'disarmed'
  | 'armed_home'
  | 'armed_away'
  | 'armed_night'
  | 'armed_vacation'
  | 'armed_custom_bypass'
  | 'pending'
  | 'arming'
  | 'disarming'
  | 'triggered'
  | 'unavailable'
  | 'unknown';

export const ALARM_STATES: readonly AlarmState[] = [
  'disarmed',
  'armed_home',
  'armed_away',
  'armed_night',
  'armed_vacation',
  'armed_custom_bypass',
  'pending',
  'arming',
  'disarming',
  'triggered',
  'unavailable',
  'unknown',
];

/** The arm modes in HA's order (`trigger` is never offered). The service is `alarm_control_panel.alarm_arm_<suffix>`. */
export type AlarmMode = 'armed_home' | 'armed_away' | 'armed_night' | 'armed_vacation' | 'armed_custom_bypass';

/** Mode, its `supported_features` bit (home 1, away 2, night 4, custom bypass 16, vacation 32) and its service suffix, in HA's order. */
export const ALARM_MODES: readonly { mode: AlarmMode; feature: number; service: string }[] = [
  { mode: 'armed_home', feature: 1, service: 'alarm_arm_home' },
  { mode: 'armed_away', feature: 2, service: 'alarm_arm_away' },
  { mode: 'armed_night', feature: 4, service: 'alarm_arm_night' },
  { mode: 'armed_vacation', feature: 32, service: 'alarm_arm_vacation' },
  { mode: 'armed_custom_bypass', feature: 16, service: 'alarm_arm_custom_bypass' },
];

/** `alarm_control_panel.*` entity ids. */
export const isAlarmEntity = (id: unknown): id is string => typeof id === 'string' && /^alarm_control_panel\.[a-z0-9_]+$/.test(id);

/** The state as an AlarmState; anything else is `unknown`. */
export const alarmState = (stateObj: HassEntity): AlarmState => (ALARM_STATES.includes(stateObj.state as AlarmState) ? (stateObj.state as AlarmState) : 'unknown');

/** The modes the panel supports, in HA's order (the card then filters by its `modes` option). `trigger` is never offered. */
export const alarmModes = (stateObj: HassEntity): AlarmMode[] => {
  const features = Number(stateObj.attributes.supported_features) || 0;
  return ALARM_MODES.filter((m) => (features & m.feature) === m.feature).map((m) => m.mode);
};

/**
 * HA's code rule (plan 2.7.1): disarm needs a code when `code_format` is non-null; arm when `code_arm_required` and
 * `code_format`; both are skipped when `hasDefaultCode` (the registry `options.alarm_control_panel.default_code`).
 */
export const alarmNeedsCode = (stateObj: HassEntity, action: 'disarm' | AlarmMode, hasDefaultCode: boolean): boolean => {
  if (hasDefaultCode) return false;
  const format = stateObj.attributes.code_format;
  if (typeof format !== 'string' || format === '') return false;
  return action === 'disarm' ? true : stateObj.attributes.code_arm_required === true;
};

/** The glyph of one arm mode button (P5-ICO-7): home `house`, night `moon`, away `away`, vacation `plane`, custom bypass `shield`. */
export const MODE_GLYPH: Readonly<Record<AlarmMode, string>> = {
  armed_home: ICONS.house,
  armed_night: ICONS.moon,
  armed_away: ICONS.away,
  armed_vacation: ICONS.plane,
  armed_custom_bypass: ICONS.shield,
};

/**
 * Tile parts of an alarm panel entity (plan 2.7.3: compact only). Glyph `shield` for every state; tint from STATE_KIND
 * (armed modes neutral, arming and pending warn, triggered alert, disarmed, unavailable and unknown plain). The icon
 * opens the alarm card, so it is a button (label "Open {name}") except while unavailable.
 */
export const alarmTileParts: TilePartsProducer = (hass, stateObj, _now, options) => {
  const state = alarmState(stateObj);
  return {
    glyph: ICONS.shield,
    tint: kindTint('alarm_control_panel', state, options?.glass ?? 'dark'),
    icon: { button: true, label: t(hass, 'tile.iconShow', { name: partsName(stateObj, options) }), disabled: state === 'unavailable' },
    unavailable: state === 'unavailable' || state === 'unknown',
    sub: stateWord(hass, stateObj),
    steps: null,
  };
};
