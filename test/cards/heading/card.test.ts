// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { ICONS, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import { defaultConfig, normalizeConfig, pruneConfig, LiquidHomeHeadingCard } from '../../../src/cards/heading';
import { STEPS } from '../../../src/cards/heading/migrate';
import { groupMembers, headingFigures, headingText } from '../../../src/cards/heading/model';
import type { PartsHass } from '../../../src/toggles';

type El = LiquidHomeHeadingCard & HTMLElement;
const WORDS: Record<string, string> = { on: 'On', off: 'Off', unavailable: 'Unavailable', unknown: 'Unknown' };
const ent = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

function makeHass(states: HassEntity[], darkMode = true): HomeAssistant {
  return {
    states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
    entities: {},
    devices: {},
    language: 'en',
    locale: { language: 'en' },
    config: { unit_system: { temperature: '°C' } },
    themes: { darkMode },
    formatEntityState: (s: HassEntity) => {
      const unit = s.attributes.unit_of_measurement;
      return WORDS[s.state] ?? (unit ? `${s.state} ${unit}` : s.state);
    },
    callService: async () => undefined,
  } as unknown as HomeAssistant;
}

const mounted: El[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});
async function mount(config: Record<string, unknown>, states: HassEntity[] = [], darkMode = true) {
  const el = document.createElement(TAGS.heading) as El;
  el.setConfig({ type: CARD_TYPES.heading, ...config });
  el.hass = makeHass(states, darkMode);
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return el;
}
const q = (el: El, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement | null;
const text = (n: Element | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('config', () => {
  it('has the documented defaults', () => {
    expect(customElements.get(TAGS.heading)).toBe(LiquidHomeHeadingCard);
    expect(Object.keys(defaultConfig)).toEqual(['type', 'title', 'style', 'right', 'look', 'config_version']);
  });
  it('takes any config, even none', () => {
    const card = new LiquidHomeHeadingCard();
    expect(() => card.setConfig({})).not.toThrow();
    expect(() => card.setConfig(undefined as never)).not.toThrow();
  });
  it('fills every default and stamps the version', () => {
    expect(normalizeConfig({ title: 'Kitchen' })).toEqual({
      type: CARD_TYPES.heading,
      title: 'Kitchen',
      style: 'title',
      right: 'none',
      look: { glass: 'theme', blur: 30, motion: 'rich' },
      config_version: 1,
    });
  });
  it('keeps valid options and drops invalid ones', () => {
    const cfg = normalizeConfig({
      title: 'Garden',
      style: 'subtitle',
      icon: ' sprout ',
      navigation_path: ' /home/garden ',
      right: 'figures',
      text_entity: 'sensor.a',
      figures: ['sensor.t', 'bad', 5, 'sensor.h'],
      badges: ['person.anne', { entity: 'sensor.x', name: 'X' }, { name: 'no entity' }, 'bad'],
    });
    expect(cfg).toMatchObject({ style: 'subtitle', icon: 'sprout', navigation_path: '/home/garden', right: 'figures', text_entity: 'sensor.a', figures: ['sensor.t', 'sensor.h'], badges: ['person.anne', { entity: 'sensor.x', name: 'X' }] });
    const bad = normalizeConfig({ title: 5, style: 'huge', right: 'left', icon: ' ', navigation_path: '', text_entity: 'nope', figures: 'x', badges: 'x' });
    expect(bad).toMatchObject({ title: '', style: 'title', right: 'none' });
    for (const k of ['icon', 'navigation_path', 'text_entity', 'figures', 'badges']) expect(k in bad).toBe(false);
  });
  it('prunes to the changed options, and an empty list is not written', () => {
    const base = { type: CARD_TYPES.heading, config_version: 1 };
    expect(pruneConfig(normalizeConfig({}))).toEqual(base);
    expect(pruneConfig(normalizeConfig({ title: 'A', style: 'subtitle', right: 'badges', badges: ['person.a'], figures: [] }))).toEqual({ ...base, title: 'A', style: 'subtitle', right: 'badges', badges: ['person.a'] });
  });
  it('migrates: an unversioned config is only stamped', () => {
    expect(migrateConfig({ type: CARD_TYPES.heading }).config_version).toBe(1);
    expect(STEPS[0]({ title: 'x' })).toEqual({ title: 'x', config_version: 1 });
    expect(Object.keys(STEPS)).toEqual(['0']);
  });
  it('offers a stub config of its own type', () => {
    expect(LiquidHomeHeadingCard.getStubConfig(undefined)).toEqual({ type: CARD_TYPES.heading, title: 'Heading', config_version: 1 });
  });
});

describe('the heading row (P7-TOK-3, P7-CHO-4 A)', () => {
  it('draws type on the dashboard background: no glass, no ha-card, no tile', async () => {
    const el = await mount({ title: 'Living Room' });
    expect(q(el, '.heading')).not.toBeNull();
    expect(q(el, '.rim')).toBeNull();
    expect(q(el, '.lc')).toBeNull();
    expect(q(el, 'ha-card')).toBeNull();
    expect(q(el, '.tile')).toBeNull();
    expect(q(el, 'h2')!.textContent!.trim()).toBe('Living Room');
    expect(q(el, '.heading')!.classList.contains('title')).toBe(true);
    expect(q(el, '.heading')!.classList.contains('g-dark')).toBe(true);
  });

  it('follows the glass of the look', async () => {
    expect(q(await mount({ title: 'A', look: { glass: 'light' } }), '.heading')!.classList.contains('g-light')).toBe(true);
    expect(q(await mount({ title: 'A' }, [], false), '.heading')!.classList.contains('g-light')).toBe(true);
  });

  it('the subtitle style', async () => {
    const el = await mount({ title: 'Downstairs', style: 'subtitle' });
    expect(q(el, '.heading')!.classList.contains('subtitle')).toBe(true);
    expect(q(el, '.heading')!.classList.contains('title')).toBe(false);
  });

  it('title and subtitle use 22 and 15, weight 600, the icon 18 at stroke 2 in fg2, the chevron 16, the row 44 high', async () => {
    const css = (LiquidHomeHeadingCard.styles as unknown as Array<{ cssText?: string }>).map((s) => s.cssText ?? '').join('');
    expect(css).toMatch(/\.label\s*\{[^}]*font-size:\s*22px;[^}]*font-weight:\s*600/);
    expect(css).toMatch(/\.subtitle \.label\s*\{[^}]*font-size:\s*15px/);
    expect(css).toMatch(/\.gl svg\s*\{[^}]*width:\s*18px;[^}]*stroke-width:\s*2/);
    expect(css).toMatch(/\.gl\s*\{[^}]*color:\s*var\(--lc-fg2\)/);
    expect(css).toMatch(/\.chev svg\s*\{[^}]*width:\s*16px/);
    expect(css).toMatch(/\.row\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.hdl\s*\{[^}]*min-height:\s*44px/);
  });

  it('draws an icon from core and from the 1.0 set; none and an unknown name draw nothing', async () => {
    const d = (el: El) => q(el, '.row .gl path')?.getAttribute('d');
    expect(d(await mount({ title: 'A', icon: 'sofa' }))).toBe(ICONS.sofa);
    expect(d(await mount({ title: 'A', icon: 'mdi:sofa' }))).toBe(ICONS.sofa);
    expect(d(await mount({ title: 'A', icon: 'sprout' }))).toContain('M7 20h10');
    expect(d(await mount({ title: 'A', icon: 'none' }))).toBeUndefined();
    expect(d(await mount({ title: 'A', icon: 'mdi:no-such-thing' }))).toBeUndefined();
    expect(d(await mount({ title: 'A' }))).toBeUndefined();
  });

  it('without a path the title is plain text, not a link', async () => {
    const el = await mount({ title: 'Energy' });
    expect(q(el, 'button')).toBeNull();
    expect(q(el, '.chev')).toBeNull();
    expect(q(el, 'h2')!.classList.contains('static')).toBe(true);
  });

  it('with a path the whole title is a button with the chevron', async () => {
    const el = await mount({ title: 'Living Room', icon: 'sofa', navigation_path: '/home/living-room' });
    const button = q(el, 'h2 > button.hdl')!;
    expect(text(button)).toBe('Living Room');
    expect(button.querySelector('.label')).not.toBeNull();
    expect(button.querySelector('.gl:not(.chev)')).not.toBeNull();
    expect(button.querySelector('.chev path')!.getAttribute('d')).toBe(ICONS.chevronDown);
    expect(q(el, 'h2')!.classList.contains('static')).toBe(false);
  });

  it('a tap on the title navigates through core (hass-navigate first)', async () => {
    const el = await mount({ title: 'Living Room', navigation_path: '/home/living-room' });
    const seen: unknown[] = [];
    el.addEventListener('hass-navigate', (e) => {
      e.preventDefault();
      seen.push((e as CustomEvent).detail);
    });
    q(el, 'button.hdl')!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual([{ path: '/home/living-room', replace: false }]);
  });

  it('a path that leaves this site is refused with a toast and never navigates', async () => {
    const el = await mount({ title: 'Evil', navigation_path: 'https://evil.example/x' });
    const nav: unknown[] = [];
    const toast: unknown[] = [];
    el.addEventListener('hass-navigate', (e) => nav.push(e));
    el.addEventListener('hass-notification', (e) => toast.push((e as CustomEvent).detail));
    q(el, 'button.hdl')!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(nav).toEqual([]);
    expect(toast).toHaveLength(1);
  });

  it('an empty title still draws the row', async () => {
    const el = await mount({});
    expect(q(el, '.row')).not.toBeNull();
    expect(q(el, '.label')!.textContent).toBe('');
  });
});

