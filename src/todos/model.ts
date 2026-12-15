/**
 * The to-do card model (pure): the items of a to-do list entity, open and completed, sorted, their due dates classified
 * (today, overdue, later; the clock is injectable) and what the list entity supports (TodoListEntityFeature).
 */

/** HA TodoListEntityFeature. */
export const TODO_FEATURE = {
  CREATE: 1,
  DELETE: 2,
  UPDATE: 4,
  MOVE: 8,
  SET_DUE_DATE: 16,
  SET_DUE_DATETIME: 32,
  SET_DESCRIPTION: 64,
} as const;

export type TodoStatus = 'needs_action' | 'completed';

/** One item of a list, as HA's `todo/item/subscribe` sends it. */
export interface TodoItem {
  uid: string;
  summary: string;
  status: TodoStatus;
  /** `YYYY-MM-DD` or a date time string. */
  due?: string;
  description?: string;
}

/** The `completed` option: collapsed section, hidden. */
export type TodoCompleted = 'collapsed' | 'hidden';
export const TODO_COMPLETED: readonly TodoCompleted[] = ['collapsed', 'hidden'];

/** The `completed` option, `collapsed` when it is anything else. */
export const normalizeCompleted = (value: unknown): TodoCompleted => (value === 'hidden' ? 'hidden' : 'collapsed');

/** A to-do list state object, as much as the model reads. */
export interface TodoStateLike {
  state: string;
  attributes: Record<string, unknown>;
}

/** The supported feature bits of the list entity (0 when it has none). */
const features = (stateObj: TodoStateLike | undefined): number => {
  const value = stateObj?.attributes.supported_features;
  return typeof value === 'number' ? value : 0;
};

/** What the list supports, to show only what works. */
export interface TodoSupport {
  add: boolean;
  remove: boolean;
  check: boolean;
  /** `todo.remove_completed_items` needs the delete feature. */
  clearCompleted: boolean;
}

export function todoSupport(stateObj: TodoStateLike | undefined): TodoSupport {
  const f = features(stateObj);
  return {
    add: (f & TODO_FEATURE.CREATE) !== 0,
    remove: (f & TODO_FEATURE.DELETE) !== 0,
    check: (f & TODO_FEATURE.UPDATE) !== 0,
    clearCompleted: (f & TODO_FEATURE.DELETE) !== 0,
  };
}

/** The items of one subscription message (`{ items: [...] }`); anything malformed is skipped. */
export function parseItems(message: unknown): TodoItem[] {
  const raw = (message as { items?: unknown } | null | undefined)?.items;
  if (!Array.isArray(raw)) return [];
  const items: TodoItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.summary !== 'string' || e.summary.trim() === '') continue;
    const uid = typeof e.uid === 'string' && e.uid !== '' ? e.uid : e.summary;
    const item: TodoItem = { uid, summary: e.summary, status: e.status === 'completed' ? 'completed' : 'needs_action' };
    if (typeof e.due === 'string' && e.due !== '') item.due = e.due;
    if (typeof e.description === 'string' && e.description !== '') item.description = e.description;
    items.push(item);
  }
  return items;
}

/** One calendar day, the parts of a local date. */
interface Day {
  y: number;
  m: number;
  d: number;
}

const dayOf = (date: Date): Day => ({ y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() });
const dayKey = ({ y, m, d }: Day): number => y * 10_000 + m * 100 + d;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** How a due value is read: a calendar day (no time) or an instant. */
type Due = { kind: 'day'; day: Day } | { kind: 'time'; at: Date };

function parseDue(due: string | undefined): Due | undefined {
  if (!due) return undefined;
  const m = DATE_ONLY.exec(due);
  if (m) {
    const day = { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
    const check = new Date(day.y, day.m - 1, day.d);
    return check.getFullYear() === day.y && check.getMonth() + 1 === day.m && check.getDate() === day.d ? { kind: 'day', day } : undefined;
  }
  const at = new Date(due);
  return Number.isNaN(at.getTime()) ? undefined : { kind: 'time', at };
}

export type DueKind = 'none' | 'overdue' | 'today' | 'later';

/** The class of a due value and the local date to show (with `timed` when the value has a clock time). */
export interface DueInfo {
  kind: DueKind;
  date?: Date;
  timed: boolean;
}

/**
 * Classify a due value against `now` (local time). A date is overdue from the day after, today during that day. A date
 * time is overdue once it has passed, today when it is later today, else later. No or an unreadable value is `none`.
 */
export function dueInfo(due: string | undefined, now: Date): DueInfo {
  const parsed = parseDue(due);
  if (!parsed) return { kind: 'none', timed: false };
  const today = dayKey(dayOf(now));
  if (parsed.kind === 'day') {
    const key = dayKey(parsed.day);
    const kind: DueKind = key < today ? 'overdue' : key === today ? 'today' : 'later';
    return { kind, date: new Date(parsed.day.y, parsed.day.m - 1, parsed.day.d), timed: false };
  }
  const key = dayKey(dayOf(parsed.at));
  let kind: DueKind;
  if (parsed.at.getTime() < now.getTime()) kind = 'overdue';
  else kind = key === today ? 'today' : 'later';
  return { kind, date: parsed.at, timed: true };
}

/** The sort value of a due: the time of day start for a date, the instant for a date time; Infinity when none. */
function dueOrder(due: string | undefined): number {
  const parsed = parseDue(due);
  if (!parsed) return Infinity;
  return parsed.kind === 'day' ? new Date(parsed.day.y, parsed.day.m - 1, parsed.day.d).getTime() : parsed.at.getTime();
}

/**
 * The open items. With `byDue` the dated ones come first, earliest first, then the undated ones; equal values keep the
 * list's own order. Without it the list's order.
 */
export function openItems(items: readonly TodoItem[], byDue: boolean): TodoItem[] {
  const open = items.filter((i) => i.status !== 'completed');
  if (!byDue) return open;
  return open.map((item, index) => ({ item, index, key: dueOrder(item.due) })).sort((a, b) => (a.key === b.key ? a.index - b.index : a.key < b.key ? -1 : 1)).map((x) => x.item);
}

/** The completed items in the list's own order. */
export const completedItems = (items: readonly TodoItem[]): TodoItem[] => items.filter((i) => i.status === 'completed');

export interface TodoCounts {
  open: number;
  completed: number;
  total: number;
}

export function todoCounts(items: readonly TodoItem[]): TodoCounts {
  const completed = items.filter((i) => i.status === 'completed').length;
  return { open: items.length - completed, completed, total: items.length };
}
