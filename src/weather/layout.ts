/**
 * The weather card at every width and height (Liquid Home 1.1, the Weather board "Gedrag per breedte" and the gate 2
 * prototype's wxPlan, mountWx and wxInfo, which win where the board differs). Pure: the card measures its own width
 * (and, with fixed rows, whether its content overflows) and asks this file what to draw. Every threshold is a card
 * width in px; a wider card never hides a part that a narrower one shows.
 */

/** Below this card width only the icon and the temperature show (W-1 C); the word is in the aria-label. */
export const COMPACT_BELOW = 100;
/** The clock, from this card width (W-3 A); between COMPACT_BELOW and this the conditions stack (icon, line, H and L). */
export const CLOCK_FROM = 130;
/** The daily rows, from this card width (W-5 A): day, icon, low and high. */
export const DAYS_FROM = 170;
/** The hourly strip, from this card width (three columns of HOUR_COLUMN on the content: 172 minus 2 x 14 is 144). */
export const HOURS_FROM = 172;
/** Below this card width the padding is SMALL_PAD, else PAD. */
export const SMALL_BELOW = 200;
/** The rain as one line, from this card width. */
export const RAIN_FROM = 230;
/** The daily rows gain the range bar from this card width (W-5 A); below it today reads short ("Vand."). */
export const DAY_BAR_FROM = 234;
/** The date under the clock, from this card width (W-3 A). */
export const DATE_FROM = 244;
/** The daily rows gain the chance column, and the rain line the long window text, from this card width. */
export const DAY_CHANCE_FROM = 294;
/** The temperature now is 28 px from this card width, 24 below. */
export const BIG_TEMP_FROM = 300;
/** The rain block (headline or bars), from this card width; narrower it is one line. */
export const RAIN_BLOCK_FROM = 302;

/** The card padding (the dial padding) and the padding of a small card. */
export const PAD = 22;
export const SMALL_PAD = 14;
/** The narrowest hourly column (W-4 A: as many as fit, up to six). */
export const HOUR_COLUMN = 48;
/** Above this many hours the strip scrolls sideways at its full count (as 1.0). */
export const HOURS_NO_SCROLL = 6;
/** The clock: 28 % of the content width, kept within 40 to 60 px (W-3 A). */
export const CLOCK_SHARE = 0.28;
export const CLOCK_MIN = 40;
export const CLOCK_MAX = 60;
/**
 * The temperature now (and its icon), in px: the compact head 24, the stacked head 28 (the prototype's stk sizes),
 * the clock head 24 below BIG_TEMP_FROM and 28 from it.
 */
export const TEMP_SMALL = 24;
export const TEMP_BIG = 28;

/** The parts that are on (after normalizeConfig). `rain`: show_rain, a rain_entity and a rain view to draw. */
export interface WeatherParts {
  clock: boolean;
  date: boolean;
  current: boolean;
  rain: boolean;
  hours: boolean;
  days: boolean;
}

/**
 * The head: `compact` icon and temperature only (a button with the word in its aria-label), `stack` the conditions
 * stacked without the clock, `clock` the clock (and the conditions when on), `header` the 1.0 header without the
 * clock (icon, name, condition line, temperature), `title` the name alone (W-8 A: clock and conditions both off).
 */
export type WeatherHead = 'compact' | 'stack' | 'clock' | 'header' | 'title';

/** The rain: the block, one line, or nothing. */
export type RainForm = 'block' | 'line' | 'none';

