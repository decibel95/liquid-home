// @vitest-environment happy-dom
/// <reference types="vite/client" />
import { describe, expect, it, vi } from 'vitest';
import anchorMap from '../docs/anchors.json';
import docsConfig from '../docs/.vitepress/config.ts?raw';
import hacs from '../hacs.json';
import '../src/index';
import { CARD_TYPES, DOCS_URL } from '../src/const';
import { PICKER } from '../src/register';
import { MEDIA_THROTTLE_MS, SEEK_ECHO_S, TRACK_RESTART_S, VOLUME_STEP_PERCENT } from '../src/media/writer';
import { defaultConfig as light, normalizeConfig as normalizeLight, LIGHT_MODES } from '../src/cards/light/config';
import { defaultConfig as tile, TAP_ACTIONS, normalizeConfig as normalizeTile } from '../src/cards/tile/config';
import { defaultConfig as badge } from '../src/cards/badge/config';
import { defaultConfig as room, normalizeConfig as normalizeRoom } from '../src/cards/room/config';
import { defaultConfig as cover } from '../src/cards/cover/config';
import { defaultConfig as fan } from '../src/cards/fan/config';
import { defaultConfig as mediaCard } from '../src/cards/media/config';
import { defaultConfig as sensor, normalizeConfig as normalizeSensor } from '../src/cards/sensor/config';
import { defaultConfig as device } from '../src/cards/device/config';
import { defaultConfig as weather } from '../src/cards/weather/config';
import { parseThresholds } from '../src/sensors';
import { allFixtures, makeHass } from './climate/fixtures';
// The media scripts are untyped .mjs files.
// @ts-expect-error no declaration file
import { SCENES } from '../scripts/media/stills.mjs';
// @ts-expect-error no declaration file
import { ANIMATIONS } from '../scripts/media/animations.mjs';

// The markdown sources of the docs site (node_modules, the build output and public are not in these globs).
const pages = import.meta.glob(['../docs/*.md', '../docs/cards/*.md'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const media = Object.keys(import.meta.glob('../docs/public/media/**/*')).map((f) => f.slice('../docs/public'.length));

/** The page path ("/cards/light") of a markdown source. */
const pagePath = (file: string) => file.replace('../docs', '').replace(/\.md$/, '').replace(/\/index$/, '') || '/';
const source = (path: string) => pages[`../docs${path === '/' ? '/index' : path}.md`];

/** Every picker entry has a docs page, the four climate entries (from Liquid Climate) included. */
const DOCUMENTED_PICKER = Object.values(PICKER);

/** Heading ids outside code fences: the explicit `{#id}`. Headings without one are listed by line. */
function headingIds(markdown: string): { ids: Set<string>; missing: number[] } {
  const ids = new Set<string>();
  const missing: number[] = [];
  let fence = false;
  markdown.split(/\r?\n/).forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) return;
    const m = /^#{1,6}\s+(.*?)\s*$/.exec(line);
    if (!m) return;
    const explicit = /\s\{#([^}\s]+)\}$/.exec(m[1]);
    if (explicit) ids.add(explicit[1]);
    else missing.push(i + 1);
  });
  return { ids, missing };
}

const ids = new Map<string, Set<string>>();
const headings = new Map<string, Set<string>>();
for (const [file, md] of Object.entries(pages)) {
  const h = headingIds(md);
  headings.set(file, h.ids);
  ids.set(pagePath(file), h.ids);
}

const split = (target: string): [string, string] => {
  const [path, hash = ''] = target.split('#');
  return [path, hash];
};

