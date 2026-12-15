import { describe, expect, it } from 'vitest';
import { completedItems, dueInfo, normalizeCompleted, openItems, parseItems, TODO_FEATURE, todoCounts, todoSupport, type TodoItem } from '../../src/todos/model';

/** Monday 15 December 2026, 10:30 local. */
const NOW = new Date(2026, 11, 15, 10, 30, 0);
const item = (uid: string, status: TodoItem['status'] = 'needs_action', due?: string): TodoItem => ({ uid, summary: uid, status, ...(due ? { due } : {}) });
const list = (features?: number) => ({ state: '2', attributes: features === undefined ? {} : { supported_features: features } });

describe('feature bits', () => {
  it('match HA TodoListEntityFeature', () => {
    expect(TODO_FEATURE).toEqual({ CREATE: 1, DELETE: 2, UPDATE: 4, MOVE: 8, SET_DUE_DATE: 16, SET_DUE_DATETIME: 32, SET_DESCRIPTION: 64 });
  });
});

describe('todoSupport', () => {
  it('reads each bit on its own', () => {
    expect(todoSupport(list(1))).toEqual({ add: true, remove: false, check: false, clearCompleted: false });
    expect(todoSupport(list(2))).toEqual({ add: false, remove: true, check: false, clearCompleted: true });
    expect(todoSupport(list(4))).toEqual({ add: false, remove: false, check: true, clearCompleted: false });
  });
  it('ignores the bits the card does not use', () => {
    expect(todoSupport(list(8 | 16 | 32 | 64))).toEqual({ add: false, remove: false, check: false, clearCompleted: false });
    expect(todoSupport(list(127))).toEqual({ add: true, remove: true, check: true, clearCompleted: true });
  });
  it('is all false without features or without the entity', () => {
    const none = { add: false, remove: false, check: false, clearCompleted: false };
    expect(todoSupport(list())).toEqual(none);
    expect(todoSupport(undefined)).toEqual(none);
    expect(todoSupport({ state: '1', attributes: { supported_features: '7' } })).toEqual(none);
  });
});

describe('normalizeCompleted', () => {
  it('keeps hidden, else collapsed', () => {
    expect(normalizeCompleted('hidden')).toBe('hidden');
    expect(normalizeCompleted('collapsed')).toBe('collapsed');
    expect(normalizeCompleted('inline')).toBe('collapsed');
    expect(normalizeCompleted(undefined)).toBe('collapsed');
  });
});

describe('parseItems', () => {
  it('reads uid, summary, status, due and description', () => {
    const got = parseItems({ items: [{ uid: 'a1', summary: 'Milk', status: 'needs_action', due: '2026-12-16', description: 'Semi skimmed' }] });
    expect(got).toEqual([{ uid: 'a1', summary: 'Milk', status: 'needs_action', due: '2026-12-16', description: 'Semi skimmed' }]);
  });
  it('maps a completed status and treats anything else as open', () => {
    const got = parseItems({ items: [{ uid: 'a', summary: 'A', status: 'completed' }, { uid: 'b', summary: 'B', status: 'weird' }, { uid: 'c', summary: 'C' }] });
    expect(got.map((i) => i.status)).toEqual(['completed', 'needs_action', 'needs_action']);
  });
  it('uses the summary as uid when the uid is missing or empty', () => {
    expect(parseItems({ items: [{ summary: 'Eggs' }, { uid: '', summary: 'Jam' }] }).map((i) => i.uid)).toEqual(['Eggs', 'Jam']);
  });
  it('leaves out an empty due and description', () => {
    const [i] = parseItems({ items: [{ uid: 'a', summary: 'A', due: '', description: '' }] });
    expect(i).toEqual({ uid: 'a', summary: 'A', status: 'needs_action' });
    expect('due' in i).toBe(false);
    expect('description' in i).toBe(false);
  });
  it('skips entries without a text summary and keeps the order of the rest', () => {
    const got = parseItems({ items: [null, 5, 'x', { uid: '1' }, { uid: '2', summary: '   ' }, { uid: '3', summary: 3 }, { uid: '4', summary: 'Four' }, { uid: '5', summary: 'Five' }] });
    expect(got.map((i) => i.uid)).toEqual(['4', '5']);
  });
  it('is empty for anything that is not a message with items', () => {
    expect(parseItems(undefined)).toEqual([]);
    expect(parseItems(null)).toEqual([]);
    expect(parseItems({})).toEqual([]);
    expect(parseItems({ items: 'no' })).toEqual([]);
    expect(parseItems([])).toEqual([]);
  });
});

