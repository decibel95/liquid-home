import { describe, expect, it } from 'vitest';
import { CAMERA_FEATURE_STREAM, cameraMode, entityPicture, normalizeView, SNAPSHOT_MS, snapshotUrl, stateLine, supportsStream } from '../../src/cameras/model';

const cam = (state: string, attributes: Record<string, unknown> = {}) => ({ state, attributes });
const STREAMING = cam('streaming', { supported_features: 2, entity_picture: '/api/camera_proxy/camera.a?token=t' });

describe('constants', () => {
  it('has the HA stream feature bit and a 10 second refresh', () => {
    expect(CAMERA_FEATURE_STREAM).toBe(2);
    expect(SNAPSHOT_MS).toBe(10_000);
  });
});

describe('normalizeView', () => {
  it('takes snapshot and live, anything else is live', () => {
    expect(normalizeView('snapshot')).toBe('snapshot');
    expect(normalizeView('live')).toBe('live');
    expect(normalizeView('Snapshot')).toBe('live');
    expect(normalizeView(undefined)).toBe('live');
    expect(normalizeView(3)).toBe('live');
  });
});

describe('supportsStream', () => {
  it('reads the STREAM bit only', () => {
    expect(supportsStream(cam('idle', { supported_features: 2 }))).toBe(true);
    expect(supportsStream(cam('idle', { supported_features: 3 }))).toBe(true);
    expect(supportsStream(cam('idle', { supported_features: 1 }))).toBe(false);
    expect(supportsStream(cam('idle', { supported_features: 0 }))).toBe(false);
    expect(supportsStream(cam('idle', { supported_features: 5 }))).toBe(false);
    expect(supportsStream(cam('idle', { supported_features: 6 }))).toBe(true);
  });
  it('is false without a number or without an entity', () => {
    expect(supportsStream(cam('idle'))).toBe(false);
    expect(supportsStream(cam('idle', { supported_features: '2' }))).toBe(false);
    expect(supportsStream(undefined)).toBe(false);
  });
});

describe('entityPicture', () => {
  it('returns the trimmed picture or an empty string', () => {
    expect(entityPicture(cam('idle', { entity_picture: '  /api/x?token=1 ' }))).toBe('/api/x?token=1');
    expect(entityPicture(cam('idle', { entity_picture: '' }))).toBe('');
    expect(entityPicture(cam('idle', { entity_picture: 5 }))).toBe('');
    expect(entityPicture(cam('idle'))).toBe('');
    expect(entityPicture(undefined)).toBe('');
  });
});

describe('cameraMode', () => {
  it('is live with the view, a defined stream element and stream support', () => {
    expect(cameraMode({ view: 'live', stateObj: STREAMING, streamDefined: true })).toBe('live');
  });
  it('is a snapshot when the stream element is not defined', () => {
    expect(cameraMode({ view: 'live', stateObj: STREAMING, streamDefined: false })).toBe('snapshot');
  });
  it('is a snapshot when the camera does not support a stream', () => {
    const noStream = cam('idle', { supported_features: 0, entity_picture: '/p' });
    expect(cameraMode({ view: 'live', stateObj: noStream, streamDefined: true })).toBe('snapshot');
  });
  it('is a snapshot when the view option is snapshot', () => {
    expect(cameraMode({ view: 'snapshot', stateObj: STREAMING, streamDefined: true })).toBe('snapshot');
  });
  it('is none when unavailable, whatever else holds', () => {
    const off = cam('unavailable', { supported_features: 2, entity_picture: '/p' });
    expect(cameraMode({ view: 'live', stateObj: off, streamDefined: true })).toBe('none');
    expect(cameraMode({ view: 'snapshot', stateObj: off, streamDefined: true })).toBe('none');
  });
  it('is none for a missing entity', () => {
    expect(cameraMode({ view: 'live', stateObj: undefined, streamDefined: true })).toBe('none');
  });
  it('is none for an idle camera without a picture and without a stream', () => {
    expect(cameraMode({ view: 'live', stateObj: cam('idle', { supported_features: 0 }), streamDefined: true })).toBe('none');
    expect(cameraMode({ view: 'snapshot', stateObj: cam('idle', { supported_features: 2 }), streamDefined: true })).toBe('none');
  });
  it('is live for a stream camera without a picture', () => {
    expect(cameraMode({ view: 'live', stateObj: cam('idle', { supported_features: 2 }), streamDefined: true })).toBe('live');
  });
  it('treats an unknown state like any other', () => {
    expect(cameraMode({ view: 'snapshot', stateObj: cam('unknown', { entity_picture: '/p' }), streamDefined: false })).toBe('snapshot');
  });
});

describe('snapshotUrl', () => {
  it('adds the buster with ? to a plain path', () => {
    expect(snapshotUrl('/local/door.jpg', 1700)).toBe('/local/door.jpg?_lh=1700');
  });
  it('adds the buster with & after an existing query', () => {
    expect(snapshotUrl('/api/camera_proxy/camera.a?token=abc', 42)).toBe('/api/camera_proxy/camera.a?token=abc&_lh=42');
  });
  it('keeps a fragment at the end', () => {
    expect(snapshotUrl('/a.jpg#x', 5)).toBe('/a.jpg?_lh=5#x');
    expect(snapshotUrl('/a.jpg?t=1#x', 5)).toBe('/a.jpg?t=1&_lh=5#x');
  });
  it('gives a different URL for a different tick and nothing for no picture', () => {
    expect(snapshotUrl('/a', 1)).not.toBe(snapshotUrl('/a', 2));
    expect(snapshotUrl('', 1)).toBe('');
  });
});

describe('stateLine', () => {
  const live = cam('streaming');
  it('is unavailable for an unavailable or missing entity, before the mode', () => {
    expect(stateLine('live', cam('unavailable'), '10:00')).toEqual({ kind: 'unavailable' });
    expect(stateLine('none', undefined, '10:00')).toEqual({ kind: 'unavailable' });
  });
  it('is the Live word in live mode', () => {
    expect(stateLine('live', live, '10:00')).toEqual({ kind: 'live' });
  });
  it('is the snapshot time in snapshot mode', () => {
    expect(stateLine('snapshot', live, '10:00')).toEqual({ kind: 'snapshot', time: '10:00' });
  });
  it('is the entity state word without an image', () => {
    expect(stateLine('none', cam('idle'), '10:00')).toEqual({ kind: 'state' });
  });
});
