import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { isHugeRange, modeChips, normalizeAction, numberRange, type ActionName } from '@decibel95/liquid-core';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import {
  defaultHold,
  defaultTap,
  domainOf,
  hasSheetCard,
  normalizeConfig,
  pruneConfig,
  tileControls,
  TILE_CONTROLS,
  tileSize,
  type IconType,
  type InfoValue,
  type NormalizedTileConfig,
  type SheetControls,
  type TileControls,
  type TileSize,
  TILE_ACTION_KEYS,
} from '../cards/tile/config';
import { tileDomain, type TileDomain } from '../cards/tile/text';
import { LIGHT_MODES, lightView, modesFor, type LightMode } from '../lights';
import { fanView } from '../fans';
import { mediaView } from '../media';
import { ALARM_MODES, alarmModes, type AlarmMode } from '../alarms';
import { LiquidHomeActionEditor, type ActionSpec } from './actions';
import { ENTITY_DOMAINS } from './base';

/**
 * The tile's own row control per domain (P5-CHO-9; number from H2, P6-CHO-9), in the board's order. A fan has no
 * slider; a number over a huge range loses it too (GD7-5). A select has none (its row is the choice chip).
 */
const ROW_CONTROLS: Partial<Record<TileDomain, readonly TileControls[]>> = {
  light: ['steps', 'slider', 'none'],
  cover: ['steps', 'slider', 'none'],
  fan: ['steps', 'none'],
  media: ['steps', 'slider', 'none'],
  number: ['steps', 'slider', 'none'],
};

/** The domains whose opened card has options the tile can set: the Controls tab (P6-CHO-21 A). */
const CARD_OPTION_DOMAINS: readonly TileDomain[] = ['light', 'fan', 'media', 'alarm'];

/** The 0.5 domains: their write hold passes on to the card in the sheet. Number and select have none in 0.7. */
const WRITERS: readonly TileDomain[] = ['light', 'cover', 'fan', 'media'];

/** Built-in icon taps (0.5 writers, the lock rule): an unset `icon_tap_action` is "Default", not an action. */
const BUILTIN_ICON: readonly TileDomain[] = ['light', 'cover', 'fan', 'media', 'lock'];

/** The domains that are never toggled: no Toggle in their action selects, and a toggle action goes on an entity change. */
const NO_TOGGLE: readonly TileDomain[] = ['sensor', 'alarm', 'number', 'select'];

/** The entity domains a tile takes (D-20 plus number, input_number, select and input_select, plan 2.4). */
export const TILE_ENTITY_DOMAINS: readonly string[] = [...new Set<string>([...ENTITY_DOMAINS, 'number', 'input_number', 'select', 'input_select'])];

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
/** The alarm card's own mode words (as the alarm card editor), in HA's order. */
const ALARM_LABELS: Record<AlarmMode, string> = {
  armed_home: 'alarm.modeHome',
  armed_away: 'alarm.modeAway',
  armed_night: 'alarm.modeNight',
  armed_vacation: 'alarm.modeVacation',
  armed_custom_bypass: 'alarm.modeCustom',
};

/** The five tabs (P6-CHO-21 A): label key and the docs slug of the tab row's help link. */
type Tab = 'setup' | 'display' | 'controls' | 'actions' | 'look';
const TABS: Record<Tab, readonly [string, string]> = {
  setup: ['editor.tabSetup', 'entity'],
  display: ['editor.tabDisplay', 'primary-info'],
  controls: ['editor.tabControls', 'card-controls'],
  actions: ['editor.actions', 'tap-action'],
  look: ['editor.tabLook', 'look'],
};

/** The editor's own kind of an entity: the tile domain, with binary sensors apart from sensors (their options differ). */
const kindOf = (id: unknown): string | undefined => (typeof id === 'string' && id.startsWith('binary_sensor.') ? 'binary_sensor' : tileDomain(id));

/** The kinds a new tile is written compact for (D-9, P5-CHO-4); lock and alarm are compact without an option (GD17). */
const COMPACT_KINDS = ['toggle', 'binary_sensor'];

const isMap = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The opened card's options as the editor reads them: `card_controls`, else a legacy object `controls` (P6-CHO-22 A). */
const cardMap = (c: { card_controls?: unknown; controls?: unknown }): SheetControls =>
  (isMap(c.card_controls) ? c.card_controls : isMap(c.controls) ? c.controls : {}) as SheetControls;

/**
 * P6-CHO-22 A: an object `controls` (the 0.5 card map) renamed to `card_controls` in its place (a byte-stable key
 * order); when `card_controls` is there already it wins and the object goes.
 */
