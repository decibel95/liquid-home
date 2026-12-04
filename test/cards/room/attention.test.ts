// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import { ICONS, stateKind, thresholdColour } from '@decibel95/liquid-core';
import '../../../src/cards/sheet';
import '../../../src/cards/room';
import { lightSheet } from '../../../src/cards/sheet/open';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { defineStubLightCard, StubLightCard } from '../sheet/stub-light-card';
import { settle } from '../tile/helpers';
import { $, $$, AREA, makeHass, mountRoom, text, tiles, type AnyEl } from './helpers';

defineStubLightCard();
// The sheet hosts the lock and alarm cards by their own tags (D-13); stubs record the config the room hands them.
for (const tag of [TAGS.lock, TAGS.alarm]) if (!customElements.get(tag)) customElements.define(tag, class extends StubLightCard {});
if (!customElements.get(TAGS.sensor)) customElements.define(TAGS.sensor, class extends StubLightCard {});

afterEach(() => {
  lightSheet()?.close();
  document.body.innerHTML = '';
});

const st = (id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: id, state, attributes, last_changed: '', last_updated: '', context: {} });
const WORDS: Record<string, string> = { triggered: 'Triggered', jammed: 'Jammed', unlocked: 'Unlocked', locked: 'Locked', disarmed: 'Disarmed', arming: 'Arming', pending: 'Pending' };

/** The Living Room with a front door lock, a back door lock and an alarm panel in the given states. */
function room(states: Record<string, string>, opts: { formatter?: boolean; glass?: 'dark' | 'light'; area?: string | null; category?: string } = {}) {
  const { hass } = makeHass([], (h) => {
    for (const [id, state] of Object.entries(states)) {
      const name = id.split('.')[1].replace(/_/g, ' ').replace(/^\w/, (x) => x.toUpperCase());
      (h.states as Record<string, unknown>)[id] = st(id, state, { friendly_name: name });
      h.entities[id] = { entity_id: id, platform: 'demo', ...(opts.area === null ? {} : { area_id: opts.area ?? AREA }), ...(opts.category ? { entity_category: opts.category } : {}) } as never;
    }
    if (opts.formatter !== false) h.formatEntityState = ((s: { state: string }) => WORDS[s.state] ?? s.state) as never;
  });
  return { hass, c: mountRoom({ source: 'area', area: AREA, look: { glass: opts.glass ?? 'dark' } }, hass) };
}

const push = (c: AnyEl, hass: HomeAssistant, id: string, state: string) => {
  const old = hass.states[id];
  c.hass = { ...hass, states: { ...hass.states, [id]: st(id, state, old.attributes) } } as HomeAssistant;
};
/** The card the sheet hosts, by tag. */
const hosted = (sheet: { shadowRoot: ShadowRoot | null }, tag: string) => sheet.shadowRoot!.querySelector(tag) as StubLightCard;
const chips = (c: AnyEl) => $$(c, 'button.chip');
const labels = (c: AnyEl) => chips(c).map((b) => b.getAttribute('aria-label'));

