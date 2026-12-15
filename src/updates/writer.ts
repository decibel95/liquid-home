import type { HomeAssistant } from '@decibel95/liquid-core';

/** One service call of the update domain. */
export interface UpdateCall {
  domain: 'update';
  service: 'install' | 'skip';
  data: Record<string, unknown>;
}

/** `update.install`. `backup` goes out only when given: the card passes it only for entities that support backups. */
export function installCall(entityId: string, backup?: boolean): UpdateCall {
  const data: Record<string, unknown> = { entity_id: entityId };
  if (backup !== undefined) data.backup = backup;
  return { domain: 'update', service: 'install', data };
}

/** `update.skip`. */
export const skipCall = (entityId: string): UpdateCall => ({ domain: 'update', service: 'skip', data: { entity_id: entityId } });

/** The websocket message that reads the release notes of an entity. */
export const releaseNotesMessage = (entityId: string): { type: 'update/release_notes'; entity_id: string } => ({ type: 'update/release_notes', entity_id: entityId });

/** Send a call through HA; resolves when HA has accepted it, rejects with HA's error. */
export async function sendUpdate(hass: Pick<HomeAssistant, 'callService'>, call: UpdateCall): Promise<void> {
  await hass.callService(call.domain, call.service, call.data);
}

/**
 * The release notes text of an entity (`update/release_notes`), or null when there is none or the answer is not text.
 * Rejects when the websocket call fails or HA has no such command.
 */
export async function fetchReleaseNotes(hass: Pick<HomeAssistant, 'callWS'>, entityId: string): Promise<string | null> {
  if (typeof hass.callWS !== 'function') return null;
  const notes = await hass.callWS<unknown>(releaseNotesMessage(entityId));
  return typeof notes === 'string' && notes.trim() !== '' ? notes : null;
}
