import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { normalizeAction, type ActionConfig, type ActionKey, type ActionName, type ConfirmationConfig } from '@decibel95/liquid-core';
import type { RawConfig } from '../config';
import type { ActionValue } from '../cards/tile/config';
import { LiquidHomeEditor } from './base';
import { dumpFlowYaml, parseYamlMap, type YamlMap } from './yaml';

/** What an action select offers: an action, or `default` (the key unset: the domain's built-in icon tap). */
export type ActionChoice = Exclude<ActionName, 'call-service'> | 'default';

/** The labels of the action select (plan 2.11; existing keys reused for sheet, more-info and none). */
const LABELS: Record<ActionChoice, string> = {
  default: 'editor.default',
  sheet: 'editor.tapCard',
  'more-info': 'editor.tapMoreInfo',
  toggle: 'editor.actionToggle',
  navigate: 'editor.actionNavigate',
  url: 'editor.actionUrl',
  'perform-action': 'editor.actionPerform',
  none: 'editor.tapNothing',
};

/** The actions D-28 writes as bare strings when they carry nothing else. */
const BARE: readonly ActionName[] = ['sheet', 'more-info', 'none'];

/**
 * The write shape of D-28: `sheet`, `more-info` and `none` with no other key stay bare strings (as 0.5 wrote them);
 * every other action, and these three with a confirmation, is HA's object. Undefined keys are left out.
 */
export function writeAction(a: ActionConfig): ActionValue {
  const out = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) as unknown as ActionConfig;
  return Object.keys(out).length === 1 && BARE.includes(out.action) ? out.action : out;
}

/** `call-service` with `service` and `service_data` read as `perform-action` with `perform_action` and `data` (HA's alias). */
function performForm(a: ActionConfig): ActionConfig {
  if (a.action !== 'call-service') return a;
  const { service, service_data, ...rest } = a as ActionConfig & { service_data?: Record<string, unknown> };
  return { ...rest, action: 'perform-action', perform_action: a.perform_action ?? service, data: a.data ?? service_data };
}

/** One action editor: its key, label, docs slug, the actions offered and what an unset key means. */
export interface ActionSpec {
  key: ActionKey;
  /** The i18n key of its label (Tap, Icon tap, Hold, Double tap). */
  label: string;
  /** The docs slug of its help link. */
  help: string;
  /** The actions offered, in order (the current value is always added when it is not one of them). */
  options: readonly Exclude<ActionName, 'call-service'>[];
  /** An unset key: that action (picking it again writes nothing), or `default` (the domain's built-in icon tap). */
  fallback: ActionName | 'default';
}

/** A Home Assistant user as `config/auth/list` returns it (the fields read here). */
interface AuthUser {
  id: string;
  name?: string;
  system_generated?: boolean;
  is_active?: boolean;
}

/**
 * The editors with action fields (tile and badge, plan 2.11, P5-CHO-35): per action key a select of the actions
 * offered and, under it, the fields of the picked action (Navigation path, URL, Action, Target entity and Data), then
 * a Confirmation switch with its text and the users who are not asked. Native selects, inputs and switches: mouse and
 * keyboard work alike. Every change is written in the D-28 shape; keys and fields the editor does not show (icon hold,
 * icon double tap, `navigation_replace`, a confirmation title) are kept as written.
 */
export abstract class LiquidHomeActionEditor<C extends RawConfig> extends LiquidHomeEditor<C> {
  /** Data text that is not valid YAML, per action key: kept in the field (not saved) with the error hint. */
  @state() private _drafts: Partial<Record<ActionKey, string>> = {};
  /** The HA users for the confirmation exemptions: undefined until asked, null when they cannot be listed. */
  @state() private _users?: AuthUser[] | null;

  /** The action of `spec.key` as configured, or undefined when unset (or not an action we take). */
  private _current(spec: ActionSpec): ActionConfig | undefined {
    const raw = (this._config as RawConfig | undefined)?.[spec.key];
    return raw === undefined ? undefined : normalizeAction(raw);
  }

  /** Save the action of `spec.key`: unset when it is the plain fallback, else in the D-28 shape. */
  private _save(spec: ActionSpec, next: ActionConfig | undefined): void {
    const w = next === undefined ? undefined : writeAction(next);
    const only = typeof w === 'string' ? w : w && Object.keys(w).length === 1 ? w.action : undefined;
    this._fire({ [spec.key]: only !== undefined && only === spec.fallback ? undefined : w } as RawConfig as Partial<C>);
  }

