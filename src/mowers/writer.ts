import type { ServiceHass } from '../vacuums/writer';

/** The `lawn_mower` service of each button (P7-CON-4): Start mowing, Pause and Dock. There is no stop service. */
export const MOWER_SERVICE = { start: 'start_mowing', pause: 'pause', dock: 'dock' } as const;

/** Call a button's service on one lawn mower. True when HA accepted the call, false when it failed (nothing is thrown). */
export async function sendMower(hass: ServiceHass, entityId: string, action: keyof typeof MOWER_SERVICE): Promise<boolean> {
  try {
    await hass.callService('lawn_mower', MOWER_SERVICE[action], { entity_id: entityId });
    return true;
  } catch {
    return false;
  }
}
