import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { PICKER_ELEMENTS, type HomeAssistant, type PickerKey } from '@decibel95/liquid-core';
import { PICKER_TAGS } from '../const';

/**
 * The hybrid picker family inside the Home editors (plan 2.4, 2.1.1): one element family (entity, area, device, label,
 * icon, navigation) defined once here under the `liquid-home-` prefix from core's `PICKER_ELEMENTS`. Each is HA's
 * `ha-selector` when it is defined, else core's own combobox or panel. Importing this file defines them.
 */

/** The tag of every picker (`liquid-home-entity-picker` and so on), for the core action editor's `tags`: one source, in const.ts (TAGS lists them). */
export { PICKER_TAGS };

// Guarded: a second copy of the bundle on the page must not throw (plan 2.3). Each tag gets its own subclass, because
// one constructor can be defined once, and another product on the page defines core's classes under its own prefix.
for (const key of Object.keys(PICKER_ELEMENTS) as PickerKey[]) {
  if (!customElements.get(PICKER_TAGS[key])) customElements.define(PICKER_TAGS[key], class extends (PICKER_ELEMENTS[key] as CustomElementConstructor) {});
}

/** The kinds of picker the editors use. */
export type PickerKind = 'entity' | 'area' | 'device' | 'label' | 'icon';

/** What a picker is told: its label, the entity domains it offers (entity kind), the placeholder and the change handler. */
export interface PickerOptions {
  label: string;
  /** Entity kind only: the domains offered, in picker order; empty offers every domain (the generic badge). */
  domains?: readonly string[];
  /** Entity kind only: ids never offered (the entities a list already holds). */
  exclude?: readonly string[];
  placeholder?: string;
  /** A hint under the field. */
  hint?: string;
  /** The editor's translate function, so the picker's `core.picker.*` strings come from the product layers. */
  t?: (key: string, vars?: Record<string, string | number>) => string;
  /** The value changed: the new id or key, or undefined when cleared. */
  onChange: (value: string | undefined) => void;
}

/**
 * The picker of `kind` for `value`. The element keeps its own value while it is open, so `live()` writes the config's
 * value back after a change the editor refused (a cleared entity).
 */
export function renderPicker(hass: HomeAssistant | undefined, kind: PickerKind, value: string | undefined, options: PickerOptions): TemplateResult | typeof nothing {
  const change = (e: Event) => {
    e.stopPropagation();
    const v = (e as CustomEvent<{ value?: unknown }>).detail?.value;
    options.onChange(typeof v === 'string' && v ? v : undefined);
  };
  const common = { hass, t: options.t, label: options.label, hint: options.hint ?? '' };
  switch (kind) {
    case 'entity':
      return html`<liquid-home-entity-picker
        .hass=${common.hass}
        .t=${common.t}
        .label=${common.label}
        .hint=${common.hint}
        .domains=${options.domains}
        .exclude=${options.exclude}
        .value=${live(value)}
        @value-changed=${change}
      ></liquid-home-entity-picker>`;
    case 'area':
      return html`<liquid-home-area-picker .hass=${hass} .t=${common.t} .label=${common.label} .hint=${common.hint} .value=${live(value)} @value-changed=${change}></liquid-home-area-picker>`;
    case 'device':
      return html`<liquid-home-device-picker .hass=${hass} .t=${common.t} .label=${common.label} .hint=${common.hint} .value=${live(value)} @value-changed=${change}></liquid-home-device-picker>`;
    case 'label':
      return html`<liquid-home-label-picker .hass=${hass} .t=${common.t} .label=${common.label} .hint=${common.hint} .value=${live(value)} @value-changed=${change}></liquid-home-label-picker>`;
    case 'icon':
      return html`<liquid-home-icon-picker .hass=${hass} .t=${common.t} .label=${common.label} .hint=${common.hint} .value=${live(value)} @value-changed=${change}></liquid-home-icon-picker>`;
  }
}
