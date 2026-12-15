// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import '../../../src/cards/todo';
import { defaultConfig, isTodoEntity, normalizeConfig, pruneConfig } from '../../../src/cards/todo/config';
import { FAILED_MS, type LiquidHomeTodoCard } from '../../../src/cards/todo/card';
import { todoCardStyles } from '../../../src/cards/todo/styles';
import { TODO_FEATURE, type TodoItem } from '../../../src/todos/model';
import { ALL_FEATURES, todoEntity } from './fixtures';

const ID = 'todo.shopping_list';

type Call = { domain: string; service: string; data: Record<string, unknown> };

/** A fake HA: states, the `todo/item/subscribe` subscription (push messages by hand) and recorded service calls. */
function fakeHa(states: HassEntity[], opts: { failCalls?: boolean } = {}) {
  const calls: Call[] = [];
  const subs: { message: Record<string, unknown>; cb: (m: unknown) => void; unsub: ReturnType<typeof vi.fn> }[] = [];
  const hass = {
    states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
    language: 'en',
    locale: { language: 'en' },
    themes: { darkMode: true },
    connection: {
      subscribeMessage: vi.fn(async (cb: (m: unknown) => void, message: Record<string, unknown>) => {
        const unsub = vi.fn();
        subs.push({ message, cb, unsub });
        return unsub;
      }),
    },
    callService: vi.fn(async (domain: string, service: string, data: Record<string, unknown>) => {
      calls.push({ domain, service, data });
      if (opts.failCalls) throw new Error('nope');
    }),
  } as unknown as HomeAssistant;
  return { hass, calls, subs, push: (i = 0, items: Partial<TodoItem>[] = []) => subs[i].cb({ items }) };
}

const flush = async (el: LiquidHomeTodoCard) => {
  await Promise.resolve();
  await el.updateComplete;
};

async function mount(config: Record<string, unknown>, hass: HomeAssistant): Promise<LiquidHomeTodoCard> {
  const el = document.createElement(TAGS.todo) as LiquidHomeTodoCard;
  el.setConfig({ type: CARD_TYPES.todo, entity: ID, ...config });
  el.hass = hass;
  document.body.append(el);
  await flush(el);
  return el;
}
const root = (el: HTMLElement) => el.shadowRoot!;
afterEach(() => document.body.replaceChildren());

const ITEMS: Partial<TodoItem>[] = [
  { uid: 'u1', summary: 'Milk', status: 'needs_action', due: '2000-01-01' },
  { uid: 'u2', summary: 'Eggs', status: 'needs_action' },
  { uid: 'u3', summary: 'Coffee', status: 'completed' },
];

describe('todo config', () => {
  it('has the documented defaults and the version stamp', () => {
    expect(defaultConfig).toMatchObject({ type: CARD_TYPES.todo, entity: '', completed: 'collapsed', show_add: true, show_due: true, config_version: 1 });
    expect(migrateConfig({ type: CARD_TYPES.todo }).config_version).toBe(1);
  });
  it('takes todo entities only', () => {
    expect(isTodoEntity(ID)).toBe(true);
    expect(isTodoEntity('light.a')).toBe(false);
    expect(isTodoEntity(2)).toBe(false);
  });
  it('fills defaults and normalises bad values', () => {
    expect(normalizeConfig({ entity: ID })).toMatchObject({ completed: 'collapsed', show_add: true, show_due: true });
    expect(normalizeConfig({ entity: ID, completed: 'hidden', show_add: false, show_due: false })).toMatchObject({ completed: 'hidden', show_add: false, show_due: false });
    expect(normalizeConfig({ entity: ID, completed: 'inline', show_add: 'no', show_due: 0 })).toMatchObject({ completed: 'collapsed', show_add: true, show_due: true });
    expect(normalizeConfig({ entity: 'sensor.a' }).entity).toBe('');
  });
  it('prunes defaults and keeps what differs', () => {
    expect(pruneConfig(normalizeConfig({ entity: ID }))).toEqual({ type: CARD_TYPES.todo, entity: ID, config_version: 1 });
    expect(pruneConfig(normalizeConfig({ entity: ID, name: 'Groceries', completed: 'hidden', show_add: false, show_due: false }))).toEqual({
      type: CARD_TYPES.todo,
      entity: ID,
      name: 'Groceries',
      completed: 'hidden',
      show_add: false,
      show_due: false,
      config_version: 1,
    });
  });
  it('checks the entity in setConfig and offers a stub', () => {
    const card = document.createElement(TAGS.todo) as LiquidHomeTodoCard;
    expect(() => card.setConfig({ entity: 'light.a' })).toThrow();
    const ctor = customElements.get(TAGS.todo) as unknown as { getStubConfig(h?: HomeAssistant): Record<string, unknown> };
    expect(ctor.getStubConfig(fakeHa([todoEntity(ID)]).hass)).toEqual({ type: CARD_TYPES.todo, entity: ID, config_version: 1 });
    expect(ctor.getStubConfig(undefined).entity).toBe('todo.example');
  });
});

