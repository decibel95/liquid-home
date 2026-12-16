import { css, unsafeCSS } from 'lit';
import { CHOICE, DIAL, LIQUID_FONT_STACK, MENU, SLIDER, THEME_VARS, TILE } from '@decibel95/liquid-core';

/**
 * Below this card width the Skip button is hidden in every state, as the prototype does (P7-TOK-8: Release notes chip,
 * Skip text button, Install chip; Skip leaves under 384 px). The button stays in the Release notes dialog.
 */
export const SKIP_HIDDEN_BELOW = 384;

/**
 * What the update card adds to the tile frame (`tileRowStyles` of the valve card): the Skip text button, the percent
 * beside the progress bar (TILE.compact.value 16 / 300, P7-TOK-8), the indeterminate segment (28 % wide, standing still
 * with reduced motion), and the two dialogs (Install confirm and Release notes). The dialog is a native `<dialog>` in the
 * top layer that paints nothing; its one glass surface is the panel inside it (DIAL frame: radius 40, padding 22, gap 16),
 * so the rows, the switch and the buttons in it carry no glass of their own (MENU panel and rows, CHOICE chip).
 */
export const updateCardStyles = css`
  :host([hidden]) {
    display: none;
  }
  .r2 .skip {
    flex: none;
    border-color: transparent;
    background: none;
    padding: 0 8px;
  }
  .r2 .install {
    flex: none;
    min-width: 88px;
    margin-inline-start: auto;
  }
  .r2 .notes {
    flex: 1 1 auto;
    justify-content: space-between;
  }
  /* the Skip button leaves a narrow tile (SKIP_HIDDEN_BELOW) */
  @container (width < ${SKIP_HIDDEN_BELOW}px) {
    .r2 .skip {
      display: none;
    }
    /* a row that holds only Skip would stay as an empty 44 px band */
    .r2:has(> .skip:only-child) {
      display: none;
    }
    .tile.default:has(> .r2 > .skip:only-child) {
      justify-content: center;
    }
  }
  .tile.default.single {
    justify-content: center;
  }

  /* the percent beside the bar: 16 / 300, the right-side value of the compact tile */
  .pct {
    flex: none;
    min-width: 48px;
    text-align: end;
    font-size: ${TILE.compact.value.size}px;
    font-weight: ${TILE.compact.value.weight};
    letter-spacing: ${unsafeCSS(TILE.compact.value.tracking)};
    white-space: nowrap;
  }
  /* without a percentage the word "Installing" takes the place of the number: the sub size, fg2 */
  .pct.word {
    min-width: 64px;
    font-size: ${TILE.sub}px;
    font-weight: 400;
    letter-spacing: normal;
    color: var(--lc-fg2);
  }
  /* the indeterminate segment: the slider fill, 28 % wide, moving over the bar */
  .lc-slider-fill.ind {
    width: 28%;
    border-radius: ${SLIDER.horizontal.radius}px;
    inset-inline-start: 0;
    animation: lhInd 1.6s ease-in-out infinite alternate;
    transition: none;
  }
  @keyframes lhInd {
    from {
      transform: translateX(0);
    }
    to {
      transform: translateX(257%);
    }
  }
  .m-minimal .lc-slider-fill.ind {
    animation: none;
    transform: translateX(129%);
  }
  @media (prefers-reduced-motion: reduce) {
    .lc-slider-fill.ind {
      animation: none;
      transform: translateX(129%);
    }
  }

  /* ---- dialogs ---- */
  dialog {
    box-sizing: border-box;
    width: min(444px, calc(100vw - 24px));
    max-width: none;
    max-height: calc(100dvh - 24px);
    margin: auto;
    padding: 0;
    border: none;
    outline: none;
    box-shadow: none;
    background: transparent;
    color: var(--lc-fg);
    font-family: ${unsafeCSS(LIQUID_FONT_STACK)};
    -webkit-font-smoothing: antialiased;
    overflow: auto;
    overscroll-behavior: contain;
  }
  dialog::backdrop {
    background: rgba(0, 0, 0, 0.5);
  }
  dialog[open] {
    animation: lhDlgIn 0.32s cubic-bezier(0.3, 1.3, 0.5, 1);
  }
  dialog.m-minimal[open] {
    animation: none;
  }
  @keyframes lhDlgIn {
    from {
      opacity: 0;
      transform: translateY(16px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    dialog[open] {
      animation: none;
    }
  }
  /* the glass of the dialog: the panel alone */
  .panel {
    position: relative;
    box-sizing: border-box;
    padding: ${DIAL.padding}px;
    border-radius: var(${unsafeCSS(THEME_VARS.radius)}, ${DIAL.radius}px);
    color: var(--lc-fg);
    background: var(--lc-bg);
    backdrop-filter: blur(var(${unsafeCSS(THEME_VARS.blur)}, var(--_blur, ${TILE.blur}px))) saturate(${DIAL.saturate}%);
    -webkit-backdrop-filter: blur(var(${unsafeCSS(THEME_VARS.blur)}, var(--_blur, ${TILE.blur}px))) saturate(${DIAL.saturate}%);
    border: 1px solid var(--lc-edge);
    display: flex;
    flex-direction: column;
    gap: ${DIAL.gap}px;
  }
  .panel .head {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .panel .head .t {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .panel h2 {
    margin: 0;
    font-size: ${DIAL.title.size}px;
    font-weight: ${DIAL.title.weight};
    letter-spacing: ${unsafeCSS(DIAL.title.letterSpacing)};
    overflow-wrap: anywhere;
  }
  .panel .s {
    font-size: ${DIAL.sub}px;
    color: var(--lc-fg2);
    overflow-wrap: anywhere;
  }
  .panel .badge {
    width: ${DIAL.power}px;
    height: ${DIAL.power}px;
    flex: none;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    border: 1px solid var(--lc-btn-edge);
    background: var(--lc-btn);
    color: var(--lc-fg2);
  }
  /* the MENU panel and rows */
  .mpanel {
    display: flex;
    flex-direction: column;
    gap: ${MENU.row.gap}px;
    padding: ${MENU.panel.padding}px;
    border-radius: ${MENU.panel.radius}px;
    background: var(--lc-menu-panel);
    border: 1px solid var(--lc-btn-edge);
    max-height: min(320px, 45dvh);
    overflow-y: auto;
  }
  .mrow {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: ${MENU.row.height}px;
    padding: 8px 10px;
    border-radius: ${MENU.row.radius}px;
    font-size: ${MENU.row.size}px;
    color: var(--lc-fg);
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .mrow.h {
    min-height: 0;
    font-weight: ${MENU.head.weight};
    font-size: ${MENU.head.size}px;
    color: var(--lc-menu-head);
  }
  .mrow.item::before {
    content: '';
    flex: none;
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--lc-fg2);
  }
  .mrow .ml {
    flex: 1 1 auto;
    min-width: 0;
  }
  /* the Back up first switch (the menu switch tokens) */
  .sw {
    width: 42px;
    height: 26px;
    flex: none;
    position: relative;
    padding: 0;
    border-radius: ${DIAL.power / 2}px;
    border: 1px solid var(--lc-btn-edge);
    background: var(--lc-menu-off-track);
    transition: background-color 0.3s;
  }
  .sw::after {
    content: '';
    position: absolute;
    top: 2px;
    inset-inline-start: 2px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--lc-menu-off-thumb);
    transition: inset-inline-start 0.25s;
  }
  .sw[aria-checked='true'] {
    background: var(--lc-menu-on-track);
  }
  .sw[aria-checked='true']::after {
    inset-inline-start: 18px;
    background: var(--lc-menu-on-thumb);
  }
  .answers {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .answers .chip {
    justify-content: center;
    height: ${CHOICE.chip.height}px;
  }
  .m-minimal .sw,
  .m-minimal .sw::after {
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .sw,
    .sw::after {
      transition: none;
    }
  }
`;
