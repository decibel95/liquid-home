import { ensureLiquidFont } from '@decibel95/liquid-core';
import { DOCS_URL, TAGS } from './const';

/** One entry of Home Assistant's card or badge picker. */
export interface PickerEntry {
  type: string;
  name: string;
  description: string;
  preview?: boolean;
  documentationURL?: string;
}

declare global {
  interface Window {
    customCards?: PickerEntry[];
    customBadges?: PickerEntry[];
  }
}

/** The picker entries, the one place they are made (names per D-16). English, as Liquid Climate's. */
export const PICKER = {
  light: {
    type: TAGS.light,
    name: 'Liquid Home light card',
    description: 'Glass card for one light: a big brightness pill with Brightness, White and Colour modes, and effects.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/light`,
  },
  cover: {
    type: TAGS.cover,
    name: 'Liquid Home cover card',
    description: 'Glass card for one cover: a big position pill with open, stop and close buttons, and tilt.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/cover`,
  },
  fan: {
    type: TAGS.fan,
    name: 'Liquid Home fan card',
    description: 'Glass card for one fan: a big speed pill with power, oscillate, direction and presets.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/fan`,
  },
  media: {
    type: TAGS.media,
    name: 'Liquid Home media card',
    description: 'Glass card for one media player: artwork behind the glass, playback buttons, a volume pill and a position bar.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/media`,
  },
  sensor: {
    type: TAGS.sensor,
    name: 'Liquid Home sensor card',
    description: 'Glass card for one sensor: the value, a line of its recent history and colours for thresholds.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/sensor`,
  },
  device: {
    type: TAGS.device,
    name: 'Liquid Home device card',
    description: 'Glass card for one device: all its entities in sections, with the battery in the header.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/device`,
  },
  lock: {
    type: TAGS.lock,
    name: 'Liquid Home lock card',
    description: 'Glass card for one lock: its state, a Lock or Unlock button, Open with a second tap, and a code field when the lock needs one.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/lock`,
  },
  alarm: {
    type: TAGS.alarm,
    name: 'Liquid Home alarm card',
    description: 'Glass card for one alarm control panel: its state, a button for each arm mode, Disarm, and a keypad when a code is needed.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/alarm`,
  },
  person: {
    type: TAGS.person,
    name: 'Liquid Home person card',
    description: 'Glass card for one person: their picture or the user glyph, with home, a zone name or away as the state.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/person`,
  },
  chips: {
    type: TAGS.chips,
    name: 'Liquid Home chips',
    description: 'A row of Liquid badges without a card behind them, one for each entity you choose.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/chips`,
  },
  heading: {
    type: TAGS.heading,
    name: 'Liquid Home heading',
    description: 'A heading for a dashboard section, set on the dashboard background, with an optional link.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/heading`,
  },
  entity: {
    type: TAGS.entity,
    name: 'Liquid Home entity card',
    description: 'One card for every domain without a Liquid card: a switch, a press button or a value, depending on the domain.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/entity`,
  },
  vacuum: {
    type: TAGS.vacuum,
    name: 'Liquid Home vacuum card',
    description: 'Glass card for one vacuum: start, pause, return to dock and fan speed.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/vacuum`,
  },
  mower: {
    type: TAGS.mower,
    name: 'Liquid Home mower card',
    description: 'Glass card for one lawn mower: start, pause and return to dock.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/mower`,
  },
  valve: {
    type: TAGS.valve,
    name: 'Liquid Home valve card',
    description: 'Glass card for one valve: open and close, with a position slider for valves that support a position.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/valve`,
  },
  update: {
    type: TAGS.update,
    name: 'Liquid Home update card',
    description: 'Glass card for one update: its versions, install with progress, skip and release notes.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/update`,
  },
  weather: {
    type: TAGS.weather,
    name: 'Liquid Home weather card',
    description: 'Glass card for one weather entity: the condition and temperature now, with the forecast and a rain block.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/weather`,
  },
  camera: {
    type: TAGS.camera,
    name: 'Liquid Home camera card',
    description: 'Glass card for one camera: a live stream when the camera supports it, otherwise a snapshot that refreshes, and full screen.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/camera`,
  },
  picture: {
    type: TAGS.picture,
    name: 'Liquid Home picture card',
    description: 'A picture as the card, from an image, a camera or a URL, with an optional entity badge on top.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/picture`,
  },
  todo: {
    type: TAGS.todo,
    name: 'Liquid Home to-do card',
    description: 'Glass card for one to-do list: check items off, add with the plus button and remove with the cross.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/todo`,
  },
  tile: {
    type: TAGS.tile,
    name: 'Liquid Home tile',
    description:
      'Glass row for a light, cover, fan, media player or sensor, a switch, helper, script, scene or button, a lock or an alarm panel, a number or a select: icon action, status, a slider, steps, a choice list or a line of its history, and the actions you choose. Tap to open its card as a sheet or its choice list.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/tile`,
  },
  badge: {
    type: TAGS.badge,
    name: 'Liquid Home badge',
    description:
      'Glass status pill for a light, cover, fan, media player or sensor, a switch, helper, script, scene or button, a lock or an alarm panel, a person, a vacuum, a number or a select, or any other entity: its state and level, with the name, state, icon, picture and colour you choose.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/badge`,
  },
  room: {
    type: TAGS.room,
    name: 'Liquid Home room',
    description: "The lights, covers, fans and media players of a room in one glass card: a tile for each, a strip for the selected one, a header power button for the lights, and the room's temperature, humidity and alerts from its sensors.",
    preview: true,
    documentationURL: `${DOCS_URL}/cards/room`,
  },
  // The climate cards, moved from Liquid Climate with their names, types and descriptions (Liquid Home 0.8).
  climateDial: {
    type: TAGS.climateDial,
    name: 'Liquid Climate',
    description: 'Glass dial for any climate entity, water heater or humidifier: setpoint and fan rings, modes, swing, presets and detected sensors.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/climate-dial`,
  },
  climateTile: {
    type: TAGS.climateTile,
    name: 'Liquid Climate tile',
    description: 'Compact glass row: power, status, target steppers. Tap to open the dial as a sheet.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/climate-tile`,
  },
  climateBadge: {
    type: TAGS.climateBadge,
    name: 'Liquid Climate badge',
    description: 'Glass status pill: room temperature, or Off, Paused or Error when that matters more.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/climate-badge`,
  },
  climateCluster: {
    type: TAGS.climateCluster,
    name: 'Liquid Climate cluster',
    description: 'Every climate entity in one glass card, grouped by floor or area, with a mode and target strip.',
    preview: true,
    documentationURL: `${DOCS_URL}/cards/climate-cluster`,
  },
} satisfies Record<string, PickerEntry>;