describe('docs anchors', () => {
  it('finds the docs pages', () => {
    expect([...ids.keys()]).toEqual(
      expect.arrayContaining(['/', '/getting-started', '/theming', '/languages', '/troubleshooting', '/cards/light', '/cards/cover', '/cards/fan', '/cards/media', '/cards/tile', '/cards/badge', '/cards/room', '/cards/sensor', '/cards/device', '/cards/climate-dial', '/cards/climate-tile', '/cards/climate-badge', '/cards/climate-cluster', '/climate-sensors', '/climate-status-rows']),
    );
  });

  it('every heading has an explicit {#id}, so the anchors do not depend on a slug rule', () => {
    for (const [file, md] of Object.entries(pages)) {
      expect(headingIds(md).missing.map((line) => `${file}:${line}`), `headings without {#id} in ${file}`).toEqual([]);
    }
  });

  it('heading ids are unique on a page', () => {
    for (const [file, md] of Object.entries(pages)) {
      const all = [...md.matchAll(/^#{1,6}\s+.*\{#([^}\s]+)\}\s*$/gm)].map((m) => m[1]);
      expect(all.filter((id, i) => all.indexOf(id) !== i), file).toEqual([]);
    }
  });

  it('every anchor in anchors.json is a heading id on its page', () => {
    for (const [name, target] of Object.entries(anchorMap.anchors)) {
      const [path, hash] = split(target);
      expect(ids.has(path), `${name}: no page ${path}`).toBe(true);
      expect(ids.get(path)!.has(hash), `${name}: no heading id ${hash} on ${path}`).toBe(true);
    }
  });

  it('every anchor is `<card>-<slug>` on the page of that card, as the editors build their help links', () => {
    for (const [name, target] of Object.entries(anchorMap.anchors)) {
      const [card, slug] = name.split('.');
      expect(target, name).toBe(`/cards/${card}#${card}-${slug.replaceAll('_', '-')}`);
    }
  });

  it('documents the anchors the editors need for tap action and write hold', () => {
    expect(anchorMap.anchors).toMatchObject({
      'tile.tap_action': '/cards/tile#tile-tap-action',
      'tile.write_hold': '/cards/tile#tile-write-hold',
      'badge.tap_action': '/cards/badge#badge-tap-action',
    });
  });

  it('every internal link in the docs points at an existing page and heading', () => {
    for (const [file, md] of Object.entries(pages)) {
      for (const m of md.matchAll(/\]\(#([^)\s]+)\)/g)) {
        expect(headings.get(file)!.has(m[1]), `${file}: link to missing heading on the same page #${m[1]}`).toBe(true);
      }
      for (const m of md.matchAll(/\]\((\/[^)\s]*)\)/g)) {
        const [path, hash] = split(m[1]);
        if (path.startsWith('/media/')) continue;
        expect(ids.has(path), `${file}: link to missing page ${m[1]}`).toBe(true);
        if (hash) expect(ids.get(path)!.has(hash), `${file}: link to missing heading ${m[1]}`).toBe(true);
      }
    }
  });
});

describe.each([
  ['dial', 'liquid-climate-card-editor', 'custom:liquid-climate-card'],
  ['tile', 'liquid-climate-tile-editor', 'custom:liquid-climate-tile'],
  ['badge', 'liquid-climate-badge-editor', 'custom:liquid-climate-badge'],
  ['cluster', 'liquid-climate-cluster-editor', 'custom:liquid-climate-cluster'],
])('climate %s editor help links', (card, tag, type) => {
  it('all resolve to a documented anchor', async () => {
    const known = new Set(Object.values(anchorMap.anchors));
    const hass = makeHass(allFixtures, '°C');
    const ed = document.createElement(tag) as HTMLElement & Record<string, any>;
    ed.setConfig({ type, entity: card === 'cluster' ? undefined : 'climate.keuken_airco' });
    ed.hass = hass;
    document.body.append(ed);
    await ed.updateComplete;
    // The dial shows one tab at a time: visit all of them.
    const hrefs = new Set<string>();
    const tabs = [...ed.shadowRoot!.querySelectorAll<HTMLElement>('[role=tab]')];
    for (let i = 0; i < Math.max(1, tabs.length); i++) {
      if (tabs.length) tabs[i].click();
      for (let n = 0; n < 4; n++) {
        await new Promise((r) => setTimeout(r, 0));
        await ed.updateComplete;
      }
      for (const a of ed.shadowRoot!.querySelectorAll<HTMLAnchorElement>('a.help')) hrefs.add(a.getAttribute('href')!);
    }
    ed.remove();
    expect(hrefs.size).toBeGreaterThan(2);
    for (const href of hrefs) {
      expect(href.startsWith(`${DOCS_URL}/`), href).toBe(true);
      expect(href.startsWith(`${DOCS_URL}/cards/climate-${card}#`), href).toBe(true);
      const target = href.slice(DOCS_URL.length);
      expect(known.has(target), `${href} is not in docs/anchors.json`).toBe(true);
      const [path, hash] = split(target);
      expect(ids.get(path)?.has(hash), `${href} has no heading in the docs`).toBe(true);
    }
  });
});

/** Every key of a default config as a dotted path, objects flattened (`look.glass`), arrays kept whole. */
function paths(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v) ? paths(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

/** Options that have no default (and so are not in defaultConfig) but exist in the config types. */
const OPTIONAL = {
  light: ['name', 'controls.modes'],
  tile: ['name', 'card_controls.modes', 'card_controls.presets', 'card_controls.sources', 'card_controls.sound_modes', 'thresholds', 'hours_to_show', 'size', 'icon', 'icon_type', 'primary_info', 'secondary_info', 'show_sparkline', 'hold_action', 'double_tap_action', 'icon_tap_action', 'icon_hold_action', 'icon_double_tap_action', 'card_controls'],
  badge: ['name', 'icon', 'show_name', 'show_state', 'show_icon', 'show_entity_picture', 'color', 'thresholds', 'hold_action', 'double_tap_action'],
  room: ['title', 'area', 'entities', 'power_entity', 'domains', 'show_sensors', 'layout', 'navigation_path', 'temperature_entity', 'humidity_entity'],
  cover: ['name'],
  fan: ['name'],
  media: ['name'],
  sensor: ['name', 'thresholds'],
  device: ['name'],
  weather: ['name', 'temperature_entity', 'rain_entity', 'rain_rate_entity', 'tap_action', 'hold_action'],
} as const;

describe.each([
  ['light', light],
  ['tile', tile],
  ['badge', badge],
  ['room', room],
  ['cover', cover],
  ['fan', fan],
  ['media', mediaCard],
  ['sensor', sensor],
  ['device', device],
  ['weather', weather],
] as const)('%s options', (card, defaults) => {
  const text = source(`/cards/${card}`);
  // A "From x.y" migration table (old option names) is not part of the options.
  const optionsStart = text.indexOf('## Options');
  const optionsEnd = Math.min(text.indexOf('## Editor groups'), ...[text.indexOf('### From ', optionsStart)].filter((i) => i >= 0));
  const options = text.slice(optionsStart, optionsEnd);
  const documented = new Set([...options.matchAll(/^\|\s*`([^`]+)`/gm)].map((m) => m[1]));
  const all = [...new Set([...paths(defaults as Record<string, unknown>).filter((p) => p !== 'type'), ...OPTIONAL[card]])];

  it('has an Options table', () => {
    expect(documented.size).toBeGreaterThan(3);
  });

  it('documents every option in the Options table (the look options as one `look` row)', () => {
    for (const option of all) {
      const ok = documented.has(option) || (option.startsWith('look.') && documented.has('look'));
      expect(ok, `${card}: option ${option} is not in the Options table of docs/cards/${card}.md`).toBe(true);
    }
  });

  it('lists no option that does not exist', () => {
    const known = new Set([...all, 'look', 'controls', 'type']);
    for (const d of documented) expect(known.has(d), `${card}: documented option ${d} is not an option of the card`).toBe(true);
  });

  it('shows the default of every option with a default', () => {
    const rows = [...options.matchAll(/^\|\s*`([^`]+)`\s*\|\s*([^|]*)\|/gm)];
    const byName = new Map(rows.map((r) => [r[1], r[2].trim()]));
    const defaultOf = (path: string) => path.split('.').reduce<any>((o, k) => o?.[k], defaults);
    for (const [name, shown] of byName) {
      if (name === 'look' || name === 'controls') continue;
      const def = defaultOf(name);
      if (def === undefined || def === '' || name === 'source') continue;
      expect(shown, `${card}: default of ${name}`).toContain(String(def));
    }
  });

  it('writes the card type in the page', () => {
    expect(text).toContain(`type: ${CARD_TYPES[card]}`);
  });

  it('has its editor help sections', () => {
    const own = [...ids.get(`/cards/${card}`)!];
    for (const [name, target] of Object.entries(anchorMap.anchors)) if (name.startsWith(`${card}.`)) expect(own).toContain(split(target)[1]);
  });
});

/** The values in backticks in the description cell of an option row, e.g. `sheet`, `more-info`, `none`. */
function valuesOf(markdown: string, option: string): string[] {
  const row = markdown.split('\n').find((l) => l.startsWith(`| \`${option}\``));
  expect(row, `row ${option}`).toBeDefined();
  return [...row!.split('|').slice(3).join('|').matchAll(/`([^`]+)`/g)].map((m) => m[1]);
}

describe('docs allowed values match the code', () => {
  it('tap_action on the tile and the badge lists exactly the values the code accepts', () => {
    for (const card of ['tile', 'badge']) {
      const doc = valuesOf(source(`/cards/${card}`), 'tap_action');
      // `choice` is a tap of select and input_select entities only (0.7).
      expect([...new Set(doc)].sort(), card).toEqual([...TAP_ACTIONS, 'choice'].sort());
      for (const v of doc) expect(normalizeTile({ entity: v === 'choice' ? 'select.a' : 'light.a', tap_action: v }).tap_action, `${card} ${v}`).toBe(v);
    }
    expect(normalizeTile({ entity: 'light.a', tap_action: 'bogus' }).tap_action).toBe('sheet');
  });

  it('source lists exactly area and list', () => {
    const doc = [...new Set(valuesOf(source('/cards/room'), 'source'))];
    expect([...doc].sort()).toEqual(['area', 'list']);
    for (const v of doc) expect(normalizeRoom({ source: v }).source).toBe(v);
  });

  it('look.glass and look.motion list exactly the values the code keeps', () => {
    const theming = source('/theming');
    const glass = valuesOf(theming, 'glass');
    const motion = valuesOf(theming, 'motion');
    expect(glass.sort()).toEqual(['dark', 'light', 'theme']);
    expect(motion.sort()).toEqual(['minimal', 'rich', 'subtle']);
    for (const g of glass) expect(normalizeLight({ entity: 'light.a', look: { glass: g } }).look.glass).toBe(g);
    for (const m of motion) expect(normalizeLight({ entity: 'light.a', look: { motion: m } }).look.motion).toBe(m);
    expect(normalizeLight({ entity: 'light.a', look: { glass: 'x', motion: 'x' } }).look).toMatchObject({ glass: 'theme', motion: 'rich' });
  });

  it('controls.modes on the light card lists exactly the light modes', () => {
    const row = valuesOf(source('/cards/light'), 'controls.modes');
    expect([...row].sort()).toEqual([...LIGHT_MODES].sort());
  });
});

describe('docs sensor and device values match the code', () => {
  it('hours_to_show documents the range the card keeps, and the threshold colours are the ones it accepts', () => {
    const text = source('/cards/sensor');
    expect(text).toContain('1 to 168');
    expect(normalizeSensor({ entity: 'sensor.a', hours_to_show: 500 }).hours_to_show).toBe(168);
    expect(normalizeSensor({ entity: 'sensor.a', hours_to_show: 0 }).hours_to_show).toBe(1);
    const colours = valuesOf(text, 'thresholds').filter((c) => ['cool', 'warn', 'alert'].includes(c));
    expect([...colours].sort()).toEqual(['alert', 'cool', 'warn']);
    for (const colour of colours) expect(parseThresholds([{ below: 1, colour }])).toHaveLength(1);
    expect(parseThresholds([{ below: 1, colour: 'heat' }])).toHaveLength(0);
  });

  it('the device page says show_diagnostic is on by default, as the code has it', () => {
    expect(device.show_diagnostic).toBe(true);
    expect(source('/cards/device')).not.toMatch(/\| `show_diagnostic` \| `false`/);
  });

  it('says colour is the British spelling', () => {
    expect(source('/cards/sensor')).toMatch(/spelled the British way/);
    expect(source('/getting-started')).toMatch(/British spelling/);
  });

  it('the sensor card page keeps the troubleshooting anchors it links to', () => {
    for (const hash of ['troubleshooting-sparkline', 'troubleshooting-device-children', 'troubleshooting-device-names']) {
      expect(ids.get('/troubleshooting')!.has(hash), hash).toBe(true);
    }
  });
});

describe('docs content', () => {
  it('every example YAML on the card pages has a known card type and a light, cover, fan or media player entity', () => {
    const types = Object.values(CARD_TYPES);
    for (const card of ['light', 'tile', 'badge', 'room', 'sensor', 'device', 'lock', 'alarm']) {
      const text = source(`/cards/${card}`);
      for (const m of text.matchAll(/```yaml\n([\s\S]*?)```/g)) {
        // A header example (`type: sections`) holds badges: the card type is the first `custom:` one.
        const t = /type:\s*(custom:\S+)/.exec(m[1])?.[1];
        expect(types, `${card}: ${t}`).toContain(t);
        for (const e of m[1].matchAll(/\b(entity|power_entity):\s*(\S+)/g)) expect(e[2], card).toMatch(e[1] === 'power_entity' ? /^light\.[a-z0-9_]+$/ : /^(light|cover|fan|media_player|sensor|binary_sensor|switch|lock|alarm_control_panel|person|vacuum|number|input_number|select|input_select|climate)\.[a-z0-9_]+$/);
      }
    }
  });

  it('names the picker entries exactly as the cards register them', () => {
    const start = source('/getting-started');
    for (const entry of DOCUMENTED_PICKER) expect(start, entry.name).toContain(entry.name);
    expect(start).toContain('badge picker');
  });

  it('every card page links back to the picker name', () => {
    // The page of an entry is its documentationURL (the climate cards: /cards/climate-dial and so on).
    for (const entry of DOCUMENTED_PICKER) {
      const page = entry.documentationURL.slice(DOCS_URL.length);
      expect(source(page), page).toContain(`"${entry.name}"`);
    }
  });

  it('every 1.0 card page has its example, its entity and look anchors and an Options table', () => {
    for (const card of ['person', 'chips', 'heading', 'entity', 'vacuum', 'mower', 'valve', 'update', 'weather', 'camera', 'picture', 'todo'] as const) {
      const text = source(`/cards/${card}`);
      expect(text, card).toContain(`type: ${CARD_TYPES[card]}`);
      expect(text, card).toContain('## Options');
      for (const slug of ['entity', 'look']) {
        expect(anchorMap.anchors[`${card}.${slug}` as keyof typeof anchorMap.anchors], `${card}.${slug}`).toBe(`/cards/${card}#${card}-${slug}`);
        expect(ids.get(`/cards/${card}`)!.has(`${card}-${slug}`), `${card}-${slug}`).toBe(true);
      }
    }
  });

  it('states the minimum Home Assistant version of hacs.json', () => {
    expect(source('/getting-started')).toContain(`Home Assistant ${hacs.homeassistant}`);
    expect(source('/')).not.toBeUndefined();
  });

  it('documents the writes: 300 ms throttle, hold of the sent value, release at 0 turns off', () => {
    const text = source('/cards/light');
    expect(text).toMatch(/300 ms/);
    expect(text).toMatch(/write_hold/);
    expect(text).toMatch(/0 %[^\n]*light\.turn_off/);
    expect(source('/cards/light')).toMatch(/`10`/);
  });

  it('theming names the shared variables, and says --lc-tint and look.tint are for the climate cards only', () => {
    const text = source('/theming');
    expect(text).toContain('`--lc-blur`');
    expect(text).toContain('`--lc-radius`');
    expect(text).toMatch(/`--lc-tint`\s*\|[^|\n]*No effect on the Liquid Home cards/);
    expect(text).not.toMatch(/No effect on Liquid Home cards/);
    expect(text).toMatch(/Liquid Home cards have no `look\.tint`/);
    expect(text).toMatch(/climate cards\]\([^)]*\) have it/);
  });

  it('has no em-dash or en-dash anywhere in the docs sources', () => {
    for (const [file, md] of Object.entries(pages)) expect(md, file).not.toMatch(/[\u2013\u2014]/);
    expect(docsConfig).not.toMatch(/[\u2013\u2014]/);
  });
});

