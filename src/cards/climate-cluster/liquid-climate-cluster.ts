import { LitElement, css, html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { clusterChrome } from '@decibel95/liquid-core';
import { clusterSource, normalizeClusterConfig, roomDialConfig, type ClusterConfig } from '../../climate/config';
import { migrateConfig } from '../../migrate';
import { Memo } from '../../climate/detect/cache';
import { runtimeDetection, type RuntimeDetection } from '../../climate/detect/runtime';
import { resolveGlass } from '../../climate/ui/glass';
import { glassTokens } from '../../climate/ui/glass-styles';
import { START, SWEEP, arcPath, fanSegments, fractionToAngle, litFanSegments, pt, valueToFraction } from '../../climate/ui/geometry';
import { ICONS, STATUS_COLORS, TINT, domainModeLabel, entityModeInfo, fanIntensity, optionLabel, rgba, spinSeconds, tone } from '../../climate/ui/modes';
import { fanCurrentOf, fanDisabled, fanModesOf } from '../../climate/ui/fan-row';
import { FanRowController, fanRowStyles, renderFanChoice, renderFanRow, type FanRowView } from '../../climate/ui/fan-view';
import { num, numAuto, t } from '../../climate/i18n';
import { withUnit } from '../../sensors';
import type { HomeAssistant } from '../../climate/types';
import { domainOf, isSupportedEntity } from '../../climate/domain';
import { setpointPatch, steppedTarget } from '../../climate/capabilities';
import { WriterLease, type ClimateWriter } from '../../climate/shared/writer';
import { hassNeedsRender } from '../../climate/shared/render-gate';
import '../climate-sheet/liquid-climate-sheet';
import type { LiquidClimateSheet } from '../climate-sheet/liquid-climate-sheet';
import { clusterGroups, defaultClusterTitle, type RoomGroup } from '../../climate/cluster/grouping';
import { clusterFigures, clusterSummary, fanWord, roomFooter, roomModel, type RoomModel } from '../../climate/cluster/model';
import { TAGS } from '../../const';

/** Mini dial radii in the shared 400 x 400 geometry: setpoint track, fan ring, spin ring. */
const R_TRACK = 160;
const R_FANRING = 188;
const R_SPIN = 154;
/** Chevron on the strip's dial opener. */
const CHEVRON = 'M9 6l6 6-6 6';

export class LiquidClimateCluster extends LitElement {
  @property({ attribute: false }) hass!: HomeAssistant;
  @state() private _config?: ClusterConfig;
  @state() private _tick = 0;
  /** The room the strip controls. Pinned during render (not a reactive state, so that is allowed). */
  private _selected?: string;
  /** The room shown in the dial sheet, so an open sheet can follow setConfig. */
  private _sheetEntity?: string;

  /** One lease per room: the same shared writer the tile, badge and dial use for that entity. */
  private _leases = new Map<string, WriterLease>();
  private _detections = new Map<string, Memo<RuntimeDetection>>();
  private _watched: string[] = [];
  private _awaiting: string[] = [];
  /** Auto modes: climate ids from the last render plus the registry; one appearing or going away re-renders. */
  private _climateIds: string[] = [];
  /** The fan row of the selected room: its measured width and the menu of its chip. */
  private _fan?: FanRowController;
  /** The fan modes each room last reported, so an unavailable room keeps its (disabled) row. */
  private _fanModes = new Map<string, string[]>();

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || typeof raw !== 'object') throw new Error('Liquid Climate: invalid cluster config');
    const next = normalizeClusterConfig(migrateConfig(raw));
    const bad = next.entities.find((r) => !isSupportedEntity(r.entity));
    if (bad) throw new Error(`Liquid Climate: "${bad.entity}" in entities is not a climate entity (climate, water_heater or humidifier)`);
    this._config = next;
    if (!next.show_fan_modes && this._fan) {
      this._fan.dispose();
      this._fan = undefined;
    }
    this._watched = [];
    this._awaiting = [];
    this._climateIds = [];
    // An open dial follows the new config, like the tile's does; it closes when its room left.
    const sheet = this._sheet();
    if (sheet?.isOpen && this._sheetEntity && this.hass) {
      const ref = clusterGroups(this.hass, next)
        .flatMap((g) => g.rooms)
        .find((r) => r.room.entity === this._sheetEntity);
      if (ref) sheet.reconfigure(roomDialConfig(next, ref.room, ref.name));
      else sheet.close();
    }
  }

  getGridOptions() {
    return { columns: 'full', rows: 'auto', min_columns: 12 };
  }

  getCardSize(): number {
    return 8;
  }

  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement('liquid-climate-cluster-editor');
  }

  static getStubConfig(): Record<string, unknown> {
    return { type: 'custom:liquid-climate-cluster', config_version: 1 };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Moved or re-attached (a dashboard edit, a view switch): render again so the leases released
    // on disconnect are acquired again and pending writes show.
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // Releasing sends whatever is still pending, so a change is never lost.
    for (const lease of this._leases.values()) lease.release();
    this._leases.clear();
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    const sheet = this._sheet();
    if (changed.has('hass') && sheet) sheet.hass = this.hass;
    if (changed.has('hass') && this.hass) for (const lease of this._leases.values()) lease.current?.observe(this.hass);
    if (!changed.has('hass') || changed.size > 1 || !this._config || !this._watched.length) return true;
    const old = changed.get('hass') as HomeAssistant | undefined;
    // Auto rooms: a known climate entity appearing or going away is a new or removed unit. A
    // registry change (a new unit) re-renders through hassNeedsRender and refreshes the ids.
    if (old && this._climateIds.some((id) => !old.states[id] !== !this.hass.states[id])) return true;
    return hassNeedsRender(old, this.hass, this._watched, this._awaiting);
  }

  // ---- Rooms -----------------------------------------------------------

  private _writer(entity: string): ClimateWriter {
    let lease = this._leases.get(entity);
    if (!lease) {
      lease = new WriterLease(() => this._tick++);
      this._leases.set(entity, lease);
    }
    const w = lease.get(entity);
    if (this.hass && !w.hass) w.adopt(this.hass);
    return w;
  }

  /** The writer for a write: this card's delay is set right before it, since other cards share the writer. */
  private _writeVia(entity: string): ClimateWriter {
    const w = this._writer(entity);
    w.delay = this._config?.write_delay ?? 1.5;
    w.hold = this._config?.write_hold ?? 10;
    return w;
  }

  private _detection(entity: string): RuntimeDetection {
    let memo = this._detections.get(entity);
    if (!memo) {
      memo = new Memo<RuntimeDetection>();
      this._detections.set(entity, memo);
    }
    return runtimeDetection(this.hass, entity, memo);
  }

  /** Rooms in display order, plus their groups. Releases the writers of rooms that left. */
  private _rooms(cfg: ClusterConfig): { groups: RoomGroup[]; rooms: RoomModel[] } {
    const groups = clusterGroups(this.hass, cfg);
    const rooms: RoomModel[] = [];
    const awaiting: string[] = [];
    for (const g of groups) {
      for (const ref of g.rooms) {
        const id = ref.room.entity;
        // Detached: no new leases (disconnectedCallback would not release them); read what exists.
        const w = this.isConnected ? this._writer(id) : this._leases.get(id)?.current;
        const found = this._detection(id);
        awaiting.push(...found.awaiting);
        rooms.push(roomModel(this.hass, ref, roomDialConfig(cfg, ref.room, ref.name), found.detection, w?.local ?? {}, w?.modeChanging ?? false));
      }
    }
    if (clusterSource(cfg) === 'list') this._climateIds = [];
    else {
      // Rendering scans the states anyway; the registry adds units whose state has not arrived yet.
      const registry = Object.keys(this.hass.entities ?? {}).filter((id) => cfg.domains.some((d) => id.startsWith(`${d}.`)));
      this._climateIds = [...new Set([...rooms.map((r) => r.dial.entity), ...registry])];
    }
    const ids = new Set(rooms.map((r) => r.dial.entity));
    for (const [id, lease] of this._leases) {
      if (ids.has(id)) continue;
      lease.release();
      this._leases.delete(id);
      this._detections.delete(id);
    }
    this._watched = rooms.flatMap((r) => [r.dial.entity, ...r.sensors.watched]);
    this._awaiting = awaiting;
    return { groups, rooms };
  }

  // ---- Interaction -----------------------------------------------------

  private _select(id: string) {
    if (this._selected === id) return;
    this._fan?.choice.close('outside');
    this._selected = id;
    this.requestUpdate();
  }

  private _setMode(r: RoomModel, mode: string) {
    if (!r.caps) return;
    const w = this._writeVia(r.dial.entity);
    // A humidifier's mode sits next to on and off: picking one while off turns it on too.
    if (r.caps.domain === 'humidifier') {
      if (mode !== r.view?.subMode || !r.on) w.set(r.on ? { mode } : { hvac_mode: 'on', mode });
    } else if (mode !== r.mode) w.setMode(mode);
  }

  /** steppedTarget is null at a limit and while off, so an aria-disabled stepper does nothing. */
  private _step(r: RoomModel, dir: 1 | -1) {
    const next = r.view && r.caps ? steppedTarget(r.view, r.caps, dir) : null;
    if (next != null) this._writeVia(r.dial.entity).set(setpointPatch(r.caps!, next));
  }

  /** The fan row of a room: only with show_fan_modes, for an available climate entity that offers fan modes. */
  private _fanView(r: RoomModel, glass: 'dark' | 'light'): FanRowView | null {
    const cfg = this._config;
    const s = r.stateObj;
    if (!cfg?.show_fan_modes || domainOf(r.dial.entity) !== 'climate') return null;
    // Available: what the entity offers now (remembered). Unavailable: the modes it last offered, as a disabled row.
    if (s && r.available) this._fanModes.set(r.dial.entity, fanModesOf(s.attributes.supported_features, s.attributes.fan_modes));
    const modes = this._fanModes.get(r.dial.entity) ?? [];
    if (!modes.length) return null;
    const pending = this._leases.get(r.dial.entity)?.current?.local.fan_mode;
    return {
      hass: this.hass,
      stateObj: s,
      modes,
      current: r.available && s ? fanCurrentOf(pending, s.attributes.fan_mode) : null,
      disabled: !r.available || fanDisabled(r.mode),
      glass,
      labels: cfg.fan_labels,
      controller: (this._fan ??= new FanRowController(this)),
      onPick: (mode) => this._writeVia(r.dial.entity).set({ fan_mode: mode }),
    };
  }

  private _sheet(): LiquidClimateSheet | null {
    return this.renderRoot?.querySelector('liquid-climate-sheet') ?? null;
  }

  private _openSheet(r: RoomModel, from: HTMLElement) {
    this._sheetEntity = r.dial.entity;
    void this._sheet()?.open(r.dial, from);
  }

  // ---- Rendering -------------------------------------------------------

  private _icon(path: string, size: number, sw: number) {
    return svg`<svg class="i" width=${size} height=${size} viewBox="0 0 24 24" stroke-width=${sw} aria-hidden="true"><path d=${path}></path></svg>`;
  }

  /** Colour of a room's icon: status colours first, the mode colour only while it is doing its job. */
  private _roomColor(r: RoomModel, glass: 'dark' | 'light'): string | null {
    if (r.kind === 'error') return tone(STATUS_COLORS.error, glass);
    if (r.kind === 'paused' || r.kind === 'battery') return tone(STATUS_COLORS.paused, glass);
    return r.on && r.active ? tone(entityModeInfo(r.stateObj, r.mode).color, glass) : null;
  }

  /** The mini dial and its centre text, in one span: an <svg> at a template root does not parse in every DOM. */
  private _miniDial(r: RoomModel, glass: 'dark' | 'light', motion: string, center: TemplateResult) {
    const caps = r.caps;
    const view = r.view;
    const color = tone(entityModeInfo(r.stateObj, r.mode).color, glass);
    const angle = (v: number) => fractionToAngle(valueToFraction(v, caps!.min, caps!.max));
    const fans = caps?.fanModes ?? [];
    const fanIndex = view?.fan ? fans.indexOf(view.fan) : -1;
    const lit = litFanSegments(r.on ? fanIndex : -1, fans.length, fans[0] === 'auto', fans.indexOf('off'));
    const segs = fanSegments(fans.length, 5);
    const spin = r.on && fanIndex >= 0 && motion !== 'minimal';
    const single = r.on && !!view?.hasSetpoint && !view.dual && view.target != null;
    const dual = r.on && !!view?.dual && view.low != null && view.high != null;
    const knob = single ? pt(R_TRACK, angle(view!.target!)) : [0, 0];
    const dot = caps && r.inside != null ? pt(R_TRACK, angle(r.inside)) : null;
    const fanD = (on: boolean) =>
      segs
        .filter((_, i) => lit[i] === on)
        .map((s) => arcPath(R_FANRING, s.a0, s.a1))
        .join(' ') || 'M 0 0';
    const prog = single ? arcPath(R_TRACK, START, angle(view!.target!)) : dual ? arcPath(R_TRACK, angle(view!.low!), angle(view!.high!)) : 'M 0 0';
    const spinS = spin ? spinSeconds(fanIntensity(view!.fan!, fans)) : 7;
    const show = (v: boolean) => (v ? 'inline' : 'none');
    // Attribute bindings only: some DOMs drop child-part markers inside <svg>.
    return html`<span class="mini"
      ><svg class="mini-svg" viewBox="0 0 400 400" aria-hidden="true">
        <path class="fan-dim" d=${fanD(false)} display=${show(segs.length > 0)}></path>
        <path class="fan-lit" d=${fanD(true)} display=${show(lit.some(Boolean))}></path>
        <circle class="spin" cx="200" cy="200" r=${R_SPIN} display=${show(spin)} style=${styleMap({ animationDuration: `${spinS.toFixed(1)}s` })}></circle>
        <path class="track" d=${arcPath(R_TRACK, START, START + SWEEP)}></path>
        <path class="prog" stroke=${color} d=${prog} display=${show(single || dual)}></path>
        <circle class="dot" cx=${dot ? dot[0].toFixed(1) : 0} cy=${dot ? dot[1].toFixed(1) : 0} r="6" display=${show(!!dot)}></circle>
        <circle class="knob" stroke=${color} cx=${knob[0].toFixed(1)} cy=${knob[1].toFixed(1)} r="16" display=${show(single)}></circle></svg
      >${center}</span
    >`;
  }

  /** Target as text (and spoken, "21.0 to 24.0" for a range): one setpoint, a range, Off, or -- for no setpoint. */
  private _target(r: RoomModel): { text: string; spoken: string; range: boolean; deg: boolean } {
    const v = r.view;
    const dec = r.caps?.decimals ?? 1;
    if (r.on && v?.dual && v.low != null && v.high != null) {
      const [lo, hi] = [num(this.hass, v.low, dec), num(this.hass, v.high, dec)];
      return { text: `${lo}\u2013${hi}`, spoken: t(this.hass, 'common.range', { low: lo, high: hi }), range: true, deg: true };
    }
    if (r.on && v?.hasSetpoint && v.target != null) {
      const text = num(this.hass, v.target, dec);
      return { text, spoken: text, range: false, deg: true };
    }
    // An available unit that is off says Off, also while paused or in error.
    const text = r.available && !r.on ? t(this.hass, 'common.off') : '--';
    return { text, spoken: text, range: false, deg: false };
  }

  private _roomTile(r: RoomModel, selected: boolean, glass: 'dark' | 'light', motion: string) {
    const tg = this._target(r);
    const color = this._roomColor(r, glass);
    const icon = r.kind === 'error' || r.kind === 'battery' ? ICONS.alert : r.kind === 'paused' ? ICONS.door : entityModeInfo(r.stateObj, r.on ? r.mode : 'off').icon;
    const foot = roomFooter(r, this.hass);
    const warn = r.kind === 'error' || r.kind === 'paused' || r.kind === 'battery';
    const unit = r.caps?.unit ?? '°';
    const sym = r.caps?.symbol ?? '°';
    const climate = !r.caps || r.caps.domain === 'climate';
    const inside = r.inside == null ? '' : r.caps?.domain === 'humidifier' ? numAuto(this.hass, r.inside, 1) : num(this.hass, r.inside, 1);
    const aria = [
      r.ref.name,
      warn ? foot : r.verb,
      tg.deg ? t(this.hass, 'cluster.ariaTarget', { value: withUnit(this.hass, tg.spoken, unit) }) : '',
      r.inside != null ? t(this.hass, climate ? 'cluster.ariaInside' : 'cluster.ariaCurrent', { value: withUnit(this.hass, inside, unit) }) : '',
    ]
      .filter(Boolean)
      .join(', ');
    return html`<button
      class="room press ${selected ? 'sel' : ''}"
      aria-pressed=${selected ? 'true' : 'false'}
      aria-label=${aria}
      @click=${() => this._select(r.dial.entity)}
    >
      <span class="rhead">
        <span class="rname">${r.ref.name}</span>
        <span class="ricon" style=${styleMap({ color: color ?? 'var(--lc-fg3)' })}>${this._icon(icon, 16, 2)}</span>
      </span>
      ${this._miniDial(
        r,
        glass,
        motion,
        html`<span class="center">
          <span class="tline ${tg.range ? 'range' : ''}"><span class="big">${tg.text}</span>${tg.deg ? html`<span class="deg">${sym}</span>` : nothing}</span>
          ${r.inside != null
            ? html`<span class="inside">${climate ? t(this.hass, 'dial.insideValue', { temp: withUnit(this.hass, inside, sym) }) : t(this.hass, 'dial.currentValue', { value: withUnit(this.hass, inside, sym) })}</span>`
            : nothing}
        </span>`,
      )}
      ${warn
        ? html`<span class="foot warn">${foot}</span>`
        : html`<span class="foot" title=${foot}>${foot}</span>`}
    </button>`;
  }

  private _strip(r: RoomModel, glass: 'dark' | 'light', fan: FanRowView | null) {
    const tg = this._target(r);
    const caps = r.caps;
    const single = r.on && !!r.view?.hasSetpoint && !r.view.dual && r.view.target != null;
    const atMin = single && r.view!.target! <= caps!.min;
    const atMax = single && r.view!.target! >= caps!.max;
    const err = this._leases.get(r.dial.entity)?.current?.error;
    const warned = r.kind === 'error' || r.kind === 'paused' || r.kind === 'battery';
    let verb = err ?? (warned ? roomFooter(r, this.hass) : r.verb);
    // With the fan row the line says the fan mode too, also while off ("Off, fan auto kept").
    if (fan && !err && !warned && fan.current !== null) {
      const word = fanWord(this.hass, optionLabel(this.hass, 'fan_mode', fan.current, r.stateObj));
      verb = `${verb}, ${t(this.hass, fan.disabled ? 'cluster.fanKept' : 'cluster.fan', { value: word })}`;
    }
    const modes = caps?.modes ?? [];
    const name = r.ref.name;
    const sym = caps?.symbol ?? '°';
    const hum = caps?.domain === 'humidifier';
    // An unavailable room keeps its row, but the whole strip is dimmed and inert.
    const gone = !!fan && !r.available;
    return html`<div class="strip ${modes.length ? '' : 'nomodes'}${fan ? ' hasfans' : ''}" ?inert=${gone} aria-disabled=${gone ? 'true' : nothing} style=${gone ? 'opacity: 0.5' : nothing} role="group" aria-label=${t(this.hass, 'cluster.controls', { name })}>
      <button
        class="who"
        aria-haspopup="dialog"
        aria-label=${t(this.hass, 'cluster.openDial', { name, verb })}
        @click=${(e: Event) => this._openSheet(r, e.currentTarget as HTMLElement)}
      >
        <span class="wtext">
          <span class="sname">${name}</span>
          <span class="sverb ${err || r.kind === 'error' || r.kind === 'paused' || r.kind === 'battery' ? 'warn' : ''}">${verb}</span>
        </span>
        <span class="chev">${this._icon(CHEVRON, 16, 2)}</span>
      </button>
      ${modes.length
        ? html`<div class="modes" role="group" aria-label=${t(this.hass, 'cluster.modeGroup', { name })}>
        ${modes.map((id) => {
          const info = entityModeInfo(r.stateObj, id);
          const on = hum ? r.on && id === r.view?.subMode : id === r.mode;
          const c = tone(info.color, glass);
          return html`<button
            class="press mode"
            aria-label=${domainModeLabel(this.hass, caps!.domain, id)}
            aria-pressed=${on ? 'true' : 'false'}
            style=${styleMap({
              background: on ? rgba(c, TINT.tile) : undefined,
              borderColor: on ? rgba(c, TINT.tileEdge) : undefined,
              color: on ? 'var(--lc-bright)' : 'var(--lc-fg2)',
            })}
            @click=${() => this._setMode(r, id)}
          >
            ${this._icon(info.icon, 18, 1.9)}
          </button>`;
        })}
      </div>`
        : nothing}
      <div class="steps">
        ${tg.range
          ? html`<button
              class="press target range"
              aria-haspopup="dialog"
              aria-label=${t(this.hass, 'cluster.rangeAria', { range: withUnit(this.hass, tg.spoken, caps?.unit ?? '') })}
              @click=${(e: Event) => this._openSheet(r, e.currentTarget as HTMLElement)}
            >
              ${withUnit(this.hass, tg.text, sym)}
            </button>`
          : html`<button
                class="press step"
                aria-label=${t(this.hass, hum ? 'common.stepDownHumidity' : 'common.stepDown')}
                aria-disabled=${!single || atMin ? 'true' : 'false'}
                @click=${() => this._step(r, -1)}
              >
                ${this._icon(ICONS.minus, 18, 2)}
              </button>
              <span class="target" aria-live="polite" aria-atomic="true"
                ><span class="sr">${t(this.hass, 'common.target')} </span>${single ? html`<span class="tval">${withUnit(this.hass, tg.text, sym)}</span>` : html`<span class="tval" aria-hidden="true">--</span>`}</span
              >
              <button
                class="press step"
                aria-label=${t(this.hass, hum ? 'common.stepUpHumidity' : 'common.stepUp')}
                aria-disabled=${!single || atMax ? 'true' : 'false'}
                @click=${() => this._step(r, 1)}
              >
                ${this._icon(ICONS.plus, 18, 2)}
              </button>`}
      </div>
      ${fan ? renderFanRow(fan) : nothing}
    </div>`;
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html`<section class="cluster g-dark"><span class="sum">${t(this.hass, 'common.loading')}</span></section>`;
    const glass = resolveGlass(cfg.look.glass, this.hass, this);
    const motion = cfg.look.motion;
    const { groups, rooms } = this._rooms(cfg);
    // Pin the selection: the first room at first, and the first room again when the selected one left.
    const selected = rooms.find((r) => r.dial.entity === this._selected) ?? rooms[0];
    this._selected = selected?.dial.entity;
    const figures = clusterFigures(this.hass, rooms);
    const title = cfg.title || defaultClusterTitle(this.hass, cfg);
    const w = selected ? this._leases.get(selected.dial.entity)?.current : undefined;
    // Emptied while a new attempt is in flight, so the alert speaks again when that one fails too.
    const announce = w?.error && !w.sending ? `${selected!.ref.name}: ${w.error}` : '';
    const fan = selected ? this._fanView(selected, glass) : null;
    // The row went away (option off, room changed to one without fan modes) while its menu is open.
    if (!fan && this._fan?.choice.isOpen) queueMicrotask(() => this._fan?.choice.close('outside'));

    return html`
      <section class="cluster rim g-${glass} m-${motion}" style=${styleMap({ '--_blur': `${cfg.look.blur}px` })} aria-label=${title}>
        <header>
          <div class="title">
            <h2>${title}</h2>
            ${rooms.length ? html`<span class="sum">${clusterSummary(rooms, this.hass)}</span>` : nothing}
          </div>
          ${figures.length
            ? html`<div class="figs">${figures.map((f) => html`<span class="fig"><strong>${f.value}</strong> ${f.label}</span>`)}</div>`
            : nothing}
        </header>
        ${groups.filter((g) => g.rooms.length).map(
          // The wrapper (display: contents) keeps every part inside an element, never at the template's top level.
          (g) => html`<div class="group">
            ${g.title ? html`<h3 class="floor">${g.title}</h3>` : nothing}
            <div class="rooms">${g.rooms.map((ref) => {
              const r = rooms.find((m) => m.ref === ref)!;
              return this._roomTile(r, r === selected, glass, motion);
            })}</div>
          </div>`,
        )}
        ${rooms.length ? nothing : html`<p class="empty">${t(this.hass, 'cluster.empty')}</p>`}
        ${selected ? this._strip(selected, glass, fan) : nothing}
      </section>
      ${fan ? renderFanChoice(fan, motion === 'minimal' ? 'minimal' : undefined) : nothing}
      <span class="sr" role="alert">${announce}</span>
      <liquid-climate-sheet .hass=${this.hass}></liquid-climate-sheet>
    `;
  }

  // liquid-core's clusterChrome draws the glass card, header, rooms, room values, strip, steps and modes; the local
  // sheet adds what only Liquid Climate draws: the figures, floors, the mini dial and the range target.
  static override styles = [
    glassTokens,
    clusterChrome,
    ...fanRowStyles,
    css`
      .fans {
        grid-area: fans;
      }
      .strip.hasfans {
        grid-template-areas: 'who steps' 'modes modes' 'fans fans';
      }
      .strip.hasfans.nomodes {
        grid-template-areas: 'who steps' 'fans fans';
      }
      @container (min-width: 720px) {
        .strip.hasfans {
          grid-template-areas: 'who modes steps' '. fans fans';
        }
        .strip.hasfans.nomodes {
          grid-template-areas: 'who . steps' '. fans fans';
        }
      }
      button:focus-visible {
        outline: 2px solid var(--lc-bright);
        outline-offset: 2px;
      }
      .figs {
        font-size: 13px;
        color: var(--lc-fg2);
        display: flex;
        flex-wrap: wrap;
        gap: 4px 22px;
      }
      .fig strong {
        font-weight: 500;
        color: var(--lc-fg);
      }
      .group {
        display: contents;
      }
      .floor {
        margin: 2px 0 -4px;
        font-size: 12px;
        font-weight: 500;
        color: var(--lc-fg2);
      }
      .mini {
        position: relative;
        align-self: center;
        width: min(190px, 100%);
        aspect-ratio: 1;
        display: block;
      }
      .mini-svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        fill: none;
        stroke-linecap: round;
      }
      .track {
        stroke: var(--lc-track);
        stroke-width: 14;
      }
      .prog {
        stroke-width: 14;
      }
      .fan-dim {
        stroke: var(--lc-track);
        stroke-width: 10;
      }
      .fan-lit {
        stroke: var(--lc-bright);
        stroke-width: 10;
        opacity: 0.8;
      }
      .spin {
        stroke: var(--lc-tick);
        stroke-width: 2;
        stroke-dasharray: 2.4 14;
        transform-box: fill-box;
        transform-origin: center;
        animation: lcSpin 7s linear infinite;
      }
      .m-minimal .spin {
        animation: none;
      }
      @keyframes lcSpin {
        to {
          transform: rotate(360deg);
        }
      }
      .dot {
        fill: var(--lc-bright);
        stroke: none;
        opacity: 0.7;
      }
      .knob {
        fill: #ffffff;
        stroke-width: 6;
      }
      .center {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding-bottom: 4px;
      }
      .tline.range .big {
        font-size: 18px;
        font-weight: 300;
      }
      .inside {
        font-size: 12px;
        color: var(--lc-fg2);
        margin-top: 6px;
        max-width: 100%;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .target.range {
        width: auto;
        min-height: 44px;
        padding: 0 14px;
        border-radius: 22px;
        font-size: 20px;
      }
      @container (min-width: 440px) {
        .tline.range .big {
          font-size: 22px;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .spin {
          animation: none;
        }
      }
    `,
  ];
}

// Guarded: Liquid Climate's own bundle (or a second copy of this one) may have defined it first.
if (!customElements.get(TAGS.climateCluster)) customElements.define(TAGS.climateCluster, LiquidClimateCluster);

declare global {
  interface HTMLElementTagNameMap {
    'liquid-climate-cluster': LiquidClimateCluster;
  }
}
