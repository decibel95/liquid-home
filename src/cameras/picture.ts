/** The picture card model (pure): the image source, the aspect ratio and the tap choice. */

/** The `aspect_ratio` option values. */
export type PictureRatio = 'auto' | '4:3' | '16:9' | '1:1';
export const PICTURE_RATIOS: readonly PictureRatio[] = ['auto', '4:3', '16:9', '1:1'];

/** The `aspect_ratio` option, `auto` when it is anything else. */
export const normalizeRatio = (value: unknown): PictureRatio => (PICTURE_RATIOS.includes(value as PictureRatio) ? (value as PictureRatio) : 'auto');

/** The CSS aspect-ratio of an option; undefined for `auto` (the image keeps its own shape). */
export const ratioCss = (ratio: PictureRatio): string | undefined => (ratio === 'auto' ? undefined : ratio.replace(':', ' / '));

/** A state object, as much as the picture reads. */
export interface PictureStateLike {
  state: string;
  attributes: Record<string, unknown>;
}

/**
 * The image to draw: the configured URL first (an explicit choice), else the entity's picture (an image entity, a camera
 * snapshot, a person's photo), else ''. An unavailable entity has no picture to offer.
 */
export function pictureSource(image: string, stateObj: PictureStateLike | undefined): string {
  const url = image.trim();
  if (url) return url;
  if (!stateObj || stateObj.state === 'unavailable') return '';
  const picture = stateObj.attributes.entity_picture;
  return typeof picture === 'string' ? picture.trim() : '';
}

/** Whether the badge shows: the entity exists and the option is on. */
export const showBadge = (entity: string, stateObj: PictureStateLike | undefined, showState: boolean): boolean => showState && entity !== '' && stateObj !== undefined;

