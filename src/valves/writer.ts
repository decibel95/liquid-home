import type { HomeAssistant } from '@decibel95/liquid-core';

/** The services of the valve domain the card calls. */
export type ValveService = 'open_valve' | 'close_valve' | 'set_valve_position' | 'stop_valve';

/** One service call of the valve domain. */
export interface ValveCall {
  domain: 'valve';
  service: ValveService;
  data: Record<string, unknown>;
}

/** A position as a whole number from 0 to 100. */
export const wholePosition = (position: number): number => Math.min(100, Math.max(0, Math.round(position)));

/** The call for a service of the valve domain; `set_valve_position` carries the whole-number `position`. */
export function valveCall(service: ValveService, entityId: string, position?: number): ValveCall {
  const data: Record<string, unknown> = { entity_id: entityId };
  if (service === 'set_valve_position') data.position = wholePosition(position ?? 0);
  return { domain: 'valve', service, data };
}

/** Send a valve call through HA; resolves when HA has accepted it, rejects with HA's error. */
export async function sendValve(hass: Pick<HomeAssistant, 'callService'>, service: ValveService, entityId: string, position?: number): Promise<void> {
  const call = valveCall(service, entityId, position);
  await hass.callService(call.domain, call.service, call.data);
}
