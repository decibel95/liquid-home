// @vitest-environment happy-dom
import { afterAll, describe, expect, it, vi } from 'vitest';
import { CARD_TYPES, DOCS_URL, TAGS } from '../src/const';

/** The documented tags: eleven cards, their eleven editors and the internal sheet (plan section 4). */
const DOCUMENTED = [
  'liquid-home-light-card',
  'liquid-home-light-card-editor',
  'liquid-home-tile',
  'liquid-home-tile-editor',
  'liquid-home-badge',
  'liquid-home-badge-editor',
  'liquid-home-room',
  'liquid-home-room-editor',
  'liquid-home-cover-card',
  'liquid-home-cover-card-editor',
  'liquid-home-fan-card',
  'liquid-home-fan-card-editor',
  'liquid-home-media-card',
  'liquid-home-media-card-editor',
  'liquid-home-sensor-card',
  'liquid-home-sensor-card-editor',
  'liquid-home-device-card',
  'liquid-home-device-card-editor',
  'liquid-home-lock-card',
  'liquid-home-lock-card-editor',
  'liquid-home-alarm-card',
  'liquid-home-alarm-card-editor',
  'liquid-home-sheet',
  // Liquid Home 1.0 cards and their editors.
  'liquid-home-person-card',
  'liquid-home-person-card-editor',
  'liquid-home-chips',
  'liquid-home-chips-editor',
  'liquid-home-heading',
  'liquid-home-heading-editor',
  'liquid-home-entity-card',
  'liquid-home-entity-card-editor',
  'liquid-home-vacuum-card',
  'liquid-home-vacuum-card-editor',
  'liquid-home-mower-card',
  'liquid-home-mower-card-editor',
  'liquid-home-valve-card',
  'liquid-home-valve-card-editor',
  'liquid-home-update-card',
  'liquid-home-update-card-editor',
  'liquid-home-weather-card',
  'liquid-home-weather-card-editor',
  'liquid-home-camera-card',
  'liquid-home-camera-card-editor',
  'liquid-home-picture-card',
  'liquid-home-picture-card-editor',
  'liquid-home-todo-card',
  'liquid-home-todo-card-editor',
  // The climate cards, their editors and sheet, with Liquid Climate's tags (Liquid Home 0.8).
  'liquid-climate-card',
  'liquid-climate-card-editor',
  'liquid-climate-tile',
  'liquid-climate-tile-editor',
  'liquid-climate-badge',
  'liquid-climate-badge-editor',
  'liquid-climate-cluster',
  'liquid-climate-cluster-editor',
  'liquid-climate-sheet',
];

/** The picker family the editors define once from core's PICKER_ELEMENTS (plan 2.4): not cards or editors; TAGS lists them (from PICKER_TAGS). */
const PICKERS = [
  'liquid-home-entity-picker',
  'liquid-home-area-picker',
  'liquid-home-device-picker',
  'liquid-home-label-picker',
  'liquid-home-icon-picker',
  'liquid-home-navigation-field',
];

// Liquid Climate's entries are on the page first (both bundles on one dashboard).
window.customCards = [{ type: 'liquid-climate-card', name: 'Liquid Climate', description: 'x' }];
window.customBadges = [
  {
    type: 'liquid-climate-badge',
    name: 'Liquid Climate badge',
    description: 'x',
  },
];

const define = vi.spyOn(customElements, 'define');
await import('../src/index');
const defined = define.mock.calls.map(([tag]) => tag);

// The second copy loads here at module level too, not inside a test: a module graph evaluated during a test counts as
// that test's coverage, so Stryker would run every module-level (static) mutant of src/ instead of ignoring it.
define.mockClear();
vi.resetModules();
const secondLoad = import('../src/index');
await secondLoad.catch(() => undefined);
const definedAgain = define.mock.calls.map(([tag]) => tag);
afterAll(() => define.mockRestore());

