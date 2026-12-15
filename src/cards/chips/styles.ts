import { css } from 'lit';

/** The chips row (P7-TOK-2, P7-CHO-3 A): the badges in a flex row, gap 8, wrapping to the next line. No glass of its own. */
export const chipsCardStyles = css`
  :host {
    display: block;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
`;
