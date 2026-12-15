import { describe, expect, it } from 'vitest';
import { ICONS, type HassEntity } from '@decibel95/liquid-core';
import {
  clockText,
  counterView,
  domainLabel,
  entityBehaviour,
  entityView,
  formatCountdown,
  hasRowControls,
  parseDuration,
  pressLabelKey,
  timerRemaining,
} from '../../src/generic/entity';
import { NEW_ICONS } from '../../src/icons';
import { genericBadgeParts } from '../../src/generic';
import type { PartsHass } from '../../src/toggles';

const NOW = Date.parse('2026-12-15T14:32:05Z');

const WORDS: Record<string, string> = { on: 'On', off: 'Off', unavailable: 'Unavailable', unknown: 'Unknown', active: 'Active', paused: 'Paused', idle: 'Idle', above_horizon: 'Above horizon' };
const hass = {
  states: {},
  entities: {},
  language: 'en',
  locale: { language: 'en', time_zone: 'server', time_format: '24' },
  config: { time_zone: 'UTC' },
  formatEntityState: (s: HassEntity) => WORDS[s.state] ?? s.state,
  localize: (key: string) => (key === 'component.counter.title' ? 'Counter' : key === 'component.sun.title' ? 'Sun' : ''),
} as unknown as PartsHass & { localize: (key: string) => string };

const ent = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

describe('behaviour of a domain (P7-TOK-4)', () => {
  it('toggle domains', () => {
    for (const d of ['input_boolean', 'switch', 'automation', 'siren', 'remote', 'humidifier']) expect(entityBehaviour(d)).toBe('toggle');
  });
  it('press domains', () => {
    for (const d of ['button', 'input_button', 'script', 'scene']) expect(entityBehaviour(d)).toBe('press');
  });
  it('every other domain is a value', () => {
    for (const d of ['timer', 'counter', 'sun', 'event', 'input_datetime', 'zone', '']) expect(entityBehaviour(d)).toBe('value');
  });
  it('only timer and counter have row controls', () => {
    expect(hasRowControls('timer')).toBe(true);
    expect(hasRowControls('counter')).toBe(true);
    expect(hasRowControls('switch')).toBe(false);
    expect(hasRowControls('sun')).toBe(false);
  });
  it('press chip text', () => {
    expect(pressLabelKey('script')).toBe('entity.run');
    expect(pressLabelKey('scene')).toBe('entity.activate');
    expect(pressLabelKey('button')).toBe('entity.press');
    expect(pressLabelKey('input_button')).toBe('entity.press');
  });
});

describe('timer arithmetic', () => {
  it('parses HA durations', () => {
    expect(parseDuration('0:12:40')).toBe(760);
    expect(parseDuration('1:00:00')).toBe(3600);
    expect(parseDuration('10:05:09')).toBe(36309);
    expect(parseDuration('0:00:00')).toBe(0);
    expect(parseDuration('0:12:40.5')).toBe(760);
    expect(parseDuration(' 0:01:01 ')).toBe(61);
  });
  it('does not read a day form', () => {
    expect(parseDuration('1 day, 2:00:00')).toBeUndefined();
  });
  it('rejects what is not a duration', () => {
    for (const bad of ['', '12:40', '0:60:00', '0:00:60', 'abc', '0:12:4', undefined, 5, null]) expect(parseDuration(bad)).toBeUndefined();
  });
  it('an active timer counts down to finishes_at, rounded up', () => {
    const t = ent('timer.a', 'active', { finishes_at: '2026-12-15T14:44:45Z', remaining: '0:00:01' });
    expect(timerRemaining(t, NOW)).toBe(760);
    expect(timerRemaining(t, NOW + 500)).toBe(760);
    expect(timerRemaining(t, NOW + 1000)).toBe(759);
    expect(timerRemaining(t, NOW + 759_001)).toBe(1);
  });
  it('an active timer never goes below zero', () => {
    const t = ent('timer.a', 'active', { finishes_at: '2026-12-15T14:32:00Z' });
    expect(timerRemaining(t, NOW)).toBe(0);
  });
  it('an active timer without finishes_at shows remaining', () => {
    expect(timerRemaining(ent('timer.a', 'active', { remaining: '0:00:30' }), NOW)).toBe(30);
    expect(timerRemaining(ent('timer.a', 'active', { finishes_at: 'garbage', remaining: '0:00:30' }), NOW)).toBe(30);
    expect(timerRemaining(ent('timer.a', 'active'), NOW)).toBeUndefined();
  });
  it('a paused timer shows remaining, an idle one its duration', () => {
    expect(timerRemaining(ent('timer.a', 'paused', { remaining: '0:09:12', duration: '0:15:00', finishes_at: '2026-12-15T14:44:45Z' }), NOW)).toBe(552);
    expect(timerRemaining(ent('timer.a', 'idle', { remaining: '0:09:12', duration: '0:15:00' }), NOW)).toBe(900);
  });
  it('unavailable and unknown show nothing', () => {
    expect(timerRemaining(ent('timer.a', 'unavailable', { duration: '0:15:00' }), NOW)).toBeUndefined();
    expect(timerRemaining(ent('timer.a', 'unknown', { duration: '0:15:00' }), NOW)).toBeUndefined();
  });
  it('formats mm:ss and h:mm:ss', () => {
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(5)).toBe('00:05');
    expect(formatCountdown(760)).toBe('12:40');
    expect(formatCountdown(3599)).toBe('59:59');
    expect(formatCountdown(3600)).toBe('1:00:00');
    expect(formatCountdown(36309)).toBe('10:05:09');
    expect(formatCountdown(-4)).toBe('00:00');
    expect(formatCountdown(59.9)).toBe('00:59');
  });
});

