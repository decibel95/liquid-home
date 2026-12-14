// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ICONS, PALETTE, STATUS_COLORS, TINT, rgba, thresholdColour, tone, type HomeAssistant } from '@decibel95/liquid-core';
import '../../../src/cards/badge';
import { LiquidHomeBadge, badgeState } from '../../../src/cards/badge/liquid-home-badge';
import { badgeShow, normalizeConfig, pruneConfig, sheetConfig } from '../../../src/cards/badge/config';
import { offColour } from '../../../src/lights';
import { genericActive } from '../../../src/generic';
import { fakeHass, $, cssRules, type AnyEl } from '../tile/helpers';

const choice = vi.hoisted(() => ({ calls: [] as unknown[][], closed: [] as unknown[][] }));
vi.mock('../../../src/selects/choice', () => ({ openChoice: (...a: unknown[]) => void choice.calls.push(a), closeChoice: (...a: unknown[]) => void choice.closed.push(a) }));

/**
 * The 0.7 badge overhaul (plan 2.3.1; P6-COL-1 to 4, P6-TOK-1 to 6, P6-CHO-1 to 5, GD7-10 to GD7-12): the gate 1
 * "Derived and fixture states" table for person, vacuum, the generic badge and the show_* matrix.
 */

const WORDS: Record<string, string> = { home: 'Home', not_home: 'Away', docked: 'Docked', cleaning: 'Cleaning', returning: 'Returning to dock', paused: 'Paused', idle: 'Idle', error: 'Error', unavailable: 'Unavailable', unknown: 'Unknown', closed: 'Closed', open: 'Open', heat: 'Heat', off: 'Off', active: 'Active', recording: 'Recording', ridiculous_speed: 'Ridiculous speed' };
const stamp = { last_changed: '2026-12-05T10:00:00Z', last_updated: '2026-12-05T10:00:00Z', context: { id: '', parent_id: null, user_id: null } };
const mk = (id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: id, state, attributes, ...stamp });

const AVATAR = '/api/image/serve/avatar/512x512';
const STATES = [
  mk('sensor.outside_temperature', '15.6', { friendly_name: 'Outside Temperature', device_class: 'temperature', unit_of_measurement: '°C' }),
  mk('sensor.battery', '12', { friendly_name: 'Phone battery', device_class: 'battery', unit_of_measurement: '%' }),
  mk('sensor.power', '100', { friendly_name: 'Omvormer', device_class: 'power', unit_of_measurement: 'W' }),
  mk('person.lh_fixture_person', 'home', { friendly_name: 'Person fixture', entity_picture: AVATAR }),
  mk('person.work', 'Work', { friendly_name: 'Person fixture', entity_picture: AVATAR }),
  mk('person.away', 'not_home', { friendly_name: 'Person fixture', entity_picture: AVATAR }),
  mk('person.test', 'unknown', { friendly_name: 'test' }),
  mk('person.plain', 'home', { friendly_name: 'Plain person' }),
  mk('person.local', 'home', { friendly_name: 'Local', entity_picture: '/remote.png', entity_picture_local: '/local.png' }),
  ...['docked', 'cleaning', 'returning', 'paused', 'idle', 'error', 'unavailable'].map((v) => mk(`vacuum.${v}`, v, { friendly_name: 'Demo vacuum 0 ground floor' })),
  mk('valve.orchard', 'closed', { friendly_name: 'Orchard' }),
  mk('valve.garden', 'open', { friendly_name: 'Garden' }),
  mk('date.date', '2020-01-01', { friendly_name: 'Date', icon: 'mdi:calendar' }),
  mk('thermostat.heater', 'heat', { friendly_name: 'Heater' }),
  mk('thermostat.off', 'off', { friendly_name: 'Heater off' }),
  mk('thermostat.gone', 'unavailable', { friendly_name: 'Heater gone' }),
  mk('thermostat.attr', 'heat', { friendly_name: 'Attribute', icon: 'mdi:account' }),
  mk('timer.kitchen', 'idle', { friendly_name: 'Kitchen timer' }),
  mk('lawn_mower.mower', 'returning', { friendly_name: 'Mower' }),
  mk('lawn_mower.docked', 'docked', { friendly_name: 'Mower docked' }),
  mk('camera.front', 'recording', { friendly_name: 'Front camera' }),
  mk('conversation.assist', 'unknown', { friendly_name: 'Assist' }),
  mk('select.speed', 'ridiculous_speed', { friendly_name: 'Speed', options: ['light_speed', 'ridiculous_speed'] }),
  mk('input_select.mode', 'b', { friendly_name: 'Mode', options: ['a', 'b'] }),
  // 0.6 domains with an attribute icon and a registry icon: the 0.6 badge ignored both (round 2, plan line 282).
  mk('cover.shade_icon', 'open', { friendly_name: 'Shade', icon: 'mdi:account', current_position: 70, supported_features: 15 }),
  mk('switch.plug_icon', 'on', { friendly_name: 'Plug', icon: 'mdi:account' }),
  mk('sensor.temp_icon', '19', { friendly_name: 'Temp', device_class: 'temperature', unit_of_measurement: '°C', icon: 'mdi:account' }),
  mk('fan.fan_icon', 'on', { friendly_name: 'Fan', icon: 'mdi:account', percentage: 50 }),
  mk('lock.door_icon', 'locked', { friendly_name: 'Door', icon: 'mdi:account' }),
  mk('number.temperature_setting', '22', { friendly_name: 'Temperature setting', device_class: 'temperature', unit_of_measurement: '°C', min: 15, max: 35, step: 1 }),
];

