import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { loadBundle } from './fake-hass';

/**
 * The built bundle (dist/liquid-home.js) with a picker playground: a fake hass with `?entities=<n>` entities (default 60),
 * areas, devices and a label registry, and no `ha-selector`, so every picker draws core's fallback. Nothing talks to Home
 * Assistant. window.__pickers: ready, hass, changes (every value-changed value), mount(kind, opts), editor(tag, config),
 * dialogLight(el) and dialogShadow(el) (the two dialog stand-ins of plan 2.8, opened with showModal), cancels (the cancel
 * events seen on the stand-ins), stage.
 *
 * Query: `?dir=rtl`, `?entities=<n>`.
 */
type El = HTMLElement & { hass?: HomeAssistant; value?: unknown; multiple?: boolean; domains?: string[]; label?: string; updateComplete?: Promise<unknown>; setConfig?(c: unknown): void };
const params = new URLSearchParams(location.search);
if (params.get('dir') === 'rtl') document.documentElement.dir = 'rtl';
const count = Number(params.get('entities') ?? 60);
const NOW = '2026-12-05T12:00:00+00:00';
const make = (id: string, state: string, attributes: Record<string, unknown>): HassEntity => ({ entity_id: id, state, attributes, last_changed: NOW, last_updated: NOW, context: { id, parent_id: null, user_id: null } }) as unknown as HassEntity;

const DOMAINS = ['light', 'switch', 'sensor', 'cover', 'fan', 'number', 'select', 'binary_sensor', 'climate', 'media_player'];
const states: Record<string, HassEntity> = {};
const entities: Record<string, unknown> = {};
for (let i = 0; i < count; i++) {
  const d = DOMAINS[i % DOMAINS.length]!;
  const id = `${d}.lh_fixture_${d}_${i}`;
  states[id] = make(id, d === 'sensor' ? String(i) : 'on', { friendly_name: `Fixture ${d} ${i}`, ...(d === 'select' ? { options: ['a', 'b'] } : {}), ...(d === 'number' ? { min: 0, max: 10, step: 1 } : {}) });
  entities[id] = { entity_id: id, platform: 'demo', area_id: i % 2 ? 'lh_fixture_area_a' : 'lh_fixture_area_b', device_id: `lh_fixture_device_${i % 3}` };
}
const hass = {
  states,
  entities,
  areas: { lh_fixture_area_a: { area_id: 'lh_fixture_area_a', name: 'Fixture area A' }, lh_fixture_area_b: { area_id: 'lh_fixture_area_b', name: 'Fixture area B' } },
  devices: Object.fromEntries([0, 1, 2].map((n) => [`lh_fixture_device_${n}`, { id: `lh_fixture_device_${n}`, name: `Fixture device ${n}`, area_id: 'lh_fixture_area_a' }])),
  language: 'en',
  locale: { language: 'en', number_format: 'language', time_format: 'language' },
  config: { unit_system: { temperature: '°C' } },
  themes: { darkMode: true },
  user: { id: 'user-1', is_admin: true },
  formatEntityState: (s: HassEntity) => s.state,
  callWS: async (msg: { type: string }) => (msg.type === 'config/label_registry/list' ? [{ label_id: 'lh_fixture_label', name: 'Fixture label', color: null, icon: null }] : []),
  callService: async () => undefined,
} as unknown as HomeAssistant;

const changes: unknown[] = [];
const cancels: string[] = [];
const stage = document.getElementById('stage')!;

function mount(kind: string, opts: { value?: unknown; multiple?: boolean; domains?: string[]; label?: string } = {}, into: HTMLElement = stage): El {
  const el = document.createElement(`liquid-home-${kind}-picker`) as El;
  el.hass = hass;
  el.label = opts.label ?? `${kind} picker`;
  if (opts.multiple) el.multiple = true;
  if (opts.domains) el.domains = opts.domains;
  if (opts.value !== undefined) el.value = opts.value;
  el.addEventListener('value-changed', (e) => changes.push((e as CustomEvent<{ value?: unknown }>).detail?.value));
  into.append(el);
  return el;
}

/** Stand-in 1 (plan 2.8): a plain light-DOM <dialog> with the picker as its child, opened with showModal(). */
function dialogLight(picker: El): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.id = 'light-dialog';
  d.addEventListener('cancel', () => cancels.push('light'));
  d.append(picker);
  document.body.append(d);
  d.showModal();
  return d;
}

/** Stand-in 2: a custom element whose shadow root holds <dialog><slot></slot></dialog>, the picker slotted in, opened with showModal(). */
class ShadowDialogHost extends HTMLElement {
  dialog!: HTMLDialogElement;
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>dialog{width:380px;background:#1c1c1c;color:#e1e1e1;border:1px solid #444}</style><dialog id="shadow-dialog"><slot></slot></dialog>';
    this.dialog = root.querySelector('dialog')!;
    this.dialog.addEventListener('cancel', () => cancels.push('shadow'));
  }
}
customElements.define('lh-fixture-dialog-host', ShadowDialogHost);
function dialogShadow(picker: El): ShadowDialogHost {
  const host = document.createElement('lh-fixture-dialog-host') as ShadowDialogHost;
  host.id = 'shadow-host';
  host.append(picker);
  document.body.append(host);
  host.dialog.showModal();
  return host;
}

/**
 * The first render of `n` fresh editors of `tag` on the page hass (the measure of plan 2.10): per editor the time from setConfig and
 * the hass assignment to the settled render of the editor and of every picker inside it, in ms. Each editor is removed again.
 */
async function editorRender(tag: string, config: Record<string, unknown>, n: number): Promise<number[]> {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    const e = document.createElement(tag) as El;
    e.setConfig?.(config);
    e.hass = hass;
    stage.append(e);
    await e.updateComplete;
    const pickers = (root: ParentNode): El[] => [...root.querySelectorAll('*')].flatMap((el) => [...(/^liquid-home-.*-(picker|field)$/.test(el.localName) ? [el as El] : []), ...(el.shadowRoot ? pickers(el.shadowRoot) : [])]);
    await Promise.all(pickers(e.shadowRoot ?? e).map((p) => p.updateComplete));
    await new Promise((r) => requestAnimationFrame(() => r(0)));
    out.push(performance.now() - t0);
    e.remove();
  }
  return out;
}

try {
  await loadBundle('liquid-home');
  // The editor code is behind getConfigElement (and defines the picker family): ask once.
  await (customElements.get('liquid-home-tile') as unknown as { getConfigElement(): Promise<HTMLElement> }).getConfigElement();
  for (const tag of ['liquid-home-entity-picker', 'liquid-home-icon-picker']) await customElements.whenDefined(tag);
  (window as unknown as { __pickers: unknown }).__pickers = {
    hass,
    changes,
    cancels,
    mount,
    stage,
    editorRender,
    dialogLight,
    dialogShadow,
    editor: (tag: string, config: Record<string, unknown>): El => {
      const e = document.createElement(tag) as El;
      e.hass = hass;
      e.setConfig?.(config);
      stage.append(e);
      return e;
    },
    ready: true,
  };
} catch (err) {
  console.error(err);
  throw err;
}
