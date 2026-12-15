import { ICONS, type HassEntity } from '@decibel95/liquid-core';
import { t } from '../i18n';
import { zoneDate, zoneDay, zoneTime } from '../sensors';
import { pressedAt, stateWord, type PartsHass } from '../toggles';
import { TIMESTAMP_STATE_DOMAINS, genericActive } from './active';
import { domainOfId, iconOverride, lhIconPath, type TintKind } from './index';

/**
 * The generic entity card model (1.0, P7-COL-6, P7-TOK-4, P7-CHO-5): the behaviour of a domain (toggle, press or value),
 * the sub text, the timer countdown and the counter limits, the glyph and the tint. Pure: the card draws what
 * `entityView()` returns and every service call is in `entity-writer.ts`.
 */

/** What the slot or the right side does: `toggle` the slot is the switch, `press` a chip without chevron, `value` the state on the right. */
export type EntityBehaviour = 'toggle' | 'press' | 'value';

/** The domains whose slot is a switch (turn_on and turn_off exist in the domain). */
export const TOGGLE_ENTITY_DOMAINS: readonly string[] = ['input_boolean', 'switch', 'automation', 'siren', 'remote', 'humidifier'];

/** The domains with a press chip: button and input_button press, script and scene run. */
export const PRESS_ENTITY_DOMAINS: readonly string[] = ['button', 'input_button', 'script', 'scene'];

/** The behaviour of a domain: toggle, press, or value for every other domain. */
export function entityBehaviour(domain: string): EntityBehaviour {
  if (TOGGLE_ENTITY_DOMAINS.includes(domain)) return 'toggle';
  if (PRESS_ENTITY_DOMAINS.includes(domain)) return 'press';
  return 'value';
}

/** The domains whose default size has controls in row 2 (timer: pause, resume and cancel; counter: minus and plus). Any other domain draws compact. */
export const hasRowControls = (domain: string): boolean => domain === 'timer' || domain === 'counter';

/** The text key of the press chip: Press, Run (a script) or Activate (a scene). */
export const pressLabelKey = (domain: string): 'entity.press' | 'entity.run' | 'entity.activate' =>
  domain === 'script' ? 'entity.run' : domain === 'scene' ? 'entity.activate' : 'entity.press';

/** The tint of a value domain follows HA's active sense only for these; every other value domain stays plain (P7-COL-6). */
const TINTED_VALUE_DOMAINS: readonly string[] = ['timer', 'alert', 'plant', 'device_tracker', 'group'];

/** The glyph of a domain when neither the card nor the entity names one. */
const DOMAIN_GLYPH: Readonly<Record<string, string>> = {
  input_boolean: ICONS.power,
  switch: ICONS.power,
  automation: ICONS.power,
  siren: ICONS.power,
  remote: ICONS.power,
  humidifier: ICONS.power,
  script: ICONS.play,
  scene: ICONS.play,
  timer: ICONS.history,
  counter: ICONS.gauge,
  sun: ICONS.sun,
};

// ---- Timer -----------------------------------------------------------------------------------------------------------

export type TimerPhase = 'active' | 'paused' | 'idle';