describe('the right side', () => {
  const lights = ent('light.downstairs', 'on', { entity_id: ['light.a', 'light.b', 'light.c', 'switch.d'] });
  const members = [ent('light.a', 'on'), ent('light.b', 'off'), ent('light.c', 'on'), ent('switch.d', 'unavailable')];

  it('none: nothing', async () => {
    const el = await mount({ title: 'A', right: 'none', text_entity: 'light.downstairs' }, [lights, ...members]);
    expect(q(el, '.side')!.children).toHaveLength(0);
  });

  it('text: "x of y on" for a group, the state word for any other entity', async () => {
    const el = await mount({ title: 'A', right: 'text', text_entity: 'light.downstairs' }, [lights, ...members]);
    expect(text(q(el, '.side .text'))).toBe('2 of 4 on');
    const plain = await mount({ title: 'A', right: 'text', text_entity: 'sensor.t' }, [ent('sensor.t', '21.4', { unit_of_measurement: '°C' })]);
    expect(text(q(plain, '.side .text'))).toBe('21.4 °C');
  });

  it('text without an entity, or with a missing one, draws nothing', async () => {
    expect(q(await mount({ title: 'A', right: 'text' }), '.side .text')).toBeNull();
    expect(q(await mount({ title: 'A', right: 'text', text_entity: 'sensor.gone' }), '.side .text')).toBeNull();
  });

  it('figures: the glyph, the name for screen readers and the value of each sensor', async () => {
    const states = [
      ent('sensor.temp', '21.4', { device_class: 'temperature', unit_of_measurement: '°C', friendly_name: 'Temperature' }),
      ent('sensor.hum', '54', { device_class: 'humidity', unit_of_measurement: '%', friendly_name: 'Humidity' }),
    ];
    const el = await mount({ title: 'A', right: 'figures', figures: ['sensor.temp', 'sensor.hum', 'sensor.gone'] }, states);
    const figs = [...el.shadowRoot!.querySelectorAll('.fig')];
    expect(figs.map(text)).toEqual(['Temperature: 21.4 °C', 'Humidity: 54 %']);
    expect(figs[0]!.querySelector('.sr')!.textContent).toBe('Temperature: ');
    expect(figs[0]!.querySelector('path')!.getAttribute('d')).toBe(ICONS.thermometer);
    expect(figs[1]!.querySelector('path')!.getAttribute('d')).toBe(ICONS.drop);
  });

  it('a lawn mower badge in the heading draws the sprout glyph, not the no-icon pill', async () => {
    const el = await mount({ title: 'Garden', right: 'badges', badges: ['lawn_mower.m'] }, [ent('lawn_mower.m', 'mowing', { friendly_name: 'Mower' })]);
    const badge = el.shadowRoot!.querySelector('liquid-home-badge') as unknown as HTMLElement & { updateComplete: Promise<unknown> };
    await badge.updateComplete;
    expect(badge.shadowRoot!.querySelector('.noicon')).toBeNull();
    expect(badge.shadowRoot!.querySelector('path')!.getAttribute('d')).toContain('M7 20h10');
  });

  it('badges: one liquid-home-badge each, with the heading look and its own options', async () => {
    const states = [ent('person.anne', 'home', { friendly_name: 'Anne' }), ent('sensor.t', '3', { friendly_name: 'T' })];
    const el = await mount({ title: 'A', right: 'badges', badges: ['person.anne', { entity: 'sensor.t', name: 'Cold', look: { glass: 'light' } }], look: { glass: 'dark' } }, states);
    const badges = [...el.shadowRoot!.querySelectorAll('liquid-home-badge')] as unknown as Array<HTMLElement & { _config?: { entity: string; name?: string; look: { glass: string } } }>;
    expect(badges).toHaveLength(2);
    expect(badges[0]!._config).toMatchObject({ entity: 'person.anne', look: { glass: 'dark' } });
    expect(badges[1]!._config).toMatchObject({ entity: 'sensor.t', name: 'Cold', look: { glass: 'light' } });
  });
});

