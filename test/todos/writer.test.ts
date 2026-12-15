import { describe, expect, it, vi } from 'vitest';
import { addItem, clearCompleted, cleanSummary, removeItem, setCompleted, SUBSCRIBE_TYPE, subscribeItems } from '../../src/todos/writer';

const fake = () => {
  const callService = vi.fn(async () => undefined);
  return { callService, hass: { callService } as never };
};
const LIST = 'todo.shopping_list';

describe('cleanSummary', () => {
  it('trims', () => {
    expect(cleanSummary('  Milk \n')).toBe('Milk');
    expect(cleanSummary('   ')).toBe('');
  });
});

describe('addItem', () => {
  it('calls todo.add_item with the trimmed item', async () => {
    const { callService, hass } = fake();
    expect(await addItem(hass, LIST, '  Milk ')).toBe(true);
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith('todo', 'add_item', { entity_id: LIST, item: 'Milk' });
  });
  it('adds due_date only when given', async () => {
    const { callService, hass } = fake();
    await addItem(hass, LIST, 'Bread', '2026-12-16');
    expect(callService).toHaveBeenCalledWith('todo', 'add_item', { entity_id: LIST, item: 'Bread', due_date: '2026-12-16' });
    await addItem(hass, LIST, 'Jam', '');
    expect(callService).toHaveBeenLastCalledWith('todo', 'add_item', { entity_id: LIST, item: 'Jam' });
  });
  it('calls nothing for an empty summary', async () => {
    const { callService, hass } = fake();
    expect(await addItem(hass, LIST, '   ')).toBe(false);
    expect(await addItem(hass, LIST, '')).toBe(false);
    expect(callService).not.toHaveBeenCalled();
  });
  it('passes a rejection on', async () => {
    const callService = vi.fn(async () => {
      throw new Error('no');
    });
    await expect(addItem({ callService } as never, LIST, 'x')).rejects.toThrow('no');
  });
});

describe('setCompleted', () => {
  it('checks with status completed', async () => {
    const { callService, hass } = fake();
    await setCompleted(hass, LIST, 'uid-1', true);
    expect(callService).toHaveBeenCalledWith('todo', 'update_item', { entity_id: LIST, item: 'uid-1', status: 'completed' });
  });
  it('unchecks with status needs_action', async () => {
    const { callService, hass } = fake();
    await setCompleted(hass, LIST, 'uid-2', false);
    expect(callService).toHaveBeenCalledWith('todo', 'update_item', { entity_id: LIST, item: 'uid-2', status: 'needs_action' });
  });
});

describe('removeItem and clearCompleted', () => {
  it('removes by uid', async () => {
    const { callService, hass } = fake();
    await removeItem(hass, LIST, 'uid-3');
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith('todo', 'remove_item', { entity_id: LIST, item: 'uid-3' });
  });
  it('clears the completed items of the list', async () => {
    const { callService, hass } = fake();
    await clearCompleted(hass, LIST);
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith('todo', 'remove_completed_items', { entity_id: LIST });
  });
});

describe('subscribeItems', () => {
  it('subscribes with the todo/item/subscribe message and gives back the unsubscribe', async () => {
    const unsub = vi.fn();
    const subscribeMessage = vi.fn(async () => unsub);
    const onMessage = vi.fn();
    const got = await subscribeItems({ connection: { subscribeMessage } }, LIST, onMessage);
    expect(SUBSCRIBE_TYPE).toBe('todo/item/subscribe');
    expect(subscribeMessage).toHaveBeenCalledWith(onMessage, { type: 'todo/item/subscribe', entity_id: LIST });
    expect(got).toBe(unsub);
  });
});
