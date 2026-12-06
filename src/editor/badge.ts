import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { normalizeAction, type ActionName } from '@decibel95/liquid-core';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { badgeShow, normalizeConfig, pruneConfig, type NormalizedBadgeConfig } from '../cards/badge/config';
import { tileDomain } from '../cards/tile/text';
import { hasSheetCard } from '../cards/tile/config';
import { isSelectEntity } from '../selects';
import { LiquidHomeActionEditor, type ActionSpec } from './actions';

/** The badge domains that are never toggled (as the tile editor); an entity of no tile domain (a person, a vacuum) has no Toggle either. */
const NO_TOGGLE = ['sensor', 'alarm', 'number', 'select'];

/** The `color` value the "Neutral tint when active" row writes (P6-CHO-7 A). */
const NEUTRAL = 'primary';

/**
 * P6-CHO-2 A: `icon_only: true` written as the show keys it stands for, in its place (`show_name: false`,
 * `show_state: false`, an explicit show key kept as it is); the alias goes.
 */
function dropIconOnly<C extends RawConfig>(c: C): C {
  if (c.icon_only !== true) return c;
  return Object.fromEntries(
    Object.entries(c).flatMap(([k, v]): [string, unknown][] =>
      k !== 'icon_only' ? [[k, v]] : [...(c.show_name === undefined ? [['show_name', false] as [string, unknown]] : []), ...(c.show_state === undefined ? [['show_state', false] as [string, unknown]] : [])],
    ),
  ) as C;
}

/**
 * Badge editor, one body of about twelve rows (P6-CHO-8 A): entity (every domain, the generic badge), name, icon (the
 * icon picker, P6-CHO-20 A), the four show switches (P6-CHO-6 A; Show entity picture disabled while the icon is off),
 * the colour select (P6-CHO-7 A), thresholds for a sensor, the Tap, Hold and Double tap action blocks (core, D-9) and
 * the look. `icon_only` is read as an alias; the first write of any field writes the show keys instead and drops it
 * (P6-CHO-2 A); nothing is written on open.
 */
