import { html, LitElement, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  bandMotion,
  CARD_GRID,
  CLUSTER_ICON,
  dialChrome,
  DISABLED_OPACITY,
  focusRing,
  glassTokens,
  haLocalize,
  hassNeedsRender,
  ICONS,
  KEYPAD,
  openHistory,
  PILL_MODES,
  resolveGlass,
  rgba,
  thresholdColour,
  type HassEntity,
  type HomeAssistant,
} from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import { canLock, canOpen, canUnlock, clearCodeCache, codeMatches, isLockEntity, lockGlyph, lockState, needsCode, supportsOpen } from '../../locks';
import { msUntilZoneMidnight, NO_VALUE, zoneDate, zoneDay, zoneTime, type SensorHass } from '../../sensors';
import { kindTint, stateWord } from '../../toggles';
import { headerIconStyles, renderHeaderIcon } from '../shared/header-icon';
import { ownLanguage } from '../shared/language';
import { lightCardStyles } from '../light/styles';
import { sensorCardStyles } from '../sensor/styles';
import { normalizeConfig, type NormalizedLockConfig } from './config';
import { lockCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home lock card: set `entity` to a lock entity (lock.*).';

/** GD12 (HA CONFIRM_TIMEOUT_SECOND and DONE_TIMEOUT_SECOND): "Really open?" for 5 s, "Done" for 2 s. */
export const CONFIRM_MS = 5_000;
export const DONE_MS = 2_000;

/** The readout step-down levels (P4-TOK-7, P4-CHO-11, P5-CHO-29): 18cqw, then 44 px (`m`), then 24 px in two lines (`s`). */
type FitLevel = '' | 'm' | 's';
const LEVELS: readonly FitLevel[] = ['', 'm', 's'];

type Service = 'lock' | 'unlock' | 'open';
type Flow = 'normal' | 'confirm' | 'done';

/** The word button glyph per action (P5-ICO-7): Lock `lock`, Unlock `lockOpen`, Open door and "Really open?" `door`; "Done" none. */
const GLYPH: Record<Service, string> = { lock: ICONS.lock, unlock: ICONS.lockOpen, open: ICONS.door };

/**
 * True when the text of a word span is wider than its content box, to a tenth of a pixel. scrollWidth and clientWidth are
 * whole pixels and miss a 0.39 px overflow ("Sblocca" at 148 px), which the ellipsis then cuts.
 */
function wordCut(span: HTMLElement): boolean {
  const range = document.createRange();
  range.selectNodeContents(span);
  const cs = getComputedStyle(span);
  const box = Math.max(0, span.getBoundingClientRect().width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0));
  return range.getBoundingClientRect().width > box + 0.1;
}

/** Lock or Unlock per state (P5-CHO-22 A): both side by side for jammed and unknown (HA), Unlock for locked and unlocking, else Lock. */
function primaryActions(stateObj: HassEntity): ('lock' | 'unlock')[] {
  const state = lockState(stateObj);
  if (state === 'jammed' || state === 'unknown') return ['unlock', 'lock'];
  return state === 'locked' || state === 'unlocking' ? ['unlock'] : ['lock'];
}

/**
 * Words whose own key comes first, HA's only when ours is missing: the open-flow confirm label sits in a narrow
 * button (91 px at a 238 px card); our words were measured per language and follow HA's wherever HA's fits (H9),
 * HA's own is wider in several languages ("Wirklich öffnen?") and would be cut. Only in our six languages
 * (ownLanguage); any other language takes HA's word first.
 */
const OURS_FIRST = new Set(['reallyOpen']);

/** HA's own words first (ui.card.lock.*), then ours (lock.*), except OURS_FIRST. */
const HA_WORD: Record<string, string> = {
  lock: 'ui.card.lock.lock',
  unlock: 'ui.card.lock.unlock',
  open: 'ui.card.lock.open_door',
  reallyOpen: 'ui.card.lock.open_door_confirm',
  done: 'ui.card.lock.open_door_done',
  code: 'ui.card.lock.code',
};

