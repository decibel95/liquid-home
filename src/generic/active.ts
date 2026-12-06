/**
 * HA's `stateActive` (frontend `src/common/entity/state_active.ts`), ported for the generic badge (plan 2.3.1, D-15,
 * OD-2). Source: frontend 20261028.6, the one the test HA (core 2026.11.2) runs, file `state_active.ts` lines 6 to 59;
 * `TIMESTAMP_STATE_DOMAINS` from `src/common/const.ts` lines 121 to 136 (V0b (h), `lh07-exec/v0b-report.md`).
 *
 * Differences from the older frontend 20250109.2 (kept in the port, the running frontend wins):
 * - the unavailable and unknown exemption covers every timestamp domain, not only button, event, input_button and
 *   scene (`:10-12` against `:9-11`);
 * - lawn_mower is inactive on docked, paused and idle, so `returning` and `mowing` are active (`:38-39`; 20250109.2
 *   had "active only on mowing and error");
 * - camera is active on streaming and recording (`:54-55`; 20250109.2 had streaming only).
 * `timer_list` (active unless "0") exists only in frontend 20261125.5 (`:54-56`) and is not in the running frontend;
 * it is added here because it is forward compatible and harmless for a domain that does not exist on 2026.11.2.
 *
 * The lines for domains with their own badge mapping (alarm_control_panel, cover, lock, media_player, person, vacuum)
 * are ported too, so the function is HA's whole function; the generic badge never calls it for them.
 */

/** Domains whose state is a timestamp: active unless `unavailable`, so `unknown` ("never happened") counts as active. */
export const TIMESTAMP_STATE_DOMAINS: ReadonlySet<string> = new Set([
  'ai_task',
  'button',
  'conversation',
  'event',
  'image',
  'infrared',
  'input_button',
  'notify',
  'radio_frequency',
  'scene',
  'stt',
  'tag',
  'tts',
  'wake_word',
  'datetime',
]);

/** Whether `state` is an active state of `domain` in HA's sense. */
export function genericActive(domain: string, state: string): boolean {
  if (TIMESTAMP_STATE_DOMAINS.has(domain)) return state !== 'unavailable';
  if (state === 'unavailable' || state === 'unknown') return false;
  // `off` is inactive for most domains; an alert's `off` means acknowledged but still active, its inactive word is `idle`.
  if (state === 'off' && domain !== 'alert') return false;
  switch (domain) {
    case 'alarm_control_panel':
      return state !== 'disarmed';
    case 'alert':
      return state !== 'idle';
    case 'cover':
      return state !== 'closed';
    case 'device_tracker':
    case 'person':
      return state !== 'not_home';
    case 'lawn_mower':
      return !['docked', 'paused', 'idle'].includes(state);
    case 'lock':
      return state !== 'locked';
    case 'media_player':
      return state !== 'standby';
    case 'vacuum':
      return !['idle', 'docked', 'paused'].includes(state);
    case 'valve':
      return state !== 'closed';
    case 'plant':
      return state === 'problem';
    case 'group':
      return ['on', 'home', 'open', 'locked', 'problem'].includes(state);
    case 'timer':
      return state === 'active';
    case 'timer_list':
      return state !== '0';
    case 'camera':
      return ['streaming', 'recording'].includes(state);
  }
  return true;
}
