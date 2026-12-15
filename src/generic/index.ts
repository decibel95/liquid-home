import { NEW_ICONS } from '../icons';
import { ICONS, STATUS_COLORS, iconFor, thresholdColour, tone, type HassEntity } from '@decibel95/liquid-core';
import { stateWord, type PartsHass } from '../toggles';
import { genericActive } from './active';

export { genericActive, TIMESTAMP_STATE_DOMAINS } from './active';

/**
 * Badge model shared by the new domains (plan 2.3.1, 2.3.2): the one `BadgeParts` shape and the one producer signature
 * that person, vacuum, number, select and the generic state badge fill in. H1 writes person, vacuum and generic; H2
 * writes number and select.
 */

/** What a badge draws for its entity: the glyph (an ICONS path), the tint (null draws the plain badge), the value text. */
export interface BadgeParts {
  /** The glyph, or null when the entity has none (the generic badge without an icon draws the no-icon pill, D-15). */
  glyph: string | null;
  /** The tint colour of the glyph circle, or null for the plain circle. */
  tint: string | null;
  /** The state word (HA's `formatEntityState`). */
  value: string;
  /** The entity is unavailable or unknown: the badge draws the plain unavailable look. */
  unavailable: boolean;
}

/** The badge options a producer reads: the badge's `name` and `color` (P6-CHO-3 A), `icon` is resolved by the card. */
export interface BadgeProducerOptions {
  name?: string;
  color?: string;
}

/** The producer signature of every new badge domain: hass slice, the entity state, the glass the tint is drawn on. */
export type BadgeProducer = (hass: PartsHass, stateObj: HassEntity, glass: 'dark' | 'light', options?: BadgeProducerOptions) => BadgeParts;

/** The domain of an entity id (the part before the first dot). */
export const domainOfId = (entityId: string | undefined): string => (entityId ?? '').split('.')[0] ?? '';

/**
 * The kind of tint a badge circle draws (P6-CHO-3 A, P6-COL-4): `plain` the off grey, `neutral` the active tint, `warn`
 * and `alert` the fault bands, `entity` the colour of a lamp or a cover (never overridden).
 */
export type TintKind = 'plain' | 'neutral' | 'warn' | 'alert' | 'entity';

/**
 * The one function of the `color` option (P6-CHO-3 A with the fault rule P6-COL-4). `color` unset or `state` is the
 * domain's own mapping. Any other value replaces only the neutral active tint: the circle is neutral while the entity
 * is active in HA's `stateActive` sense and plain otherwise. `warn`, `alert` and an `entity` colour always win, so a low
 * battery, a vacuum error or a lamp colour is never hidden. No colour is added: the result is one of the existing kinds.
 * `active` is HA's sense of active; for a domain with its own mapping it is `kind !== 'plain'`.
 */
export function badgeTint(kind: TintKind, color: string | undefined, active: boolean): TintKind {
  if (kind === 'warn' || kind === 'alert' || kind === 'entity') return kind;
  if (color === undefined || color.trim() === '' || color.trim().toLowerCase() === 'state') return kind;
  return active ? 'neutral' : 'plain';
}

/** The colour of a tint kind on a glass: the neutral and the fault bands through thresholdColour(), `plain` and `entity` none. */
export const tintColour = (kind: TintKind, glass: 'dark' | 'light'): string | null =>
  kind === 'neutral' ? thresholdColour('normal', glass) : kind === 'warn' ? thresholdColour('warn', glass) : kind === 'alert' ? thresholdColour('alert', glass) : null;

/** The plain (inactive) circle colour on a glass: the status off grey. */
export const plainColour = (glass: 'dark' | 'light'): string => tone(STATUS_COLORS.off, glass);

/**
 * The glyph a badge draws before the domain's own: the badge `icon` (a Liquid key or a mapped `mdi:` name), then the
 * registry icon, then the entity's `icon` attribute, each through `iconFor()` (D-21, as the tile's `_glyph`). A name
 * outside the table is skipped, so an unknown name falls back and never draws a wrong glyph. Undefined when none maps.
 */
export function iconOverride(hass: PartsHass, entityId: string | undefined, stateObj: HassEntity | undefined, icon: string | undefined): string | undefined {
  const registry = (entityId ? (hass as unknown as { entities?: Record<string, { icon?: string | null } | undefined> }).entities?.[entityId]?.icon : undefined) ?? undefined;
  const key = iconFor(icon) ?? iconFor(registry) ?? iconFor(stateObj?.attributes.icon as string | undefined);
  return key ? ICONS[key] : undefined;
}

/** The glyph of a 1.0 domain that has a card of its own but only the generic badge: its card's glyph (the person and vacuum badges have producers). */
export const DOMAIN_BADGE_GLYPH: Readonly<Record<string, string>> = {
  lawn_mower: NEW_ICONS.sprout,
  weather: NEW_ICONS.cloudSun,
  camera: NEW_ICONS.cctv,
  image: NEW_ICONS.cctv,
  todo: NEW_ICONS.listTodo,
};

/**
 * The generic state badge for any other domain (D-15): HA's state word, a glyph only from the card `icon`, the registry
 * icon or the attribute icon (null otherwise, so the card draws the no-icon pill), and the tint per P6-CHO-3 A: without
 * `color` (or `state`) the shipped plain circle (a generic domain has no mapping of its own), with any other `color`
 * the neutral tint while `genericActive()` and plain otherwise. Unavailable and unknown stay plain first.
 */
export const genericBadgeParts: BadgeProducer = (hass, stateObj, glass, options) => {
  const domain = domainOfId(stateObj.entity_id);
  const unavailable = stateObj.state === 'unavailable' || stateObj.state === 'unknown';
  const kind = unavailable ? 'plain' : badgeTint('plain', options?.color, genericActive(domain, stateObj.state));
  return {
    glyph: iconOverride(hass, stateObj.entity_id, stateObj, undefined) ?? DOMAIN_BADGE_GLYPH[domain] ?? null,
    tint: tintColour(kind, glass),
    value: stateWord(hass, stateObj),
    unavailable,
  };
};

/**
 * The glyph path of an icon option that may name one of the 1.0 icons (`sprout`, `cloudSun`, `mdi:cloud-sun` and so on):
 * a key of LH_ICONS that core's ICONS does not have, written as the key or as the `mdi:` name in kebab case. Undefined
 * for anything else, so the caller goes on with core's `iconFor()`.
 */
export function lhIconPath(name: string | undefined): string | undefined {
  if (typeof name !== 'string') return undefined;
  const raw = name.trim().replace(/^mdi:/, '');
  const key = raw.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
  return Object.prototype.hasOwnProperty.call(NEW_ICONS, key) ? NEW_ICONS[key as keyof typeof NEW_ICONS] : undefined;
}
