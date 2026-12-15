import type { RobotAction } from './model';

/** The slice of hass the writers call. */
export interface ServiceHass {
  callService(domain: string, service: string, data?: Record<string, unknown>): Promise<unknown> | void;
}

/** The `vacuum` service of each button (P7-CON-4): Start, Pause, Stop and Return to dock. */
export const VACUUM_SERVICE: Readonly<Record<RobotAction, string>> = { start: 'start', pause: 'pause', stop: 'stop', dock: 'return_to_base' };

/** Call a button's service on one vacuum. True when HA accepted the call, false when it failed (nothing is thrown). */
export async function sendVacuum(hass: ServiceHass, entityId: string, action: RobotAction): Promise<boolean> {
  try {
    await hass.callService('vacuum', VACUUM_SERVICE[action], { entity_id: entityId });
    return true;
  } catch {
    return false;
  }
}

/** `vacuum.set_fan_speed` with one of the entity's `fan_speed_list` values, sent as listed. True when HA accepted it. */
export async function sendFanSpeed(hass: ServiceHass, entityId: string, speed: string): Promise<boolean> {
  try {
    await hass.callService('vacuum', 'set_fan_speed', { entity_id: entityId, fan_speed: speed });
    return true;
  } catch {
    return false;
  }
}
