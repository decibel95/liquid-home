import { css, unsafeCSS } from 'lit';
import { BADGE, TILE } from '@decibel95/liquid-core';

/**
 * What the picture card adds to the shared card chrome (P7-COL-9, P7-TOK-11, P7-CHO-17 A, P7-CON-3): no glass frame, the
 * image is the card: radius 26 with the edge and shine of the glass tokens drawn over it (`.edge`), the 20/40 drop shadow
 * of a tile. The state badge sits 12 px from the bottom left corner and shows the state only (no name, which fails 4.5:1
 * on light glass over a dark photo); it never takes the tap.
 */
export const pictureCardStyles = css`
  :host {
    display: block;
  }
  .lc.pic {
    --lc-radius-default: ${TILE.radius}px;
    padding: 0;
    gap: 0;
    background: none;
    border: none;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    box-shadow: ${unsafeCSS(TILE.shadow)};
    max-width: none;
    margin: 0;
  }
  .picture,
  .ph {
    display: block;
    width: 100%;
    box-sizing: border-box;
    border-radius: inherit;
  }
  img.picture {
    height: auto;
    object-fit: cover;
  }
  .ph {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 120px;
    aspect-ratio: 4 / 3;
    font-size: 13px;
    color: var(--lc-fg2);
    background: var(--lc-menu-panel);
  }
  .ph.fixed {
    min-height: 0;
  }
  .edge {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    border: 1px solid var(--lc-edge);
    box-shadow: inset 0 1px 0 var(--lc-shine);
    pointer-events: none;
  }
  .tap {
    position: absolute;
    inset: 0;
    width: 100%;
    padding: 0;
    border: none;
    background: none;
    border-radius: inherit;
    cursor: pointer;
  }
  .ovl {
    position: absolute;
    left: 12px;
    bottom: 12px;
    z-index: 2;
    pointer-events: none;
    max-width: calc(100% - 24px);
  }
  .badge {
    display: inline-flex;
    align-items: center;
    box-sizing: border-box;
    height: ${BADGE.size}px;
    max-width: 100%;
    padding: 0 ${BADGE.padding}px;
    border-radius: ${BADGE.size / 2}px;
    font-size: 12px;
    font-weight: 600;
    color: var(--lc-fg);
    background: var(--lc-bg);
    border: 1px solid var(--lc-edge);
    box-shadow: inset 0 1px 0 var(--lc-shine);
    backdrop-filter: blur(${BADGE.blur}px) saturate(${BADGE.saturate}%);
    -webkit-backdrop-filter: blur(${BADGE.blur}px) saturate(${BADGE.saturate}%);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .badge {
    gap: 6px;
  }
  .badge svg.i {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .badge.un {
    color: var(--lc-fg2);
  }
`;