describe('todo subscription', () => {
  it('subscribes to todo/item/subscribe for the entity once, and shows the pushed items', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    expect(ha.subs.length).toBe(1);
    expect(ha.subs[0].message).toEqual({ type: 'todo/item/subscribe', entity_id: ID });
    ha.push(0, ITEMS);
    await el.updateComplete;
    expect(root(el).querySelectorAll('.mpanel')[0].querySelectorAll('.row').length).toBe(2);
    // A new hass object does not subscribe again.
    el.hass = { ...ha.hass } as HomeAssistant;
    await flush(el);
    expect(ha.subs.length).toBe(1);
  });

  it('updates when HA pushes a new list', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    ha.push(0, [{ uid: 'u9', summary: 'Tea', status: 'needs_action' }]);
    await el.updateComplete;
    const names = [...root(el).querySelectorAll('.mpanel')[0].querySelectorAll('.ml')].map((n) => n.textContent);
    expect(names).toEqual(['Tea']);
  });

  it('unsubscribes when the card leaves the page and subscribes again on return', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    el.remove();
    expect(ha.subs[0].unsub).toHaveBeenCalledTimes(1);
    document.body.append(el);
    await flush(el);
    expect(ha.subs.length).toBe(2);
    expect(ha.subs[1].unsub).not.toHaveBeenCalled();
  });

  it('unsubscribes and subscribes to the new entity when the entity changes', async () => {
    const other = 'todo.chores';
    const ha = fakeHa([todoEntity(ID), todoEntity(other, { name: 'Chores' })]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    el.setConfig({ type: CARD_TYPES.todo, entity: other });
    await flush(el);
    expect(ha.subs[0].unsub).toHaveBeenCalledTimes(1);
    expect(ha.subs.length).toBe(2);
    expect(ha.subs[1].message).toEqual({ type: 'todo/item/subscribe', entity_id: other });
    // The old list is gone until the new one arrives, and a late message of the old subscription is ignored.
    expect(root(el).querySelectorAll('.mpanel')[0].textContent).not.toContain('Milk');
    ha.subs[0].cb({ items: ITEMS });
    await el.updateComplete;
    expect(root(el).querySelectorAll('.mpanel')[0].textContent).not.toContain('Milk');
    ha.push(1, [{ uid: 'c1', summary: 'Dishes' }]);
    await el.updateComplete;
    expect(root(el).querySelectorAll('.mpanel')[0].textContent).toContain('Dishes');
  });

  it('closes a subscription that resolves after the card left', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = document.createElement(TAGS.todo) as LiquidHomeTodoCard;
    el.setConfig({ type: CARD_TYPES.todo, entity: ID });
    el.hass = ha.hass;
    document.body.append(el);
    el.remove();
    await Promise.resolve();
    await Promise.resolve();
    for (const s of ha.subs) expect(s.unsub).toHaveBeenCalled();
  });

  it('does not subscribe without a connection', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, { ...ha.hass, connection: undefined } as unknown as HomeAssistant);
    expect(ha.subs.length).toBe(0);
    expect(root(el).querySelector('section')).not.toBeNull();
  });
});