function moveControls<C extends RawConfig>(c: C): C {
  if (!isMap(c.controls)) return c;
  const has = isMap(c.card_controls);
  return Object.fromEntries(Object.entries(c).flatMap(([k, v]) => (k !== 'controls' ? [[k, v]] : has ? [] : [['card_controls', v]]))) as C;
}

/**
 * Tile editor (P6-CHO-21 A): five tabs, as the big card editors.
 * - Setup: entity (the tile's domains), name, icon (the icon picker, P6-CHO-20 A), icon type, size (not for lock and
 *   alarm, GD17).
 * - Display: primary and secondary info, the Row control (the tile's own `controls` string; the slider hidden over a
 *   huge number range, GD7-5), and for a sensor the sparkline, hours to show and thresholds.
 * - Controls (light, fan, media player and alarm panel only): the opened card's options, written to `card_controls`
 *   (light modes and effects, fan presets, media sources and sound modes); an alarm panel's modes are the top-level
 *   `modes`. A legacy object `controls` is moved to `card_controls` on the first write of any tab, before that edit,
 *   with the "Moved from controls" line (P6-CHO-22 A); nothing is written on open.
 * - Actions: the six action blocks (core, D-9); they stay mounted while another tab is open, so a data draft survives a
 *   tab switch (GD7-16).
 * - Look: the core look section and, for the 0.5 writers, the write hold.
 */
export class LiquidHomeTileEditor extends LiquidHomeActionEditor<NormalizedTileConfig> {
  protected readonly _card: CardKey = 'tile';
  @state() private _tab: Tab = 'setup';
  /**
   * The config HA set holds an object `controls` and no `card_controls`: the first write moves it and says so. With
   * both keys the object is dropped on that write (card_controls wins) and no "Moved" line shows (RH7b).
   */
  private _legacy = false;
  /** The move happened in this editor: the "Moved from controls" line stays under the tabs. */
  @state() private _moved = false;

  override setConfig(raw: RawConfig): void {
    this._legacy = isMap(raw?.controls) && !isMap(raw?.card_controls);
    super.setConfig(raw);
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedTileConfig) {
    return pruneConfig(c);
  }

  /**
   * Every write of any tab first moves an object `controls` to `card_controls` (P6-CHO-22 A), then applies the edit. A
   * write that changes nothing sends nothing (base) and leaves the config as HA gave it, unmoved.
   */
  protected override _fire(patch: Partial<NormalizedTileConfig> | ((c: NormalizedTileConfig) => NormalizedTileConfig)): void {
    if (!this._config) return;
    const before = this._config;
    const moved = moveControls(before);
    this._config = moved;
    super._fire(patch);
    if (this._config === moved) {
      this._config = before;
      return;
    }
    if (this._legacy) {
      this._legacy = false;
      this._moved = true;
    }
  }

