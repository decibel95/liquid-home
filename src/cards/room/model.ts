import { iconFor, ICONS, num, PALETTE, TILE, tone, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { t } from '../../i18n';
import { colourOf, COLOUR_MODES, lightView, membersOn, neutralColour, type Glass, type LightPatch, type LightView } from '../../lights';
import { coverColour, coverGlyph, coverSub, coverTileSub, hasPositionBit, isCoverActive, isCoverUnavailable, positionOf } from '../../covers';
import { fanColour, fanReadout, fanSub, fanView, type FanPatch, type FanView } from '../../fans';
import { isMediaLit, mediaStateWord, mediaTileSub, mediaView, type MediaPending, type MediaView } from '../../media';
import { climateFace } from '../tile/climate';
import { DEFAULT_DOMAINS, roomAreas, type RoomDomain } from './config';
import type { RoomMember } from './members';
import type { AlertChip, AttentionChip, SensorLineItem } from './sensors';

type Hass = Pick<HomeAssistant, 'states'> & { language?: string; locale?: { language?: string } };

/** What every room tile shows, whatever the domain (P2-CHO-19): name, glyph, big value, status, on or off. */
interface TileView {
  member: RoomMember;
  stateObj?: HassEntity;
  /** The room tile glyph: bulb, blinds or door, fan, speaker. */
  glyph: keyof typeof ICONS;
  available: boolean;
  /** Counts for the summary and tints the icon: a light or fan on, a cover open or moving, a player playing or buffering (or an on/off-only player in on, isMediaLit). */
  on: boolean;
  /** Big tile text (the prototype's roomValue). */
  value: string;
  /** The unit after the value ("%"), empty otherwise. */
  unit: string;
  /** Footer and strip subline. */
  status: string;
  /** Icon colour while on; the card draws var(--lc-fg3) while off, closed or unavailable. */
  colour: string;
}

/** A cover member: the tile follows the motor (HA's position), never a held value (Q6 a). */
export interface CoverMemberView extends TileView {
  domain: 'cover';
}

/** A fan member, with the shared fan view (src/fans) and the writer's optimistic values on top. */
export interface FanMemberView extends TileView {
  domain: 'fan';
  /** The shared fan view, undefined when the entity does not exist. */
  fan?: FanView;
}

/** A media player member, with the shared media view (src/media) and the writer's pending values on top. */
export interface MediaMemberView extends TileView {
  domain: 'media_player';
  /** The shared media view; for a missing entity it reads as unavailable. */
  media: MediaView;
  /** The state word ("Playing", "Paused", "Off", "Unavailable"), the second part of the tile's aria label. */
  stateWord: string;
}

/** A climate, water heater or humidifier member (0.8): the room tile shows the current figure and the state word; it has no strip controls, the sheet is the dial. */
export interface ClimateMemberView extends TileView {
  domain: 'climate';
  /** The mode glyph (an ICONS path): it follows the mode, so it is not a fixed key. */
  path: string;
  /** The target ("22°"), or null when the mode has none. */
  target: string | null;
  /** The entity reports a current figure; without one `value` is the "--" placeholder the tile draws. */
  hasFigure: boolean;
}

/** One member of any domain. */
export type RoomView = MemberView | CoverMemberView | FanMemberView | MediaMemberView | ClimateMemberView;

/** What a room tile and the strip show for one light: the shared light view plus the room card's texts. */
export interface MemberView {
  domain: 'light';
  glyph: 'bulb';
  member: RoomMember;
  stateObj?: HassEntity;
  /** The shared light view (src/lights), undefined when the entity does not exist. */
  light?: LightView;
  available: boolean;
  on: boolean;
  /** supported_color_modes is only onoff: no level, no steps (CHO-10). */
  onOffOnly: boolean;
  /** A light group (an entity_id list): drawn in the neutral (CHO-4). */
  group: boolean;
  /** Brightness percent 1 to 100 while on and dimmable, else null. */
  pct: number | null;
  /** Big tile text: the level, "On" for an on/off-only light, "Off", or "--" (CHO-11). */
  value: string;
  /** The unit after the level ("%"), empty otherwise. */
  unit: string;
  /** Footer and strip subline: "On", "On, 2631 K", "Off", "Unavailable", or "2 of 3 on" for a group. */
  status: string;
  /** Icon colour while on (COL-1, CHO-1 B, CHO-4); the card draws var(--lc-fg3) while off. */
  colour: string;
  /** Strip mode buttons: what the light supports and which one is active. */
  white: boolean;
  colourMode: boolean;
  whiteActive: boolean;
  colourActive: boolean;
}

/**
 * The view of one member, from the shared light view (src/lights) with the shared writer's held and pending values
 * (`local`) on top, so a step or power change from any card shows here at once.
 */
export function memberView(hass: Hass, member: RoomMember, glass: Glass, local: LightPatch = {}): MemberView {
  const s = hass.states[member.entity];
  const v = s ? lightView(s, local) : undefined;
  const available = !!v?.available;
  const on = !!v?.on;
  const pct = v?.level ?? null;
  const value = !available ? '--' : !on ? t(hass, 'core.off') : pct === null ? t(hass, 'room.on') : String(pct);
  let status: string;
  if (!v || !available) status = t(hass, 'core.unavailable');
  else if (v.group) status = t(hass, 'room.summary', { n: membersOn(hass.states, v), total: v.members.length });
  else if (!on) status = t(hass, 'core.off');
  else status = v.kelvin !== null ? t(hass, 'room.onKelvin', { kelvin: num(hass as HomeAssistant, Math.round(v.kelvin), 0) }) : t(hass, 'room.on');
  const whiteActive = on && v!.colorMode === 'color_temp';
  return {
    domain: 'light',
    glyph: 'bulb',
    member,
    stateObj: s,
    light: v,
    available,
    on,
    onOffOnly: !!v?.onoff,
    group: !!v?.group,
    pct,
    value,
    unit: pct === null ? '' : '%',
    status,
    colour: v ? colourOf(v, glass) : neutralColour(glass),
    white: !!v?.supportsWhite,
    colourMode: !!v?.supportsColour,
    whiteActive,
    colourActive: on && !whiteActive && !!v?.supportsColour && COLOUR_MODES.includes(v!.colorMode ?? ''),
  };
}

/**
 * A cover tile (prototype roomValue and roomSub): the position in percent on a cover that reports one, else the state
 * word; the tile subline with the tilt; blinds, or a door for the door, garage and gate classes (P2-CHO-7).
 */
export function coverMemberView(hass: Hass, member: RoomMember, glass: Glass): CoverMemberView {
  const s = hass.states[member.entity];
  const available = !isCoverUnavailable(s);
  const p = positionOf(s);
  const pct = available && hasPositionBit(s) && p !== null;
  return {
    domain: 'cover',
    member,
    stateObj: s,
    glyph: coverGlyph(s),
    available,
    on: isCoverActive(s),
    value: !available ? '--' : pct ? String(Math.round(p!)) : coverSub(hass, s),
    unit: pct ? '%' : '',
    status: coverTileSub(hass, s),
    colour: coverColour(glass),
  };
}

/**
 * A fan tile (prototype roomValue and roomSub): the card readout's value (the speed in percent, Off, the preset, On or
 * "--") with the shared writer's held and pending values (`local`) on top, and the fan subline.
 */
export function fanMemberView(hass: Hass, member: RoomMember, glass: Glass, local: FanPatch = {}): FanMemberView {
  const s = hass.states[member.entity];
  const v = s ? fanView(s, local) : undefined;
  const h = hass as HomeAssistant;
  const r = v ? fanReadout(h, v) : { big: '--', unit: '' };
  return {
    domain: 'fan',
    member,
    stateObj: s,
    fan: v,
    glyph: 'fan',
    available: !!v?.available,
    on: !!v?.on,
    value: r.big,
    unit: r.unit,
    status: v ? fanSub(h, v) : t(hass, 'core.unavailable'),
    colour: fanColour(glass),
  };
}

/**
 * A media player tile (P3-CHO-23): the speaker glyph, tinted in the neutral (P3-COL-1) while playing or buffering (or an
 * on/off-only player in on, isMediaLit: it counts as active); the
 * value is the volume in percent for a player with VOLUME_SET while it is on (active), else the state word, "--" while
 * unavailable; the footer is the tile subline. No artwork: the room keeps its single glass surface.
 */
export function mediaMemberView(hass: Hass, member: RoomMember, glass: Glass, pending?: MediaPending): MediaMemberView {
  const s = hass.states[member.entity];
  const v = mediaView(s, { entityId: member.entity, pending });
  const word = mediaStateWord(hass, v);
  const volume = v.available && v.kind === 'volume' && v.volume != null;
  return {
    domain: 'media_player',
    member,
    stateObj: s,
    media: v,
    stateWord: word,
    glyph: 'speaker',
    available: v.available,
    on: isMediaLit(v),
    value: !v.available ? '--' : volume ? String(v.volume) : word,
    unit: volume ? '%' : '',
    status: mediaTileSub(hass, v),
    colour: tone(PALETTE.neutral, glass),
  };
}

/**
 * A climate-like tile (0.8): the thermometer-style face of the climate tile, as the room's own tile. The big value is the
 * current figure with its unit ("21.4" and "°"), "--" while unavailable; the footer is the climate tile's state line.
 * `on` is a running mode (not off), so the summary counts it as active.
 */
export function climateMemberView(hass: Hass, member: RoomMember, glass: Glass): ClimateMemberView {
  const s = hass.states[member.entity];
  const face = climateFace(hass as HomeAssistant, s, glass, member.entity);
  return {
    domain: 'climate',
    member,
    stateObj: s,
    glyph: 'flame',
    path: face.glyph,
    available: !face.unavailable,
    on: face.tint !== null,
    value: face.value ?? '--',
    unit: face.value === null ? '' : face.unit,
    status: face.sub,
    colour: face.tint ?? neutralColour(glass),
    target: face.target,
    hasFigure: face.value !== null,
  };
}

/**
 * The header summary (D-9, P3-CHO-25): a room of lights only keeps "2 of 3 on"; a room with a cover, a fan or a media
 * player reads "3 of 5 active", counting lights on, covers open or moving, fans on, and players playing or buffering (an on/off-only player in on counts).
 */
export function roomSummary(hass: Hass, views: RoomView[]): string {
  const key = views.every((v) => v.domain === 'light') ? 'room.summary' : 'room.summaryActive';
  return t(hass, key, { n: views.filter((v) => v.on).length, total: views.length });
}

/** The single call the header power button sends, or null when there is nothing to switch. */
export interface PowerCall {
  service: 'turn_on' | 'turn_off';
  entity_id: string | string[];
}

/**
 * The header power button (plan 2.5, prototype `RM.pwr`). The room counts as on when its `power_entity` is on, or,
 * without one (or while that entity has no on/off state yet), when any member is on: the rule of a Home Assistant light
 * group and of the prototype's group view. A press while on turns everything off, otherwise everything on, in ONE call:
 * to `power_entity` when set, else to every available member at once. Unavailable members are left out of the call
 * (Home Assistant skips them anyway); with none available, or an unavailable power entity, the button is disabled.
 */
export function powerState(hass: Hass, views: MemberView[], powerEntity?: string): { on: boolean; disabled: boolean; call: PowerCall | null } {
  const ps = powerEntity ? hass.states[powerEntity] : undefined;
  const known = ps?.state === 'on' || ps?.state === 'off';
  const on = powerEntity && known ? ps!.state === 'on' : views.some((v) => v.on);
  const service = on ? 'turn_off' : 'turn_on';
  if (powerEntity) {
    const disabled = !ps || ps.state === 'unavailable';
    return { on, disabled, call: disabled ? null : { service, entity_id: powerEntity } };
  }
  const ids = views.filter((v) => v.available).map((v) => v.member.entity);
  return { on, disabled: ids.length === 0, call: ids.length ? { service, entity_id: ids } : null };
}

/**
 * Whether the room has a power button: the lights domain is shown and there is a light (or a power entity). Rooms
 * without lights have none (P2-CHO-17); the compact tile follows the same rule (P7-COL-10).
 */
export function showsPower(domains: readonly RoomDomain[] | undefined, lightCount: number, powerEntity?: string): boolean {
  return (domains ?? DEFAULT_DOMAINS).includes('light') && (lightCount > 0 || !!powerEntity);
}

// ---- Compact layout (1.0, P7-CHO-20 A) --------------------------------------------------------------------------

/** Below this card width (px) the compact tile is the half width variant: the slot is the lights button, the alert a glyph. The tile's own fold width. */
export const COMPACT_HALF_BELOW = TILE.foldBelow;

/** The alert the compact tile shows: the most severe one of the room (CHO-20 A). */
export interface CompactAlert {
  entity: string;
  /** The alert's own name, the first part of the pill's accessible name. */
  name: string;
  /** The state word the pill shows ("Wet", "Jammed"). */
  state: string;
  /** `alert` or `warn`: the glyph colour (a threshold colour, never the text). */
  kind: 'alert' | 'warn';
  /** The glyph path. */
  icon: string;
  /** The card its tap opens in the sheet. */
  card: 'sensor' | 'alarm' | 'lock';
}

/**
 * The one alert of the compact tile (CHO-20 A): the first alert of the binary sensors (all `alert`, by name), else the
 * first attention chip of kind `alert` (triggered alarm, jammed lock), else the first of kind `warn` (unlocked lock),
 * each list in the order the full card draws it. `iconOf` gives the glyph of a binary sensor chip. Null without any.
 */
export function compactAlert(hass: Hass, chips: readonly AlertChip[], attention: readonly AttentionChip[], iconOf: (entity: string) => string): CompactAlert | null {
  const sensor = chips[0];
  if (sensor) return { entity: sensor.entity, name: sensor.name, state: sensor.state, kind: 'alert', icon: iconOf(sensor.entity), card: 'sensor' };
  const chip = attention.find((c) => c.kind === 'alert') ?? attention.find((c) => c.kind === 'warn');
  if (!chip) return null;
  return { entity: chip.entity, name: chip.name, state: chip.state || t(hass, chip.wordKey), kind: chip.kind, icon: chip.icon, card: chip.card };
}

/**
 * The compact sub line: "2 of 3 on" (half width: "2 of 3") of the room's lights, and only while at least one is on, so a
 * room with its lights off, or without lights, has none (CHO-20 A).
 */
export function compactSub(hass: Hass, lights: readonly Pick<MemberView, 'on'>[], half: boolean): string {
  const n = lights.filter((v) => v.on).length;
  if (n === 0) return '';
  return t(hass, half ? 'room.compactHalf' : 'room.summary', { n, total: lights.length });
}

/** Row 2 of the compact tile (K-3 A): the temperature figure with its icon, the humidity figure, the gap between them and the alert button with its gap (px, from the gate 2 prototype). */
export const COMPACT_FIT = { temperature: 58, humidity: 50, gap: 14, alert: 52, inset: 26 } as const;

/**
 * The figures of the compact tile: temperature, then humidity. The humidity stays while both figures (and the alert
 * button, when there is one) fit in row 2, the tile width less 26; otherwise the alert goes first and the temperature
 * stays alone (K-3 A, no fixed width thresholds). A width of zero (not measured yet) keeps both.
 */
export function compactFigures(items: readonly SensorLineItem[], width: number, hasAlert: boolean): SensorLineItem[] {
  if (items.length < 2 || width <= 0) return [...items];
  const need = items.reduce((sum, i) => sum + COMPACT_FIT[i.kind], 0) + COMPACT_FIT.gap * (items.length - 1) + (hasAlert ? COMPACT_FIT.alert : 0);
  return need > width - COMPACT_FIT.inset ? items.slice(0, 1) : [...items];
}

/** Whether a measured card width (px) is the half width variant. Zero (not measured yet) is the full width variant. */
export const compactHalf = (width: number): boolean => width > 0 && width < COMPACT_HALF_BELOW;

/** The glyph of the compact slot: the icon of the (first) area when it is one of ours, else the house. */
export function compactGlyph(hass: Pick<HomeAssistant, 'areas'>, areas: string | readonly string[] | undefined): string {
  const area = roomAreas(areas)[0];
  const icon = (area ? (hass.areas?.[area] as { icon?: string | null } | undefined)?.icon : undefined) ?? undefined;
  const key = iconFor(icon);
  return ICONS[key ?? 'house'];
}

/** The compact tile's heights: one grid row (56) without figures and alert, else the default two rows (120). */
export const COMPACT_HEIGHT = { plain: TILE.compact.height, full: TILE.default.height } as const;

/** The grid rows the tile fills (K-1 D): 1 gives the 56 px tile, 2 the 120 px tile, `auto` the natural height of 1.0. */
export type CompactRows = 'auto' | 1 | 2;

/** Below this tile width (px) a rows 1 tile gives the lights slot to an active alert (the lights then go through more-info). */
export const COMPACT_ALERT_SLOT_BELOW = 130;

/**
 * The rows the tile is in, from the measured height of the card and the height it would have by itself (`natural`, the
 * auto height). A height equal to the natural one, or not measured (0), is `auto`: the tile looks the same in either
 * case. Else a measured height under the middle of 56 and 120 is rows 1, otherwise rows 2 (HA's max_rows is 2).
 */
export function compactRows(measured: number, natural: number): CompactRows {
  if (!(measured > 0) || Math.abs(measured - natural) < 1) return 'auto';
  return measured < (COMPACT_HEIGHT.plain + COMPACT_HEIGHT.full) / 2 ? 1 : 2;
}

/** The tile height for the rows: 56 for rows 1, 120 for rows 2, and for auto 56 without figures and alert, else 120. */
export function compactHeight(rows: CompactRows, hasContent: boolean): number {
  if (rows === 1) return COMPACT_HEIGHT.plain;
  if (rows === 2) return COMPACT_HEIGHT.full;
  return hasContent ? COMPACT_HEIGHT.full : COMPACT_HEIGHT.plain;
}

/** Where the alert sits: not at all, the pill in row 2, a 44 px button in row 1 (rows 1), or that button in the place of the lights slot (rows 1 under 130 px). */
export type CompactAlertPlace = 'none' | 'row2' | 'row1' | 'slot';

export function compactAlertPlace(alert: CompactAlert | null, rows: CompactRows, width: number): CompactAlertPlace {
  if (!alert) return 'none';
  if (rows !== 1) return 'row2';
  return width > 0 && width < COMPACT_ALERT_SLOT_BELOW ? 'slot' : 'row1';
}

export interface CompactView {
  /** Empty while no light is on. */
  sub: string;
  /** Row 2 figures; none at rows 1 (the tile has no row 2). */
  figures: SensorLineItem[];
  alert: CompactAlert | null;
  /** Where the alert is drawn. */
  alertPlace: CompactAlertPlace;
  /** "No sensors" in row 2 (K-2 B): rows 2, an area room with its sensors on, and neither figures nor alert. A list room never has it. */
  noSensors: boolean;
  /** The power button (right side, or the slot at half width) exists. */
  power: boolean;
  /** The power state, the tint (one accent per state, neutral) and the call; shared with the full card's power. */
  powerState: ReturnType<typeof powerState>;
  /** 56 or 120, from the rows. */
  height: number;
  /** The height the tile has by itself (rows `auto`): what the measured card height is compared with. */
  natural: number;
  /** The half width variant. */
  half: boolean;
}

/** What the compact tile shows, from the room's lights and its sensor reads (CHO-20 A, COL-10, 1.1 K-1 D to K-3 A). */
export function compactView(
  hass: Hass,
  o: {
    lights: MemberView[];
    domains: readonly RoomDomain[] | undefined;
    powerEntity?: string;
    figures: readonly SensorLineItem[];
    chips: readonly AlertChip[];
    attention: readonly AttentionChip[];
    iconOf: (entity: string) => string;
    half: boolean;
    /** The measured tile width, 0 before the first measure. */
    width?: number;
    /** The rows of the grid cell, `auto` when unknown. */
    rows?: CompactRows;
    /** An area room with show_sensors on: it may read "No sensors". */
    areaSensors?: boolean;
  },
): CompactView {
  const width = o.width ?? 0;
  const rows = o.rows ?? 'auto';
  const alert = compactAlert(hass, o.chips, o.attention, o.iconOf);
  const fitted = compactFigures(o.figures, width, !!alert);
  const natural = compactHeight('auto', !!(fitted.length || alert));
  return {
    sub: compactSub(hass, o.lights, o.half),
    figures: rows === 1 ? [] : fitted,
    alert,
    alertPlace: compactAlertPlace(alert, rows, width),
    noSensors: rows === 2 && !!o.areaSensors && !o.figures.length && !alert,
    power: showsPower(o.domains, o.lights.length, o.powerEntity),
    powerState: powerState(hass, o.lights, o.powerEntity),
    height: compactHeight(rows, !!(fitted.length || alert)),
    natural,
    half: o.half,
  };
}
