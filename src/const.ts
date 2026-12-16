import { pickerTag, type PickerKey, type PickerTags } from '@decibel95/liquid-core';

declare const __LH_VERSION__: string | undefined;

/** Card version, injected from package.json at build time (see vite.config.ts). */
export const VERSION: string = typeof __LH_VERSION__ === 'string' ? __LH_VERSION__ : 'dev';

/** The config schema version. Bump it together with a step in the card's migrate.ts. */
export const CONFIG_VERSION = 1;

/**
 * Docs base for the editor help links. Page scheme: `${DOCS_URL}/cards/<card>#<card>-<section>`,
 * with <card> one of light, cover, fan, media, sensor, device, lock, alarm, tile, badge, room, person, chips, heading, entity, vacuum, mower, valve, update, weather, camera, picture, todo, and for the climate cards
 * climate-dial, climate-tile, climate-badge, climate-cluster (src/editor/climate-dial.ts, helpLink).
 * Public docs site on GitHub Pages; must match the URLs in .github/ISSUE_TEMPLATE/config.yml
 */
export const DOCS_URL = 'https://decibel95.github.io/liquid-home';

/** Public repository and issue tracker; must match .github/ISSUE_TEMPLATE/config.yml and package.json. */
export const REPO_URL = 'https://github.com/decibel95/liquid-home';
export const ISSUES_URL = `${REPO_URL}/issues`;

/**
 * The keys of core's PICKER_ELEMENTS. Not read from PICKER_ELEMENTS itself: that would put the picker classes into
 * every bundle that reads const.ts (the sensor perf page, 225,000 bytes). The type checks the list is exactly core's
 * keys (test/editor/pickers-wiring.test.ts checks it against PICKER_ELEMENTS at run time too).
 */
const PICKER_KEYS = ['entity', 'area', 'device', 'label', 'icon', 'navigation'] as const satisfies readonly PickerKey[];
const pickerKeysComplete: Exclude<PickerKey, (typeof PICKER_KEYS)[number]> extends never ? true : never = true;
void pickerKeysComplete;

/**
 * The tag of every picker of the editors (entity, area, device, label, icon, navigation), core's pickerTag under the
 * `liquid-home-` prefix (plan 2.4). The one source: src/editor/pickers.ts defines them, the action editor passes them
 * to core, and TAGS lists them.
 */
export const PICKER_TAGS = Object.fromEntries(PICKER_KEYS.map((k) => [k, pickerTag('liquid-home', k)])) as PickerTags;

/** TAGS entries of the pickers, `<key>Picker` (navigationPicker is the navigation field), derived from PICKER_TAGS. */
const PICKER_ENTRIES = Object.fromEntries(Object.entries(PICKER_TAGS).map(([k, tag]) => [`${k}Picker`, tag])) as { readonly [K in PickerKey as `${K}Picker`]: string };

