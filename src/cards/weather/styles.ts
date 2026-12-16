import { css, unsafeCSS } from 'lit';
import { DIAL, FOCUS, MENU, READOUT, SLIDER, TILE, UNAVAILABLE_POWER_OPACITY } from '@decibel95/liquid-core';

/**
 * What the weather card adds to the dial chrome (P7-TOK-9, the Weather board and the gate 2 prototype `.wx` rules;
 * Liquid Home 1.1: the card fills its cell at any width, a small card below 200 px, lines that wrap, the narrow head
 * forms and the daily row tiers of src/weather/layout.ts):
 * the head with the clock (READOUT value, 60 / 200 at a 340 content box) and the conditions, the rain block (44 high
 * in a MENU.panel), the hourly strip (six columns) and the daily rows (MENU.row 44 with a SLIDER.thin range: 4 high,
 * radius 2). Monochrome (P7-COL-7): icons in fg, bars and ranges in the neutral `--_n` the card sets, the today dot
 * lc-bright. Sizes are liquid-core tokens; the small type and offsets are the board's.
 */
export const weatherCardStyles = css`
  /* As high as the grid cell, so fixed rows give the card a height to fit into (auto rows: as high as the content). */
  :host {
    display: block;
    height: 100%;
  }
  /* The card fills its cell at every width (1.1: the layout follows the card width, not the dial's 444 cap). */
  .lc {
    max-width: none;
  }
  /* Below 200 px card width (the prototype's .wxc.sm): the small padding, gap and radius. */
  .lc.sm {
    padding: 14px;
    gap: 12px;
    --lc-radius-default: 32px;
  }
  /* Fixed rows: the cell's height; what does not fit is dropped by the card (W-10), never scrolled. */
  .lc.fixed {
    height: 100%;
  }
  /*
   * No part shrinks to fit (the scrolling strip would take all the shrink, squashed, and nothing would ever overflow):
   * the content overflows and the card drops parts instead.
   */
  .lc.fixed > * {
    flex-shrink: 0;
  }

  /* Screen reader only (core's visually hidden .sr rule, as tileChrome and clusterChrome have it; dialChrome does not). */
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
  }

  /*
   * Head: clock and date left, the conditions right. The clock keeps its width (a 12 hour "2:54 PM" too) at the size
   * the layout sets (28 % of the content, 40 to 60 px); the conditions take what is left, never less than the icon and
   * the temperature: when that does not fit they wrap under the clock. The lines below them wrap (W-1 A), never cut.
   */
  .head {
    container-type: inline-size;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
  }
  .clk {
    flex: none;
  }
  .clock {
    font-size: ${unsafeCSS(READOUT.value.size)};
    font-weight: ${READOUT.value.weight};
    letter-spacing: ${unsafeCSS(READOUT.value.letterSpacing)};
    line-height: 1;
    white-space: nowrap;
  }
  .date {
    font-size: ${DIAL.sub}px;
    color: var(--lc-fg2);
    margin-top: 6px;
    white-space: nowrap;
  }

  /* The conditions: icon and temperature (24 or 28, inline from the layout) / 300, then lines of 13 fg2. */
  .cond {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
    flex: 1 1 0;
    text-align: end;
    border-radius: ${MENU.row.radius}px;
  }
  /* A tap target is at least one MENU row high (44). */
  .cond.tap,
  header.tap,
  .stk.tap {
    min-height: ${MENU.row.height}px;
    cursor: pointer;
  }
  .nowt {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 28px;
    font-weight: ${TILE.value.weight};
    letter-spacing: ${unsafeCSS(TILE.value.letterSpacing)};
    line-height: 1;
    white-space: nowrap;
  }
  /*
   * No width of their own (inline-size containment): the lines take the column's width and never widen it. W-1 A: they
   * wrap over more lines, balanced, never cut ("Cloudy, feels like 4°" was cut at every width in 1.0).
   */
  .nows {
    contain: inline-size;
    align-self: stretch;
    font-size: ${DIAL.sub}px;
    line-height: 17px;
    color: var(--lc-fg2);
    white-space: normal;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  /* 100 to 129 px card width: the conditions stacked, start aligned; below 100 the icon and temperature alone. */
  .stk {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    min-width: 0;
    border-radius: ${MENU.row.radius}px;
  }
  .stk .nows {
    contain: none;
    align-self: auto;
  }
  .stk.cmp {
    justify-content: center;
  }
  /* The stacked temperature (the prototype's stk span): one line, 300, never cut (the card shrinks a long one). */
  .stemp {
    font-weight: ${TILE.value.weight};
    letter-spacing: ${unsafeCSS(TILE.value.letterSpacing)};
    line-height: 1;
    white-space: nowrap;
  }
  .una {
    opacity: ${unsafeCSS(UNAVAILABLE_POWER_OPACITY)};
  }
  /* Without the clock: the sensor card header with the temperature at the end. */
  header .htemp {
    flex: none;
    font-size: 28px;
    font-weight: ${TILE.value.weight};
    letter-spacing: ${unsafeCSS(TILE.value.letterSpacing)};
    line-height: 1;
  }
  header .hicon + .titles {
    flex: 1;
  }
  /* The condition line under the name wraps too (W-1 A); the name keeps one line. */
  header .titles {
    min-width: 0;
  }
  header .sub {
    overflow: visible;
    line-height: 17px;
    white-space: normal;
    text-wrap: balance;
  }
  header h2 {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .sm header h2 {
    font-size: 17px;
  }

  /* MENU.panel: the rain block and the notice rows. */
  .mpanel {
    display: flex;
    flex-direction: column;
    gap: ${MENU.row.gap}px;
    padding: ${MENU.panel.padding}px;
    border-radius: ${MENU.panel.radius}px;
    background: var(--lc-menu-panel);
    box-shadow: inset 0 0 0 ${SLIDER.edge.width}px ${unsafeCSS(SLIDER.edge.color)};
  }
  .mpanel.rainp {
    gap: 0;
  }
  .mhead {
    padding: 6px 10px 2px;
    font-size: ${MENU.head.size}px;
    font-weight: ${MENU.head.weight};
    color: var(--lc-menu-head);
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
    color: var(--lc-fg2);
  }
  .rain {
    display: flex;
    align-items: flex-end;
    gap: 3px;
    height: 44px;
    padding: 0 10px;
  }
  .rain i {
    flex: 1 1 0;
    border-radius: ${SLIDER.thin.radius}px ${SLIDER.thin.radius}px 0 0;
    background: var(--_n);
  }
  .rain i.z {
    background: var(--lc-track);
  }
  .rainp {
    container-type: inline-size;
  }
  .raxis {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 4px 10px;
    font-size: ${MENU.head.size}px;
    color: var(--lc-fg2);
    white-space: nowrap;
  }
  /* A narrow block (below the tile's controls step) keeps only Now and +60: four times do not fit side by side. */
  @container (max-width: ${TILE.controlsBelow}px) {
    .raxis .mid {
      display: none;
    }
  }

  /* Hourly strip: six columns; more scroll sideways (52 px a column). */
  .hours {
    display: flex;
    padding: 10px 0;
    border-top: 1px solid var(--lc-line);
    border-bottom: 1px solid var(--lc-line);
  }
  /* Scrolls by touch, wheel and keyboard (it takes focus); no visible scrollbar under the strip. */
  .hours.scroll {
    overflow-x: auto;
    scrollbar-width: none;
  }
  .hours.scroll::-webkit-scrollbar {
    display: none;
  }
  /* The scrolling strip takes keyboard focus (arrow keys scroll it): the core focus ring. */
  .hours.scroll:focus-visible {
    outline: ${FOCUS.width}px solid ${unsafeCSS(FOCUS.color)};
    outline-offset: ${FOCUS.offset}px;
  }
  .hours.scroll .hr {
    flex: 0 0 52px;
  }
  .hr {
    flex: 1 1 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .hr .ht,
  .hr .hp {
    font-size: ${MENU.head.size}px;
    color: var(--lc-fg2);
    white-space: nowrap;
  }
  .hr .hp {
    min-height: 15px;
  }
  .hr .hv {
    font-size: ${MENU.row.size}px;
    font-weight: 600;
  }

  /* Daily rows: MENU.row 44, one range scale for all rows. */
  /*
   * The daily rows share one grid (each row a subgrid), so the day column is as wide as the longest day name
   * ("Vandaag", "Aujourd'hui"), at least the board's 52, and the range bars of all rows stay aligned.
   */
  .days {
    display: grid;
    grid-template-columns: minmax(52px, max-content) 18px 34px minmax(30px, max-content) 1fr minmax(30px, max-content);
    column-gap: 8px;
    row-gap: ${MENU.row.gap}px;
    margin: -6px 0;
    /* On the grid, not the rows: a subgrid's padding would come out of its first and last tracks. */
    padding: 0 10px;
  }
  .day {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: center;
    min-height: ${MENU.row.height}px;
    font-size: ${MENU.row.size}px;
  }
  /* Without subgrid (older engines): each row its own grid with the board's fixed columns, one readable line. */
  @supports not (grid-template-columns: subgrid) {
    .days {
      padding: 0;
    }
    .day {
      grid-template-columns: 52px 18px 34px 30px 1fr 30px;
      gap: 8px;
      padding: 0 10px;
    }
  }
  /* W-5 A below 294 px card width: without the chance column (tier 1), below 234 also without the bar (tier 0). */
  .days.t1 {
    grid-template-columns: minmax(0, 58px) 18px 28px minmax(0, 1fr) 28px;
    column-gap: 6px;
    padding: 0 6px;
  }
  .days.t0 {
    grid-template-columns: minmax(0, 1fr) 18px 26px 26px;
    column-gap: 5px;
    padding: 0;
  }
  @supports not (grid-template-columns: subgrid) {
    .days.t1 .day {
      grid-template-columns: minmax(0, 58px) 18px 28px minmax(0, 1fr) 28px;
      gap: 6px;
      padding: 0 6px;
    }
    .days.t0 .day {
      grid-template-columns: minmax(0, 1fr) 18px 26px 26px;
      gap: 5px;
      padding: 0;
    }
  }
  .day .dn {
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .day .dp {
    font-size: ${MENU.head.size}px;
    color: var(--lc-fg2);
    text-align: end;
  }
  .day .lo {
    color: var(--lc-fg2);
    text-align: end;
  }
  .day .hi {
    font-weight: 600;
    text-align: end;
  }
  .rng {
    position: relative;
    height: 4px;
    border-radius: ${SLIDER.thin.radius}px;
    background: var(--lc-track);
  }
  .rng b {
    position: absolute;
    top: 0;
    bottom: 0;
    min-width: 4px;
    border-radius: ${SLIDER.thin.radius}px;
    background: var(--_n);
  }
  .rng s {
    position: absolute;
    top: -3px;
    width: 10px;
    height: 10px;
    margin-left: -5px;
    border-radius: 50%;
    background: var(--lc-bright);
    box-shadow: 0 0 0 ${SLIDER.thin.radius}px var(--lc-bg);
  }
`;