  /** The action shown for `spec`: the configured one, else its fallback as an action (undefined for `default`). */
  private _shown(spec: ActionSpec): ActionConfig | undefined {
    const a = this._current(spec);
    if (a) return performForm(a);
    return spec.fallback === 'default' ? undefined : { action: spec.fallback };
  }

  private _pick(spec: ActionSpec, choice: ActionChoice): void {
    const shown = this._shown(spec);
    const was: ActionChoice = shown ? (shown.action as ActionChoice) : 'default';
    if (choice === was) return;
    this._drafts = { ...this._drafts, [spec.key]: undefined };
    if (choice === 'default') return this._save(spec, undefined);
    const next: ActionConfig = { action: choice };
    // The confirmation stays with the key when the action changes (never on none: core never asks for it).
    if (shown?.confirmation !== undefined && choice !== 'none') next.confirmation = shown.confirmation;
    this._save(spec, next);
  }

  /** Change fields of the shown action (an unset key starts from its fallback); undefined removes a field. */
  private _edit(spec: ActionSpec, patch: Partial<ActionConfig>): void {
    const shown = this._shown(spec);
    if (!shown) return;
    const next = { ...shown, ...patch } as ActionConfig;
    for (const k of Object.keys(next) as (keyof ActionConfig)[]) if (next[k] === undefined) delete next[k];
    this._save(spec, next);
  }

  /** A text field under an action; `apply` gets the trimmed text (undefined when empty). */
  private _text(label: string, value: string, placeholder: string, apply: (v: string | undefined) => void, attrs: { inputmode?: string; hint?: string } = {}): TemplateResult {
    return html`<label class="field">
      <span class="lbl">${label}</span>
      <input
        type="text"
        inputmode=${attrs.inputmode ?? nothing}
        autocomplete="off"
        spellcheck="false"
        .value=${live(value)}
        placeholder=${placeholder}
        @change=${(e: Event) => apply((e.target as HTMLInputElement).value.trim() || undefined)}
      />
      ${attrs.hint ? html`<span class="hint">${attrs.hint}</span>` : nothing}
    </label>`;
  }

