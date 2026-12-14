import { haLocalize, humanize, translated, type I18nHass, type Vars } from '@decibel95/liquid-core';
import type { HassEntity } from '../types';
import { LOCALES, resolveLanguage, t as homeT } from '../../i18n';

export { flatten, rawLanguage, num, numAuto, haLocalize, humanize } from '@decibel95/liquid-core';
export type { Vars, I18nHass } from '@decibel95/liquid-core';
export { LOCALES, resolveLanguage };

/** The merged key of a climate key: ours live under `climate.` (src/i18n/index.ts), core's `core.*` keys stay as they are. */
export const climateKey = (key: string): string => (key.startsWith('core.') ? key : `climate.${key}`);

/**
 * The string for a climate `key` (as Liquid Climate wrote it: `dial.sending`, `mode.heat`) in the user's language, then
 * English, then the key itself as given (callers test for that: a water heater mode without a string). {name}
 * placeholders are filled from vars. `core.*` keys (passed in by core's editor blocks and writer) are looked up as they are.
 */
export function t(hass: I18nHass, key: string, vars?: Vars): string {
  const full = climateKey(key);
  if (LOCALES[resolveLanguage(hass)]?.[full] !== undefined || LOCALES.en[full] !== undefined) return homeT(hass, full, vars);
  // Not looked up as it is: an unknown climate key must not pick up another card's string of the same name (tile.on).
  return vars ? key.replace(/\{(\w+)\}/g, (m, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : m)) : key;
}

// ---- Home Assistant's own translations ---------------------------------------

const CLIMATE = 'component.climate.entity_component._';

/** HA's name for an hvac mode, or an empty string. */
export const haMode = (hass: I18nHass, id: string): string => haLocalize(hass, `${CLIMATE}.state.${id}`);

/** `action` is a humidifier's action attribute; its values share our hvacAction strings. */
export type OptionKind = 'fan_mode' | 'swing_mode' | 'swing_horizontal_mode' | 'preset_mode' | 'hvac_action' | 'action';

/** A value in one case with spaces and dashes as underscores: "Wind Nice" and "wind_nice" are the same value. */
const bare = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, '_');

/**
 * The name of a fan, swing, preset or hvac action value. Home Assistant's translation wins
 * (through the entity when one is at hand, else the component keys), then ours, then the value
 * made readable. Only a text that differs from the value counts as a translation.
 */
export function optionName(hass: I18nHass, kind: OptionKind, value: string, stateObj?: HassEntity): string {
  const viaEntity = stateObj ? hass?.formatEntityAttributeValue?.(stateObj, kind, value) : '';
  if (translated(viaEntity, value, kind)) return viaEntity;
  const component = kind === 'action' ? 'component.humidifier.entity_component._' : CLIMATE;
  const haKey = `${component}.state_attributes.${kind}.state.${value}`;
  const ha = haLocalize(hass, haKey);
  if (translated(ha, value, haKey)) return ha;
  const key = bare(value);
  const own = climateKey(kind === 'hvac_action' || kind === 'action' ? `hvacAction.${key}` : `option.${key}`);
  const text = LOCALES[resolveLanguage(hass)][own] ?? LOCALES.en[own];
  return text ?? humanize(value);
}