/** HA's timer duration text (`H:MM:SS`, also `D days, H:MM:SS` never from core) to whole seconds; undefined when it is not one. */
export function parseDuration(text: unknown): number | undefined {
  if (typeof text !== 'string') return undefined;
  const m = /^(\d+):([0-5]\d):([0-5]\d)(?:\.\d+)?$/.exec(text.trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : undefined;
}

/**
 * The seconds a timer card shows: an active timer counts down to `finishes_at` (rounded up, never below 0; without a
 * readable `finishes_at` it shows `remaining`), a paused one shows `remaining`, an idle one its `duration`. Any other
 * state (unavailable, unknown) shows nothing. `now` is in milliseconds.
 */
export function timerRemaining(stateObj: HassEntity, now: number): number | undefined {
  const a = stateObj.attributes;
  if (stateObj.state === 'active') {
    const end = typeof a.finishes_at === 'string' ? Date.parse(a.finishes_at) : NaN;
    if (!Number.isNaN(end)) return Math.max(0, Math.ceil((end - now) / 1000));
    return parseDuration(a.remaining);
  }
  if (stateObj.state === 'paused') return parseDuration(a.remaining);
  if (stateObj.state === 'idle') return parseDuration(a.duration);
  return undefined;
}

const two = (n: number): string => String(n).padStart(2, '0');

/** `mm:ss` under an hour, `h:mm:ss` from an hour. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`;
}

// ---- Counter ---------------------------------------------------------------------------------------------------------

/** The counter: its whole value (null when it is not a number) and whether a step down or up is still possible (HA clamps a step to `minimum` and `maximum`). */
export interface CounterView {
  value: number | null;
  canDecrement: boolean;
  canIncrement: boolean;
}

const finite = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export function counterView(stateObj: HassEntity): CounterView {
  const raw = stateObj.state.trim() === '' ? NaN : Number(stateObj.state);
  const value = Number.isFinite(raw) ? raw : null;
  if (value === null) return { value: null, canDecrement: false, canIncrement: false };
  const min = finite(stateObj.attributes.minimum);
  const max = finite(stateObj.attributes.maximum);
  return { value, canDecrement: min === undefined || value > min, canIncrement: max === undefined || value < max };
}

// ---- Text ------------------------------------------------------------------------------------------------------------

const humanize = (text: string): string => {
  const s = text.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** The domain's own title from HA (`component.<domain>.title`), else the domain name humanized. */
export function domainLabel(hass: { localize?: (key: string, ...args: unknown[]) => string }, domain: string): string {
  const word = hass.localize?.(`component.${domain}.title`);
  return typeof word === 'string' && word !== '' ? word : humanize(domain);
}

/** A moment in HA's zone: the clock time today, else the short date and the time. */
export function clockText(hass: PartsHass, date: Date, now: Date): string {
  return zoneDay(hass, date, now) === 'today' ? zoneTime(hass, date) : `${zoneDate(hass, date)}, ${zoneTime(hass, date)}`;
}

/** The moment of an ISO attribute (`last_triggered`), or undefined. */
function dateAttr(value: unknown): Date | undefined {
  if (typeof value !== 'string' || value === '') return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

// ---- The view --------------------------------------------------------------------------------------------------------

/** Everything the card draws for an entity. */
export interface EntityView {
  domain: string;
  behaviour: EntityBehaviour;
  /** The entity is unavailable, or unknown where unknown is not a normal state: drawn dim, controls disabled. */
  unavailable: boolean;
  /** Toggle only: the switch is on (aria-pressed). */
  on: boolean;
  /** `neutral` while active, `plain` otherwise (P7-COL-6). */
  tint: Extract<TintKind, 'neutral' | 'plain'>;
  /** The glyph path. */
  glyph: string;
  /** The line under the name. */
  sub: string;
  /** The text on the right (16 / 300): the state of a value domain, the countdown of a timer; null where there is none. */
  value: string | null;
  timer?: { phase: TimerPhase; remaining: number | null };
  counter?: CounterView;
}

/**
 * The view of an entity (plan: P7-COL-6, P7-TOK-4). `icon` is the card's own icon option. `now` is the clock in
 * milliseconds: a timer's countdown and the "today" of a moment are relative to it.
 */
export function entityView(hass: PartsHass & { localize?: (key: string, ...args: unknown[]) => string }, stateObj: HassEntity, now: number, icon?: string): EntityView {
  const domain = domainOfId(stateObj.entity_id);
  const behaviour = entityBehaviour(domain);
  const state = stateObj.state;
  const stamp = TIMESTAMP_STATE_DOMAINS.has(domain);
  const unavailable = state === 'unavailable' || (state === 'unknown' && !stamp);
  const word = stateWord(hass, stateObj);
  const clock = new Date(now);
  const base = { domain, behaviour, unavailable, glyph: lhIconPath(icon) ?? iconOverride(hass, stateObj.entity_id, stateObj, icon) ?? DOMAIN_GLYPH[domain] ?? ICONS.none };

  if (behaviour === 'toggle') {
    const on = !unavailable && genericActive(domain, state);
    return { ...base, on, tint: on ? 'neutral' : 'plain', sub: word, value: null };
  }

  if (behaviour === 'press') {
    // A script is on while it runs; the others are momentary and always plain (their state is the time of the last press).
    const running = domain === 'script' && state === 'on';
    const tint = running ? 'neutral' : 'plain';
    if (unavailable) return { ...base, on: false, tint, sub: word, value: null };
    if (domain === 'script') {
      const ran = dateAttr(stateObj.attributes.last_triggered);
      const sub = running ? t(hass, 'entity.running') : ran ? t(hass, 'entity.scriptRan', { time: clockText(hass, ran, clock) }) : t(hass, 'entity.script');
      return { ...base, on: false, tint, sub, value: null };
    }
    const at = pressedAt(stateObj);
    return { ...base, on: false, tint, sub: at ? t(hass, 'entity.pressed', { time: clockText(hass, at, clock) }) : t(hass, 'entity.neverPressed'), value: null };
  }

  const tint = !unavailable && TINTED_VALUE_DOMAINS.includes(domain) && genericActive(domain, state) ? 'neutral' : 'plain';
  const common = { ...base, on: false, tint } as const;
  if (unavailable) return { ...common, sub: word, value: null };

  if (domain === 'timer') {
    const phase: TimerPhase = state === 'active' || state === 'paused' ? state : 'idle';
    const remaining = timerRemaining(stateObj, now);
    const finishes = typeof stateObj.attributes.finishes_at === 'string' ? Date.parse(stateObj.attributes.finishes_at) : NaN;
    const sub = phase === 'active' && !Number.isNaN(finishes) ? t(hass, 'entity.timerEnds', { time: clockText(hass, new Date(finishes), clock) }) : word;
    return { ...common, sub, value: remaining === undefined ? null : formatCountdown(remaining), timer: { phase, remaining: remaining ?? null } };
  }

  if (domain === 'counter') {
    const counter = counterView(stateObj);
    return { ...common, sub: domainLabel(hass, domain), value: counter.value === null ? null : word, counter };
  }

  if (stamp) {
    const at = pressedAt(stateObj);
    return { ...common, sub: at ? t(hass, 'entity.last', { time: clockText(hass, at, clock) }) : t(hass, 'entity.never'), value: null };
  }

  return { ...common, sub: domainLabel(hass, domain), value: word };
}
