import { LitElement, html, nothing, svg, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { editorStyles, helpLink, ICONS, lookFields, presetNumberField, segField, type HomeAssistant, type LookValues } from '@decibel95/liquid-core';
import { DOCS_URL, type CardKey } from '../const';
import { MAX_WRITE_HOLD, withLook, type LookConfig, type RawConfig } from '../config';
import { domainOf } from '../cards/room/members';
import { ROOM_DOMAINS } from '../cards/room/config';
import { hoursToShow } from '../cards/sensor/config';
import { displayedNumber, isSensorEntity, type SensorHass, type Threshold, type ThresholdColour } from '../sensors';
import { TOGGLE_DOMAINS, toggleDomain } from '../toggles';
import { isLockEntity } from '../locks';
import { isAlarmEntity } from '../alarms';
import { t } from '../i18n';
import { renderPicker, type PickerKind, type PickerOptions } from './pickers';

/**
 * The entity domains the editor pickers offer (D-20, 0.6 plan 2.5 to 2.7), in picker order: the room's four, sensors
 * and binary sensors, the seven toggle domains, locks, alarm control panels, and the number and select domains of the tile (0.7). `RoomDomain` stays the room's four.
 */
export const ENTITY_DOMAINS = [...ROOM_DOMAINS, 'sensor', 'binary_sensor', ...TOGGLE_DOMAINS, 'lock', 'alarm_control_panel', 'number', 'input_number', 'select', 'input_select'] as const;
export type EntityDomain = (typeof ENTITY_DOMAINS)[number];

/** The picker domain of an entity id, or undefined for any other entity. */
export function entityDomainOf(id: unknown): EntityDomain | undefined {
  const room = domainOf(id);
  if (room) return room;
  if (isSensorEntity(id)) return id.startsWith('binary_sensor.') ? 'binary_sensor' : 'sensor';
  if (isLockEntity(id)) return 'lock';
  if (isAlarmEntity(id)) return 'alarm_control_panel';
  const toggle = toggleDomain(id);
  if (toggle) return toggle;
  const own = typeof id === 'string' && /^(number|input_number|select|input_select)\.[a-z0-9_]+$/.exec(id);
  return own ? (id as string).split('.')[0] as EntityDomain : undefined;
}

/** The write hold every card defaults to, in seconds. */
const WRITE_HOLD_DEFAULT = 10;

/** The threshold colours in the editor's order, with their labels (P4-COL-2, P4-CHO-7 option 1: no heat). */
const COLOURS: readonly (readonly [ThresholdColour, string])[] = [
  ['cool', 'editor.colourCool'],
  ['warn', 'editor.colourWarn'],
  ['alert', 'editor.colourAlert'],
];

/** A threshold rule's side and limit. */
const sideOf = (r: Threshold): 'below' | 'above' => ('below' in r ? 'below' : 'above');
const limitOf = (r: Threshold): number => ('below' in r ? r.below : r.above);
const ruleOf = (side: 'below' | 'above', limit: number, colour: ThresholdColour): Threshold =>
  side === 'below' ? { below: limit, colour } : { above: limit, colour };

/** A typed number in an editor text field ("19", "-2.5", "21,5"); NaN for anything else. */
function typedNumber(v: string, lang = 'en'): number {
  let s = v.trim();
  let comma = false;
  try {
    comma = new Intl.NumberFormat(lang).format(1.5).includes(',');
  } catch {
    /* an unknown tag reads like English */
  }
  // A group separator is followed by exactly three digits ("1.000,5" in a decimal-comma language, "2,500.5" in a
  // dot-decimal one). A lone leading 0 is never a thousands group: "0.500" is one half.
  if (comma && /^-?(?!0\.)\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s)) s = s.split('.').join('');
  else if (!comma && /^-?(?!0,)\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s)) s = s.split(',').join('');
  s = s.replace(',', '.');
  // ".5" is 0.5 and "1." is 1; a lone "-" or any other text is NaN.
  return /^-?(?:\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
}

/**
 * The threshold row (P4-CHO-31 option 1): one grid row of `96px 1fr 96px 44px` (when, value, colour, remove). Layout
 * only: the fields inside are the core editor field styles; the gap is the core `.field` gap.
 */
const RULE_ROW = 'display:grid;grid-template-columns:96px 1fr 96px 44px;gap:6px;align-items:end';
/** A grid cell may shrink below its input's intrinsic width. */
const CELL = 'min-width:0';
/** The remove button: the ICONS.close path in a 44 px target, in the help link's colour (core `.help`). */
const REMOVE =
  'display:flex;align-items:center;justify-content:center;width:44px;min-height:44px;padding:0;border:none;background:none;color:var(--secondary-text-color);cursor:pointer';

