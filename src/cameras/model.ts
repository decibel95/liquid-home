/**
 * The camera card model (pure): live or snapshot, the snapshot URL with its cache buster and the state line parts.
 * CHO-16 A: HA's own stream element when it exists and the entity supports a stream, else a snapshot that refreshes.
 */

/** HA CameraEntityFeature.STREAM. */
export const CAMERA_FEATURE_STREAM = 2;

/** The snapshot refresh period in milliseconds (every 10 seconds). */
export const SNAPSHOT_MS = 10_000;

/** The `view` option. */
export type CameraView = 'live' | 'snapshot';
export const CAMERA_VIEWS: readonly CameraView[] = ['live', 'snapshot'];

/** What the image area shows: HA's stream, a snapshot picture, or the cctv glyph (no image to show). */
export type CameraMode = 'live' | 'snapshot' | 'none';

/** A camera state object, as much as the model reads. */
export interface CameraStateLike {
  state: string;
  attributes: Record<string, unknown>;
}

/** The `view` option, `live` when it is anything else. */
export const normalizeView = (value: unknown): CameraView => (value === 'snapshot' ? 'snapshot' : 'live');

/** Whether the camera entity supports a stream (the STREAM bit of supported_features). */
export function supportsStream(stateObj: CameraStateLike | undefined): boolean {
  const features = stateObj?.attributes.supported_features;
  return typeof features === 'number' && (features & CAMERA_FEATURE_STREAM) === CAMERA_FEATURE_STREAM;
}

/** The picture path of the entity (camera_proxy URL with its access token), '' when it has none. */
export function entityPicture(stateObj: CameraStateLike | undefined): string {
  const picture = stateObj?.attributes.entity_picture;
  return typeof picture === 'string' ? picture.trim() : '';
}

export interface ModeInput {
  view: CameraView;
  stateObj: CameraStateLike | undefined;
  /** Whether `ha-camera-stream` is a defined custom element. */
  streamDefined: boolean;
}

/**
 * The live or snapshot decision. An unavailable or missing camera shows nothing. Live needs the view option, a defined
 * stream element and a camera that supports a stream; otherwise a snapshot from the entity picture; without a picture
 * (an idle camera that has none) there is no image.
 */
export function cameraMode({ view, stateObj, streamDefined }: ModeInput): CameraMode {
  if (!stateObj || stateObj.state === 'unavailable') return 'none';
  if (view === 'live' && streamDefined && supportsStream(stateObj)) return 'live';
  return entityPicture(stateObj) ? 'snapshot' : 'none';
}

/** The snapshot URL: the picture with a cache buster, so every refresh loads a new image. `tick` is the refresh time in ms. */
export function snapshotUrl(picture: string, tick: number): string {
  if (!picture) return '';
  const hash = picture.indexOf('#');
  const base = hash === -1 ? picture : picture.slice(0, hash);
  const tail = hash === -1 ? '' : picture.slice(hash);
  return `${base}${base.includes('?') ? '&' : '?'}_lh=${tick}${tail}`;
}

/** The state line under the name: what kind of line it is; the card words it. */
export type StateLine = { kind: 'unavailable' } | { kind: 'live' } | { kind: 'snapshot'; time: string } | { kind: 'state' };

/** The parts of the state line: Unavailable, the Live word, "Snapshot, <time>" or the entity's own state word. */
export function stateLine(mode: CameraMode, stateObj: CameraStateLike | undefined, time: string): StateLine {
  if (!stateObj || stateObj.state === 'unavailable') return { kind: 'unavailable' };
  if (mode === 'live') return { kind: 'live' };
  if (mode === 'snapshot') return { kind: 'snapshot', time };
  return { kind: 'state' };
}
