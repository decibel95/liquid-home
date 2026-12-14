// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import '../../src/index';
import { normalizeBadgeConfig, sheetConfig } from '../../src/climate/config';
import { allFixtures, makeHass, mergeFixtures } from './fixtures';
import { TRV, trvFixtures } from './fixtures/trv';
import type { HomeAssistant } from '../../src/climate/types';

// 0.14.0 badge editor: Sensors (window included), Controls, status rows, write delay and hold.

const K = 'climate.keuken_airco';
const base = { type: 'custom:liquid-climate-badge', entity: K };
type AnyEl = HTMLElement & Record<string, any>;

const f = mergeFixtures(allFixtures, trvFixtures);
const hassWithRegistry = (): HomeAssistant => {
  const hass = makeHass(f, '°C');
  hass.callWS = (async (msg: Record<string, unknown>) => {
    if (msg.type === 'config/entity_registry/list') return Object.entries(f.registry).map(([entity_id, x]) => ({ entity_id, ...x }));
    throw new Error('unsupported');
  }) as HomeAssistant['callWS'];
  return hass;
};

const flush = async (ed: AnyEl) => {
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await ed.updateComplete;
  }
};

async function editor(config: Record<string, unknown>) {
  const out: Record<string, any>[] = [];
  const ed = document.createElement('liquid-climate-badge-editor') as unknown as AnyEl;
  ed.setConfig(config);
  ed.hass = hassWithRegistry();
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
const names = (ed: AnyEl) => $$(ed, '.row .name').map(text);
const radios = (ed: AnyEl, group: string) => $$(ed, `[role=radiogroup][aria-label="${group}"] [role=radio]`);
const checked = (ed: AnyEl, group: string) => radios(ed, group).filter((r) => r.getAttribute('aria-checked') === 'true').map(text);
function sensorRow(ed: AnyEl, name: string) {
  const row = $$(ed, '.row').find((r) => text(r.querySelector('.name')) === name)!;
  const change = [...row.querySelectorAll('button')].find((b) => text(b) === 'Change') as HTMLButtonElement;
  return { row, change, sw: row.querySelector('button.sw') as HTMLButtonElement };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('badge editor: sections', () => {
  it('has Sensors, Controls and Look headings in that order', async () => {
    const { ed } = await editor(base);
    const heads = $$(ed, '.lblrow .lbl').map(text);
    expect(heads.indexOf('Sensors')).toBeGreaterThan(-1);
    expect(heads.indexOf('Controls')).toBeGreaterThan(heads.indexOf('Sensors'));
    expect(heads.indexOf('Look')).toBeGreaterThan(heads.indexOf('Controls'));
  });

  it('lists window and battery before the other sensors', async () => {
    const { ed } = await editor({ ...base, entity: TRV.sonoff });
    const all = names(ed);
    expect(all.indexOf('Window contact')).toBeLessThan(all.indexOf('Battery'));
    expect(all.indexOf('Battery')).toBeLessThan(all.indexOf('Humidity'));
  });

  it('shows the window contact, battery and valve of a radiator valve, and writes a window change', async () => {
    const { ed, last } = await editor({ ...base, entity: TRV.sonoff });
    expect(names(ed)).toEqual(expect.arrayContaining(['Window contact', 'Battery', 'Valve position']));
    sensorRow(ed, 'Window contact').change.click();
    await flush(ed);
    type(input(ed, 'Window contact entity'), 'binary_sensor.other');
    expect(last().sensors.window).toBe('binary_sensor.other');
    await flush(ed);
    sensorRow(ed, 'Window contact').sw.click();
    expect(last().sensors).toMatchObject({ window: false });
  });

  it('health list round trip: add a row, switch off and on again', async () => {
    const health = [{ entity: 'binary_sensor.h1', name: 'Unit' }, 'sensor.h2'];
    const { ed, last } = await editor({ ...base, sensors: { health } });
    sensorRow(ed, 'Unit').change.click();
    await flush(ed);
    expect([1, 2].map((n) => input(ed, `Unit health entity ${n}`).value)).toEqual(['binary_sensor.h1', 'sensor.h2']);
    type(ed.shadowRoot!.querySelector('#lc-add-health') as HTMLInputElement, 'sensor.h3');
    expect(last().sensors.health).toEqual([...health, 'sensor.h3']);
    await flush(ed);
    sensorRow(ed, 'Unit').sw.click();
    expect(last().sensors.health).toBe(false);
    await flush(ed);
    sensorRow(ed, 'Unit health').sw.click();
    expect(last().sensors.health).toEqual([...health, 'sensor.h3']);
  });
});

describe('badge editor: controls and status rows', () => {
  it('modes and toggles write controls', async () => {
    const { ed, last } = await editor(base);
    const pill = $$(ed, 'button.pill').find((p) => text(p) === 'Heat')!;
    expect(pill.getAttribute('aria-pressed')).toBe('true');
    pill.click();
    expect(last().controls.modes).not.toContain('heat');
    expect(last().controls.modes).toContain('cool');
    await flush(ed);
    const fan = ed.shadowRoot!.querySelector<HTMLElement>('button.sw[aria-label="Fan ring"]')!;
    const was = fan.getAttribute('aria-checked') === 'true';
    fan.click();
    expect(last().controls.fan).toBe(!was);
  });

  it('adds, edits and drops a status row', async () => {
    const { ed, last } = await editor(base);
    $$(ed, 'button.dashed')[0].click();
    await flush(ed);
    type(input(ed, 'Status entity'), 'sensor.a');
    expect(last().status_entities).toEqual([{ entity: 'sensor.a' }]);
    await flush(ed);
    (ed.shadowRoot!.querySelector('button[aria-label="Remove status row"]') as HTMLButtonElement).click();
    expect(last().status_entities ?? []).toEqual([]);
  });
});

describe('badge editor: write delay and hold', () => {
  it('shows custom values as an extra segment and writes the number field', async () => {
    const { ed, last } = await editor({ ...base, write_delay: 2, write_hold: 120 });
    expect(checked(ed, 'Write delay')).toEqual(['2 s']);
    expect(checked(ed, 'Show sent value for')).toEqual(['120 s']);
    type(input(ed, 'Write delay, in seconds'), '2,5');
    expect(last().write_delay).toBe(2.5);
    expect(last().write_hold).toBe(120);
    await flush(ed);
    type(input(ed, 'Show sent value for, in seconds'), '5000');
    expect(last().write_hold).toBe(3600);
  });
});

describe('badge editor: unknown keys and the sheet', () => {
  it('keeps unknown YAML keys through an edit', async () => {
    const extra = { grid_options: { columns: 6 }, my_key: 1 };
    const { ed, last } = await editor({ ...base, ...extra });
    type(input(ed, 'Write delay, in seconds'), '3');
    expect(last()).toMatchObject(extra);
    expect(last().write_delay).toBe(3);
  });

  it('the badge sheet config carries sensors, controls, status rows and write timing', () => {
    const cfg = normalizeBadgeConfig({
      ...base,
      sensors: { window: 'binary_sensor.w', health: ['sensor.h1', 'sensor.h2'] },
      controls: { fan: false, modes: ['heat', 'off'] },
      status_entities: [{ entity: 'sensor.a' }],
      write_delay: 2.5,
      write_hold: 90,
    });
    const sheet = sheetConfig(cfg);
    expect(sheet.type).toBe('custom:liquid-climate-card');
    expect(sheet.sensors.window).toBe('binary_sensor.w');
    expect(sheet.sensors.health).toEqual(['sensor.h1', 'sensor.h2']);
    expect(sheet.controls.fan).toBe(false);
    expect(sheet.controls.modes).toEqual(['heat', 'off']);
    expect(sheet.status_entities).toEqual([{ entity: 'sensor.a' }]);
    expect(sheet.write_delay).toBe(2.5);
    expect(sheet.write_hold).toBe(90);
  });
});
