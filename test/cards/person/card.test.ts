// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { ICONS, PALETTE, rgba, thresholdColour, tone, TINT } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import { defaultConfig, normalizeConfig, pruneConfig, LiquidHomePersonCard } from '../../../src/cards/person';
import { STEPS } from '../../../src/cards/person/migrate';
import { ent, personHass } from './fixtures';

type El = LiquidHomePersonCard & HTMLElement;
const mounted: El[] = [];
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
});

const person = (state = 'home', attributes: Record<string, unknown> = {}) =>
  ent('person.anne', state, { friendly_name: 'Anne', device_trackers: ['device_tracker.phone_anne'], ...attributes });
const battery = (v = '84') => ent('sensor.phone_anne_battery', v, { device_class: 'battery', friendly_name: 'Phone battery' });

async function mount(config: Record<string, unknown>, states = [person(), battery()], opts: { darkMode?: boolean } = {}) {
  const fake = personHass(states, opts);
  const el = document.createElement(TAGS.person) as El;
  el.setConfig({ type: CARD_TYPES.person, entity: 'person.anne', ...config });
  el.hass = fake.hass;
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return { el, ...fake };
}
const q = (el: El, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement | null;
const text = (n: Element | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('config', () => {
  it('has the documented defaults', () => {
    expect(customElements.get(TAGS.person)).toBe(LiquidHomePersonCard);
    expect(Object.keys(defaultConfig)).toEqual(['type', 'entity', 'size', 'show_picture', 'tap_action', 'look', 'config_version']);
    expect(defaultConfig).toMatchObject({ size: 'compact', show_picture: true, tap_action: 'more-info' });
  });

  it('checks its entity option', () => {
    const card = new LiquidHomePersonCard();
    expect(() => card.setConfig({ entity: 'light.a' })).toThrow('person');
    expect(() => card.setConfig({ entity: 'person.' })).toThrow();
    expect(() => card.setConfig(undefined as never)).toThrow();
    expect(() => card.setConfig({ entity: 'person.anne' })).not.toThrow();
  });

  it('fills every default and stamps the version', () => {
    expect(normalizeConfig({ entity: 'person.anne' })).toEqual({
      type: CARD_TYPES.person,
      entity: 'person.anne',
      name: undefined,
      size: 'compact',
      show_picture: true,
      tap_action: 'more-info',
      look: { glass: 'theme', blur: 30, motion: 'rich' },
      config_version: 1,
    });
  });

  it('keeps valid options as written and falls back for invalid ones', () => {
    const cfg = normalizeConfig({
      entity: 'person.anne',
      name: ' Anne ',
      size: 'default',
      show_picture: false,
      battery_entity: ' sensor.phone ',
      tap_action: { action: 'navigate', navigation_path: '/x' },
      hold_action: 'more-info',
      double_tap_action: 'none',
    });
    expect(cfg).toMatchObject({ name: ' Anne ', size: 'default', show_picture: false, battery_entity: 'sensor.phone', tap_action: { action: 'navigate', navigation_path: '/x' }, hold_action: 'more-info', double_tap_action: 'none' });
    const bad = normalizeConfig({ entity: 'person.anne', name: '  ', size: 'huge', show_picture: 'yes', battery_entity: '  ', tap_action: 'bogus', hold_action: 5, double_tap_action: 'bogus' });
    expect(bad).toMatchObject({ name: undefined, size: 'compact', show_picture: true, tap_action: 'more-info' });
    for (const k of ['battery_entity', 'hold_action', 'double_tap_action']) expect(k in bad).toBe(false);
    expect(normalizeConfig({ entity: 'light.x' }).entity).toBe('');
  });

  it('prunes to the changed options and keeps type, entity and version', () => {
    const base = { type: CARD_TYPES.person, entity: 'person.anne', config_version: 1 };
    expect(pruneConfig(normalizeConfig({ entity: 'person.anne' }))).toEqual(base);
    expect(pruneConfig(normalizeConfig({ entity: 'person.anne', size: 'default', show_picture: false, battery_entity: 'sensor.b', hold_action: 'more-info' }))).toEqual({
      ...base,
      size: 'default',
      show_picture: false,
      battery_entity: 'sensor.b',
      hold_action: 'more-info',
    });
  });

  it('migrates: an unversioned config is only stamped', () => {
    expect(migrateConfig({ type: CARD_TYPES.person, entity: 'person.anne' }).config_version).toBe(1);
    expect(STEPS[0]({ type: 'x', entity: 'person.a' })).toEqual({ type: 'x', entity: 'person.a', config_version: 1 });
    expect(Object.keys(STEPS)).toEqual(['0']);
  });

  it('offers a stub config of its own type', () => {
    expect(LiquidHomePersonCard.getStubConfig(undefined)).toEqual({ type: CARD_TYPES.person, entity: 'person.example', config_version: 1 });
    expect(LiquidHomePersonCard.getStubConfig({ states: { 'light.a': {}, 'person.bo': {} } } as never)).toMatchObject({ entity: 'person.bo' });
    expect(() => new LiquidHomePersonCard().setConfig(LiquidHomePersonCard.getStubConfig(undefined))).not.toThrow();
  });
});

describe('compact tile (P7-TOK-1, P7-CHO-2 A)', () => {
  it('draws the tile frame at the compact size with the name and "state, since time"', async () => {
    const { el } = await mount({});
    const tile = q(el, 'article.tile.rim.compact');
    expect(tile).not.toBeNull();
    expect(tile!.classList.contains('g-dark')).toBe(true);
    expect(q(el, '.name')!.textContent).toBe('Anne');
    expect(q(el, '.sub')!.textContent).toBe('Home, since 08:12');
    expect(tile!.getAttribute('aria-label')).toBe('Anne, Home, since 08:12');
    expect(q(el, '.r2')).toBeNull();
    expect(q(el, 'ha-card')).toBeNull();
  });

  it('uses the name option over the friendly name', async () => {
    const { el } = await mount({ name: 'Mum' });
    expect(q(el, '.name')!.textContent).toBe('Mum');
  });

  it('light glass follows look.glass', async () => {
    const { el } = await mount({ look: { glass: 'light' } });
    expect(q(el, 'article')!.classList.contains('g-light')).toBe(true);
  });

  it('sets the blur variable of the look', async () => {
    const { el } = await mount({ look: { blur: 12 } });
    expect(q(el, 'article')!.getAttribute('style')).toContain('--_blur:12px');
  });
});

describe('the slot (P7-COL-1, P7-CHO-1 A)', () => {
  const neutral = (glass: 'dark' | 'light') => (glass === 'dark' ? PALETTE.neutral : tone(PALETTE.neutral, 'light'));

  for (const glass of ['dark', 'light'] as const) {
    it(`${glass}: home is the user glyph in the neutral tint`, async () => {
      const { el } = await mount({ look: { glass } });
      const slot = q(el, '.power')!;
      expect(slot.classList.contains('round')).toBe(true);
      expect(slot.querySelector('path')!.getAttribute('d')).toBe(ICONS.user);
      expect(slot.getAttribute('style')).toContain(`background:${rgba(neutral(glass), TINT.tile)}`);
      expect(slot.getAttribute('style')).toContain(`border-color:${rgba(neutral(glass), TINT.tileEdge)}`);
    });
    it(`${glass}: a zone name is neutral too`, async () => {
      const { el } = await mount({ look: { glass } }, [person('Work'), battery()]);
      expect(q(el, '.power')!.getAttribute('style')).toContain(rgba(neutral(glass), TINT.tile));
      expect(q(el, '.sub')!.textContent).toBe('Work, since 08:12');
    });
    it(`${glass}: away is plain, no tint`, async () => {
      const { el } = await mount({ look: { glass } }, [person('not_home'), battery()]);
      const slot = q(el, '.power')!;
      expect(slot.getAttribute('style') ?? '').not.toContain('background');
      expect(slot.classList.contains('un')).toBe(false);
      expect(q(el, '.sub')!.textContent).toBe('Away, since 08:12');
    });
  }

  it('the picture fills the slot as a circle and hides the tint', async () => {
    const { el } = await mount({}, [person('home', { entity_picture: '/api/image/serve/a/512x512' }), battery()]);
    const slot = q(el, '.power')!;
    const img = slot.querySelector('img.pic') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('https://ha.test/api/image/serve/a/512x512');
    expect(slot.classList.contains('round')).toBe(true);
    expect(slot.classList.contains('has-pic')).toBe(true);
    expect(slot.querySelector('svg')).toBeNull();
    expect(slot.getAttribute('style') ?? '').not.toContain('background');
  });

  it('show_picture: false draws the glyph even with a picture', async () => {
    const { el } = await mount({ show_picture: false }, [person('home', { entity_picture: '/p.png' }), battery()]);
    const slot = q(el, '.power')!;
    expect(slot.querySelector('img')).toBeNull();
    expect(slot.querySelector('path')!.getAttribute('d')).toBe(ICONS.user);
    expect(slot.getAttribute('style')).toContain('background');
  });

  it('a picture that fails to load falls back to the glyph', async () => {
    const { el } = await mount({}, [person('home', { entity_picture: '/p.png' }), battery()]);
    q(el, 'img.pic')!.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(q(el, 'img.pic')).toBeNull();
    expect(q(el, '.power path')!.getAttribute('d')).toBe(ICONS.user);
  });

  it('unknown and unavailable draw at the unavailable opacity, plain, without since', async () => {
    for (const [state, word] of [['unknown', 'Unknown'], ['unavailable', 'Unavailable']] as const) {
      const { el } = await mount({}, [person(state, { entity_picture: '/p.png' }), battery()]);
      const slot = q(el, '.power')!;
      expect(slot.classList.contains('un')).toBe(true);
      expect(slot.getAttribute('style') ?? '').not.toContain('background');
      expect(slot.querySelector('img')).toBeNull();
      expect(q(el, '.sub')!.textContent).toBe(word);
    }
  });
});

describe('default size and the battery pill (P7-TOK-1, P4-TOK-8)', () => {
  it('shows the pill from the battery of the tracker device, with the device name', async () => {
    const { el } = await mount({ size: 'default' });
    expect(q(el, 'article')!.classList.contains('default')).toBe(true);
    const pill = q(el, '.r2 .pill')!;
    expect(text(pill)).toBe('84%');
    expect(pill.getAttribute('aria-label')).toBe('Battery 84%');
    expect(text(q(el, '.r2 .pp'))).toBe('Phone');
    expect((pill.querySelector('path') as Element).getAttribute('d')).toBe(ICONS.battery);
  });

  it('spaces the percent as HA does for the language: "84%" in nl, "84 %" in de', async () => {
    const { el, hass } = await mount({ size: 'default' });
    for (const [language, shown, label] of [['nl', '84%', 'Batterij 84%'], ['de', '84\u00A0%', 'Akku 84\u00A0%']]) {
      el.hass = { ...hass, language, locale: { ...hass.locale, language } } as typeof hass;
      await el.updateComplete;
      const pill = q(el, '.r2 .pill')!;
      expect(q(el, '.r2 .pill > span:last-child')!.textContent).toBe(shown);
      expect(pill.getAttribute('aria-label')).toBe(label);
    }
  });

  it('the glyph is fg2 above 30, warn at 30 or less, alert at 10 or less', async () => {
    const glyph = (el: El) => (q(el, '.pill > span') as HTMLElement).getAttribute('style');
    expect(glyph((await mount({ size: 'default' }, [person(), battery('31')])).el)).toContain('var(--lc-fg2)');
    expect(glyph((await mount({ size: 'default' }, [person(), battery('30')])).el)).toContain(thresholdColour('warn', 'dark'));
    expect(glyph((await mount({ size: 'default' }, [person(), battery('11')])).el)).toContain(thresholdColour('warn', 'dark'));
    expect(glyph((await mount({ size: 'default' }, [person(), battery('10')])).el)).toContain(thresholdColour('alert', 'dark'));
    expect(glyph((await mount({ size: 'default', look: { glass: 'light' } }, [person(), battery('5')])).el)).toContain(thresholdColour('alert', 'light'));
  });

  it('a configured battery_entity wins', async () => {
    const other = ent('sensor.other', '42', { friendly_name: 'Tablet' });
    const { el } = await mount({ size: 'default', battery_entity: 'sensor.other' }, [person(), battery(), other]);
    expect(text(q(el, '.pill'))).toBe('42%');
    expect(text(q(el, '.pp'))).toBe('Tablet');
  });

  it('without a battery the default size falls back to the compact row', async () => {
    const { el } = await mount({ size: 'default' }, [person()]);
    expect(q(el, 'article')!.classList.contains('compact')).toBe(true);
    expect(q(el, '.r2')).toBeNull();
  });

  it('the compact size never shows the pill', async () => {
    const { el } = await mount({ size: 'compact' });
    expect(q(el, '.pill')).toBeNull();
  });

  it('redraws when the battery state changes', async () => {
    const fake = await mount({ size: 'default' });
    const next = personHass([person(), battery('9')]);
    fake.el.hass = { ...next.hass };
    await fake.el.updateComplete;
    expect(text(q(fake.el, '.pill'))).toBe('9%');
  });
});

describe('tap action (P7-CON-1: more-info by default)', () => {
  it('the body is a button that opens more-info', async () => {
    const { el } = await mount({});
    const events: unknown[] = [];
    el.addEventListener('hass-more-info', (e) => events.push((e as CustomEvent).detail));
    const body = q(el, 'button.body')!;
    expect(body.tagName).toBe('BUTTON');
    body.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual([{ entityId: 'person.anne' }]);
  });

  it('tap_action none does nothing', async () => {
    const { el } = await mount({ tap_action: 'none' });
    const events: unknown[] = [];
    el.addEventListener('hass-more-info', (e) => events.push(e));
    q(el, 'button.body')!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual([]);
  });

  it('tap_action navigate sends hass-navigate', async () => {
    const { el } = await mount({ tap_action: { action: 'navigate', navigation_path: '/lovelace/people' } });
    const events: unknown[] = [];
    el.addEventListener('hass-navigate', (e) => {
      e.preventDefault();
      events.push((e as CustomEvent).detail);
    });
    q(el, 'button.body')!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual([{ path: '/lovelace/people', replace: false }]);
  });

  it('the card makes no service call', async () => {
    const { el, calls } = await mount({});
    q(el, 'button.body')!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toEqual([]);
  });
});

describe('states of the card', () => {
  it('loading before hass', async () => {
    const el = document.createElement(TAGS.person) as El;
    el.setConfig({ entity: 'person.anne' });
    document.body.append(el);
    mounted.push(el);
    await el.updateComplete;
    expect(text(q(el, 'article'))).toBe('Loading');
  });

  it('an entity that does not exist says so, with the name option or the id', async () => {
    const { el } = await mount({}, []);
    expect(text(q(el, '.sub'))).toBe('Entity not found: person.anne');
    expect(q(el, '.name')!.textContent).toBe('person.anne');
    const named = await mount({ name: 'Mum' }, []);
    expect(q(named.el, '.name')!.textContent).toBe('Mum');
  });

  it('falls back to the entity id when there is no friendly name', async () => {
    const { el } = await mount({}, [ent('person.anne', 'home', {})]);
    expect(q(el, '.name')!.textContent).toBe('person.anne');
  });

  it('grid and card size follow the size', async () => {
    const { el } = await mount({});
    expect(el.getGridOptions()).toEqual({ columns: 6, rows: 1, min_columns: 4 });
    expect(el.getCardSize()).toBe(1);
    const big = await mount({ size: 'default' });
    expect(big.el.getGridOptions()).toEqual({ columns: 12, rows: 2, min_columns: 6 });
    expect(big.el.getCardSize()).toBe(2);
    const bare = await mount({ size: 'default' }, [person()]);
    expect(bare.el.getGridOptions()).toEqual({ columns: 6, rows: 1, min_columns: 4 });
    expect(bare.el.getCardSize()).toBe(1);
  });

  it('getConfigElement makes the editor', async () => {
    const editor = await LiquidHomePersonCard.getConfigElement();
    expect(editor.localName).toBe(TAGS.personEditor);
  });
});
