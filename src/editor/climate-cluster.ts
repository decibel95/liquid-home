import { css, html, nothing, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import {
  clusterSource,
  compactRoom,
  normalizeClusterConfig,
  parseSensor,
  withSensorEntity,
  roomDialConfig,
  pruneClusterConfig,
  type ClusterConfig,
  type ClusterRoom,
  type ClusterSource,
  type LiquidClimateConfig,
  type SensorSetting,
} from '../climate/config';
import { migrateConfig } from '../migrate';
import { getDeviceFamily } from '../climate/detect/family';
import { fetchRegistry } from '../climate/detect/registry';
import { materializeConfig } from '../climate/detect/materialize';
import { detectSensors, type RegistryInfo } from '../climate/detect/roles';
import { clusterGroups, defaultClusterTitle, type RoomRef } from '../climate/cluster/grouping';
import { LiquidClimateCardEditor, type ControlCaps, type ControlsWrite, type RegistryLookup, type SensorRole, type SensorWrite } from './climate-dial';
import { DOMAINS, SENSOR_LISTS, currentSensor, domainOf, type Domain } from '../climate/domain';
import { MODES, modeLabel } from '../climate/ui/modes';
import { fanModesOf } from '../climate/ui/fan-row';
import { fanFields } from './climate-fan-fields';
import { TAGS } from '../const';

const DOMAIN_LABELS: Record<Domain, string> = {
  climate: 'editor.domainClimate',
  water_heater: 'editor.domainWaterHeater',
  humidifier: 'editor.domainHumidifier',
};

const PAUSE_DOMAINS = ['binary_sensor.', 'input_boolean.', 'switch.'];

/** The label of each sensor role, for the per-room summaries. */
const ROLE_LABELS: Record<SensorRole, string> = {
  humidity: 'editor.sensorHumidity',
  outdoor: 'editor.sensorOutdoor',
  energy: 'editor.sensorEnergy',
  cloud_limit: 'editor.sensorCloud',
  health: 'editor.sensorHealth',
  battery: 'editor.sensorBattery',
  valve: 'editor.sensorValve',
  window: 'editor.sensorWindow',
};

/** Whether a room's capabilities include a control: a non-empty list of values. */
const TOGGLE_LISTS: Record<string, keyof ControlCaps> = { fan: 'fanModes', swing: 'swingModes', swing_horizontal: 'swingHModes', presets: 'presetModes' };
type RoomField = 'name' | 'temperature_sensor' | 'pause_entity';

interface Row {
  ref: RoomRef;
  shown: boolean;
}

/**
 * Cluster editor: where the rooms come from, which show, their names and overrides, and the
 * shared write delay and look. The cluster config sits in the dial editor's `_config` slot so
 * its look and write delay sections work unchanged; `_fire` saves it the cluster way.
 */
export class LiquidClimateClusterEditor extends LiquidClimateCardEditor {
  protected override _card = 'cluster';
  @state() private _open: string | null = null;
  private _detected = new Set<string>();
  private _detecting = false;
  /** Registry details fetched for the rooms' devices (admin only), merged over every fetch. */
  @state() private _roomInfo?: RegistryInfo;
  /** Per room, the roles `_applyDetected` wrote, so the editor can say so. */
  @state() private _found = new Map<string, SensorRole[]>();
  /** The room whose sensors are open in Sensors per room. */
  @state() private _sensorsOpen: string | null = null;

  override setConfig(raw: Record<string, unknown>): void {
    const migrated = migrateConfig(raw ?? {});
    this._config = normalizeClusterConfig(migrated) as unknown as LiquidClimateConfig;
    this._keepUnknown(migrated, this._config);
  }

  protected override willUpdate(): void {
    const cfg = this._cluster;
    if (!cfg || !this.hass || this._detecting) return;
    const ids = this._allRefs(cfg)
      .map((r) => r.room.entity)
      .filter((id) => !this._detected.has(id) && this.hass.states[id]);
    if (!ids.length) return;
    this._detecting = true;
    ids.forEach((id) => this._detected.add(id));
    // Admin-only: unique_id and original_name let detection resolve roles by meaning.
    const family = ids.flatMap((id) => getDeviceFamily(this.hass, id).entities.map((e) => e.entity_id));
    void fetchRegistry(this.hass, [...new Set(family)]).then((info) => {
      this._detecting = false;
      if (Object.keys(info).length) this._roomInfo = { ...this._roomInfo, ...info };
      this._applyDetected(ids, info);
    });
  }

  /**
   * Whatever the registry resolves for outdoor, energy, cloud limit and the valve becomes a per-room
   * override, only where it differs from what the card finds by itself. The card never reads
   * the registry at runtime. A room's own setting is never replaced.
   */
  private _applyDetected(ids: string[], info: RegistryInfo) {
    const cfg = this._cluster;
    if (!cfg) return;
    const found = new Map<string, NonNullable<ClusterRoom['sensors']>>();
    for (const id of ids) {
      const room = [...cfg.entities, ...cfg.rooms].find((r) => r.entity === id) ?? { entity: id };
      const dial = roomDialConfig(cfg, room);
      const withReg = materializeConfig(dial, detectSensors(this.hass, id, info)).sensors;
      const without = materializeConfig(dial, detectSensors(this.hass, id)).sensors;
      const diff: NonNullable<ClusterRoom['sensors']> = {};
      for (const key of ['outdoor', 'energy', 'cloud_limit', 'valve'] as const) {
        if (JSON.stringify(withReg[key]) !== JSON.stringify(without[key])) (diff as Record<string, unknown>)[key] = withReg[key];
      }
      if (Object.keys(diff).length) found.set(id, diff);
    }
    if (!found.size) return;
    const shown = new Map(this._found);
    for (const [entity, diff] of found) shown.set(entity, Object.keys(diff) as SensorRole[]);
    this._found = shown;
    const merge = (r: ClusterRoom): ClusterRoom => {
      const diff = found.get(r.entity);
      return diff ? { ...r, sensors: { ...diff, ...(r.sensors ?? {}) } } : r;
    };
    this._set((c) => {
      if (clusterSource(c) === 'list') return { ...c, entities: c.entities.map(merge) };
      const rooms = c.rooms.map(merge);
      for (const [entity, diff] of found) if (!rooms.some((r) => r.entity === entity)) rooms.push({ entity, sensors: diff });
      return { ...c, rooms };
    });
  }

  /** The rooms the current source shows. */
  private _allRefs(cfg: ClusterConfig): RoomRef[] {
    return this._roomRows(cfg)
      .filter((r) => r.shown)
      .map((r) => r.ref);
  }

  protected override _savedConfig(): Record<string, unknown> {
    return pruneClusterConfig(this._cluster!);
  }

  protected override _registryInfo(): undefined {
    return undefined;
  }

  /** The registry lookup of a room: the details fetched for the rooms, once the room's device was fetched. */
  private _roomRegistry: RegistryLookup = (entity) => (this._detected.has(entity) ? this._roomInfo : undefined);

  /** Segmented choice where an option can be disabled. */
  protected override _seg<T>(label: string, opts: [T, string, boolean?][], current: T, pick: (v: T) => void, help?: unknown) {
    return html`
      <div class="field">
        ${help ? html`<div class="lblrow"><span class="lbl">${label}</span>${help}</div>` : html`<span class="lbl">${label}</span>`}
        <div class="seg" role="radiogroup" aria-label=${label}>
          ${opts.map(
            ([v, l, off]) => html`<button
              role="radio"
              aria-checked=${current === v ? 'true' : 'false'}
              class=${current === v ? 'on' : ''}
              ?disabled=${off}
              @click=${() => pick(v)}
            >
              ${l}
            </button>`,
          )}
        </div>
      </div>
    `;
  }

  private get _cluster(): ClusterConfig | undefined {
    return this._config as unknown as ClusterConfig | undefined;
  }

  protected override _fire(patch: Partial<LiquidClimateConfig> | ((c: LiquidClimateConfig) => LiquidClimateConfig)) {
    if (!this._config) return;
    const next = typeof patch === 'function' ? patch(this._config) : { ...this._config, ...patch };
    this._config = next;
    this._dispatch(pruneClusterConfig(next as unknown as ClusterConfig));
  }

  private _set(patch: Partial<ClusterConfig> | ((c: ClusterConfig) => ClusterConfig)) {
    this._fire((c) => {
      const cur = c as unknown as ClusterConfig;
      return (typeof patch === 'function' ? patch(cur) : { ...cur, ...patch }) as unknown as LiquidClimateConfig;
    });
  }

  // ---- Source ----------------------------------------------------------

  private _areas() {
    return Object.values(this.hass.areas ?? {}).sort((a, b) => a.name.localeCompare(b.name));
  }

  private _floors() {
    return Object.values(this.hass.floors ?? {}).sort(
      (a, b) => (a.level ?? Infinity) - (b.level ?? Infinity) || a.name.localeCompare(b.name),
    );
  }

  /** Every room the auto modes would show for this config, excluded ones included. */
  private _autoRefs(cfg: ClusterConfig): RoomRef[] {
    return clusterGroups(this.hass, { ...cfg, entities: [], exclude: [] }).flatMap((g) => g.rooms);
  }

  /** Switching source keeps the rooms and their overrides. */
  private _setSource(to: ClusterSource) {
    const cfg = this._cluster!;
    const from = clusterSource(cfg);
    if (to === from) return;
    if (to === 'list') {
      const shown = clusterGroups(this.hass, cfg).flatMap((g) => g.rooms.map((r) => r.room));
      this._set({ source: 'list', entities: shown, rooms: [], exclude: [], area: undefined, floor: undefined });
      return;
    }
    const rooms = from === 'list' ? cfg.entities.filter((r) => typeof compactRoom(r) !== 'string') : cfg.rooms;
    this._set({
      source: to,
      entities: [],
      rooms,
      exclude: from === 'list' ? [] : cfg.exclude,
      area: to === 'area' ? (cfg.area ?? this._areas()[0]?.area_id) : undefined,
      floor: to === 'floor' ? (cfg.floor ?? this._floors()[0]?.floor_id) : undefined,
    });
  }

  // ---- Rooms -----------------------------------------------------------

  private _roomRows(cfg: ClusterConfig): Row[] {
    if (clusterSource(cfg) !== 'list') {
      return this._autoRefs(cfg).map((ref) => ({ ref, shown: !cfg.exclude.includes(ref.room.entity) }));
    }
    const listed = clusterGroups(this.hass, cfg).flatMap((g) => g.rooms);
    const ids = new Set(listed.map((r) => r.room.entity));
    const rest = this._autoRefs({ ...cfg, group_by: 'area', rooms: [] }).filter((r) => !ids.has(r.room.entity));
    return [...listed.map((ref) => ({ ref, shown: true })), ...rest.map((ref) => ({ ref, shown: false }))];
  }

  private _toggle(entity: string, shown: boolean) {
    this._set((c) => {
      if (clusterSource(c) !== 'list') {
        return { ...c, exclude: shown ? [...c.exclude, entity] : c.exclude.filter((id) => id !== entity) };
      }
      return { ...c, entities: shown ? c.entities.filter((r) => r.entity !== entity) : [...c.entities, { entity }] };
    });
  }

  private _move(index: number, dir: -1 | 1) {
    this._set((c) => {
      const list = [...c.entities];
      const to = index + dir;
      if (to < 0 || to >= list.length) return c;
      [list[index], list[to]] = [list[to], list[index]];
      return { ...c, entities: list };
    });
  }

  private _patchRoom(entity: string, field: RoomField, value: string) {
    const apply = (r: ClusterRoom): ClusterRoom => {
      const next = { ...r };
      if (value) next[field] = value;
      else delete next[field];
      return next;
    };
    this._set((c) => {
      if (clusterSource(c) === 'list') return { ...c, entities: c.entities.map((r) => (r.entity === entity ? apply(r) : r)) };
      const has = c.rooms.some((r) => r.entity === entity);
      const rooms = has ? c.rooms.map((r) => (r.entity === entity ? apply(r) : r)) : [...c.rooms, apply({ entity })];
      return { ...c, rooms };
    });
  }

  /** Sets one sensor role of a room; undefined drops the room's own setting, so it uses the cluster's. */
  private _patchRoomSensor(entity: string, role: SensorRole, value: SensorSetting | undefined) {
    const apply = (r: ClusterRoom): ClusterRoom => {
      const sensors: Record<string, unknown> = { ...(r.sensors ?? {}) };
      if (value === undefined) delete sensors[role];
      else sensors[role] = value;
      const next = { ...r, sensors: sensors as ClusterRoom['sensors'] };
      if (!Object.keys(sensors).length) delete next.sensors;
      return next;
    };
    this._set((c) => {
      if (clusterSource(c) === 'list') return { ...c, entities: c.entities.map((r) => (r.entity === entity ? apply(r) : r)) };
      const has = c.rooms.some((r) => r.entity === entity);
      const rooms = has ? c.rooms.map((r) => (r.entity === entity ? apply(r) : r)) : [...c.rooms, apply({ entity })];
      return { ...c, rooms };
    });
  }

  // ---- Controls and sensors for all rooms ------------------------------

  /** The climate rooms shown, with what each supports. */
  private _roomCaps(cfg: ClusterConfig): ControlCaps[] {
    return this._allRefs(cfg)
      .filter((r) => domainOf(r.room.entity) === 'climate')
      .map((r) => this._capsOf(r.room.entity, roomDialConfig(cfg, r.room)))
      .filter((c): c is ControlCaps => !!c);
  }

  /** Modes and toggles for all rooms: the union of the rooms' support, with "n of m rooms" where not every room has it. */
  private _clusterControls(cfg: ClusterConfig) {
    const all = this._roomCaps(cfg);
    if (!all.length) return nothing;
    const union = (key: keyof ControlCaps) => [...new Set(all.flatMap((c) => c[key]))];
    const caps: ControlCaps = {
      modes: union('modes'),
      fanModes: union('fanModes'),
      swingModes: union('swingModes'),
      swingHModes: union('swingHModes'),
      presetModes: union('presetModes'),
    };
    const total = all.length;
    const note = (item: string) => {
      const list = TOGGLE_LISTS[item];
      const n = all.filter((c) => (list ? c[list].length > 0 : c.modes.includes(item))).length;
      if (!n || n === total) return undefined;
      return list ? this._t('editor.clusterRooms', { n, total }) : this._t('editor.clusterModeRooms', { mode: modeLabel(this.hass, item), n, total });
    };
    const order = MODES.map((m) => m.id);
    const rank = (m: string) => (order.includes(m) ? order.indexOf(m) : order.length);
    // The section writes only modes some room offers; modes set in YAML that no room offers stay.
    const write: ControlsWrite = (patch) =>
      this._set((c) => {
        const kept = c.controls.modes.filter((m) => !caps.modes.includes(m));
        const modes = patch.modes ? [...new Set([...patch.modes, ...kept])].sort((a, b) => rank(a) - rank(b)) : c.controls.modes;
        return { ...c, controls: { ...c.controls, ...patch, modes } };
      });
    return html`<div class="group">
      ${this._head('controls', 'editor.clusterControls')}
      ${this._modesToggles(caps, cfg.controls, write, note)}
    </div>`;
  }

  /** Fan modes switch and labels; the switch needs a room that offers fan modes, and says "n of m rooms" when only some do. */
  private _clusterFanFields(cfg: ClusterConfig) {
    const rooms = this._allRefs(cfg).filter((r) => domainOf(r.room.entity) === 'climate');
    const n = rooms.filter((r) => {
      const a = this.hass?.states[r.room.entity]?.attributes;
      return fanModesOf(a?.supported_features, a?.fan_modes).length > 0;
    }).length;
    return fanFields({
      t: (k, v) => this._t(k, v),
      seg: (label, opts, current, pick) => this._seg(label, opts, current, pick),
      show: cfg.show_fan_modes,
      labels: cfg.fan_labels,
      supported: n > 0,
      note: n > 0 && n < rooms.length ? this._t('editor.clusterRooms', { n, total: rooms.length }) : undefined,
      set: (patch) => this._set((c) => ({ ...c, ...patch })),
    });
  }

  /** The outdoor sensor for all rooms, and the rooms whose own outdoor sensor wins over it. */
  private _clusterOutdoor(cfg: ClusterConfig) {
    const setting = cfg.sensors.outdoor;
    const own = parseSensor(setting);
    // With auto the room overrides are what makes a room's own outdoor sensor work, so they are not listed.
    const overrides = setting === 'auto' ? [] : this._allRefs(cfg).filter((r) => r.room.sensors?.outdoor !== undefined);
    const label = this._t('editor.clusterOutdoor');
    const c0 = cfg;
    return html`<div class="field">
      ${this._head('outdoor', 'editor.clusterOutdoor')}
      <div class="change">
        <input
          type="text"
          list="lc-outdoor-ids"
          .value=${own.mode === 'set' && own.ids.length === 1 ? own.ids[0] : ''}
          placeholder=${setting === false ? this._t('option.off') : this._t('editor.entityPlaceholder')}
          aria-label=${label}
          @change=${(e: Event) => {
            const v = (e.target as HTMLInputElement).value.trim();
            // An empty input does not turn an outdoor sensor that is off back on.
            if (!v && c0.sensors.outdoor === false) return;
            this._set((c) => ({ ...c, sensors: { ...c.sensors, outdoor: withSensorEntity(c.sensors.outdoor, v) } }));
          }}
        />
      </div>
      <datalist id="lc-outdoor-ids">${Object.keys(this.hass.states)
        .filter((id) => id.startsWith('sensor.'))
        .map((id) => html`<option value=${id}></option>`)}</datalist>
      ${overrides.length
        ? html`<div class="group"><span class="hint">${this._t('editor.clusterOutdoorOverrides')}</span>
            ${overrides.map((r) => {
              const value = r.room.sensors!.outdoor!;
              const parsed = parseSensor(value);
              const detail = value === false ? this._t('option.off') : parsed.mode === 'set' ? parsed.ids.join(', ') : this._t('option.auto');
              return html`<div class="row">
                <div class="grow">
                  <span class="name">${r.name}</span>
                  <span class="hint">${detail}</span>
                </div>
                <button
                  class="ghost small"
                  aria-label=${this._t('editor.clusterClearRoom', { name: r.name })}
                  @click=${() => this._patchRoomSensor(r.room.entity, 'outdoor', undefined)}
                >
                  ${this._t('editor.clusterClear')}
                </button>
              </div>`;
            })}</div>`
        : nothing}
    </div>`;
  }

  /** Sensors per room: each shown room with a summary of its own settings, and its Sensors section on Change. */
  private _roomSensors(cfg: ClusterConfig) {
    const refs = this._allRefs(cfg);
    if (!refs.length) return nothing;
    const roles = (list: string[]) => list.map((k) => this._t(ROLE_LABELS[k as SensorRole])).join(', ');
    return html`<div class="field">
      ${this._head('sensors', 'editor.clusterRoomSensors')}
      ${refs.map((ref) => {
        const id = ref.room.entity;
        const own = ref.room.sensors ?? {};
        const found = this._found.get(id);
        const open = this._sensorsOpen === id;
        const panel = `lc-room-sensors-${id.replace(/\W/g, '-')}`;
        const write: SensorWrite = (role, value) => this._patchRoomSensor(id, role, value as SensorSetting | undefined);
        return html`<div class="group">
          <div class="row">
            <div class="grow">
              <span class="name">${ref.name}</span>
              <span class="hint">${Object.keys(own).length ? this._t('editor.clusterRoomOwn', { roles: roles(Object.keys(own)) }) : this._t('editor.clusterRoomInherits')}</span>
              ${found?.length ? html`<span class="hint">${this._t('editor.clusterDetected', { roles: roles(found) })}</span>` : nothing}
            </div>
            <button
              class="ghost small"
              aria-label=${this._t('editor.clusterRoomChange', { name: ref.name })}
              aria-controls=${panel}
              aria-expanded=${open ? 'true' : 'false'}
              @click=${() => (this._sensorsOpen = open ? null : id)}
            >
              ${this._t('editor.change')}
            </button>
          </div>
          ${open
            ? html`<div class="override" id=${panel}>
                ${this._sensors({ room: id, entity: id, sensors: roomDialConfig(cfg, ref.room).sensors, own }, write, this._roomRegistry)}
              </div>`
            : nothing}
        </div>`;
      })}
      <span class="hint">${this._t('editor.clusterRoomSensorsHint')}</span>
    </div>`;
  }

  private _roomRow(cfg: ClusterConfig, row: Row, index: number, list: boolean) {
    const { ref, shown } = row;
    const id = ref.room.entity;
    const detail = ref.areaName ? this._t('editor.roomDetail', { area: ref.areaName, name: ref.entityName }) : ref.entityName;
    const open = this._open === id;
    const listed = list && shown;
    const field = (key: RoomField, label: string, placeholder: string, suggest = false, help = '', listId = `lc-${key}`) => html`<label class="field">
      <span class="lbl">${label}</span>
      <input
        type="text"
        list=${suggest ? listId : nothing}
        .value=${ref.room[key] ?? ''}
        placeholder=${placeholder}
        @change=${(e: Event) => this._patchRoom(id, key, (e.target as HTMLInputElement).value.trim())}
      />
      ${help ? html`<span class="hint">${help}</span>` : nothing}
    </label>`;
    const panel = `lc-override-${index}`;
    const figure = currentSensor(domainOf(id));
    return html`<div class="roomrow ${shown ? '' : 'off'}">
      <div class="row">
        ${list
          ? html`<span class="order">
              <button class="ghost small" aria-label=${this._t('editor.moveUp', { name: ref.name })} ?disabled=${!listed || index === 0} @click=${() => this._move(index, -1)}>${this._t('editor.up')}</button>
              <button class="ghost small" aria-label=${this._t('editor.moveDown', { name: ref.name })} ?disabled=${!listed || index >= cfg.entities.length - 1} @click=${() => this._move(index, 1)}>${this._t('editor.down')}</button>
            </span>`
          : nothing}
        <div class="grow">
          <span class="name">${ref.name}</span>
          <span class="hint">${detail}</span>
        </div>
        <button class="ghost small" aria-label=${this._t('editor.editRoom', { name: ref.name })} aria-controls=${panel} aria-expanded=${open ? 'true' : 'false'} ?disabled=${!shown} @click=${() => (this._open = open ? null : id)}>${this._t('editor.edit')}</button>
        <button
          class="sw ${shown ? 'on' : ''}"
          role="switch"
          aria-checked=${shown ? 'true' : 'false'}
          aria-label=${this._t('editor.showRoom', { name: ref.name })}
          @click=${() => this._toggle(id, shown)}
        >
          <span></span>
        </button>
      </div>
      ${open && shown
        ? html`<div class="override" id=${panel}>
            ${field('name', this._t('editor.name'), ref.areaName && ref.name === ref.areaName ? ref.areaName : ref.entityName)}
            ${field('temperature_sensor', this._t(figure.label), this._t('editor.unitSensor'), true, '', figure.list)}
            ${field('pause_entity', this._t('editor.pauseEntity'), 'binary_sensor.window', true, this._t('editor.pauseHelp'))}
          </div>`
        : nothing}
    </div>`;
  }

  protected override render(): TemplateResult {
    const cfg = this._cluster;
    if (!cfg || !this.hass) return html``;
    const source = clusterSource(cfg);
    const rows = this._roomRows(cfg);
    const areas = this._areas();
    const floors = this._floors();
    const sensorsOf = (deviceClass: string) =>
      Object.keys(this.hass.states).filter((id) => id.startsWith('sensor.') && this.hass.states[id].attributes.device_class === deviceClass);
    const roomSensors = sensorsOf(SENSOR_LISTS.temperature.deviceClass);
    const humiditySensors = sensorsOf(SENSOR_LISTS.humidity.deviceClass);
    const pauseIds = Object.keys(this.hass.states).filter((id) => PAUSE_DOMAINS.some((d) => id.startsWith(d)));
    const note =
      source === 'list'
        ? this._t('editor.noteList')
        : source === 'auto' && cfg.group_by === 'floor'
          ? this._t('editor.noteFloor')
          : this._t('editor.noteAuto');
    return html`
      <div class="body">
        <label class="field">
          <span class="lbl">${this._t('editor.clusterTitle')}</span>
          <input
            type="text"
            .value=${cfg.title ?? ''}
            placeholder=${defaultClusterTitle(this.hass, cfg)}
            @change=${(e: Event) => this._set({ title: (e.target as HTMLInputElement).value.trim() || undefined })}
          />
        </label>
        ${this._seg<ClusterSource>(
          this._t('editor.source'),
          [
            ['auto', this._t('editor.sourceAll')],
            ['floor', this._t('editor.sourceFloor'), !floors.length],
            ['area', this._t('editor.sourceArea'), !areas.length],
            ['list', this._t('editor.sourceList')],
          ],
          source,
          (v) => this._setSource(v),
          this._help('source', 'editor.source'),
        )}
        ${source === 'auto'
          ? this._seg<'floor' | 'area'>(
              this._t('editor.groupBy'),
              [
                ['floor', this._t('editor.floor')],
                ['area', this._t('editor.area')],
              ],
              cfg.group_by,
              (v) => this._set({ group_by: v }),
            )
          : nothing}
        ${source !== 'list'
          ? html`<div class="field">
          <div class="lblrow"><span class="lbl" id="lc-domains-label">${this._t('editor.domains')}</span>${this._help('domains', 'editor.domains')}</div>
          <div class="chiprow" role="group" aria-labelledby="lc-domains-label">
            ${DOMAINS.map((d) => {
              const on = cfg.domains.includes(d);
              // At least one kind stays picked.
              const last = on && cfg.domains.length === 1;
              return html`<button
                class="pill ${on ? 'on' : ''}"
                aria-pressed=${on ? 'true' : 'false'}
                ?disabled=${last}
                @click=${() => this._set((c) => ({ ...c, domains: DOMAINS.filter((x) => (x === d ? !on : c.domains.includes(x))) }))}
              >
                ${this._t(DOMAIN_LABELS[d])}
              </button>`;
            })}
          </div>
          <span class="hint">${this._t('editor.domainsHint')}</span>
        </div>`
          : nothing}
        ${source === 'floor'
          ? html`<label class="field">
              <span class="lbl">${this._t('editor.floor')}</span>
              ${floors.length
                ? html`<select @change=${(e: Event) => this._set({ floor: (e.target as HTMLSelectElement).value })}>
                    <option value="" disabled ?selected=${!floors.some((f) => f.floor_id === cfg.floor)}>${this._t('editor.chooseFloor')}</option>
                    ${floors.map((f) => html`<option value=${f.floor_id} ?selected=${f.floor_id === cfg.floor}>${f.name}</option>`)}
                  </select>`
                : html`<span class="hint">${this._t('editor.noFloors')}</span>`}
            </label>`
          : nothing}
        ${source === 'area'
          ? html`<label class="field">
              <span class="lbl">${this._t('editor.area')}</span>
              ${areas.length
                ? html`<select @change=${(e: Event) => this._set({ area: (e.target as HTMLSelectElement).value })}>
                    <option value="" disabled ?selected=${!areas.some((a) => a.area_id === cfg.area)}>${this._t('editor.chooseArea')}</option>
                    ${areas.map((a) => html`<option value=${a.area_id} ?selected=${a.area_id === cfg.area}>${a.name}</option>`)}
                  </select>`
                : html`<span class="hint">${this._t('editor.noAreas')}</span>`}
            </label>`
          : nothing}
        <div class="field">
          <div class="lblrow"><span class="lbl" id="lc-rooms-label">${this._t('editor.rooms')}</span>${this._help('rooms', 'editor.rooms')}</div>
          <div class="rooms" role="group" aria-labelledby="lc-rooms-label">
            ${rows.length
              ? rows.map((row, i) => this._roomRow(cfg, row, i, source === 'list'))
              : html`<span class="hint pad">${this._t('editor.noRooms')}</span>`}
          </div>
          <span class="hint">${note}</span>
          <datalist id=${SENSOR_LISTS.temperature.list}>${roomSensors.map((id) => html`<option value=${id}></option>`)}</datalist>
          <datalist id=${SENSOR_LISTS.humidity.list}>${humiditySensors.map((id) => html`<option value=${id}></option>`)}</datalist>
          <datalist id="lc-pause_entity">${pauseIds.map((id) => html`<option value=${id}></option>`)}</datalist>
        </div>
        ${this._clusterOutdoor(cfg)}
        ${this._roomSensors(cfg)}
        <span class="hint">${this._t('editor.yamlHint')}</span>
        ${this._clusterControls(cfg)}
        ${this._clusterFanFields(cfg)}
        ${this._historySwitch(this._config!, 'editor.historyHintCluster')}
        ${this._writeDelay(this._config!)}
        ${this._head('look', 'editor.tabLook')}
        ${this._look(this._config!)}
      </div>
      ${this._footer()}
    `;
  }

  static override styles = [
    LiquidClimateCardEditor.styles,
    css`
      .rooms {
        display: flex;
        flex-direction: column;
      }
      .roomrow.off .grow {
        opacity: 0.5;
      }
      .order {
        display: flex;
        gap: 4px;
        flex: none;
      }
      .override {
        display: grid;
        gap: 8px;
        padding: 8px 0 12px;
        border-bottom: 1px solid var(--divider-color);
      }
    `,
  ];
}

// Guarded: Liquid Climate's own bundle (or a second copy of this one) may have defined it first.
if (!customElements.get(TAGS.climateClusterEditor)) customElements.define(TAGS.climateClusterEditor, LiquidClimateClusterEditor);

declare global {
  interface HTMLElementTagNameMap {
    'liquid-climate-cluster-editor': LiquidClimateClusterEditor;
  }
}