/** What the card draws at one width. */
export interface WeatherLayout {
  /** Card width, padding and content width (card width minus twice the padding). */
  width: number;
  pad: number;
  content: number;
  /** A small card (below SMALL_BELOW): the small padding, radius and gap. */
  small: boolean;
  head: WeatherHead;
  /** The clock shows (only in the `clock` head). */
  clock: boolean;
  /** The date under the clock. */
  date: boolean;
  /** The conditions now show (in any head but `title`). */
  current: boolean;
  /** The clock size in px. */
  clockPx: number;
  /** The temperature now (and its icon) in px. */
  tempPx: number;
  rain: RainForm;
  /** The rain line uses the long window text ("next 2 hours") instead of the short one ("2 h"). */
  rainLong: boolean;
  /** Hourly columns drawn; 0 hides the strip. */
  hours: number;
  /** The strip scrolls sideways (more than six hours wanted): every wanted hour, 52 px each. */
  scroll: boolean;
  days: boolean;
  /** The daily row form: 0 day, icon, low, high (today short); 1 with the range bar; 2 with the chance column too. */
  dayTier: 0 | 1 | 2;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The head at `width` for the parts that are on. */
function headOf(width: number, p: WeatherParts): WeatherHead {
  if (width < COMPACT_BELOW) return p.current ? 'compact' : 'title';
  if (width < CLOCK_FROM) return p.current ? 'stack' : 'title';
  if (p.clock) return 'clock';
  return p.current ? 'header' : 'title';
}

/**
 * The layout at card width `width` for the parts that are on, with `hoursWanted` hourly columns and the daily rows
 * (their count is the card's). The hourly strip shows as many 48 px columns as fit, up to the count; more than six
 * hours keep 1.0's sideways scroll at the full count.
 */
export function weatherLayout(width: number, p: WeatherParts, hoursWanted: number): WeatherLayout {
  const small = width < SMALL_BELOW;
  const pad = small ? SMALL_PAD : PAD;
  const content = width - 2 * pad;
  const head = headOf(width, p);
  const clock = head === 'clock';
  const scroll = hoursWanted > HOURS_NO_SCROLL;
  // From HOURS_FROM the content is at least 144: three columns always fit.
  const hoursOn = p.hours && width >= HOURS_FROM;
  return {
    width,
    pad,
    content,
    small,
    head,
    clock,
    date: clock && p.date && width >= DATE_FROM,
    current: p.current && head !== 'title',
    clockPx: clamp(Math.round(content * CLOCK_SHARE), CLOCK_MIN, CLOCK_MAX),
    tempPx: head === 'compact' ? TEMP_SMALL : head === 'stack' ? TEMP_BIG : width < BIG_TEMP_FROM ? TEMP_SMALL : TEMP_BIG,
    rain: !p.rain || width < RAIN_FROM ? 'none' : width < RAIN_BLOCK_FROM ? 'line' : 'block',
    rainLong: width >= DAY_CHANCE_FROM,
    hours: !hoursOn ? 0 : scroll ? hoursWanted : Math.min(hoursWanted, Math.floor(content / HOUR_COLUMN)),
    scroll,
    days: p.days && width >= DAYS_FROM,
    dayTier: width >= DAY_CHANCE_FROM ? 2 : width >= DAY_BAR_FROM ? 1 : 0,
  };
}

/**
 * The fixed-height drop order (W-10 A, extended by the prototype): with fixed rows that the content does not fit,
 * level 1 drops the days, 2 the hours, 3 turns the rain block into its line, 4 drops the rain, 5 the date. The head
 * and the conditions always stay.
 */
export const MAX_DROP = 5;

/** The layout with the first `level` drop steps applied. */
export function dropTo(l: WeatherLayout, level: number): WeatherLayout {
  return {
    ...l,
    days: l.days && level < 1,
    hours: level < 2 ? l.hours : 0,
    rain: level >= 4 ? 'none' : level === 3 && l.rain === 'block' ? 'line' : l.rain,
    date: l.date && level < 5,
  };
}

/**
 * The next level after `level` that drops something in `l`, or undefined when nothing is left to drop: a step that
 * changes nothing (no days to drop, a rain line that is no block) is skipped.
 */
export function nextDrop(l: WeatherLayout, level: number): number | undefined {
  const changes = [l.days, l.hours > 0, l.rain === 'block', l.rain !== 'none', l.date];
  for (let next = level + 1; next <= MAX_DROP; next++) if (changes[next - 1]) return next;
  return undefined;
}

/** What getGridOptions answers (W-7 D). */
export interface WeatherGrid {
  columns: 6 | 12;
  rows: 'auto';
  min_columns: 3 | 6;
  min_rows: 3;
}

/**
 * The sections grid (W-7 D): only the conditions on may go down to 3 columns, anything else to 6 (the card hides per
 * width what does not fit; rain does not force 9). Six columns by default, twelve with the days or the rain. Rows
 * auto, at least 3 (the head and the conditions, which never drop). `rain` is show_rain with a rain_entity.
 */
export function weatherGrid(p: Pick<WeatherParts, 'clock' | 'rain' | 'hours' | 'days'>): WeatherGrid {
  return {
    columns: p.days || p.rain ? 12 : 6,
    rows: 'auto',
    min_columns: p.clock || p.rain || p.hours || p.days ? 6 : 3,
    min_rows: 3,
  };
}
