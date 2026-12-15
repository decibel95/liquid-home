// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import '../../src/index';
import { CARD_TYPES, DOCS_URL, TAGS } from '../../src/const';
import { AREA, makeHass } from '../cards/room/helpers';

type AnyEl = HTMLElement & Record<string, any>;

const mounted: AnyEl[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

async function mount(config: Record<string, unknown>) {
  const el = document.createElement(TAGS.roomEditor) as AnyEl;
  const fired: Record<string, any>[] = [];
  el.addEventListener('config-changed', (e) => fired.push((e as CustomEvent).detail.config));
  el.hass = makeHass().hass;
  el.setConfig(config);
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return { el, last: () => fired[fired.length - 1], fired };
}
const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (n: Element) => n.textContent!.replace(/\s+/g, ' ').trim();
const radio = (el: AnyEl, label: string) => $$(el, 'button[role="radio"]').find((b) => text(b) === label) as HTMLButtonElement;
const pathInput = (el: AnyEl) => $$(el, 'input').find((i) => i.getAttribute('aria-label') === 'Navigation path') as HTMLInputElement | undefined;
const base = { type: CARD_TYPES.room, source: 'area', area: AREA, config_version: 1 };

describe('room editor layout', () => {
  it('offers Full and Compact, Full selected for a config without layout', async () => {
    const { el } = await mount(base);
    expect(radio(el, 'Full').getAttribute('aria-checked')).toBe('true');
    expect(radio(el, 'Compact').getAttribute('aria-checked')).toBe('false');
    expect($$(el, 'a.help').map((a) => a.getAttribute('href'))).toContain(`${DOCS_URL}/cards/room#room-layout`);
  });

  it('shows the layout hint under the choice', async () => {
    const { el } = await mount(base);
    expect($$(el, '.hint').map(text)).toContain('Compact: one tile for a home overview.');
  });

  it('the navigation path field is shown for compact only', async () => {
    expect(pathInput((await mount(base)).el)).toBeUndefined();
    expect(pathInput((await mount({ ...base, layout: 'full', navigation_path: '/x' })).el)).toBeUndefined();
    const { el } = await mount({ ...base, layout: 'compact' });
    expect(pathInput(el)).toBeDefined();
    expect($$(el, 'a.help').map((a) => a.getAttribute('href'))).toContain(`${DOCS_URL}/cards/room#room-navigation-path`);
  });

  it('choosing Compact writes layout: compact; choosing Full writes it away', async () => {
    const { el, last } = await mount(base);
    radio(el, 'Compact').click();
    await el.updateComplete;
    expect(last()).toEqual({ ...base, layout: 'compact' });
    expect(radio(el, 'Compact').getAttribute('aria-checked')).toBe('true');
    radio(el, 'Full').click();
    await el.updateComplete;
    expect(last()).toEqual(base);
    expect(last()).not.toHaveProperty('layout');
  });

  it('the path is written trimmed, and cleared when emptied; it is dropped again with Full', async () => {
    const { el, last } = await mount({ ...base, layout: 'compact' });
    const input = pathInput(el)!;
    input.value = '  /lovelace/living-room ';
    input.dispatchEvent(new Event('change'));
    await el.updateComplete;
    expect(last()).toEqual({ ...base, layout: 'compact', navigation_path: '/lovelace/living-room' });
    expect(pathInput(el)!.value).toBe('/lovelace/living-room');
    radio(el, 'Full').click();
    await el.updateComplete;
    expect(last()).toEqual(base);
    radio(el, 'Compact').click();
    await el.updateComplete;
    const again = pathInput(el)!;
    again.value = '   ';
    again.dispatchEvent(new Event('change'));
    await el.updateComplete;
    expect(last()).toEqual({ ...base, layout: 'compact' });
  });
});
