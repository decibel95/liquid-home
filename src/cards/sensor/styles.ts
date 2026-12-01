import { css, unsafeCSS } from 'lit';
import { CLUSTER, CLUSTER_ICON, DIAL, DISABLED_OPACITY, TILE } from '@decibel95/liquid-core';

/**
 * What the sensor card adds to the dial chrome, the header icon rules and the light card readout (liquid-core
 * `dialChrome`, `sparklineStyles`, `bandMotion`; Home `headerIconStyles`, `lightCardStyles`). The gate 1 boards
 * SensorCardDark and SensorCardLight (P4-TOK-12): header, then the body with the readout and the 64 px card
 * sparkline at the 14 px body gap. The readout steps down for long values (P4-TOK-7, P4-CHO-11): 18cqw/200 with the
 * unit at 7cqw (TOK-20), step M 44/200 (CLUSTER.value.wide) with the unit 18/300, step S 24/300/-0.03em (TILE.value)
 * in two lines with one ellipsis and the unit 13/300 (DIAL.sub). Every size is a liquid-core token; the small unit
 * offsets are the canvas values.
 */
export const sensorCardStyles = css`
  /* The band colour sits on this wrapper (it carries bandMotion's .band-motion); the icon inherits it. */
  .hband {
    display: flex;
    flex: none;
  }
  .hband + .titles {
    flex: 1;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: ${CLUSTER.gap.narrow}px;
    min-width: 0;
  }

  /* READOUT: value and unit; the value text is always fg, never a band colour (P4-TOK-12). */
  .rd {
    display: flex;
    align-items: flex-start;
    min-width: 0;
  }
  /* P4-CHO-33: an unavailable or unknown readout "--" at the disabled opacity. */
  .rd.un {
    opacity: ${unsafeCSS(DISABLED_OPACITY)};
  }
  /*
   * One line clipped at the side only: at line-height 1 a vertical clip would cut the descenders of a word readout
   * ("Not charging"). The two-line step below clips both ways (line-clamp needs it).
   */
  .big {
    min-width: 0;
    overflow-x: clip;
    overflow-y: visible;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* SN-3: a very long unit shrinks and ends in an ellipsis, at most half the readout, so it never squeezes the value. */
  .unit {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 50%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .big.m {
    font-size: ${CLUSTER.value.wide}px;
  }
  /*
   * P4-TOK-7 (18/300): the unit reuses the core cluster .deg wide rule (18 px, margin-top 4; liquid-core dist/chrome.js
   * around :893-896). Core exports no font token for it, so the value is CLUSTER_ICON.step.size (also 18).
   * Core follow-up: export a CLUSTER unit token.
   */
  .unit.m {
    font-size: ${CLUSTER_ICON.step.size}px;
    margin-top: 4px;
  }
  .big.s {
    font-size: ${TILE.value.size}px;
    font-weight: ${TILE.value.weight};
    letter-spacing: ${unsafeCSS(TILE.value.letterSpacing)};
    line-height: 1.2; /* SensorVariants board value (P4-TOK-7); core has no 1.2 token */
    overflow: hidden;
    white-space: normal;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow-wrap: anywhere;
  }
  .unit.s {
    font-size: ${DIAL.sub}px;
    margin-top: 3px;
  }
`;