describe('custom elements (plan 2.3, 4.2)', () => {
  it('defines exactly the documented tags, each once, all prefixed liquid-home- or (the climate cards) liquid-climate-', () => {
    expect([...defined].sort()).toEqual([...DOCUMENTED, ...PICKERS].sort());
    expect(new Set(defined).size).toBe(defined.length);
    for (const tag of defined) expect(tag.startsWith('liquid-home-') || tag.startsWith('liquid-climate-')).toBe(true);
    // TAGS lists every tag the bundle defines at load, the pickers included (round 4, e2e tags.spec).
    expect(Object.values(TAGS).sort()).toEqual([...DOCUMENTED, ...PICKERS].sort());
  });

  it('every card returns its own editor element from getConfigElement', async () => {
    for (const [card, editor] of [
      [TAGS.light, TAGS.lightEditor],
      [TAGS.tile, TAGS.tileEditor],
      [TAGS.badge, TAGS.badgeEditor],
      [TAGS.room, TAGS.roomEditor],
      [TAGS.cover, TAGS.coverEditor],
      [TAGS.fan, TAGS.fanEditor],
      [TAGS.media, TAGS.mediaEditor],
      [TAGS.sensor, TAGS.sensorEditor],
      [TAGS.device, TAGS.deviceEditor],
      [TAGS.lock, TAGS.lockEditor],
      [TAGS.alarm, TAGS.alarmEditor],
      [TAGS.person, TAGS.personEditor],
      [TAGS.chips, TAGS.chipsEditor],
      [TAGS.heading, TAGS.headingEditor],
      [TAGS.entity, TAGS.entityEditor],
      [TAGS.vacuum, TAGS.vacuumEditor],
      [TAGS.mower, TAGS.mowerEditor],
      [TAGS.valve, TAGS.valveEditor],
      [TAGS.update, TAGS.updateEditor],
      [TAGS.weather, TAGS.weatherEditor],
      [TAGS.camera, TAGS.cameraEditor],
      [TAGS.picture, TAGS.pictureEditor],
      [TAGS.todo, TAGS.todoEditor],
      [TAGS.climateDial, TAGS.climateDialEditor],
      [TAGS.climateTile, TAGS.climateTileEditor],
      [TAGS.climateBadge, TAGS.climateBadgeEditor],
      [TAGS.climateCluster, TAGS.climateClusterEditor],
    ]) {
      const Card = customElements.get(card) as unknown as {
        getConfigElement(): Promise<HTMLElement>;
      };
      const el = await Card.getConfigElement();
      expect(el.localName).toBe(editor);
      expect(el).toBeInstanceOf(customElements.get(editor)!);
    }
  });

  it('a second copy of the bundle defines nothing again and does not throw', async () => {
    await expect(secondLoad).resolves.toBeDefined();
    expect(definedAgain).toEqual([]);
  });
});

