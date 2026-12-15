import type { HassEntity } from '@decibel95/liquid-core';

const NOW = '2026-12-15T10:00:00+00:00';

/** A grey scene as an SVG data URI: the fixture picture (no network). */
export const SCENE = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#8892a0"/><rect x="118" y="38" width="84" height="100" rx="3" fill="#aab3bf"/><path d="M0 138H320" stroke="#5c6572" stroke-width="2"/></svg>',
)}`;

export const STREAM = 2;

/** A camera state object; `picture` is the entity_picture ('' for none). */
export function cameraEntity(id: string, state: string, opts: { features?: number; picture?: string; name?: string } = {}): HassEntity {
  return {
    entity_id: id,
    state,
    attributes: {
      friendly_name: opts.name ?? 'Front door',
      supported_features: opts.features ?? 0,
      ...(opts.picture === '' ? {} : { entity_picture: opts.picture ?? `/api/camera_proxy/${id}?token=abc` }),
    },
    last_changed: NOW,
    last_updated: NOW,
  };
}
