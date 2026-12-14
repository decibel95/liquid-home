// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import '../../src/index';
import { allFixtures, makeHass } from './fixtures';

// 0.14.0 editor parity, piece C: the tile editor has Sensors and Controls sections that compose the base editor.

const K = 'climate.keuken_airco';
type AnyEl = HTMLElement & Record<string, any>;
const base = { type: 'custom:liquid-climate-tile', entity: K };

const flush = async (ed: AnyEl) => {
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await ed.updateComplete;
  }
};

async function editor(config: Record<string, unknown>) {
  const out: Record<string, any>[] = [];
  const ed = document.createElement('liquid-climate-tile-editor') as unknown as AnyEl;
  ed.setConfig(config);
  ed.hass = makeHass(allFixtures, '°C');
  ed.addEventListener('config-changed', (e) => out.push((e as CustomEvent).detail.config));
  document.body.append(ed);
  await flush(ed);
  return { ed, last: () => out[out.length - 1], out };
}

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const $$ = <T extends Element = HTMLElement>(ed: AnyEl, sel: string) => [...ed.shadowRoot!.querySelectorAll<T>(sel)];
const input = (ed: AnyEl, label: string) => ed.shadowRoot!.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const type = (el: HTMLInputElement, value: string) => {
  el.value = value;
  el.dispatchEvent(new Event('change'));
};

function sensorRow(ed: AnyEl, name: string) {
  const row = $$(ed, '.row').find((r) => text(r.querySelector('.name')) === name)!;
  const change = [...row.querySelectorAll('button')].find((b) => text(b) === 'Change') as HTMLButtonElement;
  return { row, change, sw: row.querySelector('button.sw') as HTMLButtonElement };
}
const pill = (ed: AnyEl, label: string) => $$<HTMLButtonElement>(ed, 'button.pill').find((b) => text(b).startsWith(label))!;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('tile editor: Sensors and Controls sections', () => {
  it('shows both sections before Look, each controls part once', async () => {
    const { ed } = await editor(base);
    const heads = $$(ed, '.lblrow .lbl').map(text);
    const at = (s: string) => heads.indexOf(s);
    expect(at('Sensors')).toBeGreaterThan(-1);
    expect(at('Controls')).toBeGreaterThan(at('Sensors'));
    expect(at('Look')).toBeGreaterThan(at('Controls'));
    expect(heads.filter((h) => h === 'Status rows under the dial')).toHaveLength(1);
    expect($$(ed, 'a.help[href$="#climate-tile-sensors"]')).toHaveLength(1);
    expect($$(ed, 'a.help[href$="#climate-tile-write-delay"]')).toHaveLength(1);
    expect(text($$(ed, '.hint').find((h) => text(h).includes('apply to the dial'))!)).not.toContain('YAML');
  });

  it('sets a sensor, switches it off and on again', async () => {
    const { ed, last } = await editor(base);
    sensorRow(ed, 'Humidity').change.click();
    await flush(ed);
    type(input(ed, 'Humidity entity'), 'sensor.x_humidity');
    expect(last().sensors.humidity).toEqual('sensor.x_humidity');
    await flush(ed);
    sensorRow(ed, 'Humidity').sw.click();
    await flush(ed);
    expect(last().sensors.humidity).toBe(false);
    sensorRow(ed, 'Humidity').sw.click();
    await flush(ed);
    expect(last().sensors.humidity).toBe('sensor.x_humidity');
  });

  it('round trips energy and health lists and does not offer the window contact', async () => {
    const health = [{ entity: 'binary_sensor.h1', name: 'Unit' }, 'sensor.h2'];
    const energy = ['sensor.e_heat', 'sensor.e_cool'];
    const { ed, last } = await editor({ ...base, sensors: { energy, health } });
    sensorRow(ed, 'Unit').change.click();
    await flush(ed);
    expect([1, 2].map((n) => input(ed, `Unit health entity ${n}`).value)).toEqual(['binary_sensor.h1', 'sensor.h2']);
    type(ed.shadowRoot!.querySelector('#lc-add-health') as HTMLInputElement, 'sensor.h3');
    expect(last().sensors.health).toEqual([...health, 'sensor.h3']);
    expect(last().sensors.energy).toEqual(energy);
    expect($$(ed, '.row .name').map(text)).not.toContain('Window');
  });

  it('writes controls modes and the switches', async () => {
    const { ed, last } = await editor({ ...base, controls: { modes: ['off', 'heat', 'cool'] } });
    pill(ed, 'Heat').click();
    await flush(ed);
    expect(last().controls.modes).toEqual(['off', 'cool']);
    const swing = $$<HTMLButtonElement>(ed, 'button.sw').find((b) => b.getAttribute('aria-label') === 'Vertical swing')!;
    const was = swing.getAttribute('aria-checked') === 'true';
    swing.click();
    await flush(ed);
    expect(last().controls.swing).toBe(!was);
  });

  it('edits status rows', async () => {
    const { ed, last } = await editor({ ...base, status_entities: [{ entity: 'sensor.a' }, { entity: 'sensor.b', name: 'B' }] });
    (ed.shadowRoot!.querySelector('button[aria-label="Remove status row"]') as HTMLButtonElement).click();
    await flush(ed);
    expect(last().status_entities).toEqual([{ entity: 'sensor.b', name: 'B' }]);
  });

  it('keeps keys the editor does not know through an edit', async () => {
    const { ed, last } = await editor({ ...base, future_key: { a: 1 }, controls: { modes: ['off', 'heat'], extra: true }, sensors: { humidity: 'auto', extra_role: 'sensor.q' } });
    pill(ed, 'Cool').click();
    await flush(ed);
    expect(last().future_key).toEqual({ a: 1 });
    expect(last().controls.extra).toBe(true);
    expect(last().sensors.extra_role).toBe('sensor.q');
  });
});
