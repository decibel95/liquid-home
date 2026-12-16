import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';

export type RoomSource = 'area' | 'list';
/** `full` is the card as before; `compact` is one tile for a home overview (1.0, P7-CHO-20 A). */
export type RoomLayout = 'full' | 'compact';

/**
 * The domains a room can hold (P2-CHO-17, P3-CHO-22), in display order: lights, covers, fans, media players, then (0.8)
 * climates, water heaters and humidifiers, which open the climate dial.
 */
export const ROOM_DOMAINS = ['light', 'cover', 'fan', 'media_player', 'climate', 'water_heater', 'humidifier'] as const;
export type RoomDomain = (typeof ROOM_DOMAINS)[number];
/** Without `domains` a room holds lights only, exactly as a 0.2 room (no config_version bump, plan section 4). */
export const DEFAULT_DOMAINS: RoomDomain[] = ['light'];

export interface RoomEntry {
  entity: string;
  name?: string;
}

export interface RoomConfig {
  type: string;
  title?: string;
  source: RoomSource;
  /** The domains this room shows (P2-CHO-17, P3-CHO-22): a subset of light, cover, fan, media_player, climate, water_heater and humidifier, default light only. */
  domains?: RoomDomain[];
  /** The area id, or (1.1) a list of area ids for one open space. A one-item list is written as a plain string. */
  area?: string | string[];
  /** The temperature and humidity line and (area rooms) the alert chips (P4-CHO-19 A). Default true; only `false` is written. */
  show_sensors?: boolean;
  /** 1.1: a sensor whose value the line shows as the temperature instead of the area mean. Both sources. */
  temperature_entity?: string;
  /** 1.1: a sensor whose value the line shows as the humidity instead of the area mean. Both sources. */
  humidity_entity?: string;
  power_entity?: string;
  /** `full` (default) or `compact`: one tile for a home overview. Only `compact` is written. */
  layout?: RoomLayout;
  /** Compact only: the path a tap on the tile goes to (a Home Assistant path such as `/lovelace/living-room`). Without one the tap opens the first member's card in the sheet. */
  navigation_path?: string;
  entities?: (string | RoomEntry)[];
  exclude?: string[];
  look?: LookConfig;
  config_version?: number;
}

export const defaultConfig = {
  type: CARD_TYPES.room,
  source: 'area',
  exclude: [] as string[],
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/**
 * The `domains` option as a clean subset in display order (light, cover, fan, media_player, climate, water_heater, humidifier): unknown values and repeats are dropped,
 * and a missing, empty or unusable list gives the default, lights only.
 */
export function roomDomains(raw: unknown): RoomDomain[] {
  const given = Array.isArray(raw) ? raw : [];
  const out = ROOM_DOMAINS.filter((d) => given.includes(d));
  return out.length ? out : [...DEFAULT_DOMAINS];
}

/** The `area` option as a clean list of area ids: a string gives one, a list is trimmed, emptied of blanks and repeats, order kept. Anything else gives none. */
export function roomAreas(raw: unknown): string[] {
  const given = Array.isArray(raw) ? raw : [raw];
  const out: string[] = [];
  for (const item of given) {
    const id = typeof item === 'string' ? item.trim() : '';
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** A sensor entity option as a trimmed id, or undefined when it is missing, not a string or blank. */
export function sensorOverride(raw: unknown): string | undefined {
  const id = typeof raw === 'string' ? raw.trim() : '';
  return id || undefined;
}

/** The `layout` option: `compact` only when it says so, anything else (missing, unknown) is the full card. */
export const roomLayout = (raw: unknown): RoomLayout => (raw === 'compact' ? 'compact' : 'full');

/** The `navigation_path` option as a trimmed path, or undefined when it is missing, not a string or blank. */
export function navigationPath(raw: unknown): string | undefined {
  const path = typeof raw === 'string' ? raw.trim() : '';
  return path || undefined;
}

/** `source` is inferred when missing: `entities` present gives `list`, otherwise `area`. */
export function normalizeConfig(raw: RawConfig): RoomConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  const source: RoomSource = cfg.source === 'area' || cfg.source === 'list' ? cfg.source : Array.isArray(cfg.entities) ? 'list' : 'area';
  const { layout, navigation_path, ...rest } = cfg;
  const path = navigationPath(navigation_path);
  return {
    ...rest,
    type: cfg.type,
    source,
    domains: roomDomains(cfg.domains),
    // Only a compact room carries the compact options: a full room reads, and writes, exactly as before 1.0.
    ...(roomLayout(layout) === 'compact' ? { layout: 'compact' as const, ...(path ? { navigation_path: path } : {}) } : {}),
    exclude: Array.isArray(cfg.exclude) ? cfg.exclude : [],
    look: withLook(cfg.look),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

/**
 * What an editor writes: only non-default options. A room card has no `entity`, so `source` is kept explicitly.
 * `layout` only when it is `compact`, `navigation_path` only with it and when it holds a path; `domains` is written only when it is not lights only; it stays out of defaultConfig, so a 0.2 config and its pruned
 * form are unchanged.
 */
export const pruneConfig = (config: RoomConfig): Partial<RoomConfig> => {
  const { domains, show_sensors, layout, navigation_path, temperature_entity, humidity_entity, ...rest } = pruneDefaults(config, defaultConfig);
  const shown = roomDomains(domains);
  const compact = roomLayout(layout) === 'compact';
  const path = navigationPath(navigation_path);
  const temperature = sensorOverride(temperature_entity);
  const humidity = sensorOverride(humidity_entity);
  // A list of one area is written as a plain string, an empty list is dropped; a string stays as it was (and where it was).
  if (Array.isArray(rest.area)) {
    const areas = roomAreas(rest.area);
    if (areas.length) rest.area = areas.length > 1 ? areas : areas[0];
    else delete rest.area;
  }
  return { ...rest, ...(temperature ? { temperature_entity: temperature } : {}), ...(humidity ? { humidity_entity: humidity } : {}), ...(compact ? { layout: 'compact' as const } : {}), ...(compact && path ? { navigation_path: path } : {}), ...(show_sensors === false ? { show_sensors } : {}), ...(domains && shown.join() !== DEFAULT_DOMAINS.join() ? { domains: shown } : {}), source: config.source };
};

/** The `entities` list as entries: a string is an entity id, an object carries an optional name. Anything else is dropped. */
export function roomEntries(config: Pick<RoomConfig, 'entities'>): RoomEntry[] {
  if (!Array.isArray(config.entities)) return [];
  const out: RoomEntry[] = [];
  for (const item of config.entities) {
    if (typeof item === 'string' && item) out.push({ entity: item });
    else if (item && typeof item === 'object' && typeof item.entity === 'string' && item.entity) {
      out.push(typeof item.name === 'string' && item.name ? { entity: item.entity, name: item.name } : { entity: item.entity });
    }
  }
  return out;
}
