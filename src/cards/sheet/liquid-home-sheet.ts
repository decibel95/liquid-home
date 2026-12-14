import { adoptStyles, html, nothing, render, svg, type PropertyValues } from 'lit';
import {
  ICONS,
  LiquidSheetBase,
  WriterLease,
  confirmStyles,
  glassTokens,
  renderConfirm,
  type ConfirmOptions,
  type HomeAssistant,
  type SheetConfig,
  type SheetOwner,
  type Vars,
} from '@decibel95/liquid-core';
import { TAGS } from '../../const';
import { t } from '../../i18n';
import { defaultLook } from '../../config';
import type { LightCardConfig, LightMode } from '../light/config';
import { MEDIA_FEATURE, mediaView, mediaWriters, type MediaViewOptions, type MediaWriter } from '../../media';
import { afterSheetHistory, enterSheetHistory, leaveSheetHistory, type SheetEntry } from './history';

/** What the light card must offer the sheet: Lovelace's setConfig, a hass property and the pill mode to open in. */
type LightCardElement = HTMLElement & {
  setConfig?: (config: Record<string, unknown>) => void;
  hass?: HomeAssistant;
  setPillMode?: (mode: LightMode) => void;
  /** Cards that have a card-face History button hide it while hosted here (the sheet's own History is in the header). */
  inSheet?: boolean;
};

/** The Liquid card of each domain the sheet hosts (plan 2.10, 2.9, 2.8; lock and alarm D-13). */
const SHEET_CARDS: Readonly<Record<string, string>> = {
  light: TAGS.light,
  cover: TAGS.cover,
  fan: TAGS.fan,
  media_player: TAGS.media,
  sensor: TAGS.sensor,
  binary_sensor: TAGS.sensor,
  lock: TAGS.lock,
  alarm_control_panel: TAGS.alarm,
  // The climate dial hosts a climate, a water heater and a humidifier (Liquid Home 0.8).
  climate: TAGS.climateDial,
  water_heater: TAGS.climateDial,
  humidifier: TAGS.climateDial,
};

/**
 * The card a sheet hosts for an entity, by its domain; undefined for a domain without a Liquid card (the toggle
 * domains): `sheet` on those runs HA more-info instead, no domain falls to the light card (D-13).
 */
export function sheetCardTag(entity: string): string | undefined {
  const domain = entity.split('.')[0];
  return Object.prototype.hasOwnProperty.call(SHEET_CARDS, domain) ? SHEET_CARDS[domain] : undefined;
}

/** A confirm on the sheet: its words, the answer to give, and the card it replaced (restored on the answer). */
interface Ask {
  owner: SheetOwner;
  opts: ConfirmOptions;
  resolve: (ok: boolean) => void;
  returnTo: HTMLElement | null;
  /** The card that was open when the confirm came: swapped out, restored on the answer (a confirm stacks nothing). */
  card?: { owner: SheetOwner; config: LightCardConfig; returnTo: HTMLElement | null };
  /** The history entry of a confirm stacked on a card, so back answers the confirm and keeps the card. */
  entry?: SheetEntry;
  content?: HTMLElement;
}

const isMedia = (entity: string | undefined): boolean => !!entity && entity.startsWith('media_player.');

/** HA's own hass, for an owner that has none (opened from the page itself). */
export const pageHass = (): HomeAssistant | undefined => (document.querySelector('home-assistant') as SheetOwner | null)?.hass;

/** The core sheet reads `look` (light card configs carry it optionally until normalized) and `historyEntityId` (the history button). */
const asSheetConfig = (config: LightCardConfig): LightCardConfig & SheetConfig => ({
  ...config,
  look: { ...defaultLook, ...(config.look ?? {}) },
  // The climate dial has its own History button (show_history), so the sheet header adds none.
  historyEntityId: sheetCardTag(config.entity) === TAGS.climateDial ? undefined : config.entity,
});