/**
 * Adds an entry unless one with its `type` is there (a second bundle, or the entries of an old liquid-climate.js still
 * loaded next to this one: the first one wins, as the first define does), as Liquid Climate's register().
 */
function register(list: PickerEntry[], entry: PickerEntry) {
  if (!list.some((c) => c.type === entry.type)) list.push(entry);
}

window.customCards = window.customCards || [];
for (const entry of [
  PICKER.light,
  PICKER.cover,
  PICKER.fan,
  PICKER.media,
  PICKER.sensor,
  PICKER.device,
  PICKER.lock,
  PICKER.alarm,
  PICKER.person,
  PICKER.chips,
  PICKER.heading,
  PICKER.entity,
  PICKER.vacuum,
  PICKER.mower,
  PICKER.valve,
  PICKER.update,
  PICKER.weather,
  PICKER.camera,
  PICKER.picture,
  PICKER.todo,
  PICKER.tile,
  PICKER.badge,
  PICKER.room,
  PICKER.climateDial,
  PICKER.climateTile,
  PICKER.climateBadge,
  PICKER.climateCluster,
])
  register(window.customCards, entry);
// Both badges are in both lists, as Liquid Climate did with its badge.
window.customBadges = window.customBadges || [];
register(window.customBadges, PICKER.badge);
register(window.customBadges, PICKER.climateBadge);

// The one ensureLiquidFont of the bundle, for every card (the climate cards' own call from Liquid Climate's index is gone).
// The Inter font ships next to the bundle (liquid-inter.woff2, copied there by the build and attached to the release),
// as the liquid-core README ("Font") describes. @vite-ignore keeps the runtime URL (no inlined font); the bundle's own
// query (HACS serves it as ?hacstag=...) is copied so a new release also refreshes the cached font.
// Contract with vite.config.ts: this file name must be a key of FONT_ASSETS (build output and the dev route
// /src/liquid-inter.woff2); test/font.test.ts checks it.
const u = new URL(/* @vite-ignore */ './liquid-inter.woff2', import.meta.url);
u.search = new URL(import.meta.url).search;
ensureLiquidFont(u.href);
