import type { HomeAssistant } from '@decibel95/liquid-core';
import { TOGGLE_ENTITY_DOMAINS } from './entity';
import { domainOfId } from './index';

/**
 * The generic entity card writer (1.0, P7-TOK-4): every service call of the card as data (domain, service, data,
 * target), and the one function that sends it. The calls are what the prototype's call log shows: `button.press`,
 * `input_button.press`, `script.turn_on`, `scene.turn_on`, `timer.pause`, `timer.start`, `timer.cancel`,
 * `counter.decrement`, `counter.increment` and `<domain>.turn_on` or `<domain>.turn_off`.
 */

/** One service call: the entity is the target, the data stays empty. */
export interface EntityCall {
  domain: string;
  service: string;
  data: Record<string, never>;
  target: { entity_id: string };
}

const call = (entityId: string, domain: string, service: string): EntityCall => ({ domain, service, data: {}, target: { entity_id: entityId } });

/** The service a press chip calls per domain. */
const PRESS_SERVICE: Readonly<Record<string, string>> = { button: 'press', input_button: 'press', script: 'turn_on', scene: 'turn_on' };

/** The switch: turns the entity off when it is on, else on, in the entity's own domain. Undefined for a domain that is no switch. */
export function toggleCall(entityId: string, on: boolean): EntityCall | undefined {
  const domain = domainOfId(entityId);
  return TOGGLE_ENTITY_DOMAINS.includes(domain) ? call(entityId, domain, on ? 'turn_off' : 'turn_on') : undefined;
}

/** The press chip: `button.press`, `input_button.press`, `script.turn_on` or `scene.turn_on`. Undefined for any other domain. */
export function pressCall(entityId: string): EntityCall | undefined {
  const domain = domainOfId(entityId);
  const service = PRESS_SERVICE[domain];
  return service ? call(entityId, domain, service) : undefined;
}

/** The timer buttons: pause, resume (`timer.start` on a paused timer continues it) and cancel. */
export type TimerAction = 'pause' | 'resume' | 'cancel';
const TIMER_SERVICE: Readonly<Record<TimerAction, string>> = { pause: 'pause', resume: 'start', cancel: 'cancel' };

export const timerCall = (entityId: string, action: TimerAction): EntityCall => call(entityId, 'timer', TIMER_SERVICE[action]);

/** The counter buttons: one step down or up. */
export type CounterAction = 'decrement' | 'increment';

export const counterCall = (entityId: string, action: CounterAction): EntityCall => call(entityId, 'counter', action);

/**
 * Sends a call. Resolves true when Home Assistant accepted it and false when it refused or the call threw; the error
 * text is never read (no service data or error text reaches the card). `haptic` is not fired here.
 */
export async function sendCall(hass: Pick<HomeAssistant, 'callService'>, c: EntityCall): Promise<boolean> {
  try {
    await hass.callService(c.domain, c.service, c.data, c.target);
    return true;
  } catch {
    return false;
  }
}
