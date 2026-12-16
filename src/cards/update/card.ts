import { html, LitElement, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  focusRing,
  glassTokens,
  hassNeedsRender,
  ICONS,
  renderSlider,
  resolveGlass,
  rgba,
  SliderController,
  sliderStyles,
  thresholdColour,
  tileChrome,
  tileGridOptions,
  TILE,
  TINT,
  type HassEntity,
  type HomeAssistant,
  type SliderView,
} from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import { withUnit, type SensorHass } from '../../sensors';
import { stateWord } from '../../toggles';
import {
  installPlan,
  releaseNotesBlocks,
  updateActions,
  updateLayout,
  updateProgress,
  updateSub,
  updateTint,
  updateView,
  type NotesBlock,
  type UpdateView,
} from '../../updates/model';
import { fetchReleaseNotes, installCall, sendUpdate, skipCall } from '../../updates/writer';
import { moreInfo } from '../tile/host';
import { tileRowStyles } from '../valve/styles';
import { isUpdateEntity, normalizeConfig, type NormalizedUpdateConfig } from './config';
import { updateCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home update card: set `entity` to an update entity (update.*).';

/** How long "Command failed" stays in the sub line. */
export const ERROR_MS = 6_000;

type Dialog = 'confirm' | 'notes';
type Notes = { status: 'loading' } | { status: 'ready'; blocks: NotesBlock[] } | { status: 'none' };

/**
 * The Liquid Home update card (gate 2 prototype 0.9 update; P7-COL-5, P7-TOK-8, P7-CHO-11 A, P7-CHO-12 A, P7-CON-2):
 * the tile frame with the rotate glyph, the name and the version line. An available update has row 2 with a Release
 * notes chip (RELEASE_NOTES), a Skip text button (option) and an Install chip (only with INSTALL, never disabled); without any chip row 2 is not drawn. Install asks first in a
 * dialog "Install <version>?" with a "Back up first" switch for entities that support backups, then calls
 * `update.install`. An installing update shows a read-only progress bar with its percentage (PROGRESS) or an
 * indeterminate segment. Up to date, skipped and unavailable fall back to the compact tile. Never a warning colour.
 */
export class LiquidHomeUpdateCard extends LitElement {
  static override styles = [glassTokens, focusRing, sliderStyles, tileChrome, tileRowStyles, updateCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  /** Set by HA while the card is shown in the editor preview: a card hidden when up to date then stays visible. */
  @property({ type: Boolean, attribute: false }) preview = false;
  @state() private _config?: NormalizedUpdateConfig;
  @state() private _dialog?: Dialog;
  /** The "Back up first" switch of the open confirm dialog. */
  @state() private _backup = true;
  @state() private _notes: Notes = { status: 'loading' };
  /** The last call failed: the sub line says so for ERROR_MS. */
  @state() private _failed = false;

  /** Read-only: only draws the bar (no gesture ever starts). */
  private readonly _bar = new SliderController(this);
  /** The control that opened the dialog: focus returns there on close. */
  private _returnTo?: HTMLElement;
  private _errorTimer?: ReturnType<typeof setTimeout>;
  /** Counts the release notes reads, so an answer of an earlier read is dropped. */
  private _notesRead = 0;

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isUpdateEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    const next = normalizeConfig(raw);
    if (next.entity !== this._config?.entity) this._reset();
    this._config = next;
  }

  getCardSize(): number {
    return this._layout() === 'default' ? 2 : this._layout() === 'hidden' ? 0 : 1;
  }

  getGridOptions() {
    return tileGridOptions(this._layout() === 'default' ? 'default' : 'compact', 'update');
  }

  /** The visual editor (`liquid-home-update-card-editor`, src/editor/update.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.updateEditor);
  }

  /** The first update of the instance, one with an update available first. */
  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const ids = Object.keys(hass?.states ?? {}).filter(isUpdateEntity);
    const pick = ids.find((id) => hass?.states[id]?.state === 'on') ?? ids[0];
    return { type: CARD_TYPES.update, entity: pick ?? 'update.example', config_version: 1 };
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._reset();
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    const cfg = this._config;
    if (!changed.has('hass') || changed.size > 1 || !cfg || !this.hass) return true;
    return hassNeedsRender(changed.get('hass') as HomeAssistant | undefined, this.hass, [cfg.entity]);
  }

  protected override willUpdate(): void {
    // The Install dialog asks about an update that is available: once it is not (installing, installed, gone), it closes.
    if (this._dialog !== 'confirm') return;
    const s = this._state();
    if (!s || updateView(s).state !== 'available') this._closeDialog(false);
  }

  protected override updated(): void {
    this._syncHidden();
    const dialog = this.renderRoot.querySelector('dialog');
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    this.renderRoot.querySelector<HTMLElement>('dialog [data-focus]')?.focus();
  }

  /**
   * Hides the host as hui-card (home-assistant/frontend, src/panels/lovelace/cards/hui-card.ts) expects: it reads the
   * element's own `hidden` in _updateVisibility() and re-reads it on a `card-visibility-changed` event from the element
   * (it sets display none and `hidden` on its wrapper itself). So `hidden` is set here and the event fires only when the
   * state really changes. The editor preview never hides (hui-card hides first when the element is hidden).
   */
  private _syncHidden(): void {
    const hidden = this._hidden();
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    this.dispatchEvent(new CustomEvent('card-visibility-changed', { detail: { value: !hidden }, bubbles: true, composed: true }));
  }

  // ---- State -----------------------------------------------------------

  private _state(): HassEntity | undefined {
    const cfg = this._config;
    return cfg ? this.hass?.states[cfg.entity] : undefined;
  }

  private _layout() {
    const s = this._state();
    return s && this._config ? updateLayout(updateView(s), this._config.hide_up_to_date) : 'compact';
  }

  /** Hidden when up to date and `hide_up_to_date` is on; never in the editor preview. */
  private _hidden(): boolean {
    return !this.preview && this._layout() === 'hidden';
  }

  private _reset(): void {
    clearTimeout(this._errorTimer);
    this._errorTimer = undefined;
    this._failed = false;
    this._notesRead++;
    if (this._dialog) this._closeDialog(false);
  }

  private _fail(): void {
    this._failed = true;
    clearTimeout(this._errorTimer);
    this._errorTimer = setTimeout(() => {
      this._errorTimer = undefined;
      this._failed = false;
    }, ERROR_MS);
  }

  /** One service call; a refusal shows "Command failed" (HA's error text is never shown). */
  private async _call(call: ReturnType<typeof installCall>): Promise<void> {
    const hass = this.hass;
    const entity = this._config?.entity;
    if (!hass || !entity) return;
    this._failed = false;
    try {
      await sendUpdate(hass, call);
    } catch {
      if (this._config?.entity === entity && this.isConnected) this._fail();
    }
  }

  private _skip(view: UpdateView): void {
    if (view.state === 'available') void this._call(skipCall(view.entityId));
  }

  /** Install: asks first (the `ask` option), else installs at once with the `backup` default. */
  private _install(view: UpdateView, from: HTMLElement): void {
    const cfg = this._config!;
    if (view.state !== 'available' || !view.features.install) return;
    const plan = installPlan(view, cfg.ask, cfg.backup);
    if (!plan.ask) {
      this._send(view, plan.backup);
      return;
    }
    this._backup = plan.backup;
    this._open('confirm', from);
  }

  /** `update.install`; `backup` goes out only for an entity that supports backups. */
  private _send(view: UpdateView, backup: boolean): void {
    void this._call(installCall(view.entityId, view.features.backup ? backup : undefined));
  }

  // ---- Dialogs ---------------------------------------------------------

  private _open(dialog: Dialog, from: HTMLElement): void {
    this._returnTo = from;
    this._dialog = dialog;
  }

  /** Closes the dialog; focus returns to the control that opened it (or the name when that control is gone). */
  private _closeDialog(restoreFocus = true): void {
    if (!this._dialog) return;
    const back = this._returnTo;
    this._dialog = undefined;
    this._returnTo = undefined;
    if (!restoreFocus) return;
    void this.updateComplete.then(() => (back?.isConnected ? back : this.renderRoot.querySelector<HTMLElement>('button.body'))?.focus());
  }

  private async _openNotes(view: UpdateView, from: HTMLElement): Promise<void> {
    const read = ++this._notesRead;
    this._notes = { status: 'loading' };
    this._open('notes', from);
    let text: string | null = null;
    try {
      text = this.hass ? await fetchReleaseNotes(this.hass, view.entityId) : null;
    } catch {
      // Older Home Assistant, or no notes: the summary below.
    }
    if (read !== this._notesRead) return;
    const blocks = releaseNotesBlocks(text ?? view.summary ?? '');
    this._notes = blocks.length ? { status: 'ready', blocks } : { status: 'none' };
  }

  // ---- Render ----------------------------------------------------------

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) {
      return html`<section class="lc tile default g-dark" style=${styleMap({ '--_blur': `${cfg?.look.blur ?? defaultLook.blur}px` })}>
        <span class="sub">${t(this.hass, 'update.card.loading')}</span>
      </section>`;
    }
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur}px` };
    const s = this._state();
    if (!s) {
      const name = cfg.name || cfg.entity;
      return html`<section class="lc rim tile default g-${glass}" style=${styleMap(vars)} aria-label=${name}>
        <div class="hd"><div class="body"><span class="name">${name}</span><span class="sub">${t(hass, 'update.card.entityNotFound', { entity: cfg.entity })}</span></div></div>
      </section>`;
    }
    const view = updateView(s);
    const layout = updateLayout(view, cfg.hide_up_to_date);
    if (layout === 'hidden' && !this.preview) return html``;
    const name = cfg.name || view.name;
    const sub = this._failed ? t(hass, 'common.commandFailed') : this._subText(view, s);
    const colour = thresholdColour('normal', glass);
    const tinted = updateTint(view.state) === 'neutral';
    const unavailable = view.state === 'unavailable';
    const compact = layout !== 'default';
    // Default size without a row 2 (no chip, not installing): the header sits in the middle, as the vacuum card does.
    const single = !compact && view.state !== 'installing' && !updateActions(view, cfg.skip).row;
    const tone = styleMap({
      background: tinted ? rgba(colour, TINT.tile) : undefined,
      borderColor: tinted ? rgba(colour, TINT.tileEdge) : undefined,
      color: tinted ? 'var(--lc-bright)' : undefined,
    });
    const glyph = compact ? this._glyph(ICONS.rotateCw, TILE.compact.glyph.size, TILE.compact.glyph.stroke) : this._glyph(ICONS.rotateCw, 22, 1.9);
    return html`<section
        class="lc rim tile ${compact ? 'compact' : 'default'}${single ? ' single' : ''} g-${glass} m-${cfg.look.motion}"
        style=${styleMap(vars)}
        aria-label=${t(hass, 'update.aria.card', { name })}
      >
        <div class="hd">
          <span class="power ${unavailable ? 'una' : ''}" aria-hidden="true" style=${tone}>${glyph}</span>
          <button class="body" type="button" @click=${() => moreInfo(this, view.entityId)}>
            <span class="name">${name}</span><span class="sr">, </span><span class="sub ${this._failed ? 'err' : ''}">${sub}</span>
          </button>
        </div>
        ${compact ? nothing : view.state === 'installing' ? this._renderProgress(view, name, colour) : this._renderActions(view, name)}
      </section>
      <span class="sr" aria-live="polite">${this._failed ? `${name}: ${sub}` : ''}</span>
      ${this._dialog ? this._renderDialog(view, name, glass, colour) : nothing}`;
  }

  /** The version line: our words for available, installing, up to date and skipped; HA's state word otherwise. */
  private _subText(view: UpdateView, s: HassEntity): string {
    const sub = updateSub(view);
    return sub.key ? t(this.hass, sub.key, { version: sub.version ?? '' }) : stateWord(this.hass as SensorHass, s);
  }

  private _glyph(path: string, size: number, stroke: number) {
    return svg`<svg class="i" width=${size} height=${size} viewBox="0 0 24 24" stroke-width=${stroke} aria-hidden="true"><path d=${path}></path></svg>`;
  }

  /** Row 2 of an available update: Release notes chip, Skip text button, Install chip (P7-TOK-8). */
  private _renderActions(view: UpdateView, name: string) {
    const hass = this.hass;
    const actions = updateActions(view, this._config!.skip);
    if (!actions.row) return nothing;
    return html`<div class="r2">
      ${actions.notes
        ? html`<button class="press chip notes" type="button" data-action="notes" aria-haspopup="dialog" @click=${(e: Event) => void this._openNotes(view, e.currentTarget as HTMLElement)}>
            <span class="cv">${t(hass, 'update.action.notes')}</span>
            <svg class="i turn" width="16" height="16" viewBox="0 0 24 24" stroke-width="2" aria-hidden="true"><path d=${ICONS.chevronDown}></path></svg>
          </button>`
        : nothing}
      ${actions.skip
        ? html`<button
            class="press chip skip"
            type="button"
            data-action="skip"
            aria-label=${t(hass, 'update.aria.skip', { name })}
            @click=${() => this._skip(view)}
          >
            <span class="cv">${t(hass, 'update.action.skip')}</span>
          </button>`
        : nothing}
      ${actions.install
        ? html`<button
            class="press chip install"
            type="button"
            data-action="install"
            aria-label=${t(hass, 'update.aria.install', { name })}
            @click=${(e: Event) => this._install(view, e.currentTarget as HTMLElement)}
          >
            <span class="cv">${t(hass, 'update.action.install')}</span>
          </button>`
        : nothing}
    </div>`;
  }

  /** P7-TOK-8: the read-only core bar with a percentage, or the indeterminate segment; the percent sits beside it. */
  private _renderProgress(view: UpdateView, name: string, colour: string) {
    const hass = this.hass!;
    const cfg = this._config!;
    const progress = updateProgress(view);
    const label = t(hass, 'update.aria.installing', { name });
    if (progress.kind === 'indeterminate') {
      return html`<div class="r2">
        <div class="lc-slider lc-slider-h" role="progressbar" aria-label=${label}>
          <div class="lc-slider-fill ind" aria-hidden="true" style=${styleMap({ 'background-color': colour })}></div>
        </div>
        <span class="pct word" aria-hidden="true">${t(hass, 'update.progress.installing')}</span>
      </div>`;
    }
    const sliderView: SliderView = {
      kind: 'position',
      orientation: 'horizontal',
      readOnly: true,
      value: progress.value,
      on: true,
      color: colour,
      label,
      valueText: (n) => withUnit(hass, n, '%'),
      motion: cfg.look.motion,
      ticker: true,
      hass,
      i18n: { t },
    };
    return html`<div class="r2">
      ${renderSlider(this._bar, sliderView)}
      <span class="pct" aria-hidden="true">${withUnit(hass, Math.round(progress.value), '%')}</span>
    </div>`;
  }

  // ---- Dialogs render --------------------------------------------------

  private _renderDialog(view: UpdateView, name: string, glass: 'dark' | 'light', colour: string) {
    const cfg = this._config!;
    const confirm = this._dialog === 'confirm';
    return html`<dialog
      class="g-${glass} m-${cfg.look.motion}"
      style=${styleMap({ '--_blur': `${cfg.look.blur}px` })}
      aria-labelledby="dlg-title"
      @cancel=${(e: Event) => {
        e.preventDefault();
        this._closeDialog();
      }}
      @close=${() => this._closeDialog()}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        this._closeDialog();
      }}
      @click=${(e: Event) => e.target === e.currentTarget && this._closeDialog()}
    >
      ${confirm ? this._renderConfirm(view, name, colour) : this._renderNotes(view, name)}
    </dialog>`;
  }

  /** CHO-11 A and CHO-12 A: "Install <version>?" with the "Back up first" switch (only when the entity supports backups). */
  private _renderConfirm(view: UpdateView, name: string, colour: string) {
    const hass = this.hass!;
    const plan = installPlan(view, true, this._backup);
    const tint = { background: rgba(colour, TINT.tile), borderColor: rgba(colour, TINT.tileEdge), color: 'var(--lc-bright)' };
    const title = view.latest ? t(hass, 'update.dialog.install', { version: view.latest }) : t(hass, 'update.dialog.installNoVersion');
    const sub = view.installed ? t(hass, 'update.dialog.now', { name, version: view.installed }) : name;
    return html`<div class="panel rim">
      <div class="head">
        <span class="badge" aria-hidden="true" style=${styleMap(tint)}>${this._glyph(ICONS.rotateCw, 20, 2)}</span>
        <span class="t"><h2 id="dlg-title">${title}</h2><span class="s">${sub}</span></span>
      </div>
      ${plan.backupSupported
        ? html`<div class="mpanel">
            <div class="mrow">
              <span class="ml">${t(hass, 'update.dialog.backup')}</span>
              <button
                class="press sw"
                type="button"
                role="switch"
                data-action="backup"
                aria-checked=${this._backup ? 'true' : 'false'}
                aria-label=${t(hass, 'update.dialog.backup')}
                @click=${() => (this._backup = !this._backup)}
              ></button>
            </div>
          </div>`
        : nothing}
      <div class="answers">
        <button class="press chip" type="button" data-action="cancel" data-focus @click=${() => this._closeDialog()}>${t(hass, 'update.dialog.cancel')}</button>
        <button
          class="press chip"
          type="button"
          data-action="confirm"
          style=${styleMap(tint)}
          @click=${() => {
            // The entity may have changed since the dialog opened: install only what is still available and installable.
            const s = this._state();
            const live = s && updateView(s);
            if (!live || live.state !== 'available' || !live.features.install || live.latest !== view.latest) {
              this._closeDialog();
              return;
            }
            this._closeDialog(false);
            this._send(live, this._backup);
            // The Install chip leaves with the update: focus goes to the name, not to nowhere.
            void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('button.body')?.focus());
          }}
        >
          ${t(hass, 'update.action.install')}
        </button>
      </div>
    </div>`;
  }

  /** The release notes (websocket `update/release_notes`) as text rows, with Close and Skip this update. */
  private _renderNotes(view: UpdateView, name: string) {
    const hass = this.hass!;
    const notes = this._notes;
    const sub = view.latest ? `${name} ${view.latest}` : name;
    const skip = view.state === 'available';
    return html`<div class="panel rim">
      <div class="head">
        <span class="badge" aria-hidden="true">${this._glyph(ICONS.rotateCw, 20, 2)}</span>
        <span class="t"><h2 id="dlg-title">${t(hass, 'update.action.notes')}</h2><span class="s">${sub}</span></span>
      </div>
      <div class="mpanel" tabindex="0" role="region" aria-label=${t(hass, 'update.action.notes')} aria-busy=${notes.status === 'loading' ? 'true' : 'false'}>
        ${notes.status === 'ready'
          ? notes.blocks.map((b) => html`<div class="mrow ${b.kind === 'heading' ? 'h' : b.kind === 'item' ? 'item' : ''}"><span class="ml">${b.text}</span></div>`)
          : html`<div class="mrow"><span class="ml">${t(hass, notes.status === 'loading' ? 'update.notes.loading' : 'update.notes.none')}</span></div>`}
      </div>
      <div class="answers" style=${styleMap({ gridTemplateColumns: `repeat(${skip ? 2 : 1}, minmax(0, 1fr))` })}>
        <button class="press chip" type="button" data-action="close" data-focus @click=${() => this._closeDialog()}>${t(hass, 'update.dialog.close')}</button>
        ${skip
          ? html`<button
              class="press chip"
              type="button"
              data-action="skip-notes"
              @click=${() => {
                this._closeDialog();
                this._skip(view);
              }}
            >
              ${t(hass, 'update.dialog.skip')}
            </button>`
          : nothing}
      </div>
    </div>`;
  }
}
