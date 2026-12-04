import { html, LitElement, nothing, svg, type PropertyValues, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  bandMotion,
  CHEVRON,
  dialChrome,
  focusRing,
  glassTokens,
  hassNeedsRender,
  HISTORY_HOURS,
  ICONS,
  openHistoryFor,
  menuStyles,
  renderSparkline,
  resolveGlass,
  SLIDER,
  SparklineController,
  sparklineLabel,
  sparklineStyles,
  thresholdColour,
  type HassEntity,
  type HomeAssistant,
  type IconKey,
} from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import {
  childDevices,
  deviceArea,
  deviceBattery,
  deviceMembers,
  deviceName,
  deviceRows,
  deviceSections,
  primaryEntity,
  type DeviceHass,
  type DeviceSection,
  type DeviceViewOptions,
} from '../../devices';
import { isUnusable, NO_VALUE, sensorBand, stateText, zoneTime, type SensorHass } from '../../sensors';
import { openEntitySheet } from '../sheet/open';
import { headerIconStyles, renderHeaderIcon, type HeaderIconState } from '../shared/header-icon';
import { normalizeConfig, type NormalizedDeviceConfig } from './config';
import { rowIcon, rowView, sheetCardType, type RowView } from './rows';
import { deviceCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const DEVICE_ERROR = 'Liquid Home device card: set `device` to a device id.';

/** The sessionStorage key of a section's open state (GD11): per device and section, for this browser session. */
export const foldKey = (device: string, section: string): string => `liquid-home:fold:${device}:${section}`;

/** The stored open state of a section, undefined when none is stored or storage is not usable (private window). */
function readFold(key: string): boolean | undefined {
  try {
    const v = sessionStorage.getItem(key);
    return v === '1' ? true : v === '0' ? false : undefined;
  } catch {
    return undefined;
  }
}

function writeFold(key: string, open: boolean): void {
  try {
    sessionStorage.setItem(key, open ? '1' : '0');
  } catch {
    // Storage blocked: the open state lives in the card until it is removed.
  }
}

/** Configuration and Diagnostic fold (P4-TOK-10); Controls and Sensors keep the plain `.mhead`. */
const FOLDING = new Set(['config', 'diagnostic']);

/** Below this card width (px) a row draws no sparkline and its name keeps a minimum width (DV-7). */
const TINY_MAX = 230;

/** A row sparkline: the element it is drawn in (observed for the off-screen skip, GD14) and its controller. */
interface RowSpark {
  el: HTMLElement;
  ctrl: SparklineController;
}

/** The drawn header: icon, subline, battery. */
interface Head {
  glyph: IconKey;
  iconState: HeaderIconState;
  colour: string;
  sub: string;
  battery?: { entityId: string; value: string; colour: string };
}

/**
 * The Liquid Home device card (plan 2.7; P4-TOK-8 to 10, P4-CHO-22 to 30, 33, 34; GD10 to GD13). The media card frame:
 * header with the primary entity's class icon, the device name, the subline, the battery pill and History; then one core
 * menu panel per section (Controls, Sensors, Configuration and Diagnostic folding, collapsed by default) and one per
 * child device. Rows are core menu rows: class icon, name, an optional 24 h row sparkline, the value. Light, cover,
 * fan, media player and sensor rows open the Liquid sheet, every other row HA more-info; nothing toggles inline.
 */
export class LiquidHomeDeviceCard extends LitElement {
  static override styles = [glassTokens, focusRing, dialChrome, menuStyles, sparklineStyles, headerIconStyles, bandMotion, deviceCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: NormalizedDeviceConfig;
  /** Below SLIDER.row.narrowMax px the pill is a round button and its value moves into the subline (P4-TOK-8). */
  @state() private _narrow = false;
  /** Below TINY_MAX px the rows draw no sparkline, so the names stay readable. */
  @state() private _tiny = false;

  /** Open states set in this card, so a toggle holds when sessionStorage is blocked. */
  private _fold = new Map<string, boolean>();
  /** One controller per drawn row sparkline; a collapsed section draws no rows, so it holds no key (GD13). */
  private _sparks = new Map<string, RowSpark>();
  private _resize?: ResizeObserver;
  private _observed?: Element;

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || typeof raw.device !== 'string' || !raw.device) throw new Error(DEVICE_ERROR);
    const next = normalizeConfig(raw);
    if (this._config && this._config.device !== next.device) this._fold.clear();
    this._config = next;
  }

  /** The header plus one unit (50 px) per shown row and section head, as other Liquid cards estimate. */
  getCardSize(): number {
    const cfg = this._config;
    if (!cfg || !this.hass) return 6;
    const sections = deviceSections(this.hass as DeviceHass, cfg.device, this._options(cfg));
    return 2 + sections.reduce((n, s) => n + (this._isOpen(cfg.device, s) ? s.members.length : 1), 0);
  }

  getGridOptions() {
    return { columns: 12, rows: 'auto', min_columns: 6 };
  }

  /** The visual editor (`liquid-home-device-card-editor`, src/editor/device.ts, H7). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.deviceEditor);
  }

  /** The first device with entities, else a placeholder id. */
  static getStubConfig(hass: HomeAssistant): Record<string, unknown> {
    const id = Object.keys(hass?.devices ?? {}).find((d) => deviceMembers(hass as DeviceHass, d).length > 0);
    return { type: CARD_TYPES.device, device: id ?? 'device_id', config_version: 1 };
  }

  // ---- Lifecycle -------------------------------------------------------

  override connectedCallback(): void {
    super.connectedCallback();
    // The row sparklines were let go on disconnect: the next update draws and acquires them again.
    if (this.hasUpdated) this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    for (const s of this._sparks.values()) s.ctrl.hostDisconnected();
    this._sparks.clear();
    this._resize?.disconnect();
    this._resize = this._observed = undefined;
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    const cfg = this._config;
    if (!changed.has('hass') || changed.size > 1 || !cfg || !this.hass) return true;
    // A loaded component (history after an HA restart) or a new connection must reach the history controllers (D-8).
    const old = changed.get('hass') as HomeAssistant | undefined;
    if (old && (old.config?.components !== this.hass.config?.components || old.connection !== this.hass.connection)) return true;
    const hass = this.hass as DeviceHass;
    const ids = [cfg.device, ...childDevices(hass, cfg.device)].flatMap((d) => deviceMembers(hass, d).map((m) => m.entityId));
    return hassNeedsRender(changed.get('hass') as HomeAssistant | undefined, this.hass, ids);
  }

  protected override willUpdate(): void {
    // The row controllers follow hass (and pass it to the hub) as a reactive host's controllers would.
    for (const s of this._sparks.values()) s.ctrl.hostUpdate();
  }

  protected override updated(): void {
    this._syncSparks();
    this._observeWidth();
  }

  // ---- Model -----------------------------------------------------------

  private _options(cfg: NormalizedDeviceConfig): DeviceViewOptions {
    return { showDiagnostic: cfg.show_diagnostic, showHidden: cfg.show_hidden };
  }

  /** Open: set in this card, else stored for the session, else the model's default (a lone section opens itself). */
  private _isOpen(device: string, section: DeviceSection): boolean {
    if (!FOLDING.has(section.key)) return true;
    const key = foldKey(device, section.key);
    return this._fold.get(key) ?? readFold(key) ?? !section.collapsed;
  }

  private _toggle(device: string, section: DeviceSection): void {
    const key = foldKey(device, section.key);
    const open = !this._isOpen(device, section);
    this._fold.set(key, open);
    writeFold(key, open);
    this.requestUpdate();
  }

  private _head(hass: HomeAssistant, cfg: NormalizedDeviceConfig, glass: 'dark' | 'light', sections: DeviceSection[]): Head {
    const dh = hass as DeviceHass;
    const device = dh.devices![cfg.device]!;
    const opts = this._options(cfg);
    const primary = primaryEntity(dh, cfg.device, opts, sections);
    const battery = deviceBattery(dh, cfg.device, opts);
    const members = sections.flatMap((s) => s.members);
    const states = [...members.map((m) => m.entityId), ...(battery ? [battery.entityId] : [])].map((id) => hass.states[id]);
    // Only `unavailable` counts: an `unknown` state is normal for a button until it is pressed.
    const allUnavailable = states.length > 0 && states.every((s) => !s || s.state === 'unavailable');
    // P4-CHO-32: an alert class binary sensor that is on turns the header icon to the alert colour (board card 6).
    const alert = members.some((m) => m.entityId.startsWith('binary_sensor.') && hass.states[m.entityId] && sensorBand(hass as SensorHass, hass.states[m.entityId]) === 'alert');
    const areaId = deviceArea(dh, cfg.device);
    const area = areaId ? dh.areas?.[areaId]?.name : undefined;
    const count = deviceMembers(dh, cfg.device).length;
    let sub = area || device.model || t(hass, count === 1 ? 'device.sub.entity' : 'device.sub.entities', { n: count });
    // Board card 9: a device whose every entity is unavailable says so (HA's word) instead of where it is.
    const word = allUnavailable ? states.find((s): s is HassEntity => !!s) : undefined;
    if (word) sub = stateText(hass as SensorHass, word);
    return {
      glyph: primary ? rowIcon(primary, hass.states[primary]) : 'gauge',
      iconState: allUnavailable ? 'unavailable' : 'active',
      colour: thresholdColour(alert ? 'alert' : 'normal', glass),
      sub,
      battery: battery ? this._battery(hass, battery.entityId, glass) : undefined,
    };
  }

  /** The pill (P4-TOK-8, P4-CHO-27): HA's value, "--" when unavailable; the icon in the battery band colour. */
  private _battery(hass: HomeAssistant, entityId: string, glass: 'dark' | 'light'): NonNullable<Head['battery']> {
    const s = hass.states[entityId];
    if (!s || isUnusable(s)) return { entityId, value: NO_VALUE, colour: 'var(--lc-fg3)' };
    const band = sensorBand(hass as SensorHass, s);
    return { entityId, value: stateText(hass as SensorHass, s), colour: band === 'plain' ? 'var(--lc-fg3)' : thresholdColour(band, glass) };
  }

  // ---- Actions ---------------------------------------------------------

  private _openSheet(entityId: string): void {
    const type = sheetCardType(entityId);
    if (!type) return;
    openEntitySheet(this, { type, entity: entityId, look: this._config?.look });
  }

  private _tap(row: RowView): void {
    if (row.tap === 'sheet') this._openSheet(row.entityId);
    else this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: row.entityId }, bubbles: true, composed: true }));
  }

  // ---- Row sparklines --------------------------------------------------

  /**
   * Keeps one SparklineController per drawn row sparkline, hosted by the element the line is drawn in, so each row is
   * observed for the off-screen skip (GD14) and released when its row goes (a fold, a config change, a state that
   * stops being a measurement). The element forwards update requests to this card. Every row asks for 24 h, the sensor
   * card default, so a row and a default sensor card share one hub key (D-8).
   */
  private _syncSparks(): void {
    const seen = new Set<string>();
    for (const el of this.renderRoot.querySelectorAll<HTMLElement>('[data-spark]')) {
      const id = el.dataset.spark!;
      seen.add(id);
      const cur = this._sparks.get(id);
      if (cur?.el === el) continue;
      cur?.ctrl.hostDisconnected();
      const ctrl = new SparklineController(this._sparkHost(el), { hass: () => this.hass, entityId: () => id, hours: () => HISTORY_HOURS.device });
      this._sparks.set(id, { el, ctrl });
      ctrl.hostConnected();
    }
    for (const [id, s] of this._sparks) {
      if (seen.has(id)) continue;
      s.ctrl.hostDisconnected();
      this._sparks.delete(id);
    }
  }

  /**
   * The row's sparkline element as a controller host: core observes the host element itself, and a card has one row
   * element per line but no custom element for it. Connection is driven by `_syncSparks` and `disconnectedCallback`.
   */
  private _sparkHost(el: HTMLElement): ReactiveControllerHost & HTMLElement {
    const card = this;
    return Object.assign(el, {
      addController: () => undefined,
      removeController: () => undefined,
      requestUpdate: () => this.requestUpdate(),
      // Read at use, so it is the card's current update promise, not the one of the sync.
      get updateComplete() {
        return card.updateComplete;
      },
    });
  }

  // ---- Width -----------------------------------------------------------

  private _observeWidth(): void {
    const el = this.renderRoot.querySelector('section.lc');
    if (!el || el === this._observed || typeof ResizeObserver !== 'function') return;
    this._resize ??= new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      const width = entry?.borderBoxSize?.[0]?.inlineSize ?? entry?.target.getBoundingClientRect().width ?? 0;
      if (width > 0) {
        this._narrow = width < SLIDER.row.narrowMax;
        this._tiny = width < TINY_MAX;
      }
    });
    if (this._observed) this._resize.unobserve(this._observed);
    this._resize.observe(el);
    this._observed = el;
  }

  // ---- Rendering -------------------------------------------------------

  private _icon(path: string, size: number, stroke: number, cls = '', style?: Record<string, string>) {
    return svg`<svg class="i ${cls}" width=${size} height=${size} viewBox="0 0 24 24" stroke-width=${stroke} aria-hidden="true" style=${style ? styleMap(style) : nothing}><path d=${path}></path></svg>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const cfg = this._config;
    if (!cfg || !this.hass) {
      return html`<div class="lc g-dark unavailable" style=${styleMap({ '--_blur': `${cfg?.look.blur ?? defaultLook.blur}px` })}>
        ${t(this.hass, 'device.card.name')}
      </div>`;
    }
    const hass = this.hass;
    const dh = hass as DeviceHass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur}px` };
    if (!dh.devices?.[cfg.device]) {
      const label = cfg.name || cfg.device;
      return html`<section class="lc rim g-${glass}" style=${styleMap(vars)} aria-label=${label}>
        <h2>${label}</h2>
        <div class="unavailable">${t(hass, 'device.card.notFound', { device: cfg.device })}</div>
      </section>`;
    }
    const name = cfg.name || deviceName(dh, cfg.device);
    const opts = this._options(cfg);
    const sections = deviceSections(dh, cfg.device, opts);
    const head = this._head(hass, cfg, glass, sections);
    // HA forbids an entity in two devices; a duplicate id would draw one keyed row twice, so a later one is skipped.
    const seen = new Set(sections.flatMap((s) => s.members.map((m) => m.entityId)));
    const panels = childDevices(dh, cfg.device).map((child) => this._renderChild(hass, cfg, glass, child, opts, seen));
    const empty = !sections.length && panels.every((p) => p === nothing);
    return html`<section class="lc rim g-${glass} m-${cfg.look.motion}${this._tiny ? ' tiny' : ''}" style=${styleMap(vars)} aria-label=${name}>
      ${this._renderHeader(hass, cfg, name, head)}
      <div class="body">
        ${sections.map((s) => this._renderSection(hass, cfg, glass, s))} ${panels}
        ${empty ? html`<div class="empty">${t(hass, 'device.card.empty')}</div>` : nothing}
      </div>
    </section>`;
  }

  private _renderHeader(hass: HomeAssistant, cfg: NormalizedDeviceConfig, name: string, head: Head) {
    const bat = head.battery;
    const narrow = this._narrow;
    const sub = bat && narrow ? `${head.sub}, ${bat.value}` : head.sub;
    return html`<header>
      <span class="hband band-motion" style=${styleMap({ color: head.colour })}>${renderHeaderIcon(head.glyph, head.iconState, 'inherit')}</span>
      <div class="titles">
        <h2>${name}</h2>
        <span class="sub">${sub}</span>
      </div>
      <div class="actions">
        ${bat
          ? html`<button
              class="press battery ${narrow ? 'power' : 'pill'}"
              type="button"
              aria-label=${t(hass, 'device.aria.battery', { value: bat.value })}
              @click=${() => this._openSheet(bat.entityId)}
            >
              ${this._icon(ICONS.battery, 18, 2, '', { color: bat.colour })}${narrow ? nothing : html`<span>${bat.value}</span>`}
            </button>`
          : nothing}
        <button class="press power history" type="button" aria-label=${t(hass, 'core.history')} @click=${() => openHistoryFor(this, { device_id: cfg.device })}>
          ${this._icon(ICONS.history, 18, 2)}
        </button>
      </div>
    </header>`;
  }

  private _renderSection(hass: HomeAssistant, cfg: NormalizedDeviceConfig, glass: 'dark' | 'light', section: DeviceSection) {
    const label = t(hass, `device.section.${section.key}`);
    const folding = FOLDING.has(section.key);
    const open = this._isOpen(cfg.device, section);
    const id = `fold-${section.key}`;
    const headEl = folding
      ? html`<button class="shead" type="button" aria-label=${`${label}, ${section.members.length}`} aria-expanded=${open ? 'true' : 'false'} aria-controls=${id} @click=${() => this._toggle(cfg.device, section)}>
          <span>${label}</span> <span class="cnt">${section.members.length}</span>${svg`<svg class=${open ? 'chev open' : 'chev'} viewBox="0 0 24 24" aria-hidden="true"><path d=${CHEVRON}></path></svg>`}
        </button>`
      : html`<span class="mhead" aria-hidden="true">${label}</span>`;
    // GD12: instant; a collapsed section draws no rows (so no row sparkline and no hub key) and its fold is inert.
    const rows = open ? section.members.map((m) => rowView(hass, m, cfg.device, glass, cfg.sparklines)) : [];
    return html`<div class="mpanel" role="group" aria-label=${label}>
      ${headEl}
      <div class="mgroup fold" id=${id} ?inert=${!open}>${repeat(rows, (r) => r.entityId, (r) => this._renderRow(hass, glass, r))}</div>
    </div>`;
  }

  /** P4-CHO-29: one panel per child device, headed by its name, its rows in the section order without sub-sections. */
  private _renderChild(hass: HomeAssistant, cfg: NormalizedDeviceConfig, glass: 'dark' | 'light', child: string, opts: DeviceViewOptions, seen: Set<string>) {
    const dh = hass as DeviceHass;
    const members = deviceRows(dh, child, opts, true).filter((m) => !seen.has(m.entityId));
    for (const m of members) seen.add(m.entityId);
    if (!members.length) return nothing;
    const label = deviceName(dh, child);
    const rows = members.map((m) => rowView(hass, m, child, glass, cfg.sparklines));
    return html`<div class="mpanel child" role="group" aria-label=${label}>
      <span class="mhead" aria-hidden="true">${label}</span>
      <div class="mgroup">${repeat(rows, (r) => r.entityId, (r) => this._renderRow(hass, glass, r))}</div>
    </div>`;
  }

  private _renderRow(hass: HomeAssistant, glass: 'dark' | 'light', row: RowView) {
    return html`<button class="mitem" type="button" data-entity=${row.entityId} aria-label=${`${row.name}, ${row.value}`} @click=${() => this._tap(row)}>
      ${this._icon(ICONS[row.icon], 17, 2, row.unavailable ? 'ricon un' : 'ricon', { color: row.colour })}
      <span class="mlabel">${row.name}</span>
      ${row.spark && !this._tiny ? html`<span class="rspark" data-spark=${row.entityId}>${this._renderSpark(hass, glass, row)}</span>` : nothing}
      <span class=${row.unavailable ? 'val un' : 'val'}>${row.value}</span>
    </button>`;
  }

  /** The 64 x 24 row sparkline (P4-TOK-3): not focusable, no scrub; the box is reserved before data arrives. */
  private _renderSpark(hass: HomeAssistant, glass: 'dark' | 'light', row: RowView) {
    const ctrl = this._sparks.get(row.entityId)?.ctrl;
    const snap = ctrl?.value;
    const points = ctrl ? ctrl.points(64) : [];
    const stateObj = hass.states[row.entityId];
    const sh = hass as SensorHass;
    const label = sparklineLabel(hass, {
      name: row.name,
      hours: snap?.hours ?? HISTORY_HOURS.device,
      points,
      from: snap?.from,
      formatValue: (v) => (hass.formatEntityState && stateObj ? hass.formatEntityState(stateObj, String(v)) : String(v)),
      unit: typeof stateObj?.attributes.unit_of_measurement === 'string' ? stateObj.attributes.unit_of_measurement : undefined,
      formatTime: (ms) => zoneTime(sh, new Date(ms)),
      i18n: { t },
    });
    return renderSparkline({ size: 'row', points, from: snap?.from ?? 0, to: snap?.to ?? 1, dp: precision(hass, stateObj), glass, label });
  }
}

/** Display precision for the autoscale: the registry's `display_precision`, else the decimals of the state string. */
function precision(hass: HomeAssistant, stateObj: HassEntity | undefined): number {
  const dp = stateObj ? hass.entities?.[stateObj.entity_id]?.display_precision : undefined;
  if (typeof dp === 'number' && Number.isInteger(dp) && dp >= 0) return dp;
  const dot = stateObj?.state.indexOf('.') ?? -1;
  return dot >= 0 ? stateObj!.state.length - dot - 1 : 0;
}
