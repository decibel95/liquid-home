import { css, unsafeCSS } from 'lit';
import { CHOICE, DISABLED_OPACITY, TILE, UNAVAILABLE_POWER_OPACITY } from '@decibel95/liquid-core';

/**
 * What the vacuum and mower cards add to core's tileChrome (the tile frame, `.power`, `.body`, `.name`, `.sub`): the tile
 * sizes of the Liquid Home tile (compact 56, default 120), row 2 with its round 44 px buttons and the fan speed chip.
 * Every value is a core constant.
 */
export const robotStyles = css`
  :host {
    display: block;
    container-type: inline-size;
  }
  .tile.una {
    opacity: ${UNAVAILABLE_POWER_OPACITY};
  }
  /* the card is dimmed as a whole: its disabled parts are not dimmed a second time */
  .una .power:disabled,
  .una .r44:disabled,
  .una .chip:disabled {
    opacity: 1;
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
    cursor: pointer;
  }
  span.power {
    box-sizing: border-box;
    border: 1px solid var(--lc-btn-edge);
    background: var(--lc-btn);
  }
  .power:disabled {
    opacity: ${DISABLED_OPACITY};
  }
  .sub.err {
    color: var(--lc-warn);
  }

  /* ---- compact, one 56 px row ---- */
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
  .compact .power,
  .compact .power.static {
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

  /* ---- default, 120 = 10 + 50 + 6 + 44 + 10 ---- */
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
  .tile.default.single {
    justify-content: center;
  }
  .r2 {
    height: ${TILE.default.controlRow}px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  /* the round 44 px row button (P7-TOK-5): disabled at 0.3 (docked or returning) */
  .r44 {
    box-sizing: border-box;
    width: 44px;
    height: 44px;
    flex: none;
    border-radius: 50%;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .r44:disabled {
    opacity: ${DISABLED_OPACITY};
  }
  /* the fan speed chip (P6-TOK-10): CHOICE.chip, the rest of row 2 */
  .chip {
    box-sizing: border-box;
    flex: 1 1 auto;
    min-width: 0;
    height: ${unsafeCSS(CHOICE.chip.height + 'px')};
    border-radius: ${unsafeCSS(CHOICE.chip.radius + 'px')};
    padding: ${unsafeCSS(CHOICE.chip.padding)};
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: ${unsafeCSS(CHOICE.chip.gap + 'px')};
    text-align: start;
  }
  .chip .cv {
    min-width: 0;
    font-size: ${unsafeCSS(CHOICE.chip.size + 'px')};
    font-weight: ${CHOICE.chip.weight};
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .chip .ck {
    font-weight: 500;
    color: var(--lc-fg2);
  }
  .chip svg {
    flex: none;
    opacity: ${CHOICE.chip.chevron.opacity};
  }
  .chip:disabled {
    opacity: ${DISABLED_OPACITY};
  }

  /* the default tile's compact head below 282 px, centred in the same 50 px head row */
  @container (width < ${TILE.default.compactHeadBelow}px) {
    .tile.default {
      padding: ${unsafeCSS(TILE.default.padding)};
    }
    .default .hd {
      gap: ${TILE.compact.gap}px;
    }
    .default .power {
      width: ${TILE.compact.slot}px;
      height: ${TILE.compact.slot}px;
      border-radius: ${TILE.compact.slotRadius}px;
    }
    .default .power svg {
      width: ${TILE.compact.glyph.size}px;
      height: ${TILE.compact.glyph.size}px;
      stroke-width: ${TILE.compact.glyph.stroke};
    }
    .default .body {
      gap: ${TILE.compact.sub.gap}px;
    }
    .default .name {
      font-size: ${TILE.compact.name.size}px;
      line-height: ${TILE.compact.name.line}px;
    }
    .default .sub {
      font-size: ${TILE.compact.sub.size}px;
      line-height: ${TILE.compact.sub.line}px;
    }
    .default .r2 {
      margin: 0 -${TILE.compact.touchInset}px;
    }
  }
`;
