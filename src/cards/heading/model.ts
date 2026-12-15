import { ICONS, classIcon, type HassEntity } from '@decibel95/liquid-core';
import { t } from '../../i18n';
import { domainOfId, iconOverride, genericActive } from '../../generic';
import { stateWord, type PartsHass } from '../../toggles';

/** What the heading's right side reads from an entity: the text of `right: text`, the figures of `right: figures`. */

/** The member entity ids of a group-like entity (a group, a light group, a switch group): its `entity_id` attribute. */
export function groupMembers(stateObj: HassEntity): string[] {
  const list = stateObj.attributes.entity_id;
  return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string' && id !== '') : [];
}

/**
 * The text of `right: text`. An entity with members (a group) reads "3 of 12 on": the members that are active in HA's
 * sense of the total. Any other entity shows HA's state word. Empty for an entity that does not exist.
 */
export function headingText(hass: PartsHass, entityId: string): string {
  const s = hass.states[entityId];
  if (!s) return '';
  const members = groupMembers(s);
  if (members.length === 0) return stateWord(hass, s);
  const on = members.filter((id) => {
    const m = hass.states[id];
    return m !== undefined && genericActive(domainOfId(id), m.state);
  }).length;
  return t(hass, 'heading.card.xOfYOn', { on, total: members.length });
}

/** One figure: the sensor's glyph, its name, and HA's value text with the unit; unavailable and unknown give the state word. */
export interface HeadingFigure {
  entityId: string;
  glyph: string;
  name: string;
  text: string;
}

/** The figures of the listed sensors, in order; an entity that does not exist is left out. */
export function headingFigures(hass: PartsHass, ids: readonly string[]): HeadingFigure[] {
  const out: HeadingFigure[] = [];
  for (const id of ids) {
    const s = hass.states[id];
    if (!s) continue;
    const cls = s.attributes.device_class;
    out.push({
      entityId: id,
      glyph: iconOverride(hass, id, s, undefined) ?? ICONS[classIcon(domainOfId(id) === 'binary_sensor' ? 'binary_sensor' : 'sensor', typeof cls === 'string' ? cls : undefined)],
      name: String(s.attributes.friendly_name ?? '') || id,
      text: stateWord(hass, s),
    });
  }
  return out;
}
