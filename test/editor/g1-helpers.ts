import { expect, vi } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import '../../src/editor/pickers';

export type AnyEl = HTMLElement & Record<string, any>;
export type Cfg = Record<string, any>;

export const entity = (entity_id: string, state: string, attributes: Record<string, unknown> = {}) =>
  ({ entity_id, state, attributes, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

export function hass(states: HassEntity[] = [], language = 'en'): HomeAssistant {
  return {
    states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
    entities: {},
    devices: {},
    language,
    locale: { language },
    config: { unit_system: { temperature: '°C' } },
    themes: { darkMode: true },
    callService: vi.fn(),
  } as unknown as HomeAssistant;
}

const mounted: AnyEl[] = [];
export const cleanup = () => {
  for (const el of mounted.splice(0)) el.remove();
};

/** Define the editor tag when the test file imported only its class, and mount it with `config`. */
export async function mount(tag: string, cls: CustomElementConstructor, config: Cfg, h: HomeAssistant = hass()) {
  if (!customElements.get(tag)) customElements.define(tag, cls);
  const el = document.createElement(tag) as AnyEl;
  const fired: Cfg[] = [];
  el.addEventListener('config-changed', (e) => fired.push((e as CustomEvent).detail.config));
  el.hass = h;
  el.setConfig(config);
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return { el, fired, last: () => fired[fired.length - 1]! };
}

export const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
export const text = (n: Element | null | undefined) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
export const button = (el: AnyEl, label: string) => {
  const b = $$(el, 'button').find((x) => text(x) === label || x.getAttribute('aria-label') === label);
  if (!b) throw new Error(`no button "${label}": ${$$(el, 'button').map((x) => text(x) || x.getAttribute('aria-label')).join(' | ')}`);
  return b as HTMLButtonElement;
};
export async function click(el: AnyEl, b: HTMLElement) {
  b.click();
  await el.updateComplete;
}
export async function openTab(el: AnyEl, name: string) {
  await click(el, $$(el, '[role="tab"]').find((t) => text(t) === name)!);
}
export const tabs = (el: AnyEl) => $$(el, '[role="tab"]').map(text);
export type Picker = HTMLElement & { domains?: string[]; exclude?: string[]; value?: string; label: string; hint?: string };
export const pickers = (el: AnyEl, kind = 'entity') => $$(el, `liquid-home-${kind}-picker`) as Picker[];
export async function pick(el: AnyEl, picker: Picker, id: string | undefined) {
  picker.dispatchEvent(new CustomEvent('value-changed', { detail: { value: id }, bubbles: true, composed: true }));
  await el.updateComplete;
}
export async function type(el: AnyEl, input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('change'));
  await el.updateComplete;
}
export const field = (el: AnyEl, label: string) => $$(el, 'label.field, .field').find((f) => text(f.querySelector('.lbl')) === label);
export const seg = (el: AnyEl, label: string) => $$(el, '.seg').find((s) => s.getAttribute('aria-label') === label)!;
export const segButton = (el: AnyEl, label: string, value: string) => [...seg(el, label).querySelectorAll('button')].find((b) => text(b) === value) as HTMLButtonElement;
export const sw = (el: AnyEl, label: string) => $$(el, 'button.sw').find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement;
export const actionBlocks = (el: AnyEl) => $$(el, 'liquid-home-action-editor').map((b) => (b as AnyEl).dataset.key);
export { expect };
