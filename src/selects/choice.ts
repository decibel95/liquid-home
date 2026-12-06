import { LitElement, css, html } from 'lit';
import {
  ChoiceListController,
  WriterLease,
  glassTokens,
  popoverStyles,
  renderChoiceList,
  type ChoiceCloseReason,
  type ChoiceOption,
  type HomeAssistant,
  type SliderMotion,
} from '@decibel95/liquid-core';
import { defaultConfig } from '../cards/tile/config';
import { writeHold } from '../config';
import { t } from '../i18n';
import { isSelectEntity, selectChoices, selectedOption } from './model';
import { selectWriters, type SelectWriter } from './writer';

/**
 * The choice list glue (plan 2.3.2; P6-CHO-13 A, P6-TOK-19, GD7-6 to GD7-9, D-12). `openChoice` opens the core popover
 * (`ChoiceListController`, native `popover="manual"` in the top layer, else the fixed fallback) under a select tile
 * or badge. The rows come from `selectChoices` (option labels through core `optionLabel`), a pick goes through the
 * shared `SelectWriter` (optimistic, silent revert, the raw option sent), and the list refreshes in place when the
 * entity's options change. The tile and the badge call the same function, so they open the same list and write once.
 */

const TAG = 'liquid-home-choice';

/** Where focus goes back to on Escape, a pick and Tab (the control that opened the list), and its `aria-expanded`. */
class ReturningController extends ChoiceListController {
  returnTo?: HTMLElement;

  override close(reason: ChoiceCloseReason): void {
    const was = this.isOpen;
    // The anchor is a tile or badge host that cannot take focus, so core's own focus return does nothing: do it here.
    const panel = this.host.renderRoot?.querySelector<HTMLElement>('.lc-pop');
    const active = (panel?.getRootNode() as ShadowRoot | Document | undefined)?.activeElement;
    const focusInside = !!active && !!panel?.contains(active);
    super.close(reason);
    if (!was) return;
    if (reason === 'pick' || reason === 'escape' || reason === 'tab') this.returnTo?.focus();
    else if (focusInside && reason !== 'outside') {
      this.returnTo?.focus({ preventScroll: true });
      if (reason === 'refresh') this._rescueFocus().catch(() => undefined);
    }
    this.returnTo?.setAttribute('aria-expanded', 'false');
  }

  /**
   * A 'refresh' close (the entity went unavailable or lost its options) comes with a render that disables the chip the
   * list was opened from, and focus on a disabled control drops to the page. Once the owner has rendered, focus goes to
   * its body button (where a body-opened list returns to) when the control is disabled or gone, and only while focus
   * is still lost (on nothing, the page body, the owner or that control): focus the user moved elsewhere stays. A tile
   * whose body is no button (no body action) has nothing to receive it, so focus stays lost there, as in 0.6.
   * It relies on the owner's `updateComplete` resolving after the render that disables the chip: the owner's hass
   * setter queues that update before `_sync` closes the list.
   */
  private async _rescueFocus(): Promise<void> {
    const owner = (this.host as LiquidHomeChoice).owner as (HTMLElement & { updateComplete?: Promise<unknown> }) | undefined;
    const target = this.returnTo;
    await owner?.updateComplete;
    if (!owner) return;
    const gone = !target?.isConnected || (target as HTMLButtonElement).disabled === true;
    if (!gone) return;
    const rootActive = (owner.getRootNode() as Document | ShadowRoot).activeElement;
    const innerActive = owner.shadowRoot?.activeElement;
    const lost = (!rootActive || rootActive === document.body || rootActive === owner) && (!innerActive || innerActive === target);
    if (lost) owner.shadowRoot?.querySelector<HTMLElement>('button.body')?.focus({ preventScroll: true });
  }
}

const sameRows = (a: readonly ChoiceOption[], b: readonly ChoiceOption[]): boolean => a.length === b.length && a.every((o, i) => o.value === b[i].value && o.label === b[i].label);

/** The owner's hass: a tile or badge is a card element with a `hass` property. */
const hassOf = (owner: HTMLElement): HomeAssistant | undefined => (owner as HTMLElement & { hass?: HomeAssistant }).hass;

/** The owner's card config (a tile and a badge have one; only a tile has `write_hold`): its `write_hold` and `look.motion`. */
const ownerConfig = (owner: HTMLElement | undefined) => (owner as (HTMLElement & { _config?: { write_hold?: unknown; look?: { motion?: string } } }) | undefined)?._config;

let current: LiquidHomeChoice | undefined;
/** Every list element on the page, so `closeChoice` finds the ones an owner has. */
const live = new Set<LiquidHomeChoice>();

/**
 * The one list element of an open choice: created under the owner's shadow root (so it inherits the card's look
 * variables and goes with it when the card leaves the page), removed again when the list closes. Internal; not a
 * documented card tag.
 */
export class LiquidHomeChoice extends LitElement {
  static override styles = [glassTokens, popoverStyles, css`:host { display: contents; }`];

  readonly ctl = new ReturningController(this);
  owner!: HTMLElement;
  entityId = '';
  private _name?: string;
  private _glass: 'dark' | 'light' = 'dark';
  private _motion?: SliderMotion;
  private readonly _lease = new WriterLease<SelectWriter>(selectWriters, () => this._sync());

