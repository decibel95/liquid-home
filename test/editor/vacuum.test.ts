// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import '../../src/index';
import { CARD_TYPES, TAGS } from '../../src/const';
import { MOWER_ID, VACUUM_ID, mowerIn, vacuumIn } from '../cards/vacuum/fixtures';

/** The vacuum and mower editors: Setup, Controls (every option of the card) and Look. */

type AnyEl = HTMLElement & Record<string, any>;
type Cfg = Record<string, any>;

const hass = (language = 'en') =>
  ({
    states: { [VACUUM_ID]: vacuumIn('docked'), 'vacuum.nofan': vacuumIn('docked', { fan_speed_list: [] }, 'vacuum.nofan'), [MOWER_ID]: mowerIn('docked'), 'vacuum.protos': vacuumIn('docked', { fan_speed_list: ['constructor', '__proto__', 'Turbo'] }, 'vacuum.protos') },
    entities: {},
    devices: {},
    language,
    locale: { language },
    themes: {},
    config: { unit_system: { temperature: '°C' } },
  }) as unknown as HomeAssistant;

const mounted: AnyEl[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

async function mount(tag: string, config: Cfg, language = 'en') {
  const el = document.createElement(tag) as AnyEl;
  const fired: Cfg[] = [];
  el.addEventListener('config-changed', (e) => fired.push((e as CustomEvent).detail.config));
  el.hass = hass(language);
  el.setConfig(config);
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return { el, fired, last: () => fired[fired.length - 1] };
}

const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (n: Element) => n.textContent!.replace(/\s+/g, ' ').trim();
const tab = async (el: AnyEl, label: string) => {
  const t = $$(el, '[role=tab]').find((x) => text(x) === label);
  if (!t) throw new Error(`no tab ${label}: ${$$(el, '[role=tab]').map(text).join('|')}`);
  t.click();
  await el.updateComplete;
};
const sw = (el: AnyEl, label: string) => {
  const b = $$(el, 'button[role=switch]').find((x) => x.getAttribute('aria-label') === label);
  if (!b) throw new Error(`no switch ${label}: ${$$(el, 'button[role=switch]').map((x) => x.getAttribute('aria-label')).join('|')}`);
  return b as HTMLButtonElement;
};
const radio = (el: AnyEl, label: string) => $$(el, 'button[role=radio]').find((x) => text(x) === label) as HTMLButtonElement;
const pick = (el: AnyEl, value: string) => $$(el, 'liquid-home-entity-picker')[0].dispatchEvent(new CustomEvent('value-changed', { detail: { value } }));

describe('vacuum editor', () => {
  const base = { type: CARD_TYPES.vacuum, entity: VACUUM_ID };

  it('has the tab row Setup, Controls and Look, with the entity picker on the vacuum domain', async () => {
    const { el } = await mount(TAGS.vacuumEditor, base);
    expect($$(el, '[role=tab]').map(text)).toEqual(['Setup', 'Controls', 'Actions', 'Look']);
    const picker = $$(el, 'liquid-home-entity-picker')[0] as AnyEl;
    expect(picker.domains).toEqual(['vacuum']);
    expect(picker.value).toBe(VACUUM_ID);
  });

  it('offers every option of the card on the Controls tab, in the card defaults', async () => {
    const { el } = await mount(TAGS.vacuumEditor, base);
    await tab(el, 'Controls');
    expect($$(el, '[role=radio]').map((b) => `${text(b)}:${b.getAttribute('aria-checked')}`)).toEqual(['Compact:false', 'Default:true']);
    expect($$(el, 'button[role=switch]').map((b) => `${b.getAttribute('aria-label')}:${b.getAttribute('aria-checked')}`)).toEqual([
      'Return to dock button:true',
      'Fan speed chip:true',
      'Battery in the sub line:true',
    ]);
    const pickers = $$(el, 'liquid-home-entity-picker') as AnyEl[];
    expect(pickers.length).toBe(1);
    expect(pickers[0].domains).toEqual(['sensor']);
    expect(pickers[0].value).toBeUndefined();
  });

  it('writes only what differs from the defaults', async () => {
    const { el, last } = await mount(TAGS.vacuumEditor, base);
    await tab(el, 'Controls');
    radio(el, 'Compact').click();
    expect(last()).toEqual({ ...base, size: 'compact', config_version: 1 });
    sw(el, 'Return to dock button').click();
    expect(last()).toMatchObject({ size: 'compact', dock: false });
    await el.updateComplete;
    sw(el, 'Fan speed chip').click();
    expect(last()).toMatchObject({ fan: false });
    await el.updateComplete;
    sw(el, 'Battery in the sub line').click();
    expect(last()).toMatchObject({ size: 'compact', dock: false, fan: false, battery: false });
    await el.updateComplete;
    // back to the defaults: nothing but the identity is written
    radio(el, 'Default').click();
    sw(el, 'Return to dock button').click();
    await el.updateComplete;
    sw(el, 'Fan speed chip').click();
    await el.updateComplete;
    sw(el, 'Battery in the sub line').click();
    expect(last()).toEqual({ ...base, config_version: 1 });
  });

  it('sets and clears the battery sensor', async () => {
    const { el, last } = await mount(TAGS.vacuumEditor, base);
    await tab(el, 'Controls');
    pick(el, 'sensor.vac_pack');
    expect(last()).toMatchObject({ battery_entity: 'sensor.vac_pack' });
    await el.updateComplete;
    pick(el, '');
    expect(last()).toEqual({ ...base, config_version: 1 });
  });

  it('shows the fan switch off and disabled for a vacuum with no fan speeds', async () => {
    const { el } = await mount(TAGS.vacuumEditor, { type: CARD_TYPES.vacuum, entity: 'vacuum.nofan' });
    await tab(el, 'Controls');
    const fan = sw(el, 'Fan speed chip');
    expect(fan.disabled).toBe(true);
    expect(fan.getAttribute('aria-checked')).toBe('false');
    expect(text(el.shadowRoot as unknown as Element)).toContain('This vacuum lists no fan speeds.');
  });

  it('lists the fan speeds with a label field each, the placeholder being the default label', async () => {
    const { el } = await mount(TAGS.vacuumEditor, base);
    await tab(el, 'Controls');
    expect(text($$(el, '[role=group]')[0].querySelector('.lbl')!)).toBe('Fan speed labels');
    const fields = $$(el, 'input[data-fan]') as HTMLInputElement[];
    expect(fields.map((f) => f.dataset.fan)).toEqual(['Silent', 'Standard', 'Medium', 'Turbo']);
    expect(fields.map((f) => f.placeholder)).toEqual(['Silent', 'Standard', 'Medium', 'Turbo']);
    expect(fields.map((f) => f.value)).toEqual(['', '', '', '']);
  });

  it('a speed named constructor or __proto__ starts empty and is written as an own key', async () => {
    const { el, last } = await mount(TAGS.vacuumEditor, { type: CARD_TYPES.vacuum, entity: 'vacuum.protos' });
    await tab(el, 'Controls');
    const field = (raw: string) => $$(el, 'input[data-fan]').find((f) => (f as HTMLInputElement).dataset.fan === raw) as HTMLInputElement;
    expect($$(el, 'input[data-fan]').map((f) => (f as HTMLInputElement).value)).toEqual(['', '', '']);
    field('constructor').value = 'Ctor';
    field('constructor').dispatchEvent(new Event('change'));
    await el.updateComplete;
    field('__proto__').value = 'Proto';
    field('__proto__').dispatchEvent(new Event('change'));
    await el.updateComplete;
    const labels = last().fan_labels;
    expect(Object.keys(labels)).toEqual(['constructor', '__proto__']);
    expect(Object.getPrototypeOf(labels)).toBe(Object.prototype);
    expect(Object.values(labels)).toEqual(['Ctor', 'Proto']);
    expect(field('__proto__').value).toBe('Proto');
    field('__proto__').value = '';
    field('__proto__').dispatchEvent(new Event('change'));
    expect(Object.keys(last().fan_labels)).toEqual(['constructor']);
  });

  it('shows no label section for a vacuum without fan speeds', async () => {
    const { el } = await mount(TAGS.vacuumEditor, { type: CARD_TYPES.vacuum, entity: 'vacuum.nofan' });
    await tab(el, 'Controls');
    expect($$(el, 'input[data-fan]')).toHaveLength(0);
    expect(text(el.shadowRoot as unknown as Element)).not.toContain('Fan speed labels');
  });

  it('writes fan_labels: a label sets a key, a blank removes it, an empty map removes the option', async () => {
    const { el, last } = await mount(TAGS.vacuumEditor, { ...base, fan_labels: { Medium: 'Mid' } });
    await tab(el, 'Controls');
    const field = (raw: string) => $$(el, 'input[data-fan]').find((f) => (f as HTMLInputElement).dataset.fan === raw) as HTMLInputElement;
    expect(field('Medium').value).toBe('Mid');
    field('Turbo').value = '  Boost ';
    field('Turbo').dispatchEvent(new Event('change'));
    expect(last()).toMatchObject({ fan_labels: { Medium: 'Mid', Turbo: 'Boost' } });
    await el.updateComplete;
    field('Medium').value = '';
    field('Medium').dispatchEvent(new Event('change'));
    expect(last().fan_labels).toEqual({ Turbo: 'Boost' });
    await el.updateComplete;
    field('Turbo').value = '';
    field('Turbo').dispatchEvent(new Event('change'));
    expect('fan_labels' in last()).toBe(false);
  });

  it('shows the Dutch default label as the placeholder', async () => {
    const { el } = await mount(TAGS.vacuumEditor, base, 'nl');
    await tab(el, 'Bediening');
    const fields = $$(el, 'input[data-fan]') as HTMLInputElement[];
    expect(fields.map((f) => f.placeholder)).toEqual(['Stil', 'Standaard', 'Gemiddeld', 'Turbo']);
  });

  it('keeps the controls when the entity changes to another vacuum', async () => {
    const { el, last } = await mount(TAGS.vacuumEditor, { ...base, size: 'compact', fan: false });
    pick(el, 'vacuum.nofan');
    expect(last()).toMatchObject({ entity: 'vacuum.nofan', size: 'compact', fan: false });
  });

  it('has the name field and the Look tab', async () => {
    const { el, last } = await mount(TAGS.vacuumEditor, base);
    const name = el.shadowRoot!.querySelector('input[type=text]') as HTMLInputElement;
    name.value = 'Robo';
    name.dispatchEvent(new Event('change'));
    expect(last()).toMatchObject({ name: 'Robo' });
    await tab(el, 'Look');
    expect($$(el, '[role=radio]').length).toBeGreaterThan(2);
  });

  it('speaks Dutch', async () => {
    const { el } = await mount(TAGS.vacuumEditor, base, 'nl');
    await tab(el, 'Bediening');
    expect($$(el, 'button[role=switch]').map((b) => b.getAttribute('aria-label'))).toEqual(['Knop Terug naar dock', 'Ventilatorchip', 'Batterij in de ondertitel']);
  });
});

describe.each([
  [TAGS.vacuumEditor, CARD_TYPES.vacuum, VACUUM_ID, 'vacuum'],
  [TAGS.mowerEditor, CARD_TYPES.mower, MOWER_ID, 'mower'],
])('%s actions tab', (tag, type, entity, card) => {
  it('has a Tap and a Hold block, with the help link of the tab on the actions anchor', async () => {
    const { el } = await mount(tag, { type, entity });
    await tab(el, 'Actions');
    const blocks = $$(el, 'liquid-home-action-editor') as AnyEl[];
    expect(blocks.map((b) => b.dataset.key)).toEqual(['tap_action', 'hold_action']);
    expect(blocks.map((b) => b.spec.fallback)).toEqual(['more-info', 'none']);
    expect(blocks.map((b) => b.spec.options)).toEqual([['more-info', 'navigate', 'url', 'perform-action', 'none'], ['more-info', 'navigate', 'url', 'perform-action', 'none']]);
    expect(blocks.every((b) => b.card === card)).toBe(true);
    expect($$(el, 'a.help')[0].getAttribute('href')).toMatch(new RegExp(`/cards/${card}#${card}-actions$`));
  });

  it('writes a changed action and nothing for the default', async () => {
    const { el, fired, last } = await mount(tag, { type, entity });
    await tab(el, 'Actions');
    const [tap, hold] = $$(el, 'liquid-home-action-editor') as AnyEl[];
    tap.dispatchEvent(new CustomEvent('value-changed', { detail: { value: { action: 'navigate', navigation_path: '/x' } } }));
    expect(last()).toMatchObject({ tap_action: { action: 'navigate', navigation_path: '/x' } });
    hold.dispatchEvent(new CustomEvent('value-changed', { detail: { value: 'more-info' } }));
    expect(last()).toMatchObject({ hold_action: 'more-info', tap_action: { action: 'navigate' } });
    tap.dispatchEvent(new CustomEvent('value-changed', { detail: { value: undefined } }));
    hold.dispatchEvent(new CustomEvent('value-changed', { detail: { value: undefined } }));
    expect(last()).toEqual({ type, entity, config_version: 1 });
    expect(fired.length).toBe(4);
  });
});

describe('mower editor', () => {
  const base = { type: CARD_TYPES.mower, entity: MOWER_ID };

  it('has the tab row and the lawn_mower picker', async () => {
    const { el } = await mount(TAGS.mowerEditor, base);
    expect($$(el, '[role=tab]').map(text)).toEqual(['Setup', 'Controls', 'Actions', 'Look']);
    expect(($$(el, 'liquid-home-entity-picker')[0] as AnyEl).domains).toEqual(['lawn_mower']);
  });

  it('offers size, the dock button, the battery and the battery sensor, and no fan chip', async () => {
    const { el } = await mount(TAGS.mowerEditor, base);
    await tab(el, 'Controls');
    expect($$(el, '[role=radio]').map((b) => `${text(b)}:${b.getAttribute('aria-checked')}`)).toEqual(['Compact:false', 'Default:true']);
    expect($$(el, 'button[role=switch]').map((b) => `${b.getAttribute('aria-label')}:${b.getAttribute('aria-checked')}`)).toEqual(['Dock button:true', 'Battery in the sub line:true']);
    expect($$(el, 'liquid-home-entity-picker').length).toBe(1);
  });

  it('writes only what differs from the defaults', async () => {
    const { el, last } = await mount(TAGS.mowerEditor, base);
    await tab(el, 'Controls');
    radio(el, 'Compact').click();
    expect(last()).toEqual({ ...base, size: 'compact', config_version: 1 });
    sw(el, 'Dock button').click();
    await el.updateComplete;
    sw(el, 'Battery in the sub line').click();
    expect(last()).toMatchObject({ size: 'compact', dock: false, battery: false });
    await el.updateComplete;
    pick(el, 'sensor.mower_pack');
    expect(last()).toMatchObject({ battery_entity: 'sensor.mower_pack' });
  });
});
