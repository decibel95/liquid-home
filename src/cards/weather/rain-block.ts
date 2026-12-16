import { css, html, nothing, svg, type TemplateResult } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import { LH_ICONS } from '../../icons';
import { withUnit, type LangHass } from '../../sensors/format';
import {
  RAIN_HEIGHT,
  formatRainAmount,
  rainWindowText,
  type RainBarsView,
  type RainHeadlineView,
  type RainSummary,
  type RainView,
} from '../../weather/rain';

/** What the rain renderers need of the card: its text, its clock and the number locale. */
export interface RainRenderOptions {
  hass: LangHass | null | undefined;
  /** The card's translator: `weather.<key>` with variables. */
  t: (key: string, vars?: Record<string, string | number>) => string;
  /** A time in the HA zone and hour format. */
  time: (ms: number) => string;
  /** The number locale (numberLocale(hass)). */
  locale: string | string[] | undefined;
  /** The line only: the long window text ("next 2 hours", from 294 px card width) or the short one ("2 h"). */
  long?: boolean;
}

/** The headline of bars: dry, from, until or all hour, with the intensity word (the 1.0 text). */
function barsHead(summary: RainSummary, o: RainRenderOptions): string {
  if (summary.kind === 'dry') return o.t('rain.none');
  const intensity = o.t(`rain.${summary.intensity}`);
  if (summary.kind === 'hour') return o.t('rain.hour', { intensity });
  return o.t(`rain.${summary.kind}`, { time: o.time(summary.at), intensity });
}

function windowText(v: RainHeadlineView, long: boolean, o: RainRenderOptions): string {
  const w = rainWindowText(v.window, long);
  return o.t(`rain.${w.key}`, { n: w.n });
}

/** The block headline of a total: "Rain next 2 hours, light" or "Dry next 2 hours". */
function totalHead(v: RainHeadlineView, o: RainRenderOptions): string {
  const window = windowText(v, true, o);
  return v.dry || !v.intensity ? o.t('rain.dry', { window }) : o.t('rain.headline', { window, intensity: o.t(`rain.${v.intensity}`) });
}

/** The total with its unit as one text ("3,4 mm"), joined by HA's blank rule. */
function totalText(v: RainHeadlineView, o: RainRenderOptions): string {
  return withUnit(o.hass, formatRainAmount(v.total, v.totalUnit, o.locale), v.totalUnit);
}

/** The average with its own unit ("avg. 1,7 mm/h"), or '' without a rate entity or when dry. */
function averageText(v: RainHeadlineView, o: RainRenderOptions): string {
  if (!v.average) return '';
  return o.t('rain.avg', { value: withUnit(o.hass, formatRainAmount(v.average.value, v.average.unit, o.locale), v.average.unit) });
}

function bars(view: RainBarsView, o: RainRenderOptions): TemplateResult {
  const { block } = view;
  const s = block.summary;
  const head = barsHead(s, o);
  const summary = s.kind === 'dry' ? head : `${head}, ${o.t('rain.peak', { time: o.time(s.peak) })}`;
  return html`<div class="mpanel rainp">
    <div class="mhead">${head}</div>
    <div class="rain" role="img" aria-label=${o.t('rain.aria', { summary })}>
      ${block.bars.map((b) => html`<i class=${b.dry ? 'z' : ''} style=${styleMap({ height: `${Math.round((b.height / RAIN_HEIGHT) * 1000) / 10}%` })}></i>`)}
    </div>
    <div class="raxis" aria-hidden="true">
      <span>${o.t('now')}</span><span class="mid">${o.time(block.axis[1])}</span><span class="mid">${o.time(block.axis[2])}</span><span>${o.time(block.axis[3])}</span>
    </div>
  </div>`;
}

function headline(view: RainHeadlineView, o: RainRenderOptions): TemplateResult {
  const head = totalHead(view, o);
  const right = view.dry ? o.t('rain.noneExpected') : averageText(view, o);
  const pct = `${(view.meter * 100).toFixed(1)}%`;
  return html`<div class="mpanel rainp" role="group" aria-label=${`${head}, ${totalText(view, o)}`}>
    <div class="mhead">${head}</div>
    <div class="rvl">
      <span class="big">${formatRainAmount(view.total, view.totalUnit, o.locale)}</span><span class="u">${view.totalUnit}</span>${right ? html`<span class="g">${right}</span>` : nothing}
    </div>
    <div class="rmeter" aria-hidden="true"><b style=${styleMap({ width: pct })}></b></div>
  </div>`;
}

/**
 * The rain block (card width 302 px or more): the bars with their time axis, or the headline with the total, the
 * average and a thin meter. The meter is decorative; the words and figures carry the meaning (aria on the block).
 */
export function renderRainBlock(view: RainView, o: RainRenderOptions): TemplateResult {
  return view.mode === 'bars' ? bars(view, o) : headline(view, o);
}

/**
 * The rain on one line (a MENU.row: drop, text, total): bars give the headline without a total; a total gives
 * "Rain next 2 hours 3,4 mm" (long window, from 294 px) or "Rain 2 h 3,4 mm". Dry reads "Dry ..." with "0 mm".
 */
export function renderRainLine(view: RainView, o: RainRenderOptions): TemplateResult {
  const drop = svg`<svg class="i" width="16" height="16" viewBox="0 0 24 24" stroke-width="2" aria-hidden="true"><path d=${LH_ICONS.drop}></path></svg>`;
  if (view.mode === 'bars') {
    return html`<div class="mpanel"><div class="mrow rainl">${drop}<span class="rl">${barsHead(view.block.summary, o)}</span></div></div>`;
  }
  const window = windowText(view, o.long ?? false, o);
  const text = view.dry ? o.t('rain.dry', { window }) : o.t('rain.line', { window });
  return html`<div class="mpanel"><div class="mrow rainl">${drop}<span class="rl">${text}</span><span class="rv">${totalText(view, o)}</span></div></div>`;
}

/** The styles of the headline and the line. The bars, .mpanel, .mhead, .mrow, .rain and .raxis come from the card's styles. */
export const rainBlockStyles = css`
  .rvl {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 2px 10px 8px;
  }
  .rvl .big {
    font-size: 24px;
    font-weight: 300;
    letter-spacing: -0.03em;
    color: var(--lc-fg);
  }
  .rvl .u {
    font-size: 13px;
    color: var(--lc-fg2);
  }
  .rvl .g {
    margin-left: auto;
    font-size: 12px;
    color: var(--lc-fg2);
    text-align: end;
  }
  .rmeter {
    position: relative;
    height: 4px;
    margin: 0 10px 8px;
    border-radius: 2px;
    background: var(--lc-track);
  }
  .rmeter b {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 2px;
    background: var(--_n);
  }
  /* The prototype's .mrow .ml: the label in fg; the drop keeps the row's fg2. */
  .rainl .rl {
    flex: 1 1 auto;
    min-width: 0;
    color: var(--lc-fg);
  }
  .rainl .rv {
    flex: none;
    font-weight: 600;
    white-space: nowrap;
    color: var(--lc-fg);
  }
`;
