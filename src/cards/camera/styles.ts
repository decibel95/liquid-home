import { css } from 'lit';

/**
 * What the camera card adds to the shared card chrome (P7-COL-9, P7-TOK-10): card radius 40 with 8 px padding, the image
 * radius 32 (40 minus the padding) with the edge and shine of the glass tokens on top (no second glass), the footer name
 * 15/600 and state 12, the full screen button the 44 px round `.power` of the dial chrome. The Live marker is a word with a
 * `--lc-bright` dot, never red.
 */
export const cameraCardStyles = css`
  :host {
    display: block;
  }
  .lc.cam {
    --lc-radius-default: 40px;
    padding: 8px;
    gap: 8px;
  }
  .shot {
    position: relative;
    overflow: hidden;
    width: 100%;
    aspect-ratio: 16 / 9;
    border-radius: 32px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: 13px;
    color: var(--lc-fg2);
    background: var(--lc-menu-panel);
  }
  .shot img,
  .shot ha-camera-stream {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  /* The edge and shine of the glass tokens over the image, not a second glass. */
  .shot::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    border: 1px solid var(--lc-edge);
    box-shadow: inset 0 1px 0 var(--lc-shine);
    pointer-events: none;
  }
  .shot svg.i {
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .tap {
    position: absolute;
    inset: 0;
    z-index: 1;
    width: 100%;
    padding: 0;
    border: none;
    background: none;
    border-radius: inherit;
    cursor: pointer;
  }
  .hd {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 0 6px 6px 14px;
  }
  .hd.end {
    justify-content: flex-end;
    padding: 0 6px 6px;
  }
  .hd .tx {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .nm {
    font-size: 15px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sb {
    margin-top: 2px;
    font-size: 12px;
    color: var(--lc-fg2);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .live {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .live-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--lc-bright);
    display: inline-block;
  }
  .power svg {
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .power:disabled {
    opacity: 0.5;
  }
`;
