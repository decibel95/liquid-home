import { normalizeAction, type ActionConfig, type ActionKey, type ActionName } from '@decibel95/liquid-core';
import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { normalizeConfig as normalizeLightConfig, type LightCardConfig } from '../light/config';
import { normalizeConfig as normalizeCoverConfig } from '../cover/config';
import { defaultConfig as fanDefaults, normalizeConfig as normalizeFanConfig } from '../fan/config';
import { defaultConfig as mediaDefaults, normalizeConfig as normalizeMediaConfig } from '../media/config';
import { defaultConfig as sensorDefaults, normalizeConfig as normalizeSensorConfig } from '../sensor/config';
import { normalizeConfig as normalizeLockConfig } from '../lock/config';
import { normalizeConfig as normalizeAlarmConfig } from '../alarm/config';
import type { Threshold } from '../../sensors';
import { normalizeConfig as normalizeClimateConfig, defaultConfig as climateDefaults } from '../../climate/config';
import { tileDomain, type TileDomain } from './text';

/** The bare tap values the 0.5 tile and badge offered (still valid as bare strings, D-28). */
export type TapAction = 'sheet' | 'more-info' | 'none';
export const TAP_ACTIONS: readonly TapAction[] = ['sheet', 'more-info', 'none'];

export const tapAction = (v: unknown, fallback: TapAction): TapAction => (TAP_ACTIONS.includes(v as TapAction) ? (v as TapAction) : fallback);

/** An action value as written in a config: a bare action name (`sheet`, `more-info`, `toggle`, ...) or HA's object (D-28). */
export type ActionValue = ActionName | ActionConfig;

/** The six action keys of the tile (P5-TOK-14, plan 2.4.8): body tap, hold, double tap and the same three on the icon. */
export const TILE_ACTION_KEYS: readonly ActionKey[] = ['tap_action', 'hold_action', 'double_tap_action', 'icon_tap_action', 'icon_hold_action', 'icon_double_tap_action'];

/** Tile size (P5-CHO-2 A): one grid row (56) or two (120). */
export type TileSize = 'compact' | 'default';
export const TILE_SIZES: readonly TileSize[] = ['compact', 'default'];

/** The control of the tile itself (P5-CHO-9): the thin bar or the row 2 slider, the steps, or nothing. */
export type TileControls = 'slider' | 'steps' | 'none';
export const TILE_CONTROLS: readonly TileControls[] = ['slider', 'steps', 'none'];

/** What the icon slot draws (P5-CHO-13). */
export type IconType = 'icon' | 'entity-picture' | 'none';
export const ICON_TYPES: readonly IconType[] = ['icon', 'entity-picture', 'none'];

/** An info line (P5-CHO-14 A, P5-CHO-32): `title` and `artist` only on a media player. */
export type InfoValue = 'name' | 'state' | 'last-changed' | 'last-updated' | 'none' | 'title' | 'artist';
export const INFO_VALUES: readonly InfoValue[] = ['name', 'state', 'last-changed', 'last-updated', 'none', 'title', 'artist'];

/** Options of the light, fan and media cards the tile passes on to the card it opens (0.5 shape, kept). */
export type SheetControls = LightCardConfig['controls'] & { presets?: boolean; sources?: boolean; sound_modes?: boolean };

/**
 * The tile opens the card of its entity's domain (light, cover, fan, media, sensor, lock or alarm card) as a sheet:
 * that card's options can sit here and are passed on (`controls` as an object of the light, fan and media cards,
 * `write_hold`, `look`, the sensor card's `thresholds` and `hours_to_show`). The 0.6 options (plan section 4) belong to
 * the tile only.
 */