describe('todo card before the first message', () => {
  it('shows no count, no Nothing to do and no All done until the subscription answers', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    expect(root(el).querySelector('header .sub')!.textContent).toBe('');
    expect(root(el).textContent).not.toContain('Nothing to do');
    expect(root(el).textContent).not.toContain('All done');
    expect(root(el).querySelector('.mpanel')!.getAttribute('aria-busy')).toBe('true');
    ha.push(0, []);
    await el.updateComplete;
    expect(root(el).querySelector('header .sub')!.textContent).toBe('Nothing to do');
    expect(root(el).querySelector('.row.empty')!.textContent).toContain('All done');
  });

  it('is not loaded again after an entity change until the new list answers', async () => {
    const other = 'todo.chores';
    const ha = fakeHa([todoEntity(ID), todoEntity(other)]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    el.setConfig({ type: CARD_TYPES.todo, entity: other });
    await flush(el);
    expect(root(el).querySelector('header .sub')!.textContent).toBe('');
  });
});

describe('todo subscription failure', () => {
  it('shows the failed strip, retries once on the next hass update and then stops', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const sub = ha.hass.connection!.subscribeMessage as unknown as ReturnType<typeof vi.fn>;
    sub.mockImplementation(async () => {
      throw new Error('no');
    });
    const el = await mount({}, ha.hass);
    await flush(el);
    expect(sub).toHaveBeenCalledTimes(1);
    expect(root(el).querySelector('.alert')!.textContent).toBe('Command failed');
    expect(root(el).querySelector('header .sub')!.textContent).toBe('');
    el.hass = { ...ha.hass } as HomeAssistant;
    await flush(el);
    await flush(el);
    expect(sub).toHaveBeenCalledTimes(2);
    el.hass = { ...ha.hass } as HomeAssistant;
    await flush(el);
    el.hass = { ...ha.hass } as HomeAssistant;
    await flush(el);
    expect(sub).toHaveBeenCalledTimes(2);
    expect(root(el).querySelector('.alert')).not.toBeNull();
  });

  it('clears the strip when the retry works', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const sub = ha.hass.connection!.subscribeMessage as unknown as ReturnType<typeof vi.fn>;
    const ok = sub.getMockImplementation()!;
    sub.mockImplementationOnce(async () => {
      throw new Error('no');
    });
    const el = await mount({}, ha.hass);
    await flush(el);
    expect(root(el).querySelector('.alert')).not.toBeNull();
    sub.mockImplementation(ok);
    el.hass = { ...ha.hass } as HomeAssistant;
    await flush(el);
    await flush(el);
    ha.push(0, ITEMS);
    await el.updateComplete;
    expect(root(el).querySelector('.alert')).toBeNull();
    expect(root(el).querySelector('header .sub')!.textContent).toBe('2 to do');
  });
});