export class LiquidHomeBadgeEditor extends LiquidHomeActionEditor<NormalizedBadgeConfig> {
  protected readonly _card: CardKey = 'badge';

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedBadgeConfig) {
    return pruneConfig(c);
  }

  /**
   * Every write first turns a deprecated `icon_only: true` into the show keys (P6-CHO-2 A), then applies the edit. A
   * write that changes nothing sends nothing (base) and keeps `icon_only` as HA gave it.
   */
  protected override _fire(patch: Partial<NormalizedBadgeConfig> | ((c: NormalizedBadgeConfig) => NormalizedBadgeConfig)): void {
    if (!this._config) return;
    const before = this._config;
    const rewritten = dropIconOnly(before);
    this._config = rewritten;
    super._fire(patch);
    if (this._config === rewritten) this._config = before;
  }

  /** An entity that is never toggled drops a toggle action of the old one; a choice action stays only on a select. */
  protected override _dropForeign(raw: RawConfig, oldEntity: string): RawConfig {
    const out = super._dropForeign(raw, oldEntity);
    const domain = tileDomain(out.entity);
    const next: RawConfig = { ...out };
    for (const k of ['tap_action', 'hold_action', 'double_tap_action']) {
      const a = normalizeAction(next[k])?.action;
      if ((a === 'toggle' && (!domain || NO_TOGGLE.includes(domain))) || (a === 'choice' && !isSelectEntity(next.entity))) delete next[k];
    }
    return next;
  }

  /** A new entity through the badge's normalizer, so the old entity's defaults are not carried over. */
  private _pickEntity(id: string | undefined): void {
    // Clearing the field writes nothing: a card always has an entity (as the card editors' _entity).
    if (!id) return void this.requestUpdate();
    this._fire((c) => this._normalize(this._dropForeign({ ...this._prune(c), entity: id }, c.entity)));
  }

  /**
   * The Tap, Hold and Double tap blocks (D-29): `choice` only for a select or input_select, whose tap falls back to it;
   * every other badge taps into more-info (never a toggle by default); hold and double tap fall back to none.
   */
  private _actions(cfg: NormalizedBadgeConfig): TemplateResult[] {
    const domain = tileDomain(cfg.entity);
    const select = isSelectEntity(cfg.entity);
    const options = [
      select ? 'choice' : undefined,
      'more-info',
      domain && hasSheetCard(domain) ? 'sheet' : undefined,
      domain && !NO_TOGGLE.includes(domain) ? 'toggle' : undefined,
      'navigate',
      'url',
      'perform-action',
      'none',
    ].filter((a): a is Exclude<ActionName, 'call-service'> => a !== undefined);
    const specs: ActionSpec[] = [
      { key: 'tap_action', docs: 'tap-action', options, fallback: select ? 'choice' : 'more-info' },
      { key: 'hold_action', docs: 'hold-action', options, fallback: 'none' },
      { key: 'double_tap_action', docs: 'double-tap-action', options, fallback: 'none' },
    ];
    return specs.map((s) => this._actionField(s));
  }

  /** The four show switches (P6-CHO-6 A): a value equal to its default is not written; Show entity picture needs the icon. */
  private _show(cfg: NormalizedBadgeConfig): unknown[] {
    const show = badgeShow(cfg);
    const flip = (key: 'show_name' | 'show_state' | 'show_icon', part: 'name' | 'state' | 'icon') =>
      this._fire((c) => ({ ...c, [key]: badgeShow(c)[part] ? false : undefined }));
    return [
      this._switch(this._t('editor.showName'), show.name, () => flip('show_name', 'name')),
      this._switch(this._t('editor.showState'), show.state, () => flip('show_state', 'state')),
      this._switch(this._t('editor.showIcon'), show.icon, () => flip('show_icon', 'icon')),
      this._switch(
        this._t('editor.showEntityPicture'),
        show.icon && show.picture,
        () => this._fire((c) => ({ ...c, show_entity_picture: badgeShow(c).picture ? undefined : true })),
        undefined,
        !show.icon,
      ),
      cfg.icon_only === true ? html`<span class="hint">${this._t('editor.iconOnlyDeprecated')}</span>` : nothing,
    ];
  }

  /**
   * Colour (P6-CHO-7 A): Automatic writes nothing, "Neutral tint when active" writes `primary`; any other value from a
   * pasted config is one more row, kept as written (`state` reads as Automatic, everything else as the neutral tint).
   */
  private _colour(cfg: NormalizedBadgeConfig): TemplateResult {
    const label = this._t('editor.colour');
    const value = cfg.color ?? '';
    const rows: (readonly [string, string])[] = [
      ['', this._t('editor.colorAutomatic')],
      [NEUTRAL, this._t('editor.colorNeutral')],
    ];
    if (value && value !== NEUTRAL) rows.push([value, `${value} (${this._t(value === 'state' ? 'editor.colorAutomatic' : 'editor.colorNeutral')})`]);
    return html`<div class="field">
      <div class="lblrow"><span class="lbl">${label}</span>${this._help('color', 'editor.colour')}</div>
      <select data-colour aria-label=${label} @change=${(e: Event) => this._fire({ color: (e.target as HTMLSelectElement).value || undefined })}>
        ${rows.map(([v, l]) => html`<option value=${v} ?selected=${v === value}>${l}</option>`)}
      </select>
      <span class="hint">${this._t('editor.colorHint')}</span>
    </div>`;
  }

  /** The colour select's value is set after its options exist (a pasted colour is a row added in the same render). */
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const select = this.renderRoot.querySelector<HTMLSelectElement>('select[data-colour]');
    if (select && this._config) select.value = this._config.color ?? '';
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html``;
    return html`<div class="body">
      ${this._head('entity', 'editor.tabSetup')}
      ${this._picker('entity', cfg.entity || undefined, {
        label: this._t('editor.entity'),
        // Every domain: the generic badge (plan 2.4).
        domains: [],
        placeholder: this._t('editor.chooseAnyEntity'),
        onChange: (id) => this._pickEntity(id),
      })}
      ${this._name(cfg.name, cfg.entity)}
      ${this._picker('icon', cfg.icon, {
        label: this._t('editor.icon'),
        placeholder: this._t('editor.iconHint'),
        onChange: (icon) => this._fire({ icon: icon?.trim() || undefined }),
      })}
      ${this._show(cfg)} ${this._colour(cfg)} ${cfg.entity.startsWith('sensor.') ? this._thresholds(cfg.thresholds, cfg.entity) : nothing}
      <div class="lblrow"><span class="lbl">${this._t('editor.actions')}</span></div>
      ${this._actions(cfg)} ${this._head('look', 'editor.tabLook')} ${this._look(cfg.look)}
    </div>`;
  }
}