/**
 * The light card in a modal sheet (core LiquidSheetBase): a native <dialog> in the top layer with the card's own
 * glass, the backdrop, the open animation (none under reduced motion or look.motion minimal) and Close in the
 * card's header (slot "header-action"). Opened with core openFor(): the card follows its owner's hass, takes the
 * owner's --lc-radius and --lc-blur, and the sheet closes when the owner leaves the page (a synchronous move keeps it).
 * The cover, fan, media, sensor, lock and alarm cards are hosted the same way (by the entity's domain). The card is
 * created by tag name, so this module never imports it. One sheet serves the document (open.ts).
 *
 * Confirm mode (plan 2.10, D-6): confirm() shows core's confirm panel in the same sheet instead of a card. A confirm
 * while a card is open stacks nothing: the card view is replaced and comes back on the answer.
 * Browser back closes the sheet or answers a confirm (LV-2, D-14): each open layer owns one history entry (history.ts).
 */
export class LiquidHomeSheet extends LiquidSheetBase<LightCardConfig & SheetConfig> {
  /** The card owner (the tile, badge or room card that opened the card). */
  private _owner?: SheetOwner;
  /** Whose hass the open content follows: the card owner, or the element that asked for a confirm. */
  private _hassFrom?: SheetOwner;
  private _entity?: string;
  /** The config of the hosted card, kept to restore the card after a stacked confirm. */
  private _card?: LightCardConfig;
  /** The tag of the card being created, picked from the entity's domain in openFor. */
  private _tag: string = TAGS.light;
  /** The pill mode for the card being created (the room's White and Colour buttons); not stored anywhere. */
  private _mode?: LightMode;
  /** Where focus returns on close, kept so a cross-domain reconfigure can reopen with it. */
  private _focusBack?: HTMLElement | null;
  /** The history entry of the open sheet (the card's, or a lone confirm's). */
  private _entry?: SheetEntry;
  /** The confirm shown, while the sheet is in confirm mode. */
  private _ask?: Ask;
  /** A confirm answered whose promise waits for the sheet's history step: a new confirm waits until its action has run. */
  private _answering?: Ask;
  /** True while the content swaps between a card and a confirm: that close is not the sheet closing. */
  private _swap = false;
  /** The shared media writer behind Shuffle and Repeat (acquired while a media sheet is open, released on close). */
  private readonly _lease = new WriterLease<MediaWriter>(mediaWriters, () => this.requestActions());

  constructor() {
    super();
    // The sheet sits in document.body, a sibling of <home-assistant>, which only listens on itself: a hosted card's
    // more-info or toast request is passed on to it (BH-D 1).
    this.addEventListener('hass-more-info', this._forward);
    this.addEventListener('hass-notification', this._forward);
    // The climate dial leaves the page through its own History button: close now, before it navigates.
    this.addEventListener('liquid-climate-close', (e) => {
      e.stopPropagation();
      this.close();
    });
  }

  /**
   * Re-dispatch a hosted card's HA request on <home-assistant>. More-info closes the sheet first (HA's dialog would
   * open behind the modal) and goes to HA only once the sheet's own history entry is popped, so HA's dialog opens over
   * the page's entry and not over our marker (0.6 V9 finding 1, history.ts afterSheetHistory).
   */
  private readonly _forward = (e: Event): void => {
    const ha = document.querySelector('home-assistant');
    if (!ha || e.target === ha) return;
    e.stopPropagation();
    const send = (): void => {
      ha.dispatchEvent(new CustomEvent(e.type, { detail: (e as CustomEvent).detail, bubbles: true, composed: true }));
    };
    if (e.type !== 'hass-more-info') return send();
    if (this.isOpen) this.close();
    afterSheetHistory(send);
  };

  protected override createContent(): HTMLElement {
    const ask = this._ask;
    if (ask && !ask.content) return (ask.content = this._confirmContent(ask));
    const card = document.createElement(this._tag) as LightCardElement;
    if (this._mode) card.setPillMode?.(this._mode);
    return card;
  }