describe('todo card render', () => {
  it('draws one glass section with the listTodo header, the name and the open count', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    expect(root(el).querySelectorAll('section.lc.rim').length).toBe(1);
    expect(root(el).querySelector('ha-card')).toBeNull();
    expect(root(el).querySelector('h2')!.textContent).toBe('Shopping List');
    expect(root(el).querySelector('header .sub')!.textContent).toBe('2 to do');
    const icon = root(el).querySelector('header .hicon svg')!;
    expect(icon.getAttribute('width')).toBe('24');
    expect(icon.getAttribute('stroke-width')).toBe('1.9');
    expect(icon.querySelector('path')!.getAttribute('d')).toContain('M4 5h4a1 1 0 0 1 1 1v4');
  });

  it('says Nothing to do and All done for an empty list; the name option wins', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({ name: 'Groceries' }, ha.hass);
    ha.push(0, []);
    await el.updateComplete;
    expect(root(el).querySelector('h2')!.textContent).toBe('Groceries');
    expect(root(el).querySelector('header .sub')!.textContent).toBe('Nothing to do');
    expect(root(el).querySelector('.row.empty')!.textContent).toContain('All done');
  });

  it('draws a row per open item with a check, a summary and a remove cross', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    const first = root(el).querySelectorAll('.mpanel')[0].querySelectorAll('.row')[0];
    expect(first.querySelector('.ml')!.textContent).toBe('Milk');
    const check = first.querySelector('button.tck')!;
    expect(check.getAttribute('role')).toBe('checkbox');
    expect(check.getAttribute('aria-checked')).toBe('false');
    expect(check.getAttribute('aria-label')).toBe('Mark done: Milk');
    const rm = first.querySelector('button.rmv')!;
    expect(rm.getAttribute('aria-label')).toBe('Remove Milk');
    expect(rm.querySelector('path')!.getAttribute('d')).toBe('M6 6l12 12 M18 6L6 18');
  });

  it('checks an item with todo.update_item completed, by uid', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    (root(el).querySelectorAll('button.tck')[1] as HTMLButtonElement).click();
    await flush(el);
    expect(ha.calls).toEqual([{ domain: 'todo', service: 'update_item', data: { entity_id: ID, item: 'u2', status: 'completed' } }]);
  });

  it('clears the Command failed strip after 5 seconds', async () => {
    vi.useFakeTimers();
    try {
      const ha = fakeHa([todoEntity(ID)], { failCalls: true });
      const el = await mount({}, ha.hass);
      ha.push(0, ITEMS);
      await el.updateComplete;
      (root(el).querySelector('button.tck') as HTMLButtonElement).click();
      await vi.advanceTimersByTimeAsync(0);
      await el.updateComplete;
      expect(root(el).querySelector('.alert')).not.toBeNull();
      await vi.advanceTimersByTimeAsync(FAILED_MS - 1);
      await el.updateComplete;
      expect(root(el).querySelector('.alert')).not.toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      await el.updateComplete;
      expect(root(el).querySelector('.alert')).toBeNull();
      expect(FAILED_MS).toBe(5000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives the check circle a 44 px target through ::after inset -10px (CSS)', () => {
    const css = todoCardStyles.cssText.replace(/\s+/g, ' ');
    expect(css).toMatch(/\.tck \{[^}]*position: relative[^}]*width: 24px; height: 24px/);
    expect(css).toMatch(/\.tck::after \{[^}]*inset: -10px/);
  });

  it('removes an item with todo.remove_item by uid from the cross', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    (root(el).querySelectorAll('button.rmv')[0] as HTMLButtonElement).click();
    await flush(el);
    expect(ha.calls).toEqual([{ domain: 'todo', service: 'remove_item', data: { entity_id: ID, item: 'u1' } }]);
  });

  it('shows the remove cross on hover or focus-within and always on touch (CSS)', () => {
    const css = todoCardStyles.cssText.replace(/\s+/g, ' ');
    expect(css).toMatch(/\.rmv \{[^}]*width: 44px; height: 44px[^}]*opacity: 0/);
    expect(css).toContain('.row:hover .rmv, .row:focus-within .rmv { opacity: 1; }');
    expect(css).toMatch(/@media \(hover: none\) \{ \.rmv \{ opacity: 1; \} \}/);
  });

  it('shows the due date: overdue in the warning class, today as a word, later as a date', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const ymd = (offset: number) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    };
    ha.push(0, [
      { uid: 'a', summary: 'Late', due: ymd(-3) },
      { uid: 'b', summary: 'Now', due: ymd(0) },
      { uid: 'c', summary: 'Soon', due: ymd(5) },
      { uid: 'd', summary: 'Never' },
    ]);
    await el.updateComplete;
    const dues = [...root(el).querySelectorAll('.mpanel')[0].querySelectorAll('.row')].map((r) => r.querySelector('.mg'));
    expect(dues[0]!.className).toContain('overdue');
    expect(dues[0]!.textContent).toMatch(/^Overdue, /);
    expect(dues[1]!.textContent).toBe('Due today');
    expect(dues[1]!.className).not.toContain('overdue');
    expect(dues[2]!.textContent).not.toMatch(/Overdue|today/);
    expect(dues[2]!.textContent!.length).toBeGreaterThan(3);
    expect(dues[3]).toBeNull();
    // Open items sort by due date: the overdue one first, the undated last.
    const order = [...root(el).querySelectorAll('.mpanel')[0].querySelectorAll('.ml')].map((n) => n.textContent);
    expect(order).toEqual(['Late', 'Now', 'Soon', 'Never']);
  });

  it('hides due dates with show_due false and keeps the list order', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({ show_due: false }, ha.hass);
    ha.push(0, [
      { uid: 'a', summary: 'Undated' },
      { uid: 'b', summary: 'Dated', due: '2000-01-01' },
    ]);
    await el.updateComplete;
    expect(root(el).querySelector('.mg')).toBeNull();
    expect([...root(el).querySelectorAll('.ml')].map((n) => n.textContent)).toEqual(['Undated', 'Dated']);
  });

  it('is collapsed by default with a count, opens on tap and unchecks a completed item', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    const head = root(el).querySelector('button.exp') as HTMLButtonElement;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(head.textContent).toContain('Completed');
    expect(head.querySelector('.k')!.textContent).toBe('1');
    expect(root(el).querySelectorAll('.row.done').length).toBe(0);
    head.click();
    await el.updateComplete;
    expect(head.getAttribute('aria-expanded')).toBe('true');
    const done = root(el).querySelector('.row.done')!;
    expect(done.querySelector('.ml')!.textContent).toBe('Coffee');
    expect(done.querySelector('.mg')).toBeNull();
    const check = done.querySelector('button.tck') as HTMLButtonElement;
    expect(check.getAttribute('aria-checked')).toBe('true');
    expect(check.getAttribute('aria-label')).toBe('Mark not done: Coffee');
    check.click();
    await flush(el);
    expect(ha.calls).toEqual([{ domain: 'todo', service: 'update_item', data: { entity_id: ID, item: 'u3', status: 'needs_action' } }]);
  });

  it('hides the Completed section with completed hidden', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({ completed: 'hidden' }, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    expect(root(el).querySelector('.exp')).toBeNull();
  });

  it('has no Completed section without completed items', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    ha.push(0, [ITEMS[1]]);
    await el.updateComplete;
    expect(root(el).querySelector('.exp')).toBeNull();
  });

  it('clears the completed items with todo.remove_completed_items', async () => {
    const ha = fakeHa([todoEntity(ID)]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    const clear = root(el).querySelector('button.clr') as HTMLButtonElement;
    expect(clear.textContent).toBe('Clear completed');
    clear.click();
    await flush(el);
    expect(ha.calls).toEqual([{ domain: 'todo', service: 'remove_completed_items', data: { entity_id: ID } }]);
  });

  it('shows the Command failed strip when a call is rejected, and removes it after a good one', async () => {
    const ha = fakeHa([todoEntity(ID)], { failCalls: true });
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    (root(el).querySelector('button.tck') as HTMLButtonElement).click();
    await flush(el);
    await flush(el);
    expect(root(el).querySelector('.alert')!.textContent).toBe('Command failed');
    (ha.hass.callService as ReturnType<typeof vi.fn>).mockImplementation(async () => undefined);
    (root(el).querySelector('button.tck') as HTMLButtonElement).click();
    await flush(el);
    await flush(el);
    expect(root(el).querySelector('.alert')).toBeNull();
  });
});