describe('media docs match the code constants', () => {
  it('names the throttle, the seek echo window, the track restart rule and the step size', () => {
    const text = source('/cards/media');
    expect(text).toContain(`${MEDIA_THROTTLE_MS} ms`);
    expect(text).toMatch(new RegExp(`within ${SEEK_ECHO_S} s`));
    expect(text).toMatch(new RegExp(`under ${TRACK_RESTART_S} s`));
    expect(text).toContain(`${VOLUME_STEP_PERCENT} %`);
    expect(source('/cards/tile')).toContain(`${VOLUME_STEP_PERCENT} %`);
  });

  it('says where media players are covered on the other pages', () => {
    expect(source('/cards/room')).toContain('media_player');
    expect(source('/troubleshooting')).toMatch(/media player without an area/);
    expect(source('/troubleshooting')).toContain('entity_picture');
    expect(source('/theming')).toContain('faint tint');
    expect(source('/getting-started')).toContain('The eleven cards');
  });
});

describe('docs 0.6 pages', () => {
  it('the action pages warn that a code in action data is stored in plain text, and say what the editor does with unsupported types', () => {
    expect(source('/cards/tile')).toMatch(/plain text/);
    expect(source('/cards/tile')).toMatch(/`assist` and `fire-dom-event`\) as Nothing/);
    expect(source('/cards/badge')).toMatch(/plain text/);
  });

  it('states first match wins on the tile and the badge, and the card_mod migration', () => {
    expect(source('/cards/tile')).toMatch(/first rule that matches wins/);
    expect(source('/cards/badge')).toMatch(/first rule of `thresholds` that matches wins/);
    expect(source('/cards/tile')).toContain('Moving from card_mod overrides');
  });

  it('has the Companion note in troubleshooting and getting started', () => {
    expect(source('/troubleshooting')).toContain('Configuration error');
    expect(source('/getting-started')).toContain('troubleshooting-companion');
  });
});

