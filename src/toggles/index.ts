import { ICONS, stateKind, thresholdColour, type HassEntity } from '@decibel95/liquid-core';
import type { TemplateResult, nothing } from 'lit';
import { tileIconLabel } from '../i18n';
import { relativeTime, type SensorHass } from '../sensors';

/**
 * Toggle domains (plan 2.5), and the one shared `TileParts` shape every tile producer returns (H0 defines it once; H2
 * writes the producers in `src/toggles/`, `src/locks/` and `src/alarms/`, H1 calls them from the tile). H0 scaffold:
 * the types and signatures are final, the producer bodies are stubs that H2 replaces.
 */

/** The seven domains of the 0.6 toggle model (P5-CHO-19, P5-CHO-20). Not room members (P5-CHO-21 A). */
export type ToggleDomain = 'switch' | 'input_boolean' | 'automation' | 'script' | 'button' | 'input_button' | 'scene';

export const TOGGLE_DOMAINS: readonly ToggleDomain[] = ['switch', 'input_boolean', 'automation', 'script', 'button', 'input_button', 'scene'];

/** The hass slice the producers read: the sensor model's one (states, entities, locale, formatEntityState, config.time_zone). */
export type PartsHass = SensorHass;

/** One step button: its aria label and whether it is disabled (drawn at 0.3 by the core tile chrome). */
export interface StepPart {
  label: string;
  disabled: boolean;
}

/** What the tile draws for its entity, whatever the domain (the 0.5 single shape of `liquid-home-tile.ts`, moved here). */
export interface TileParts {
  /** The device glyph (an ICONS path). */
  glyph: string;
  /** The tint colour while on, open, opening or closing; null draws the plain button (closed, off, unavailable). */
  tint: string | null;
  /** The icon: a button (power, toggle, toggle tilt, Stop, press, run, lock) or a plain icon. */
  icon: { button: boolean; label: string; pressed?: boolean; disabled: boolean };
  /** The entity is unavailable (or missing): the icon is drawn at the unavailable power opacity. */
  unavailable: boolean;
  /** The colour of an untinted icon: fg2 (default), fg3 for a plain sensor (P4-CHO-32). */
  plain?: string;
  /** Sensors: the tint fades between bands (GD8, core bandMotion). */
  bandMotion?: boolean;
  /** Sensors: what sits where the steps sit (the tile sparkline), or nothing. */
  aside?: TemplateResult | typeof nothing;
  sub: string;
  /** The steps, or null where they are hidden (toggle domains, locks and alarms always null). */
  steps: {
    value: string | null;
    /** The readout between the steps: drawn (default), drawn in fg2 (muted), or none (step-only). */
    readout?: 'plain' | 'muted' | 'none';
    minus: StepPart;
    plus: StepPart;
  } | null;
}

/**
 * What a producer may be told besides the entity: the glass the tint is drawn on (default `dark`) and the tile's
 * display name for the icon's accessible name (default the friendly name, then the entity id). Optional, so the
 * H0 call `(hass, stateObj, now)` stays valid.
 */
export interface PartsOptions {
  glass?: 'dark' | 'light';
  name?: string;
}

/** The producer signature of every domain (toggle, lock, alarm): hass slice, the entity state, the clock (tests inject it), options. */
export type TilePartsProducer = (hass: PartsHass, stateObj: HassEntity, now?: Date, options?: PartsOptions) => TileParts;

/** The toggle domain of an entity id, or undefined. */
export function toggleDomain(entityId: unknown): ToggleDomain | undefined {
  if (typeof entityId !== 'string') return undefined;
  const domain = entityId.split('.')[0] as ToggleDomain;
  return TOGGLE_DOMAINS.includes(domain) && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(entityId) ? domain : undefined;
}