/**
 * The Liquid Home lock card (plan 2.6.2; P5-COL-2, P5-CHO-22 A, P5-CHO-23 A, P5-CHO-25 A, P5-CHO-29, GD12, GD13):
 * the sensor card frame (`section.lc.rim`, one backdrop-filter) with the lock glyph in its STATE_KIND tint, the name,
 * "Updated ..." and History in the header; the body holds the state word (a polite live region), the code field for a
 * lock that needs a code, the "Command failed" strip and the word buttons Lock, Unlock and Open door.
 *
 * Code rule (plan 2.15): the code lives only in the password input's value. It is read once at the moment of a send,
 * the input is emptied in the same tick (before the call resolves), and it is emptied again on a failed call, after
 * KEYPAD.idleMs without typing, on a state change of the lock and on disconnect. No reactive property, attribute,
 * event detail, label or log ever holds it.
 */
export class LiquidHomeLockCard extends LitElement {
  static override styles = [glassTokens, focusRing, dialChrome, bandMotion, headerIconStyles, lightCardStyles, sensorCardStyles, lockCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  /** Set by the sheet that hosts this card: the sheet supplies History and Close, so the card hides its own. */
  @property({ type: Boolean, attribute: false }) inSheet = false;
  @state() private _config?: NormalizedLockConfig;
  /** Whether a code is needed (plan 2.6.1); undefined while the registry read for a lock with `code_format` runs. */
  @state() private _needsCode?: boolean;
  /** Whether the field holds a code that full-matches `code_format` (the code itself is never state). */
  @state() private _codeOk = false;
  /** In-flight guard: a call is out, every button is disabled and keeps its label until HA answers. */
  @state() private _busy = false;
  /** The last call failed: the fixed "Command failed" strip. */
  @state() private _failed = false;
  /** The open flow (P5-CHO-25 A, GD12, GD13). */
  @state() private _flow: Flow = 'normal';
  /** One button per row: a word of the side-by-side row would be cut (measured, B3/F2). */
  @state() private _stack = false;

  private _flowTimer?: ReturnType<typeof setTimeout>;
  private _idleTimer?: ReturnType<typeof setTimeout>;
  private _midnight?: ReturnType<typeof setTimeout>;
  /** Entity id and code_format the code need was read for. */
  private _codeKey?: string;
  /** The lock state seen at the last update, to clear the field on a change. */
  private _seenState?: string;
  /** The button words the stack decision was measured for. */
  private _stackKey?: string;
  private _stackFrame = 0;
  private _fitEl?: HTMLElement;
  private _fitText?: string;
  private _observer?: ResizeObserver;
  private _observed?: HTMLElement;
  /** The hass connection whose `ready` event this card listens to (a reconnect reads the code need again). */
  private _conn?: HomeAssistant['connection'];

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isLockEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    const next = normalizeConfig(raw);
    if (next.entity !== this._config?.entity) this._reset();
    this._config = next;
  }

  getCardSize(): number {
    return this._needsCode ? 4 : 3;
  }

  /** CARD_GRID.lock (plan 2.6.2, GD16): 12 columns, auto rows, min 6. */
  getGridOptions() {
    return { ...CARD_GRID.lock };
  }

  /** The visual editor (`liquid-home-lock-card-editor`, src/editor/lock.ts, H7). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.lockEditor);
  }

  /** The first lock of the instance (plan 2.11). */
  static getStubConfig(hass: HomeAssistant): Record<string, unknown> {
    const pick = Object.keys(hass?.states ?? {}).find(isLockEntity);
    return { type: CARD_TYPES.lock, entity: pick ?? 'lock.example', config_version: 1 };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
    // P5-CHO-29: a word measured before Liquid Inter loaded may have stepped down where it fits. Measure again when the
    // fonts are ready and whenever a font load finishes later (the card font can start loading after `ready` resolved).
    void document.fonts?.ready.then(this._onFonts);
    document.fonts?.addEventListener?.('loadingdone', this._onFonts);
    document.addEventListener('visibilitychange', this._onVisible);
  }

