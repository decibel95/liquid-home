// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import '../../src/index';
import { allFixtures, makeHass } from './fixtures';

// 0.14.0 editor parity, piece B: list sensors as id rows, a role switched off and on keeps its list,
// free write delay and hold values, and YAML keys the editor does not know survive an edit.

const K = 'climate.keuken_airco';
type AnyEl = HTMLElement & Record<string, any>;

const flush = async (ed: AnyEl) => {
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await ed.updateComplete;
  }
};

async function editor(tag: string, config: Record<string, unknown>) {
  const out: Record<string, any>[] = [];
  const ed = document.createElement(tag) as unknown as AnyEl;
  ed.setConfig(config);
  ed.hass = makeHass(allFixtures, '°C');
  ed.addEventListener('config-changed', (e) => out.push((e as CustomEvent).detail.config));
  document.body.append(ed);
  await flush(ed);
  return { ed, last: () => out[out.length - 1], out };
}

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const $$ = <T extends Element = HTMLElement>(ed: AnyEl, sel: string) => [...ed.shadowRoot!.querySelectorAll<T>(sel)];
const tab = (ed: AnyEl, name: string) => $$(ed, '[role=tab]').find((t) => text(t) === name)!;
const input = (ed: AnyEl, label: string) => ed.shadowRoot!.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const type = (el: HTMLInputElement, value: string) => {
  el.value = value;
  el.dispatchEvent(new Event('change'));
};
const radios = (ed: AnyEl, group: string) => $$(ed, `[role=radiogroup][aria-label="${group}"] [role=radio]`);
const checked = (ed: AnyEl, group: string) => radios(ed, group).filter((r) => r.getAttribute('aria-checked') === 'true').map(text);

/** The sensor row whose name is `name`, with its Change button and switch. */
function sensorRow(ed: AnyEl, name: string) {
  const row = $$(ed, '.row').find((r) => text(r.querySelector('.name')) === name)!;
  const change = [...row.querySelectorAll('button')].find((b) => text(b) === 'Change') as HTMLButtonElement;
  return { row, change, sw: row.querySelector('button.sw') as HTMLButtonElement };
}

