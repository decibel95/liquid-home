import { LitElement, css, html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  GESTURE,
  GestureController,
  ICONS,
  PALETTE,
  TINT,
  WriterLease,
  badgeChrome,
  badgeLayout,
  bandMotion,
  classIcon,
  focusRing,
  glassTokens,
  handleAction,
  hasAction,
  iconFor,
  hassNeedsRender,
  resolveAction,
  resolveGlass,
  rgba,
  tone,
  type ActionConfig,
  type ActionHost,
  type ActionKey,
  type ActionKeys,
  type HassEntity,
  type HomeAssistant,
} from '@decibel95/liquid-core';
import { TAGS } from '../../const';
import { t } from '../../i18n';
import { openEntitySheet, reconfigureLightSheet } from '../sheet/open';
import type { LightCardConfig } from '../light/config';
import { colourOf, lightView, offColour, type Glass } from '../../lights';
import { coverBadge, coverColour, coverGlyph, isCoverActive, isCoverUnavailable } from '../../covers';
import { fanBadge, fanColour, fanView } from '../../fans';
import { isMediaLit, mediaStateWord, mediaView } from '../../media';
import { isUnusable, sensorBand, sensorKind, type SensorHass, type Threshold } from '../../sensors';
import { ENTITY_ERROR, tileDomain, valueText, type TileDomain } from '../tile/text';
import { bandTint, RelativeTicker, sensorValueText, shownTimestamp } from '../tile/sensor';
import { hasSheetCard } from '../tile/config';
import { climateBadgeValue, climateFace } from '../tile/climate';
import { actionHost, moreInfo } from '../tile/host';
import { isTimestampDomain, pressedAt, toggleDomain, toggleTileParts, type PartsHass, type TilePartsProducer } from '../../toggles';
import { lockTileParts, needsCode } from '../../locks';
import { alarmTileParts } from '../../alarms';
import { numberBadgeParts } from '../../numbers';
import { closeChoice, openChoice, selectBadgeParts, selectLabel, selectWriters, type SelectWriter } from '../../selects';
import { genericBadgeParts, iconOverride, type BadgeProducer } from '../../generic';
import { isPersonEntity, personBadgeParts } from '../../people';
import { isVacuumEntity, vacuumBadgeParts } from '../../vacuums';
import { badgeShow, normalizeConfig, sheetConfig, type NormalizedBadgeConfig } from './config';

export type BadgeKind = 'unavailable' | 'off' | 'on';

export interface BadgeState {
  kind: BadgeKind;
  value: string;
  /** The status colour as drawn on the glass: the entity's colour while on or open, status off grey otherwise. */
  color: string;
  /**
   * The device glyph (an ICONS path): bulb, blinds or door (P2-CHO-7), fan, speaker, a sensor's class icon, user, vacuum,
   * gauge. Null only for a generic state badge without any icon (D-15): the card then draws the no-icon pill.
   */
  glyph: string | null;
  /**
   * The round (icon only) badge carries the colour. Lights always (0.2); covers, fans and media players only while
   * open, moving, on or playing: closed, off, paused, idle and unavailable round badges are plain glass (P2-CHO-21
   * option B, P3-CHO-21); sensors only in a band (P4-CHO-T5).
   */
  roundTint: boolean;
  /** Sensors: the tint fades between bands (GD8, core bandMotion on the pill icon). */
  bandMotion?: boolean;
}

/**
 * What the badge shows (P2-CHO-10). A light: the brightness while on ("On" for an on/off-only light), Off, or
 * Unavailable; on draws the light's colour per COL-1 (entity colour for a colour light, the neutral for colour
 * temperature, brightness-only, on/off-only and groups). A cover: 70%, Closed, Opening, Closing, Open (a toggle cover),
 * Unavailable. A fan: 67%, the preset (Auto), On, Off, Unavailable. A media player: its state word (P3-CHO-20 option
 * A). Covers and fans draw the fan_only neutral while open, moving or on (P2-COL-1), media players while playing or
 * buffering (P3-COL-1, P3-CHO-21). Off, closed, paused, idle and unavailable draw status off grey (CHO-11, P2-COL-2).
 * A sensor or binary sensor (plan 2.8, P4-CHO-T5): HA's formatted state, the class icon, the band colour
 * (thresholdColour, the neutral for a normal reading or a binary sensor that is on, alert for an alert class that is
 * on); an off binary sensor, unavailable and unknown draw status off grey and a plain round badge. `thresholds` are the
 * badge's option (P4-CHO-31, D-15).
 */