  /** The fields of a perform-action: Action, Target entity and Data (YAML). */
  private _performFields(spec: ActionSpec, a: ActionConfig): unknown[] {
    const ids = a.target?.entity_id;
    const target = Array.isArray(ids) ? ids.join(', ') : typeof ids === 'string' ? ids : '';
    const draft = this._drafts[spec.key];
    const data = draft ?? (a.data && Object.keys(a.data).length ? dumpFlowYaml(a.data as YamlMap) : '');
    const dataLabel = this._t('editor.actionData');
    const entity = (this._config as RawConfig | undefined)?.entity;
    return [
      this._text(this._t('editor.performAction'), a.perform_action ?? '', 'light.turn_on', (v) => this._edit(spec, { perform_action: v })),
      this._text(this._t('editor.targetEntity'), target, typeof entity === 'string' ? entity : '', (v) => {
        const list = (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
        const rest = { ...(a.target ?? {}) };
        delete rest.entity_id;
        const next = list.length ? { ...rest, entity_id: list.length > 1 ? list : list[0] } : rest;
        this._edit(spec, { target: Object.keys(next).length ? next : undefined });
      }),
      html`<label class="field">
        <span class="lbl">${dataLabel}</span>
        <input
          type="text"
          autocomplete="off"
          spellcheck="false"
          aria-invalid=${draft !== undefined ? 'true' : 'false'}
          .value=${live(data)}
          placeholder="brightness_pct: 100"
          @change=${(e: Event) => {
            const text = (e.target as HTMLInputElement).value;
            const map = parseYamlMap(text);
            if (!map) {
              this._drafts = { ...this._drafts, [spec.key]: text };
              return;
            }
            this._drafts = { ...this._drafts, [spec.key]: undefined };
            this._edit(spec, { data: Object.keys(map).length ? map : undefined });
          }}
        />
        <span class="hint">${draft !== undefined ? this._t('editor.dataInvalid') : this._t('editor.dataHint')}</span>
      </label>`,
    ];
  }

  /** Set while rendering when a confirmation is on: updated() then lists the users (never during render). */
  private _wantsUsers = false;

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this._wantsUsers) this._loadUsers();
  }

  /** List the HA users once (admins only in HA; anything else leaves the list to the ids already in the config). */
  private _loadUsers(): void {
    if (this._users !== undefined) return;
    this._users = null;
    const ws = this.hass?.callWS;
    if (!ws) return;
    let asked: Promise<unknown>;
    try {
      asked = ws.call(this.hass, { type: 'config/auth/list' });
    } catch {
      return;
    }
    Promise.resolve(asked).then(
      (list) => {
        this._users = Array.isArray(list) ? (list as AuthUser[]).filter((u) => u && typeof u.id === 'string' && !u.system_generated && u.is_active !== false) : null;
      },
      () => (this._users = null),
    );
  }

  /** The confirmation switch of an action, and while on its text and the users who are not asked. */
  private _confirmation(spec: ActionSpec, a: ActionConfig, actionLabel: string): unknown[] {
    const conf = a.confirmation;
    const on = conf !== undefined && (conf as unknown) !== false;
    const label = this._t('editor.actionConfirmation', { action: actionLabel });
    const sw = this._switch(label, on, () => this._edit(spec, { confirmation: on ? undefined : true }));
    if (!on) return [sw];
    const obj: Exclude<ConfirmationConfig, true> = typeof conf === 'object' && conf ? conf : {};
    // An object with nothing left is `true` (HA's words).
    const write = (patch: Partial<Exclude<ConfirmationConfig, true>>) => {
      const next = { ...obj, ...patch };
      for (const k of Object.keys(next) as (keyof typeof next)[]) if (next[k] === undefined) delete next[k];
      this._edit(spec, { confirmation: Object.keys(next).length ? next : true });
    };
    this._wantsUsers = true;
    const exempt = (Array.isArray(obj.exemptions) ? obj.exemptions : []).map((e) => e?.user).filter((u): u is string => typeof u === 'string');
    const known = this._users ?? [];
    const rows = [...known.map((u) => [u.id, u.name || u.id] as const), ...exempt.filter((id) => !known.some((u) => u.id === id)).map((id) => [id, id] as const)];
    const toggle = (id: string) => {
      const next = exempt.includes(id) ? exempt.filter((x) => x !== id) : [...exempt, id];
      write({ exemptions: next.length ? next.map((user) => ({ user })) : undefined });
    };
    const groupLabel = this._t('editor.confirmationExempt');
    return [
      sw,
      this._text(this._t('editor.confirmationText'), obj.text ?? '', '', (text) => write({ text }), { hint: this._t('editor.confirmationTextHint') }),
      rows.length
        ? html`<div class="field" role="group" aria-label=${groupLabel}>
            <span class="lbl">${groupLabel}</span>
            ${rows.map(([id, name]) => this._switch(name, exempt.includes(id), () => toggle(id), undefined, false, this._t('editor.exemptUser', { name })))}
          </div>`
        : nothing,
    ];
  }

  /**
   * One action editor (P5-CHO-35): a labelled select with its docs link, then the fields of the picked action and its
   * confirmation. The select shows the configured action, or the fallback when unset.
   */
  protected _actionField(spec: ActionSpec): TemplateResult {
    const label = this._t(spec.label);
    const shown = this._shown(spec);
    const choice: ActionChoice = shown ? (shown.action as ActionChoice) : 'default';
    const options: ActionChoice[] = [...(spec.fallback === 'default' ? (['default'] as const) : []), ...spec.options];
    if (!options.includes(choice)) options.push(choice);
    const fields: unknown[] = [];
    if (shown?.action === 'navigate')
      fields.push(this._text(this._t('editor.navigationPath'), shown.navigation_path ?? '', '/lovelace/0', (v) => this._edit(spec, { navigation_path: v })));
    if (shown?.action === 'url') fields.push(this._text(this._t('editor.url'), shown.url_path ?? '', 'https://', (v) => this._edit(spec, { url_path: v }), { inputmode: 'url' }));
    if (shown?.action === 'perform-action') fields.push(...this._performFields(spec, shown));
    if (shown && shown.action !== 'none') fields.push(...this._confirmation(spec, shown, label));
    return html`<div class="look" role="group" aria-label=${label} data-action=${spec.key}>
      <div class="field">
        <div class="lblrow"><span class="lbl">${label}</span>${this._help(spec.help, spec.label)}</div>
        <select aria-label=${label} .value=${live(choice)} @change=${(e: Event) => this._pick(spec, (e.target as HTMLSelectElement).value as ActionChoice)}>
          ${options.map((o) => html`<option value=${o} ?selected=${o === choice}>${this._t(LABELS[o])}</option>`)}
        </select>
      </div>
      ${fields}
    </div>`;
  }
}
