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
  KeypadController,
  keypadStyles,
  openHistory,
  PILL_MODES,
  renderKeypad,
  resolveGlass,
  rgba,
  thresholdColour,
  type HassEntity,
  type HomeAssistant,
} from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import { ALARM_MODES, alarmModes, alarmNeedsCode, alarmState, isAlarmEntity, MODE_GLYPH, type AlarmMode, type AlarmState } from '../../alarms';
import { clearCodeCache, hasDefaultCode } from '../../locks';
import { msUntilZoneMidnight, NO_VALUE, zoneDate, zoneDay, zoneTime, type SensorHass } from '../../sensors';
import { kindTint, stateWord } from '../../toggles';
import { headerIconStyles, renderHeaderIcon } from '../shared/header-icon';
import { ownLanguage } from '../shared/language';
import { lightCardStyles } from '../light/styles';
import { sensorCardStyles } from '../sensor/styles';
import { lockCardStyles } from '../lock/styles';
import { normalizeConfig, type NormalizedAlarmConfig } from './config';
import { alarmCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home alarm card: set `entity` to an alarm control panel entity (alarm_control_panel.*).';

/** The readout step-down levels (P4-TOK-7, P4-CHO-11, P5-CHO-29): 18cqw, then 44 px (`m`), then 24 px in two lines (`s`). */
type FitLevel = '' | 'm' | 's';
const LEVELS: readonly FitLevel[] = ['', 'm', 's'];

/** What a word button does: one arm mode, or disarm. */
export type AlarmAction = AlarmMode | 'disarm';

/**
 * P5-CHO-27 A, P5-CHO-28 (HA's list, research-ha 2.3): armed, arming, pending and triggered show one Disarm button;
 * every other state (disarmed, disarming, unknown, unavailable) shows the mode buttons.
 */
const DISARM_LAYOUT: readonly AlarmState[] = ['armed_home', 'armed_away', 'armed_night', 'armed_vacation', 'armed_custom_bypass', 'arming', 'pending', 'triggered'];

/**
 * Our fallback label key and aria key of each mode button (the AlarmCard board words: Home, Away, Night, Vacation,
 * Custom); HA's own words come first: `ui.card.alarm_control_panel.modes.<mode>` and `.arm_<mode>` (research-ha 2.7).
 */
const MODE_WORD: Record<AlarmMode, [label: string, aria: string]> = {
  armed_home: ['modeHome', 'armHome'],
  armed_away: ['modeAway', 'armAway'],
  armed_night: ['modeNight', 'armNight'],
  armed_vacation: ['modeVacation', 'armVacation'],
  armed_custom_bypass: ['modeCustom', 'armCustom'],
};

const fine = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;

/**
 * The Liquid Home alarm card (plan 2.7.2; P5-COL-3, P5-CHO-23 A, P5-CHO-24, P5-CHO-27 A to P5-CHO-30 A, GD8, GD9,
 * GD11, GD16, D-16): the lock card frame (`section.lc.rim`, one backdrop-filter) with the `shield` glyph in its
 * STATE_KIND tint, the name, "Updated ..." and History in the header; the body holds the state word (a polite live
 * region), the word buttons (the arm modes, or Disarm), the "Command failed" strip and, in place, the code entry: the
 * core keypad for `code_format: number`, the password field for any other format.
 *
 * Code rule (plan 2.15): a keypad code lives only in the private field of the core KeypadController, a text code only
 * in the password input's value. Either is handed to the service call once and emptied in the same tick (before the
 * call resolves); emptied again on a failed call, after KEYPAD.idleMs without a key, on Clear and Escape, when the
 * entity moves to a state where the entry closes, and on disconnect. No reactive property, attribute, event detail,
 * label or log ever holds it.
 */
export class LiquidHomeAlarmCard extends LitElement {
  static override styles = [glassTokens, focusRing, dialChrome, bandMotion, headerIconStyles, lightCardStyles, sensorCardStyles, lockCardStyles, keypadStyles, alarmCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  /** Set by the sheet that hosts this card: the sheet supplies History and Close, so the card hides its own. */
  @property({ type: Boolean, attribute: false }) inSheet = false;
  @state() private _config?: NormalizedAlarmConfig;
  /** The registry holds a `default_code` (plan 2.7.1); undefined while the read for a panel with `code_format` runs. */
  @state() private _hasDefault?: boolean;
  /** The action whose code entry is open (the tapped button that needs a code); never a code. */
  @state() private _sel?: AlarmAction;
  /** Whether the password field holds anything (the text itself is never state). */
  @state() private _typed = false;
  /** In-flight guard: a call is out, every button is disabled and keeps its label until HA answers. */
  @state() private _busy = false;
  /** The last call failed: the fixed "Command failed" strip (GD11). */
  @state() private _failed = false;
  /** How many word buttons of at least KEYPAD.key fit in one row of the body (0: not measured yet, counts as wide). */
  @state() private _perRow = 0;

  /** The keypad (core component, D-17): the only place a number code lives. */
  private readonly _keypad = new KeypadController(this, {
    onSubmit: (code) => void this._send(code),
    onClose: () => this._close(true),
  });
  private _idleTimer?: ReturnType<typeof setTimeout>;
  private _midnight?: ReturnType<typeof setTimeout>;
  /** Entity id and code_format the default code was read for. */
  private _codeKey?: string;
  /** Focus left in a closed entry moves to this action's button on the next update. */
  private _refocus?: AlarmAction;
  private _fitEl?: HTMLElement;
  private _fitText?: string;
  private _observer?: ResizeObserver;
  private _observed?: HTMLElement;
  /** The hass connection whose `ready` event this card listens to (a reconnect reads the default code again). */
  private _conn?: HomeAssistant['connection'];

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isAlarmEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    const next = normalizeConfig(raw);
    if (next.entity !== this._config?.entity) this._reset();
    this._config = next;
  }

  /** 3 rows at rest; with the entry open 12 for the keypad (well and four key rows), 5 for the password field. */
  getCardSize(): number {
    const stateObj = this._state();
    if (!this._sel || !stateObj) return 3;
    return this._isKeypad(stateObj) ? 12 : 5;
  }

  /** CARD_GRID.alarm (plan 2.7.2, GD16): 12 columns, auto rows, min 8. */
  getGridOptions() {
    return { ...CARD_GRID.alarm };
  }

  /** The visual editor (`liquid-home-alarm-card-editor`, src/editor/alarm.ts, H7). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.alarmEditor);
  }

  /** The first alarm panel of the instance (plan 2.11). */
  static getStubConfig(hass: HomeAssistant): Record<string, unknown> {
    const pick = Object.keys(hass?.states ?? {}).find(isAlarmEntity);
    return { type: CARD_TYPES.alarm, entity: pick ?? 'alarm_control_panel.example', config_version: 1 };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
    void document.fonts?.ready.then(() => this._fit(true));
    // A font that loads after `ready` resolved (the Liquid font injected late) changes the word width: fit again.
    document.fonts?.addEventListener?.('loadingdone', this._onFonts);
    document.addEventListener('visibilitychange', this._onVisible);
    document.addEventListener('focusin', this._onFocusIn);
  }

  /**
   * Plan 2.15: the code is emptied (the keypad also clears itself in hostDisconnected) and the entry closes when the
   * card leaves the page. The registry reads are forgotten, so a `default_code` changed in HA is seen on return.
   */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._reset();
    this._listen(undefined);
    clearCodeCache();
    this._codeKey = undefined;
    this._observer?.disconnect();
    this._observed = undefined;
    document.removeEventListener('visibilitychange', this._onVisible);
    document.removeEventListener('focusin', this._onFocusIn);
    document.fonts?.removeEventListener?.('loadingdone', this._onFonts);
    clearTimeout(this._midnight);
    this._midnight = undefined;
  }

  /** Focus the user moved on its own cancels a pending focus return. */
  private readonly _onFocusIn = (): void => {
    this._refocus = undefined;
  };

  private readonly _onFonts = (): void => this._fit(true);

  /** Follow the `ready` event of one connection (a websocket reconnect keeps the same object). */
  private _listen(conn: HomeAssistant['connection']): void {
    if (conn === this._conn) return;
    this._conn?.removeEventListener('ready', this._onReady);
    this._conn = conn;
    conn?.addEventListener('ready', this._onReady);
  }

  /** A reconnect: forget the registry reads and read the default code again on the next update. */
  private readonly _onReady = (): void => {
    clearCodeCache();
    this._codeKey = undefined;
    this.requestUpdate();
  };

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
    // A new connection object (HA restart): the registry may have changed, read the default code again.
    if (this._conn !== this.hass.connection) {
      if (this._conn) this._onReady();
      this._listen(this.hass.connection);
    }
    this._checkDefault(stateObj);
    // Plan 2.15: the entry closes (its code emptied) when the entity moves to a state that no longer offers the
    // selected action, or when the action no longer needs a code.
    if (this._sel && !this._entryOpen(stateObj, this._sel)) this._close(true);
    // A key after a wrong code hides the strip (prototype section 3: the error goes with the next digit).
    if (this._failed && this._keypad.count > 0) this._failed = false;
  }

  protected override updated(): void {
    this._scheduleMidnight();
    const body = this.renderRoot.querySelector<HTMLElement>('.body') ?? undefined;
    if (body !== this._observed) {
      this._observer?.disconnect();
      this._observed = body;
      // Measured from the observer only (its first callback follows observe()), never inside an update.
      if (body && typeof ResizeObserver === 'function') {
        this._observer ??= new ResizeObserver(() => {
          this._measure();
          this._fit(true);
        });
        this._observer.observe(body);
      }
    }
    this._fit(false);
    if (this._refocus) this._moveFocus(this._refocus);
  }

  /**
   * The word buttons wrap to 3 + 2 (or 3 + 1) when a button of the one-row layout would be narrower than a keypad
   * key (KEYPAD.key), as in the 320 px cells of the AlarmCard board. A derived rule, not a token: the board only draws
   * 400 px (one row) and 320 px (3 + 2); KEYPAD.key is the smallest touch target the card already draws, and it puts
   * the cut between those two cells. The gap is the drawn `.modes` gap.
   */
  private _measure(): void {
    const body = this._observed;
    const modes = [...(body?.children ?? [])].find((c): c is HTMLElement => c.classList.contains('modes'));
    if (!body || !modes) return;
    const gap = parseFloat(getComputedStyle(modes).columnGap) || 0;
    const w = body.clientWidth;
    const perRow = w > 0 ? Math.floor((w + gap) / (KEYPAD.key + gap)) : 0;
    if (perRow !== this._perRow) this._perRow = perRow;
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

  /** The keypad for `code_format: number` (P5-CHO-23 A), the password field for any other format. */
  private _isKeypad(stateObj: HassEntity): boolean {
    return this._format(stateObj) === 'number';
  }

  /** Read the registry default code once per entity and code_format (cached in the lock model; errors count as none). */
  private _checkDefault(stateObj: HassEntity): void {
    const format = this._format(stateObj);
    const key = `${stateObj.entity_id}|${format ?? ''}`;
    if (key === this._codeKey) return;
    this._codeKey = key;
    // A new read (reconnect, another code_format): a code typed against the old answer is dropped.
    if (this._sel) this._close(true);
    if (!format) {
      this._hasDefault = false;
      return;
    }
    this._hasDefault = undefined;
    void hasDefaultCode(this.hass as SensorHass & { callWS?: (msg: Record<string, unknown>) => Promise<unknown> }, stateObj).then((has) => {
      if (this._codeKey === key) this._hasDefault = has;
    });
  }

  /** The word buttons of a state, in order: the configured or supported modes (HA's order), or Disarm. */
  private _actions(stateObj: HassEntity): AlarmAction[] {
    if (DISARM_LAYOUT.includes(alarmState(stateObj))) return ['disarm'];
    const supported = alarmModes(stateObj);
    const wanted = this._config?.modes;
    // E1: a `modes` list that shares nothing with the panel's modes (another panel, edited YAML) counts as all supported.
    const shown = wanted ? supported.filter((m) => wanted.includes(m)) : supported;
    return shown.length ? shown : supported;
  }

  /** D-16, plan 2.16: unavailable and disarming draw the mode buttons disabled (labels kept); a call out disables all. */
  private _enabled(stateObj: HassEntity): boolean {
    const s = alarmState(stateObj);
    if (this._busy || s === 'unavailable' || s === 'disarming') return false;
    // The default code read is still out: whether a code is needed is not known yet.
    return !(this._format(stateObj) && this._hasDefault === undefined);
  }

  private _needs(stateObj: HassEntity, action: AlarmAction): boolean {
    return alarmNeedsCode(stateObj, action, this._hasDefault === true);
  }

  /** The entry of `action` may stay open: the action is still offered, the state allows it, a code is still needed. */
  private _entryOpen(stateObj: HassEntity, action: AlarmAction): boolean {
    const s = alarmState(stateObj);
    if (s === 'unavailable' || s === 'disarming' || !this._actions(stateObj).includes(action)) return false;
    return this._hasDefault === undefined || this._needs(stateObj, action);
  }

  private _input(): HTMLInputElement | null {
    return this.renderRoot?.querySelector<HTMLInputElement>('input.fin') ?? null;
  }

  /** Empty both code holders (plan 2.15): the keypad's private field and the password input. */
  private _clearCode(): void {
    this._keypad.clear();
    const input = this._input();
    if (input) input.value = '';
    this._typed = false;
    clearTimeout(this._idleTimer);
    this._idleTimer = undefined;
  }

  /** Whether keyboard focus is inside the open entry (keypad or field). */
  private _focusInEntry(): boolean {
    const active = (this.renderRoot as ShadowRoot | undefined)?.activeElement;
    return !!active && !!active.closest('.entry');
  }

  /**
   * Close the entry, its code emptied first. With `refocus`, focus that is inside the entry now (or `hadFocus`, read
   * before a call disabled the keys) moves to a word button once the entry is gone; focus elsewhere is never taken.
   */
  private _close(refocus: boolean, hadFocus = false): void {
    const sel = this._sel;
    if (refocus && sel && (hadFocus || this._focusInEntry())) this._refocus = sel;
    this._clearCode();
    this._sel = undefined;
  }

  /** Everything back to rest: entry closed, code empty, no strip (disconnect, a new entity). */
  private _reset(): void {
    this._close(false);
    this._failed = false;
    this._refocus = undefined;
  }

  /** Focus from a closed entry goes to the button of `action`, else the first enabled word button. */
  private _moveFocus(action: AlarmAction): void {
    const root = this.renderRoot as ShadowRoot;
    const target =
      root.querySelector<HTMLButtonElement>(`.body > .modes .mode[data-action="${action}"]:not(:disabled)`) ??
      root.querySelector<HTMLButtonElement>('.body > .modes .mode:not(:disabled)');
    // B4: while a call is out every button is disabled (HA's echo can come first); keep the wish until one is enabled.
    // The update that follows `_busy` clearing runs this again.
    if (!target) {
      // Give up once the call is over and still nothing is enabled (unavailable panel): never steal focus later.
      if (!this._busy) this._refocus = undefined;
      return;
    }
    this._refocus = undefined;
    target.focus({ preventScroll: true });
  }

  /**
   * A tap on a word button (P5-CHO-27 A). The same button again closes its entry; another button drops the code typed
   * so far. Without a code need the call goes out at once; with one the entry opens in place.
   */
  private _tap(action: AlarmAction): void {
    const stateObj = this._state();
    if (!stateObj || !this._enabled(stateObj)) return;
    this._refocus = undefined;
    if (this._sel === action) {
      this._close(false);
      return;
    }
    this._failed = false;
    this._close(false);
    if (!this._needs(stateObj, action)) {
      void this._call(action, undefined);
      return;
    }
    this._sel = action;
    // Every open takes focus into the entry on fine pointers (prototype section 3, cards.js:186): switching modes keeps
    // the same keypad template, so the core keypad's own first-open focus does not run again.
    if (fine()) void this.updateComplete.then(() => this._refocusEntry());
  }

  /** The keypad hands the code over already cleared; it goes out with the selected action. */
  private async _send(code: string): Promise<void> {
    const action = this._sel;
    const stateObj = this._state();
    if (!action || !code || !stateObj || !this._enabled(stateObj)) return;
    await this._call(action, code, this._focusInEntry());
  }

  /** The password field: read once, emptied in the same tick, then sent. */
  private _sendField(): void {
    const input = this._input();
    if (!input || input.value === '') return;
    const code = input.value;
    this._clearCode();
    void this._send(code);
  }

  /**
   * One call to HA. On success the entry closes; on a failure the fixed strip shows and the entry stays open with an
   * empty code (GD11). When setConfig moved the card to another panel while the call was out, nothing changes.
   * `hadFocus`: focus was in the entry when the code was sent (the call disables the keys, which drops it).
   */
  private async _call(action: AlarmAction, code: string | undefined, hadFocus = false): Promise<void> {
    const hass = this.hass;
    const stateObj = this._state();
    if (!hass || !stateObj || this._busy) return;
    const service = action === 'disarm' ? 'alarm_disarm' : ALARM_MODES.find((m) => m.mode === action)!.service;
    const data: Record<string, unknown> = { entity_id: stateObj.entity_id };
    if (code !== undefined) data.code = code;
    const entity = this._config?.entity;
    this._busy = true;
    this._failed = false;
    try {
      await hass.callService('alarm_control_panel', service, data);
      if (this._config?.entity === entity && this._sel === action) this._close(true, hadFocus);
    } catch {
      // A fixed string only (plan 2.15): HA's error text is never shown or logged.
      if (this._config?.entity === entity && this.isConnected) {
        this._failed = true;
        this._keypad.fail();
        this._clearCode();
        if (this._sel && hadFocus) void this.updateComplete.then(() => this._refocusEntry());
      }
    } finally {
      this._busy = false;
    }
  }

  /**
   * Focus into the entry: the hidden field or the password field on fine pointers, the keypad group otherwise, so
   * hardware keys keep reaching it. Used on every open (fine pointers) and after a wrong code (the keys were disabled
   * while the call ran).
   */
  private _refocusEntry(): void {
    const root = this.renderRoot as ShadowRoot;
    const field = root.querySelector<HTMLInputElement>('.entry .lc-keypad-input, .entry input.fin');
    const group = root.querySelector<HTMLElement>('.entry .lc-keypad');
    (fine() || !group ? field : group)?.focus({ preventScroll: true });
  }

  // ---- Keys ------------------------------------------------------------

  /**
   * Hardware keys reach an open keypad while focus is anywhere inside the card (plan 2.7.2): keys pressed inside the
   * keypad are its own; a key elsewhere in the card (a word button, History) is handed to it unless a field has focus.
   */
  private _onCardKey = (e: KeyboardEvent): void => {
    const stateObj = this._state();
    if (!this._sel || !stateObj || !this._isKeypad(stateObj) || !this._enabled(stateObj)) return;
    const path = e.composedPath();
    if (path.some((n) => n instanceof HTMLElement && n.classList.contains('lc-keypad'))) return;
    const origin = path[0];
    if (origin instanceof HTMLElement && (origin.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(origin.tagName))) return;
    this._keypad.keydown(e);
  };

  private _onInput = (e: Event): void => {
    const input = e.target as HTMLInputElement;
    this._typed = input.value !== '';
    if (this._typed) this._failed = false;
    clearTimeout(this._idleTimer);
    // P5-CHO-24: KEYPAD.idleMs without typing empties the field (the keypad's rule and timer value).
    this._idleTimer = this._typed ? setTimeout(() => this._clearCode(), KEYPAD.idleMs) : undefined;
  };

  /** The password field: Enter sends, Escape empties it and a second Escape closes the entry (GD9). */
  private _onFieldKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter') {
      e.preventDefault();
      this._sendField();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (this._input()?.value) this._clearCode();
      else this._close(true);
    }
  };

  // ---- Render ----------------------------------------------------------

  /** HA's own word first, then ours (alarm.*). */
  private _ha(key: string, ours: string): string {
    return haLocalize(this.hass!, key) || t(this.hass, `alarm.${ours}`);
  }

  /**
   * Ours first (alarm.*) in our six languages, HA's word only when ours is missing: for the visible mode words, whose
   * box is narrow (58 px at a 238 px card, 64 px in a five-button row at 400). Our words were measured per language and
   * follow HA's wherever HA's fits (H9); HA's own are wider in several languages ("Mit Bypass", "Aangepast") and would
   * be cut. Any other language: HA first, then ours (our t() would give English there).
   */
  private _ours(ours: string, key: string): string {
    if (!ownLanguage(this.hass)) return this._ha(key, ours);
    const word = t(this.hass, `alarm.${ours}`);
    return word !== `alarm.${ours}` ? word : haLocalize(this.hass!, key) || word;
  }

  private _disarmWord(): string {
    return this._ha('ui.card.alarm_control_panel.disarm', 'disarm');
  }

  /** "Updated 14:02", or "Updated 1 Dec, 23:51" before today; HA's word for unavailable. */
  private _subline(stateObj: HassEntity): string {
    const hass = this.hass!;
    if (stateObj.state === 'unavailable') return stateWord(hass as SensorHass, stateObj);
    const changed = stateObj.last_changed ? new Date(stateObj.last_changed) : undefined;
    if (!changed || Number.isNaN(changed.getTime())) return '';
    const time = zoneTime(hass as SensorHass, changed);
    return zoneDay(hass as SensorHass, changed) === 'today'
      ? t(hass, 'alarm.updated', { time })
      : t(hass, 'alarm.updatedDate', { date: zoneDate(hass as SensorHass, changed), time });
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) {
      return html`<div class="lc g-dark unavailable" style=${styleMap({ '--_blur': `${cfg?.look.blur ?? defaultLook.blur}px` })}>
        ${t(this.hass, 'alarm.card.loading')}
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
        <div class="unavailable">${t(hass, 'alarm.card.entityNotFound', { entity: cfg.entity })}</div>
      </section>`;
    }
    const name = cfg.name || String(stateObj.attributes.friendly_name ?? '') || cfg.entity;
    const unavailable = stateObj.state === 'unavailable';
    const word = unavailable ? NO_VALUE : stateWord(hass as SensorHass, stateObj);

    // At two chip columns the card is at its narrow layout: the lock card's `.lc.stack` header rule (icon and actions on
    // the first row, name and updated line on the full width below) applies.
    const modes = this._actions(stateObj).length;
    const narrow = modes > 3 && this._columns(modes) === 2;
    return html`<section
      class="lc rim g-${glass} m-${cfg.look.motion} ${narrow ? 'stack' : ''}"
      style=${styleMap(vars)}
      aria-label=${t(hass, 'alarm.aria', { name })}
      aria-busy=${this._busy ? 'true' : 'false'}
      @keydown=${this._onCardKey}
    >
      ${this._renderHeader(stateObj, name, glass)}
      <div class="body">
        <span class="rd ${unavailable ? 'un' : ''}" aria-live="polite" aria-atomic="true"
          ><span class="sr">${t(hass, 'alarm.stateLive', { name })}: </span><span class="big">${word}</span></span
        >
        ${this._renderButtons(stateObj, glass)}
        ${this._failed ? html`<div class="alert" role="alert">${t(hass, 'common.commandFailed')}</div>` : nothing}
        ${this._sel ? this._renderEntry(stateObj, this._sel) : nothing}
      </div>
    </section>`;
  }

  /** P5-COL-3 via STATE_KIND: the shield in the neutral (armed), warn (arming, pending) or alert (triggered) tint; plain draws fg3; unavailable at 0.5. */
  private _renderHeader(stateObj: HassEntity, name: string, glass: 'dark' | 'light') {
    const hass = this.hass!;
    const state = alarmState(stateObj);
    const tint = kindTint('alarm_control_panel', state, glass);
    const kind = state === 'unavailable' ? 'unavailable' : tint ? 'active' : 'inactive';
    return html`<header>
      <span class="hband band-motion" style=${styleMap({ color: tint ?? 'var(--lc-fg3)' })}>${renderHeaderIcon('shield', kind, 'inherit')}</span>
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

  /**
   * P5-CHO-27 A: the mode buttons (glyph and word, aria "Arm home") in the PILL_MODES pattern, or one Disarm word
   * button without a glyph; the selected one in the neutral tint (aria-pressed), Disarm in the alert tint while
   * triggered (P5-COL-3). Disabled buttons keep their label (plan 2.16).
   */
  private _renderButtons(stateObj: HassEntity, glass: 'dark' | 'light') {
    const actions = this._actions(stateObj);
    if (!actions.length) return nothing;
    const disabled = !this._enabled(stateObj);
    const triggered = alarmState(stateObj) === 'triggered';
    const buttons = actions.map((action) => {
      const selected = this._sel === action;
      const tint = action === 'disarm' && triggered ? thresholdColour('alert', glass) : selected ? thresholdColour('normal', glass) : undefined;
      if (action === 'disarm') return this._button(action, this._disarmWord(), this._disarmWord(), undefined, selected, disabled, tint);
      const [labelKey, ariaKey] = MODE_WORD[action];
      const service = ALARM_MODES.find((m) => m.mode === action)!.service.replace(/^alarm_/, '');
      // Visible word: ours first (measured to fit); the aria label below stays HA-first (plan 2.12).
      const label = this._ours(labelKey, `ui.card.alarm_control_panel.modes.${action}`);
      // Plan 2.16: the aria label keeps its verb. HA's arm_custom_bypass is "Custom bypass" (no verb), so that one is ours.
      const aria = action === 'armed_custom_bypass' ? t(this.hass, `alarm.${ariaKey}`) : this._ha(`ui.card.alarm_control_panel.${service}`, ariaKey);
      return this._button(action, label, aria, MODE_GLYPH[action], selected, disabled, tint);
    });
    const n = actions.length;
    const columns = this._columns(n);
    const group = actions[0] !== 'disarm';
    return html`<div
      class="modes"
      role=${group ? 'group' : nothing}
      aria-label=${group ? this._ha('ui.card.alarm_control_panel.modes_label', 'modes') : nothing}
      style=${styleMap({ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` })}
    >
      ${buttons}
    </div>`;
  }

  /** B2/F1: as many columns as fit (2 or 3); 2 + 2 + 1 at two per row keeps every word whole at 200 to 216 px. */
  private _columns(n: number): number {
    return n > 3 && this._perRow > 0 && n > this._perRow ? Math.max(2, Math.min(3, this._perRow)) : n;
  }

  private _button(action: AlarmAction, label: string, aria: string, glyph: string | undefined, selected: boolean, disabled: boolean, tint: string | undefined) {
    return html`<button
      class="press mode"
      type="button"
      data-action=${action}
      aria-label=${aria}
      aria-pressed=${selected ? 'true' : 'false'}
      aria-busy=${this._busy ? 'true' : 'false'}
      ?disabled=${disabled}
      style=${styleMap({
        background: tint ? rgba(tint, PILL_MODES.tint.fill) : undefined,
        borderColor: tint ? rgba(tint, PILL_MODES.tint.edge) : undefined,
        opacity: disabled ? String(DISABLED_OPACITY) : undefined,
      })}
      @click=${() => this._tap(action)}
    >
      ${glyph ? svg`<svg class="i" width="19" height="19" viewBox="0 0 24 24" stroke-width="1.9" aria-hidden="true"><path d=${glyph}></path></svg>` : nothing}<span>${label}</span>
    </button>`;
  }

  /** The code entry in place (P5-CHO-23 A): the core keypad for a number code, else the password field and a submit word button. */
  private _renderEntry(stateObj: HassEntity, action: AlarmAction) {
    const submit = action === 'disarm' ? 'disarm' : 'arm';
    const available = this._enabled(stateObj);
    if (this._isKeypad(stateObj)) {
      return html`<div class="entry">${renderKeypad(this._keypad, { submit, available, hass: this.hass, i18n: { t } })}</div>`;
    }
    const label = this._ha('ui.card.alarm_control_panel.code', 'code');
    const word = submit === 'disarm' ? this._disarmWord() : this._ha('ui.card.alarm_control_panel.arm', 'arm');
    const off = !available || !this._typed;
    // The value is never bound, so Lit never writes or reads the code.
    return html`<div class="entry">
      <label class="field">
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
          ?disabled=${!available}
          @input=${this._onInput}
          @keydown=${this._onFieldKey}
        />
      </label>
      <div class="modes">
        <button
          class="press mode"
          type="button"
          data-action="submit"
          aria-label=${word}
          aria-busy=${this._busy ? 'true' : 'false'}
          ?disabled=${off}
          style=${styleMap({ opacity: off ? String(DISABLED_OPACITY) : undefined })}
          @click=${() => this._sendField()}
        >
          <span>${word}</span>
        </button>
      </div>
    </div>`;
  }
}
