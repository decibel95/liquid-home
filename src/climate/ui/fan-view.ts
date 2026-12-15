import { css, html, nothing, svg, type ReactiveController, type TemplateResult } from 'lit';
import type { LitElement } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import { ChoiceListController, popoverStyles, renderChoiceList } from '@decibel95/liquid-core';
import { t, type I18nHass } from '../i18n';
import type { HassEntity } from '../types';
import { ICONS, TINT, modeInfo, optionLabel, rgba, tone } from './modes';
import { FAN_ROW, fanPressed, planFanRow, type FanLabels, type FanPlan } from './fan-row';

/** Width of a text in the fan button font (600 13px), measured on a canvas; a close estimate where there is no canvas. */
let ctx: CanvasRenderingContext2D | null | undefined;
export function measureFanText(text: string): number {
  if (ctx === undefined) {
    try {
      ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    } catch {
      ctx = null;
    }
  }
  if (!ctx) return text.length * 7.6;
  ctx.font = '600 13px "Liquid Inter", Inter, system-ui, sans-serif';
  return ctx.measureText(text).width;
}

/**
 * What a card needs to draw the fan row: the width of the `.fans` cell (measured after each render and on resize, so the
 * plan follows the card's size) and the core choice list the chip opens. Add it as `new FanRowController(this)`.
 */
export class FanRowController implements ReactiveController {
  /** Width of the `.fans` cell in px, 0 until it is measured (the full row is drawn then). */
  width = 0;
  readonly choice: ChoiceListController;
  private _observer?: ResizeObserver;

  constructor(private readonly host: LitElement) {
    host.addController(this);
    this.choice = new ChoiceListController(host);
  }

  hostConnected(): void {
    if (typeof ResizeObserver !== 'function') return;
    this._observer = new ResizeObserver(() => this.measure());
    this._observer.observe(this.host);
  }

  hostDisconnected(): void {
    this._observer?.disconnect();
    this._observer = undefined;
  }

  /** The option went off: closes the menu, stops observing and leaves the host's controllers. */
  dispose(): void {
    this.choice.close('outside');
    this.hostDisconnected();
    this.host.removeController(this.choice);
    this.host.removeController(this);
  }

  hostUpdated(): void {
    this.measure();
  }

  /** Reads the `.fans` cell; a new width draws the card again (after this update, so the plan sees the real space). */
  measure(): void {
    const el = this.host.renderRoot?.querySelector<HTMLElement>('.fans');
    const w = el ? el.clientWidth : 0;
    if (w <= 0 || w === this.width) return;
    this.width = w;
    queueMicrotask(() => this.host.requestUpdate());
  }
}

export interface FanRowView {
  hass: I18nHass;
  /** Absent when the entity has no state (a room that is gone). */
  stateObj?: HassEntity;
  /** The raw fan modes of the entity. */
  modes: string[];
  /** The mode in force (pending write first), or null. */
  current: string | null;
  /** hvac off: dimmed, disabled, nothing pressed. */
  disabled: boolean;
  glass: 'dark' | 'light';
  labels: FanLabels;
  controller: FanRowController;
  /** A button or a menu row was picked. */
  onPick: (mode: string) => void;
}

const names = (v: FanRowView): string[] => v.modes.map((m) => optionLabel(v.hass, 'fan_mode', m, v.stateObj));

/** The plan for the space the controller measured. */
export const fanPlanOf = (v: FanRowView): FanPlan => planFanRow({ values: v.modes, names: names(v), width: v.controller.width, measure: measureFanText, labels: v.labels });

const icon = (path: string, size: number, sw: number) =>
  svg`<svg class="i" width=${size} height=${size} viewBox="0 0 24 24" stroke-width=${sw} aria-hidden="true"><path d=${path}></path></svg>`;

/**
 * The row: the fan glyph and one button per mode, or one chip that opens the choice list. The pressed mode takes the
 * neutral tint (the colour of the Off mode), never the hvac colour.
 */