  /**
   * RE-8: a new entity of another kind drops the options of the old one (row control, card options, write hold, sensor
   * options, the media info values, a toggle or choice action where the new domain has none, the icon actions of a
   * sensor). Size: compact is written for the P5-CHO-4 list (D-9), lock and alarm drop it (GD17), every other domain
   * keeps the user's size.
   */
  protected override _dropForeign(raw: RawConfig, oldEntity: string): RawConfig {
    const was = kindOf(oldEntity);
    const now = kindOf(raw.entity);
    // The modes are the old panel's supported list: any other entity id drops them, also alarm to alarm.
    if (was === now) {
      if (raw.entity === oldEntity || raw.modes === undefined) return raw;
      const { modes: _modes, ...rest } = raw;
      return rest;
    }
    const out: RawConfig = { ...raw };
    const domain = tileDomain(raw.entity);
    delete out.controls;
    delete out.card_controls;
    if (domain === 'lock' || domain === 'alarm') delete out.size;
    if (!domain || !WRITERS.includes(domain)) delete out.write_hold;
    if (domain !== 'alarm') delete out.modes;
    if (now !== 'sensor') for (const k of ['thresholds', 'hours_to_show', 'show_sparkline']) delete out[k];
    if (domain !== 'media') for (const k of ['primary_info', 'secondary_info']) if (out[k] === 'title' || out[k] === 'artist') delete out[k];
    if (now && COMPACT_KINDS.includes(now)) out.size = 'compact';
    // A sensor has no icon actions in the editor (they forward to the body).
    if (domain === 'sensor') for (const k of ['icon_tap_action', 'icon_hold_action', 'icon_double_tap_action']) delete out[k];
    for (const k of TILE_ACTION_KEYS) {
      const a = normalizeAction(out[k])?.action;
      if ((a === 'toggle' && (!domain || NO_TOGGLE.includes(domain))) || (a === 'choice' && domain !== 'select')) delete out[k];
    }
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

  /** A new entity through the card's own normalizer, so the old domain's defaults are not carried over (RE-8). */
  private _pickEntity(id: string | undefined): void {
    // Clearing the field writes nothing: a card always has an entity (as the card editors' _entity).
    if (!id) return void this.requestUpdate();
    this._fire((c) => this._normalize(this._dropForeign({ ...this._prune(c), entity: id }, c.entity)));
  }

  /** Setup: entity, name, icon, icon type and size. */
  private _setup(cfg: NormalizedTileConfig, domain: TileDomain): unknown[] {
    return [
      this._picker('entity', cfg.entity || undefined, {
        label: this._t('editor.entity'),
        domains: TILE_ENTITY_DOMAINS,
        placeholder: this._t('editor.chooseEntity'),
        onChange: (id) => this._pickEntity(id),
      }),
      this._name(cfg.name, cfg.entity),
      this._picker('icon', cfg.icon, {
        label: this._t('editor.icon'),
        placeholder: this._t('editor.iconHint'),
        onChange: (icon) => this._fire({ icon: icon?.trim() || undefined }),
      }),
      this._select<IconType>(
        'editor.iconType',
        'icon-type',
        cfg.icon_type ?? 'icon',
        (['icon', 'entity-picture', 'none'] as const).map((v) => [v, this._t(ICON_TYPE_LABELS[v])] as const),
        (v) => this._fire({ icon_type: v === 'icon' ? undefined : v }),
      ),
      domain === 'lock' || domain === 'alarm'
        ? nothing
        : this._seg<TileSize>(
            this._t('editor.size'),
            tileSize(cfg),
            (['compact', 'default'] as const).map((v) => [v, this._t(SIZE_LABELS[v])] as const),
            (size) => this._fire({ size }),
            this._help('size', 'editor.size'),
          ),
    ];
  }

  /** What the tile draws: a number takes the number model's control (steps by default at every size, steps for a huge range). */
  private _shownControl(cfg: NormalizedTileConfig, domain: TileDomain, huge: boolean): TileControls {
    if (domain !== 'number') return tileControls(cfg);
    const c = TILE_CONTROLS.includes(cfg.controls as TileControls) ? (cfg.controls as TileControls) : 'steps';
    return huge && c === 'slider' ? 'steps' : c;
  }

  /** The Row control (the tile's own `controls` string, P6-CHO-22 A); a number over a huge range offers no slider (GD7-5). */
  private _rowControl(cfg: NormalizedTileConfig, domain: TileDomain): TemplateResult | typeof nothing {
    const offered = ROW_CONTROLS[domain];
    if (!cfg.entity || !offered) return nothing;
    const s = this.hass?.states[cfg.entity];
    const huge = domain === 'number' && !!s && isHugeRange(numberRange(s));
    const options = huge ? offered.filter((c) => c !== 'slider') : offered;
    const label = this._t('editor.rowControl');
    return html`<div class="field">
      ${this._seg<TileControls>(
        label,
        this._shownControl(cfg, domain, huge),
        options.map((v) => [v, this._t(CONTROL_LABELS[v])] as const),
        // A string replaces only the row; the card options sit in card_controls (moved there first by _fire).
        (v) => this._fire({ controls: v }),
        this._help('controls', 'editor.rowControl'),
      )}
      ${huge ? html`<span class="hint">${this._t('editor.rowControlHuge')}</span>` : nothing}
    </div>`;
  }

  /** Display: the info lines, the Row control, and for a sensor the sparkline, hours to show and thresholds. */
  private _display(cfg: NormalizedTileConfig, domain: TileDomain): unknown[] {
    const sensor = cfg.entity.startsWith('sensor.');
    return [
      this._info(cfg, 'primary_info', domain === 'media'),
      this._info(cfg, 'secondary_info', domain === 'media'),
      this._rowControl(cfg, domain),
      sensor
        ? [
            this._select<'auto' | 'on' | 'off'>(
              'editor.showSparkline',
              'show-sparkline',
              cfg.show_sparkline === undefined ? 'auto' : cfg.show_sparkline ? 'on' : 'off',
              [
                ['auto', this._t('editor.sparklineAuto')],
                ['on', this._t('editor.sparklineOn')],
                ['off', this._t('editor.sparklineOff')],
              ],
              (v) => this._fire({ show_sparkline: v === 'auto' ? undefined : v === 'on' }),
            ),
            this._hours(cfg.hours_to_show),
            this._thresholds(cfg.thresholds, cfg.entity),
          ]
        : nothing,
    ];
  }

  /** Change the opened card's options: `card_controls` (the legacy object was moved there by _fire). */
  private _setCardControls(patch: Partial<SheetControls>): void {
    this._fire((c) => ({ ...c, card_controls: { ...cardMap(c), ...patch } }));
  }

  /** One card option switch, as the card editors draw it: off and disabled with the not-supported line when the entity has none. */
  private _optionSwitch(label: string, on: boolean, toggle: () => void, count: number, countKey: string, noneKey: string): TemplateResult {
    return this._switch(label, on && count !== 0, toggle, count === 0 ? this._t(noneKey) : count > 0 ? this._t(countKey, { n: count }) : undefined, count === 0);
  }

  /** Controls: the opened card's options per domain (P6-CHO-21 A), with the light and alarm modes as core mode chips (P6-TOK-13). */
  private _controls(cfg: NormalizedTileConfig, domain: TileDomain): unknown[] {
    const s = cfg.entity ? this.hass?.states[cfg.entity] : undefined;
    const map = cardMap(cfg);
    if (domain === 'light') {
      const v = s ? lightView(s) : undefined;
      const allowed = v ? modesFor(v) : [...LIGHT_MODES];
      const current = v ? modesFor(v, map.modes) : (map.modes ?? allowed);
      const effects = v ? v.effectList.length : -1;
      return [
        allowed.length
          ? html`<div class="field">
              ${modeChips<LightMode>(
                this._t('editor.modesOnCard'),
                current,
                allowed.map((m) => [m, this._t(`light.mode.${m}`)] as const),
                // The last mode cannot be switched off; all of them is the default and writes nothing.
                (next) => next.length && this._setCardControls({ modes: next.length === allowed.length ? undefined : next }),
                { minOne: true },
              )}
              <span class="hint">${this._t('editor.modesHint')}</span>
            </div>`
          : html`<span class="hint">${this._t('editor.modesOnOff')}</span>`,
        this._optionSwitch(this._t('editor.effects'), map.effects !== false, () => this._setCardControls({ effects: map.effects === false }), effects, 'editor.effectCount', 'editor.notSupported'),
      ];
    }
    if (domain === 'fan') {
      const v = s ? fanView(s) : undefined;
      const presets = v ? (v.hasPresets ? v.presets.length : 0) : -1;
      return [this._optionSwitch(this._t('editor.presets'), map.presets !== false, () => this._setCardControls({ presets: map.presets === false }), presets, 'editor.presetCount', 'editor.presetsNone')];
    }
    if (domain === 'media') {
      const v = s ? mediaView(s, { entityId: cfg.entity }) : undefined;
      const sources = v ? (v.can.source ? v.sources.length : 0) : -1;
      const modes = v ? (v.can.soundMode ? v.soundModes.length : 0) : -1;
      return [
        this._optionSwitch(this._t('editor.sources'), map.sources !== false, () => this._setCardControls({ sources: map.sources === false }), sources, 'editor.sourceCount', 'editor.notSupportedPlayer'),
        this._optionSwitch(
          this._t('editor.soundModes'),
          map.sound_modes !== false,
          () => this._setCardControls({ sound_modes: map.sound_modes === false }),
          modes,
          'editor.soundModeCount',
          'editor.notSupportedPlayer',
        ),
      ];
    }
    // Alarm panel: the alarm card's top-level `modes` (not card_controls), over the modes the panel supports.
    const supported = s ? alarmModes(s) : ALARM_MODES.map((m) => m.mode);
    const configured = (cfg as RawConfig).modes as AlarmMode[] | undefined;
    const current = Array.isArray(configured) ? supported.filter((m) => configured.includes(m)) : supported;
    return [
      html`<div class="field">
        ${supported.length
          ? modeChips<AlarmMode>(
              this._t('editor.alarmModes'),
              current,
              supported.map((m) => [m, this._t(ALARM_LABELS[m])] as const),
              (next) => next.length && this._fire({ modes: next.length === supported.length ? undefined : next } as RawConfig as Partial<NormalizedTileConfig>),
              { minOne: true },
            )
          : nothing}
        <span class="hint">${this._t(supported.length ? 'editor.alarmModesHint' : 'editor.alarmModesNone')}</span>
      </div>`,
    ];
  }

  /**
   * The six action blocks (P6-CHO-21 A), in the board's order: Tap, Icon tap, Icon hold, Icon double tap, Hold, Double
   * tap. The icon three not on a sensor nor without an icon. `choice` only for a select (plan 2.4); the select tap and
   * hold fall back to `choice` and more-info, as the tile config (H5b); every other domain keeps its fallback.
   */
  private _actions(cfg: NormalizedTileConfig, domain: TileDomain): unknown {
    const toggles = !NO_TOGGLE.includes(domain);
    const sheet = hasSheetCard(domain);
    const options = [domain === 'select' ? 'choice' : undefined, sheet ? 'sheet' : undefined, 'more-info', toggles ? 'toggle' : undefined, 'navigate', 'url', 'perform-action', 'none'].filter(
      (a): a is Exclude<ActionName, 'call-service'> => a !== undefined,
    );
    const iconFallback: ActionSpec['fallback'] = BUILTIN_ICON.includes(domain) ? 'default' : domain === 'toggle' ? 'toggle' : domain === 'alarm' ? 'sheet' : 'none';
    const icon = domain !== 'sensor' && cfg.icon_type !== 'none';
    const specs: ActionSpec[] = [
      { key: 'tap_action', docs: 'tap-action', options, fallback: defaultTap(domain) },
      ...(icon
        ? ([
            { key: 'icon_tap_action', docs: 'icon-tap-action', options, fallback: iconFallback },
            { key: 'icon_hold_action', docs: 'actions', options, fallback: 'none' },
            { key: 'icon_double_tap_action', docs: 'actions', options, fallback: 'none' },
          ] as ActionSpec[])
        : []),
      { key: 'hold_action', docs: 'hold-action', options, fallback: defaultHold(domain) ?? 'none' },
      { key: 'double_tap_action', docs: 'double-tap-action', options, fallback: 'none' },
    ];
    // Keyed by the action key: a block that comes or goes (icon_type none) never shifts the others, so an open data
    // draft stays with its own key (RH7b).
    return repeat(
      specs,
      (s) => s.key,
      (s) => this._actionField(s),
    );
  }

  /** The tabs this tile has: no Controls tab where the opened card has no options (number and select among them). */
  private _tabs(cfg: NormalizedTileConfig, domain: TileDomain): Tab[] {
    return ['setup', 'display', ...(cfg.entity && CARD_OPTION_DOMAINS.includes(domain) ? (['controls'] as const) : []), 'actions', 'look'];
  }

  /** The open tab stays in view in a scrolling tab row: on open (the first render with tabs) and on every tab change. */
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const on = this.renderRoot.querySelector<HTMLElement>('.tabs button.on');
    if (on && (changed.has('_tab') || !this._revealed)) {
      this._revealed = true;
      this._reveal(on);
    }
  }

