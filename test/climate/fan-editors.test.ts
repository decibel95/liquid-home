// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import '../../src/index';
import { AREAS, FLOORS, allFixtures, makeHass, mergeFixtures } from './fixtures';

const K = 'climate.keuken_airco'; // has fan modes
const NO_FAN = 'climate.no_fan'; // fan_modes listed, no FAN_MODE feature
type AnyEl = HTMLElement & Record<string, any>;

afterEach(() => {
  document.body.innerHTML = '';
});

async function editor(tag: string, config: Record<string, unknown>, language?: string) {
  const out: Record<string, any>[] = [];
  const ed = document.createElement(tag) as unknown as AnyEl;
  ed.setConfig(config);
  const hass = makeHass(mergeFixtures(allFixtures));
  hass.areas = structuredClone(AREAS);
  hass.floors = structuredClone(FLOORS);
  if (language) hass.language = language;
  ed.hass = hass;
  ed.addEventListener('config-changed', (e) => out.push((e as CustomEvent).detail.config));
  document.body.append(ed);
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await ed.updateComplete;
  }
  const $$ = (sel: string) => [...ed.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
  const sw = () => $$('[role=switch]').find((b) => b.getAttribute('aria-label') === (language === 'nl' ? 'Ventilatorstanden' : 'Fan modes')) as HTMLButtonElement;
  const radio = (label: string) => $$('[role=radio]').find((b) => b.textContent!.trim() === label) as HTMLButtonElement;
  return { ed, sw, radio, out, last: () => out[out.length - 1] };
}

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

const cases: [string, Record<string, unknown>, Record<string, unknown>][] = [
  ['liquid-climate-tile-editor', { type: 'custom:liquid-climate-tile', entity: K }, { type: 'custom:liquid-climate-tile', entity: NO_FAN }],
  ['liquid-climate-cluster-editor', { type: 'custom:liquid-climate-cluster', entities: [K] }, { type: 'custom:liquid-climate-cluster', entities: [NO_FAN] }],
];

for (const [tag, config, noFan] of cases) {
  describe(tag, () => {
    it('has a Fan modes switch, off by default, with its hint', async () => {
      const { sw } = await editor(tag, config);
      expect(sw()).not.toBeNull();
      expect(sw().getAttribute('aria-checked')).toBe('false');
      expect(sw().disabled).toBe(false);
      expect(text(sw().closest('.row')!.querySelector('.hint'))).toBe('A row of fan mode buttons. Narrow cards show one chip.');
    });

    it('turning it on saves show_fan_modes: true, off again drops it', async () => {
      const { ed, sw, last } = await editor(tag, config);
      sw().click();
      expect(last().show_fan_modes).toBe(true);
      expect(last()).not.toHaveProperty('fan_labels');
      await ed.updateComplete;
      sw().click();
      expect(last()).not.toHaveProperty('show_fan_modes');
    });

    it('offers Automatic (default) and Full for the labels; Full is saved, Automatic drops it', async () => {
      const { ed, radio, last } = await editor(tag, config);
      expect(radio('Automatic').getAttribute('aria-checked')).toBe('true');
      expect(radio('Full').getAttribute('aria-checked')).toBe('false');
      radio('Full').click();
      expect(last().fan_labels).toBe('full');
      await ed.updateComplete;
      radio('Automatic').click();
      expect(last()).not.toHaveProperty('fan_labels');
    });

    it('shows a saved option', async () => {
      const { sw, radio } = await editor(tag, { ...config, show_fan_modes: true, fan_labels: 'full' });
      expect(sw().getAttribute('aria-checked')).toBe('true');
      expect(radio('Full').getAttribute('aria-checked')).toBe('true');
    });

    it('the switch is disabled and off when no entity offers fan modes, whatever the YAML says', async () => {
      const { sw } = await editor(tag, { ...noFan, show_fan_modes: true });
      expect(sw().disabled).toBe(true);
      expect(sw().getAttribute('aria-checked')).toBe('false');
      expect(text(sw().closest('.row')!.querySelector('.hint'))).toBe('Not supported by this entity');
    });

    it('speaks Dutch and Polish', async () => {
      const nl = await editor(tag, config, 'nl');
      expect(nl.sw()).not.toBeNull();
      expect(nl.radio('Automatisch')).toBeDefined();
      expect(nl.radio('Volledig')).toBeDefined();
      document.body.innerHTML = '';
      const pl = await editor(tag, config, 'pl');
      const label = [...pl.ed.shadowRoot!.querySelectorAll('[role=switch]')].map((b) => b.getAttribute('aria-label'));
      expect(label).toContain('Tryby wentylatora');
    });
  });
}

describe('liquid-climate-cluster-editor rooms', () => {
  it('says how many rooms offer fan modes when only some do', async () => {
    const { sw } = await editor('liquid-climate-cluster-editor', { type: 'custom:liquid-climate-cluster', entities: [K, NO_FAN] });
    expect(sw().disabled).toBe(false);
    expect(text(sw().closest('.row')!.querySelector('.hint'))).toBe('1 of 2 rooms');
  });

  it('keeps the Swing switch of the controls working', async () => {
    const { ed, last } = await editor('liquid-climate-cluster-editor', { type: 'custom:liquid-climate-cluster', entities: [K] });
    const swing = [...ed.shadowRoot!.querySelectorAll('[role=switch]')].find((b) => b.getAttribute('aria-label') === 'Vertical swing') as HTMLButtonElement | undefined;
    expect(swing).toBeDefined();
    swing!.click();
    expect(last().controls).toMatchObject({ swing: false });
    expect(last()).not.toHaveProperty('show_fan_modes');
  });
});