/** A raw state as text when HA has no word for it: underscores to spaces, first letter upper case. */
const humanize = (state: string): string => {
  const text = state.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** HA's own state word (`hass.formatEntityState`, translated per entity); without it the raw state humanized. */
export function stateWord(hass: PartsHass, stateObj: HassEntity): string {
  const text = hass.formatEntityState?.(stateObj);
  return typeof text === 'string' && text !== '' ? text : humanize(stateObj.state);
}

/** The tint of a domain's state through STATE_KIND: `active` the neutral, `warn` and `alert` their bands, `plain` none (P5-TOK-13). */
export function kindTint(domain: string, state: string, glass: 'dark' | 'light'): string | null {
  const kind = stateKind(domain, state);
  if (kind === 'plain') return null;
  return thresholdColour(kind === 'active' ? 'normal' : kind, glass);
}

/** The tile name used in icon labels: the option, else the friendly name, else the entity id. */
export const partsName = (stateObj: HassEntity, options?: PartsOptions): string =>
  options?.name ?? (typeof stateObj.attributes.friendly_name === 'string' && stateObj.attributes.friendly_name ? stateObj.attributes.friendly_name : stateObj.entity_id);

/** The glyph of each toggle domain (P5-ICO-7): `power`, and `play` for script and scene. */
export const TOGGLE_GLYPH: Readonly<Record<ToggleDomain, string>> = {
  switch: ICONS.power,
  input_boolean: ICONS.power,
  automation: ICONS.power,
  script: ICONS.play,
  button: ICONS.power,
  input_button: ICONS.power,
  scene: ICONS.play,
};

/** The timestamp-state domains: no persistent state, always plain (P5-COL-1). */
const TIMESTAMP_DOMAINS: readonly ToggleDomain[] = ['button', 'input_button', 'scene'];
export const isTimestampDomain = (domain: ToggleDomain): boolean => TIMESTAMP_DOMAINS.includes(domain);

/** The time a button, input_button or scene was last used, or undefined before the first use (state `unknown`, `unavailable`, anything not a date). */
export function pressedAt(stateObj: HassEntity): Date | undefined {
  if (stateObj.state === 'unknown' || stateObj.state === 'unavailable' || !/^\d{4}-\d{2}-\d{2}T/.test(stateObj.state)) return undefined;
  const d = new Date(stateObj.state);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** The icon label key per domain and running state (HA words first through the i18n layer, 2.4.8). */
const iconKey = (domain: ToggleDomain, on: boolean): string =>
  domain === 'script' ? (on ? 'tile.iconStop' : 'tile.iconRun') : domain === 'scene' ? 'tile.iconActivate' : domain === 'button' || domain === 'input_button' ? 'tile.iconPress' : 'tile.iconToggle';

/**
 * Tile parts of a toggle domain entity (plan 2.5). switch, input_boolean, automation and script tint the neutral while
 * on (a running script too) and are plain otherwise; button, input_button and scene are never tinted and show HA's
 * relative time ("Unknown" before the first use). Unavailable draws the unavailable look and disables the icon; unknown
 * draws it too, except for the timestamp domains where unknown just means never used.
 */
export const toggleTileParts: TilePartsProducer = (hass, stateObj, now = new Date(), options) => {
  const domain = toggleDomain(stateObj.entity_id) ?? 'switch';
  const stamp = isTimestampDomain(domain);
  const on = stateObj.state === 'on';
  const gone = stateObj.state === 'unavailable';
  const at = stamp ? pressedAt(stateObj) : undefined;
  return {
    glyph: TOGGLE_GLYPH[domain],
    tint: on && !stamp ? kindTint(domain, 'on', options?.glass ?? 'dark') : null,
    icon: { button: true, label: tileIconLabel(hass, iconKey(domain, on), partsName(stateObj, options)), ...(stamp || domain === 'script' ? {} : { pressed: on }), disabled: gone },
    unavailable: gone || (!stamp && stateObj.state === 'unknown'),
    sub: at ? relativeTime(hass, at, now) : stateWord(hass, stateObj),
    steps: null,
  };
};
