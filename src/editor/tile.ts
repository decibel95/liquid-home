import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { iconFor, normalizeAction, type ActionName } from '@decibel95/liquid-core';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import {
  defaultTap,
  domainOf,
  hasSheetCard,
  normalizeConfig,
  pruneConfig,
  tileControls,
  tileSize,
  type IconType,
  type InfoValue,
  type NormalizedTileConfig,
  type TileControls,
  type TileSize,
  TILE_ACTION_KEYS,
} from '../cards/tile/config';
import { tileDomain, type TileDomain } from '../cards/tile/text';
import { LiquidHomeActionEditor, type ActionSpec } from './actions';
import { ENTITY_DOMAINS } from './base';

/** The domains whose tile has a control of its own (P5-CHO-9), with the controls each offers (a fan has no slider). */
const CONTROLS: Partial<Record<TileDomain, readonly TileControls[]>> = {
  light: ['slider', 'steps', 'none'],
  cover: ['slider', 'steps', 'none'],
  fan: ['steps', 'none'],
  media: ['slider', 'steps', 'none'],
};

/** The 0.5 domains: their write hold passes on to the card in the sheet. */
const WRITERS: readonly TileDomain[] = ['light', 'cover', 'fan', 'media'];

/** Built-in icon taps (0.5 writers, the lock rule): an unset `icon_tap_action` is "Default", not an action. */
const BUILTIN_ICON: readonly TileDomain[] = ['light', 'cover', 'fan', 'media', 'lock'];

const CONTROL_LABELS: Record<TileControls, string> = { slider: 'editor.controlsSlider', steps: 'editor.controlsSteps', none: 'editor.controlsNone' };
const SIZE_LABELS: Record<TileSize, string> = { compact: 'editor.sizeCompact', default: 'editor.sizeDefault' };
const ICON_TYPE_LABELS: Record<IconType, string> = { icon: 'editor.iconTypeIcon', 'entity-picture': 'editor.iconTypePicture', none: 'editor.iconTypeNone' };
const INFO_LABELS: Record<InfoValue, string> = {
  name: 'editor.infoName',
  state: 'editor.infoState',
  'last-changed': 'editor.infoLastChanged',
  'last-updated': 'editor.infoLastUpdated',
  none: 'editor.infoNone',
  title: 'editor.title',
  artist: 'editor.infoArtist',
};

/** The editor's own kind of an entity: the tile domain, with binary sensors apart from sensors (their options differ). */
const kindOf = (id: unknown): string | undefined => (typeof id === 'string' && id.startsWith('binary_sensor.') ? 'binary_sensor' : tileDomain(id));

/** The kinds a new tile is written compact for (D-9, P5-CHO-4); lock and alarm are compact without an option (GD17). */
const COMPACT_KINDS = ['toggle', 'binary_sensor'];

/**
 * Tile editor (plan 2.11, P5-CHO-35): entity and name; Size (not for lock and alarm, GD17), Controls (the domains with
 * a control of their own), Icon, Icon type, Show sparkline (sensors), Primary and Secondary info (Title and Artist for
 * a media player); the card options it passes on (write hold, or hours to show and thresholds for a sensor); the Tap,
 * Icon tap, Hold and Double tap action editors; the look. Icon hold and icon double tap are YAML-only (kept as written).
 * `controls` is written as the tile's own string; a 0.5 `controls` map (the sheet card's options) is left as it is
 * until Controls is changed here, which replaces it (never both, H1).
 */