  /**
   * The confirm panel's content: a plain element whose shadow root renders core renderConfirm with glassTokens and
   * confirmStyles (no new custom element, D-6). The sheet's own slotted Close goes into its light DOM, where no slot
   * shows it: the panel has its own round close button.
   */
  private _confirmContent(ask: Ask): HTMLElement {
    const el = document.createElement('div');
    el.className = 'confirm';
    const root = el.attachShadow({ mode: 'open' });
    adoptStyles(root, [glassTokens, confirmStyles]);
    render(renderConfirm(ask.opts, (ok) => this._answer(ask, ok)), root);
    return el;
  }

  protected override applyConfig(content: HTMLElement, config: LightCardConfig & SheetConfig): void {
    if (content === this._ask?.content) return;
    // Every hosted card is told it is in the sheet (harmless for cards without the property): the media card hides its History button.
    (content as LightCardElement).inSheet = true;
    (content as LightCardElement).setConfig?.(config as unknown as Record<string, unknown>);
  }

  /** Media players: Shuffle and Repeat, before History and Close (plan 2.8). Other domains: none. */
  protected override headerActions(config: LightCardConfig & SheetConfig): unknown {
    if (!isMedia(config.entity)) {
      this._lease.release();
      return nothing;
    }
    const entityId = config.entity;
    // Idempotent: the lease keeps the writer it has for this entity, so acquiring while rendering is intended.
    const writer = this._lease.get(entityId);
    const view = mediaView(this.hass?.states?.[entityId], { entityId, hass: this.hass as unknown as MediaViewOptions['hass'], pending: writer.pending });
    if (view.state === 'off' || view.state === 'unavailable' || view.state === 'unknown') return nothing;
    const icon = (path: string) =>
      svg`<svg class="i" width="18" height="18" viewBox="0 0 24 24" stroke-width="2" aria-hidden="true"><path d=${path}></path></svg>`;
    const shuffle = view.features & MEDIA_FEATURE.SHUFFLE_SET
      ? html`<button class="act shuffle" slot="header-action" aria-label=${this.tr('media.sheet.shuffle')} aria-pressed=${view.shuffle ? 'true' : 'false'} @click=${() => this._write(entityId, (w) => w.toggleShuffle())}>${icon(ICONS.shuffle)}</button>`
      : nothing;
    const label = view.repeat === 'one' ? 'repeatOne' : view.repeat === 'all' ? 'repeatAll' : 'repeatOff';
    const repeat = view.features & MEDIA_FEATURE.REPEAT_SET
      ? html`<button class="act repeat" slot="header-action" aria-label=${this.tr(`media.sheet.${label}`)} aria-pressed=${view.repeat === 'off' ? 'false' : 'true'} @click=${() => this._write(entityId, (w) => w.cycleRepeat())}>${icon(view.repeat === 'one' ? ICONS.repeat1 : ICONS.repeat)}</button>`
      : nothing;
    return [shuffle, repeat];
  }

  private _write(entityId: string, call: (w: MediaWriter) => void): void {
    const w = this._lease.get(entityId);
    if (this.hass) {
      w.hass = this.hass;
      w.observe(this.hass);
    }
    call(w);
  }