describe('picker entries (plan 2.3, D-16)', () => {
  it('lists twenty three entries: the light, cover, fan, media, sensor, device, lock and alarm cards, the twelve 1.0 cards, tile, badge and room once each, next to Liquid Climate', async () => {
    vi.resetModules();
    await import('../src/register');
    const ours = window.customCards!.filter((c) => c.type.startsWith('liquid-home-'));
    expect(ours.map((c) => c.type)).toEqual([TAGS.light, TAGS.cover, TAGS.fan, TAGS.media, TAGS.sensor, TAGS.device, TAGS.lock, TAGS.alarm, TAGS.person, TAGS.chips, TAGS.heading, TAGS.entity, TAGS.vacuum, TAGS.mower, TAGS.valve, TAGS.update, TAGS.weather, TAGS.camera, TAGS.picture, TAGS.todo, TAGS.tile, TAGS.badge, TAGS.room]);
    expect(ours.map((c) => c.name)).toEqual([
      'Liquid Home light card',
      'Liquid Home cover card',
      'Liquid Home fan card',
      'Liquid Home media card',
      'Liquid Home sensor card',
      'Liquid Home device card',
      'Liquid Home lock card',
      'Liquid Home alarm card',
      'Liquid Home person card',
      'Liquid Home chips',
      'Liquid Home heading',
      'Liquid Home entity card',
      'Liquid Home vacuum card',
      'Liquid Home mower card',
      'Liquid Home valve card',
      'Liquid Home update card',
      'Liquid Home weather card',
      'Liquid Home camera card',
      'Liquid Home picture card',
      'Liquid Home to-do card',
      'Liquid Home tile',
      'Liquid Home badge',
      'Liquid Home room',
    ]);
    expect(window.customCards![0].type).toBe('liquid-climate-card');
    // An old liquid-climate.js loaded first keeps its dial entry (first one wins); ours adds the other climate cards.
    expect(window.customCards!.filter((c) => c.type.startsWith('liquid-climate-')).map((c) => c.type)).toEqual([TAGS.climateDial, TAGS.climateTile, TAGS.climateBadge, TAGS.climateCluster]);
    expect(window.customCards![0].name).toBe('Liquid Climate');
    expect(new Set(window.customCards!.map((c) => c.type)).size).toBe(window.customCards!.length);
    for (const c of ours) {
      expect(c.preview).toBe(true);
      expect(c.description.length).toBeGreaterThan(10);
      expect(c.documentationURL).toBe(`${DOCS_URL}/cards/${c.type.replace('liquid-home-', '').replace('-card', '')}`);
      expect(c.type.startsWith('custom:')).toBe(false);
    }
  });

  it('tile and badge describe every domain they take, the room its sensor line; each card its own domain', () => {
    const by = (type: string) => window.customCards!.find((c) => c.type === type)!.description;
    for (const type of [TAGS.tile, TAGS.badge]) expect(by(type)).toMatch(/light, cover, fan, media player or sensor, a switch, helper, script, scene or button, a lock or an alarm panel/);
    expect(by(TAGS.lock)).toContain('one lock');
    expect(by(TAGS.alarm)).toContain('one alarm control panel');
    expect(by(TAGS.room)).toMatch(/lights, covers, fans and media players/);
    expect(by(TAGS.room)).toMatch(/temperature, humidity and alerts from its sensors/);
    expect(by(TAGS.sensor)).toContain('one sensor');
    expect(by(TAGS.device)).toContain('one device');
    expect(by(TAGS.cover)).toContain('cover');
    expect(by(TAGS.fan)).toContain('fan');
    expect(by(TAGS.media)).toContain('media player');
  });

  it('the package description names every domain, as the product description does', async () => {
    const pkg = (await import('../package.json')).default as { description: string };
    const en = (await import('../src/i18n/locales/en.json')).default as { product: { description: string } };
    expect(pkg.description).toMatch(/lights, covers, fans, media players, sensors, devices, switches, locks, alarm panels, people, vacuums, lawn mowers, valves, updates, weather, cameras, pictures, to-do lists, climate, water heaters and humidifiers$/);
    expect(en.product.description).toBe('Glass cards for Home Assistant lights, covers, fans, media players, sensors, devices, switches, locks, alarm panels, people, vacuums, lawn mowers, valves, updates, weather, cameras, pictures and to-do lists');
  });

  it('every card offers a stub config of its own type and domain for the picker preview', async () => {
    const { makeMediaHass } = await import('./cards/room/helpers');
    const { hass } = makeMediaHass();
    const stub = (tag: string) => (customElements.get(tag) as unknown as { getStubConfig(h: unknown): Record<string, unknown> }).getStubConfig(hass);
    expect(stub(TAGS.light)).toMatchObject({ type: `custom:${TAGS.light}`, entity: expect.stringMatching(/^light\./) });
    expect(stub(TAGS.cover)).toMatchObject({ type: `custom:${TAGS.cover}`, entity: expect.stringMatching(/^cover\./) });
    expect(stub(TAGS.fan)).toMatchObject({ type: `custom:${TAGS.fan}`, entity: expect.stringMatching(/^fan\./) });
    expect(stub(TAGS.media)).toMatchObject({ type: `custom:${TAGS.media}`, entity: expect.stringMatching(/^media_player\./) });
    expect(stub(TAGS.tile)).toMatchObject({ type: `custom:${TAGS.tile}`, entity: expect.stringMatching(/^light\./) });
    expect(stub(TAGS.badge)).toMatchObject({ type: `custom:${TAGS.badge}`, entity: expect.stringMatching(/^light\./) });
    expect(stub(TAGS.room)).toMatchObject({ type: `custom:${TAGS.room}`, source: 'area', area: expect.any(String) });
    expect(stub(TAGS.sensor)).toMatchObject({ type: `custom:${TAGS.sensor}`, entity: expect.stringMatching(/^(binary_)?sensor\./) });
    expect(stub(TAGS.device)).toMatchObject({ type: `custom:${TAGS.device}`, device: expect.any(String) });
    // Plan 2.11 stubs: the first lock and the first alarm panel, an example entity without one.
    expect(stub(TAGS.lock)).toMatchObject({ type: CARD_TYPES.lock, entity: expect.stringMatching(/^lock\./) });
    expect(stub(TAGS.alarm)).toMatchObject({ type: CARD_TYPES.alarm, entity: expect.stringMatching(/^alarm_control_panel\./) });
    // The 1.0 cards: a stub of their own type, with the first entity of their domain when there is one.
    for (const [key, domain] of [['person', 'person'], ['entity', ''], ['vacuum', 'vacuum'], ['mower', 'lawn_mower'], ['valve', 'valve'], ['update', 'update'], ['weather', 'weather'], ['camera', 'camera'], ['todo', 'todo']] as const) {
      expect(stub(TAGS[key]), key).toMatchObject({ type: CARD_TYPES[key], entity: expect.stringMatching(new RegExp(`^${domain}`)), config_version: key === 'weather' ? 2 : 1 });
    }
    expect(stub(TAGS.chips)).toMatchObject({ type: CARD_TYPES.chips, entities: expect.any(Array) });
    expect(stub(TAGS.heading)).toMatchObject({ type: CARD_TYPES.heading, title: expect.any(String) });
    expect(stub(TAGS.picture)).toMatchObject({ type: CARD_TYPES.picture, config_version: 1 });
    // Without hass (HA can call it before states are in): an example entity, still a valid config of that card.
    for (const tag of [TAGS.cover, TAGS.fan, TAGS.media]) expect(() => (customElements.get(tag) as any).getStubConfig(undefined)).not.toThrow();
    expect((customElements.get(TAGS.media) as any).getStubConfig(undefined)).toMatchObject({ type: CARD_TYPES.media, entity: 'media_player.example' });
  });

  it('the picker preview is guarded: each card mounts its stub on a hass without its domain, and on none at all', async () => {
    const { makeHass } = await import('./cards/room/helpers');
    const { hass } = makeHass();
    for (const tag of [TAGS.light, TAGS.cover, TAGS.fan, TAGS.media, TAGS.sensor, TAGS.device, TAGS.lock, TAGS.alarm, TAGS.person, TAGS.chips, TAGS.heading, TAGS.entity, TAGS.vacuum, TAGS.mower, TAGS.valve, TAGS.update, TAGS.weather, TAGS.camera, TAGS.picture, TAGS.todo, TAGS.tile, TAGS.badge, TAGS.room]) {
      const Card = customElements.get(tag) as unknown as { getStubConfig(h: unknown): Record<string, unknown> };
      for (const h of [hass, undefined]) {
        const el = document.createElement(tag) as HTMLElement & { setConfig(c: unknown): void; hass?: unknown; updateComplete: Promise<unknown> };
        expect(() => el.setConfig(Card.getStubConfig(h))).not.toThrow();
        el.hass = hass;
        document.body.append(el);
        await expect(el.updateComplete).resolves.toBeDefined();
        expect(el.shadowRoot).not.toBeNull();
        el.remove();
      }
    }
  });

  it('lists the badge in the badge picker once, next to the Liquid Climate badge', () => {
    expect(window.customBadges!.map((c) => c.type)).toEqual(['liquid-climate-badge', TAGS.badge]);
  });

  it('on its own, lists the four climate cards and both badges, with their Liquid Climate names and Liquid Home docs pages', async () => {
    window.customCards = [];
    window.customBadges = [];
    vi.resetModules();
    await import('../src/register');
    const climate = window.customCards!.filter((c) => c.type.startsWith('liquid-climate-'));
    expect(climate.map((c) => [c.type, c.name, c.documentationURL])).toEqual([
      [TAGS.climateDial, 'Liquid Climate', `${DOCS_URL}/cards/climate-dial`],
      [TAGS.climateTile, 'Liquid Climate tile', `${DOCS_URL}/cards/climate-tile`],
      [TAGS.climateBadge, 'Liquid Climate badge', `${DOCS_URL}/cards/climate-badge`],
      [TAGS.climateCluster, 'Liquid Climate cluster', `${DOCS_URL}/cards/climate-cluster`],
    ]);
    for (const c of climate) expect(c.preview).toBe(true);
    expect(window.customCards).toHaveLength(27);
    expect(window.customBadges!.map((c) => c.type)).toEqual([TAGS.badge, TAGS.climateBadge]);
  });

  it('every entry text is free of em-dashes', () => {
    for (const c of [...window.customCards!, ...window.customBadges!]) expect(JSON.stringify(c)).not.toContain(String.fromCharCode(0x2014));
  });
});