describe('counter limits', () => {
  it('no limits: both steps allowed', () => {
    expect(counterView(ent('counter.c', '3'))).toEqual({ value: 3, canDecrement: true, canIncrement: true });
  });
  it('the minimum stops the decrement (HA clamps, so a step is possible above it)', () => {
    expect(counterView(ent('counter.c', '1', { minimum: 0 }))).toMatchObject({ canDecrement: true });
    expect(counterView(ent('counter.c', '0', { minimum: 0 }))).toMatchObject({ canDecrement: false });
    expect(counterView(ent('counter.c', '3', { minimum: 2, step: 2 }))).toMatchObject({ canDecrement: true });
    expect(counterView(ent('counter.c', '2', { minimum: 2, step: 2 }))).toMatchObject({ canDecrement: false });
    expect(counterView(ent('counter.c', '4', { minimum: 2, step: 2 }))).toMatchObject({ canDecrement: true });
  });
  it('the maximum stops the increment (HA clamps, so a step is possible below it)', () => {
    expect(counterView(ent('counter.c', '9', { maximum: 10 }))).toMatchObject({ canIncrement: true });
    expect(counterView(ent('counter.c', '10', { maximum: 10 }))).toMatchObject({ canIncrement: false });
    expect(counterView(ent('counter.c', '9', { maximum: 10, step: 2 }))).toMatchObject({ canIncrement: true });
    expect(counterView(ent('counter.c', '8', { maximum: 10, step: 2 }))).toMatchObject({ canIncrement: true });
  });
  it('a value that is not a number disables both', () => {
    for (const s of ['unavailable', 'unknown', '', ' ']) expect(counterView(ent('counter.c', s))).toEqual({ value: null, canDecrement: false, canIncrement: false });
  });
  it('limits that are not numbers are ignored', () => {
    expect(counterView(ent('counter.c', '0', { minimum: null, maximum: 'x', step: 'y' }))).toEqual({ value: 0, canDecrement: true, canIncrement: true });
  });
});

describe('last_triggered', () => {
  it('an empty last_triggered is no run', () => {
    expect(entityView(hass, ent('script.s', 'off', { last_triggered: '' }), NOW).sub).toBe('Script');
  });
});

describe('badge glyphs of the 1.0 domains', () => {
  it('a lawn mower badge draws the sprout, an entity icon still wins', () => {
    expect(genericBadgeParts(hass, ent('lawn_mower.m', 'mowing'), 'dark').glyph).toBe(NEW_ICONS.sprout);
    expect(genericBadgeParts(hass, ent('lawn_mower.m', 'mowing', { icon: 'mdi:sofa' }), 'dark').glyph).toBe(ICONS.sofa);
    expect(genericBadgeParts(hass, ent('weather.w', 'sunny'), 'dark').glyph).toBe(NEW_ICONS.cloudSun);
    expect(genericBadgeParts(hass, ent('camera.c', 'idle'), 'dark').glyph).toBe(NEW_ICONS.cctv);
    expect(genericBadgeParts(hass, ent('image.i', 'x'), 'dark').glyph).toBe(NEW_ICONS.cctv);
    expect(genericBadgeParts(hass, ent('todo.t', '2'), 'dark').glyph).toBe(NEW_ICONS.listTodo);
    expect(genericBadgeParts(hass, ent('zone.z', '2'), 'dark').glyph).toBeNull();
  });
});

