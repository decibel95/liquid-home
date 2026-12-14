// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import '../../src/index';
import { clusterSource, normalizeClusterConfig, parseClusterRoom, pruneClusterConfig } from '../../src/climate/config';
import { migrateConfig } from '../../src/migrate';
import { AREAS, FLOORS, allFixtures, makeHass, mergeFixtures } from './fixtures';
import { TRV, trvFixtures } from './fixtures/trv';
import type { HassEntity } from '../../src/climate/types';

const K = 'climate.keuken_airco';
type AnyEl = HTMLElement & Record<string, any>;

function editor(raw: Record<string, unknown> = {}, opts: { registry?: boolean; areas?: boolean } = {}) {
  const f = mergeFixtures(allFixtures);
  const hass = makeHass(f, '°C');
  hass.areas = opts.areas === false ? {} : structuredClone(AREAS);
  hass.floors = opts.areas === false ? {} : structuredClone(FLOORS);
  if (opts.registry) {
    (hass as any).callWS = async (m: { type: string }) =>
      m.type === 'config/entity_registry/list' ? Object.entries(f.registry).map(([entity_id, x]) => ({ entity_id, ...(x as object) })) : [];
  }
  const ed = document.createElement('liquid-climate-cluster-editor') as unknown as AnyEl;
  ed.setConfig({ type: 'custom:liquid-climate-cluster', ...raw });
  ed.hass = hass;
  const out: Record<string, unknown>[] = [];
  ed.addEventListener('config-changed', (e: Event) => out.push((e as CustomEvent).detail.config));
  document.body.append(ed);
  return { ed, out, last: () => out[out.length - 1] };
}
const $ = (el: AnyEl, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement | null;
const $$ = (el: AnyEl, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (el: HTMLElement | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const radio = (ed: AnyEl, label: string) => $$(ed, '[role=radio]').find((b) => text(b) === label) as HTMLButtonElement;
const settle = async (ed: AnyEl) => {
  for (let i = 0; i < 5; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await ed.updateComplete;
  }
};

describe('cluster source (E1)', () => {
  it('an emptied list stays a list', async () => {
    const { ed, last } = editor({ entities: [K] });
    await ed.updateComplete;
    ($(ed, `button[aria-label="Show Living Room"], button[aria-label="Show Keuken"]`) as HTMLButtonElement).click();
    await ed.updateComplete;
    expect(last()).toEqual({ type: 'custom:liquid-climate-cluster', source: 'list', config_version: 1 });
    expect(radio(ed, 'Choose').getAttribute('aria-checked')).toBe('true');
    expect(radio(ed, 'All').getAttribute('aria-checked')).toBe('false');
  });

  it('choosing the list with no rooms shown still switches the segment', async () => {
    const { ed, last } = editor({ source: 'floor', floor: 'nowhere' });
    await ed.updateComplete;
    radio(ed, 'Choose').click();
    await ed.updateComplete;
    expect(last().source).toBe('list');
    expect(radio(ed, 'Choose').getAttribute('aria-checked')).toBe('true');
  });

  it('old configs keep their implied source and do not write it', () => {
    expect(clusterSource(normalizeClusterConfig({ entities: [K] }))).toBe('list');
    expect(clusterSource(normalizeClusterConfig({ area: 'x' }))).toBe('area');
    expect(clusterSource(normalizeClusterConfig({ floor: 'x' }))).toBe('floor');
    expect(clusterSource(normalizeClusterConfig({}))).toBe('auto');
    expect(pruneClusterConfig(normalizeClusterConfig({ type: 't', area: 'x' }))).toEqual({ type: 't', area: 'x', config_version: 1 });
  });

  it('an explicit source wins over the other options', () => {
    expect(clusterSource(normalizeClusterConfig({ source: 'list', area: 'x' }))).toBe('list');
    expect(clusterSource(normalizeClusterConfig({ source: 'bogus', area: 'x' }))).toBe('area');
  });
});

describe('cluster editor detection (E2)', () => {
  it('writes the registry-detected sensors as room overrides, only where they differ from auto', async () => {
    const { ed, last } = editor({}, { registry: true });
    await settle(ed);
    const rooms = last().rooms as { entity: string; sensors: Record<string, unknown> }[];
    const keuken = rooms.find((r) => r.entity === K)!;
    expect(keuken.sensors.outdoor).toBe('sensor.keuken_airco_buitentemperatuur');
    expect(keuken.sensors.cloud_limit).toBe('sensor.keuken_airco_gateway_ratelimit_remaining_day');
    expect(keuken.sensors.energy).toBeDefined();
    // Roles the card finds by itself are not written, and rooms without a Daikin unit stay out.
    expect(keuken.sensors.humidity).toBeUndefined();
    expect(rooms.some((r) => r.entity === 'climate.dual_setpoint')).toBe(false);
  });

  it('does nothing without registry access', async () => {
    const { ed, out } = editor({}, { registry: false });
    await settle(ed);
    expect(out).toEqual([]);
  });

  it('keeps a sensor the room already sets', async () => {
    const { ed, last } = editor({ rooms: [{ entity: K, sensors: { outdoor: 'sensor.mine' } }] }, { registry: true });
    await settle(ed);
    const keuken = (last().rooms as { entity: string; sensors: Record<string, unknown> }[]).find((r) => r.entity === K)!;
    expect(keuken.sensors.outdoor).toBe('sensor.mine');
    expect(keuken.sensors.cloud_limit).toBe('sensor.keuken_airco_gateway_ratelimit_remaining_day');
  });
});

describe('cluster editor writes the valve (Z2M radiator valve with only an opening contact)', () => {
  const VALVE = 'sensor.trv_sonoff_pi_heating_demand';
  const OPENING = 'binary_sensor.trv_sonoff_opening';

  /** Edit a cluster of the Sonoff unit, then mount a cluster card on the saved config. */
  async function run(room: Record<string, unknown>) {
    const f = mergeFixtures(allFixtures, trvFixtures);
    delete f.states['binary_sensor.trv_sonoff_window_open'];
    f.states[OPENING] = { entity_id: OPENING, state: 'on', attributes: { device_class: 'opening' } } as HassEntity;
    f.entities[OPENING] = { entity_id: OPENING, platform: 'mqtt', device_id: 'dev_trv_sonoff', translation_key: null };
    const hass = makeHass(f, '°C');
    (hass as any).callWS = async (m: { type: string }) =>
      m.type === 'config/entity_registry/list' ? Object.entries(f.registry).map(([entity_id, x]) => ({ entity_id, ...(x as object) })) : [];
    const ed = document.createElement('liquid-climate-cluster-editor') as unknown as AnyEl;
    ed.setConfig({ type: 'custom:liquid-climate-cluster', entities: [{ entity: TRV.sonoff, ...room }] });
    ed.hass = hass;
    const out: Record<string, any>[] = [];
    ed.addEventListener('config-changed', (e: Event) => out.push((e as CustomEvent).detail.config));
    document.body.append(ed);
    await settle(ed);
    const saved = out[out.length - 1] ?? { type: 'custom:liquid-climate-cluster', entities: [{ entity: TRV.sonoff, ...room }] };
    const card = document.createElement('liquid-climate-cluster') as unknown as AnyEl;
    card.setConfig(saved);
    card.hass = hass;
    document.body.append(card);
    await card.updateComplete;
    return { saved, foot: text($(card, '.room .foot')) };
  }

  it('writes the valve found through the registry, so the opening contact pauses the room', async () => {
    const { saved, foot } = await run({});
    expect(saved.entities[0].sensors.valve).toBe(VALVE);
    expect(foot).toBe('Paused');
  });

  it('valve: false is kept, and the opening contact does not pause the room', async () => {
    const { saved, foot } = await run({ sensors: { valve: false } });
    expect(saved.entities[0].sensors.valve).toBe(false);
    expect(foot).not.toBe('Paused');
  });

  it('keeps a valve the room already sets', async () => {
    const { saved } = await run({ sensors: { valve: 'sensor.mine' } });
    expect(saved.entities[0].sensors.valve).toBe('sensor.mine');
  });
});

describe('cluster editor selects (E3)', () => {
  it('a stale area id shows a disabled placeholder', async () => {
    const { ed } = editor({ area: 'gone' });
    await ed.updateComplete;
    const placeholder = $(ed, 'select option[value=""]') as HTMLOptionElement;
    expect(placeholder.disabled).toBe(true);
    expect(placeholder.hasAttribute('selected')).toBe(true);
  });

  it('a known area does not select the placeholder', async () => {
    const { ed } = editor({ area: 'achtertuin' });
    await ed.updateComplete;
    expect(($(ed, 'select option[value=""]') as HTMLOptionElement).hasAttribute('selected')).toBe(false);
  });

  it('without areas and floors the one-area and one-floor options are disabled', async () => {
    const { ed } = editor({}, { areas: false });
    await ed.updateComplete;
    expect((radio(ed, 'One area') as HTMLButtonElement).disabled).toBe(true);
    expect((radio(ed, 'One floor') as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows the hint under the control when the source has no areas', async () => {
    const { ed } = editor({ source: 'area' }, { areas: false });
    await ed.updateComplete;
    expect(text(ed.shadowRoot!.querySelector('.body'))).toContain('No areas set in Home Assistant.');
    const f = editor({ source: 'floor' }, { areas: false });
    await f.ed.updateComplete;
    expect(text(f.ed.shadowRoot!.querySelector('.body'))).toContain('No floors set in Home Assistant.');
  });
});

describe('cluster editor a11y and copy (E4)', () => {
  it('the edit button names the room and controls the panel', async () => {
    const { ed } = editor();
    await ed.updateComplete;
    const btn = $(ed, 'button[aria-label="Edit Keuken"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    btn.click();
    await ed.updateComplete;
    const panel = $(ed, '.override')!;
    expect(btn.getAttribute('aria-controls')).toBe(panel.id);
    expect(text(panel)).toContain('Shows the room as Paused while this entity is on, for example a window contact.');
  });

  it('the rooms list is a labelled group and the copy uses one noun', async () => {
    const { ed } = editor();
    await ed.updateComplete;
    const group = $(ed, '.rooms[role=group]')!;
    expect(text($(ed, `#${group.getAttribute('aria-labelledby')}`))).toBe('Rooms');
    const body = text($(ed, '.body'));
    expect(body).toContain('Other sensors for all rooms, such as humidity and energy, are set in YAML. Set them per room above.');
    expect(body).not.toContain('Units');
    expect(body).not.toContain('Pick');
    expect(radio(ed, 'Choose')).toBeTruthy();
  });
});

describe('cluster config (E5)', () => {
  it('keeps only known roles with valid sensor settings', () => {
    const room = parseClusterRoom({
      entity: K,
      sensors: {
        outdoor: 'sensor.o',
        humidity: false,
        energy: ['sensor.a', { entity: 'sensor.b', name: 'B' }],
        health: [],
        cloud_limit: 5,
        bogus: 'sensor.x',
        outdoor2: 'sensor.y',
      },
    });
    expect(room?.sensors).toEqual({ outdoor: 'sensor.o', humidity: false, energy: ['sensor.a', { entity: 'sensor.b', name: 'B' }] });
    expect(parseClusterRoom({ entity: K, sensors: { bogus: 'x' } })).toEqual({ entity: K });
    expect(parseClusterRoom({ entity: K, sensors: { outdoor: ['a', 'b'] } })).toEqual({ entity: K });
  });

  it('stamps cluster configs through their own step table', () => {
    expect(migrateConfig({ type: 'custom:liquid-climate-cluster' }).config_version).toBe(1);
    expect(migrateConfig({ type: 'custom:liquid-climate-cluster', config_version: 1 })).toEqual({ type: 'custom:liquid-climate-cluster', config_version: 1 });
  });
});

describe('cluster editor controls for all rooms (piece E)', () => {
  const rooms = [K, 'climate.no_fan', 'climate.no_swing'];
  const chip = (ed: AnyEl, label: string) => $$(ed, 'button.pill').find((b) => text(b) === label) as HTMLButtonElement | undefined;
  const sw = (ed: AnyEl, label: string) => $(ed, `button.sw[aria-label="${label}"]`) as HTMLButtonElement;

  it('offers the union of the rooms with an n of m rooms note where not every room has it', async () => {
    const { ed } = editor({ entities: rooms });
    await settle(ed);
    expect(text($(ed, '.body'))).toContain('Controls for all rooms');
    // Heat: Keuken and no_fan; Cool: Keuken and no_swing; Off: all three, so no note.
    expect(chip(ed, 'Heat')).toBeTruthy();
    expect(chip(ed, 'Dry')).toBeTruthy();
    expect(chip(ed, 'Auto (not recommended)')).toBeUndefined();
    const hints = $$(ed, '.hint').map(text);
    expect(hints).toContain('Heat: 2 of 3 rooms');
    expect(hints).toContain('Cool: 2 of 3 rooms');
    expect(hints.some((h) => h.startsWith('Off:'))).toBe(false);
    // Fan: Keuken and no_swing support it; swing and presets only Keuken.
    expect(text(sw(ed, 'Fan ring').parentElement!.querySelector('.hint'))).toBe('2 of 3 rooms');
    expect(text(sw(ed, 'Vertical swing').parentElement!.querySelector('.hint'))).toBe('1 of 3 rooms');
    expect(text(sw(ed, 'Presets').parentElement!.querySelector('.hint'))).toBe('1 of 3 rooms');
    expect(sw(ed, 'Presets').disabled).toBe(false);
  });

  it('keeps modes set in YAML that no room offers when another mode is toggled', async () => {
    const { ed, last } = editor({ entities: rooms, controls: { modes: ['heat', 'auto'] } });
    await settle(ed);
    chip(ed, 'Cool')!.click();
    expect((last().controls as { modes: string[] }).modes).toEqual(['heat', 'cool', 'auto']);
    await settle(ed);
    chip(ed, 'Heat')!.click();
    expect((last().controls as { modes: string[] }).modes).toEqual(['cool', 'auto']);
  });

  it('writes a toggle for all rooms and has no status rows', async () => {
    const { ed, last } = editor({ entities: rooms });
    await settle(ed);
    sw(ed, 'Presets').click();
    expect((last().controls as { presets: boolean }).presets).toBe(false);
    expect($(ed, 'button[aria-label="Remove status row"]')).toBeNull();
    expect(text($(ed, '.body'))).not.toContain('Status rows');
  });

  it('keeps unknown YAML keys through an edit', async () => {
    const { ed, last } = editor({ entities: rooms, grid_options: { columns: 12 }, visibility: [{ condition: 'user' }] });
    await settle(ed);
    chip(ed, 'Dry')!.click();
    expect(last()).toMatchObject({ grid_options: { columns: 12 }, visibility: [{ condition: 'user' }] });
  });
});

describe('cluster editor outdoor sensor for all rooms (piece E)', () => {
  it('writes the outdoor sensor for all rooms', async () => {
    const { ed, last } = editor({ entities: [K] });
    await settle(ed);
    const input = $(ed, 'input[aria-label="Outdoor temperature for all rooms"]') as HTMLInputElement;
    input.value = 'sensor.garden';
    input.dispatchEvent(new Event('change'));
    expect((last().sensors as Record<string, unknown>).outdoor).toBe('sensor.garden');
  });

  it('lists the rooms that set their own outdoor sensor and clears one', async () => {
    const { ed, last } = editor({
      entities: [{ entity: K, sensors: { outdoor: 'sensor.mine', energy: 'sensor.e' } }, 'climate.no_fan'],
      sensors: { outdoor: 'sensor.garden' },
    });
    await settle(ed);
    const input = $(ed, 'input[aria-label="Outdoor temperature for all rooms"]') as HTMLInputElement;
    expect(input.value).toBe('sensor.garden');
    expect(text($(ed, '.body'))).toContain('These rooms set their own outdoor sensor, which wins over the one above.');
    const clear = $$(ed, 'button[aria-label^="Clear the outdoor sensor of"]');
    expect(clear).toHaveLength(1);
    expect(text(clear[0].parentElement)).toContain('sensor.mine');
    clear[0].click();
    expect(last().entities).toEqual([{ entity: K, sensors: { energy: 'sensor.e' } }, 'climate.no_fan']);
    expect((last().sensors as Record<string, unknown>).outdoor).toBe('sensor.garden');
    await settle(ed);
    expect($$(ed, 'button[aria-label^="Clear the outdoor sensor of"]')).toHaveLength(0);
  });

  it('does not list the outdoor sensors the registry filled in while the global setting is auto', async () => {
    const { ed, last } = editor({}, { registry: true });
    await settle(ed);
    await settle(ed);
    // They are written (they make a Daikin room work) and said, not listed as overrides.
    expect((last().rooms as { entity: string; sensors?: Record<string, unknown> }[]).find((r) => r.entity === K)!.sensors!.outdoor).toBe('sensor.keuken_airco_buitentemperatuur');
    expect($$(ed, 'button[aria-label^="Clear the outdoor sensor of"]')).toHaveLength(0);
    expect($$(ed, '.hint').map(text).some((h) => h.startsWith('Found in the entity registry:') && h.includes('Outdoor temperature'))).toBe(true);
  });

  it('a cleared room outdoor sensor is not written back when the editor opens again (global sensor set)', async () => {
    const first = editor({ sensors: { outdoor: 'sensor.garden' }, rooms: [{ entity: K, sensors: { outdoor: 'sensor.mine' } }] }, { registry: true });
    await settle(first.ed);
    $$(first.ed, 'button[aria-label^="Clear the outdoor sensor of"]')[0].click();
    await settle(first.ed);
    const saved = first.last();
    expect((saved.rooms as { entity: string; sensors?: Record<string, unknown> }[]).find((r) => r.entity === K)?.sensors?.outdoor).toBeUndefined();
    first.ed.remove();
    const again = editor(saved, { registry: true });
    await settle(again.ed);
    await settle(again.ed);
    expect(JSON.stringify(again.out)).not.toContain('sensor.keuken_airco_buitentemperatuur');
    expect($$(again.ed, 'button[aria-label^="Clear the outdoor sensor of"]')).toHaveLength(0);
  });

  it('shows an outdoor sensor that is off as Off and keeps it off when the input stays empty', async () => {
    const { ed, out } = editor({ sensors: { outdoor: false } });
    await settle(ed);
    const input = $(ed, 'input[aria-label="Outdoor temperature for all rooms"]') as HTMLInputElement;
    expect(input.placeholder).toBe('Off');
    input.value = '';
    input.dispatchEvent(new Event('change'));
    expect(out).toEqual([]);
  });
});

describe('cluster editor sensors per room (piece E)', () => {
  const list = ['binary_sensor.h1', 'sensor.h2'];
  /** Opens the Sensors section of a room in Sensors per room. */
  async function openRoom(ed: AnyEl, name: string) {
    ($(ed, `button[aria-label^="Change the sensors of ${name}"]`) as HTMLButtonElement).click();
    await settle(ed);
  }
  const sensorRow = (ed: AnyEl, name: string) => {
    const row = $$(ed, '.override .row').find((r) => text(r.querySelector('.name')) === name)!;
    return {
      row,
      change: [...row.querySelectorAll('button')].find((b) => text(b) === 'Change') as HTMLButtonElement,
      sw: row.querySelector('button.sw') as HTMLButtonElement,
    };
  };

  it('shows a summary per room: own roles or the settings for all rooms', async () => {
    const { ed } = editor({ entities: [{ entity: K, sensors: { humidity: false } }, 'climate.no_fan'] });
    await settle(ed);
    const hints = $$(ed, '.hint').map(text);
    expect(hints).toContain('Own: Humidity');
    expect(hints).toContain('Uses the settings for all rooms');
  });

  it('edits a room override with the room entity, leaving the cluster setting alone', async () => {
    const { ed, last } = editor({ entities: [K, 'climate.no_fan'] });
    await settle(ed);
    await openRoom(ed, 'Keuken');
    expect(text($(ed, '.override'))).toContain('Keuken Airco');
    const humidity = sensorRow(ed, 'Humidity');
    humidity.change.click();
    await settle(ed);
    const input = $(ed, '.override input[aria-label="Humidity entity"]') as HTMLInputElement;
    input.value = 'sensor.room_humidity';
    input.dispatchEvent(new Event('change'));
    expect(last().entities).toEqual([{ entity: K, sensors: { humidity: 'sensor.room_humidity' } }, 'climate.no_fan']);
    expect(last().sensors).toBeUndefined();
  });

  it('shows an inherited list with a hint and seeds the room override from it on add', async () => {
    const { ed, last } = editor({ entities: [K], sensors: { health: list } });
    await settle(ed);
    await openRoom(ed, 'Keuken');
    const row = sensorRow(ed, 'Unit health');
    expect(text(row.row)).toContain('Using: binary_sensor.h1, sensor.h2, from the settings for all rooms');
    row.change.click();
    await settle(ed);
    expect(text($(ed, '.override'))).toContain("A change here makes it this room's own, starting from these sensors.");
    expect([1, 2].map((n) => ($(ed, `input[aria-label="Unit health entity ${n}"]`) as HTMLInputElement).value)).toEqual(list);
    const add = $(ed, '#lc-add-health') as HTMLInputElement;
    add.value = 'sensor.h3';
    add.dispatchEvent(new Event('change'));
    expect(last().entities).toEqual([{ entity: K, sensors: { health: [...list, 'sensor.h3'] } }]);
    expect((last().sensors as Record<string, unknown>).health).toEqual(list);
  });

  it('passes the room own settings: off and on again goes back to inheriting, also after a setConfig echo', async () => {
    const { ed, last } = editor({ rooms: [], sensors: { health: list } });
    await settle(ed);
    await openRoom(ed, 'Keuken');
    sensorRow(ed, 'Unit health').sw.click();
    const rooms = () => last().rooms as { entity: string; sensors?: Record<string, unknown> }[] | undefined;
    expect(rooms()!.find((r) => r.entity === K)!.sensors).toEqual({ health: false });
    // Home Assistant sends the saved config back.
    ed.setConfig(last());
    await settle(ed);
    sensorRow(ed, 'Unit health').sw.click();
    expect(rooms()?.some((r) => r.entity === K) ?? false).toBe(false);
    expect((last().sensors as Record<string, unknown>).health).toEqual(list);
  });

  it('a room inheriting off that is switched on and off and on again goes back to inheriting', async () => {
    const { ed, last } = editor({ rooms: [], sensors: { health: false } });
    await settle(ed);
    await openRoom(ed, 'Keuken');
    const rooms = () => last().rooms as { entity: string; sensors?: Record<string, unknown> }[] | undefined;
    sensorRow(ed, 'Unit health').sw.click();
    expect(rooms()!.find((r) => r.entity === K)!.sensors).toEqual({ health: 'auto' });
    ed.setConfig(last());
    await settle(ed);
    sensorRow(ed, 'Unit health').sw.click();
    expect(rooms()!.find((r) => r.entity === K)!.sensors).toEqual({ health: false });
    ed.setConfig(last());
    await settle(ed);
    sensorRow(ed, 'Unit health').sw.click();
    expect(rooms()?.some((r) => r.entity === K) ?? false).toBe(false);
  });

  it('a room own list switched off and on comes back as its own', async () => {
    const own = ['sensor.mine1', 'sensor.mine2'];
    const { ed, last } = editor({ entities: [{ entity: K, sensors: { health: own } }], sensors: { health: list } });
    await settle(ed);
    await openRoom(ed, 'Keuken');
    sensorRow(ed, 'Unit health').sw.click();
    await settle(ed);
    sensorRow(ed, 'Unit health').sw.click();
    expect(last().entities).toEqual([{ entity: K, sensors: { health: own } }]);
  });
});