  /** The writer sees every hass, so held values end when HA reports them (core redraws the actions on a hass change; the lease redraws them on a pending change). */
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const entity = this._entity;
    if (isMedia(entity) && changed.has('hass') && this.hass && this.isOpen && !this._ask) this._lease.get(entity!).observe(this.hass);
  }

  /**
   * The content closed by any path (Close, Escape, the backdrop, History, a native-only dialog close, owner removal,
   * browser back): release the media writer; a confirm is answered false (a stacked one brings its card back); a sheet
   * that is really gone gives up its history entry.
   */
  protected override onClosed(): void {
    this._lease.release();
    if (this._swap) return;
    if (this._ask) this._answer(this._ask, false);
    if (!this.isOpen) this._end();
  }

  /** The sheet is closed for good: drop its history entry (popped unless back already left it) and its owner. */
  private _end(): void {
    if (this._entry) leaveSheetHistory(this._entry);
    this._entry = undefined;
    this._owner = undefined;
    this._hassFrom = undefined;
    this._card = undefined;
  }

  /** Browser back left the sheet's entry: close without popping again. */
  private _leftByBack(): void {
    this._entry = undefined;
    this.close();
  }

  /** Close the current content as part of a swap (card to confirm, confirm back to card, another domain's card). */
  private _swapOut(): void {
    this._swap = true;
    try {
      super.close();
    } finally {
      this._swap = false;
    }
  }

  /**
   * The answer to `ask` (once): close the sheet, or bring back the card it replaced, then resolve it once the sheet's
   * history step has landed (BH-S 1, 2). The confirmed action runs from the tile or badge in HA's DOM, not through
   * _forward: a more-info opened before our pop lands would have HA mark our entry, and a navigation_replace would
   * replace it, instead of the page's entry.
   */
  private _answer(ask: Ask, ok: boolean, byBack = false): void {
    if (this._ask !== ask) return;
    this._ask = undefined;
    this._answering = ask;
    const done = (): void => {
      if (this._answering === ask) this._answering = undefined;
      ask.resolve(ok);
    };
    const card = ask.card;
    if (!card) {
      if (this.isOpen) this.close();
      afterSheetHistory(done);
      return;
    }
    if (ask.entry && !byBack) leaveSheetHistory(ask.entry);
    if (this.isOpen) this._swapOut();
    if (this.isConnected && card.owner.isConnected) void this._openCard(card.owner, card.config, card.returnTo, undefined, false);
    if (!this.isOpen) this._end();
    afterSheetHistory(done);
  }

  /** Product strings (core, product and card layers), so Close is in the user's language like the cards. */
  protected override tr(key: string, vars?: Vars): string {
    return t(this.hass, key, vars);
  }

  /** An owner without hass (the page itself) uses HA's page hass. */
  private _adoptHass(owner: SheetOwner): void {
    this._hassFrom = owner;
    if (!owner.hass) {
      const hass = pageHass();
      if (hass) this.hass = hass;
    }
  }

  /**
   * Open the card of the entity's domain for `config` on behalf of `owner` (core openFor); focus returns to `returnTo`
   * on close. `mode` opens the light card in that pill mode. An owner without hass (the page itself) uses HA's page
   * hass. A domain without a Liquid card opens nothing (open.ts runs more-info for it, D-13). The open sheet gets one
   * history entry, so browser back closes it.
   */
  override async openFor(owner: SheetOwner, config: LightCardConfig, returnTo?: HTMLElement | null, mode?: LightMode): Promise<void> {
    if (this.isOpen || !sheetCardTag(config.entity)) return;
    await this._openCard(owner, config, returnTo ?? owner, mode, true);
  }

  private async _openCard(owner: SheetOwner, config: LightCardConfig, returnTo: HTMLElement | null, mode: LightMode | undefined, withEntry: boolean): Promise<void> {
    this._adoptHass(owner);
    this._owner = owner;
    this._entity = config.entity;
    this._card = config;
    this._tag = sheetCardTag(config.entity) ?? TAGS.light;
    this._mode = mode;
    this._focusBack = returnTo;
    // open() creates the content before its first await, so the mode is only read for this card.
    const opening = super.openFor(owner, asSheetConfig(config), returnTo);
    this._mode = undefined;
    if (withEntry && this.isOpen && !this._entry) this._entry = enterSheetHistory(() => this._leftByBack());
    await opening;
  }

  /**
   * Confirm mode (plan 2.10, 2.1.3): ask `opts` in the sheet, on behalf of `owner` (it follows the owner's hass and
   * closes when the owner leaves). Resolves true on OK; false on Cancel, the panel's close button, Escape, the
   * backdrop, browser back and owner removal. Focus starts on Cancel and returns to `returnTo` (the element that
   * started the action). A confirm while a card is open replaces the card view and restores it on the answer (back
   * answers the confirm and keeps the card); a confirm while another is open resolves false at once. OK and Cancel
   * resolve once the sheet's history step has landed; Escape, the backdrop and owner removal resolve without waiting
   * for their own step. A confirm that comes while an earlier answer still waits for its step opens a task after that
   * answer, so the earlier action runs first (on the page's entry, or the card's for a stacked confirm); it resolves
   * false instead when the sheet or `owner` left the page during that wait.
   */
  confirm(owner: SheetOwner, opts: ConfirmOptions, returnTo: HTMLElement | null = owner, look?: SheetConfig['look']): Promise<boolean> {
    if (this._ask) return Promise.resolve(false);
    if (this._answering) {
      return new Promise<boolean>((resolve) =>
        afterSheetHistory(() =>
          setTimeout(() => resolve(this.isConnected && owner.isConnected ? this._confirmNow(owner, opts, returnTo, look) : false), 0),
        ),
      );
    }
    return this._confirmNow(owner, opts, returnTo, look);
  }

  /** confirm() once no earlier answer waits for its history step. */
  private _confirmNow(owner: SheetOwner, opts: ConfirmOptions, returnTo: HTMLElement | null, look: SheetConfig['look'] | undefined): Promise<boolean> {
    if (this._ask) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const ask: Ask = { owner, opts, resolve, returnTo };
      this._ask = ask;
      if (this.isOpen && this._owner && this._card) {
        ask.card = { owner: this._owner, config: this._card, returnTo: this._focusBack ?? null };
        this._swapOut();
        ask.entry = enterSheetHistory(() => this._answer(ask, false, true));
      }
      this._adoptHass(owner);
      const config = { entity: '', name: opts.title, look: { ...defaultLook, ...(look ?? {}) } } as unknown as LightCardConfig & SheetConfig;
      const opening = super.openFor(owner, config, returnTo);
      if (!this.isOpen) {
        // Nothing to ask in (no hass): the action does not run.
        this._answer(ask, false);
        return;
      }
      if (!ask.card && !this._entry) this._entry = enterSheetHistory(() => this._leftByBack());
      void opening.then(() => {
        if (this._ask === ask) ask.content?.shadowRoot?.querySelector<HTMLButtonElement>('button.cancel')?.focus();
      });
    });
  }

  /** Core follows the owner's hass once per frame; an owner without one follows HA's page hass instead. */
  override pushHass(hass: HomeAssistant | undefined): void {
    super.pushHass(hass ?? (this._hassFrom && !this._hassFrom.hass ? pageHass() : undefined));
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._owner = undefined;
    this._lease.release();
  }

  /** The owner's config changed while open: the card follows it. Other owners are ignored. */
  reconfigureFor(owner: HTMLElement, config: LightCardConfig): void {
    const card = this._ask?.card;
    if (card && card.owner === owner) {
      // A confirm stands in for this card: it comes back with the new config.
      card.config = config;
      return;
    }
    if (this.owner !== owner) return;
    const tag = sheetCardTag(config.entity);
    if (tag !== this._tag) {
      // Another domain needs another hosted card: swap it in the same sheet and history entry (focus return kept,
      // V9 follow-up 8). A domain without a Liquid card closes the sheet.
      if (!tag) {
        this.close();
        return;
      }
      const returnTo = this._focusBack ?? null;
      this._swapOut();
      if (owner.isConnected) void this._openCard(owner as SheetOwner, config, returnTo, undefined, false);
      if (!this.isOpen) this._end();
      return;
    }
    this._entity = config.entity;
    this._card = config;
    this.reconfigure(asSheetConfig(config));
  }

  /** Close when `owner` opened the sheet (also when a confirm stands in for its card). */
  closeFor(owner: HTMLElement): void {
    const ask = this._ask;
    if (ask?.card?.owner === owner) {
      if (ask.entry) leaveSheetHistory(ask.entry);
      ask.card = undefined;
      ask.entry = undefined;
      this.close();
      return;
    }
    if (this.owner === owner) this.close();
  }

  /** The card that opened the sheet, while it shows that card (undefined in confirm mode). */
  get owner(): HTMLElement | undefined {
    return this.isOpen && !this._ask ? this._owner : undefined;
  }

  /** The entity shown, while the sheet shows its card (undefined in confirm mode). */
  get entity(): string | undefined {
    return this.isOpen && !this._ask ? this._entity : undefined;
  }

  /** Whether the sheet shows a confirm. */
  get confirming(): boolean {
    return this.isOpen && !!this._ask;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'liquid-home-sheet': LiquidHomeSheet;
  }
}