describe('todo add field', () => {
  const open = async (config: Record<string, unknown> = {}, features = ALL_FEATURES) => {
    const ha = fakeHa([todoEntity(ID, { features })]);
    const el = await mount(config, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    return { ha, el };
  };
  const input = (el: HTMLElement) => root(el).querySelector('.add input') as HTMLInputElement;

  it('is closed until the plus button opens it, which also focuses it', async () => {
    const { el } = await open();
    expect(input(el)).toBeNull();
    const plus = root(el).querySelector('header button.plus') as HTMLButtonElement;
    expect(plus.getAttribute('aria-label')).toBe('Add item');
    expect(plus.getAttribute('aria-expanded')).toBe('false');
    plus.click();
    await el.updateComplete;
    expect(plus.getAttribute('aria-expanded')).toBe('true');
    expect(input(el)).not.toBeNull();
    expect(input(el).getAttribute('placeholder')).toBe('Add an item');
    expect(input(el).getAttribute('aria-label')).toBe('Add an item');
    expect(root(el).activeElement).toBe(input(el));
    plus.click();
    await el.updateComplete;
    expect(input(el)).toBeNull();
  });

  it('adds with Enter through todo.add_item, empties the field and keeps it open', async () => {
    const { ha, el } = await open();
    (root(el).querySelector('button.plus') as HTMLButtonElement).click();
    await el.updateComplete;
    input(el).value = '  Butter ';
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flush(el);
    expect(ha.calls).toEqual([{ domain: 'todo', service: 'add_item', data: { entity_id: ID, item: 'Butter' } }]);
    expect(input(el).value).toBe('');
    expect(root(el).activeElement).toBe(input(el));
  });

  it('adds with the add button too', async () => {
    const { ha, el } = await open();
    (root(el).querySelector('button.plus') as HTMLButtonElement).click();
    await el.updateComplete;
    input(el).value = 'Jam';
    (root(el).querySelector('.add button') as HTMLButtonElement).click();
    await flush(el);
    expect(ha.calls.map((c) => c.data.item)).toEqual(['Jam']);
  });

  it('adds nothing for an empty or blank field', async () => {
    const { ha, el } = await open();
    (root(el).querySelector('button.plus') as HTMLButtonElement).click();
    await el.updateComplete;
    input(el).value = '   ';
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flush(el);
    expect(ha.calls).toEqual([]);
  });

  it('keeps the text when the call fails', async () => {
    const ha = fakeHa([todoEntity(ID)], { failCalls: true });
    const el = await mount({}, ha.hass);
    (root(el).querySelector('button.plus') as HTMLButtonElement).click();
    await el.updateComplete;
    input(el).value = 'Salt';
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flush(el);
    await flush(el);
    expect(input(el).value).toBe('Salt');
  });

  it('does not add on the Enter that confirms an IME composition', async () => {
    const { ha, el } = await open();
    (root(el).querySelector('button.plus') as HTMLButtonElement).click();
    await el.updateComplete;
    input(el).value = 'にほん';
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    await flush(el);
    expect(ha.calls).toEqual([]);
    expect(input(el).value).toBe('にほん');
  });

  it('closes with Escape', async () => {
    const { ha, el } = await open();
    (root(el).querySelector('button.plus') as HTMLButtonElement).click();
    await el.updateComplete;
    input(el).value = 'x';
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await el.updateComplete;
    expect(input(el)).toBeNull();
    expect(ha.calls).toEqual([]);
  });

  it('has no plus button with show_add false or a list that cannot add', async () => {
    expect(root((await open({ show_add: false })).el).querySelector('button.plus')).toBeNull();
    expect(root((await open({}, TODO_FEATURE.UPDATE | TODO_FEATURE.DELETE)).el).querySelector('button.plus')).toBeNull();
  });
});

describe('todo feature support', () => {
  it('hides the cross without DELETE and the clear button with it', async () => {
    const ha = fakeHa([todoEntity(ID, { features: TODO_FEATURE.CREATE | TODO_FEATURE.UPDATE })]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    expect(root(el).querySelector('button.rmv')).toBeNull();
    expect(root(el).querySelector('button.clr')).toBeNull();
    expect(root(el).querySelector('button.tck')).not.toBeNull();
  });

  it('shows the cross and the clear button with DELETE', async () => {
    const ha = fakeHa([todoEntity(ID, { features: TODO_FEATURE.DELETE })]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    expect(root(el).querySelectorAll('button.rmv').length).toBe(2);
    expect(root(el).querySelector('button.clr')).not.toBeNull();
  });

  it('disables the check circles without UPDATE', async () => {
    const ha = fakeHa([todoEntity(ID, { features: TODO_FEATURE.CREATE })]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    for (const b of root(el).querySelectorAll('button.tck')) expect((b as HTMLButtonElement).disabled).toBe(true);
    (root(el).querySelector('button.tck') as HTMLButtonElement).click();
    await flush(el);
    expect(ha.calls).toEqual([]);
  });

  it('shows no controls for a list without any feature', async () => {
    const ha = fakeHa([todoEntity(ID, { features: 0 })]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    expect(root(el).querySelector('button.plus')).toBeNull();
    expect(root(el).querySelector('button.rmv')).toBeNull();
    expect(root(el).querySelector('button.clr')).toBeNull();
  });
});

describe('todo unavailable and missing', () => {
  it('shows the unavailable row at reduced opacity with add disabled', async () => {
    const ha = fakeHa([todoEntity(ID, { state: 'unavailable' })]);
    const el = await mount({}, ha.hass);
    ha.push(0, ITEMS);
    await el.updateComplete;
    expect(root(el).querySelector('section')!.className).toContain('una');
    expect(root(el).querySelector('header .sub')!.textContent).toBe('Unavailable');
    expect((root(el).querySelector('button.plus') as HTMLButtonElement).disabled).toBe(true);
    expect(root(el).querySelector('.row.empty')!.textContent).toContain('List unavailable');
    expect(root(el).querySelector('button.tck')).toBeNull();
    expect(root(el).querySelector('.exp')).toBeNull();
  });

  it('shows the entity not found message', async () => {
    const ha = fakeHa([]);
    const el = await mount({}, ha.hass);
    expect(root(el).querySelector('section')!.textContent).toContain('Entity not found: todo.shopping_list');
  });
});
