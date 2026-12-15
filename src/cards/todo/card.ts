import { html, LitElement, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { dialChrome, focusRing, glassTokens, ICONS, MENU_CHECK, PILL_MODES, resolveGlass, rgba, thresholdColour, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import { LH_ICONS } from '../../icons';
import { completedItems, dueInfo, openItems, parseItems, todoCounts, todoSupport, type TodoItem } from '../../todos/model';
import { addItem, clearCompleted, removeItem, setCompleted, subscribeItems } from '../../todos/writer';
import { headerIconStyles } from '../shared/header-icon';
import { lightCardStyles } from '../light/styles';
import { sensorCardStyles } from '../sensor/styles';
import { normalizeConfig, isTodoEntity, type NormalizedTodoConfig } from './config';
import { todoCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home todo card: set `entity` to a to-do list entity (todo.*).';

/** How long the "Command failed" strip stays (ms). */
export const FAILED_MS = 5_000;

/** A stroked glyph, lucide style. */
const glyph = (path: string, size: number, stroke = 1.9): TemplateResult =>
  svg`<svg width=${size} height=${size} viewBox="0 0 24 24" stroke-width=${stroke} aria-hidden="true"><path d=${path}></path></svg>`;

/**
 * The Liquid Home to-do card (P7-COL-8, P7-TOK-12, P7-CHO-18 A, P7-CHO-19 A, P7-ICO-9, P7-CON-5): the header with the
 * listTodo glyph, the name and the open count, a plus button that opens the add field (Enter adds, Escape closes), the open
 * items as menu rows with a check circle, the summary, the due date (overdue in the warning colour) and a remove cross, and
 * a collapsed Completed section. The items come from the websocket subscription `todo/item/subscribe`, which is closed
 * when the card leaves the page or the entity changes. Only what the list entity supports is shown.
 */
export class LiquidHomeTodoCard extends LitElement {
  static override styles = [glassTokens, focusRing, dialChrome, headerIconStyles, lightCardStyles, sensorCardStyles, todoCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: NormalizedTodoConfig;
  @state() private _items: TodoItem[] = [];
  /** The add field is open. */
  @state() private _adding = false;
  /** The Completed section is open. */
  @state() private _completedOpen = false;
  /** The last call failed: the fixed "Command failed" strip. */
  @state() private _failed = false;
  /** The first subscription message has arrived: until then there is no count and no empty word. */
  @state() private _loaded = false;
  /** The subscription could not be made. */
  @state() private _subFailed = false;

  /** The entity the subscription is for, its unsubscribe function and a token that voids a late answer. */
  private _subEntity?: string;
  private _unsub?: () => void | Promise<void>;
  private _subToken = 0;
  /** One retry of a failed subscription, on the next hass update. */
  private _retry = true;
  private _failTimer?: ReturnType<typeof setTimeout>;
  private _focusAdd = false;

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    if (!raw || !isTodoEntity(raw.entity)) throw new Error(ENTITY_ERROR);
    this._config = normalizeConfig(raw);
  }

  getCardSize(): number {
    return 3;
  }

  /** The visual editor (`liquid-home-todo-card-editor`, src/editor/todo.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.todoEditor);
  }

  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const pick = Object.keys(hass?.states ?? {}).find(isTodoEntity);
    return { type: CARD_TYPES.todo, entity: pick ?? 'todo.example', config_version: 1 };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // A card put back on the page (HA re-parents cards) follows its list again.
    this._syncSubscription(false);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._unsubscribe();
    clearTimeout(this._failTimer);
  }

  // ---- Subscription --------------------------------------------------------

  /** Follow the items of the configured entity; close the old subscription when the entity changes. */
  private _syncSubscription(hassChanged: boolean): void {
    const entity = this.isConnected && this.hass?.connection ? this._config?.entity || undefined : undefined;
    let retrying = false;
    if (entity === this._subEntity) {
      // A failed subscription is tried once more on the next hass update, never in a loop.
      if (!(entity && this._subFailed && this._retry && hassChanged)) return;
      retrying = true;
      this._retry = false;
    }
    this._unsubscribe();
    if (!entity) return;
    if (!retrying) this._retry = true;
    this._subEntity = entity;
    const token = ++this._subToken;
    const conn = this.hass as unknown as Parameters<typeof subscribeItems>[0];
    subscribeItems(conn, entity, (message) => {
      if (token !== this._subToken) return;
      this._items = parseItems(message);
      this._loaded = true;
      this._subFailed = false;
    }).then(
      (unsub) => {
        if (token === this._subToken) this._unsub = unsub;
        else void unsub();
      },
      () => {
        if (token === this._subToken) this._subFailed = true;
      },
    );
  }

  private _unsubscribe(): void {
    this._subToken++;
    const unsub = this._unsub;
    this._unsub = undefined;
    this._subEntity = undefined;
    this._items = [];
    this._loaded = false;
    this._subFailed = false;
    if (unsub) void Promise.resolve(unsub()).catch(() => undefined);
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has('hass') || changed.has('_config')) this._syncSubscription(changed.has('hass'));
  }

  protected override updated(): void {
    if (this._focusAdd) {
      this._focusAdd = false;
      this.shadowRoot?.querySelector<HTMLInputElement>('.add input')?.focus();
    }
  }

  // ---- Actions ---------------------------------------------------------------

  private async _run(call: () => Promise<unknown>): Promise<boolean> {
    try {
      await call();
      this._failed = false;
      return true;
    } catch {
      this._failed = true;
      clearTimeout(this._failTimer);
      this._failTimer = setTimeout(() => (this._failed = false), FAILED_MS);
      return false;
    }
  }

  private _toggleAdd(): void {
    this._adding = !this._adding;
    this._focusAdd = this._adding;
  }

  private async _submit(input: HTMLInputElement): Promise<void> {
    const hass = this.hass;
    const entity = this._config?.entity;
    if (!hass || !entity || !input.value.trim()) return;
    const text = input.value;
    input.value = '';
    const ok = await this._run(() => addItem(hass, entity, text));
    if (!ok) input.value = text;
    input.focus();
  }

  private _onKey(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      // Enter that confirms an IME composition is not an add.
      if (e.isComposing) return;
      e.preventDefault();
      void this._submit(e.target as HTMLInputElement);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this._adding = false;
      requestAnimationFrame(() => this.shadowRoot?.querySelector<HTMLElement>('.power.plus')?.focus());
    }
  }

  // ---- Render ------------------------------------------------------------

  private _due(item: TodoItem, now: Date, lang: string): TemplateResult | typeof nothing {
    const info = dueInfo(item.due, now);
    if (info.kind === 'none' || !info.date) return nothing;
    const hass = this.hass;
    const time = info.timed ? new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' }).format(info.date) : '';
    const day = new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' }).format(info.date);
    const date = time ? `${day}, ${time}` : day;
    if (info.kind === 'today') return html`<span class="mg">${t(hass, 'todo.dueToday')}${time ? `, ${time}` : ''}</span>`;
    if (info.kind === 'overdue') return html`<span class="mg overdue">${t(hass, 'todo.overdue', { date })}</span>`;
    return html`<span class="mg">${date}</span>`;
  }

  private _row(item: TodoItem, opts: { due: boolean; check: boolean; remove: boolean; tint: string }, now: Date, lang: string): TemplateResult {
    const hass = this.hass;
    const entity = this._config!.entity;
    const done = item.status === 'completed';
    const label = t(hass, done ? 'todo.markNotDone' : 'todo.markDone', { item: item.summary });
    const tint = done ? styleMap({ background: rgba(opts.tint, PILL_MODES.tint.fill), 'border-color': rgba(opts.tint, PILL_MODES.tint.edge) }) : nothing;
    return html`<div class="row ${done ? 'done' : ''}">
      <button class="tck press" type="button" role="checkbox" aria-checked=${done ? 'true' : 'false'} aria-label=${label} ?disabled=${!opts.check} style=${tint}
        @click=${() => hass && void this._run(() => setCompleted(hass, entity, item.uid, !done))}>
        ${done ? glyph(MENU_CHECK, 14, 2.4) : nothing}
      </button>
      <span class="ml">${item.summary}</span>
      ${opts.due && !done ? this._due(item, now, lang) : nothing}
      ${opts.remove
        ? html`<button class="rmv press" type="button" aria-label=${t(hass, 'todo.remove', { item: item.summary })}
            @click=${() => hass && void this._run(() => removeItem(hass, entity, item.uid))}>${glyph(ICONS.close, 16, 2)}</button>`
        : nothing}
    </div>`;
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) {
      return html`<div class="lc g-dark unavailable" style=${styleMap({ '--_blur': `${cfg?.look.blur ?? defaultLook.blur}px` })}>
        ${t(this.hass, 'todo.card.loading')}
      </div>`;
    }
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur}px` };
    const stateObj = hass.states[cfg.entity];
    if (!stateObj) {
      const name = cfg.name || cfg.entity;
      return html`<section class="lc rim g-${glass}" style=${styleMap(vars)} aria-label=${name}>
        <h2>${name}</h2>
        <div class="unavailable">${t(hass, 'todo.card.entityNotFound', { entity: cfg.entity })}</div>
      </section>`;
    }
    const name = cfg.name || String(stateObj.attributes.friendly_name ?? '') || cfg.entity;
    const unavailable = stateObj.state === 'unavailable';
    const support = todoSupport(stateObj);
    const lang = hass.locale?.language || hass.language || 'en';
    const now = new Date();
    const counts = todoCounts(this._items);
    const sub = unavailable ? t(hass, 'todo.unavailable') : !this._loaded ? '' : counts.open ? t(hass, 'todo.toDo', { count: counts.open }) : t(hass, 'todo.nothingToDo');
    const canAdd = cfg.show_add && support.add;
    const rowOpts = { due: cfg.show_due, check: support.check && !unavailable, remove: support.remove && !unavailable, tint: thresholdColour('normal', glass) };
    const open = openItems(this._items, cfg.show_due);
    const done = completedItems(this._items);

    const header = html`<header>
      <span class="hicon" aria-hidden="true">${glyph(LH_ICONS.listTodo, 24)}</span>
      <div class="titles"><h2>${name}</h2><span class="sub">${sub}</span></div>
      ${canAdd
        ? html`<button class="power plus press ${this._adding ? 'on' : ''}" type="button" aria-label=${t(hass, 'todo.addItem')} aria-expanded=${this._adding ? 'true' : 'false'}
            ?disabled=${unavailable} @click=${() => this._toggleAdd()}>${glyph(ICONS.plus, 20)}</button>`
        : nothing}
    </header>`;

    const addField =
      canAdd && this._adding && !unavailable
        ? html`<div class="add">
            <input type="text" placeholder=${t(hass, 'todo.addAnItem')} aria-label=${t(hass, 'todo.addAnItem')} autocomplete="off" @keydown=${(e: KeyboardEvent) => this._onKey(e)} />
            <button class="power press" type="button" aria-label=${t(hass, 'todo.add')}
              @click=${(e: Event) => void this._submit(((e.currentTarget as HTMLElement).previousElementSibling as HTMLInputElement))}>${glyph(ICONS.plus, 20)}</button>
          </div>`
        : nothing;

    let list: TemplateResult;
    if (unavailable) {
      list = html`<div class="mpanel"><div class="row empty">${glyph(ICONS.alert, 16)}<span class="ml">${t(hass, 'todo.listUnavailable')}</span></div></div>`;
    } else if (!this._loaded) {
      list = html`<div class="mpanel" aria-busy="true"><div class="row empty"><span class="ml">&nbsp;</span></div></div>`;
    } else if (open.length) {
      list = html`<div class="mpanel">${open.map((i) => this._row(i, rowOpts, now, lang))}</div>`;
    } else {
      list = html`<div class="mpanel"><div class="row empty">${glyph(MENU_CHECK, 16, 2.4)}<span class="ml">${t(hass, 'todo.allDone')}</span></div></div>`;
    }

    const completed =
      cfg.completed === 'collapsed' && !unavailable && done.length
        ? html`<div class="mpanel">
            <div class="mhead">
              <button class="exp press" type="button" aria-expanded=${this._completedOpen ? 'true' : 'false'} @click=${() => (this._completedOpen = !this._completedOpen)}>
                ${t(hass, 'todo.completed')} <span class="k">${done.length}</span>
                <span class="chev">${glyph(this._completedOpen ? ICONS.chevronUp : ICONS.chevronDown, 16, 2)}</span>
              </button>
              ${support.clearCompleted
                ? html`<button class="clr press" type="button" @click=${() => void this._run(() => clearCompleted(hass, cfg.entity))}>${t(hass, 'todo.clearCompleted')}</button>`
                : nothing}
            </div>
            ${this._completedOpen ? done.map((i) => this._row(i, rowOpts, now, lang)) : nothing}
          </div>`
        : nothing;

    return html`<section class="lc rim g-${glass} m-${cfg.look.motion} ${unavailable ? 'una' : ''}" style=${styleMap(vars)} aria-label=${name}>
      ${header} ${addField} ${list} ${completed}
      ${this._failed || this._subFailed ? html`<div class="alert" role="alert">${t(hass, 'todo.failed')}</div>` : nothing}
    </section>`;
  }
}
