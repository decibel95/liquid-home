import { css } from 'lit';

/**
 * The heading row (P7-TOK-3, P7-CHO-4 A): type on the dashboard background, no glass. Title 22 / 600 and subtitle 15 / 600
 * with the tile's tracking, the icon 18 / 2 in fg2, the chevron 16 in fg2, the whole row at least 44 high.
 */
export const headingCardStyles = css`
  :host {
    display: block;
  }
  .heading {
    font-family: 'Liquid Inter', 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
    color: var(--lc-fg);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    width: 100%;
  }
  .t {
    margin: 0;
    font: inherit;
    min-width: 0;
  }
  .hdl {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    min-height: 44px;
    color: inherit;
    font: inherit;
    text-align: start;
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    border-radius: 8px;
  }
  .hdl.static {
    cursor: default;
  }
  .label {
    font-size: 22px;
    font-weight: 600;
    letter-spacing: -0.02em;
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .subtitle .label {
    font-size: 15px;
  }
  .gl {
    display: flex;
    flex: none;
    color: var(--lc-fg2);
  }
  .gl svg {
    width: 18px;
    height: 18px;
    stroke-width: 2;
  }
  .chev svg {
    width: 16px;
    height: 16px;
    transform: rotate(-90deg);
  }
  .side {
    margin-inline-start: auto;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    align-items: center;
    min-width: 0;
  }
  .text,
  .fig {
    font-size: 13px;
    color: var(--lc-fg2);
    white-space: nowrap;
  }
  .fig {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .fig svg {
    width: 16px;
    height: 16px;
    stroke-width: 2;
  }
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
