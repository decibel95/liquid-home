import { css, svg, unsafeCSS } from 'lit';
import { CHOICE, DISABLED_OPACITY, TILE, UNAVAILABLE_POWER_OPACITY, tileChrome } from '@decibel95/liquid-core';

/**
 * The tile frame of the person and entity cards (P7-TOK-1, P7-TOK-4, P7-CHO-5 A): the core tile chrome with the compact
 * 56 and the default 120 sizes of the tile (P5-TOK-1, P5-TOK-2), written once. Every value is a core TILE token; the
 * classes are the tile's (`.tile.compact`, `.hd`, `.power`, `.body`, `.name`, `.sub`, `.r2`, `.step`).
 */

/** Below this tile width the chip or value of a press or value tile moves under the name so the name keeps the line (the tile's own 250 px fold is too late for it). */
export const PRESS_WRAP_BELOW = 200;

/** The 44 round buttons of row 2 are the core `.step`; the chip is the select tile's chip look (CHOICE.chip) at 44 high. */
export const tileFrameStyles = [
  tileChrome,
  css`
    :host {
      display: block;
      container-type: inline-size;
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
    span.power {
      box-sizing: border-box;
      border: 1px solid var(--lc-btn-edge);
      background: var(--lc-btn);
      color: var(--lc-fg2);
    }
    .power.round {
      border-radius: 50%;
    }
    .power .pic {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: inherit;
      display: block;
      pointer-events: none;
      -webkit-user-drag: none;
    }
    .power.has-pic {
      overflow: hidden;
    }
    .power.un {
      opacity: ${unsafeCSS(UNAVAILABLE_POWER_OPACITY)};
    }
    .tile .body {
      cursor: pointer;
    }
    .tile .body.static {
      cursor: default;
    }
    .power.band-motion {
      transition:
        color 0.5s ease,
        background-color 0.5s ease,
        border-color 0.5s ease;
    }
    .m-minimal .power.band-motion {
      transition: none;
    }
    .step:disabled {
      opacity: ${unsafeCSS(DISABLED_OPACITY)};
    }
    .val {
      flex: none;
      font-size: ${TILE.compact.value.size}px;
      font-weight: ${TILE.compact.value.weight};
      letter-spacing: ${unsafeCSS(TILE.compact.value.tracking)};
      white-space: nowrap;
      max-width: 50%;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .val.big {
      font-size: ${TILE.value.size}px;
      letter-spacing: ${unsafeCSS(TILE.value.letterSpacing)};
      max-width: none;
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
    .compact .power,
    .compact span.power {
      position: relative;
      width: ${TILE.compact.slot}px;
      height: ${TILE.compact.slot}px;
      border-radius: ${TILE.compact.slotRadius}px;
    }
    .compact .power.round {
      border-radius: 50%;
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
    .r2 .grow {
      flex: 1 1 auto;
    }
    .r2 .val {
      margin-inline-start: auto;
    }
    .r2 .mid {
      flex: 1 1 auto;
      text-align: center;
    }

    /* the battery pill (P4-TOK-8): 44 high, radius 22, padding 0 14 0 12, gap 8, value 13 / 600 on the lc-btn surface */
    .pill {
      height: ${TILE.step}px;
      flex: none;
      box-sizing: border-box;
      border-radius: ${TILE.step / 2}px;
      padding: 0 14px 0 12px;
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: ${CHOICE.chip.size}px;
      font-weight: 600;
      white-space: nowrap;
      border: 1px solid var(--lc-btn-edge);
      background: var(--lc-btn);
      color: var(--lc-fg);
    }
    .pill svg {
      width: 18px;
      height: 18px;
      stroke-width: 2;
    }
    .pp {
      margin: 0 0 0 4px;
      font-size: ${TILE.compact.sub.size}px;
      line-height: 17px;
      color: var(--lc-fg2);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* the press chip (P7-TOK-4): the media chip look at 44 high, without chevron */
    .chip {
      box-sizing: border-box;
      flex: none;
      height: ${TILE.step}px;
      min-width: 72px;
      border-radius: ${CHOICE.chip.radius}px;
      padding: 0 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: ${CHOICE.chip.size}px;
      font-weight: 600;
      white-space: nowrap;
    }
    .chip:disabled {
      opacity: ${unsafeCSS(DISABLED_OPACITY)};
    }
    /*
     * Below PRESS_WRAP_BELOW the chip or the value of a press or value tile moves to its own row under the name, and the
     * tile grows to fit (the default tile's padding and row gap), so the name has the whole line. Toggle tiles have
     * neither and stay as they are.
     */
    @container (width < ${PRESS_WRAP_BELOW}px) {
      .tile.compact.wraps {
        height: auto;
        min-height: ${TILE.compact.height}px;
        padding: ${unsafeCSS(TILE.default.padding)};
      }
      .compact.wraps .hd {
        height: auto;
        flex-wrap: wrap;
        row-gap: ${TILE.default.rowGap}px;
      }
      .compact.wraps .body {
        flex: 1 1 calc(100% - ${TILE.compact.slot + TILE.compact.gap}px);
      }
      .compact.wraps .chip {
        flex: 1 1 100%;
      }
      .compact.wraps .val {
        flex: 1 1 100%;
        max-width: none;
        text-align: end;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .power.band-motion {
        transition: none;
      }
    }
  `,
];

/** A tile glyph as an svg (the path of an ICONS or LH_ICONS entry); the `.i` rule of the glass tokens draws it as a line icon. */
export const tileSvg = (path: string, size: number, stroke: number) =>
  svg`<svg class="i" width=${size} height=${size} viewBox="0 0 24 24" stroke-width=${stroke} aria-hidden="true"><path d=${path}></path></svg>`;