describe('climate docs pages (0.8)', () => {
  it('every climate page shows the picker name, its type and its stills', () => {
    for (const [card, type] of [['dial', 'card'], ['tile', 'tile'], ['badge', 'badge'], ['cluster', 'cluster']]) {
      const text = source(`/cards/climate-${card}`);
      expect(text, card).toContain(`custom:liquid-climate-${type}`);
      expect(text, card).toContain(`/media/climate-${card}-light.png`);
      expect(text, card).toContain(`/media/climate-${card}-dark.png`);
    }
  });

  it('the getting-started page tells how to move from Liquid Climate', () => {
    const text = source('/getting-started');
    expect(text).toContain('Moving from Liquid Climate');
    expect(text).toContain('liquid-climate.js');
    expect(text).toMatch(/first[^.]*defines the cards/);
    expect(text).not.toContain('Next to Liquid Climate');
  });
});

describe('docs base path', () => {
  it('DOCS_URL has no trailing slash and a one-segment path', () => {
    expect(DOCS_URL.endsWith('/')).toBe(false);
    expect(new URL(DOCS_URL).pathname).toMatch(/^\/[^/]+$/);
  });

  it('the VitePress base is the path of DOCS_URL with a trailing slash', async () => {
    vi.stubEnv('DOCS_BASE', '');
    vi.resetModules();
    const { default: config } = await import('../docs/.vitepress/config');
    vi.unstubAllEnvs();
    expect(config.base).toBe(`${new URL(DOCS_URL).pathname}/`);
  });
});