function hassFor(glass: 'dark' | 'light' = 'dark'): { hass: HomeAssistant; calls: unknown[][]; ids: Record<string, string> } {
  const fh = fakeHass({ darkMode: glass === 'dark' });
  const calls: unknown[][] = [];
  const states = { ...fh.hass.states } as Record<string, unknown>;
  for (const s of STATES) states[s.entity_id] = s;
  const hass = {
    ...fh.hass,
    states,
    entities: { 'thermostat.registry': { icon: 'mdi:power-sleep' }, 'sensor.outside_temperature': { icon: 'mdi:power-sleep' }, 'cover.shade_icon': { icon: 'mdi:power-sleep' }, 'switch.plug_icon': { icon: 'mdi:power-sleep' } },
    hassUrl: (p: string) => `https://ha.test${p}`,
    formatEntityState: (s: { state: string; attributes: Record<string, unknown> }) => WORDS[s.state] ?? (s.attributes.unit_of_measurement ? `${s.state} ${s.attributes.unit_of_measurement}` : s.state),
    callService: async (...a: unknown[]) => void calls.push(a),
  } as unknown as HomeAssistant;
  (hass.states as Record<string, unknown>)['thermostat.registry'] = mk('thermostat.registry', 'heat', { friendly_name: 'Registry' });
  return { hass, calls, ids: fh.ids };
}

function setup(entity: string, cfg: Record<string, unknown> = {}, glass: 'dark' | 'light' = 'dark') {
  const h = hassFor(glass);
  const badge = document.createElement('liquid-home-badge') as AnyEl;
  badge.setConfig({ type: 'custom:liquid-home-badge', entity, look: { glass }, ...cfg });
  badge.hass = h.hass;
  document.body.append(badge);
  return { badge, ...h };
}

const root = (b: AnyEl) => $(b, '.badge') as HTMLElement;
const cls = (b: AnyEl) => root(b).className.split(/\s+/);
const txt = (b: AnyEl) => ($(b, '.txt')?.textContent ?? '').replace(/\s+/g, ' ').trim();
const circle = (b: AnyEl) => $(b, '.ic') as HTMLElement | null;
const rgbaRe = (hex: string, a: number) => new RegExp(rgba(hex, a).replace(/[(),.]/g, (c) => `\\${c}`).replace(/,/g, ',\\s*'));
const NEUTRAL = { dark: PALETTE.neutral, light: tone(PALETTE.neutral, 'light') };
const PLAIN = { dark: offColour('dark'), light: offColour('light') };