describe('room attention chips (P5-CHO-21 A)', () => {
  for (const glass of ['dark', 'light'] as const) {
    it(`alarm triggered: shield icon, alert tint on the icon only, key = name, value = state word (${glass} glass)`, async () => {
      const { c } = room({ 'alarm_control_panel.house': 'triggered' }, { glass });
      await settle(c);
      expect(chips(c)).toHaveLength(1);
      const chip = chips(c)[0];
      expect(chip.classList.contains('press')).toBe(true);
      expect(chip.getAttribute('aria-label')).toBe('House, Triggered');
      expect([text(chip.querySelector('.k')), text(chip.querySelector('.v'))]).toEqual(['House', 'Triggered']);
      const icon = chip.querySelector('.chip-icon') as HTMLElement;
      expect(stateKind('alarm_control_panel', 'triggered')).toBe('alert');
      expect(icon.style.color).toBe(thresholdColour('alert', glass));
      expect(icon.querySelector('path')!.getAttribute('d')).toBe(ICONS.shield);
      expect(chip.style.color).toBe('');
      expect((chip.querySelector('.txt') as HTMLElement).style.color).toBe('');
      expect(chip.querySelectorAll('[style]')).toHaveLength(1);
    });

    it(`lock jammed: lock icon, alert tint; lock unlocked: lockOpen icon, warn tint (${glass} glass)`, async () => {
      const { c } = room({ 'lock.front_door': 'jammed', 'lock.back_door': 'unlocked' }, { glass });
      await settle(c);
      const by = (label: string) => chips(c).find((b) => b.getAttribute('aria-label') === label)!;
      const jam = by('Front door, Jammed');
      const open = by('Back door, Unlocked');
      expect((jam.querySelector('.chip-icon') as HTMLElement).style.color).toBe(thresholdColour('alert', glass));
      expect(jam.querySelector('path')!.getAttribute('d')).toBe(ICONS.lock);
      expect((open.querySelector('.chip-icon') as HTMLElement).style.color).toBe(thresholdColour('warn', glass));
      expect(open.querySelector('path')!.getAttribute('d')).toBe(ICONS.lockOpen);
      expect(stateKind('lock', 'unlocked')).toBe('warn');
    });
  }

  it('locked, disarmed, arming and pending raise no chip and no chip row', async () => {
    const { c } = room({ 'lock.a': 'locked', 'alarm_control_panel.a': 'disarmed', 'alarm_control_panel.b': 'arming', 'alarm_control_panel.c': 'pending' });
    await settle(c);
    expect($(c, '.chips')).toBeNull();
  });

  it('order: alert chips (by name) before warn chips; they follow the existing binary sensor alert chips', async () => {
    const { hass, c } = room({ 'lock.zed': 'jammed', 'lock.alpha': 'unlocked', 'alarm_control_panel.beta': 'triggered', 'binary_sensor.leak': 'on' });
    (hass.states as Record<string, unknown>)['binary_sensor.leak'] = st('binary_sensor.leak', 'on', { device_class: 'moisture', friendly_name: 'Leak' });
    c.hass = { ...hass, states: { ...hass.states } } as HomeAssistant;
    await settle(c);
    expect(labels(c)).toEqual(['Leak, Triggered', 'Beta, Triggered', 'Zed, Jammed', 'Alpha, Unlocked'].map((l) => (l.startsWith('Leak') ? 'Leak, on' : l)));
  });

  it('chips appear and clear live with a state change, without a member change', async () => {
    const { hass, c } = room({ 'lock.front_door': 'locked' });
    await settle(c);
    const members = tiles(c).map((t) => t.getAttribute('aria-label'));
    expect(chips(c)).toHaveLength(0);
    push(c, hass, 'lock.front_door', 'unlocked');
    await settle(c);
    expect(labels(c)).toEqual(['Front door, Unlocked']);
    push(c, { ...hass, states: c.hass.states } as HomeAssistant, 'lock.front_door', 'jammed');
    await settle(c);
    expect(labels(c)).toEqual(['Front door, Jammed']);
    push(c, c.hass, 'lock.front_door', 'locked');
    await settle(c);
    expect($(c, '.chips')).toBeNull();
    expect(tiles(c).map((t) => t.getAttribute('aria-label'))).toEqual(members);
  });

  it('an alarm turning triggered draws the chip and disarming clears it', async () => {
    const { hass, c } = room({ 'alarm_control_panel.house': 'armed_away' });
    await settle(c);
    expect(chips(c)).toHaveLength(0);
    push(c, hass, 'alarm_control_panel.house', 'triggered');
    await settle(c);
    expect(labels(c)).toEqual(['House, Triggered']);
    push(c, c.hass, 'alarm_control_panel.house', 'disarmed');
    await settle(c);
    expect(chips(c)).toHaveLength(0);
  });

  it('locks and alarms are not room members: the tiles are the same as without them', async () => {
    const plain = room({});
    const withLock = room({ 'lock.front_door': 'unlocked', 'alarm_control_panel.house': 'triggered' });
    await settle(plain.c);
    await settle(withLock.c);
    expect(tiles(withLock.c).map((t) => t.getAttribute('aria-label'))).toEqual(tiles(plain.c).map((t) => t.getAttribute('aria-label')));
  });

  it('entities with an entity_category, entities of another area and area-less entities raise no chip; list rooms draw none', async () => {
    const cat = room({ 'lock.front_door': 'jammed' }, { category: 'diagnostic' });
    await settle(cat.c);
    expect($(cat.c, '.chips')).toBeNull();
    const other = room({ 'lock.front_door': 'jammed' }, { area: 'hallway' });
    await settle(other.c);
    expect($(other.c, '.chips')).toBeNull();
    const none = room({ 'lock.front_door': 'jammed' }, { area: null });
    await settle(none.c);
    expect($(none.c, '.chips')).toBeNull();
    const { hass } = makeHass([], (h) => {
      (h.states as Record<string, unknown>)['lock.x'] = st('lock.x', 'jammed', { friendly_name: 'X' });
      h.entities['lock.x'] = { entity_id: 'lock.x', platform: 'demo', area_id: AREA } as never;
    });
    const list = mountRoom({ source: 'list', entities: ['light.ceiling_lights'] }, hass);
    await settle(list);
    expect($(list, '.chips')).toBeNull();
  });

  it('show_sensors false does not hide attention chips; without hass.formatEntityState the state word comes from the room strings', async () => {
    const { c } = room({ 'lock.front_door': 'jammed' }, { formatter: false });
    c.setConfig({ type: 'custom:liquid-home-room', source: 'area', area: AREA, show_sensors: false });
    await settle(c);
    expect(labels(c)).toEqual(['Front door, Jammed']);
  });

  it('a chip tap opens the lock or alarm card in the sheet; Close returns focus to the chip', async () => {
    const { c } = room({ 'lock.front_door': 'jammed', 'alarm_control_panel.house': 'triggered' });
    await settle(c);
    const chip = chips(c).find((b) => b.getAttribute('aria-label') === 'Front door, Jammed')!;
    chip.focus();
    chip.click();
    await settle();
    const sheet = lightSheet()!;
    await sheet.updateComplete;
    await settle();
    expect(sheet.isOpen).toBe(true);
    expect(hosted(sheet, TAGS.lock).config).toMatchObject({ type: CARD_TYPES.lock, entity: 'lock.front_door' });
    (sheet.shadowRoot!.querySelector('button.close') as HTMLButtonElement).click();
    await settle();
    expect(c.shadowRoot!.activeElement).toBe(chip);
    chips(c).find((b) => b.getAttribute('aria-label') === 'House, Triggered')!.click();
    await settle();
    const s2 = lightSheet()!;
    await s2.updateComplete;
    await settle();
    expect(hosted(s2, TAGS.alarm).config).toMatchObject({ type: CARD_TYPES.alarm, entity: 'alarm_control_panel.house' });
  });

  it('room tiles carry no lock or alarm action (D-12): no tile for them exists', async () => {
    const { c } = room({ 'lock.front_door': 'unlocked' });
    await settle(c);
    expect(tiles(c).some((t) => /Front door/.test(t.getAttribute('aria-label') ?? ''))).toBe(false);
  });
});
