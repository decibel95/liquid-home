import { html, nothing, type TemplateResult } from 'lit';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedDeviceConfig } from '../cards/device/config';
import { deviceArea, deviceMembers, deviceName, type DeviceEntry, type DeviceHass } from '../devices';
import { LiquidHomeTabbedEditor, type TabDef } from './big';

/** Setup and Look, as the sensor card editor; the Setup help opens the device section. */
const TABS: readonly TabDef[] = [
  ['setup', 'editor.tabSetup', 'device'],
  ['look', 'editor.tabLook', 'look'],
];

/**
 * Device card editor (plan 2.11.2, P4-CHO-30): Setup (the device, a native select grouped by area and sorted by area
 * then name; name; switches Show diagnostic, Show hidden and Sparklines) and Look tabs.
 */
export class LiquidHomeDeviceCardEditor extends LiquidHomeTabbedEditor<NormalizedDeviceConfig> {
  protected readonly _card: CardKey = 'device';

  protected override get _tabs(): readonly TabDef[] {
    return TABS;
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedDeviceConfig) {
    return pruneConfig(c);
  }

  /**
   * The devices the picker offers: enabled devices with at least one entity (a device without one draws an empty
   * card), grouped by area name, then by name; devices without an area last, outside any group.
   */
  private _devices(): { area?: string; devices: DeviceEntry[] }[] {
    const hass = this.hass as DeviceHass;
    const name = (d: DeviceEntry) => this._deviceLabel(d.id);
    const usable = Object.values(hass.devices ?? {}).filter((d) => d && !d.disabled_by && deviceMembers(hass, d.id).length > 0);
    const groups = new Map<string, DeviceEntry[]>();
    const loose: DeviceEntry[] = [];
    for (const d of usable) {
      // The effective area, as the device card shows it: a child device without its own area sits under its parent's.
      const areaId = deviceArea(hass, d.id);
      const area = areaId ? hass.areas?.[areaId]?.name : undefined;
      if (area) groups.set(area, [...(groups.get(area) ?? []), d]);
      else loose.push(d);
    }
    const byName = (a: DeviceEntry, b: DeviceEntry) => name(a).localeCompare(name(b));
    return [
      ...[...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([area, devices]) => ({ area, devices: devices.sort(byName) })),
      ...(loose.length ? [{ devices: loose.sort(byName) }] : []),
    ];
  }

  /** The device name; a device without name and name_by_user reads as HA's own "Unnamed device", never its id. */
  private _deviceLabel(id: string): string {
    const d = (this.hass as DeviceHass).devices?.[id];
    if (!d) return id;
    if (d.name_by_user || d.name) return deviceName(this.hass as DeviceHass, id);
    return this.hass?.localize?.('ui.components.device-picker.unnamed_device') || 'Unnamed device';
  }

  private _devicePicker(device: string): TemplateResult {
    const groups = this._devices();
    const known = groups.some((g) => g.devices.some((d) => d.id === device));
    const option = (d: DeviceEntry) => html`<option value=${d.id} ?selected=${d.id === device}>${this._deviceLabel(d.id)}</option>`;
    return html`<label class="field">
      <span class="lbl">${this._t('editor.device')}</span>
      <select @change=${(e: Event) => this._fire({ device: (e.target as HTMLSelectElement).value })}>
        ${known ? nothing : html`<option value="" disabled selected>${device || this._t('editor.chooseDevice')}</option>`}
        ${groups.map((g) => (g.area ? html`<optgroup label=${g.area}>${g.devices.map(option)}</optgroup>` : g.devices.map(option)))}
      </select>
    </label>`;
  }

  protected _setup(cfg: NormalizedDeviceConfig): unknown {
    const toggle = (key: 'show_diagnostic' | 'show_hidden' | 'sparklines') => () => this._fire((c) => ({ ...c, [key]: !c[key] }));
    return [
      this._devicePicker(cfg.device),
      this._name(cfg.name, '', cfg.device ? this._deviceLabel(cfg.device) : '', 'editor.nameHintDevice'),
      this._switch(this._t('editor.showDiagnostic'), cfg.show_diagnostic, toggle('show_diagnostic')),
      this._switch(this._t('editor.showHidden'), cfg.show_hidden, toggle('show_hidden')),
      this._switch(this._t('editor.sparklines'), cfg.sparklines, toggle('sparklines')),
    ];
  }
}