beforeEach(() => {
  choice.calls.length = 0;
  choice.closed.length = 0;
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('show_* layouts (P6-TOK-1, P6-TOK-2, the class contract of RC6)', () => {
  const T = 'sensor.outside_temperature';
  /** show flags, then the layout the card draws. */
  const MATRIX: { name: string; cfg: Record<string, unknown>; classes: string[]; absent: string[]; text: string; label: string; icon: boolean }[] = [
    { name: 'name, state, icon: two lines', cfg: {}, classes: ['pill'], absent: ['one', 'noicon', 'round'], text: 'Outside Temperature 15.6 °C', label: 'Outside Temperature: 15.6 °C', icon: true },
    { name: 'state, icon: one line', cfg: { show_name: false }, classes: ['pill', 'one'], absent: ['noicon', 'round'], text: '15.6 °C', label: 'Outside Temperature: 15.6 °C', icon: true },
    { name: 'name, icon: one line, the name', cfg: { show_state: false }, classes: ['pill', 'one'], absent: ['noicon', 'round'], text: 'Outside Temperature', label: 'Outside Temperature', icon: true },
    { name: 'icon only: round', cfg: { show_name: false, show_state: false }, classes: ['round'], absent: ['pill', 'one', 'noicon'], text: '', label: 'Outside Temperature: 15.6 °C', icon: true },
    { name: 'icon_only alias: round', cfg: { icon_only: true }, classes: ['round'], absent: ['pill', 'one', 'noicon'], text: '', label: 'Outside Temperature: 15.6 °C', icon: true },
    { name: 'name, state, no icon: two lines without a circle', cfg: { show_icon: false }, classes: ['pill', 'noicon'], absent: ['one', 'round'], text: 'Outside Temperature 15.6 °C', label: 'Outside Temperature: 15.6 °C', icon: false },
    { name: 'state, no icon: one line', cfg: { show_name: false, show_icon: false }, classes: ['pill', 'noicon', 'one'], absent: ['round'], text: '15.6 °C', label: 'Outside Temperature: 15.6 °C', icon: false },
    { name: 'name, no icon: one line, the name', cfg: { show_state: false, show_icon: false }, classes: ['pill', 'noicon', 'one'], absent: ['round'], text: 'Outside Temperature', label: 'Outside Temperature', icon: false },
    { name: 'nothing shown: the round icon badge, never an empty pill (P6-TOK-2)', cfg: { show_name: false, show_state: false, show_icon: false }, classes: ['round'], absent: ['pill', 'noicon', 'one'], text: '', label: 'Outside Temperature: 15.6 °C', icon: true },
  ];
  for (const glass of ['dark', 'light'] as const) {
    for (const m of MATRIX) {
      it(`${glass}: ${m.name}`, async () => {
        const { badge } = setup(T, m.cfg, glass);
        await badge.updateComplete;
        for (const c of m.classes) expect(cls(badge), c).toContain(c);
        for (const c of m.absent) expect(cls(badge), c).not.toContain(c);
        expect(root(badge).tagName).toBe('BUTTON');
        expect(txt(badge)).toBe(m.text);
        expect(root(badge).getAttribute('aria-label')).toBe(m.label);
        expect(!!circle(badge)).toBe(m.icon);
        // One line: the single .v carries the text (the name, or the state), no .n.
        if (cls(badge).includes('one')) {
          expect($(badge, '.n')).toBeNull();
          expect($(badge, '.v')!.textContent).toBe(m.text);
        }
        // A pill without an icon is plain glass: no circle, so no tint anywhere (P6-TOK-1).
        if (!m.icon) expect(root(badge).getAttribute('style')).not.toMatch(/linear-gradient/);
      });
    }
  }

  it('no icon: the text is the only grid column through the .pill.noicon rule, so the padding is 12 on both sides', async () => {
    const sheets = LiquidHomeBadge.styles as unknown as { cssText: string }[];
    expect(cssRules(sheets[sheets.length - 1].cssText)['.pill.noicon']).toEqual({ 'grid-template-columns': 'minmax(0, max-content)' });
    const { badge } = setup(T, { show_icon: false });
    await badge.updateComplete;
    expect(cls(badge)).toContain('noicon');
    expect(root(badge).getAttribute('style') ?? '').not.toContain('grid-template-columns');
  });

  it('icon_only is an alias of show_name: false and show_state: false; an explicit show_* wins (P6-CHO-2 A)', () => {
    expect(badgeShow({})).toEqual({ name: true, state: true, icon: true, picture: false });
    expect(badgeShow({ icon_only: true })).toEqual({ name: false, state: false, icon: true, picture: false });
    expect(badgeShow({ icon_only: true, show_state: true })).toEqual({ name: false, state: true, icon: true, picture: false });
    expect(badgeShow({ icon_only: true, show_name: true, show_state: true })).toMatchObject({ name: true, state: true });
    expect(badgeShow({ icon_only: false, show_state: false })).toMatchObject({ name: true, state: false });
    expect(badgeShow({ show_icon: false, show_entity_picture: true })).toMatchObject({ icon: false, picture: true });
  });

  it('icon_only with an explicit show_state: true draws state only', async () => {
    const { badge } = setup(T, { icon_only: true, show_state: true });
    await badge.updateComplete;
    expect(cls(badge)).toEqual(expect.arrayContaining(['pill', 'one']));
    expect(txt(badge)).toBe('15.6 °C');
  });

  it('a name-only badge is one button named by its name alone (GD7-10), 36 px, no hit margin (GD7-12)', async () => {
    const { badge } = setup(T, { show_state: false, name: 'Klimaat' });
    await badge.updateComplete;
    expect(root(badge).tagName).toBe('BUTTON');
    expect(root(badge).getAttribute('aria-label')).toBe('Klimaat');
    expect(root(badge).querySelectorAll('button')).toHaveLength(0);
    expect(root(badge).getAttribute('style') ?? '').not.toMatch(/padding|margin|inset/);
  });

  it('config keys: show_* kept as written when boolean, dropped otherwise; absent keys stay absent (P6-CHO-1 A)', () => {
    expect(normalizeConfig({ entity: 'sensor.a', show_name: false, show_state: 'no', icon: 'cat', color: 'primary' })).toMatchObject({ show_name: false, icon: 'cat', color: 'primary' });
    const c = normalizeConfig({ entity: 'sensor.a', show_name: false, show_state: 'no', color: '' });
    expect('show_state' in c).toBe(false);
    expect('color' in c).toBe(false);
    expect(pruneConfig(normalizeConfig({ entity: 'sensor.a' }))).toEqual({ type: 'custom:liquid-home-badge', entity: 'sensor.a', config_version: 1 });
    expect(pruneConfig(normalizeConfig({ entity: 'sensor.a', show_name: false }))).toMatchObject({ show_name: false });
  });

  it('the sheet config has none of the badge-only keys', () => {
    const sheet = sheetConfig(normalizeConfig({ entity: 'sensor.a', icon: 'cat', show_name: false, show_state: false, show_icon: true, show_entity_picture: true, color: 'primary', icon_only: true }));
    for (const k of ['icon', 'show_name', 'show_state', 'show_icon', 'show_entity_picture', 'color', 'icon_only']) expect(k in sheet, k).toBe(false);
  });
});

describe('person (P6-COL-1, P6-CHO-4 A, P6-TOK-3)', () => {
  const TINTED = { home: 'person.lh_fixture_person', zone: 'person.work' };
  for (const glass of ['dark', 'light'] as const) {
    it(`${glass}: home and a zone are the neutral tint on the pill circle; Away and Unknown are plain`, async () => {
      for (const id of Object.values(TINTED)) {
        const { badge } = setup(id, {}, glass);
        await badge.updateComplete;
        expect(circle(badge)!.getAttribute('style')).toMatch(rgbaRe(NEUTRAL[glass], TINT.badge));
        expect($(badge, '.ic path')!.getAttribute('d')).toBe(ICONS.user);
      }
      for (const id of ['person.away', 'person.test']) {
        const { badge } = setup(id, {}, glass);
        await badge.updateComplete;
        expect(circle(badge)!.getAttribute('style')).toMatch(rgbaRe(PLAIN[glass], TINT.badge));
      }
    });
  }

  it('the state words are HA words: Home, a zone name raw, Away, Unknown', async () => {
    const seen: string[] = [];
    for (const id of ['person.lh_fixture_person', 'person.work', 'person.away', 'person.test']) {
      const { badge } = setup(id, { show_name: false });
      await badge.updateComplete;
      seen.push(txt(badge));
    }
    expect(seen).toEqual(['Home', 'Work', 'Away', 'Unknown']);
  });

  it('round badge: home carries the tint, away is plain glass', () => {
    const { hass } = hassFor();
    expect(badgeState(hass, hass.states['person.lh_fixture_person'], 'dark').roundTint).toBe(true);
    expect(badgeState(hass, hass.states['person.away'], 'dark').roundTint).toBe(false);
    expect(badgeState(hass, hass.states['person.test'], 'dark')).toMatchObject({ kind: 'unavailable', roundTint: false });
  });

  it('show_entity_picture fills the circle: .pic on .ic, the img through hassUrl, the tint hidden (pill)', async () => {
    const { badge } = setup('person.lh_fixture_person', { show_name: false, show_entity_picture: true });
    await badge.updateComplete;
    const ic = circle(badge)!;
    expect(ic.classList.contains('pic')).toBe(true);
    const img = ic.querySelector('img')!;
    expect(img.getAttribute('src')).toBe(`https://ha.test${AVATAR}`);
    expect(img.getAttribute('alt')).toBe('');
    expect(ic.querySelector('svg')).toBeNull();
    expect(ic.getAttribute('style') ?? '').not.toMatch(/background/);
  });

  it('the picture is not draggable (BH-C 1): draggable=false and no pointer, user-drag or touch-callout on .ic.pic img', async () => {
    const { badge } = setup('person.lh_fixture_person', { show_entity_picture: true, tap_action: { action: 'more-info' } });
    await badge.updateComplete;
    expect($(badge, '.ic.pic img')!.getAttribute('draggable')).toBe('false');
    const sheets = LiquidHomeBadge.styles as unknown as { cssText: string }[];
    const rules = cssRules(sheets.map((x) => x.cssText).join('\n'));
    expect(rules['.ic.pic img']).toEqual({ 'pointer-events': 'none', '-webkit-user-drag': 'none', '-webkit-touch-callout': 'none' });
  });

  it('a select badge button is aria-expanded=false while closed (BH-D 4); other buttons carry none', async () => {
    const sel = setup('select.speed', {});
    await sel.badge.updateComplete;
    expect(root(sel.badge).getAttribute('aria-expanded')).toBe('false');
    const other = setup('person.lh_fixture_person', { tap_action: { action: 'more-info' } });
    await other.badge.updateComplete;
    expect(root(other.badge).hasAttribute('aria-expanded')).toBe(false);
  });

  it('the picture is drawn as at home when away (P6-CHO-4 A); the word carries the state', async () => {
    const { badge } = setup('person.away', { show_name: false, show_entity_picture: true });
    await badge.updateComplete;
    expect(circle(badge)!.querySelector('img')).not.toBeNull();
    expect(txt(badge)).toBe('Away');
  });

  it('round badge with a picture: .ic.pic inside .round, the tint is the rim from the badge itself (P6-TOK-3)', async () => {
    const { badge, hass } = setup('person.lh_fixture_person', { icon_only: true, show_entity_picture: true });
    await badge.updateComplete;
    expect(cls(badge)).toContain('round');
    expect(circle(badge)!.classList.contains('pic')).toBe(true);
    expect(circle(badge)!.querySelector('img')).not.toBeNull();
    expect(badgeState(hass, hass.states['person.lh_fixture_person'], 'dark').roundTint).toBe(true);
    // The picture circle carries no tint of its own: the rim is the badge's.
    expect(circle(badge)!.getAttribute('style') ?? '').not.toMatch(/background/);
  });

  it('entity_picture_local wins over entity_picture', async () => {
    const { badge } = setup('person.local', { show_entity_picture: true });
    await badge.updateComplete;
    expect(circle(badge)!.querySelector('img')!.getAttribute('src')).toBe('https://ha.test/local.png');
  });

  it('falls back to the icon: no picture, a broken picture, show_icon false, or the switch off', async () => {
    const none = setup('person.plain', { show_entity_picture: true });
    await none.badge.updateComplete;
    expect(circle(none.badge)!.classList.contains('pic')).toBe(false);
    expect($(none.badge, '.ic path')!.getAttribute('d')).toBe(ICONS.user);

    const off = setup('person.lh_fixture_person', {});
    await off.badge.updateComplete;
    expect(circle(off.badge)!.querySelector('img')).toBeNull();

    const hidden = setup('person.lh_fixture_person', { show_entity_picture: true, show_icon: false });
    await hidden.badge.updateComplete;
    expect(circle(hidden.badge)).toBeNull();
    expect(root(hidden.badge).querySelector('img')).toBeNull();

    const broken = setup('person.lh_fixture_person', { show_entity_picture: true });
    await broken.badge.updateComplete;
    circle(broken.badge)!.querySelector('img')!.dispatchEvent(new Event('error'));
    await broken.badge.updateComplete;
    expect(circle(broken.badge)!.classList.contains('pic')).toBe(false);
    expect($(broken.badge, '.ic path')!.getAttribute('d')).toBe(ICONS.user);
    expect(circle(broken.badge)!.getAttribute('style')).toMatch(rgbaRe(NEUTRAL.dark, TINT.badge));
  });

  it('a generic badge without a glyph but with show_entity_picture and a picture draws the picture circle (round 2)', async () => {
    const h = hassFor();
    (h.hass.states as Record<string, unknown>)['update.core'] = mk('update.core', 'on', { friendly_name: 'Core', entity_picture: '/brands/core.png' });
    for (const [cfg, layout] of [[{}, ['pill']], [{ show_name: false }, ['pill', 'one']], [{ show_name: false, show_state: false }, ['round']]] as const) {
      const badge = document.createElement('liquid-home-badge') as AnyEl;
      badge.setConfig({ type: 'custom:liquid-home-badge', entity: 'update.core', show_entity_picture: true, ...cfg });
      badge.hass = h.hass;
      document.body.append(badge);
      await badge.updateComplete;
      expect(cls(badge)).toEqual(expect.arrayContaining([...layout]));
      expect(cls(badge)).not.toContain('noicon');
      expect(circle(badge)!.classList.contains('pic')).toBe(true);
      expect(circle(badge)!.querySelector('img')!.getAttribute('src')).toBe('https://ha.test/brands/core.png');
    }
    // Without the switch, or with show_icon false, it stays the no-icon pill.
    for (const cfg of [{}, { show_entity_picture: true, show_icon: false }]) {
      const badge = document.createElement('liquid-home-badge') as AnyEl;
      badge.setConfig({ type: 'custom:liquid-home-badge', entity: 'update.core', ...cfg });
      badge.hass = h.hass;
      document.body.append(badge);
      await badge.updateComplete;
      expect(cls(badge)).toContain('noicon');
      expect(circle(badge)).toBeNull();
    }
    // A broken picture falls back to the no-icon pill, never an empty circle.
    const broken = document.createElement('liquid-home-badge') as AnyEl;
    broken.setConfig({ type: 'custom:liquid-home-badge', entity: 'update.core', show_entity_picture: true });
    broken.hass = h.hass;
    document.body.append(broken);
    await broken.updateComplete;
    circle(broken)!.querySelector('img')!.dispatchEvent(new Event('error'));
    await broken.updateComplete;
    expect(cls(broken)).toContain('noicon');
    expect(circle(broken)).toBeNull();
  });

  it('a picture never changes the layout', async () => {
    const a = setup('person.lh_fixture_person', { show_name: false });
    const b = setup('person.lh_fixture_person', { show_name: false, show_entity_picture: true });
    await a.badge.updateComplete;
    await b.badge.updateComplete;
    expect(cls(a.badge).filter((c) => ['pill', 'one', 'round', 'noicon'].includes(c))).toEqual(cls(b.badge).filter((c) => ['pill', 'one', 'round', 'noicon'].includes(c)));
  });
});

describe('vacuum (P6-COL-2, P6-CHO-5 A)', () => {
  const alert = { dark: STATUS_COLORS.error, light: tone(STATUS_COLORS.error, 'light') };
  for (const glass of ['dark', 'light'] as const) {
    const rows: [string, string][] = [
      ['cleaning', NEUTRAL[glass]], ['returning', NEUTRAL[glass]], ['docked', PLAIN[glass]], ['idle', PLAIN[glass]], ['paused', PLAIN[glass]], ['error', alert[glass]], ['unavailable', PLAIN[glass]],
    ];
    for (const [state, colour] of rows) {
      it(`${glass}: ${state}`, async () => {
        const { badge, hass } = setup(`vacuum.${state}`, {}, glass);
        await badge.updateComplete;
        expect(circle(badge)!.getAttribute('style')).toMatch(rgbaRe(colour, TINT.badge));
        expect($(badge, '.ic path')!.getAttribute('d')).toBe(ICONS.vacuum);
        expect(root(badge).getAttribute('aria-label')).toBe(`Demo vacuum 0 ground floor: ${WORDS[state]}`);
        // The round badge: tinted only for the states that carry a tint (plain glass otherwise).
        expect(badgeState(hass, hass.states[`vacuum.${state}`], glass).roundTint).toBe(['cleaning', 'returning', 'error'].includes(state));
      });
    }
  }

  it('shows the state only, no battery', async () => {
    const { badge } = setup('vacuum.cleaning', {});
    await badge.updateComplete;
    expect(txt(badge)).toBe('Demo vacuum 0 ground floor Cleaning');
    expect(txt(badge)).not.toMatch(/%|battery/i);
  });
});

describe('the generic state badge (D-15)', () => {
  for (const glass of ['dark', 'light'] as const) {
    it(`${glass}: with an icon and no color the circle is the shipped plain circle, also while active`, async () => {
      const { badge } = setup('thermostat.heater', { icon: 'cat' }, glass);
      await badge.updateComplete;
      expect(circle(badge)!.getAttribute('style')).toMatch(rgbaRe(PLAIN[glass], TINT.badge));
      expect($(badge, '.ic path')!.getAttribute('d')).toBe(ICONS.cat);
      expect(txt(badge)).toBe('Heater Heat');
      const state = setup('thermostat.heater', { icon: 'cat', color: 'state' }, glass);
      await state.badge.updateComplete;
      expect(circle(state.badge)!.getAttribute('style')).toMatch(rgbaRe(PLAIN[glass], TINT.badge));
    });

    it(`${glass}: with color primary the circle is neutral while active in HA's sense and plain otherwise`, async () => {
      const cases: [string, string, boolean][] = [
        ['thermostat.heater', 'heat', true], ['thermostat.off', 'off', false], ['valve.garden', 'open', true], ['valve.orchard', 'closed', false], ['timer.kitchen', 'idle', false],
        ['lawn_mower.mower', 'returning', true], ['lawn_mower.docked', 'docked', false], ['camera.front', 'recording', true], ['conversation.assist', 'unknown', false], ['thermostat.gone', 'unavailable', false],
      ];
      for (const [id, , active] of cases) {
        const { badge } = setup(id, { icon: 'power', color: 'primary' }, glass);
        await badge.updateComplete;
        expect(circle(badge)!.getAttribute('style'), id).toMatch(rgbaRe(active ? NEUTRAL[glass] : PLAIN[glass], TINT.badge));
      }
    });
  }

  it('the tint follows genericActive for every ported domain (a table of the badge against the function)', async () => {
    for (const [id, state] of [['valve.orchard', 'closed'], ['valve.garden', 'open'], ['timer.kitchen', 'idle'], ['lawn_mower.mower', 'returning'], ['lawn_mower.docked', 'docked'], ['camera.front', 'recording'], ['thermostat.off', 'off'], ['thermostat.heater', 'heat']] as const) {
      const { badge } = setup(id, { icon: 'power', color: 'primary' });
      await badge.updateComplete;
      const active = genericActive(id.split('.')[0], state);
      expect(circle(badge)!.getAttribute('style'), id).toMatch(rgbaRe(active ? NEUTRAL.dark : PLAIN.dark, TINT.badge));
    }
  });

  it('no glyph: the no-icon pill as if show_icon were false, plain glass, also with color set (valve.orchard, date.date)', async () => {
    for (const id of ['valve.orchard', 'date.date']) {
      for (const cfg of [{}, { color: 'primary' }]) {
        const { badge } = setup(id, cfg);
        await badge.updateComplete;
        expect(cls(badge)).toEqual(expect.arrayContaining(['pill', 'noicon']));
        expect(circle(badge)).toBeNull();
        expect(root(badge).getAttribute('style')).not.toMatch(/linear-gradient|rgba/);
      }
    }
    const orchard = setup('valve.orchard', {});
    await orchard.badge.updateComplete;
    expect(txt(orchard.badge)).toBe('Orchard Closed');
    // mdi:calendar is not in the fixed table: no wrong glyph, no icon.
    const date = setup('date.date', {});
    await date.badge.updateComplete;
    expect(circle(date.badge)).toBeNull();
  });

  it('no glyph and name and state hidden: the pill keeps the state word, never empty (D-15)', async () => {
    for (const cfg of [{ show_name: false, show_state: false }, { icon_only: true }, { show_name: false, show_state: false, show_icon: false }]) {
      const { badge } = setup('valve.orchard', cfg);
      await badge.updateComplete;
      expect(cls(badge)).toEqual(expect.arrayContaining(['pill', 'noicon', 'one']));
      expect(txt(badge)).toBe('Closed');
      expect(root(badge).getAttribute('aria-label')).toBe('Orchard: Closed');
    }
  });

  it('no glyph, show_name false: state only; show_state false: the name only, labelled by the name', async () => {
    const s = setup('valve.orchard', { show_name: false });
    await s.badge.updateComplete;
    expect(txt(s.badge)).toBe('Closed');
    const n = setup('valve.orchard', { show_state: false });
    await n.badge.updateComplete;
    expect(txt(n.badge)).toBe('Orchard');
    expect(root(n.badge).getAttribute('aria-label')).toBe('Orchard');
  });

  it('the glyph comes from the card icon, then the registry icon, then the attribute icon, each through the table', async () => {
    const card = setup('thermostat.attr', { icon: 'cat' });
    await card.badge.updateComplete;
    expect($(card.badge, '.ic path')!.getAttribute('d')).toBe(ICONS.cat);
    const registry = setup('thermostat.registry', {});
    await registry.badge.updateComplete;
    expect($(registry.badge, '.ic path')!.getAttribute('d')).toBe(ICONS.moon);
    const attr = setup('thermostat.attr', {});
    await attr.badge.updateComplete;
    expect($(attr.badge, '.ic path')!.getAttribute('d')).toBe(ICONS.user);
    // An unknown icon name never draws a wrong glyph: the generic domain has none, the pill has no icon.
    const unknown = setup('thermostat.heater', { icon: 'mdi:no-such-icon' });
    await unknown.badge.updateComplete;
    expect(circle(unknown.badge)).toBeNull();
  });

  it('unavailable and unknown stay plain first, even with color primary (glyph circle, no neutral)', async () => {
    for (const id of ['thermostat.gone', 'conversation.assist']) {
      const { badge } = setup(id, { icon: 'power', color: 'primary' });
      await badge.updateComplete;
      expect(circle(badge)!.getAttribute('style'), id).toMatch(rgbaRe(PLAIN.dark, TINT.badge));
      expect(root(badge).className).toContain('k-unavailable');
    }
  });

  it('a missing entity reads Unavailable', async () => {
    const { badge } = setup('valve.nowhere', {});
    await badge.updateComplete;
    expect(txt(badge)).toBe('valve.nowhere Unavailable');
  });
});

describe('0.6 badges render as in 0.6 (plan line 282, round 2)', () => {
  it('an attribute icon or a registry icon does not change the glyph of a cover, switch, sensor, fan or lock', async () => {
    const cases: [string, string][] = [
      ['cover.shade_icon', ICONS.blinds],
      ['switch.plug_icon', ICONS.power],
      ['sensor.temp_icon', ICONS.thermometer],
      ['sensor.outside_temperature', ICONS.thermometer],
      ['fan.fan_icon', ICONS.fan],
      ['lock.door_icon', ICONS.lock],
    ];
    for (const [id, glyph] of cases) {
      const { badge } = setup(id, {});
      await badge.updateComplete;
      expect($(badge, '.ic path')!.getAttribute('d'), id).toBe(glyph);
    }
  });

  it('the card icon key still sets the glyph of a 0.6 domain (a new key, so no 0.6 config has it)', async () => {
    for (const id of ['cover.shade_icon', 'switch.plug_icon', 'sensor.temp_icon']) {
      const { badge } = setup(id, { icon: 'cat' });
      await badge.updateComplete;
      expect($(badge, '.ic path')!.getAttribute('d'), id).toBe(ICONS.cat);
      const unknown = setup(id, { icon: 'mdi:no-such-icon' });
      await unknown.badge.updateComplete;
      expect($(unknown.badge, '.ic path')!.getAttribute('d'), id).not.toBe(ICONS.cat);
    }
  });

  it('the registry and attribute icon still apply to the domains new in 0.7 (person, vacuum, number, select, generic)', () => {
    const { hass } = hassFor();
    const withIcon = (id: string, icon: string) => ({ ...(hass.states[id] as object), attributes: { ...(hass.states[id] as { attributes: object }).attributes, icon } }) as never;
    expect(badgeState(hass, withIcon('person.plain', 'mdi:power-sleep'), 'dark', 'person.plain').glyph).toBe(ICONS.moon);
    expect(badgeState(hass, withIcon('vacuum.docked', 'mdi:power-sleep'), 'dark', 'vacuum.docked').glyph).toBe(ICONS.moon);
    expect(badgeState(hass, withIcon('select.speed', 'mdi:power-sleep'), 'dark', 'select.speed').glyph).toBe(ICONS.moon);
    expect(badgeState(hass, withIcon('number.temperature_setting', 'mdi:power-sleep'), 'dark', 'number.temperature_setting').glyph).toBe(ICONS.moon);
    expect(badgeState(hass, withIcon('valve.orchard', 'mdi:power-sleep'), 'dark', 'valve.orchard').glyph).toBe(ICONS.moon);
  });
});

describe('color and the fault rule (P6-COL-4)', () => {
  it('a low battery stays warn and a vacuum error stays alert under color primary', async () => {
    const warn = setup('sensor.battery', { color: 'primary' });
    await warn.badge.updateComplete;
    expect(circle(warn.badge)!.getAttribute('style')).toMatch(rgbaRe(thresholdColour('warn', 'dark'), TINT.badge));
    const plain = setup('sensor.battery', {});
    await plain.badge.updateComplete;
    expect(circle(plain.badge)!.getAttribute('style')).toBe(circle(warn.badge)!.getAttribute('style'));
    const err = setup('vacuum.error', { color: 'primary' });
    await err.badge.updateComplete;
    expect(circle(err.badge)!.getAttribute('style')).toMatch(rgbaRe(STATUS_COLORS.error, TINT.badge));
  });

  it('a lamp colour is never overridden', async () => {
    const id = hassFor().ids.colourHs;
    const a = setup(id, { color: 'primary' });
    const b = setup(id, {});
    await a.badge.updateComplete;
    await b.badge.updateComplete;
    expect(circle(a.badge)!.getAttribute('style')).toBe(circle(b.badge)!.getAttribute('style'));
    expect(circle(a.badge)!.getAttribute('style')).not.toMatch(rgbaRe(NEUTRAL.dark, TINT.badge));
  });

  it('color on a domain with its own neutral changes nothing', async () => {
    for (const id of ['person.lh_fixture_person', 'vacuum.cleaning', 'sensor.power', 'select.speed', 'number.temperature_setting']) {
      const a = setup(id, { color: 'accent' });
      const b = setup(id, {});
      await a.badge.updateComplete;
      await b.badge.updateComplete;
      expect(circle(a.badge)!.getAttribute('style'), id).toBe(circle(b.badge)!.getAttribute('style'));
    }
  });
});

describe('number and select badges (plan 2.3.2)', () => {
  it('draw as pills with the gauge glyph through the shared producer signature, HA word as the value', async () => {
    for (const id of ['number.temperature_setting', 'select.speed', 'input_select.mode']) {
      const { badge } = setup(id, {});
      await badge.updateComplete;
      expect(cls(badge)).toContain('pill');
      expect($(badge, '.ic path')!.getAttribute('d')).toBeTruthy();
    }
  });

  it('a select badge: tap defaults to the choice list (D-17), through openChoice(owner, entityId, returnTo, name)', async () => {
    for (const id of ['select.speed', 'input_select.mode']) {
      choice.calls.length = 0;
      const { badge } = setup(id, {});
      await badge.updateComplete;
      expect(root(badge).getAttribute('aria-haspopup')).toBe('menu');
      root(badge).click();
      await new Promise((r) => setTimeout(r, 0));
      expect(choice.calls).toHaveLength(1);
      expect(choice.calls[0][0]).toBe(badge);
      expect(choice.calls[0][1]).toBe(id);
      expect(choice.calls[0][2]).toBe(root(badge));
      // The 4th argument is the badge's name: the entity's friendly name here.
      expect(choice.calls[0][3]).toBe(id === 'select.speed' ? 'Speed' : 'Mode');
    }
  });

  it('the card name is the 4th argument; a choice action on another entity does not get it', async () => {
    const named = setup('select.speed', { name: 'Fan speed' });
    await named.badge.updateComplete;
    root(named.badge).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(choice.calls.map((c) => c[3])).toEqual(['Fan speed']);
    choice.calls.length = 0;
    const other = setup('select.speed', { name: 'Fan speed', tap_action: { action: 'choice', entity: 'input_select.mode' } });
    await other.badge.updateComplete;
    root(other.badge).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(choice.calls.map((c) => [c[1], c[3]])).toEqual([['input_select.mode', undefined]]);
  });

  it('an explicit tap_action more-info on a select wins; the default does not touch a number badge', async () => {
    const { badge } = setup('select.speed', { tap_action: 'more-info' });
    await badge.updateComplete;
    const seen: string[] = [];
    badge.addEventListener('hass-more-info', (e: Event) => seen.push((e as CustomEvent).detail.entityId));
    root(badge).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual(['select.speed']);
    expect(choice.calls).toHaveLength(0);
    expect(normalizeConfig({ entity: 'number.a' }).tap_action).toBe('more-info');
    expect(normalizeConfig({ entity: 'select.a' }).tap_action).toBe('choice');
    expect(normalizeConfig({ entity: 'input_select.a' }).tap_action).toBe('choice');
  });

  it('the select default is not written to YAML; an explicit more-info is', () => {
    expect(pruneConfig(normalizeConfig({ entity: 'select.a' }))).toEqual({ type: 'custom:liquid-home-badge', entity: 'select.a', config_version: 1 });
    expect(pruneConfig(normalizeConfig({ entity: 'select.a', tap_action: 'more-info' }))).toMatchObject({ tap_action: 'more-info' });
    expect(pruneConfig(normalizeConfig({ entity: 'select.a', tap_action: 'choice' }))).not.toHaveProperty('tap_action');
  });
});

describe('tap targets and gestures (GD7-10 to GD7-12)', () => {
  const opened = (badge: AnyEl) => {
    const seen: string[] = [];
    badge.addEventListener('hass-more-info', (e: Event) => seen.push((e as CustomEvent).detail.entityId));
    return seen;
  };

  it('person, vacuum and every generic domain tap to HA more-info, never the light sheet', async () => {
    for (const id of ['person.lh_fixture_person', 'vacuum.docked', 'valve.orchard', 'thermostat.heater']) {
      const { badge } = setup(id, { tap_action: 'sheet' });
      await badge.updateComplete;
      const seen = opened(badge);
      root(badge).click();
      await new Promise((r) => setTimeout(r, 0));
      expect(seen, id).toEqual([id]);
      expect(document.querySelector('liquid-home-sheet')).toBeNull();
    }
  });

  it('the default tap is more-info and the badge never calls a service', async () => {
    const { badge, calls } = setup('valve.orchard', {});
    await badge.updateComplete;
    const seen = opened(badge);
    root(badge).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual(['valve.orchard']);
    expect(calls).toEqual([]);
  });

  it('with tap none and no other action the badge is an image with the same label, and no button', async () => {
    const { badge } = setup('person.lh_fixture_person', { tap_action: 'none', show_name: false });
    await badge.updateComplete;
    expect(root(badge).tagName).toBe('DIV');
    expect(root(badge).getAttribute('role')).toBe('img');
    expect(root(badge).getAttribute('aria-label')).toBe('Person fixture: Home');
  });

  const press = (el: HTMLElement, type: string, x: number, y: number, extra: Record<string, unknown> = {}) => {
    const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, composed: true, ...extra });
    Object.defineProperty(e, 'isPrimary', { value: true });
    el.dispatchEvent(e);
  };

  it('a move over 10 px in any direction cancels the tap of a badge without hold or double tap; 10 px or less taps', async () => {
    const { badge } = setup('person.lh_fixture_person', {});
    await badge.updateComplete;
    const seen = opened(badge);
    const el = root(badge);
    for (const [dx, dy, taps] of [[24, 0, false], [0, 24, false], [-20, 15, false], [8, 6, true], [3, 0, true], [0, 0, true]] as const) {
      seen.length = 0;
      press(el, 'pointerdown', 100, 100);
      press(el, 'click', 100 + dx, 100 + dy, { detail: 1 });
      expect(seen.length, `${dx},${dy}`).toBe(taps ? 1 : 0);
    }
    // A click from the keyboard or assistive technology (detail 0) is always a tap.
    seen.length = 0;
    press(el, 'pointerdown', 100, 100);
    press(el, 'click', 300, 300, { detail: 0 });
    expect(seen).toHaveLength(1);
  });

  it('a hold or double tap badge uses the core gestures, which cancel over the slop themselves', async () => {
    const { badge } = setup('person.lh_fixture_person', { hold_action: 'more-info' });
    await badge.updateComplete;
    // No extra guard listener is needed: a plain click without a press still counts as an assistive tap.
    const seen = opened(badge);
    root(badge).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual(['person.lh_fixture_person']);
  });
});

describe('setConfig (D-15)', () => {
  it('accepts any non-empty entity id and refuses an empty one', () => {
    const badge = document.createElement('liquid-home-badge') as AnyEl;
    for (const entity of ['valve.a', 'person.a', 'vacuum.a', 'date.a', 'climate.a', 'select.a', 'number.a', 'weather.home']) expect(() => badge.setConfig({ entity }), entity).not.toThrow();
    for (const raw of [{ entity: '' }, { entity: '  ' }, {}, { entity: 5 }, null]) expect(() => badge.setConfig(raw as never)).toThrow('Choose a light entity');
  });

  it('the badge class is the one registered tag', () => {
    expect(customElements.get('liquid-home-badge')).toBe(LiquidHomeBadge);
  });
});
