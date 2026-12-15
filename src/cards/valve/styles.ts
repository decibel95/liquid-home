import { css, unsafeCSS } from 'lit';
import { CHOICE, DISABLED_OPACITY, TILE, UNAVAILABLE_POWER_OPACITY } from '@decibel95/liquid-core';

/**
 * The tile frame of the valve and update cards (gate 1 board ValveUpdate, gate 2 prototype `tile`): core `tileChrome`
 * draws the glass, the slot, the name and the sub line; this adds the two sizes (the compact 56 px row and the default
 * 120 px two-row tile, the sizes of the tile card, P5-TOK-1 and P5-TOK-2), row 2 and its parts: the chip shape
 * (CHOICE.chip, 44, radius 16), the round stop button (TILE.step) and the text button. Every size is a core token.
 */
export const tileRowStyles = css`
  :host {
    display: block;
    container-type: inline-size;
  }
  span.power {
    box-sizing: border-box;
    border: 1px solid var(--lc-btn-edge);
    background: var(--lc-btn);
    color: var(--lc-fg2);
  }
  .power.una {
    opacity: ${UNAVAILABLE_POWER_OPACITY};
  }
  .hd {
    position: relative;
    display: flex;
    align-items: center;
    min-width: 0;
  }
  .body {
    align-self: stretch;
    justify-content: center;
  }
  button.body {
    cursor: pointer;
    text-align: start;
  }
  /* compact, one 56 px row (P5-TOK-1) */
  .tile.compact {
    height: ${TILE.compact.height}px;
    padding: ${unsafeCSS(TILE.compact.padding)};
    gap: ${TILE.compact.gap}px;
  }
  .compact .hd {
    flex: 1 1 auto;
    height: 100%;
    gap: ${TILE.compact.gap}px;
  }
  .compact .power {
    position: relative;
    width: ${TILE.compact.slot}px;
    height: ${TILE.compact.slot}px;
    border-radius: ${TILE.compact.slotRadius}px;
  }
  /* the 44 x 44 touch target: an invisible inset around the 36 slot */
  .compact button.power::after {
    content: '';
    position: absolute;
    inset: -${TILE.compact.touchInset}px;
  }
  .compact .power svg {
    width: ${TILE.compact.glyph.size}px;
    height: ${TILE.compact.glyph.size}px;
    stroke-width: ${TILE.compact.glyph.stroke};
  }
  .compact .body {
    gap: ${TILE.compact.sub.gap}px;
  }
  .compact .name {
    font-size: ${TILE.compact.name.size}px;
    font-weight: ${TILE.compact.name.weight};
    letter-spacing: ${unsafeCSS(TILE.compact.name.tracking)};
    line-height: ${TILE.compact.name.line}px;
  }
  .compact .sub {
    font-size: ${TILE.compact.sub.size}px;
    line-height: ${TILE.compact.sub.line}px;
  }

  /* default, 120 = 10 + 50 + 6 + 44 + 10 (P5-TOK-2) */
  .tile.default {
    height: ${TILE.default.height}px;
    padding: ${unsafeCSS(TILE.default.paddingWide)};
    flex-direction: column;
    align-items: stretch;
    gap: ${TILE.default.rowGap}px;
  }
  .default .hd {
    height: ${TILE.default.headRow}px;
    flex: none;
    gap: 14px;
  }
  .r2 {
    height: ${TILE.default.controlRow}px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .r2 .lc-slider-h {
    flex: 1 1 auto;
    min-width: 0;
  }

  /* a chip of row 2: the select chip shape (CHOICE.chip) */
  .chip {
    box-sizing: border-box;
    flex: none;
    min-width: 0;
    height: ${CHOICE.chip.height}px;
    border-radius: ${CHOICE.chip.radius}px;
    padding: ${unsafeCSS(CHOICE.chip.padding)};
    display: flex;
    align-items: center;
    justify-content: center;
    gap: ${CHOICE.chip.gap}px;
    font-size: ${CHOICE.chip.size}px;
    font-weight: ${CHOICE.chip.weight};
    color: var(--lc-fg);
    text-align: start;
  }
  .chip.grow {
    flex: 1 1 0;
  }
  .chip .cv {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .chip:disabled,
  .rbtn:disabled {
    opacity: ${DISABLED_OPACITY};
  }
  .chip svg {
    flex: none;
    opacity: ${CHOICE.chip.chevron.opacity};
  }
  /* the core icon set has no right chevron: the down chevron turned (and the other way in RTL) */
  .chip svg.turn {
    transform: rotate(-90deg);
  }
  :host(:dir(rtl)) .chip svg.turn {
    transform: rotate(90deg);
  }

  /* the round button of row 2 (stop): TILE.step */
  .rbtn {
    width: ${TILE.step}px;
    height: ${TILE.step}px;
    flex: none;
    border-radius: 50%;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--lc-fg);
  }

`;

/** What the valve card adds to the tile frame. */
export const valveCardStyles = css`
  .pair .chip {
    flex: 1 1 0;
  }
`;