describe('redraw', () => {
  it('a change of an unrelated entity does not redraw, one of a group member does', async () => {
    const states = [ent('light.g', 'on', { entity_id: ['light.a'] }), ent('light.a', 'on'), ent('light.other', 'on')];
    const el = await mount({ title: 'A', right: 'text', text_entity: 'light.g' }, states);
    const first = el.hass as HomeAssistant;
    const next = { ...first, states: { ...first.states, 'light.other': ent('light.other', 'off') } } as HomeAssistant;
    const before = q(el, '.text');
    el.hass = next;
    await el.updateComplete;
    expect(q(el, '.text')).toBe(before);
    el.hass = { ...next, states: { ...next.states, 'light.a': ent('light.a', 'off') } } as HomeAssistant;
    await el.updateComplete;
    expect(text(q(el, '.text'))).toBe('0 of 1 on');
  });
});

describe('model', () => {
  const hass = (states: HassEntity[]) => makeHass(states) as unknown as PartsHass;

  it('group members: the string ids of entity_id', () => {
    expect(groupMembers(ent('group.g', 'on', { entity_id: ['light.a', 4, '', 'light.b'] }))).toEqual(['light.a', 'light.b']);
    expect(groupMembers(ent('group.g', 'on', { entity_id: 'light.a' }))).toEqual([]);
    expect(groupMembers(ent('light.a', 'on'))).toEqual([]);
  });

  it('text: counts the members active in HA sense; a missing member counts in the total only', () => {
    const g = ent('group.g', 'on', { entity_id: ['light.a', 'cover.b', 'lock.c', 'switch.gone'] });
    const h = hass([g, ent('light.a', 'on'), ent('cover.b', 'closed'), ent('lock.c', 'unlocked')]);
    expect(headingText(h, 'group.g')).toBe('2 of 4 on');
    expect(headingText(hass([ent('group.g', 'on', { entity_id: ['light.a'] }), ent('light.a', 'off')]), 'group.g')).toBe('0 of 1 on');
  });

  it('text: a plain entity is its state word, a missing one is empty', () => {
    expect(headingText(hass([ent('sensor.x', 'unknown')]), 'sensor.x')).toBe('Unknown');
    expect(headingText(hass([]), 'sensor.x')).toBe('');
  });

  it('figures: sensors and binary sensors, the name falls back to the id', () => {
    const h = hass([ent('sensor.a', '1'), ent('binary_sensor.b', 'on', { device_class: 'door', friendly_name: 'Door' })]);
    const figs = headingFigures(h, ['sensor.a', 'binary_sensor.b', 'sensor.none']);
    expect(figs.map((f) => [f.entityId, f.name, f.text])).toEqual([['sensor.a', 'sensor.a', '1'], ['binary_sensor.b', 'Door', 'On']]);
    expect(figs[0]!.glyph).toBe(ICONS.gauge);
    expect(figs[1]!.glyph).toBe(ICONS.door);
  });
});