describe('text helpers', () => {
  it('domain label: HA title, else the humanized domain', () => {
    expect(domainLabel(hass, 'counter')).toBe('Counter');
    expect(domainLabel(hass, 'input_datetime')).toBe('Input datetime');
    expect(domainLabel({}, 'sun')).toBe('Sun');
  });
  it('clock text: the time today, the date and time otherwise', () => {
    expect(clockText(hass, new Date('2026-12-15T08:05:00Z'), new Date(NOW))).toBe('08:05');
    expect(clockText(hass, new Date('2026-12-14T21:30:00Z'), new Date(NOW))).toMatch(/14 Dec.*21:30|Dec 14.*21:30/);
  });
});

describe('entity view', () => {
  it('toggle: on is neutral with the power glyph, aria on, HA word', () => {
    const v = entityView(hass, ent('input_boolean.guest', 'on'), NOW);
    expect(v).toMatchObject({ behaviour: 'toggle', on: true, tint: 'neutral', glyph: ICONS.power, sub: 'On', value: null, unavailable: false });
  });
  it('toggle: off is plain', () => {
    expect(entityView(hass, ent('switch.fan', 'off'), NOW)).toMatchObject({ on: false, tint: 'plain', sub: 'Off' });
  });
  it('toggle: unavailable is plain, off and dim', () => {
    expect(entityView(hass, ent('switch.fan', 'unavailable'), NOW)).toMatchObject({ on: false, tint: 'plain', unavailable: true, sub: 'Unavailable' });
    expect(entityView(hass, ent('switch.fan', 'unknown'), NOW)).toMatchObject({ on: false, tint: 'plain', unavailable: true });
  });
  it('the card icon wins over the entity icon and the domain glyph', () => {
    expect(entityView(hass, ent('switch.fan', 'on', { icon: 'mdi:sofa' }), NOW).glyph).toBe(ICONS.sofa);
    expect(entityView(hass, ent('switch.fan', 'on', { icon: 'mdi:sofa' }), NOW, 'zap').glyph).toBe(ICONS.zap);
    expect(entityView(hass, ent('switch.fan', 'on', { icon: 'mdi:nonsense-unknown' }), NOW).glyph).toBe(ICONS.power);
  });
  it('domain glyphs', () => {
    const g = (id: string) => entityView(hass, ent(id, 'on'), NOW).glyph;
    expect(g('script.movie')).toBe(ICONS.play);
    expect(g('scene.movie')).toBe(ICONS.play);
    expect(g('timer.t')).toBe(ICONS.history);
    expect(g('counter.c')).toBe(ICONS.gauge);
    expect(g('sun.sun')).toBe(ICONS.sun);
    expect(g('button.b')).toBe(ICONS.none);
    expect(g('zone.home')).toBe(ICONS.none);
    expect(g('automation.a')).toBe(ICONS.power);
  });

  it('button: never pressed, then pressed at the time', () => {
    expect(entityView(hass, ent('button.router', 'unknown'), NOW)).toMatchObject({ behaviour: 'press', sub: 'Never pressed', unavailable: false, tint: 'plain' });
    const v = entityView(hass, ent('button.router', '2026-12-15T14:02:00+00:00'), NOW);
    expect(v.sub).toBe('Pressed 14:02');
    expect(v.tint).toBe('plain');
  });
  it('button: unavailable shows the word', () => {
    expect(entityView(hass, ent('input_button.b', 'unavailable'), NOW)).toMatchObject({ unavailable: true, sub: 'Unavailable' });
  });
  it('script: running is neutral, else the last run, else just Script', () => {
    expect(entityView(hass, ent('script.movie', 'on'), NOW)).toMatchObject({ tint: 'neutral', sub: 'Running' });
    expect(entityView(hass, ent('script.movie', 'off', { last_triggered: '2026-12-15T09:00:00Z' }), NOW)).toMatchObject({ tint: 'plain', sub: 'Script, last run 09:00' });
    expect(entityView(hass, ent('script.movie', 'off', { last_triggered: null }), NOW)).toMatchObject({ tint: 'plain', sub: 'Script' });
    expect(entityView(hass, ent('script.movie', 'off', { last_triggered: 'nope' }), NOW).sub).toBe('Script');
    expect(entityView(hass, ent('script.movie', 'unavailable'), NOW)).toMatchObject({ unavailable: true, sub: 'Unavailable', tint: 'plain' });
  });
  it('scene: pressed time', () => {
    expect(entityView(hass, ent('scene.movie', '2026-12-15T09:00:00+00:00'), NOW).sub).toBe('Pressed 09:00');
    expect(entityView(hass, ent('scene.movie', 'unknown'), NOW).sub).toBe('Never pressed');
  });

  it('timer active: neutral, countdown on the right, ends at', () => {
    const v = entityView(hass, ent('timer.laundry', 'active', { duration: '0:15:00', finishes_at: '2026-12-15T14:44:45Z' }), NOW);
    expect(v).toMatchObject({ behaviour: 'value', tint: 'neutral', value: '12:40', timer: { phase: 'active', remaining: 760 }, glyph: ICONS.history });
    expect(v.sub).toBe('Active, ends 14:44');
  });
  it('timer paused: plain, HA word, remaining', () => {
    expect(entityView(hass, ent('timer.laundry', 'paused', { remaining: '0:09:12' }), NOW)).toMatchObject({ tint: 'plain', sub: 'Paused', value: '09:12', timer: { phase: 'paused', remaining: 552 } });
  });
  it('timer idle: plain, the duration', () => {
    expect(entityView(hass, ent('timer.laundry', 'idle', { duration: '0:15:00' }), NOW)).toMatchObject({ tint: 'plain', sub: 'Idle', value: '15:00', timer: { phase: 'idle', remaining: 900 } });
  });
  it('timer active without finishes_at has the HA word as sub', () => {
    expect(entityView(hass, ent('timer.laundry', 'active', { remaining: '0:01:00' }), NOW).sub).toBe('Active');
  });
  it('timer without any duration has no value', () => {
    const v = entityView(hass, ent('timer.laundry', 'idle'), NOW);
    expect(v.value).toBeNull();
    expect(v.timer).toEqual({ phase: 'idle', remaining: null });
  });
  it('timer unavailable has no timer part', () => {
    expect(entityView(hass, ent('timer.laundry', 'unavailable'), NOW)).toMatchObject({ unavailable: true, value: null, tint: 'plain', sub: 'Unavailable' });
    expect(entityView(hass, ent('timer.laundry', 'unavailable'), NOW).timer).toBeUndefined();
  });
  it('counter: the value, the domain title, plain, the limits', () => {
    const v = entityView(hass, ent('counter.coffees', '3', { minimum: 0 }), NOW);
    expect(v).toMatchObject({ tint: 'plain', sub: 'Counter', value: '3', glyph: ICONS.gauge, counter: { value: 3, canDecrement: true, canIncrement: true } });
    expect(entityView(hass, ent('counter.coffees', 'unknown'), NOW)).toMatchObject({ unavailable: true, value: null });
  });
  it('a counter state that is not a number has no value', () => {
    expect(entityView(hass, ent('counter.coffees', 'x'), NOW)).toMatchObject({ value: null, counter: { value: null } });
  });
  it('event: a timestamp state, last time or never, never dim', () => {
    expect(entityView(hass, ent('event.doorbell', '2026-12-15T14:02:00.000+00:00'), NOW)).toMatchObject({ sub: 'Last 14:02', value: null, unavailable: false, tint: 'plain' });
    expect(entityView(hass, ent('event.doorbell', 'unknown'), NOW)).toMatchObject({ sub: 'Never', unavailable: false });
    expect(entityView(hass, ent('event.doorbell', 'unavailable'), NOW)).toMatchObject({ sub: 'Unavailable', unavailable: true });
  });
  it('other value domains: the domain title and the state word on the right, plain', () => {
    expect(entityView(hass, ent('sun.sun', 'above_horizon'), NOW)).toMatchObject({ sub: 'Sun', value: 'Above horizon', tint: 'plain', glyph: ICONS.sun, unavailable: false });
    expect(entityView(hass, ent('input_text.wake', '06:45'), NOW)).toMatchObject({ sub: 'Input text', value: '06:45' });
  });
  it('a stateful value domain follows HA active sense', () => {
    expect(entityView(hass, ent('alert.garage', 'on'), NOW).tint).toBe('neutral');
    expect(entityView(hass, ent('alert.garage', 'idle'), NOW).tint).toBe('plain');
    expect(entityView(hass, ent('device_tracker.phone', 'home'), NOW).tint).toBe('neutral');
    expect(entityView(hass, ent('device_tracker.phone', 'not_home'), NOW).tint).toBe('plain');
    expect(entityView(hass, ent('plant.fern', 'problem'), NOW).tint).toBe('neutral');
    expect(entityView(hass, ent('group.all', 'on'), NOW).tint).toBe('neutral');
    expect(entityView(hass, ent('zone.home', 'on'), NOW).tint).toBe('plain');
  });
  it('unavailable value domain: word, no value, plain', () => {
    expect(entityView(hass, ent('sun.sun', 'unavailable'), NOW)).toMatchObject({ unavailable: true, value: null, sub: 'Unavailable', tint: 'plain' });
    expect(entityView(hass, ent('alert.garage', 'unavailable'), NOW).tint).toBe('plain');
  });
});
