import { LitElement, html, nothing, svg, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { editorStyles, helpLink, ICONS, lookFields, segField, type HomeAssistant, type LookValues } from '@decibel95/liquid-core';
import { DOCS_URL, type CardKey } from '../const';
import { withLook, type LookConfig, type RawConfig } from '../config';
import { domainOf } from '../cards/room/members';
import { ROOM_DOMAINS } from '../cards/room/config';
import { hoursToShow } from '../cards/sensor/config';
import { displayedNumber, isSensorEntity, type SensorHass, type Threshold, type ThresholdColour } from '../sensors';
import { t } from '../i18n';
import type { TapAction } from '../cards/tile/config';

/**
 * The entity domains the editor pickers offer (D-20), in picker order: the room's four, then sensors and binary
 * sensors. `RoomDomain` stays the room's four.
 */
export const ENTITY_DOMAINS = [...ROOM_DOMAINS, 'sensor', 'binary_sensor'] as const;
export type EntityDomain = (typeof ENTITY_DOMAINS)[number];

/** The picker domain of an entity id, or undefined for any other entity. */
export function entityDomainOf(id: unknown): EntityDomain | undefined {
  const room = domainOf(id);
  if (room) return room;
  if (!isSensorEntity(id)) return undefined;
  return id.startsWith('binary_sensor.') ? 'binary_sensor' : 'sensor';
}

const SENSOR_DOMAINS: readonly EntityDomain[] = ['sensor', 'binary_sensor'];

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

const TAP_LABELS: Record<TapAction, string> = {
  sheet: 'editor.tapCard',
  'more-info': 'editor.tapMoreInfo',
  none: 'editor.tapNothing',
};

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
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: this._prune(next) },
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
  private _dropForeign(raw: RawConfig, oldEntity: string): RawConfig {
    const was = isSensorEntity(oldEntity);
    const now = isSensorEntity(raw.entity);
    if (was === now) return raw;
    const drop = now ? ['write_hold', 'controls'] : ['thresholds', 'hours_to_show'];
    return Object.fromEntries(Object.entries(raw).filter(([k]) => !drop.includes(k)));
  }

  /**
   * The entity picker: a native select over the entities of `domains` (lights only by default), as the Liquid Climate
   * entity field. A new entity is saved through the card's own normalizer, so the options of the old entity's domain
   * that are defaults there (a light tile's effects switch) are not carried over as explicit values to a fan.
   */
  protected _entity(entity: string, domains: readonly EntityDomain[] = ['light']): TemplateResult {
    const ids = this._ids(domains);
    const placeholder = domains.every((d) => SENSOR_DOMAINS.includes(d))
      ? 'editor.chooseSensor'
      : domains.length > 1 || domains[0] !== 'light'
        ? 'editor.chooseEntity'
        : 'editor.chooseLight';
    return html`<label class="field">
      <span class="lbl">${this._t('editor.entity')}</span>
      <select
        @change=${(e: Event) => {
          const id = (e.target as HTMLSelectElement).value;
          this._fire((c) => this._normalize(this._dropForeign({ ...this._prune(c), entity: id }, c.entity)));
        }}
      >
        ${ids.includes(entity) ? nothing : html`<option value="" disabled selected>${entity || this._t(placeholder)}</option>`}
        ${ids.map((id) => html`<option value=${id} ?selected=${id === entity}>${this._friendly(id)} (${id})</option>`)}
      </select>
    </label>`;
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

  /** What a tap does, in the card's own order (its default first). */
  protected _tap(labelKey: string, order: readonly TapAction[], value: TapAction): TemplateResult {
    return this._seg<TapAction>(
      this._t(labelKey),
      value,
      order.map((v) => [v, this._t(TAP_LABELS[v])] as const),
      (tap_action) => this._fire({ tap_action } as RawConfig as Partial<C>),
      this._help('tap-action', labelKey),
    );
  }

  /** How long a sent value is shown while HA has not reported it back (Liquid Climate's choices). */
  protected _hold(value: number): TemplateResult {
    return this._seg<string>(
      this._t('editor.writeHold'),
      String(value),
      ['10', '30', '60'].map((n) => [n, this._t('editor.seconds', { n })] as const),
      (v) => this._fire({ write_hold: Number(v) } as RawConfig as Partial<C>),
      this._help('write-hold', 'editor.writeHold'),
    );
  }

  /** The core look section, without tint (Liquid Home has no look.tint). */
  protected _look(look: LookConfig | undefined): TemplateResult {
    return lookFields(withLook(look) as LookValues, this._t, (patch) =>
      this._fire((c) => ({
        ...c,
        look: { ...withLook(c.look as LookConfig | undefined), ...patch },
      })),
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
        .value=${live(shown)}
        placeholder=${String(hoursToShow(undefined))}
        @change=${(e: Event) => {
          const raw = (e.target as HTMLInputElement).value.trim();
          const n = typedNumber(raw, this._lang);
          if (raw && !Number.isFinite(n)) {
            this.requestUpdate();
            return;
          }
          this._fire({ hours_to_show: raw ? hoursToShow(n) : undefined } as RawConfig as Partial<C>);
          // A clamped or rounded value equal to the saved one changes no state: show it anyway.
          this.requestUpdate();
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
              .value=${live(String(limitOf(r)))}
              @change=${(e: Event) => {
                const n = typedNumber((e.target as HTMLInputElement).value, this._lang);
                if (Number.isFinite(n)) edit(i, ruleOf(side, n, r.colour));
                else this.requestUpdate();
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
