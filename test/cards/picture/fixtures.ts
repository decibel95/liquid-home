import type { HassEntity } from '@decibel95/liquid-core';

const NOW = '2026-12-15T10:00:00+00:00';

/** A grey scene as an SVG data URI: the fixture picture (no network). */
export const SCENE = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240"><rect width="320" height="240" fill="#7d8a7a"/><circle cx="262" cy="52" r="16" fill="#c9d1c6"/><path d="M0 160c60-22 120-22 180-6s100 6 140-10V240H0z" fill="#5d6b5a"/></svg>',
)}`;

/** A state object with the given attributes. */
export function entityOf(id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  return { entity_id: id, state, attributes: { friendly_name: id, ...attributes }, last_changed: NOW, last_updated: NOW };
}
