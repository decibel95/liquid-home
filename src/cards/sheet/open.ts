import { TAGS } from '../../const';
import type { ConfirmOptions, HomeAssistant, SheetConfig } from '@decibel95/liquid-core';
import type { LightCardConfig, LightMode } from '../light/config';
import { installSheetHistory } from './history';
import { LiquidHomeSheet, sheetCardTag } from './liquid-home-sheet';

/**
 * Register `liquid-home-sheet` once, whichever module asks first (a second bundle copy never redefines it). The copy
 * that defines it also owns the history bookkeeping (browser back closes the sheet): one popstate listener per page.
 */
export function defineSheet(): void {
  if (customElements.get(TAGS.sheet)) return;
  customElements.define(TAGS.sheet, LiquidHomeSheet);
  installSheetHistory();
}

let shared: LiquidHomeSheet | undefined;

/** The one sheet of this document, created on first use and put back if something removed it. */
function sheet(): LiquidHomeSheet {
  defineSheet();
  if (!shared) shared = document.createElement(TAGS.sheet) as LiquidHomeSheet;
  if (!shared.isConnected) document.body.append(shared);
  return shared;
}

/** The focused element, through open shadow roots: the control that was tapped, so focus returns there on close. */
function deepActive(): HTMLElement | null {
  let el = document.activeElement as HTMLElement | null;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement as HTMLElement;
  return el && el !== document.body ? el : null;
}

/** Options of openLightSheet. */
export interface LightSheetOptions {
  /** Open the light card in this pill mode (the room's White and Colour buttons, as the prototype); not stored. */
  mode?: LightMode;
  /** Where focus returns on close, when it is not the control focused at the time (the room's chips, whose chip may vanish). */
  returnTo?: HTMLElement;
}

/**
 * Opens the light card as a sheet over `host` (a tile, a badge, a room card or the page), through core openFor().
 * One sheet serves the document. While it is open the card follows `host.hass` (HA's page hass when `host` has
 * none), takes the host's --lc-radius and --lc-blur, and the sheet closes when `host` leaves the page (a synchronous
 * move, such as an HA relayout, keeps it open); focus returns to the control that opened it. A call while the sheet
 * is open does nothing.
 */
export function openLightSheet(host: HTMLElement, config: LightCardConfig, opts: LightSheetOptions = {}): void {
  // A domain without a Liquid card (the toggle domains) gets HA more-info instead (D-13).
  if (!sheetCardTag(config.entity)) {
    host.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: config.entity }, bubbles: true, composed: true }));
    return;
  }
  const returnTo = opts.returnTo ?? deepActive() ?? host;
  void sheet().openFor(host as HTMLElement & { hass?: HomeAssistant }, config, returnTo, opts.mode);
}

/** The open sheet follows a new config of the card that opened it (a no-op for any other host). */
export function reconfigureLightSheet(host: HTMLElement, config: LightCardConfig): void {
  shared?.reconfigureFor(host, config);
}

/** Close the sheet when `host` opened it. Cards do not need this on disconnect: the sheet closes itself when its owner leaves. */
export function closeLightSheet(host: HTMLElement): void {
  shared?.closeFor(host);
}

/** The shared sheet, for tests and the dev harness. */
export const lightSheet = (): LiquidHomeSheet | undefined => shared;

/** What openEntitySheet takes: a card config of any domain (cover and fan cards, plan 2.9). */
export interface EntitySheetConfig {
  type: string;
  entity: string;
  [option: string]: unknown;
}

/**
 * Opens the card of the entity's domain (light, cover, fan, media, sensor, lock or alarm card) as a sheet over `host`,
 * the same sheet as openLightSheet: History for the entity, Close, focus return, following the host's hass, browser
 * back closes it. A domain without a Liquid card (the toggle domains) fires HA's `hass-more-info` from `host` instead
 * (D-13). A call while the sheet is open does nothing.
 */
export function openEntitySheet(host: HTMLElement, config: EntitySheetConfig, opts: LightSheetOptions = {}): void {
  // Safe: the sheet only reads `entity` and `look` and hands the rest to the hosted card's own setConfig.
  openLightSheet(host, config as unknown as LightCardConfig, opts);
}

/**
 * The ActionHost `confirm` of the tile and the badge (plan 2.10, D-6): asks `opts` in the shared sheet's confirm mode
 * on behalf of `host` (it follows the host's hass and takes its theme radius and blur; the dialog glass follows `look`).
 * Resolves true on OK; false on Cancel, the close button, Escape, the backdrop, browser back, removal of `host`, or
 * when there is no hass to open with. Focus starts on Cancel and returns to the control that was focused when asked
 * (else `host`); `pressed`, the element core passes as the second argument of ActionHost.confirm (a touch tap leaves no
 * focus on it), takes precedence. A confirm while a card is open replaces the card view and restores it on the answer;
 * a confirm while another confirm is open resolves false at once. On OK the promise resolves once the history step has
 * landed: the page's entry for a lone confirm, the card's entry for a stacked one. So the action that follows (a
 * more-info, a navigate, also with navigation_replace) never acts on the confirm's marker. Escape, the backdrop and
 * removal of `host` resolve false at once (nothing runs).
 *
 *     const actionHost: ActionHost = { openSheet, toast, confirm: (opts, el) => confirmInSheet(this, opts, this._config.look, el) };
 */
export function confirmInSheet(host: HTMLElement, opts: ConfirmOptions, look?: SheetConfig['look'], pressed?: HTMLElement): Promise<boolean> {
  const returnTo = pressed ?? deepActive() ?? host;
  return sheet().confirm(host as HTMLElement & { hass?: HomeAssistant }, opts, returnTo, look);
}
