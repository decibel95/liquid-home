import { LitElement, css, html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { tileChrome } from '@decibel95/liquid-core';
import { normalizeTileConfig, sheetConfig, type TileConfig } from '../../climate/config';
import { migrateConfig } from '../../migrate';
import { resolveSensors, roomTemperatureOf } from '../../climate/detect/resolve';
import { Memo } from '../../climate/detect/cache';
import { runtimeDetection, type RuntimeDetection } from '../../climate/detect/runtime';
import { resolveGlass } from '../../climate/ui/glass';
import { glassTokens } from '../../climate/ui/glass-styles';
import { ICONS, STATUS_COLORS, TINT, entityModeInfo, optionLabel, rgba, tone } from '../../climate/ui/modes';
import { fanCurrentOf, fanDisabled, fanModesOf } from '../../climate/ui/fan-row';
import { FanRowController, fanRowStyles, renderFanChoice, renderFanRow, type FanRowView } from '../../climate/ui/fan-view';
import { fanWord } from '../../climate/cluster/model';
import { num, numAuto, t } from '../../climate/i18n';
import { withUnit } from '../../sensors';
import { ENTITY_ERROR, domainOf, isSupportedEntity } from '../../climate/domain';
import type { HassEntity, HomeAssistant } from '../../climate/types';
import { buildView, getCapabilities, setpointPatch, steppedTarget, type Capabilities, type DialView } from '../../climate/capabilities';
import { WriterLease, powerOnModeOf, rememberedMode, type ClimateWriter } from '../../climate/shared/writer';
import { hassNeedsRender } from '../../climate/shared/render-gate';
import { activelyHeating, batteryText, statusWord } from '../../climate/shared/status';
import '../climate-sheet/liquid-climate-sheet';
import type { LiquidClimateSheet } from '../climate-sheet/liquid-climate-sheet';
import { TAGS } from '../../const';

interface Ctx {
  stateObj: HassEntity;
  caps: Capabilities;
  view: DialView;
}

export class LiquidClimateTile extends LitElement {
  @property({ attribute: false }) hass!: HomeAssistant;
  @state() private _config?: TileConfig;
  @state() private _tick = 0;

  /** Shared with every other card on the same entity, the sheet's dial included. */
  private _lease = new WriterLease(() => this._tick++);
  private _detection = new Memo<RuntimeDetection>();
  private _watched: string[] = [];
  private _awaiting: string[] = [];
  /** The fan row: its measured width and the menu of its chip. */
  private _fan?: FanRowController;

  /** The shared writer of this tile's entity, with this tile's write delay. */
  private get _writer(): ClimateWriter {
    const w = this._lease.get(this._config?.entity ?? '');
    w.delay = this._config?.write_delay ?? 1.5;
    w.hold = this._config?.write_hold ?? 10;
    if (this.hass && !w.hass) w.adopt(this.hass);
    return w;
  }

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isSupportedEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    const next = normalizeTileConfig(migrateConfig(raw));
    // Pending writes belong to the old entity: releasing its writer sends them.
    if (this._config && this._config.entity !== next.entity) {
      this._lease.release();
      this._fan?.choice.close('outside');
      this._detection.clear();
      this._watched = [];
      this._awaiting = [];
    }
    this._config = next;
    if (!next.show_fan_modes && this._fan) {
      this._fan.dispose();
      this._fan = undefined;
    }
    this._sheet()?.reconfigure(sheetConfig(next));
  }

  getGridOptions() {
    return { columns: 12, rows: 'auto', min_columns: 6 };
  }

  getCardSize(): number {
    return 2;
  }

  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement('liquid-climate-tile-editor');
  }

  static getStubConfig(hass: HomeAssistant): Record<string, unknown> {
    const entity = Object.keys(hass.states).find((id) => id.startsWith('climate.')) ?? 'climate.example';
    return { type: 'custom:liquid-climate-tile', entity, config_version: 1 };
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // Do not lose a change the user already made: releasing the writer sends it.
    this._lease.release();
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    // An open sheet follows every hass update, whatever this tile skips.
    const sheet = this._sheet();
    if (changed.has('hass') && sheet) sheet.hass = this.hass;
    if (changed.has('hass') && this._config && this.hass) this._writer.observe(this.hass);
    if (!changed.has('hass') || changed.size > 1 || !this._config) return true;
    const ids = this._watched.length ? this._watched : [this._config.entity];
    return hassNeedsRender(changed.get('hass') as HomeAssistant | undefined, this.hass, ids, this._awaiting);
  }

  // ---- Interaction -----------------------------------------------------

  private _context(): Ctx | null {
    const stateObj = this._config ? this.hass?.states[this._config.entity] : undefined;
    if (!stateObj || !this._config || stateObj.state === 'unavailable' || stateObj.state === 'unknown') return null;
    const caps = getCapabilities(stateObj, this._config, this.hass);
    return { stateObj, caps, view: buildView(stateObj, caps, this._writer.local) };
  }

  /** The fan row: only with show_fan_modes, for an available climate entity that offers fan modes. */
  private _fanView(ctx: Ctx | null, glass: 'dark' | 'light'): FanRowView | null {
    const cfg = this._config;
    if (!cfg?.show_fan_modes || !ctx || domainOf(cfg.entity) !== 'climate') return null;
    const modes = fanModesOf(ctx.stateObj.attributes.supported_features, ctx.stateObj.attributes.fan_modes);
    if (!modes.length) return null;
    return {
      hass: this.hass,
      stateObj: ctx.stateObj,
      modes,
      current: fanCurrentOf(this._writer.local.fan_mode, ctx.stateObj.attributes.fan_mode),
      disabled: fanDisabled(ctx.view.mode),
      glass,
      labels: cfg.fan_labels,
      controller: (this._fan ??= new FanRowController(this)),
      onPick: (mode) => this._writer.set({ fan_mode: mode }),
    };
  }

  private _step(dir: 1 | -1) {
    const ctx = this._context();
    const next = ctx ? steppedTarget(ctx.view, ctx.caps, dir) : null;
    if (next != null) this._writer.set(setpointPatch(ctx!.caps, next));
  }

  private _power() {
    const ctx = this._context();
    if (ctx) this._writer.togglePower(ctx.view.mode);
  }

  private _sheet(): LiquidClimateSheet | null {
    return this.renderRoot?.querySelector('liquid-climate-sheet') ?? null;
  }

  private _openSheet(from: HTMLElement) {
    if (this._config) void this._sheet()?.open(sheetConfig(this._config), from);
  }

  private _tap(e: Event) {
    const cfg = this._config;
    if (!cfg) return;
    if (cfg.tap_action === 'sheet') this._openSheet(e.currentTarget as HTMLElement);
    else if (cfg.tap_action === 'more-info') {
      this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: cfg.entity }, bubbles: true, composed: true }));
    }
  }

  // ---- Rendering -------------------------------------------------------

  /** "Living Room climate", "Tank water heater", "Bedroom dehumidifier". */
  private _ariaKey(stateObj: HassEntity | undefined): string {
    const domain = this._config ? domainOf(this._config.entity) : 'climate';
    if (domain === 'water_heater') return 'tile.ariaWaterHeater';
    if (domain === 'humidifier') return stateObj?.attributes.device_class === 'dehumidifier' ? 'tile.ariaDehumidifier' : 'tile.ariaHumidifier';
    return 'tile.ariaTile';
  }

  private _icon(path: string, size: number, sw: number, cls = '') {
    return svg`<svg class="i ${cls}" width=${size} height=${size} viewBox="0 0 24 24" stroke-width=${sw} aria-hidden="true"><path d=${path}></path></svg>`;
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html`<article class="tile g-dark"><span class="sub">${t(this.hass, 'common.loading')}</span></article>`;
    const stateObj = this.hass.states[cfg.entity];
    const name = cfg.name || stateObj?.attributes.friendly_name || cfg.entity;
    const glassKind = resolveGlass(cfg.look.glass, this.hass, this);
    const glass = `g-${glassKind}`;
    const ctx = this._context();
    const view = ctx?.view;
    const mode = view?.mode ?? 'off';
    const on = !!ctx && mode !== 'off';
    const changing = this._writer.modeChanging;

    // Off shows the mode the power button would return to, muted.
    const shown = on ? mode : (powerOnModeOf(stateObj, rememberedMode(cfg.entity)) ?? 'off');
    const info = entityModeInfo(stateObj, shown);
    const flicker = on && cfg.look.motion !== 'minimal' && activelyHeating(stateObj!, mode, changing);
    const canPower = !!ctx && (on ? ctx.caps.hasOff : !!powerOnModeOf(stateObj, rememberedMode(cfg.entity)));

    // Health: problem flags decide, error codes are only detail (same resolution as the dial and badge).
    const found = runtimeDetection(this.hass, cfg.entity, this._detection);
    this._awaiting = found.awaiting;
    const sensors = resolveSensors(this.hass, cfg, found.detection);
    this._watched = [cfg.entity, ...sensors.watched];
    const problems = sensors.problems;
    const details = [...new Set(problems.map((p) => p.detail).filter(Boolean))].join(', ');
    const problem = problems.length ? (details ? t(this.hass, 'common.errorDetail', { detail: details }) : t(this.hass, 'common.error')) : null;
    const lowBattery = sensors.battery?.low ? batteryText(this.hass, sensors.battery) : null;

    const fan = this._fanView(ctx, glassKind);
    // The row went away (option off, entity changed to one without fan modes) while its menu is open.
    if (!fan && this._fan?.choice.isOpen) queueMicrotask(() => this._fan?.choice.close('outside'));
    const room = roomTemperatureOf(this.hass, cfg);
    const sym = ctx?.caps.symbol ?? '°';
    const climate = !ctx || ctx.caps.domain === 'climate';
    const roomText = room == null ? '' : ctx?.caps.domain === 'humidifier' ? numAuto(this.hass, room, 1) : num(this.hass, room, 1);
    let sub: string;
    if (problem) sub = problem;
    else if (lowBattery && stateObj && ctx) sub = lowBattery;
    else if (!stateObj) sub = t(this.hass, 'common.entityNotFound', { entity: cfg.entity });
    else if (!ctx) sub = t(this.hass, 'common.unavailable');
    else {
      const word = statusWord(this.hass, stateObj, mode, changing, view?.subMode);
      sub = room != null ? t(this.hass, climate ? 'tile.insideSub' : 'tile.currentSub', { word, temp: withUnit(this.hass, roomText, sym) }) : word;
      // With the fan row the line names the fan mode instead of the room temperature.
      if (fan && on && fan.current !== null) sub = t(this.hass, 'tile.fanSub', { word, value: fanWord(this.hass, optionLabel(this.hass, 'fan_mode', fan.current, stateObj)) });
    }

    const dec = ctx?.caps.decimals ?? 1;
    const single = on && !!view?.hasSetpoint && !view.dual && view.target != null;
    const range = on && !!view?.dual;
    const nf = (v: number) => num(this.hass, v, dec);
    const target = single ? withUnit(this.hass, nf(view!.target!), sym) : range ? withUnit(this.hass, `${nf(view!.low!)}\u2013${nf(view!.high!)}`, sym) : '--';
    const atMin = single && view!.target! <= ctx!.caps.min;
    const atMax = single && view!.target! >= ctx!.caps.max;
    const tap = cfg.tap_action;

    const err = this._writer.error;
    const titles = html`<span class="name">${name}</span><span class="sub ${err || problem || lowBattery ? 'err' : ''}">${err ?? sub}</span>`;
    // Announced outside the buttons: a failed write first, then a health problem.
    const announce = err ? `${name}: ${err}` : problem ? `${name}: ${problem}` : lowBattery ? `${name}: ${lowBattery}` : '';
    const tint = problem ? tone(STATUS_COLORS.error, glassKind) : on ? tone(info.color, glassKind) : null;

    // Power, name and steps: one row of their own when the fan row sits under them.
    const row = html`
        <button
          class="press power"
          aria-label=${t(this.hass, 'tile.power', { name })}
          aria-pressed=${on ? 'true' : 'false'}
          ?disabled=${!canPower}
          style=${styleMap({
            background: tint ? rgba(tint, TINT.tile) : undefined,
            borderColor: tint ? rgba(tint, TINT.tileEdge) : undefined,
            color: tint ? 'var(--lc-bright)' : 'var(--lc-fg2)',
          })}
          @click=${this._power}
        >
          ${this._icon(problem ? ICONS.alert : info.icon, 22, 1.9, flicker && !problem ? 'flick' : '')}
        </button>
        ${tap === 'none'
          ? html`<div class="body">${titles}</div>`
          : html`<button class="body" aria-haspopup=${tap === 'sheet' ? 'dialog' : nothing} @click=${this._tap}>${titles}</button>`}
        <div class="steps">
          ${range
            ? html`<button
                class="press target range"
                aria-haspopup="dialog"
                aria-label=${t(this.hass, 'tile.rangeAria', { range: withUnit(this.hass, t(this.hass, 'common.range', { low: nf(view!.low!), high: nf(view!.high!) }), ctx!.caps.unit) })}
                @click=${(e: Event) => this._openSheet(e.currentTarget as HTMLElement)}
              >
                ${target}
              </button>`
            : html`<button class="press step" aria-label=${t(this.hass, sym === '%' ? 'common.stepDownHumidity' : 'common.stepDown')} ?disabled=${!single || atMin} @click=${() => this._step(-1)}>
                  ${this._icon(ICONS.minus, 16, 2.2)}
                </button>
                <span class="target" aria-live="polite">${single ? target : html`<span aria-hidden="true">--</span>`}</span>
                <button class="press step" aria-label=${t(this.hass, sym === '%' ? 'common.stepUpHumidity' : 'common.stepUp')} ?disabled=${!single || atMax} @click=${() => this._step(1)}>
                  ${this._icon(ICONS.plus, 16, 2.2)}
                </button>`}
        </div>
    `;

    return html`
      <article class="tile rim ${glass}${fan ? ' withfans' : ''}" style=${styleMap({ '--_blur': `${cfg.look.blur}px` })} aria-label=${t(this.hass, this._ariaKey(stateObj), { name })}>
        ${fan ? html`<div class="hd">${row}</div>` : row}
        ${fan ? html`<div class="r2">${renderFanRow(fan)}</div>` : nothing}
      </article>
      ${fan ? renderFanChoice(fan, cfg.look.motion === 'minimal' ? 'minimal' : undefined) : nothing}
      <span class="sr" aria-live="polite">${announce}</span>
      <liquid-climate-sheet .hass=${this.hass}></liquid-climate-sheet>
    `;
  }

  // liquid-core's tileChrome draws the glass tile, power, body, steps and target; the local sheet adds the focus
  // ring, the range target and the flicker of the heating icon.
  static override styles = [
    glassTokens,
    tileChrome,
    ...fanRowStyles,
    css`
      .tile.withfans {
        height: 120px;
        padding: 10px 12px 10px 14px;
        gap: 6px;
        flex-direction: column;
        align-items: stretch;
        justify-content: center;
      }
      .hd {
        display: flex;
        align-items: center;
        gap: 14px;
        min-height: 50px;
        min-width: 0;
      }
      .r2 {
        display: flex;
        min-width: 0;
      }
      .r2 .fans {
        flex: 1 1 0;
      }
      button:focus-visible {
        outline: 2px solid var(--lc-bright);
        outline-offset: 2px;
      }
      .target.range {
        width: auto;
        min-height: 44px;
        padding: 0 14px;
        border-radius: 22px;
        font-size: 20px;
      }
      .flick {
        animation: lcFlick 2.4s ease-in-out infinite;
        transform-origin: 50% 90%;
      }
      @keyframes lcFlick {
        0%,
        100% {
          transform: scale(1) rotate(0);
        }
        30% {
          transform: scale(1.06, 0.97) rotate(-3deg);
        }
        60% {
          transform: scale(0.97, 1.05) rotate(3deg);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .flick {
          animation: none;
        }
      }
    `,
  ];
}

// Guarded: Liquid Climate's own bundle (or a second copy of this one) may have defined it first.
if (!customElements.get(TAGS.climateTile)) customElements.define(TAGS.climateTile, LiquidClimateTile);

declare global {
  interface HTMLElementTagNameMap {
    'liquid-climate-tile': LiquidClimateTile;
  }
}