export function badgeState(
  hass: HomeAssistant,
  s: HassEntity | undefined,
  glass: Glass,
  entity: string | undefined = s?.entity_id,
  thresholds?: readonly Threshold[],
  options?: BadgeStateOptions,
): BadgeState {
  const st = domainState(hass, s, glass, entity, thresholds, options);
  // The card `icon` (a new key) always wins. The registry and attribute icon (D-21, as the tile) only apply to the domains new in 0.7 (person, vacuum,
  // number, select and the generic badge): a 0.6 badge without the new keys renders exactly as in 0.6, so a cover or a switch keeps its own glyph.
  const own = LEGACY_DOMAINS.has(tileDomain(entity) as TileDomain) ? cardIcon(options?.icon) : iconOverride(hass as SensorHass, entity, s, options?.icon);
  return own ? { ...st, glyph: own } : st;
}

/** The domains the 0.6 badge drew: their glyph changes only through the card `icon` (the 0.6 look stays pixel for pixel). */
const LEGACY_DOMAINS: ReadonlySet<TileDomain> = new Set<TileDomain>(['light', 'cover', 'fan', 'media', 'sensor', 'toggle', 'lock', 'alarm', 'climate']);

/** The glyph of the card `icon` (a Liquid key or a mapped `mdi:` name), or undefined when it is unset or unknown. */
const cardIcon = (icon: string | undefined): string | undefined => {
  const key = iconFor(icon);
  return key ? ICONS[key] : undefined;
};

/** The badge options badgeState() reads: the card `icon` and `color`, the name a producer may use (P6-CHO-3 A, P6-TOK-4) and a select's shown pick. */
export interface BadgeStateOptions {
  icon?: string;
  color?: string;
  name?: string;
  /** A select's optimistic pick (the shared writer's `option`): drawn as the state until the entity echoes it. */
  shown?: string;
}

/** A state object for a missing entity: unavailable, so a producer draws its unavailable look. */
const missing = (entity: string | undefined): HassEntity => ({ entity_id: entity, state: 'unavailable', attributes: {} }) as unknown as HassEntity;

/**
 * The state of a producer-fed domain (person, vacuum, number, select, generic): HA's word, the tint the producer gives
 * (null is the plain circle), unavailable and unknown plain; the round badge carries the tint only when there is one.
 */
function producerState(hass: HomeAssistant, s: HassEntity | undefined, glass: Glass, entity: string | undefined, producer: BadgeProducer, options?: BadgeStateOptions): BadgeState {
  const p = producer(hass as SensorHass, s ?? missing(entity), glass, { name: options?.name, color: options?.color });
  const kind: BadgeKind = p.unavailable || !s ? 'unavailable' : p.tint ? 'on' : 'off';
  return { kind, value: s ? p.value : t(hass, 'core.unavailable'), color: p.tint ?? offColour(glass), glyph: p.glyph, roundTint: kind === 'on', bandMotion: true };
}

