import type { HomeAssistant } from '@decibel95/liquid-core';
import { t } from '../../i18n';
import { isLightEntity } from '../../lights';
import { isCoverEntity } from '../../covers';
import { isFanEntity } from '../../fans';
import { isMediaEntity } from '../../media';
import { domainOf as climateDomainOf, isSupportedEntity as isClimateLike } from '../../climate/domain';
import { DEFAULT_DOMAINS, ROOM_DOMAINS, roomAreas, roomEntries, type RoomConfig, type RoomDomain } from './config';
import { areaOf, entityName, isHiddenEntity } from '../../devices';

/** Moved to src/devices (plan 2.5), re-exported here for the room card; behaviour unchanged. */
export { areaOf, entityName, isHiddenEntity };

/** The registries a room reads: the same ones the Liquid Climate cluster groups its rooms by. */
type Registries = Pick<HomeAssistant, 'states' | 'entities' | 'devices' | 'areas'>;

export interface RoomMember {
  entity: string;
  /** The `name` override from `entities`, else the friendly name, else the entity id. */
  name: string;
}

/** Whether a room domain is one of the climate-like ones, which open the climate dial. */
export const isClimateRoomDomain = (d: RoomDomain | undefined): boolean => d === 'climate' || d === 'water_heater' || d === 'humidifier';

/** A light entity id: the one check of the light domain (src/lights). */
export const isLight = isLightEntity;

/** The room domain of an entity id (light, cover, fan, media_player, climate, water_heater or humidifier), or undefined for any other entity. */
export function domainOf(id: unknown): RoomDomain | undefined {
  if (isLightEntity(id)) return 'light';
  if (isCoverEntity(id)) return 'cover';
  if (isFanEntity(id)) return 'fan';
  if (isMediaEntity(id)) return 'media_player';
  if (isClimateLike(id)) return climateDomainOf(id);
  return undefined;
}

/**
 * Why a `list` entry cannot be a member of a room with these domains, as the setConfig error: the entity's own domain
 * when it is a cover, fan, media player, climate, water heater or humidifier the room does not show, else the domains the room accepts. Undefined when it is fine.
 */
export function entryError(id: string, domains: readonly RoomDomain[] = DEFAULT_DOMAINS): string | undefined {
  const d = domainOf(id);
  if (d && domains.includes(d)) return undefined;
  if (d) return `"${id}" in entities is a ${d}, and domains does not include ${d}`;
  const allowed = ROOM_DOMAINS.filter((x) => domains.includes(x));
  const list = allowed.length > 1 ? `${allowed.slice(0, -1).join(', ')} or ${allowed[allowed.length - 1]}` : allowed[0];
  return `"${id}" in entities is not a ${list}`;
}

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

/**
 * The members of the areas: every visible entity of an allowed domain whose own area or whose device's area is one of `areas` (counted once),
 * grouped by domain (lights, covers, fans, media players, climates, water heaters, humidifiers), each group by name. The configured `power_entity` is left out, since the
 * header button already stands for it.
 */
function areaEntities(hass: Partial<Registries>, areas: readonly string[], skip: string[], domains: readonly RoomDomain[] = DEFAULT_DOMAINS): string[] {
  const ids = new Set([...Object.keys(hass.states ?? {}), ...Object.keys(hass.entities ?? {})]);
  const rank = (id: string) => domains.indexOf(domainOf(id)!);
  return [...ids]
    .filter((id) => rank(id) >= 0 && !skip.includes(id) && !isHiddenEntity(hass, id) && areas.includes(areaOf(hass, id) as string))
    .sort((a, b) => rank(a) - rank(b) || byText(entityName(hass, a), entityName(hass, b)) || (a < b ? -1 : 1));
}

/**
 * The room's members in display order, of the configured `domains` only (default lights, as 0.2). `list`: the
 * `entities` in their own order. `area`: every entity of those domains in the area (its own area or its device's),
 * lights first, then covers, then fans, then media players, minus `exclude` and the power entity. No area and no entities: none, and the
 * card shows its placeholder.
 */
export function roomMembers(hass: Partial<Registries>, cfg: Pick<RoomConfig, 'source' | 'area' | 'entities' | 'exclude' | 'power_entity' | 'domains'>): RoomMember[] {
  const exclude = cfg.exclude ?? [];
  const domains = cfg.domains ?? DEFAULT_DOMAINS;
  if (cfg.source === 'list') {
    return roomEntries(cfg)
      .filter((e) => domains.includes(domainOf(e.entity)!) && !exclude.includes(e.entity))
      .map((e) => ({ entity: e.entity, name: e.name || entityName(hass, e.entity) }));
  }
  const areas = roomAreas(cfg.area);
  if (!areas.length) return [];
  const skip = [...exclude, ...(cfg.power_entity ? [cfg.power_entity] : [])];
  return areaEntities(hass, areas, skip, domains).map((id) => ({ entity: id, name: entityName(hass, id) }));
}

/** Nothing to show yet: an area card without an area, or a list without entities (the "choose an area" placeholder). */
export function needsSetup(cfg: Pick<RoomConfig, 'source' | 'area' | 'entities'>): boolean {
  return cfg.source === 'list' ? roomEntries(cfg).length === 0 : roomAreas(cfg.area).length === 0;
}

/** The header title: `title`, else the name of the first area (D-16, 1.1: a list of areas takes the first), else "Lights". */
export function roomTitle(hass: Partial<Registries> & { language?: string }, cfg: Pick<RoomConfig, 'title' | 'source' | 'area'>): string {
  if (cfg.title) return cfg.title;
  const first = cfg.source === 'area' ? roomAreas(cfg.area)[0] : undefined;
  if (first) return hass.areas?.[first]?.name ?? first;
  return t(hass, 'room.title');
}

/** The first area, by name, that holds a light: the picker's stub config. */
export function firstAreaWithLights(hass: Partial<Registries> | undefined): string | undefined {
  if (!hass?.areas) return undefined;
  const areas = Object.values(hass.areas).sort((a, b) => byText(a.name, b.name) || (a.area_id < b.area_id ? -1 : 1));
  return areas.find((a) => areaEntities(hass, [a.area_id], []).length > 0)?.area_id;
}