async function openSensors(ed: AnyEl) {
  tab(ed, 'Sensors').click();
  await flush(ed);
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('dial editor: energy and health lists', () => {
  const energy = ['sensor.e_heat', { entity: 'sensor.e_cool', name: 'Cooling' }];
  const health = [{ entity: 'binary_sensor.h1', name: 'Unit' }, 'sensor.h2', 'sensor.h3'];

  it('shows one id row per sensor and saves the list unchanged after other edits', async () => {
    const { ed, last } = await editor('liquid-climate-card-editor', { type: 'custom:liquid-climate-card', entity: K, sensors: { energy, health } });
    await openSensors(ed);
    sensorRow(ed, 'Unit').change.click();
    await flush(ed);
    expect([1, 2, 3].map((n) => input(ed, `Unit health entity ${n}`).value)).toEqual(['binary_sensor.h1', 'sensor.h2', 'sensor.h3']);
    expect(input(ed, 'Unit health name').value).toBe('Unit');
    // Another edit keeps both lists as written.
    tab(ed, 'Setup').click();
    await flush(ed);
    type(ed.shadowRoot!.querySelector('input[type=text]') as HTMLInputElement, 'Kitchen');
    expect(last().sensors.energy).toEqual(energy);
    expect(last().sensors.health).toEqual(health);
  });

  it('typing in Change edits one row and keeps the others (no collapse to one id)', async () => {
    const { ed, last } = await editor('liquid-climate-card-editor', { type: 'custom:liquid-climate-card', entity: K, sensors: { energy, health } });
    await openSensors(ed);
    // The row is named after the first name in the list.
    sensorRow(ed, 'Cooling').change.click();
    await flush(ed);
    type(input(ed, 'Energy today entity 1'), 'sensor.e_other');
    expect(last().sensors.energy).toEqual(['sensor.e_other', { entity: 'sensor.e_cool', name: 'Cooling' }]);
    await flush(ed);
    // The name goes on the first row; the others keep theirs.
    type(input(ed, 'Energy today name'), 'Power');
    expect(last().sensors.energy).toEqual([{ entity: 'sensor.e_other', name: 'Power' }, { entity: 'sensor.e_cool', name: 'Cooling' }]);
    expect(last().sensors.health).toEqual(health);
  });

  it('adds and removes rows; one left is a single id, none left is auto with the name kept', async () => {
    const { ed, last } = await editor('liquid-climate-card-editor', { type: 'custom:liquid-climate-card', entity: K, sensors: { health } });
    await openSensors(ed);
    sensorRow(ed, 'Unit').change.click();
    await flush(ed);
    const add = ed.shadowRoot!.querySelector('#lc-add-health') as HTMLInputElement;
    type(add, 'sensor.h4');
    expect(last().sensors.health).toEqual([...health, 'sensor.h4']);
    await flush(ed);
    expect(input(ed, 'Unit health entity 4').value).toBe('sensor.h4');
    // A duplicate is not added twice.
    type(ed.shadowRoot!.querySelector('#lc-add-health') as HTMLInputElement, 'sensor.h2');
    expect(last().sensors.health).toEqual([...health, 'sensor.h4']);
    // Typing an id already in the list into another row is ignored.
    const before = last().sensors.health;
    type(input(ed, 'Unit health entity 3'), 'sensor.h2');
    expect(last().sensors.health).toEqual(before);
    expect(input(ed, 'Unit health entity 3').value).toBe('sensor.h3');
    const remove = async (n: number) => {
      (ed.shadowRoot!.querySelector(`button[aria-label="Remove Unit health entity ${n}"]`) as HTMLButtonElement).click();
      await flush(ed);
    };
    await remove(2);
    expect(last().sensors.health).toEqual([{ entity: 'binary_sensor.h1', name: 'Unit' }, 'sensor.h3', 'sensor.h4']);
    // Removing the named first row moves the role's name to the new first row.
    await remove(1);
    expect(last().sensors.health).toEqual([{ entity: 'sensor.h3', name: 'Unit' }, 'sensor.h4']);
    await remove(2);
    expect(last().sensors.health).toEqual({ entity: 'sensor.h3', name: 'Unit' });
    await remove(1);
    expect(last().sensors.health).toEqual({ entity: 'auto', name: 'Unit' });
  });

  it('switching a list role off and on brings the list back instead of auto', async () => {
    const { ed, last } = await editor('liquid-climate-card-editor', { type: 'custom:liquid-climate-card', entity: K, sensors: { energy, health } });
    await openSensors(ed);
    sensorRow(ed, 'Unit').sw.click();
    expect(last().sensors.health).toBe(false);
    await flush(ed);
    sensorRow(ed, 'Unit health').sw.click();
    expect(last().sensors.health).toEqual(health);
    await flush(ed);
    // A single sensor is remembered the same way.
    sensorRow(ed, 'Cooling').sw.click();
    await flush(ed);
    sensorRow(ed, 'Energy today').sw.click();
    expect(last().sensors.energy).toEqual(energy);
  });

  it('a role that was off in the YAML switches on as auto', async () => {
    const { ed, last } = await editor('liquid-climate-card-editor', { type: 'custom:liquid-climate-card', entity: K, sensors: { health: false } });
    await openSensors(ed);
    sensorRow(ed, 'Unit health').sw.click();
    // auto equals the default, so it is left out of the saved config.
    expect(last().sensors?.health).toBeUndefined();
  });
});

describe('write delay and hold: presets, kept custom values and the number field', () => {
  it('a value outside the presets shows as an extra selected segment and survives other edits', async () => {
    const { ed, last } = await editor('liquid-climate-card-editor', { type: 'custom:liquid-climate-card', entity: K, write_delay: 2, write_hold: 120 });
    tab(ed, 'Controls').click();
    await flush(ed);
    expect(radios(ed, 'Write delay').map(text)).toEqual(['Instant', '1 s', '1.5 s', '2 s', '3 s']);
    expect(checked(ed, 'Write delay')).toEqual(['2 s']);
    expect(radios(ed, 'Show sent value for').map(text)).toEqual(['10 s', '30 s', '60 s', '120 s']);
    expect(checked(ed, 'Show sent value for')).toEqual(['120 s']);
    expect(input(ed, 'Write delay, in seconds').value).toBe('2');
    expect(input(ed, 'Show sent value for, in seconds').value).toBe('120');
    $$(ed, 'button.pill')[0].click();
    expect(last().write_delay).toBe(2);
    expect(last().write_hold).toBe(120);
  });

  it('the presets alone show without an extra segment', async () => {
    const { ed } = await editor('liquid-climate-card-editor', { type: 'custom:liquid-climate-card', entity: K });
    tab(ed, 'Controls').click();
    await flush(ed);
    expect(radios(ed, 'Write delay').map(text)).toEqual(['Instant', '1 s', '1.5 s', '3 s']);
    expect(input(ed, 'Write delay, in seconds').value).toBe('1.5');
  });

  it('the number field writes, reads a comma, clamps to the range and ignores text', async () => {
    const { ed, last, out } = await editor('liquid-climate-card-editor', { type: 'custom:liquid-climate-card', entity: K });
    tab(ed, 'Controls').click();
    await flush(ed);
    type(input(ed, 'Write delay, in seconds'), '2,5');
    expect(last().write_delay).toBe(2.5);
    await flush(ed);
    expect(checked(ed, 'Write delay')).toEqual(['2.5 s']);
    type(input(ed, 'Write delay, in seconds'), '25');
    expect(last().write_delay).toBe(10);
    await flush(ed);
    const before = out.length;
    type(input(ed, 'Write delay, in seconds'), 'abc');
    expect(out.length).toBe(before);
    expect(input(ed, 'Write delay, in seconds').value).toBe('10');
    type(input(ed, 'Show sent value for, in seconds'), '900');
    expect(last().write_hold).toBe(900);
    await flush(ed);
    type(input(ed, 'Show sent value for, in seconds'), '5000');
    expect(last().write_hold).toBe(3600);
    await flush(ed);
    // Back to a default: nothing saved.
    type(input(ed, 'Show sent value for, in seconds'), '10');
    expect(last()).not.toHaveProperty('write_hold');
  });

  it('the tile and the cluster have the same field', async () => {
    const tile = await editor('liquid-climate-tile-editor', { type: 'custom:liquid-climate-tile', entity: K, write_delay: 0.5 });
    expect(checked(tile.ed, 'Write delay')).toEqual(['0.5 s']);
    type(input(tile.ed, 'Show sent value for, in seconds'), '45');
    expect(tile.last().write_hold).toBe(45);
    expect(tile.last().write_delay).toBe(0.5);
    const cluster = await editor('liquid-climate-cluster-editor', { type: 'custom:liquid-climate-cluster', entities: [K], write_hold: 300 });
    expect(checked(cluster.ed, 'Show sent value for')).toEqual(['300 s']);
    type(input(cluster.ed, 'Write delay, in seconds'), '4');
    expect(cluster.last().write_delay).toBe(4);
    expect(cluster.last().write_hold).toBe(300);
  });

  it('shows the number with the decimal comma in Dutch', async () => {
    const ed = document.createElement('liquid-climate-card-editor') as unknown as AnyEl;
    ed.setConfig({ type: 'custom:liquid-climate-card', entity: K });
    const hass = makeHass(allFixtures, '°C');
    ed.hass = { ...hass, language: 'nl', locale: { ...(hass as any).locale, language: 'nl' } };
    document.body.append(ed);
    await flush(ed);
    (ed.shadowRoot!.querySelectorAll('[role=tab]')[2] as HTMLElement).click();
    await flush(ed);
    expect(ed.shadowRoot!.querySelector<HTMLInputElement>('input[inputmode=decimal]')!.value).toBe('1,5');
  });
});

describe('YAML keys the editor does not know survive an edit', () => {
  const extra = { grid_options: { columns: 6, rows: 2 }, visibility: [{ condition: 'screen', media_query: '(min-width: 0px)' }], my_key: 1 };

  it.each([
    ['liquid-climate-card-editor', { type: 'custom:liquid-climate-card', entity: K }],
    ['liquid-climate-tile-editor', { type: 'custom:liquid-climate-tile', entity: K }],
    ['liquid-climate-badge-editor', { type: 'custom:liquid-climate-badge', entity: K }],
    ['liquid-climate-cluster-editor', { type: 'custom:liquid-climate-cluster', entities: [K] }],
  ])('%s', async (tag, config) => {
    const { ed, last } = await editor(tag, { ...config, ...extra });
    // The History switch is in every editor (the dial has it on the Controls tab).
    if (tag === 'liquid-climate-card-editor') {
      tab(ed, 'Controls').click();
      await flush(ed);
    }
    const sw = $$(ed, 'button.sw[role=switch]').find((b) => b.getAttribute('aria-label') === 'History button')!;
    sw.click();
    expect(last().show_history).toBe(false);
    expect(last()).toMatchObject(extra);
  });
});

describe('review fixes: stash, disabled list panel, scoped row clearing, parsing', () => {
  const health = [{ entity: 'binary_sensor.h1', name: 'Unit' }, 'sensor.h2'];
  const base = { type: 'custom:liquid-climate-card', entity: K };

  it('a YAML key deleted in a second setConfig does not return', async () => {
    const { ed, last } = await editor('liquid-climate-card-editor', { ...base, grid_options: { rows: 2 }, my_key: 1 });
    ed.setConfig({ ...base, my_key: 1 });
    tab(ed, 'Controls').click();
    await flush(ed);
    $$(ed, 'button.sw[role=switch]').find((b) => b.getAttribute('aria-label') === 'History button')!.click();
    expect(last()).toMatchObject({ my_key: 1 });
    expect(last()).not.toHaveProperty('grid_options');
  });

  it('the fan, swing and preset switches can be switched on again after off', async () => {
    const { ed } = await editor('liquid-climate-card-editor', { ...base });
    tab(ed, 'Controls').click();
    await flush(ed);
    for (const label of ['Fan ring', 'Vertical swing', 'Presets']) {
      const sw = () => $$(ed, 'button.sw[role=switch]').find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement;
      expect(sw(), label).toBeTruthy();
      expect(sw().disabled, label).toBe(false);
      sw().click();
      await flush(ed);
      expect(sw().getAttribute('aria-checked'), label).toBe('false');
      expect(sw().disabled, label).toBe(false);
      sw().click();
      await flush(ed);
      expect(sw().getAttribute('aria-checked'), label).toBe('true');
    }
  });

  it('the list panel is disabled while the role is off', async () => {
    const { ed } = await editor('liquid-climate-card-editor', { ...base, sensors: { health } });
    await openSensors(ed);
    sensorRow(ed, 'Unit').change.click();
    await flush(ed);
    const panel = () => $$<HTMLInputElement>(ed, '.actionsbox input, .actionsbox button');
    expect(panel().length).toBeGreaterThan(4);
    expect(panel().some((el) => el.disabled)).toBe(false);
    sensorRow(ed, 'Unit').sw.click();
    await flush(ed);
    expect(panel().every((el) => el.disabled)).toBe(true);
  });

  it('removing a status row does not blank other action boxes', async () => {
    const { ed } = await editor('liquid-climate-card-editor', { ...base, status_entities: [{ entity: 'sensor.a' }, { entity: 'sensor.b' }] });
    tab(ed, 'Controls').click();
    await flush(ed);
    // The tile and badge show a list panel next to the status rows; a box outside a status row stands in for it.
    const probe = document.createElement('div');
    probe.className = 'actionsbox';
    const field = document.createElement('input');
    field.value = 'keep';
    probe.append(field);
    ed.shadowRoot!.append(probe);
    (ed.shadowRoot!.querySelector('button[aria-label="Remove status row"]') as HTMLButtonElement).click();
    await flush(ed);
    expect(field.value).toBe('keep');
  });

  it('clearing the list name drops every name, also on a later item', async () => {
    const list = [{ entity: 'binary_sensor.h1', name: 'Unit' }, { entity: 'sensor.h2', name: 'Second' }, 'sensor.h3'];
    const { ed, last } = await editor('liquid-climate-card-editor', { ...base, sensors: { health: list } });
    await openSensors(ed);
    sensorRow(ed, 'Unit').change.click();
    await flush(ed);
    type(input(ed, 'Unit health name'), '');
    expect(last().sensors.health).toEqual(['binary_sensor.h1', 'sensor.h2', 'sensor.h3']);
  });

  it('the number field takes a decimal comma and ignores 0x10 and 1e3', async () => {
    const { ed, last, out } = await editor('liquid-climate-card-editor', { ...base });
    tab(ed, 'Controls').click();
    await flush(ed);
    type(input(ed, 'Write delay, in seconds'), '2,5');
    expect(last().write_delay).toBe(2.5);
    await flush(ed);
    type(input(ed, 'Write delay, in seconds'), '.5');
    expect(last().write_delay).toBe(0.5);
    await flush(ed);
    type(input(ed, 'Write delay, in seconds'), '5.');
    expect(last().write_delay).toBe(5);
    await flush(ed);
    const before = out.length;
    for (const bad of ['0x10', '1e3', '-1', '1,5,5']) {
      type(input(ed, 'Write delay, in seconds'), bad);
      expect(out.length, bad).toBe(before);
    }
  });

  it('the remembered setting is cleared when the YAML turns the role on again', async () => {
    const { ed, last } = await editor('liquid-climate-card-editor', { ...base, sensors: { health } });
    await openSensors(ed);
    sensorRow(ed, 'Unit').sw.click();
    await flush(ed);
    expect(last().sensors.health).toBe(false);
    // The YAML turns the role on, then off again: the list from before is forgotten.
    ed.setConfig({ ...base, sensors: {} });
    await flush(ed);
    ed.setConfig({ ...base, sensors: { health: false } });
    await flush(ed);
    sensorRow(ed, 'Unit health').sw.click();
    expect(last().sensors?.health).toBeUndefined();
  });
});