export function renderFanRow(v: FanRowView): TemplateResult {
  const plan = fanPlanOf(v);
  const all = names(v);
  const neutral = tone(modeInfo('off').color, v.glass);
  const tint = { background: rgba(neutral, TINT.tile), borderColor: rgba(neutral, TINT.tileEdge) };
  const group = t(v.hass, 'fan.group');
  if (plan.kind === 'chip') {
    const index = v.current === null ? -1 : v.modes.indexOf(v.current);
    // No current mode (a pending state, an unavailable unit): the chip says None rather than nothing.
    const shown = index >= 0 ? all[index] : t(v.hass, 'option.none');
    const ctl = v.controller.choice;
    const toggle = (e: Event) => {
      if (ctl.isOpen) ctl.close('escape');
      else
        ctl.open(
          e.currentTarget as HTMLElement,
          v.modes.map((value, i) => ({ value, label: all[i] })),
          v.current ?? undefined,
          v.onPick,
        );
    };
    return html`<div class="fans">
      <button
        class="press fan fanchip"
        aria-haspopup="menu"
        aria-expanded=${ctl.isOpen ? 'true' : 'false'}
        aria-label=${t(v.hass, 'fan.chip', { mode: shown })}
        ?disabled=${v.disabled}
        @click=${toggle}
      >
        <span class="fanglyph">${icon(ICONS.fan, 18, 1.9)}</span>
        <span class="fantext">${shown}</span>
        <span class="fanchev">${icon(ICONS.chevronDown, 16, 2)}</span>
      </button>
    </div>`;
  }
  return html`<div class="fans" role="group" aria-label=${group}>
    ${plan.glyph ? html`<span class="fanglyph" aria-hidden="true">${icon(ICONS.fan, 18, 1.9)}</span>` : nothing}
    ${v.modes.map((mode, i) => {
      const on = fanPressed(mode, v.current, v.disabled);
      return html`<button
        class="press fan ${on ? 'on' : ''}"
        aria-pressed=${on ? 'true' : 'false'}
        aria-label=${t(v.hass, 'fan.button', { mode: all[i] })}
        ?disabled=${v.disabled}
        style=${styleMap(on ? tint : {})}
        @click=${() => v.onPick(mode)}
      >
        ${plan.labels[i]}
      </button>`;
    })}
  </div>`;
}

/** The open choice list of the chip; render it outside the card's glass (the list sits in the top layer). */
export function renderFanChoice(v: Pick<FanRowView, 'hass' | 'glass' | 'controller'>, motion?: 'minimal'): TemplateResult {
  return html`<div class="g-${v.glass}">${renderChoiceList(v.controller.choice, { label: t(v.hass, 'fan.group'), t: (key, vars) => t(v.hass, key, vars), motion })}</div>`;
}

/** The row and the choice list rules; the grid area `fans` is the cluster's, the tile lays its row out itself. */
export const fanRowStyles = [
  popoverStyles,
  css`
    .fans {
      display: flex;
      align-items: center;
      gap: ${FAN_ROW.gap}px;
      min-width: 0;
      /* Its content never sizes the grid or flex track it sits in: the width the plan reads is the card's, so row and chip cannot feed back. */
      contain: inline-size;
    }
    .fan {
      height: ${FAN_ROW.height}px;
      min-width: ${FAN_ROW.minWidth}px;
      box-sizing: border-box;
      border-radius: 14px;
      padding: 0 ${FAN_ROW.padX}px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      font-weight: 600;
      color: var(--lc-fg2);
      white-space: nowrap;
      flex: none;
    }
    .fan.on {
      color: var(--lc-bright);
    }
    .fan:disabled {
      opacity: 0.3;
    }
    .fanglyph {
      display: flex;
      flex: none;
      color: var(--lc-fg2);
      margin-right: 2px;
    }
    .fanchip {
      flex: 1 1 auto;
      min-width: 0;
      justify-content: flex-start;
      gap: 8px;
    }
    .fanchip .fanglyph {
      margin-right: 0;
    }
    .fantext {
      flex: 1 1 auto;
      min-width: 0;
      text-align: left;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--lc-bright);
    }
    .fanchev {
      display: flex;
      flex: none;
      color: var(--lc-fg2);
    }
  `,
];
