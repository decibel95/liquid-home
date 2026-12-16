import { css, unsafeCSS } from 'lit';
import { DIAL, DISABLED_OPACITY, THEME_VARS, TILE, UNAVAILABLE_POWER_OPACITY } from '@decibel95/liquid-core';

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

  /*
   * The compact layout (1.0, P7-CHO-20 A): one tile, on the outer section's own glass (the cluster's, one backdrop filter) with the tile's radius and spacing. 56 high
   * without figures and alert (the compact tile: slot 36, name 13/600), else 120 = 10 + 50 + 6 + 44 + 10 (the default
   * tile: slot 50, name 16/600). The tile is its own container, so below 282 px the 120 tile takes the compact head.
   */
  .cluster.ctile {
    justify-content: center;
    gap: ${TILE.default.rowGap}px;
    padding: ${unsafeCSS(TILE.default.paddingWide)};
    height: ${TILE.default.height}px;
    border-radius: var(${unsafeCSS(THEME_VARS.radius)}, ${TILE.radius}px);
  }
  .cluster.ctile.small {
    height: ${TILE.compact.height}px;
    padding: ${unsafeCSS(TILE.compact.padding)};
  }
  .chd {
    display: flex;
    align-items: center;
    gap: 14px;
    height: ${TILE.default.headRow}px;
    flex: none;
  }
  .small .chd {
    height: auto;
    gap: ${TILE.compact.gap}px;
  }
  .cslot {
    box-sizing: border-box;
    flex: none;
    width: ${TILE.power.size}px;
    height: ${TILE.power.size}px;
    border-radius: ${TILE.power.radius}px;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--lc-btn-edge);
    background: var(--lc-btn);
    color: var(--lc-fg2);
  }
  .small .cslot {
    width: ${TILE.compact.slot}px;
    height: ${TILE.compact.slot}px;
    border-radius: ${TILE.compact.slotRadius}px;
  }
  /* The half width slot is the lights button: a 44 px target even at 36 (an invisible inset, as the tile's slot). */
  button.cslot {
    cursor: pointer;
    color: var(--lc-fg);
  }
  button.cslot:disabled {
    opacity: ${unsafeCSS(UNAVAILABLE_POWER_OPACITY)};
    cursor: default;
  }
  .small button.cslot::after {
    content: '';
    position: absolute;
    inset: -${TILE.compact.touchInset}px;
  }
  .small button.cslot {
    position: relative;
  }
  .cbody {
    flex: 1 1 auto;
    min-width: 0;
    min-height: ${TILE.step}px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    padding: 0;
    margin: 0;
    border: none;
    background: none;
    font: inherit;
    color: inherit;
    text-align: start;
    cursor: pointer;
    border-radius: ${TILE.bodyRadius}px;
  }
  .small .cbody {
    gap: ${TILE.compact.sub.gap}px;
  }
  .cname {
    display: flex;
    align-items: center;
    min-width: 0;
    font-size: ${TILE.name.size}px;
    font-weight: ${TILE.name.weight};
    letter-spacing: ${unsafeCSS(TILE.name.letterSpacing)};
    line-height: 20px;
  }
  .cname .cw {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .cname svg {
    flex: none;
    margin-inline-start: 4px;
    color: var(--lc-fg2);
  }
  .csub {
    font-size: ${TILE.sub}px;
    color: var(--lc-fg2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .small .cname {
    font-size: ${TILE.compact.name.size}px;
    line-height: ${TILE.compact.name.line}px;
  }
  .small .csub {
    font-size: ${TILE.compact.sub.size}px;
    line-height: ${TILE.compact.sub.line}px;
  }
  /* The lights power: the cluster's round 44 px step button; tinted in the neutral inline while a light is on. */
  .cpower {
    flex: none;
    color: var(--lc-fg);
  }
  .cpower:disabled {
    opacity: ${unsafeCSS(UNAVAILABLE_POWER_OPACITY)};
  }
  .cr2 {
    height: ${TILE.default.controlRow}px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
  }
  .cfig {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
    overflow: hidden;
    font-size: ${TILE.sub}px;
    font-weight: 500;
    color: var(--lc-fg2);
  }
  /* The one alert: a 44 px pill; the glyph takes the alert or warn colour, the text stays fg. Half width: the glyph alone. */
  .cpill {
    margin-inline-start: auto;
    flex: none;
    height: ${TILE.step}px;
    box-sizing: border-box;
    border-radius: ${TILE.step / 2}px;
    padding: 0 14px 0 12px;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font: inherit;
    font-size: ${TILE.sub}px;
    font-weight: 600;
    white-space: nowrap;
    color: var(--lc-fg);
    cursor: pointer;
    border: 1px solid var(--lc-btn-edge);
    background: var(--lc-btn);
  }
  /* Rows 1 (K-1 D): the alert is a 44 px button in the head row; under 130 px it takes the place of the 36 px lights slot. */
  .calert {
    flex: none;
    color: var(--lc-fg);
  }
  .calert.slotalert {
    margin-inline-start: -4px;
  }
  .none {
    font-size: ${TILE.sub}px;
    color: var(--lc-fg2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* Only in a sections grid cell (HA's layout 'grid'): there the cell's rows give the tile its height. */
  :host([compact][grid]) {
    height: 100%;
  }
  .cpill.glyph {
    width: ${TILE.step}px;
    padding: 0;
    justify-content: center;
  }
  @container (width < ${TILE.default.compactHeadBelow}px) {
    .cluster.ctile:not(.small) {
      padding: ${unsafeCSS(TILE.default.padding)};
    }
    .ctile:not(.small) .chd {
      gap: ${TILE.compact.gap}px;
    }
    .ctile:not(.small) .cslot {
      width: ${TILE.compact.slot}px;
      height: ${TILE.compact.slot}px;
      border-radius: ${TILE.compact.slotRadius}px;
    }
    .ctile:not(.small) .cname {
      font-size: ${TILE.compact.name.size}px;
      line-height: ${TILE.compact.name.line}px;
    }
    .ctile:not(.small) .csub {
      font-size: ${TILE.compact.sub.size}px;
      line-height: ${TILE.compact.sub.line}px;
    }
  }
`;