  private _revealed = false;

  /** Scroll the tab row sideways only (never the page) so `tab` is wholly visible. */
  private _reveal(tab: HTMLElement): void {
    const row = tab.closest<HTMLElement>('.tabs');
    if (!row || tab.getAttribute('role') !== 'tab') return;
    const r = row.getBoundingClientRect();
    const b = tab.getBoundingClientRect();
    if (b.left < r.left) row.scrollLeft -= r.left - b.left;
    else if (b.right > r.right) row.scrollLeft += b.right - r.right;
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) return html``;
    const domain = domainOf(cfg);
    const tabs = this._tabs(cfg, domain);
    const open = tabs.includes(this._tab) ? this._tab : 'setup';
    const [, slug] = TABS[open];
    return html`
      <div class="tabrow" @focusin=${(e: FocusEvent) => this._reveal(e.target as HTMLElement)}>
        <div class="tabs" role="tablist" aria-label=${this._t('editor.sections')}>
          ${tabs.map(
            (id) =>
              html`<button role="tab" aria-selected=${open === id ? 'true' : 'false'} class=${open === id ? 'on' : ''} @click=${() => (this._tab = id)}>
                ${this._t(TABS[id][0])}
              </button>`,
          )}
        </div>
        ${this._help(slug, TABS[open][0])}
      </div>
      <div class="body">
        ${this._moved ? html`<span class="hint" role="status">${this._t('editor.movedFromControls')}</span>` : nothing}
        ${open === 'setup' ? this._setup(cfg, domain) : nothing} ${open === 'display' ? this._display(cfg, domain) : nothing}
        ${open === 'controls' ? this._controls(cfg, domain) : nothing}
        <div class="look" data-tab="actions" style=${open === 'actions' ? '' : 'display:none'}>${this._actions(cfg, domain)}</div>
        ${open === 'look' ? [this._look(cfg.look), WRITERS.includes(domain) ? this._hold(cfg.write_hold) : nothing] : nothing}
      </div>
    `;
  }
}
