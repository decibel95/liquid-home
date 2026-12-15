import { css, unsafeCSS } from 'lit';
import { CHOICE, DISABLED_OPACITY, menuStyles, MENU } from '@decibel95/liquid-core';

/**
 * What the to-do card adds to the shared card chrome (P7-COL-8, P7-TOK-12, P7-CHO-18 A, P7-CHO-19 A, P7-CON-5): the core
 * menu panel (`menuStyles`) holds the item rows (MENU.row: 44 high, radius 12, 13 px), each with the 24 px check circle,
 * the summary, the due date and the remove cross (a 44 px target, shown on hover or focus-within, always on touch). The add
 * field is 44 high with radius 16; the Completed header is 12/600 and collapsed by default.
 */
export const todoCardStyles = css`
  ${menuStyles}
  :host {
    display: block;
  }
  .lc.una {
    opacity: ${unsafeCSS(DISABLED_OPACITY)};
  }
  header .hicon {
    color: var(--lc-fg2);
  }
  header .hicon svg {
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  header .titles h2 {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .power svg,
  .rmv svg,
  .exp svg {
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .power:disabled {
    opacity: ${unsafeCSS(DISABLED_OPACITY)};
  }
  .power.on {
    background: var(--lc-btn-on);
    border-color: var(--lc-btn-on-edge);
  }
  .add {
    box-sizing: border-box;
    height: 44px;
    border-radius: ${CHOICE.chip.radius}px;
    padding: 0 6px 0 14px;
    display: flex;
    align-items: center;
    gap: 8px;
    background: var(--lc-btn);
    border: 1px solid var(--lc-btn-edge);
  }
  .add input {
    flex: 1;
    min-width: 0;
    height: 42px;
    background: none;
    border: none;
    outline: none;
    color: var(--lc-fg);
    font: inherit;
    font-size: ${MENU.row.size}px;
  }
  .add:focus-within {
    outline: 2px solid var(--lc-bright);
    outline-offset: 2px;
  }
  .row {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: ${MENU.row.height}px;
    padding: 6px 10px;
    border-radius: ${MENU.row.radius}px;
    font-size: ${MENU.row.size}px;
    color: var(--lc-fg);
    min-width: 0;
  }
  .row .ml {
    flex: 1 1 auto;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .row.done .ml {
    color: var(--lc-fg2);
    text-decoration: line-through;
  }
  .row .mg {
    flex: none;
    color: var(--lc-fg2);
    font-size: 12px;
    white-space: nowrap;
  }
  .row .mg.overdue {
    color: var(--lc-warn);
  }
  .row.empty {
    color: var(--lc-fg2);
  }
  .row.empty svg {
    width: 16px;
    height: 16px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .tck {
    position: relative;
    width: 24px;
    height: 24px;
    flex: none;
    box-sizing: border-box;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    border: 1.9px solid var(--lc-fg2);
    background: none;
    color: var(--lc-bright);
  }
  /* A 44 px target around the 24 px circle. */
  .tck::after {
    content: '';
    position: absolute;
    inset: -10px;
  }
  .tck svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .tck:disabled {
    cursor: default;
  }
  /* The remove cross: a 44 px target that hangs 6 px / 8 px into the row padding, hidden until the row is hovered or focused. */
  .rmv {
    width: 44px;
    height: 44px;
    flex: none;
    margin: -6px -8px -6px 0;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border: none;
    background: none;
    color: var(--lc-fg2);
    opacity: 0;
    transition: opacity 0.2s;
  }
  .row:hover .rmv,
  .row:focus-within .rmv {
    opacity: 1;
  }
  @media (hover: none) {
    .rmv {
      opacity: 1;
    }
  }
  .mhead {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .exp {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 10px;
    border: none;
    background: none;
    text-align: start;
    font-size: 12px;
    font-weight: 600;
    color: var(--lc-menu-head);
  }
  .exp .k {
    color: var(--lc-fg2);
    font-weight: 500;
  }
  .exp .chev {
    margin-inline-start: auto;
    display: flex;
    color: var(--lc-fg2);
  }
  .clr {
    flex: none;
    min-height: 44px;
    padding: 0 10px;
    border: none;
    background: none;
    font-size: 12px;
    font-weight: 600;
    color: var(--lc-fg2);
  }
  .alert {
    margin: 0;
  }
  @media (prefers-reduced-motion: reduce) {
    .rmv {
      transition: none;
    }
  }
`;