function domainState(hass: HomeAssistant, s: HassEntity | undefined, glass: Glass, entity: string | undefined, thresholds?: readonly Threshold[], options?: BadgeStateOptions): BadgeState {
  // The domain comes from the configured entity id (as the tile), so a missing cover or fan keeps its own glyph.
  const domain = tileDomain(entity);
  if (domain === undefined) {
    // Person and vacuum have their own mapping (P6-COL-1, P6-COL-2); any other domain is the generic state badge (D-15).
    const producer = isPersonEntity(entity) ? personBadgeParts : isVacuumEntity(entity) ? vacuumBadgeParts : genericBadgeParts;
    return producerState(hass, s, glass, entity, producer, options);
  }
  if (domain === 'toggle' || domain === 'lock' || domain === 'alarm') {
    // P5-CHO-20: the producers' glyph and STATE_KIND tint (P5-COL-1 to 3); the value is HA's word or the relative time.
    const producer: TilePartsProducer = domain === 'lock' ? lockTileParts : domain === 'alarm' ? alarmTileParts : toggleTileParts;
    const stateObj = s ?? ({ entity_id: entity, state: 'unavailable', attributes: {} } as unknown as HassEntity);
    const p = producer(hass as SensorHass, stateObj, new Date(), { glass });
    const tint = s ? p.tint : null;
    const kind: BadgeKind = p.unavailable || !s ? 'unavailable' : tint ? 'on' : 'off';
    return { kind, value: s ? p.sub : t(hass, 'core.unavailable'), color: tint ?? offColour(glass), glyph: p.glyph, roundTint: tint !== null, bandMotion: true };
  }
  if (domain === 'climate') {
    // The climate badge's words and colours (0.8): the current figure, in the mode colour while the entity runs.
    const face = climateFace(hass, s, glass, entity!);
    const kind: BadgeKind = face.unavailable ? 'unavailable' : face.tint ? 'on' : 'off';
    const value = !s ? t(hass, 'core.unavailable') : face.unavailable ? t(hass, 'core.unavailable') : climateBadgeValue(hass, s, face);
    return { kind, value, color: face.tint ?? offColour(glass), glyph: face.glyph, roundTint: kind === 'on', bandMotion: true };
  }
  if (domain === 'number') return producerState(hass, s, glass, entity, numberBadgeParts, options);
  if (domain === 'select') {
    const st = producerState(hass, s, glass, entity, selectBadgeParts, options);
    // The pick the writer holds shows at once, before HA echoes it (GD7-9); H2's selectLabel draws the label, so the badge and the tile agree.
    return s && st.kind !== 'unavailable' && options?.shown !== undefined ? { ...st, value: selectLabel(hass as unknown as PartsHass, s, options.shown) } : st;
  }
  if (domain === 'sensor') {
    // As the tile: a missing entity takes its class from the configured id, a present one from sensorKind().
    if (!s) {
      const cls = entity!.startsWith('binary_sensor.') ? 'binary_sensor' : 'sensor';
      return { kind: 'unavailable', value: t(hass, 'core.unavailable'), color: offColour(glass), glyph: ICONS[classIcon(cls)], roundTint: false, bandMotion: true };
    }
    const cls = sensorKind(s) === 'binary' ? 'binary_sensor' : 'sensor';
    const tint = bandTint(sensorBand(hass as SensorHass, s, thresholds), glass);
    const kind: BadgeKind = isUnusable(s) ? 'unavailable' : tint ? 'on' : 'off';
    const glyph = ICONS[classIcon(cls, s.attributes.device_class as string | undefined)];
    return { kind, value: sensorValueText(hass, s), color: tint ?? offColour(glass), glyph, roundTint: tint !== null, bandMotion: true };
  }
  if (domain === 'cover') {
    const on = isCoverActive(s);
    const kind: BadgeKind = isCoverUnavailable(s) ? 'unavailable' : on ? 'on' : 'off';
    return { kind, value: coverBadge(hass, s), color: on ? coverColour(glass) : offColour(glass), glyph: ICONS[coverGlyph(s)], roundTint: on };
  }
  if (domain === 'media') {
    // The state HA reports (a badge holds no writer); a missing player reads as unavailable.
    const v = mediaView(s, { entityId: entity });
    const on = isMediaLit(v);
    const kind: BadgeKind = !v.available ? 'unavailable' : on ? 'on' : 'off';
    return { kind, value: mediaStateWord(hass, v), color: on ? tone(PALETTE.neutral, glass) : offColour(glass), glyph: ICONS.speaker, roundTint: on };
  }
  if (domain === 'fan') {
    if (!s) return { kind: 'unavailable', value: t(hass, 'core.unavailable'), color: offColour(glass), glyph: ICONS.fan, roundTint: false };
    const v = fanView(s);
    const kind: BadgeKind = !v.available ? 'unavailable' : v.on ? 'on' : 'off';
    return { kind, value: fanBadge(hass, v), color: v.on ? fanColour(glass) : offColour(glass), glyph: ICONS.fan, roundTint: v.on };
  }
  const v = s && lightView(s);
  if (!v?.available) return { kind: 'unavailable', value: t(hass, 'core.unavailable'), color: offColour(glass), glyph: ICONS.bulb, roundTint: true };
  if (!v.on) return { kind: 'off', value: t(hass, 'core.off'), color: offColour(glass), glyph: ICONS.bulb, roundTint: true };
  return { kind: 'on', value: valueText(hass, v), color: colourOf(v, glass), glyph: ICONS.bulb, roundTint: true };
}

/**
 * Glass status pill for a light, a cover, a fan, a media player, a sensor or a binary sensor, usable as a view badge
 * and as a card (round when icon_only). A tap opens HA's more-info (default) or the entity's card as a sheet with
 * History (Q9 a); it never switches the device and never calls a service, so it stays enabled while buffering (D-13).
 * No artwork.
 */