export class LiquidHomeTileEditor extends LiquidHomeActionEditor<NormalizedTileConfig> {
  protected readonly _card: CardKey = 'tile';

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedTileConfig) {
    return pruneConfig(c);
  }

  /**
   * RE-8: a new entity of another kind drops the options of the old one (controls, write hold, sensor options, the
   * media info values, a toggle action where the new domain cannot toggle, the icon tap of a sensor). Size: compact
   * is written for the P5-CHO-4 list (D-9), lock and alarm drop it (GD17), every other domain keeps the user's size.
   */
  protected override _dropForeign(raw: RawConfig, oldEntity: string): RawConfig {
    const was = kindOf(oldEntity);
    const now = kindOf(raw.entity);
    if (was === now) return raw;
    const out: RawConfig = { ...raw };
    const domain = tileDomain(raw.entity);
    delete out.controls;
    if (domain === 'lock' || domain === 'alarm') delete out.size;
    if (!domain || !WRITERS.includes(domain)) delete out.write_hold;
    if (now !== 'sensor') for (const k of ['thresholds', 'hours_to_show', 'show_sparkline']) delete out[k];
    if (domain !== 'media') for (const k of ['primary_info', 'secondary_info']) if (out[k] === 'title' || out[k] === 'artist') delete out[k];
    if (now && COMPACT_KINDS.includes(now)) out.size = 'compact';
    // A sensor has no icon tap in the editor (it forwards to the body); sensors and alarm panels are never toggled.
    if (domain === 'sensor') delete out.icon_tap_action;
    if (domain === 'sensor' || domain === 'alarm') for (const k of TILE_ACTION_KEYS) if (normalizeAction(out[k])?.action === 'toggle') delete out[k];
    return out;
  }

  /** A labelled native select (the core field look); `pick` gets the chosen value. */
  private _select<V extends string>(labelKey: string, help: string, value: V, options: readonly (readonly [V, string])[], pick: (v: V) => void): TemplateResult {
    const label = this._t(labelKey);
    return html`<div class="field">
      <div class="lblrow"><span class="lbl">${label}</span>${this._help(help, labelKey)}</div>
      <select aria-label=${label} .value=${live(value)} @change=${(e: Event) => pick((e.target as HTMLSelectElement).value as V)}>
        ${options.map(([v, l]) => html`<option value=${v} ?selected=${v === value}>${l}</option>`)}
      </select>
    </div>`;
  }

  /** Icon: a Liquid key or an mdi: name of the table; an unknown one says the default is used (P5-CHO-12 A). */
  private _icon(cfg: NormalizedTileConfig): TemplateResult {
    const label = this._t('editor.icon');
    const unknown = !!cfg.icon && iconFor(cfg.icon) === undefined;
    return html`<div class="field">
      <div class="lblrow"><span class="lbl" id="icon-label">${label}</span>${this._help('icon', 'editor.icon')}</div>
      <input
        type="text"
        aria-labelledby="icon-label"
        aria-describedby="icon-hint"
        autocomplete="off"
        spellcheck="false"
        .value=${live(cfg.icon ?? '')}
        placeholder="mdi:lightbulb"
        @change=${(e: Event) => this._fire({ icon: (e.target as HTMLInputElement).value.trim() || undefined })}
      />
      <span class="hint" id="icon-hint" role=${unknown ? 'status' : nothing}>${unknown ? this._t('editor.iconUnknown') : this._t('editor.iconHint')}</span>
    </div>`;
  }

  private _info(cfg: NormalizedTileConfig, key: 'primary_info' | 'secondary_info', media: boolean): TemplateResult {
    const values: InfoValue[] = ['name', 'state', 'last-changed', 'last-updated', 'none', ...(media ? (['title', 'artist'] as const) : [])];
    const value = cfg[key] ?? 'default';
    return this._select<InfoValue | 'default'>(
      key === 'primary_info' ? 'editor.primaryInfo' : 'editor.secondaryInfo',
      key === 'primary_info' ? 'primary-info' : 'secondary-info',
      value,
      [['default', this._t('editor.default')], ...values.map((v) => [v, this._t(INFO_LABELS[v])] as const)],
      (v) => this._fire({ [key]: v === 'default' ? undefined : v }),
    );
  }

  /** The four action editors of the tile (plan 2.11): Tap, Icon tap (not on a sensor, nor without an icon), Hold, Double tap. */
  private _actions(cfg: NormalizedTileConfig): unknown[] {
    const domain = domainOf(cfg);
    const toggles = domain !== 'sensor' && domain !== 'alarm';
    const options = (sheet: boolean): ActionName[] =>
      [sheet ? 'sheet' : undefined, 'more-info', toggles ? 'toggle' : undefined, 'navigate', 'url', 'perform-action', 'none'].filter((a): a is ActionName => a !== undefined);
    const sheet = hasSheetCard(domain);
    const iconFallback: ActionSpec['fallback'] = BUILTIN_ICON.includes(domain) ? 'default' : domain === 'toggle' ? 'toggle' : domain === 'alarm' ? 'sheet' : 'none';
    const specs: ActionSpec[] = [
      { key: 'tap_action', label: 'editor.tap', help: 'tap-action', options: options(sheet) as ActionSpec['options'], fallback: defaultTap(domain) },
      ...(domain === 'sensor' || cfg.icon_type === 'none'
        ? []
        : [{ key: 'icon_tap_action', label: 'editor.iconTap', help: 'icon-tap-action', options: options(sheet), fallback: iconFallback } as ActionSpec]),
      { key: 'hold_action', label: 'editor.hold', help: 'hold-action', options: options(sheet) as ActionSpec['options'], fallback: 'none' },
      { key: 'double_tap_action', label: 'editor.doubleTap', help: 'double-tap-action', options: options(sheet) as ActionSpec['options'], fallback: 'none' },
    ];
    return specs.map((s) => this._actionField(s));
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html``;
    const domain = domainOf(cfg);
    const controls = cfg.entity ? CONTROLS[domain] : undefined;
    const sensor = cfg.entity.startsWith('sensor.');
    return html`<div class="body">
      ${this._head('entity', 'editor.tabSetup')} ${this._entity(cfg.entity, ENTITY_DOMAINS)} ${this._name(cfg.name, cfg.entity)}
      ${domain === 'lock' || domain === 'alarm'
        ? nothing
        : this._select<TileSize>(
            'editor.size',
            'size',
            tileSize(cfg),
            (['compact', 'default'] as const).map((v) => [v, this._t(SIZE_LABELS[v])] as const),
            (size) => this._fire({ size }),
          )}
      ${controls
        ? this._select<TileControls>(
            'editor.controlsOption',
            'controls',
            tileControls(cfg),
            controls.map((v) => [v, this._t(CONTROL_LABELS[v])] as const),
            // The tile's own control as a string; it replaces a 0.5 controls map (never both).
            (v) => this._fire({ controls: v }),
          )
        : nothing}
      ${this._icon(cfg)}
      ${this._select<IconType>(
        'editor.iconType',
        'icon-type',
        cfg.icon_type ?? 'icon',
        (['icon', 'entity-picture', 'none'] as const).map((v) => [v, this._t(ICON_TYPE_LABELS[v])] as const),
        (v) => this._fire({ icon_type: v === 'icon' ? undefined : v }),
      )}
      ${sensor
        ? this._select<'auto' | 'on' | 'off'>(
            'editor.showSparkline',
            'show-sparkline',
            cfg.show_sparkline === undefined ? 'auto' : cfg.show_sparkline ? 'on' : 'off',
            [
              ['auto', this._t('editor.sparklineAuto')],
              ['on', this._t('editor.sparklineOn')],
              ['off', this._t('editor.sparklineOff')],
            ],
            (v) => this._fire({ show_sparkline: v === 'auto' ? undefined : v === 'on' }),
          )
        : nothing}
      ${this._info(cfg, 'primary_info', domain === 'media')} ${this._info(cfg, 'secondary_info', domain === 'media')}
      ${sensor ? [this._hours(cfg.hours_to_show), this._thresholds(cfg.thresholds, cfg.entity)] : WRITERS.includes(domain) ? this._hold(cfg.write_hold) : nothing}
      <div class="lblrow"><span class="lbl">${this._t('editor.actions')}</span></div>
      ${this._actions(cfg)}
      <span class="hint">${this._t('editor.actionsYamlHint')}</span>
      ${this._head('look', 'editor.tabLook')} ${this._look(cfg.look)}
      <span class="hint">${this._t('editor.tileHint')}</span>
    </div>`;
  }
}
