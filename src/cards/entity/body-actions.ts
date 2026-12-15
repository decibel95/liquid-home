import { GestureController, handleAction, hasAction, resolveAction, type ActionConfig, type ActionKey, type ActionKeys, type HomeAssistant } from '@decibel95/liquid-core';
import type { LookConfig } from '../../config';
import { actionHost, moreInfo } from '../tile/host';

/**
 * The tap, hold and double tap of the body of a tile frame (person and entity cards): the core gesture engine and
 * handleAction(), as the badge. Tap defaults to HA's more-info (never a toggle), hold and double tap to none. The
 * domains of these cards have no Liquid sheet, so a `sheet` action is more-info too.
 */

/** The action of `key`: the configured one, else more-info for the tap and none for the others. */
export const bodyAction = (cfg: object, key: ActionKey): ActionConfig => resolveAction(cfg as ActionKeys, key, { tap_action: { action: 'more-info' } });

/** Bind the body element (null unbinds): a plain click is the tap; a hold or double tap action turns the gesture engine on. */
export function bindBody(gestures: GestureController, el: HTMLElement | null, cfg: object, run: (key: ActionKey, el: HTMLElement) => void): void {
  gestures.bind(
    el,
    el
      ? {
          hasHold: hasAction(bodyAction(cfg, 'hold_action')),
          hasDoubleTap: hasAction(bodyAction(cfg, 'double_tap_action')),
          onTap: () => run('tap_action', el),
          onHold: () => run('hold_action', el),
          onDoubleTap: () => run('double_tap_action', el),
        }
      : { onTap: () => undefined },
  );
}

/** Run the action of `key` for `entity` from `el`. */
export async function runBodyAction(owner: HTMLElement, hass: HomeAssistant, entity: string, look: LookConfig, cfg: object, key: ActionKey, el: HTMLElement): Promise<void> {
  const host = actionHost(owner, () => moreInfo(owner, entity), look);
  await handleAction(el, hass, entity, bodyAction(cfg, key), host);
}
