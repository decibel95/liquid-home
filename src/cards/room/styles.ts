import { css, unsafeCSS } from 'lit';
import { DIAL, DISABLED_OPACITY, UNAVAILABLE_POWER_OPACITY } from '@decibel95/liquid-core';

/**
 * What the room card adds to the cluster chrome (liquid-core `clusterChrome`, which also carries the room value block
 * `.room .rv` of the gate 2 prototype, CHO-12), from the gate 2 prototype's room card (lh-proto index.html,
 * `buildRoom`). No sizes of its own: type, radius and spacing come from the cluster.
 */
export const roomStyles = css`
  /* The card takes focus programmatically when the chip that opened the sheet is gone: no ring on the box itself. */
  .cluster:focus {
    outline: none;
  }
  /*
   * Prototype header: title and summary on the left, the power button on the right, on one line. The cluster header
   * wraps its summary under the title on a baseline; the room header keeps one row (the cluster's gaps).
   */
  header {
    align-items: center;
    flex-wrap: nowrap;
  }
  h2 {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sum {
    white-space: nowrap;
  }
  /* The header power button is the cluster's round 44px step button. */
  .power {
    flex: none;
    color: var(--lc-fg);
  }
  /* CHO-11: an unavailable light's tile at the power opacity, its controls at the disabled opacity. */
  .room.unavail,
  .power:disabled {
    opacity: ${unsafeCSS(UNAVAILABLE_POWER_OPACITY)};
  }
  .mode:disabled {
    opacity: ${unsafeCSS(DISABLED_OPACITY)};
  }
  .mode[hidden] {
    display: none;
  }
  /* ICO-8: Previous is skip-forward mirrored, in RTL too (transport icons keep their direction), as the media card. */
  svg.mirror {
    transform: scaleX(-1);
  }
  /*
   * A cover or fan tile can show a word as its value (Closed, Opening, a preset). It never grows the tile: the
   * cluster value size, then an ellipsis (P2-CHO-6); the footer and the tile name still carry the whole word. Only the
   * x axis clips: the core value has line-height 1, so a y clip would cut the tails of p, g and y.
   */
  .room .big {
    min-width: 0;
    overflow-x: clip;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /*
   * The sensor line under the title row (P4-TOK-11): icon 14 stroke 2, text 13 fg2, 5 between icon and text, 16 between
   * items, 6 under the title row. The wrapper exists only when there is a line, so a room without one keeps its 0.4 header.
   */
  .rtl {
    min-width: 0;
    flex: 1;
  }
  .rs {
    display: flex;
    flex-wrap: wrap;
    gap: 0 16px;
    margin-top: 6px;
    font-size: ${unsafeCSS(DIAL.sub)}px;
    color: var(--lc-fg2);
  }
  .rsi {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }
  .rsi svg {
    flex: none;
  }
  /*
   * Alert chips: core chipStyles (one chip, key 11 fg3, value 13/600) in the rhythm of the room tiles (one column
   * below 440px, two from 440px, three from 720px, the cluster breakpoints). Text stays fg; only the icon takes the alert colour.
   */
  .chips.alerts {
    grid-template-columns: minmax(0, 1fr);
  }
  .chip-icon {
    display: flex;
    flex: none;
  }
  @container (min-width: 440px) {
    .chips.alerts {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
  }
  @container (min-width: 720px) {
    .chips.alerts {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
`;