export interface TileConfig extends Omit<LightCardConfig, 'type' | 'controls'> {
  type: string;
  /**
   * A string is the tile's own control (`slider`, `steps` or `none`, P5-CHO-9); an object keeps the 0.5 meaning, the
   * light card `modes` and `effects`, fan card `presets`, media card `sources` and `sound_modes` of the card it opens.
   */
  controls?: TileControls | SheetControls;
  /**
   * The card options of the card the tile opens (0.7, D-19): light `modes` and `effects`, fan `presets`, media `sources`
   * and `sound_modes`. Wins over an object `controls` (the 0.5 place), which is still read when this is absent.
   */
  card_controls?: SheetControls;
  /** `compact` (56) or `default` (120); absent resolves per domain (D-9). Lock and alarm tiles are always compact (GD17). */
  size?: TileSize;
  /** A Liquid icon key or an `mdi:` name from the fixed table (P5-CHO-12 A, P5-TOK-7). */
  icon?: string;
  icon_type?: IconType;
  primary_info?: InfoValue;
  secondary_info?: InfoValue;
  /** Numeric sensors: unset = automatic (compact from 250 px), true forces it from 206 px, false hides it (P5-CHO-8, P5-CHO-15 A). */
  show_sparkline?: boolean;
  /** Tap on the name and status. A bare name (`sheet`, `more-info`, `none`, ...) or HA's action object (P5-CHO-16 A). */
  tap_action?: ActionValue;
  hold_action?: ActionValue;
  double_tap_action?: ActionValue;
  icon_tap_action?: ActionValue;
  icon_hold_action?: ActionValue;
  icon_double_tap_action?: ActionValue;
  /** Sensor tiles: the tint bands and the sensor card's bands in the sheet (P4-CHO-31, D-15). */
  thresholds?: Threshold[];
  /** Sensor tiles: the tile sparkline window and the sensor card's in the sheet, 1 to 168 hours (D-8). */
  hours_to_show?: number;
}

/**
 * A config after normalizeConfig(): every option the tile reads is filled in. `tap_action` keeps the user's value
 * (a bare name or an object, D-28); the tile reads actions only through resolveAction().
 */
export type NormalizedTileConfig = TileConfig & { tap_action: ActionValue; write_hold: number; look: Required<LookConfig> };

