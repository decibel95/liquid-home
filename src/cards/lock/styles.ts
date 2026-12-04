import { css } from 'lit';
import { BADGE, READOUT, TILE } from '@decibel95/liquid-core';

/**
 * What the lock card adds to the dial chrome (liquid-core `dialChrome`: card, header, `.modes` and `.mode` word
 * buttons, `.alert`, `.press`), the shared header icon, the light card readout and the sensor card body and step-down
 * ladder (P4-TOK-7, P4-CHO-11, P5-CHO-29). Boards: LockCard (gate 1), prototype section 4 (gate 2).
 */
export const lockCardStyles = css`
  :host {
    display: block;
  }

  /* P5-TOK-11: a state word keeps its descenders (READOUT.wordLine); the 24 px two-line step keeps its own 1.2. */
  .big:not(.s) {
    line-height: ${READOUT.wordLine};
  }

  /*
   * B3/F2: one button per row when a word of the side-by-side row would be cut (measured in the card). The chips keep
   * the dial chrome size and gap. The inline column template of the row is overridden here.
   */
  .modes.stack {
    grid-template-columns: minmax(0, 1fr) !important;
  }

  /*
   * The DV-7 narrow header (device card): the buttons wrap under the icon and title, and the name keeps at least 6ch,
   * so the name and the updated line never collapse to a few pixels at 148 px.
   */
  header {
    flex-wrap: wrap;
  }
  header .titles {
    flex: 1 1 6ch;
    min-width: 6ch;
  }
  header .actions {
    margin-inline-start: auto;
  }
  /*
   * Stacked buttons mean a card of about 148 to 168 px: the icon and the buttons share the first line and the name and
   * the updated line take the full width below them (the DV-7 wrap with the titles as the last item).
   */
  .lc.stack header .titles {
    flex-basis: 100%;
    order: 2;
  }

  /*
   * P5-CHO-23 A: the code field in the editor field style (core editorStyles: the .field column, the 12/500 .lbl and the
   * input rule: 40 high, radius 10, the HA theme surface and text). The opaque field on glass is the recorded P5-CON-8 (c)
   * gap; it gets the core focus ring (focusRing, TOK-19) instead of a 3:1 outline.
   */
  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .flbl {
    /* editorStyles .lbl is 12/500; core exports no field token, TILE.compact.sub.size is the same 12. Core follow-up. */
    font-size: ${TILE.compact.sub.size}px;
    font-weight: 500;
    color: var(--lc-fg2);
  }
  .fin {
    box-sizing: border-box;
    width: 100%;
    min-height: 40px;
    /* editorStyles input radius 10; core exports no field token, BADGE.name is the same 10. Core follow-up. */
    border-radius: ${BADGE.name}px;
    border: 1px solid var(--divider-color);
    background: var(--card-background-color);
    color: var(--primary-text-color);
    font: inherit;
    padding: 0 12px;
  }

  /* Visually hidden live text (the core tile chrome .sr rules). */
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
`;