describe('dueInfo with a date', () => {
  it('is none without a due or with an unreadable one', () => {
    expect(dueInfo(undefined, NOW)).toEqual({ kind: 'none', timed: false });
    expect(dueInfo('', NOW)).toEqual({ kind: 'none', timed: false });
    expect(dueInfo('soon', NOW)).toEqual({ kind: 'none', timed: false });
    expect(dueInfo('2026-02-30', NOW).kind).toBe('none');
    expect(dueInfo('2026-13-01', NOW).kind).toBe('none');
  });
  it('is today for the current day, even late in the day', () => {
    expect(dueInfo('2026-12-15', NOW).kind).toBe('today');
    expect(dueInfo('2026-12-15', new Date(2026, 11, 15, 23, 59, 59)).kind).toBe('today');
    expect(dueInfo('2026-12-15', new Date(2026, 11, 15, 0, 0, 0)).kind).toBe('today');
  });
  it('is overdue from the day after, also across a month and a year', () => {
    expect(dueInfo('2026-12-14', NOW).kind).toBe('overdue');
    expect(dueInfo('2026-11-30', NOW).kind).toBe('overdue');
    expect(dueInfo('2025-12-31', NOW).kind).toBe('overdue');
    expect(dueInfo('2026-12-14', new Date(2026, 11, 15, 0, 0, 0)).kind).toBe('overdue');
  });
  it('is later after today, also across a month and a year', () => {
    expect(dueInfo('2026-12-16', NOW).kind).toBe('later');
    expect(dueInfo('2027-01-01', NOW).kind).toBe('later');
    expect(dueInfo('2026-12-15', new Date(2026, 11, 14, 23, 59, 59)).kind).toBe('later');
  });
  it('returns the local calendar day without a clock time', () => {
    const info = dueInfo('2026-12-16', NOW);
    expect(info.timed).toBe(false);
    expect([info.date!.getFullYear(), info.date!.getMonth(), info.date!.getDate(), info.date!.getHours()]).toEqual([2026, 11, 16, 0]);
  });
});

describe('dueInfo with a date time', () => {
  it('is overdue once the time has passed, even on the same day', () => {
    expect(dueInfo('2026-12-15T09:00:00', NOW).kind).toBe('overdue');
    expect(dueInfo('2026-12-15T10:29:59', NOW).kind).toBe('overdue');
    expect(dueInfo('2026-12-14T23:00:00', NOW).kind).toBe('overdue');
  });
  it('is today for a later time on the same day', () => {
    expect(dueInfo('2026-12-15T10:30:00', NOW).kind).toBe('today');
    expect(dueInfo('2026-12-15T18:00:00', NOW).kind).toBe('today');
    expect(dueInfo('2026-12-15T23:59:59', NOW).kind).toBe('today');
  });
  it('is later on a later day', () => {
    expect(dueInfo('2026-12-16T00:00:00', NOW).kind).toBe('later');
    expect(dueInfo('2027-03-01T08:00:00', NOW).kind).toBe('later');
  });
  it('is timed and carries the instant', () => {
    const info = dueInfo('2026-12-15T18:45:00', NOW);
    expect(info.timed).toBe(true);
    expect([info.date!.getHours(), info.date!.getMinutes()]).toEqual([18, 45]);
  });
  it('reads an offset date time as that instant', () => {
    const instant = new Date('2026-12-15T12:00:00+00:00');
    expect(dueInfo('2026-12-15T12:00:00+00:00', new Date(instant.getTime() - 1000)).kind).not.toBe('overdue');
    expect(dueInfo('2026-12-15T12:00:00+00:00', new Date(instant.getTime() + 1000)).kind).toBe('overdue');
  });
});

describe('openItems and completedItems', () => {
  const items = [
    item('late', 'needs_action', '2026-12-20'),
    item('none1'),
    item('early', 'needs_action', '2026-12-10'),
    item('done1', 'completed', '2026-12-01'),
    item('none2'),
    item('same-day-time', 'needs_action', '2026-12-20T08:00:00'),
    item('done2', 'completed'),
  ];
  it('keeps the list order without byDue', () => {
    expect(openItems(items, false).map((i) => i.uid)).toEqual(['late', 'none1', 'early', 'none2', 'same-day-time']);
  });
  it('sorts dated items first by due, undated last in list order, with byDue', () => {
    expect(openItems(items, true).map((i) => i.uid)).toEqual(['early', 'late', 'same-day-time', 'none1', 'none2']);
  });
  it('is stable for equal due values', () => {
    const same = [item('b', 'needs_action', '2026-12-20'), item('a', 'needs_action', '2026-12-20')];
    expect(openItems(same, true).map((i) => i.uid)).toEqual(['b', 'a']);
  });
  it('sorts by the instant, not the text, across a date and a date time', () => {
    const mix = [item('t', 'needs_action', '2026-12-20T00:00:01'), item('d', 'needs_action', '2026-12-20')];
    expect(openItems(mix, true).map((i) => i.uid)).toEqual(['d', 't']);
  });
  it('puts an unreadable due with the undated ones', () => {
    const odd = [item('x', 'needs_action', 'soon'), item('y', 'needs_action', '2026-12-20')];
    expect(openItems(odd, true).map((i) => i.uid)).toEqual(['y', 'x']);
  });
  it('does not change its input', () => {
    const copy = items.map((i) => i.uid);
    openItems(items, true);
    expect(items.map((i) => i.uid)).toEqual(copy);
  });
  it('lists the completed items in list order', () => {
    expect(completedItems(items).map((i) => i.uid)).toEqual(['done1', 'done2']);
    expect(completedItems([])).toEqual([]);
  });
});

describe('todoCounts', () => {
  it('counts open, completed and all', () => {
    expect(todoCounts([item('a'), item('b', 'completed'), item('c'), item('d', 'completed'), item('e', 'completed')])).toEqual({ open: 2, completed: 3, total: 5 });
    expect(todoCounts([])).toEqual({ open: 0, completed: 0, total: 0 });
  });
});