export class LiquidHomeBadge extends LitElement {
  @property({ attribute: false }) hass!: HomeAssistant;
  /** Set by HA while the badge is shown in the badge editor. */
  @property({ type: Boolean }) preview = false;
  @state() private _config?: NormalizedBadgeConfig;
  /** An entity picture that failed to load: the badge draws the icon instead (P6-TOK-3 "falls back to the icon"). */
  @state() private _brokenPicture?: string;
  /** A timestamp sensor's or a button's relative time stays right while shown (SN-1, D-22: the shared ticker). */
  private readonly _ticker = new RelativeTicker(this);
  private readonly _gestures = new GestureController(this);
  /** A select badge shares the entity's writer with the tile and the choice list: one pick is one write, and the pick shows before the echo. */
  private readonly _lease = new WriterLease<SelectWriter>(selectWriters, () => this.requestUpdate());
  /** Where a primary pointer went down on a badge without hold or double tap (GD7-11). */
  private _downAt?: { x: number; y: number };
  /** Gesture-free badges: a click after a move over the GD1 slop in any direction is not a tap, so the header row can scroll (GD7-11). */
  private readonly _down = (e: PointerEvent): void => {
    if (e.isPrimary) this._downAt = { x: e.clientX, y: e.clientY };
  };
  private readonly _guard = (e: MouseEvent): void => {
    const down = this._downAt;
    this._downAt = undefined;
    // detail 0 is a click from the keyboard or assistive technology: always a tap.
    if (down && e.detail > 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) > GESTURE.slop) e.stopImmediatePropagation();
  };

  setConfig(raw: Record<string, unknown>): void {
    // Any non-empty entity id is a badge now (the generic state badge, D-15); an empty entity keeps the error.
    if (!raw || typeof raw.entity !== 'string' || !raw.entity.trim()) throw new Error(ENTITY_ERROR);
    const next = normalizeConfig(raw);
    // Another entity: an open choice list would write the old one, and the old writer's pending pick is sent by the release.
    if (this._config && this._config.entity !== next.entity) {
      closeChoice(this);
      this._lease.release();
    }
    this._config = next;
    this._brokenPicture = undefined;
    // Only a domain with a Liquid card has a sheet to keep in step.
    const domain = tileDomain(this._config.entity);
    if (domain && hasSheetCard(domain)) reconfigureLightSheet(this, sheetConfig(this._config) as unknown as LightCardConfig);
  }

  getGridOptions() {
    return { columns: 4, rows: 1, min_columns: 2 };
  }

  getCardSize(): number {
    return 1;
  }

  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.badgeEditor);
  }

  static getStubConfig(hass: HomeAssistant): Record<string, unknown> {
    const entity = Object.keys(hass?.states ?? {}).find((id) => id.startsWith('light.')) ?? 'light.example';
    return { type: `custom:${TAGS.badge}`, entity, config_version: 1 };
  }

  /** The shared writer of a select badge's entity (acquired while connected, as the tile); undefined for every other domain. */
  private _writer(): SelectWriter | undefined {
    const cfg = this._config;
    if (!cfg || tileDomain(cfg.entity) !== 'select') return undefined;
    if (!this.isConnected) return this._lease.current;
    const w = this._lease.get(cfg.entity);
    if (this.hass && !w.hass) w.hass = this.hass;
    return w;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // The lease was released on disconnect: draw again so a select badge takes its writer back.
    if (this._config) this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // Releasing sends a pending pick, so a pick is never lost when the badge leaves; the choice list has its own lease.
    this._lease.release();
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    // Every hass update feeds the select writer (it drops the held pick once the entity echoes it, and refreshes an open list in place, Q9).
    if (changed.has('hass') && this.hass) this._writer()?.observe(this.hass);
    if (!changed.has('hass') || changed.size > 1 || !this._config) return true;
    return hassNeedsRender(changed.get('hass') as HomeAssistant | undefined, this.hass, [this._config.entity]);
  }

  protected override updated(): void {
    const cfg = this._config;
    const s = cfg ? this.hass?.states[cfg.entity] : undefined;
    const toggle = cfg ? toggleDomain(cfg.entity) : undefined;
    this._ticker.show(cfg && tileDomain(cfg.entity) === 'sensor' ? shownTimestamp(s) : s && toggle && isTimestampDomain(toggle) ? pressedAt(s) : undefined);
    const button = this.renderRoot.querySelector<HTMLElement>('button.badge');
    const has = (key: ActionKey) => hasAction(this._action(key));
    this._gestures.bind(
      button,
      button
        ? {
            hasHold: has('hold_action'),
            hasDoubleTap: has('double_tap_action'),
            onTap: () => void this._run('tap_action', button),
            onHold: () => void this._run('hold_action', button),
            onDoubleTap: () => void this._run('double_tap_action', button),
          }
        : { onTap: () => undefined },
    );
  }

  /** The action of `key` (D-29): tap defaults to more-info, hold and double tap to none; never a toggle by default. */
  private _action(key: ActionKey): ActionConfig {
    return resolveAction(this._config as unknown as ActionKeys, key, { tap_action: { action: 'more-info' } });
  }

  private async _run(key: ActionKey, el: HTMLElement): Promise<void> {
    const cfg = this._config;
    if (!cfg || !this.hass) return;
    const base = actionHost(this, () => {
      // The card of the entity's domain, with History for the entity (plan 2.9); more-info where there is none (D-13), also for person, vacuum and every generic domain.
      const domain = tileDomain(cfg.entity);
      if (!domain || !hasSheetCard(domain)) return moreInfo(this, cfg.entity);
      // Focus the badge first (Safari does not focus a clicked button), so focus returns to it on close.
      el.focus({ preventScroll: true });
      openEntitySheet(this, sheetConfig(cfg));
    }, cfg.look);
    // The choice list is labelled with the badge's name (the 4th argument of openChoice); the shared host does not know it.
    const label = cfg.name || (this.hass.states[cfg.entity]?.attributes.friendly_name as string | undefined) || cfg.entity;
    const host: ActionHost = { ...base, openChoice: (entityId, returnTo) => openChoice(this, entityId, returnTo, entityId === cfg.entity ? label : undefined) };
    const action = this._action(key);
    const s = this.hass.states[cfg.entity];
    // As the tile (P5-CHO-26): a toggle on a lock that needs a code opens the lock card instead of a failing unlock.
    if (action.action === 'toggle' && !action.entity && tileDomain(cfg.entity) === 'lock' && s && (await needsCode(this.hass, s))) return host.openSheet(cfg.entity, el);
    await handleAction(el, this.hass, cfg.entity, action, host);
  }

  /** The entity picture URL: `entity_picture_local` first, then `entity_picture`, through hassUrl (as the tile's `_picture()`), or undefined. */
  private _picture(s: HassEntity | undefined): string | undefined {
    const raw = (s?.attributes.entity_picture_local ?? s?.attributes.entity_picture) as string | undefined;
    if (typeof raw !== 'string' || !raw) return undefined;
    const h = this.hass as HomeAssistant & { hassUrl?: (path: string) => string };
    return h.hassUrl ? h.hassUrl(raw) : raw;
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html``;
    const s = this.hass.states[cfg.entity];
    const name = cfg.name || s?.attributes.friendly_name || cfg.entity;
    const glassKind = resolveGlass(cfg.look?.glass ?? 'theme', this.hass, this);
    const st = badgeState(this.hass, s, glassKind, cfg.entity, cfg.thresholds, { icon: cfg.icon, color: cfg.color, name, shown: this._writer()?.option });
    // The show switches (P6-CHO-1 A, P6-CHO-2 A). A generic badge without any glyph draws the no-icon pill as if show_icon were off, and with
    // name and state hidden too it keeps the state word (D-15: never an empty pill); every other badge with all three off is the round badge (P6-TOK-2).
    const show = badgeShow(cfg);
    // The picture fills the circle only with show_icon (P6-TOK-3); a missing or broken picture is the icon. It never changes the layout.
    const url = show.picture && show.icon ? this._picture(s) : undefined;
    const picture = url && url !== this._brokenPicture ? url : undefined;
    // A picture is an icon too: a generic badge without a glyph but with its picture draws the circle.
    const drawable = st.glyph !== null || !!picture;
    const showIcon = show.icon && drawable;
    const showState = show.state || (!drawable && !show.name);
    const layout = badgeLayout({ showName: show.name, showState, showIcon, hasPicture: !!picture });
    const round = layout === 'round';
    const noicon = layout === 'noicon';
    const one = layout === 'state' || layout === 'name' || (noicon && show.name !== showState);

    const tint = rgba(st.color, TINT.badge);
    // The accessible name (GD7-10): "{name}: {value}", or the name alone when the state is hidden (a name-only pill).
    const label = !round && !showState ? t(this.hass, 'badge.labelName', { name }) : t(this.hass, 'badge.label', { name, value: st.value });
    // Sensors, toggles and the new domains: the look's motion class, so core bandMotion is instant under `minimal` (GD8).
    const cls = `badge rim g-${glassKind} ${round ? 'round' : 'pill'}${one ? ' one' : ''}${noicon ? ' noicon' : ''} k-${st.kind}${st.bandMotion ? ` m-${cfg.look.motion}` : ''}`;
    const style = styleMap({
      '--_blur': `${cfg.look.blur}px`,
      // Round: the whole circle carries the status colour, layered over the glass base (plain under option B); a picture sits inside it, the tint is its rim.
      backgroundImage: round && st.roundTint ? `linear-gradient(${tint}, ${tint})` : undefined,
    });

    // GD8: the pill's tinted circle fades between bands; the round badge's gradient tint cannot transition. A picture hides the pill's tint (P6-COL-1).
    const glyph = st.glyph ? svg`<svg class="i" viewBox="0 0 24 24" stroke-width="2" aria-hidden="true"><path d=${st.glyph}></path></svg>` : nothing;
    const icon = noicon
      ? nothing
      : html`<span
          class="ic${picture ? ' pic' : ''}${st.bandMotion && !round ? ' band-motion' : ''}"
          style=${styleMap({ backgroundColor: round || picture ? undefined : tint })}
          >${picture ? html`<img src=${picture} alt="" draggable="false" @error=${() => (this._brokenPicture = picture)} />` : glyph}</span
        >`;
    // The space between name and value is a text node in a flex column: not drawn, but the visible text reads
    // "Kitchen Lights 71%", which the accessible name "Kitchen Lights: 71%" contains (WCAG 2.5.3). One line (P6-TOK-1): the state, or the name, as `.v`.
    const extra = round
      ? nothing
      : one
        ? html`<span class="txt" aria-hidden="true"><span class="v">${showState ? st.value : name}</span></span>`
        : html`<span class="txt" aria-hidden="true"><span class="n">${name}</span> <span class="v">${st.value}</span></span>`;

    const tap = this._action('tap_action').action;
    // Hold and double tap run the core gesture engine, which already cancels over the slop; a plain click gets the guard (D-23: no pointer work otherwise).
    const plain = !hasAction(this._action('hold_action')) && !hasAction(this._action('double_tap_action'));
    // The wrapper (display: contents) keeps every part inside an element, never at the template's top level.
    return html`<div class="wrap"
      >${!(['tap_action', 'hold_action', 'double_tap_action'] as const).some((k) => hasAction(this._action(k)))
        ? html`<div class=${cls} style=${style} role="img" aria-label=${label}>${icon}${extra}</div>`
        : html`<button class=${cls} style=${style} aria-label=${label} @pointerdown=${plain ? this._down : nothing} @click=${plain ? this._guard : nothing} aria-haspopup=${tap === 'choice' ? 'menu' : ['sheet', 'more-info'].includes(tap) ? 'dialog' : nothing} aria-expanded=${tap === 'choice' ? 'false' : nothing}>${icon}${extra}</button>`}</div
    >`;
  }

  /**
   * Gate 3 fix: the pill lays out icon and text as a grid whose text column may shrink to 0 but never grows past the
   * text (keywords only, no new value). Its min-content is then the icon alone, so in HA's badge row
   * (`.badges>*{min-width:fit-content}`) a long name is capped at the row width and ellipsizes with the core `.n`
   * rule; a short name keeps its width. A long value (a media title, a long state) ellipsizes the same way: core's
   * badgeChrome `.v` stays as Liquid Climate has it, so the clip is this local rule (keywords only).
   */
  static override styles = [
    glassTokens,
    focusRing,
    badgeChrome,
    bandMotion,
    // A press on the picture must reach the button: no native image drag (a 4 px mouse move lost the tap), no long-press menu. No visual change.
    css`
      .ic.pic img {
        pointer-events: none;
        -webkit-user-drag: none;
        -webkit-touch-callout: none;
      }
    `,
    css`
      /* Alignment only: an inline host sits on the text baseline of its row, and the text-only grid of a no-icon pill has a different baseline than a pill with an icon (1.2 px lower in Home Assistant's header row). Top alignment makes every badge sit at the same height. */
      :host {
        vertical-align: top;
      }
    `,
    css`
      .pill {
        display: grid;
        grid-template-columns: auto minmax(0, max-content);
      }
      /* No icon (P6-TOK-1): the text is the only grid column, so the padding 12 is the same on both sides (keywords only). */
      .pill.noicon {
        grid-template-columns: minmax(0, max-content);
      }
      .v {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'liquid-home-badge': LiquidHomeBadge;
  }
}
