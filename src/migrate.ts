import { configVersion, CARD_TYPES } from './const';
import { dropCode, type RawConfig } from './config';
import { STEPS as LIGHT_STEPS } from './cards/light/migrate';
import { STEPS as TILE_STEPS } from './cards/tile/migrate';
import { STEPS as BADGE_STEPS } from './cards/badge/migrate';
import { STEPS as ROOM_STEPS } from './cards/room/migrate';
import { STEPS as COVER_STEPS } from './cards/cover/migrate';
import { STEPS as FAN_STEPS } from './cards/fan/migrate';
import { STEPS as MEDIA_STEPS } from './cards/media/migrate';
import { STEPS as SENSOR_STEPS } from './cards/sensor/migrate';
import { STEPS as DEVICE_STEPS } from './cards/device/migrate';
import { STEPS as LOCK_STEPS } from './cards/lock/migrate';
import { STEPS as ALARM_STEPS } from './cards/alarm/migrate';
import { STEPS as PERSON_STEPS } from './cards/person/migrate';
import { STEPS as CHIPS_STEPS } from './cards/chips/migrate';
import { STEPS as HEADING_STEPS } from './cards/heading/migrate';
import { STEPS as ENTITY_STEPS } from './cards/entity/migrate';
import { STEPS as VACUUM_STEPS } from './cards/vacuum/migrate';
import { STEPS as MOWER_STEPS } from './cards/mower/migrate';
import { STEPS as VALVE_STEPS } from './cards/valve/migrate';
import { STEPS as UPDATE_STEPS } from './cards/update/migrate';
import { STEPS as WEATHER_STEPS } from './cards/weather/migrate';
import { STEPS as CAMERA_STEPS } from './cards/camera/migrate';
import { STEPS as PICTURE_STEPS } from './cards/picture/migrate';
import { STEPS as TODO_STEPS } from './cards/todo/migrate';
import { STEPS as CLIMATE_DIAL_STEPS } from './cards/climate-dial/migrate';
import { STEPS as CLIMATE_TILE_STEPS } from './cards/climate-tile/migrate';
import { STEPS as CLIMATE_BADGE_STEPS } from './cards/climate-badge/migrate';
import { STEPS as CLIMATE_CLUSTER_STEPS } from './cards/climate-cluster/migrate';

export type StepMap = Record<number, (c: RawConfig) => RawConfig>;

/** Each card owns its upgrade steps (keyed by the version they upgrade FROM), so one card's migration never touches another's. */
const BY_TYPE: Record<string, StepMap> = {
  [CARD_TYPES.light]: LIGHT_STEPS,
  [CARD_TYPES.tile]: TILE_STEPS,
  [CARD_TYPES.badge]: BADGE_STEPS,
  [CARD_TYPES.room]: ROOM_STEPS,
  [CARD_TYPES.cover]: COVER_STEPS,
  [CARD_TYPES.fan]: FAN_STEPS,
  [CARD_TYPES.media]: MEDIA_STEPS,
  [CARD_TYPES.sensor]: SENSOR_STEPS,
  [CARD_TYPES.device]: DEVICE_STEPS,
  [CARD_TYPES.lock]: LOCK_STEPS,
  [CARD_TYPES.alarm]: ALARM_STEPS,
  [CARD_TYPES.person]: PERSON_STEPS,
  [CARD_TYPES.chips]: CHIPS_STEPS,
  [CARD_TYPES.heading]: HEADING_STEPS,
  [CARD_TYPES.entity]: ENTITY_STEPS,
  [CARD_TYPES.vacuum]: VACUUM_STEPS,
  [CARD_TYPES.mower]: MOWER_STEPS,
  [CARD_TYPES.valve]: VALVE_STEPS,
  [CARD_TYPES.update]: UPDATE_STEPS,
  [CARD_TYPES.weather]: WEATHER_STEPS,
  [CARD_TYPES.camera]: CAMERA_STEPS,
  [CARD_TYPES.picture]: PICTURE_STEPS,
  [CARD_TYPES.todo]: TODO_STEPS,
  [CARD_TYPES.climateDial]: CLIMATE_DIAL_STEPS,
  [CARD_TYPES.climateTile]: CLIMATE_TILE_STEPS,
  [CARD_TYPES.climateBadge]: CLIMATE_BADGE_STEPS,
  [CARD_TYPES.climateCluster]: CLIMATE_CLUSTER_STEPS,
};

/** Configs without a `config_version` are stamped silently (0 -> 1); unknown types only get the stamp. */
const STAMP: StepMap = { 0: (c) => ({ ...c, config_version: 1 }) };

/**
 * Upgrade a raw config to its card's version (configVersion: the weather card 2, every other card CONFIG_VERSION) by
 * the card's own steps. First the shared normaliser drops a `code` key from
 * every card (plan 2.15: no option holds a code), so no card ever keeps or passes one on.
 */
export function migrateConfig(raw: RawConfig): RawConfig {
  let cfg: RawConfig = dropCode({ ...raw });
  const steps = BY_TYPE[String(cfg.type)] ?? STAMP;
  let version = typeof cfg.config_version === 'number' ? cfg.config_version : 0;
  const target = configVersion(cfg.type);
  while (version < target) {
    const step = steps[version];
    if (!step) break;
    cfg = step(cfg);
    const next = typeof cfg.config_version === 'number' ? cfg.config_version : version + 1;
    // A step that does not advance the version would loop forever.
    if (next <= version) break;
    version = next;
  }
  return cfg;
}