export const defaultConfig = {
  type: CARD_TYPES.tile,
  entity: '',
  controls: { effects: true },
  write_hold: 10,
  tap_action: 'sheet' as ActionValue,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

const passThrough = (raw: RawConfig): RawConfig => ({ ...raw, look: withLook(raw.look && typeof raw.look === 'object' ? raw.look : undefined) });

/**
 * A climate, water heater or humidifier tile: the dial's options (sensors, controls, write delay, status entities) go
 * through the dial's own normalizer; `look` stays the Home look (the dial fills its tint), `write_hold` stays as written.
 */
function normalizeClimate(raw: RawConfig): RawConfig {
  const { look: _look, ...dial } = normalizeClimateConfig(raw);
  return { ...dial, look: withLook(raw.look && typeof raw.look === 'object' ? raw.look : undefined) };
}

/**
 * The card each domain opens in the sheet, and that card's normalizer for the options the tile passes on. The toggle
 * domains have no Liquid card: `sheet` runs `more-info` for them (D-13), so their options only pass through.
 */
const CARDS: Record<TileDomain, { type: string | null; normalize: (raw: RawConfig) => RawConfig }> = {
  light: { type: CARD_TYPES.light, normalize: normalizeLightConfig },
  cover: { type: CARD_TYPES.cover, normalize: normalizeCoverConfig },
  fan: { type: CARD_TYPES.fan, normalize: normalizeFanConfig },
  media: { type: CARD_TYPES.media, normalize: normalizeMediaConfig },
  sensor: { type: CARD_TYPES.sensor, normalize: normalizeSensorConfig },
  lock: { type: CARD_TYPES.lock, normalize: normalizeLockConfig },
  alarm: { type: CARD_TYPES.alarm, normalize: normalizeAlarmConfig },
  climate: { type: CARD_TYPES.climateDial, normalize: normalizeClimate },
  toggle: { type: null, normalize: passThrough },
  number: { type: null, normalize: passThrough },
  select: { type: null, normalize: passThrough },
};

/** The domain a config is for; a config without a valid entity reads as a light (the 0.2 tile). */
export const domainOf = (cfg: { entity?: unknown }): TileDomain => tileDomain(cfg.entity) ?? 'light';

/** Whether the domain has a Liquid card to open in the sheet (D-13: the toggle domains run more-info instead). */
export const hasSheetCard = (domain: TileDomain): boolean => CARDS[domain].type !== null;

/** The domains whose absent `size` is `default` (D-9: they had 0.5 configs; number and select by P6-CHO-12 A). Every other domain is compact. */
const DEFAULT_SIZED: readonly TileDomain[] = ['light', 'cover', 'fan', 'media', 'sensor', 'number', 'select'];

/** The size a tile draws: lock and alarm always compact (GD17); else the config's size; absent per domain (D-9). */
export function tileSize(cfg: { entity?: unknown; size?: unknown }): TileSize {
  const domain = domainOf(cfg);
  if (domain === 'lock' || domain === 'alarm') return 'compact';
  if (TILE_SIZES.includes(cfg.size as TileSize)) return cfg.size as TileSize;
  return DEFAULT_SIZED.includes(domain) ? 'default' : 'compact';
}

/** The tile's own control: the string `controls`, else steps at default size and none at compact (P5-CHO-9). */
export function tileControls(cfg: { entity?: unknown; size?: unknown; controls?: unknown }): TileControls {
  if (TILE_CONTROLS.includes(cfg.controls as TileControls)) return cfg.controls as TileControls;
  return tileSize(cfg) === 'default' ? 'steps' : 'none';
}

/** The body tap default (P5-CHO-17): the Liquid card in the sheet where the domain has one, else more-info. */
export const defaultTap = (domain: TileDomain): TapAction | 'choice' => (domain === 'select' ? 'choice' : hasSheetCard(domain) ? 'sheet' : 'more-info');

/** The hold default: a select holds into more-info (P6-CHO-11 A); every other domain has none (GD14). */
export const defaultHold = (domain: TileDomain): 'more-info' | undefined => (domain === 'select' ? 'more-info' : undefined);

/** An action value as written (string or object), or undefined when it is not one we accept. */
export function actionValue(v: unknown): ActionValue | undefined {
  if (normalizeAction(v) === undefined) return undefined;
  return typeof v === 'string' ? (v as ActionName) : { ...(v as ActionConfig) };
}

const isMap = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const pick = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (list.includes(v as T) ? (v as T) : undefined);

/** The 0.6 tile-only keys: read here, kept out of the sheet card's normalizer and out of its config. */
const TILE_KEYS = ['size', 'card_controls', 'icon', 'icon_type', 'primary_info', 'secondary_info', 'show_sparkline', ...TILE_ACTION_KEYS] as const;

/**
 * Migrated config with every default filled in. Unknown values fall back to their default (or are dropped where the
 * default depends on the domain or the width). The card options the tile passes on to its sheet (name, controls as an
 * object, write_hold, look; thresholds and hours_to_show for a sensor) go through the normalizer of the card it opens,
 * so a tile and the card it opens read them identically. `config_version` stays 1: every 0.6 option is additive.
 */
export function normalizeConfig(raw: RawConfig): NormalizedTileConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  const domain = domainOf(cfg);
  const card = CARDS[domain];
  const own: RawConfig = {};
  // The tile keys stay in place through the card's normalizer, so a config keeps its key order (byte-stable prune).
  const rest: RawConfig = { ...cfg };
  const ownControls = pick(cfg.controls, TILE_CONTROLS);
  // The card map: `card_controls` when it is a map, else a legacy object `controls` (read in place, never rewritten).
  const hasCardControls = isMap(cfg.card_controls);
  if (hasCardControls) rest.controls = cfg.card_controls;
  else if (typeof cfg.controls === 'string') rest.controls = undefined; // keeps its place (byte-stable prune)
  // A string is the tile's own: the card's normalizer never sees it, but the key keeps its place (byte-stable prune).
  const { type: _card, ...opts } = card.normalize({ ...rest, type: card.type ?? CARD_TYPES.light });
  const size = pick(cfg.size, TILE_SIZES);
  if (size) own.size = size;
  if (ownControls) own.controls = ownControls;
  if (typeof cfg.icon === 'string' && cfg.icon.trim()) own.icon = cfg.icon.trim();
  const iconType = pick(cfg.icon_type, ICON_TYPES);
  if (iconType) own.icon_type = iconType;
  for (const key of ['primary_info', 'secondary_info'] as const) {
    const v = pick(cfg[key], INFO_VALUES);
    if (v) own[key] = v;
  }
  if (typeof cfg.show_sparkline === 'boolean') own.show_sparkline = cfg.show_sparkline;
  for (const key of TILE_ACTION_KEYS) {
    if (key === 'tap_action') continue;
    const v = actionValue(cfg[key]);
    if (v !== undefined) own[key] = v;
  }
  const out: RawConfig = {
    type: cfg.type,
    ...opts,
    ...own,
    tap_action: actionValue(cfg.tap_action) ?? defaultTap(domain),
  };
  // An invalid tile value the card's normalizer passed through is dropped (its default depends on domain or width).
  for (const key of TILE_KEYS) if (key !== 'tap_action' && !(key in own)) delete out[key];
  if (typeof out.controls === 'string' && !ownControls) delete out.controls;
  if (hasCardControls) {
    // card_controls wins: the card's normalized map moves to it and a legacy object `controls` is ignored.
    out.card_controls = opts.controls;
    if (ownControls) out.controls = ownControls;
    else delete out.controls;
  }
  const hold = defaultHold(domain);
  if (hold && out.hold_action === undefined) out.hold_action = hold;
  return out as NormalizedTileConfig;
}