/** Custom element tag names: every tag liquid-home.js defines at load (plan 2.3, 4.2). */
export const TAGS = {
  light: 'liquid-home-light-card',
  lightEditor: 'liquid-home-light-card-editor',
  tile: 'liquid-home-tile',
  tileEditor: 'liquid-home-tile-editor',
  badge: 'liquid-home-badge',
  badgeEditor: 'liquid-home-badge-editor',
  room: 'liquid-home-room',
  roomEditor: 'liquid-home-room-editor',
  cover: 'liquid-home-cover-card',
  coverEditor: 'liquid-home-cover-card-editor',
  fan: 'liquid-home-fan-card',
  fanEditor: 'liquid-home-fan-card-editor',
  media: 'liquid-home-media-card',
  mediaEditor: 'liquid-home-media-card-editor',
  sensor: 'liquid-home-sensor-card',
  sensorEditor: 'liquid-home-sensor-card-editor',
  device: 'liquid-home-device-card',
  deviceEditor: 'liquid-home-device-card-editor',
  lock: 'liquid-home-lock-card',
  lockEditor: 'liquid-home-lock-card-editor',
  alarm: 'liquid-home-alarm-card',
  alarmEditor: 'liquid-home-alarm-card-editor',
  sheet: 'liquid-home-sheet',
  // Liquid Home 1.0 cards.
  person: 'liquid-home-person-card',
  personEditor: 'liquid-home-person-card-editor',
  chips: 'liquid-home-chips',
  chipsEditor: 'liquid-home-chips-editor',
  heading: 'liquid-home-heading',
  headingEditor: 'liquid-home-heading-editor',
  entity: 'liquid-home-entity-card',
  entityEditor: 'liquid-home-entity-card-editor',
  vacuum: 'liquid-home-vacuum-card',
  vacuumEditor: 'liquid-home-vacuum-card-editor',
  mower: 'liquid-home-mower-card',
  mowerEditor: 'liquid-home-mower-card-editor',
  valve: 'liquid-home-valve-card',
  valveEditor: 'liquid-home-valve-card-editor',
  update: 'liquid-home-update-card',
  updateEditor: 'liquid-home-update-card-editor',
  weather: 'liquid-home-weather-card',
  weatherEditor: 'liquid-home-weather-card-editor',
  camera: 'liquid-home-camera-card',
  cameraEditor: 'liquid-home-camera-card-editor',
  picture: 'liquid-home-picture-card',
  pictureEditor: 'liquid-home-picture-card-editor',
  todo: 'liquid-home-todo-card',
  todoEditor: 'liquid-home-todo-card-editor',
  // The climate cards keep Liquid Climate's tags and types, so existing dashboards keep working (Liquid Home 0.8).
  climateDial: 'liquid-climate-card',
  climateDialEditor: 'liquid-climate-card-editor',
  climateTile: 'liquid-climate-tile',
  climateTileEditor: 'liquid-climate-tile-editor',
  climateBadge: 'liquid-climate-badge',
  climateBadgeEditor: 'liquid-climate-badge-editor',
  climateCluster: 'liquid-climate-cluster',
  climateClusterEditor: 'liquid-climate-cluster-editor',
  climateSheet: 'liquid-climate-sheet',
  ...PICKER_ENTRIES,
} as const;

export type CardKey = 'light' | 'tile' | 'badge' | 'room' | 'cover' | 'fan' | 'media' | 'sensor' | 'device' | 'lock' | 'alarm' | 'person' | 'chips' | 'heading' | 'entity' | 'vacuum' | 'mower' | 'valve' | 'update' | 'weather' | 'camera' | 'picture' | 'todo';

/** The climate cards; their editors are Liquid Climate's (src/editor/climate-*.ts), not on the CardKey editor base. */
export type ClimateCardKey = 'climateDial' | 'climateTile' | 'climateBadge' | 'climateCluster';

/** `type:` values users write in YAML. */
export const CARD_TYPES: Record<CardKey | ClimateCardKey, string> = {
  light: `custom:${TAGS.light}`,
  tile: `custom:${TAGS.tile}`,
  badge: `custom:${TAGS.badge}`,
  room: `custom:${TAGS.room}`,
  cover: `custom:${TAGS.cover}`,
  fan: `custom:${TAGS.fan}`,
  media: `custom:${TAGS.media}`,
  sensor: `custom:${TAGS.sensor}`,
  device: `custom:${TAGS.device}`,
  lock: `custom:${TAGS.lock}`,
  alarm: `custom:${TAGS.alarm}`,
  person: `custom:${TAGS.person}`,
  chips: `custom:${TAGS.chips}`,
  heading: `custom:${TAGS.heading}`,
  entity: `custom:${TAGS.entity}`,
  vacuum: `custom:${TAGS.vacuum}`,
  mower: `custom:${TAGS.mower}`,
  valve: `custom:${TAGS.valve}`,
  update: `custom:${TAGS.update}`,
  weather: `custom:${TAGS.weather}`,
  camera: `custom:${TAGS.camera}`,
  picture: `custom:${TAGS.picture}`,
  todo: `custom:${TAGS.todo}`,
  climateDial: `custom:${TAGS.climateDial}`,
  climateTile: `custom:${TAGS.climateTile}`,
  climateBadge: `custom:${TAGS.climateBadge}`,
  climateCluster: `custom:${TAGS.climateCluster}`,
};

/**
 * The config schema version of one card type (Liquid Home 1.1, per-card versions): the weather card is at 2 (show_*
 * switches, rain_entity), every other card at CONFIG_VERSION. migrateConfig upgrades a config to this version, and the
 * card's stub, defaults and editor stamp it.
 */
export function configVersion(type: unknown): number {
  return type === CARD_TYPES.weather ? 2 : CONFIG_VERSION;
}