/**
 * What the Liquid Home editors share, in the Liquid Climate editor style: the editor owns the config, the
 * liquid-core helpers (segField, lookFields, helpLink, editorStyles) draw the fields. Every change is saved as the
 * card's pruned config (only non-default options; type, entity and config_version always kept).
 */
export abstract class LiquidHomeEditor<C extends RawConfig> extends LitElement {
  static override styles = editorStyles;

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() protected _config?: C;
  /** The docs page and the prefix of its anchors. */
  protected abstract readonly _card: CardKey;

  /** The card's own normalizeConfig (migrates, fills every default, keeps unknown keys). */
  protected abstract _normalize(raw: RawConfig): C;
  /** The card's own pruneConfig. */
  protected abstract _prune(config: C): RawConfig;

  setConfig(raw: RawConfig): void {
    this._config = this._normalize(raw ?? {});
  }

  protected get _lang(): string {
    return this.hass?.locale?.language || this.hass?.language || 'en';
  }
  protected _t = (key: string, vars?: Record<string, string | number>): string => t(this.hass, key, vars);

  protected _fire(patch: Partial<C> | ((c: C) => C)): void {
    if (!this._config) return;
    const next = typeof patch === 'function' ? patch(this._config) : { ...this._config, ...patch };
    const config = this._prune(next);
    // A write that saves what is already saved (the selected value picked again) is no write (RH7b): nothing is sent.
    if (JSON.stringify(config) === JSON.stringify(this._prune(this._config))) return;
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** A (?) link to the docs section `<card>-<slug>`; its name says which section. */
  protected _help(slug: string, labelKey: string): TemplateResult {
    return helpLink(DOCS_URL, this._card, slug, this._t(labelKey), this._t);
  }

  /** Section heading with its help link, for the editors without tabs. */
  protected _head(slug: string, labelKey: string): TemplateResult {
    return html`<div class="lblrow"><span class="lbl">${this._t(labelKey)}</span>${this._help(slug, labelKey)}</div>`;
  }

  /**
   * A segmented single choice. Without help this is core segField; with help the label row carries the (?) link as
   * Liquid Climate's _seg does (core segField has no help slot yet: core change request).
   */
  protected _seg<V extends string>(
    label: string,
    value: V,
    options: readonly (readonly [V, string])[],
    pick: (v: V) => void,
    help?: TemplateResult,
  ): TemplateResult {
    if (!help) return segField(label, value, options, pick);
    return html`<div class="field">
      <div class="lblrow"><span class="lbl">${label}</span>${help}</div>
      <div class="seg" role="radiogroup" aria-label=${label}>
        ${options.map(
          ([v, l]) =>
            html`<button role="radio" aria-checked=${value === v ? 'true' : 'false'} class=${value === v ? 'on' : ''} @click=${() => pick(v)}>${l}</button>`,
        )}
      </div>
    </div>`;
  }

  /** A switch row: the label (and an optional hint under it) with the core switch on the right; `aria` names the switch. */
  protected _switch(label: string, on: boolean, toggle: () => void, hint?: string, disabled = false, aria = label): TemplateResult {
    return html`<div class="lblrow">
      <span>${label}${hint ? html`<br /><span class="hint">${hint}</span>` : nothing}</span>
      <button class="sw ${on ? 'on' : ''}" role="switch" aria-checked=${on ? 'true' : 'false'} aria-label=${aria} ?disabled=${disabled} @click=${toggle}>
        <span></span>
      </button>
    </div>`;
  }

  /** Every entity id of these domains: grouped in the given domain order, each group sorted. */
  protected _ids(domains: readonly EntityDomain[] = ['light']): string[] {
    const rank = (id: string) => domains.indexOf(entityDomainOf(id)!);
    return Object.keys(this.hass?.states ?? {})
      .filter((id) => rank(id) >= 0)
      .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
  }

  /** Every light entity id, sorted. */
  protected _lights(): string[] {
    return this._ids();
  }

  protected _friendly(id: string): string {
    return (this.hass?.states[id]?.attributes.friendly_name as string | undefined) || id;
  }

  /**
   * A new entity of another kind (sensor-like or not) drops the options only the old kind's card owns: a sensor-like
   * entity has no write hold or controls, a non-sensor has no thresholds or hours to show.
   */
  protected _dropForeign(raw: RawConfig, oldEntity: string): RawConfig {
    const was = isSensorEntity(oldEntity);
    const now = isSensorEntity(raw.entity);
    const drop: string[] = [];
    // A new entity kind has no use for the old kind's card_controls (0.7).
    if (entityDomainOf(oldEntity) !== entityDomainOf(raw.entity)) drop.push('card_controls');
    if (was !== now) drop.push(...(now ? ['write_hold', 'controls'] : ['thresholds', 'hours_to_show']));
    return drop.length ? Object.fromEntries(Object.entries(raw).filter(([k]) => !drop.includes(k))) : raw;
  }

  /**
   * The entity picker: HA's entity selector when it is defined, else the core combobox, filtered to the card's
   * `domains` (lights only by default). A new entity is saved through the card's own normalizer, so the options of the
   * old entity's domain that are defaults there (a light tile's effects switch) are not carried over as explicit
   * values to a fan. Clearing the field writes nothing: a card always has an entity.
   */
  protected _entity(entity: string, domains: readonly EntityDomain[] = ['light']): TemplateResult | typeof nothing {
    return this._picker('entity', entity || undefined, {
      label: this._t('editor.entity'),
      domains,
      onChange: (id) => {
        if (id) this._fire((c) => this._normalize(this._dropForeign({ ...this._prune(c), entity: id }, c.entity)));
        else this.requestUpdate();
      },
    });
  }

  /** A hybrid picker (entity, area, device, label or icon) for `value` (plan 2.4), with this editor's translate function. */
  protected _picker(kind: PickerKind, value: string | undefined, options: PickerOptions): TemplateResult | typeof nothing {
    return renderPicker(this.hass, kind, value, { t: this._t, ...options });
  }

  /**
   * A preset number field: preset buttons plus one free whole-number field (P6-CHO-23 A), for `write_hold`: whole
   * seconds, 0 to 3600, 0 written and meaning no hold (GD7-15). An empty field is `emptyMeans` (the default, 10), which
   * the card's own prune does not write. `limits` overrides the range for another use.
   */
  protected _preset(
    label: string,
    value: number | undefined,
    presets: readonly number[],
    onChange: (value: number | undefined) => void,
    limits: { min?: number; max?: number; unit?: string; emptyMeans?: number; hint?: string } = {},
  ): TemplateResult {
    return presetNumberField({
      label,
      value,
      presets,
      min: limits.min ?? 0,
      max: limits.max ?? MAX_WRITE_HOLD,
      integer: true,
      unit: limits.unit ?? 's',
      emptyMeans: limits.emptyMeans ?? WRITE_HOLD_DEFAULT,
      hint: limits.hint,
      lang: this._lang,
      onCommit: onChange,
      t: this._t,
    });
  }

  /**
   * The name field; its placeholder is the entity's friendly name, or `placeholder` with the `hintKey` hint when given
   * (the device card).
   */
  protected _name(name: string | undefined, entity: string, placeholder?: string, hintKey = 'editor.nameHint'): TemplateResult {
    return html`<label class="field">
      <span class="lbl">${this._t('editor.name')}</span>
      <input
        type="text"
        .value=${name ?? ''}
        placeholder=${placeholder ?? (entity ? this._friendly(entity) : '')}
        @change=${(e: Event) => this._fire({ name: (e.target as HTMLInputElement).value.trim() || undefined } as RawConfig as Partial<C>)}
      />
      <span class="hint">${this._t(hintKey)}</span>
    </label>`;
  }

  /** How long a sent value is shown while HA has not reported it back: presets 10, 30, 60 plus free whole seconds, 0 to 3600. */
  protected _hold(value: number): TemplateResult {
    return html`${this._preset(this._t('editor.writeHold'), value, [10, 30, 60], (n) => this._fire({ write_hold: n ?? WRITE_HOLD_DEFAULT } as RawConfig as Partial<C>))}
    <div class="lblrow"><span class="hint">${this._t('editor.writeHoldHint')}</span>${this._help('write-hold', 'editor.writeHold')}</div>`;
  }

  /** The core look section, without tint (Liquid Home has no look.tint). */
  protected _look(look: LookConfig | undefined): TemplateResult {
    return lookFields(withLook(look) as LookValues, this._t, (patch) =>
      this._fire((c) => ({
        ...c,
        look: { ...withLook(c.look as LookConfig | undefined), ...patch },
      })),
      { lang: this._lang },
    );
  }

  /**
   * `hours_to_show` (D-8): a whole number from 1 to 168 in a text field (the core field style), with the long-term
   * statistics hint. Out of range is clamped, a fraction rounded; empty is the default (24, not written); anything
   * that is not a number is not saved and the field shows the saved value again.
   */
  protected _hours(value: number | undefined): TemplateResult {
    const shown = String(value ?? hoursToShow(undefined));
    return html`<label class="field">
      <span class="lbl">${this._t('editor.hoursToShow')}</span>
      <input
        type="text"
        inputmode="numeric"
        .value=${shown}
        placeholder=${String(hoursToShow(undefined))}
        @change=${(e: Event) => {
          const input = e.target as HTMLInputElement;
          const raw = input.value.trim();
          const n = typedNumber(raw, this._lang);
          // Typed text is not live()-bound (a hass push re-renders mid-typing): reset the field by hand.
          if (raw && !Number.isFinite(n)) {
            input.value = shown;
            return;
          }
          this._fire({ hours_to_show: raw ? hoursToShow(n) : undefined } as RawConfig as Partial<C>);
          // A clamped or rounded value equal to the saved one changes no state: show it anyway.
          input.value = String(raw ? hoursToShow(n) : hoursToShow(undefined));
        }}
      />
      <span class="hint">${this._t('editor.hoursHint')}</span>
    </label>`;
  }

  /**
   * The thresholds list (P4-CHO-31 option 1): one row per rule of when (below or above), value (in the unit the card
   * shows), colour (cool, warn, alert) and remove; "Add rule" below. Native selects, text fields and buttons, so mouse
   * and keyboard work alike; after an add the new value field takes focus, after a remove the next rule's remove button
   * (else Add rule). An empty list is not written. A value that is not a number is not saved.
   */
  protected _thresholds(rules: readonly Threshold[] | undefined, entity: string): TemplateResult {
    const list = rules ?? [];
    const unit = this.hass?.states[entity]?.attributes.unit_of_measurement;
    const valueLabel = typeof unit === 'string' && unit ? this._t('editor.valueUnit', { unit }) : this._t('editor.value');
    const save = (next: Threshold[]) => this._fire({ thresholds: next.length ? next : undefined } as RawConfig as Partial<C>);
    const edit = (i: number, rule: Threshold) => save(list.map((r, j) => (j === i ? rule : r)));
    const focus = async (sel: string, i: number) => {
      await this.updateComplete;
      const rows = this.renderRoot.querySelectorAll<HTMLElement>('[data-rule]');
      const target = rows[i]?.querySelector<HTMLElement>(sel) ?? this.renderRoot.querySelector<HTMLElement>('[data-add-rule]');
      target?.focus();
    };
    const add = () => {
      const s = this.hass?.states[entity];
      const now = s ? displayedNumber(this.hass as SensorHass, s) : undefined;
      save([...list, { above: now === undefined ? 0 : Math.round(now), colour: 'warn' }]);
      void focus('[data-value]', list.length);
    };
    const remove = (i: number) => {
      save(list.filter((_, j) => j !== i));
      void focus('[data-remove]', i);
    };
    const label = this._t('editor.thresholds');
    return html`<div class="field" role="group" aria-label=${label}>
      <span class="lbl">${label}</span>
      ${list.map((r, i) => {
        const side = sideOf(r);
        return html`<div data-rule style=${RULE_ROW}>
          <label class="field" style=${CELL}>
            <span class="lbl">${this._t('editor.when')}</span>
            <select .value=${live(side)} @change=${(e: Event) => edit(i, ruleOf((e.target as HTMLSelectElement).value as 'below' | 'above', limitOf(r), r.colour))}>
              <option value="below" ?selected=${side === 'below'}>${this._t('editor.below')}</option>
              <option value="above" ?selected=${side === 'above'}>${this._t('editor.above')}</option>
            </select>
          </label>
          <label class="field" style=${CELL}>
            <span class="lbl">${valueLabel}</span>
            <input
              data-value
              type="text"
              .value=${String(limitOf(r))}
              @change=${(e: Event) => {
                const input = e.target as HTMLInputElement;
                const n = typedNumber(input.value, this._lang);
                if (Number.isFinite(n)) edit(i, ruleOf(side, n, r.colour));
                else input.value = String(limitOf(r));
              }}
            />
          </label>
          <label class="field" style=${CELL}>
            <span class="lbl">${this._t('editor.colour')}</span>
            <select .value=${live(r.colour)} @change=${(e: Event) => edit(i, ruleOf(side, limitOf(r), (e.target as HTMLSelectElement).value as ThresholdColour))}>
              ${COLOURS.map(([c, key]) => html`<option value=${c} ?selected=${r.colour === c}>${this._t(key)}</option>`)}
            </select>
          </label>
          <button data-remove type="button" style=${REMOVE} aria-label=${this._t('editor.removeRuleN', { n: i + 1 })} @click=${() => remove(i)}>
            ${svg`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${ICONS.close}></path></svg>`}
          </button>
        </div>`;
      })}
      <div class="seg"><button data-add-rule type="button" @click=${add}>${this._t('editor.addRule')}</button></div>
      <span class="hint">${this._t('editor.thresholdsHint')}</span>
    </div>`;
  }
}
