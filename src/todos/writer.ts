/**
 * The to-do card writer: every service call and websocket message of the card, with its payload. The services act on
 * the list through `entity_id` in the service data; an item is addressed by its uid.
 */
import type { HomeAssistant } from '@decibel95/liquid-core';

type Caller = Pick<HomeAssistant, 'callService'>;

/** The websocket message that streams the items of a list entity. */
export const SUBSCRIBE_TYPE = 'todo/item/subscribe';

/** The summary as it is sent: trimmed; '' means there is nothing to add. */
export const cleanSummary = (text: string): string => text.trim();

/** `todo.add_item`: a new open item. Returns false (and calls nothing) for an empty summary. */
export async function addItem(hass: Caller, entityId: string, summary: string, dueDate?: string): Promise<boolean> {
  const item = cleanSummary(summary);
  if (!item) return false;
  await hass.callService('todo', 'add_item', { entity_id: entityId, item, ...(dueDate ? { due_date: dueDate } : {}) });
  return true;
}

/** `todo.update_item`: check (`completed`) or uncheck (`needs_action`) the item with this uid. */
export async function setCompleted(hass: Caller, entityId: string, uid: string, completed: boolean): Promise<void> {
  await hass.callService('todo', 'update_item', { entity_id: entityId, item: uid, status: completed ? 'completed' : 'needs_action' });
}

/** `todo.remove_item`: remove the item with this uid. */
export async function removeItem(hass: Caller, entityId: string, uid: string): Promise<void> {
  await hass.callService('todo', 'remove_item', { entity_id: entityId, item: uid });
}

/** `todo.remove_completed_items`: clear every completed item of the list. */
export async function clearCompleted(hass: Caller, entityId: string): Promise<void> {
  await hass.callService('todo', 'remove_completed_items', { entity_id: entityId });
}

type Subscriber = { connection: { subscribeMessage: (cb: (message: unknown) => void, message: Record<string, unknown>) => Promise<() => void> } };

/**
 * Subscribe to the items of a list entity (`todo/item/subscribe`). `onMessage` gets each message as HA sends it.
 * Resolves with the unsubscribe function.
 */
export function subscribeItems(hass: Subscriber, entityId: string, onMessage: (message: unknown) => void): Promise<() => void> {
  return hass.connection.subscribeMessage(onMessage, { type: SUBSCRIBE_TYPE, entity_id: entityId });
}
