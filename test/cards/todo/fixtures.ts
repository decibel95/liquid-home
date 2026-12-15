import type { HassEntity } from '@decibel95/liquid-core';
import { TODO_FEATURE, type TodoItem } from '../../../src/todos/model';

const NOW = '2026-12-15T10:00:00+00:00';

export const ALL_FEATURES = TODO_FEATURE.CREATE | TODO_FEATURE.DELETE | TODO_FEATURE.UPDATE | TODO_FEATURE.MOVE | TODO_FEATURE.SET_DUE_DATE | TODO_FEATURE.SET_DUE_DATETIME | TODO_FEATURE.SET_DESCRIPTION;

/** A to-do list state object. */
export function todoEntity(id: string, opts: { state?: string; features?: number; name?: string } = {}): HassEntity {
  return {
    entity_id: id,
    state: opts.state ?? '3',
    attributes: { friendly_name: opts.name ?? 'Shopping List', supported_features: opts.features ?? ALL_FEATURES },
    last_changed: NOW,
    last_updated: NOW,
  };
}

/** The demo list: milk (overdue), bread (today), eggs (undated) and two completed items. Dates are relative to `today` (local). */
export function demoItems(today = new Date()): TodoItem[] {
  const day = (offset: number) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  return [
    { uid: 'u1', summary: 'Milk', status: 'needs_action', due: day(-1) },
    { uid: 'u2', summary: 'Bread', status: 'needs_action', due: day(0) },
    { uid: 'u3', summary: 'Eggs', status: 'needs_action' },
    { uid: 'u4', summary: 'Coffee', status: 'completed' },
    { uid: 'u5', summary: 'Butter', status: 'completed' },
  ];
}