/** What openEntitySheet takes for the tile: the card of the entity's domain with the tile's card options. */
export interface TileSheetConfig extends Omit<TileConfig, 'tap_action' | 'controls'> {
  type: string;
  entity: string;
  controls?: SheetControls;
  [option: string]: unknown;
}

/** The card config the tile opens as a sheet: its card options without its own keys, typed by the entity's domain. */
export function sheetConfig(cfg: TileConfig): TileSheetConfig {
  const rest: RawConfig = { ...cfg };
  const cardMap = isMap(cfg.card_controls) ? cfg.card_controls : isMap(cfg.controls) ? cfg.controls : undefined;
  for (const key of TILE_KEYS) delete rest[key];
  delete rest.controls;
  if (cardMap) rest.controls = cardMap;
  return { ...rest, type: CARDS[domainOf(cfg)].type ?? CARD_TYPES.light } as TileSheetConfig;
}

/** The card defaults a tile's `controls` are pruned against: the fan and media cards' own, the light keys otherwise. */
const CONTROL_DEFAULTS: Partial<Record<TileDomain, object>> = { fan: fanDefaults.controls, media: mediaDefaults.controls };

/**
 * What an editor writes: only non-default options. A fan tile's `controls.presets: true` and a media tile's
 * `controls.sources` and `sound_modes: true` are their cards' defaults (the light keys stay as they were); a sensor
 * tile's `hours_to_show: 24` is the sensor card's default; `tap_action` is pruned against its domain default (P5-CHO-17).
 */
export const pruneConfig = (config: TileConfig): Partial<TileConfig> => {
  const domain = domainOf(config);
  if (domain === 'climate') {
    const { look: _look, ...dial } = climateDefaults(String(config.entity));
    return pruneDefaults(config, { ...defaultConfig, ...dial, look: defaultLook, tap_action: defaultTap(domain), controls: dial.controls, card_controls: dial.controls });
  }
  const base = { ...defaultConfig, tap_action: defaultTap(domain), ...(defaultHold(domain) && { hold_action: defaultHold(domain) }) };
  if (domain === 'sensor') return pruneDefaults(config, { ...base, hours_to_show: sensorDefaults.hours_to_show });
  const controls = CONTROL_DEFAULTS[domain];
  return pruneDefaults(config, controls ? { ...base, controls, card_controls: controls } : { ...base, card_controls: base.controls });
};