  /**
   * Plan 2.15: the field is emptied when the card leaves the page. The open flow and its timer stay (GD13: only the
   * timer or the second tap changes the label, so a re-parent by HA does not take back "Really open?"). The registry
   * reads are forgotten, so a `default_code` changed in HA is seen when the card comes back.
   */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._clearCode();
    this._failed = false;
    cancelAnimationFrame(this._stackFrame);
    this._listen(undefined);
    clearCodeCache();
    this._codeKey = undefined;
    this._observer?.disconnect();
    this._observed = undefined;
    document.removeEventListener('visibilitychange', this._onVisible);
    document.fonts?.removeEventListener?.('loadingdone', this._onFonts);
    clearTimeout(this._midnight);
    this._midnight = undefined;
  }

  /** Follow the `ready` event of one connection (a websocket reconnect keeps the same object). */
  private _listen(conn: HomeAssistant['connection']): void {
    if (conn === this._conn) return;
    this._conn?.removeEventListener('ready', this._onReady);
    this._conn = conn;
    conn?.addEventListener('ready', this._onReady);
  }

  /** A reconnect: forget the registry reads and read the code need again on the next update. */
  private readonly _onReady = (): void => {
    clearCodeCache();
    this._codeKey = undefined;
    this.requestUpdate();
  };

  /** Fit the state word again from the top of the ladder (fonts loaded). */
  private readonly _onFonts = (): void => this._fit(true);

  private readonly _onVisible = (): void => {
    if (document.visibilityState !== 'visible') return;
    clearTimeout(this._midnight);
    this._midnight = undefined;
    this.requestUpdate();
  };

  protected override shouldUpdate(changed: PropertyValues): boolean {
    const cfg = this._config;
    if (!changed.has('hass') || changed.size > 1 || !cfg || !this.hass) return true;
    const prev = changed.get('hass') as HomeAssistant | undefined;
    if (prev && prev.connection !== this.hass.connection) return true;
    return hassNeedsRender(prev, this.hass, [cfg.entity]);
  }

  protected override willUpdate(): void {
    const stateObj = this._state();
    if (!stateObj || !this.hass) return;
    // A new connection object (HA restart): the registry may have changed, read the code need again.
    if (this._conn !== this.hass.connection) {
      if (this._conn) this._onReady();
      this._listen(this.hass.connection);
    }
    if (stateObj.state !== this._seenState) {
      if (this._seenState !== undefined) {
        this._clearCode();
        // Prototype section 4: once the second tap sent lock.open, the button keeps "Really open?" (disabled) until HA
        // answers, then "Done", even while the lock reports opening. Only a state change outside a call (someone else
        // opened or locked it) takes back a confirm that can no longer be sent.
        if (this._flow === 'confirm' && !this._busy && !canOpen(stateObj)) this._setFlow('normal');
      }
      this._seenState = stateObj.state;
    }
    this._checkCode(stateObj);
  }

  protected override updated(): void {
    this._scheduleMidnight();
    const body = this.renderRoot.querySelector<HTMLElement>('.body') ?? undefined;
    if (body !== this._observed) {
      this._observer?.disconnect();
      this._observed = body;
      if (body && typeof ResizeObserver === 'function') {
        this._observer ??= new ResizeObserver(() => {
          this._fit(true);
          // Not inside the observer callback: the layout change would land in the same delivery (loop error).
          cancelAnimationFrame(this._stackFrame);
          this._stackFrame = requestAnimationFrame(() => this._measureStack());
        });
        this._observer.observe(body);
      }
    }
    this._fit(false);
    // The button words changed (flow, language, state): measure the row again after this update, not inside it.
    const key = [...this.renderRoot.querySelectorAll('.modes .mode span')].map((e) => e.textContent).join('|');
    if (key !== this._stackKey) {
      this._stackKey = key;
      void this.updateComplete.then(() => this._measureStack());
    }
  }

  /**
   * B3/F2: the buttons stack one per row (the same chip size and gap) when any word of the side-by-side row would be
   * cut. Measured like _fit: the row is put back for the reading, then the result decides the layout.
   */
  private _measureStack(): void {
    const modes = this.renderRoot?.querySelector<HTMLElement>('.modes');
    if (!this.isConnected || !modes) return;
    const spans = [...modes.querySelectorAll<HTMLElement>('.mode span')];
    if (spans.length < 2) {
      if (this._stack) this._stack = false;
      return;
    }
    modes.classList.remove('stack');
    const cut = spans.some(wordCut);
    modes.classList.toggle('stack', cut);
    if (cut !== this._stack) this._stack = cut;
  }

  /** One render at the next midnight in HA's zone, so "Updated 14:02" gains its date. */
  private _scheduleMidnight(): void {
    if (this._midnight !== undefined || !this.isConnected || !this.hass) return;
    this._midnight = setTimeout(() => {
      this._midnight = undefined;
      this.requestUpdate();
    }, Math.min(msUntilZoneMidnight(this.hass as SensorHass), 3_600_000));
  }

  /** P5-CHO-29: the state word steps down from 18cqw to 44 px, then 24 px in two lines, when it does not fit. */
  private _fit(force: boolean): void {
    if (!this.isConnected) return;
    const big = this.renderRoot?.querySelector<HTMLElement>('.big');
    if (!big) return;
    const text = big.textContent ?? '';
    if (!force && big === this._fitEl && text === this._fitText) return;
    this._fitEl = big;
    this._fitText = text;
    for (const level of LEVELS) {
      big.classList.remove('m', 's');
      if (level) big.classList.add(level);
      if (level === 's' || big.scrollWidth <= big.clientWidth + 1) break;
    }
  }

  // ---- State -----------------------------------------------------------

  private _state(): HassEntity | undefined {
    const cfg = this._config;
    return cfg ? this.hass?.states[cfg.entity] : undefined;
  }

  private _format(stateObj: HassEntity): string | undefined {
    const f = stateObj.attributes.code_format;
    return typeof f === 'string' && f !== '' ? f : undefined;
  }

  /** Read the code need once per entity and code_format (cached in the lock model; errors count as "no default code"). */
  private _checkCode(stateObj: HassEntity): void {
    const format = this._format(stateObj);
    const key = `${stateObj.entity_id}|${format ?? ''}`;
    if (key === this._codeKey) return;
    this._codeKey = key;
    // A new read (reconnect, another code_format): a code typed against the old answer is dropped.
    this._clearCode();
    if (!format) {
      this._needsCode = false;
      return;
    }
    this._needsCode = undefined;
    void needsCode(this.hass as SensorHass & { callWS?: (msg: Record<string, unknown>) => Promise<unknown> }, stateObj).then((need) => {
      if (this._codeKey === key) this._needsCode = need;
    });
  }

  private _input(): HTMLInputElement | null {
    return this.renderRoot?.querySelector<HTMLInputElement>('input.fin') ?? null;
  }

  /** The code is ready: no code needed, or the field full-matches `code_format` (and is not empty). */
  private _codeReady(): boolean {
    return this._needsCode === false || (this._needsCode === true && this._codeOk);
  }

  /** Empty the field (plan 2.15). */
  private _clearCode(): void {
    const input = this._input();
    if (input) input.value = '';
    this._codeOk = false;
    clearTimeout(this._idleTimer);
    this._idleTimer = undefined;
  }

  /** Everything back to rest: field empty, open flow normal, no strip (disconnect, a new entity). */
  private _reset(): void {
    this._clearCode();
    this._setFlow('normal');
    this._failed = false;
  }

  private _setFlow(flow: Flow, ms?: number): void {
    clearTimeout(this._flowTimer);
    this._flowTimer = undefined;
    this._flow = flow;
    if (ms !== undefined) {
      this._flowTimer = setTimeout(() => {
        this._flowTimer = undefined;
        this._flow = 'normal';
      }, ms);
    }
  }

  private _onInput = (e: Event): void => {
    const input = e.target as HTMLInputElement;
    const format = this._state() && this._format(this._state()!);
    this._codeOk = input.value !== '' && (!format || codeMatches(input.value, format));
    this._failed = false;
    clearTimeout(this._idleTimer);
    this._idleTimer = input.value ? setTimeout(() => this._clearCode(), KEYPAD.idleMs) : undefined;
  };

  /** Enter in the field sends the primary action: the last Lock or Unlock button shown (prototype section 4). */
  private _onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const stateObj = this._state();
    if (!stateObj) return;
    const service = primaryActions(stateObj).at(-1)!;
    if (this._enabled(stateObj, service)) void this._act(service);
  };

  private _enabled(stateObj: HassEntity, service: Service): boolean {
    if (this._busy || !this._codeReady()) return false;
    if (service === 'lock') return canLock(stateObj);
    if (service === 'unlock') return canUnlock(stateObj);
    return canOpen(stateObj);
  }

  /**
   * One call to HA. The code (when needed) is taken from the field and the field emptied before the call goes out; it
   * exists afterwards only in the service data handed to HA. Resolves true when HA accepted the call.
   */
  private async _send(service: Service): Promise<boolean> {
    const hass = this.hass;
    const stateObj = this._state();
    if (!hass || !stateObj || this._busy) return false;
    const data: Record<string, unknown> = { entity_id: stateObj.entity_id };
    const entity = this._config?.entity;
    if (this._needsCode !== false) {
      if (!this._codeReady()) return false;
      const input = this._input();
      const value = input?.value ?? '';
      this._clearCode();
      data.code = value;
    }
    this._busy = true;
    this._failed = false;
    try {
      await hass.callService('lock', service, data);
      return true;
    } catch {
      // A fixed string only (plan 2.15): HA's error text is never shown or logged.
      if (this._config?.entity === entity && this.isConnected) {
        this._failed = true;
        this._clearCode();
      }
      return false;
    } finally {
      this._busy = false;
    }
  }

  private async _act(service: 'lock' | 'unlock'): Promise<void> {
    const stateObj = this._state();
    if (!stateObj || !this._enabled(stateObj, service)) return;
    await this._send(service);
  }

  /**
   * P5-CHO-25 A, GD12, GD13: the first tap shows "Really open?" for CONFIRM_MS, a second tap in that window calls
   * lock.open once, then "Done" for DONE_MS; a failed call shows the strip and no "Done". Only the timer or the second
   * tap changes the label: there is no outside-tap or scroll listener.
   */
  private async _openTap(): Promise<void> {
    const stateObj = this._state();
    if (!stateObj || this._busy) return;
    if (this._flow === 'normal') {
      if (!this._enabled(stateObj, 'open')) return;
      this._failed = false;
      this._setFlow('confirm', CONFIRM_MS);
      return;
    }
    if (this._flow !== 'confirm' || !this._enabled(stateObj, 'open')) return;
    clearTimeout(this._flowTimer);
    this._flowTimer = undefined;
    const entity = this._config?.entity;
    const ok = await this._send('open');
    // Gone, or setConfig moved the card to another lock while the call was out: that card's flow is not this one.
    if (!this.isConnected || this._config?.entity !== entity) return;
    this._setFlow(ok ? 'done' : 'normal', ok ? DONE_MS : undefined);
  }

  // ---- Render ----------------------------------------------------------

  private _word(key: string, aria = false): string {
    if (!aria && OURS_FIRST.has(key) && ownLanguage(this.hass)) {
      const word = t(this.hass, `lock.${key}`);
      return word !== `lock.${key}` ? word : haLocalize(this.hass!, HA_WORD[key]) || word;
    }
    return haLocalize(this.hass!, HA_WORD[key]) || t(this.hass, `lock.${key}`);
  }

  /** "Updated 14:02", or "Updated 1 Dec, 23:51" before today; HA's word for unavailable. */
  private _subline(stateObj: HassEntity): string {
    const hass = this.hass!;
    if (stateObj.state === 'unavailable') return stateWord(hass as SensorHass, stateObj);
    const changed = stateObj.last_changed ? new Date(stateObj.last_changed) : undefined;
    if (!changed || Number.isNaN(changed.getTime())) return '';
    const time = zoneTime(hass as SensorHass, changed);
    return zoneDay(hass as SensorHass, changed) === 'today'
      ? t(hass, 'lock.updated', { time })
      : t(hass, 'lock.updatedDate', { date: zoneDate(hass as SensorHass, changed), time });
  }

  private _icon(path: string) {
    return svg`<svg class="i" width="19" height="19" viewBox="0 0 24 24" stroke-width="1.9" aria-hidden="true"><path d=${path}></path></svg>`;
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) {
      return html`<div class="lc g-dark unavailable" style=${styleMap({ '--_blur': `${cfg?.look.blur ?? defaultLook.blur}px` })}>
        ${t(this.hass, 'lock.card.loading')}
      </div>`;
    }
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur}px` };
    const stateObj = this._state();
    if (!stateObj) {
      const name = cfg.name || cfg.entity;
      return html`<section class="lc rim g-${glass}" style=${styleMap(vars)} aria-label=${name}>
        <h2>${name}</h2>
        <div class="unavailable">${t(hass, 'lock.card.entityNotFound', { entity: cfg.entity })}</div>
      </section>`;
    }
    const name = cfg.name || String(stateObj.attributes.friendly_name ?? '') || cfg.entity;
    const unavailable = stateObj.state === 'unavailable';
    const word = unavailable ? NO_VALUE : stateWord(hass as SensorHass, stateObj);
    const flowWord = this._flow === 'confirm' ? this._word('reallyOpen') : this._flow === 'done' ? this._word('done') : '';

    return html`<section class="lc rim g-${glass} m-${cfg.look.motion} ${this._stack ? 'stack' : ''}" style=${styleMap(vars)} aria-label=${t(hass, 'lock.aria', { name })}>
      ${this._renderHeader(stateObj, name, glass)}
      <div class="body">
        <span class="rd ${unavailable ? 'un' : ''}" aria-live="polite" aria-atomic="true"
          ><span class="sr">${t(hass, 'lock.stateLive', { name })}: </span><span class="big">${word}</span></span
        >
        ${this._needsCode ? this._renderField() : nothing}
        ${this._failed ? html`<div class="alert" role="alert">${t(hass, 'common.commandFailed')}</div>` : nothing}
        ${this._renderButtons(stateObj, glass)}
        <span class="sr" aria-live="polite">${flowWord}</span>
      </div>
    </section>`;
  }

  /** P5-COL-2 via STATE_KIND: the glyph in the neutral (active), warn or alert tint; plain draws fg3; unavailable at 0.5. */
  private _renderHeader(stateObj: HassEntity, name: string, glass: 'dark' | 'light') {
    const hass = this.hass!;
    const state = lockState(stateObj);
    const tint = kindTint('lock', state, glass);
    const glyph: keyof typeof ICONS = lockGlyph(state) === ICONS.lock ? 'lock' : 'lockOpen';
    const kind = state === 'unavailable' ? 'unavailable' : tint ? 'active' : 'inactive';
    return html`<header>
      <span class="hband band-motion" style=${styleMap({ color: tint ?? 'var(--lc-fg3)' })}>${renderHeaderIcon(glyph, kind, 'inherit')}</span>
      <div class="titles">
        <h2>${name}</h2>
        <span class="sub">${this._subline(stateObj)}</span>
      </div>
      <div class="actions">
        ${this.inSheet
          ? nothing
          : html`<button class="press power history" aria-label=${t(hass, 'core.history')} @click=${() => openHistory(this, stateObj.entity_id)}>
              ${svg`<svg class="i" width=${CLUSTER_ICON.step.size} height=${CLUSTER_ICON.step.size} viewBox="0 0 24 24" stroke-width=${CLUSTER_ICON.step.stroke} aria-hidden="true"><path d=${ICONS.history}></path></svg>`}
            </button>`}
        <slot name="header-action"></slot>
      </div>
    </header>`;
  }

  /** P5-CHO-23 A: the password field; its value is never bound, so Lit never writes or reads the code. */
  private _renderField() {
    const label = this._word('code');
    return html`<label class="field">
      <span class="flbl">${label}</span>
      <input
        class="fin"
        type="password"
        autocomplete="one-time-code"
        inputmode="text"
        data-1p-ignore
        data-lpignore="true"
        data-bwignore
        data-form-type="other"
        spellcheck="false"
        aria-label=${label}
        ?disabled=${this._busy || this._state()?.state === 'unavailable'}
        @input=${this._onInput}
        @keydown=${this._onKey}
      />
    </label>`;
  }

  /**
   * P5-CHO-22 A: Lock or Unlock in the mode button family, both side by side for jammed and unknown (HA); Open door
   * last for a lock with the OPEN feature. Disabled per HA's canLock, canUnlock and canOpen, while a call is out, and
   * until the code matches; disabled buttons keep their label.
   */
  private _renderButtons(stateObj: HassEntity, glass: 'dark' | 'light') {
    const buttons = primaryActions(stateObj).map((s) =>
      this._button(s, this._word(s), this._word(s), GLYPH[s], !this._enabled(stateObj, s), undefined, () => void this._act(s)),
    );
    if (supportsOpen(stateObj)) {
      const flow = this._flow;
      const tint = flow === 'confirm' ? thresholdColour('warn', glass) : flow === 'done' ? thresholdColour('normal', glass) : undefined;
      const label = flow === 'confirm' ? this._word('reallyOpen') : flow === 'done' ? this._word('done') : this._word('open');
      const disabled = flow === 'done' ? this._busy : !this._enabled(stateObj, 'open');
      // E5: the aria label takes HA's word first (as the alarm card); the visible "Really open?" stays ours first.
      const aria = flow === 'confirm' ? this._word('reallyOpen', true) : flow === 'done' ? this._word('done', true) : label;
      buttons.push(this._button('open', label, aria, flow === 'done' ? undefined : GLYPH.open, disabled, tint, () => void this._openTap()));
    }
    return html`<div class="modes ${this._stack ? 'stack' : ''}" style=${styleMap({ gridTemplateColumns: `repeat(${buttons.length}, minmax(0, 1fr))` })}>${buttons}</div>`;
  }

  private _button(action: Service, label: string, aria: string, glyph: string | undefined, disabled: boolean, tint: string | undefined, onClick: () => void) {
    return html`<button
      class="press mode"
      type="button"
      data-action=${action}
      aria-label=${aria}
      aria-busy=${this._busy ? 'true' : 'false'}
      ?disabled=${disabled}
      style=${styleMap({
        background: tint ? rgba(tint, PILL_MODES.tint.fill) : undefined,
        borderColor: tint ? rgba(tint, PILL_MODES.tint.edge) : undefined,
        opacity: disabled ? String(DISABLED_OPACITY) : undefined,
      })}
      @click=${onClick}
    >
      ${glyph ? this._icon(glyph) : nothing}<span>${label}</span>
    </button>`;
  }
}
