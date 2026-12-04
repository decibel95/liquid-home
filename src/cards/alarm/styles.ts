import { css } from 'lit';
import { CLUSTER } from '@decibel95/liquid-core';

/**
 * What the alarm card adds to the lock card's rules (dial chrome, header icon, light card readout, sensor card body
 * and step-down ladder, the P5-TOK-11 word line, the code field and `.sr`) and the core keypad styles. Only the entry
 * column: the keypad or the password field with its submit word button, at the body gap (the AlarmCard board .kp gap,
 * CLUSTER.gap.narrow). Boards: AlarmCard (gate 1), prototype section 3 (gate 2).
 */
export const alarmCardStyles = css`
  :host {
    display: block;
  }

  /* The keypad stretches to the body width (its inline-size container collapses in a shrink-to-fit parent). */
  .entry {
    display: flex;
    flex-direction: column;
    gap: ${CLUSTER.gap.narrow}px;
    min-width: 0;
  }
`;