  /** The core controller closes the list when the card is in the picker preview or the dashboard edit mode (D-35). */
  get preview(): boolean {
    return (this.owner as HTMLElement & { preview?: boolean } | undefined)?.preview === true;
  }
  get editMode(): boolean {
    return (this.owner as HTMLElement & { editMode?: boolean } | undefined)?.editMode === true;
  }

  get isOpen(): boolean {
    return this.ctl.isOpen;
  }

  /** Open under `owner`; false when there is nothing to choose from (the entity is gone or unavailable, or lists no option). */
  show(owner: HTMLElement, entityId: string, returnTo: HTMLElement, name?: string): boolean {
    const hass = hassOf(owner);
    const s = hass?.states?.[entityId];
    if (!hass || !s || s.state === 'unavailable') return false;
    const options = selectChoices(hass, s);
    if (!options.length) return false;
    this.owner = owner;
    this.entityId = entityId;
    this._name = name || undefined;
    const root = owner.shadowRoot;
    this._glass = root?.querySelector('.g-light') ? 'light' : 'dark';
    this._motion = ownerConfig(owner)?.look?.motion === 'minimal' ? 'minimal' : undefined;
    const writer = this._lease.get(entityId);
    writer.observe(hass);
    this.ctl.returnTo = returnTo;
    returnTo.setAttribute('aria-expanded', 'true');
    this.ctl.open(owner, options, selectedOption(s, writer.option), (value) => this._pick(value));
    return true;
  }

  close(): void {
    this.ctl.close('outside');
  }

  private _hass(): HomeAssistant | undefined {
    return (this.owner && hassOf(this.owner)) ?? this._lease.current?.hass;
  }

  private _pick(value: string): void {
    const writer = this._lease.current;
    const hass = this._hass();
    if (!writer) return;
    if (hass) writer.hass = hass;
    // The writer is shared by every card of the entity: each pick sets the hold of this owner, the default when it has none (0 is kept, GD7-15).
    const hold = ownerConfig(this.owner)?.write_hold;
    writer.hold = typeof hold === 'number' ? writeHold(hold, defaultConfig.write_hold) : defaultConfig.write_hold;
    writer.select(value);
  }

  /** The entity changed while the list is open (GD7-8): rows or the checked option moved, so refresh in place. */
  private _sync(): void {
    if (!this.ctl.isOpen) return;
    const hass = this._hass();
    const s = hass?.states?.[this.entityId];
    if (!hass || !s || s.state === 'unavailable') return this.ctl.close('refresh');
    const options = selectChoices(hass, s);
    const selected = selectedOption(s, this._lease.current?.option);
    if (!sameRows(options, this.ctl.options) || selected !== this.ctl.selected) this.ctl.refresh(options, selected);
  }

  protected override render() {
    const hass = this._hass();
    const s = hass?.states?.[this.entityId];
    const name = this._name ?? (typeof s?.attributes.friendly_name === 'string' && s.attributes.friendly_name ? s.attributes.friendly_name : this.entityId);
    return html`<div class="g-${this._glass}">${renderChoiceList(this.ctl, { label: name, t: (key, vars) => t(hass, key, vars), motion: this._motion })}</div>`;
  }

  protected override updated(): void {
    // The list closed (a pick, Escape, an outside tap, a scroll): the element has done its work.
    if (!this.ctl.isOpen) this.remove();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._lease.release();
    if (current === this) current = undefined;
    live.delete(this);
  }
}

/**
 * Opens the choice list of a select or input_select under `owner` (a tile or a badge element with a `hass` property).
 * The list sits under the owner (the tile, or the badge pill), is as wide as it with a minimum of 188 px, and flips,
 * shifts and closes on scroll and resize (GD7-7). `returnTo` is the control that was pressed (the tile body, the chip,
 * the badge button): it gets `aria-expanded` while the list is open and takes focus back on Escape, a pick and Tab. A
 * second call for the same owner and entity while the list is open closes it (the anchor toggles); a call for another
 * owner moves the list there. `name` is the panel label's name (the card's display name), else the entity's friendly
 * name. Does nothing for another domain, a missing or unavailable entity, a card in the picker
 * preview or the dashboard edit mode, or an entity without options.
 */
export function openChoice(owner: HTMLElement, entityId: string, returnTo?: HTMLElement, name?: string): void {
  if (!owner || typeof owner.getBoundingClientRect !== 'function' || !isSelectEntity(entityId)) return;
  const flags = owner as HTMLElement & { preview?: boolean; editMode?: boolean };
  if (flags.preview === true || flags.editMode === true) return;
  const prev = current;
  if (prev?.isOpen) {
    const same = prev.owner === owner && prev.entityId === entityId;
    prev.close();
    if (same) return;
  }
  if (!customElements.get(TAG)) customElements.define(TAG, LiquidHomeChoice);
  const el = document.createElement(TAG) as LiquidHomeChoice;
  if (!el.show(owner, entityId, returnTo ?? owner, name)) return;
  current = el;
  live.add(el);
  (owner.shadowRoot ?? owner).append(el);
}

/**
 * Closes every open choice list that belongs to `owner`. A tile or badge calls it when its entity changes, so a list
 * never writes the old entity. Idempotent; does nothing when no list is open.
 */
export function closeChoice(owner: HTMLElement): void {
  for (const el of [...live]) if (el.owner === owner) el.close();
}