describe('docs editor sections (0.7)', () => {
  it('every card page says each option has a field in the visual editor, right under its editor heading', () => {
    for (const card of ['light', 'cover', 'fan', 'media', 'sensor', 'device', 'lock', 'alarm', 'tile', 'badge', 'room']) {
      const text = source(`/cards/${card}`);
      const after = text.slice(text.indexOf('## Editor groups'));
      expect(after.split('\n').slice(1, 4).join(' '), card).toContain('Every option of this card has a field in the visual editor');
    }
  });
});

describe('docs media', () => {
  it('has a light and a dark still for every scene of the media pipeline, and the animations', () => {
    expect(SCENES).toEqual(['light', 'cover', 'fan', 'media', 'sensor', 'device', 'tile', 'tile-compact', 'lock', 'alarm', 'badge', 'badge-header', 'tile-number-select', 'tile-number', 'tile-select', 'room', 'person', 'chips', 'heading', 'entity', 'vacuum', 'mower', 'valve', 'update', 'weather', 'weather-sizes', 'camera', 'picture', 'todo', 'room-compact', 'climate-fan-modes']);
    for (const scene of SCENES as string[]) for (const theme of ['light', 'dark']) expect(media).toContain(`/media/${scene}-${theme}.png`);
    for (const name of Object.keys(ANIMATIONS)) {
      expect(media).toContain(`/media/${name}.webp`);
      expect(media).toContain(`/media/${name}.gif`);
    }
  });

  it('every /media/ reference in the pages is a file in docs/public/media', () => {
    let seen = 0;
    for (const [file, text] of Object.entries(pages)) {
      for (const m of text.matchAll(/\/media\/[\w./-]+/g)) {
        seen++;
        expect(media, `${file} references ${m[0]}`).toContain(m[0]);
      }
    }
    expect(seen).toBeGreaterThan(10);
  });

  it('every card page shows its light and dark still', () => {
    for (const card of ['light', 'cover', 'fan', 'media', 'sensor', 'device', 'lock', 'alarm', 'tile', 'badge', 'room']) {
      const text = source(`/cards/${card}`);
      expect(text, card).toContain(`/media/${card}-light.png`);
      expect(text, card).toContain(`/media/${card}-dark.png`);
    }
    expect(source('/cards/tile')).toContain('/media/tile-compact-light.png');
    for (const card of ['person', 'chips', 'heading', 'entity', 'vacuum', 'mower', 'valve', 'update', 'weather', 'camera', 'picture', 'todo']) {
      const text = source(`/cards/${card}`);
      expect(text, card).toContain(`/media/${card}-light.png`);
      expect(text, card).toContain(`/media/${card}-dark.png`);
    }
    expect(source('/cards/room')).toContain('/media/room-compact-light.png');
    for (const card of ['climate-cluster', 'climate-tile']) for (const theme of ['light', 'dark']) expect(source(`/cards/${card}`), card).toContain(`/media/climate-fan-modes-${theme}.png`);
  });

  it('every <img> tag is plain attributes in double quotes, so markdown renders it (no quote inside an alt)', () => {
    for (const [file, md] of Object.entries(pages)) for (const m of md.matchAll(/^<img\b.*$/gm)) expect(m[0], file).toMatch(/^<img(?:\s+[\w-]+="[^"]*")+\s*\/?>$/);
  });

  it('every image has alt text', () => {
    for (const [file, md] of Object.entries(pages)) for (const m of md.matchAll(/<img\b[^>]*>/g)) expect(m[0], file).toMatch(/\balt="[^"]+"/);
  });
});
