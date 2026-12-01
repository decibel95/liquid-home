import { css, unsafeCSS } from 'lit';
import { DIAL, DISABLED_OPACITY, FOCUS, MENU, SLIDER } from '@decibel95/liquid-core';

/**
 * What the device card adds to the dial chrome and the core menu rows (liquid-core `dialChrome`, `menuStyles`,
 * `sparklineStyles`). Values of the gate 1 boards DeviceCardDark and DeviceCardLight: the header battery pill
 * (P4-TOK-8), the row value cell (P4-TOK-9) and the collapsible section head (P4-TOK-10). Every size is a liquid-core
 * token or one of those approved values; the small layout gaps are the board values.
 */
export const deviceCardStyles = css`
  /* P4-CHO-28: the header name is one line, then an ellipsis (the media and light card header). */
  h2 {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* GD8: the header icon fades its colour like the sensor card; the wrapper carries the colour and the transition. */
  .hband {
    display: flex;
    flex: none;
  }
  .hband + .titles {
    flex: 1;
  }

  /* P4-TOK-8: the battery pill, 44 high (the history button), radius 22, padding 0 14 0 12, gap 8, value 13/600 on the lc-btn surface. */
  .pill {
    height: ${DIAL.power}px;
    flex: none;
    box-sizing: border-box;
    border-radius: ${DIAL.power / 2}px;
    padding: 0 14px 0 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: ${DIAL.chip.value}px;
    font-weight: 600;
    white-space: nowrap;
  }

  /* P4-CON-D1: one .mpanel per section, 12 px between panels (SLIDER.row gap). */
  .body {
    display: flex;
    flex-direction: column;
    gap: ${SLIDER.row.gap}px;
  }

  /* P4-TOK-10: the collapsible section head, a button with the .mhead type, 44 high, padding 0 10. */
  .shead {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: ${MENU.row.height}px;
    padding: 0 10px;
    border: none;
    border-radius: ${MENU.row.radius}px;
    background: none;
    font: inherit;
    font-size: ${MENU.head.size}px;
    font-weight: ${MENU.head.weight};
    color: var(--lc-menu-head);
    text-align: start;
    cursor: pointer;
  }
  /* The ring inside the head, as the menu rows' (menuStyles .mitem:focus-visible). */
  .shead:focus-visible {
    outline: ${FOCUS.width}px solid ${unsafeCSS(FOCUS.color)};
    outline-offset: -${FOCUS.width}px;
  }
  .shead .cnt {
    font-weight: 500;
    color: var(--lc-fg2);
  }
  /* CHEVRON at the menu check size and stroke (16 / 2.4), turned 90 degrees when open; no animation (GD12). */
  .chev {
    flex: none;
    width: ${MENU.check.size}px;
    height: ${MENU.check.size}px;
    margin-inline-start: auto;
    fill: none;
    stroke: currentColor;
    stroke-width: ${MENU.check.stroke};
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .chev.open {
    transform: rotate(90deg);
  }
  /* Closed, the chevron points to the inline end: mirrored in right-to-left pages. */
  .chev:dir(rtl):not(.open) {
    transform: scaleX(-1);
  }
  /* A collapsed section: its rows are removed and the fold is inert, so only the head is drawn (GD12). */
  .fold[inert] {
    display: none;
  }

  .ricon {
    flex: none;
  }
  .ricon.un {
    opacity: ${unsafeCSS(DISABLED_OPACITY)};
  }
  .rspark {
    display: flex;
    flex: none;
  }
  /* P4-TOK-9: the value cell, 13/600, end aligned, one line, at most 52 %, one ellipsis; the name shrinks first. */
  .val {
    flex: none;
    min-width: 0;
    max-width: 52%;
    text-align: end;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* DV-7: below 230 px the row sparkline is not drawn; the name keeps room and the value shrinks before the row spills. */
  .tiny .mlabel {
    min-width: 8ch;
  }
  .tiny .val {
    flex: 0 1 auto;
  }
  /* DV-7: the header never spills out of a narrow card: the buttons wrap under the icon and title. */
  .tiny header {
    flex-wrap: wrap;
  }
  .tiny header .titles {
    flex: 1 1 6ch;
    min-width: 6ch;
  }
  .tiny header .actions {
    margin-inline-start: auto;
  }
  /* DV-4: a device with no row to show says so, in the subline size and fg2. */
  .empty {
    padding: 6px 10px;
    font-size: ${DIAL.sub}px;
    color: var(--lc-fg2);
  }

  /* P4-CHO-33: the unavailable word in fg2. */
  .val.un {
    color: var(--lc-fg2);
  }
`;
