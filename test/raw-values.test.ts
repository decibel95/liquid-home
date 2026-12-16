import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Plan 3.3, "Liquid Home has no raw style values": anywhere in src/, outside the allowlist below, no hex colour, no
 * colour function literal (rgb, rgba, hsl, hsla in any case, oklch, oklab, lch, lab, hwb, color-mix), and no length
 * (px, rem, em) for a radius (any longhand, camelCase too), a font size or the font shorthand, a blur, a shadow, a
 * max-width (a steps row cap, a container query), a container query in the range syntax (`(width <= 255px)`) or a custom property, also as a var() or calc() fallback; and no `${expression}px` unless the expression reads a
 * liquid-core token (DIAL., TILE., BADGE., CLUSTER., CLUSTER_ICON., SLIDER., READOUT., PILL_MODES., FOCUS., MENU., CHOICE., NUMBER.) or the
 * card's look.blur, and no length in a drop-shadow() filter. The editors (src/editor/) are scanned like the cards. Every
 * visual value comes from liquid-core.
 */

const SRC = join(__dirname, '../src');

/**
 * The single allowlist: file (relative to src/), the exact matched text (whitespace folded), how often it occurs and
 * why it may stay. A literal inside another finding (a colour inside a shadow) counts once, as the outer finding.
 * The card chrome (dial, tile, badge, cluster) and most sizes come from liquid-core; what stays is a Liquid Home 1.0
 * card-local size that has no core token (camera, heading, picture, to-do, update, weather).
 */
const ALLOW: { file: string; text: string; count: number; why: string }[] = [
  { file: 'cards/entity/frame.ts', text: '${PRESS_WRAP_BELOW}px', count: 1, why: 'entity press and value tiles move the chip or value under the name below this tile width so the name keeps the line' },
  { file: 'cards/camera/styles.ts', text: '--lc-radius-default: 40px', count: 1, why: 'Camera card radius 40 with 8 px padding (P7-COL-9, P7-TOK-10); no core token has this radius' },
  { file: 'cards/camera/styles.ts', text: 'border-radius: 32px', count: 1, why: 'Camera image radius, the card radius 40 less the 8 px padding (P7-TOK-10); no core token' },
  { file: 'cards/camera/styles.ts', text: 'box-shadow: inset 0 1px 0 var(--lc-shine)', count: 1, why: 'Inset top shine on the camera image, the existing --lc-shine token; core has no shadow token for it' },
  { file: 'cards/camera/styles.ts', text: 'font-size: 12px', count: 1, why: 'Camera sub line (.sb) size (P7-TOK-10); not a core text token' },
  { file: 'cards/camera/styles.ts', text: 'font-size: 13px', count: 1, why: 'Camera snapshot text (.shot) size (P7-TOK-10); not a core text token' },
  { file: 'cards/camera/styles.ts', text: 'font-size: 15px', count: 1, why: 'Camera name (.nm) size (P7-TOK-10); not a core text token' },
  { file: 'cards/heading/styles.ts', text: 'border-radius: 8px', count: 1, why: 'Heading link (.hdl) focus radius; no core token for a text link radius' },
  { file: 'cards/heading/styles.ts', text: 'font-size: 13px', count: 1, why: 'Heading figure (.fig) size; no core token for a heading scale' },
  { file: 'cards/heading/styles.ts', text: 'font-size: 15px', count: 1, why: 'Heading subtitle label size; no core token for a heading scale' },
  { file: 'cards/heading/styles.ts', text: 'font-size: 22px', count: 1, why: 'Heading title size; no core token for a heading scale' },
  { file: 'cards/picture/styles.ts', text: 'box-shadow: inset 0 1px 0 var(--lc-shine)', count: 2, why: 'Inset top shine on the picture and its placeholder, the existing --lc-shine token; core has no shadow token for it' },
  { file: 'cards/picture/styles.ts', text: 'font-size: 12px', count: 1, why: 'Picture badge (.badge) size; not a core text token' },
  { file: 'cards/picture/styles.ts', text: 'font-size: 13px', count: 1, why: 'Picture placeholder message size; not a core text token' },
  { file: 'cards/picture/styles.ts', text: 'max-width: calc(100% - 24px)', count: 1, why: 'Picture badge keeps 12 px clear of both edges; a calc on the card width, not a size token' },
  { file: 'cards/todo/styles.ts', text: 'font-size: 12px', count: 3, why: 'To-do small text (.mg row meta, .exp, .clr); not a core text token' },
  { file: 'cards/update/styles.ts', text: '${SKIP_HIDDEN_BELOW}px', count: 1, why: 'The Skip button container query, 384 px (P7-TOK-8); a card-local constant, no core token' },
  { file: 'cards/update/styles.ts', text: 'rgba(0, 0, 0, 0.5)', count: 1, why: 'Dialog scrim behind the release notes; core has no scrim token' },
  { file: 'cards/weather/styles.ts', text: 'font-size: 28px', count: 2, why: 'Weather board: the conditions icon row and the header temperature, 28 / 300' },
  { file: 'cards/weather/card.ts', text: '${l.clockPx}px', count: 1, why: 'gate 1/2 weather prototype: the clock size follows the width tier (layout.ts clockPx)' },
  { file: 'cards/weather/card.ts', text: '${size}px', count: 2, why: 'the icon and temperature now: 24 or 28 px by the width tier (layout.ts TEMP_SMALL/TEMP_BIG), in the clock head and the stacked heads' },
  { file: 'cards/weather/card.ts', text: '${fitted}px', count: 1, why: 'W-1 C and W-3: a stacked temperature wider than its column, or a clock (12 h, a long day period) wider than the head, is shrunk to fit, never cut (measured)' },
  { file: 'cards/weather/styles.ts', text: '--lc-radius-default: 32px', count: 1, why: 'gate 1/2 weather prototype: the card radius of the weather board' },
  { file: 'cards/weather/styles.ts', text: 'font-size: 17px', count: 1, why: 'gate 1/2 weather prototype: the condition line size' },
  { file: 'cards/weather/rain-block.ts', text: 'border-radius: 2px', count: 2, why: 'gate 1/2 weather prototype: the thin meter track and fill (4 px tall)' },
  { file: 'cards/weather/rain-block.ts', text: 'font-size: 12px', count: 1, why: 'gate 1/2 weather prototype: the rain block small text' },
  { file: 'cards/weather/rain-block.ts', text: 'font-size: 13px', count: 1, why: 'gate 1/2 weather prototype: the rain block text' },
  { file: 'cards/weather/rain-block.ts', text: 'font-size: 24px', count: 1, why: 'gate 1/2 weather prototype: the rain headline' },
];

/** The climate code: the folders Liquid Climate's cards moved into (Liquid Home 0.8). */
const isClimate = (file: string) => /^(climate\/|cards\/climate-|editor\/climate-)/.test(file);

/**
 * The raw values the climate cards brought from Liquid Climate 0.15.0, pinned as they are: the pixel suite holds the
 * climate cards to Liquid Climate 0.15.0's renders, so these move to liquid-core tokens in a later step, never here.
 * The tally is exact, like the allowlist above: a new raw value in climate code fails, and so does an entry that is no
 * longer found (a value moved to core, a file renamed), so the list can never go stale.
 */
const CLIMATE_PINNED: Record<string, number> = {
  "cards/climate-badge/liquid-climate-badge.ts | box-shadow: 0 0 0 2px var(--lc-ring)": 1,
  "cards/climate-cluster/liquid-climate-cluster.ts | #ffffff": 1,
  "cards/climate-cluster/liquid-climate-cluster.ts | border-radius: 22px": 1,
  "cards/climate-cluster/liquid-climate-cluster.ts | font-size: 12px": 2,
  "cards/climate-cluster/liquid-climate-cluster.ts | font-size: 13px": 1,
  "cards/climate-cluster/liquid-climate-cluster.ts | font-size: 18px": 1,
  "cards/climate-cluster/liquid-climate-cluster.ts | font-size: 20px": 1,
  "cards/climate-cluster/liquid-climate-cluster.ts | font-size: 22px": 1,
  "cards/climate-dial/liquid-climate-card.ts | ${p.size}px": 2,
  "cards/climate-dial/liquid-climate-card.ts | drop-shadow(0 2px 6px rgba(0,0,0,0.45))": 1,
  "cards/climate-dial/styles.ts | #000": 2,
  "cards/climate-dial/styles.ts | --mdc-icon-size: 16px": 1,
  "cards/climate-dial/styles.ts | border-radius: 1px": 1,
  "cards/climate-dial/styles.ts | color-mix(in srgb, var(--lc-warn) 14%, transparent)": 1,
  "cards/climate-dial/styles.ts | color-mix(in srgb, var(--lc-warn) 45%, transparent)": 1,
  "cards/climate-dial/styles.ts | font-size: 10px": 1,
  "cards/climate-dial/styles.ts | font-size: 11.5px": 1,
  "cards/climate-dial/styles.ts | font-size: 12px": 1,
  "cards/climate-dial/styles.ts | font-size: 13px": 2,
  "cards/climate-dial/styles.ts | font-size: 18px": 1,
  "cards/climate-dial/styles.ts | max-width: 400px": 1,
  "cards/climate-tile/liquid-climate-tile.ts | border-radius: 22px": 1,
  "cards/climate-tile/liquid-climate-tile.ts | font-size: 20px": 1,
  "climate/ui/fan-view.ts | ${FAN_ROW.gap}px": 1,
  "climate/ui/fan-view.ts | ${FAN_ROW.height}px": 1,
  "climate/ui/fan-view.ts | ${FAN_ROW.minWidth}px": 1,
  "climate/ui/fan-view.ts | ${FAN_ROW.padX}px": 1,
  "climate/ui/fan-view.ts | border-radius: 14px": 1,
  "climate/ui/fan-view.ts | font-size: 13px": 1,
  "climate/ui/menu.ts | --mdc-icon-size: 18px": 1,
  "climate/ui/menu.ts | border-radius: 12px": 1,
  "climate/ui/menu.ts | border-radius: 999px": 1,
  "climate/ui/menu.ts | box-shadow: inset 0 0 0 1.5px ButtonText": 1,
  "climate/ui/menu.ts | box-shadow: inset 0 0 0 1.5px Highlight": 1,
  "climate/ui/menu.ts | box-shadow: inset 0 0 0 1.5px var(--lc-menu-edge)": 1,
  "climate/ui/menu.ts | box-shadow: inset 0 0 0 1.5px var(--lc-menu-on-track)": 1,
  "climate/ui/menu.ts | box-shadow: inset 0 0 0 1px ButtonText": 1,
  "climate/ui/menu.ts | box-shadow: inset 0 0 0 1px var(--lc-menu-edge)": 2,
  "climate/ui/menu.ts | font-size: 12.5px": 2,
  "climate/ui/menu.ts | font-size: 12px": 1,
  "climate/ui/modes.ts | #9aa3b2": 1,
  "editor/climate-dial.ts | #1b1206": 1,
  "editor/climate-dial.ts | #b45309": 1,
  "editor/climate-dial.ts | #ffb067": 2,
  "editor/climate-dial.ts | #fff": 1,
  "editor/climate-dial.ts | --mdc-icon-size: 16px": 1,
  "editor/climate-dial.ts | border-radius: 12px": 1,
  "editor/climate-dial.ts | border-radius: 18px": 1,
  "editor/climate-dial.ts | font-size: 12px": 1,
  "editor/climate-dial.ts | font-size: 13px": 5,
  "editor/climate-dial.ts | font-size: 14px": 1,
  "editor/climate-dial.ts | rgba(255, 176, 103, 0.12)": 1,
  "editor/climate-dial.ts | rgba(255, 176, 103, 0.4)": 1,
  "editor/climate-dial.ts | rgba(90, 176, 255, 0.1)": 1,
  "editor/climate-dial.ts | rgba(90, 176, 255, 0.35)": 1,
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|css|json)$/.test(n) ? [p] : [];
  });
}

/** Source without comments, with whitespace runs folded, so a declaration split over lines matches as one. */
const code = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    .replace(/\s+/g, ' ');

/** A length literal: px, rem or em. */
const LEN = String.raw`\d+(?:\.\d+)?(?:px|rem|em)\b`;
/**
 * A declaration of one of `props` (CSS, or a quoted or camelCase style object key) whose value holds a length literal
 * anywhere, a var() or calc() fallback included. The value runs to the next ; { or } (an interpolation ends it).
 */
const decl = (props: string) => new RegExp(String.raw`(?<![\w-])(?:${props})['"]?\s*:\s*[^;{}]*?${LEN}[^;{}]*`, 'g');
/** A colour function with one level of nested parentheses. */
const fn = (names: string, first = '') => new RegExp(String.raw`\b(?:${names})\(${first}(?:[^()]|\([^()]*\))*\)`, 'gi');

/** A function argument with balanced nesting, two levels deep (`blur(var(--a, var(--b, 4px)))`). */
const ARG = String.raw`(?:[^()]|\((?:[^()]|\([^()]*\))*\))*`;
const hasLen = (m: RegExpMatchArray) => new RegExp(LEN).test(m[0]);

/** An interpolated length may only read a liquid-core token or the card's look.blur. */
/** Case-sensitive on purpose: `dial.gap` or `Tile.size` is a local name, not a liquid-core token namespace. */
const TOKEN_EXPR = /\b(?:DIAL|TILE|BADGE|CLUSTER|CLUSTER_ICON|SLIDER|READOUT|PILL_MODES|FOCUS|MENU|CHOICE|NUMBER)\.|\blook\??\.blur\b/;

const RULES: { name: string; re: RegExp; keep?: (m: RegExpMatchArray) => boolean }[] = [
  { name: 'hex colour', re: /#[0-9a-fA-F]{3,8}\b/g },
  // A literal starts with a number; core's rgba(colour, alpha) helper starts with a name and is not a literal.
  { name: 'rgb/hsl literal', re: fn('rgba?|hsla?', String.raw`\s*[\d.]`) },
  { name: 'colour function', re: fn('oklch|oklab|lch|lab|hwb|color-mix') },
  { name: 'radius length', re: decl(String.raw`border(?:-[a-z]+)*-radius|border[A-Za-z]*Radius`) },
  { name: 'font length', re: decl(String.raw`font(?:-size)?|fontSize`) },
  { name: 'blur length', re: new RegExp(String.raw`(?<!\w)blur\(${ARG}\)`, 'g'), keep: hasLen },
  // A drop-shadow filter is a shadow too: its offsets and blur radius are lengths (`filter: drop-shadow(0 2px 4px ...)`).
  { name: 'drop-shadow length', re: new RegExp(String.raw`drop-shadow\(${ARG}\)`, 'g'), keep: hasLen },
  { name: 'shadow length', re: decl(String.raw`box-shadow|boxShadow|text-shadow|textShadow`) },
  // A width cap or a container query written as a literal (`max-width: 240px`, `(max-width: 255px)`); a token reads `${NUMBER.stepsMaxWidth}px`.
  { name: 'max-width length', re: decl(String.raw`max-width|maxWidth`) },
  // The range syntax of a container query (`(width <= 255px)`, `(width < 282px)`, `(255px >= width)`) is a width written as a literal too.
  { name: 'container range length', re: new RegExp(String.raw`\(\s*(?:(?:inline-size|width)\s*[<>]=?\s*${LEN}|${LEN}\s*[<>]=?\s*(?:inline-size|width))`, 'g') },
  { name: 'custom property length', re: new RegExp(String.raw`--[\w-]+['"]?\s*:\s*[^;{}]*?${LEN}[^;{}]*`, 'g') },
  { name: 'interpolated length', re: /\$\{([^{}]*)\}(?:px|rem|em)\b/g, keep: (m) => !TOKEN_EXPR.test(m[1]) },
];

interface Finding {
  file: string;
  rule: string;
  text: string;
  at: number;
  end: number;
}

/** Every finding in a source; a finding inside another one's span is left out (it is part of that finding). */
function scan(file: string, src: string): Finding[] {
  const all: Finding[] = [];
  for (const r of RULES) {
    for (const m of src.matchAll(r.re)) if (!r.keep || r.keep(m)) all.push({ file, rule: r.name, text: m[0].trim(), at: m.index!, end: m.index! + m[0].length });
  }
  return all.filter((f) => !all.some((g) => g !== f && g.at <= f.at && g.end >= f.end && g.end - g.at > f.end - f.at)).sort((f, g) => f.at - g.at);
}

const tally = (list: { file: string; text: string }[]) => {
  const out = new Map<string, number>();
  for (const f of list) out.set(`${f.file} | ${f.text}`, (out.get(`${f.file} | ${f.text}`) ?? 0) + 1);
  return Object.fromEntries([...out].sort());
};

describe('no raw style values in src/ (plan 3.3)', () => {
  const all = files(SRC);
  const found = all.flatMap((path) => scan(relative(SRC, path).split('\\').join('/'), code(readFileSync(path, 'utf8'))));

  it('scans every card, the sheet, the editors and the shared modules', () => {
    const scanned = all.map((p) => relative(SRC, p).split('\\').join('/'));
    for (const f of ['cards/light/card.ts', 'cards/light/styles.ts', 'cards/tile/liquid-home-tile.ts', 'cards/badge/liquid-home-badge.ts', 'cards/room/liquid-home-room.ts', 'cards/room/styles.ts', 'cards/sheet/liquid-home-sheet.ts', 'lights/model.ts', 'lights/writer.ts', 'index.ts', 'register.ts', 'editor/base.ts', 'editor/light.ts', 'editor/tile.ts', 'editor/badge.ts', 'editor/room.ts']) {
      expect(scanned).toContain(f);
    }
  });

  it('finds exactly the allowlisted literals, each as often as listed', () => {
    expect(tally(found.filter((f) => !isClimate(f.file)))).toEqual(Object.fromEntries(ALLOW.map((a) => [`${a.file} | ${a.text}`, a.count]).sort()));
  });

  it('the climate code holds exactly the raw values pinned from Liquid Climate 0.15.0, each as often as listed', () => {
    expect(tally(found.filter((f) => isClimate(f.file)))).toEqual(CLIMATE_PINNED);
  });

  /** The rule names a sample is flagged for, in order. */
  const rules = (src: string) => scan('x', code(src)).map((f) => f.rule);

  it('the scanner sees what it should (self check)', () => {
    const sample = code(
      'a { color: #fff; background: rgba(0,0,0,.1); border-radius: 12px; font-size: 9px; filter: blur(4px); box-shadow: 0 1px 2px red } x = rgba(colour, 0.28) // #abc',
    );
    expect(scan('x', sample).map((f) => [f.rule, f.text])).toEqual([
      ['hex colour', '#fff'],
      ['rgb/hsl literal', 'rgba(0,0,0,.1)'],
      ['radius length', 'border-radius: 12px'],
      ['font length', 'font-size: 9px'],
      ['blur length', 'blur(4px)'],
      ['shadow length', 'box-shadow: 0 1px 2px red'],
    ]);
    // A colour inside a shadow is one finding: the shadow.
    expect(rules('b { box-shadow: 0 1px 2px rgba(0, 0, 0, 0.5) }')).toEqual(['shadow length']);
  });

  it('colour functions: nested parentheses, any case, modern functions (self check)', () => {
    expect(scan('x', code('c { background: rgba(0,0,0,var(--x)); color: hsl(10 20% 30% / var(--a, 1)) }')).map((f) => f.text)).toEqual([
      'rgba(0,0,0,var(--x))',
      'hsl(10 20% 30% / var(--a, 1))',
    ]);
    expect(rules('c { color: RGB(1, 2, 3) }')).toEqual(['rgb/hsl literal']);
    expect(rules('c { color: Hsla(1 2% 3% / 0.5) }')).toEqual(['rgb/hsl literal']);
    expect(rules('c { color: oklch(0.7 0.1 30) }')).toEqual(['colour function']);
    expect(rules('c { color: color-mix(in srgb, var(--a) 40%, white) }')).toEqual(['colour function']);
    // Function names inside other words are not colour functions.
    expect(rules('const label = toOklch(x); setLabel(1)')).toEqual([]);
  });

  it('lengths inside var() and calc() fallbacks, rem and em (self check)', () => {
    expect(rules('d { border-radius: var(--lc-radius, 26px) }')).toEqual(['radius length']);
    expect(rules('d { font-size: var(--ha-font-size-xs, 10px) }')).toEqual(['font length']);
    expect(rules('d { border-radius: var(--r, calc(var(--ha-badge-size, 36px) / 2)) }')).toEqual(['radius length']);
    expect(rules('d { filter: blur(var(--lc-blur, var(--_blur, 30px))) }')).toEqual(['blur length']);
    expect(rules('d { font-size: 1.2rem } e { border-radius: 2em }')).toEqual(['font length', 'radius length']);
    // A length in another property is not one of these (layout: gaps, widths).
    expect(rules('d { gap: 16px; width: 1em; letter-spacing: -0.04em }')).toEqual([]);
  });

  it('drop-shadow filters: offsets and blur radius, var() fallbacks, next to other filters (self check)', () => {
    expect(scan('x', code('h { filter: drop-shadow(0 2px 4px black) }')).map((f) => [f.rule, f.text])).toEqual([['drop-shadow length', 'drop-shadow(0 2px 4px black)']]);
    expect(rules('h { filter: drop-shadow(0 0 var(--g, 6px) var(--c)) }')).toEqual(['drop-shadow length']);
    expect(rules('h { filter: saturate(1.2) drop-shadow(1px 1px 0 red) }')).toEqual(['drop-shadow length']);
    expect(rules("styleMap({ filter: 'drop-shadow(0 1px 2px black)' })")).toEqual(['drop-shadow length']);
    // A colour function or var() before the lengths does not hide them: the whole argument is checked.
    expect(rules('h { filter: drop-shadow(var(--a) 0 2px 4px black) }')).toEqual(['drop-shadow length']);
    expect(rules('h { filter: drop-shadow(var(--c, red) 2px 2px) }')).toEqual(['drop-shadow length']);
    expect(rules('h { filter: drop-shadow(rgb(0 0 0) 0 2px 4px) }')).toEqual(['drop-shadow length']);
    // No length, no finding: a drop-shadow from tokens only.
    expect(rules('h { filter: drop-shadow(var(--lc-shadow)) }')).toEqual([]);
    expect(rules('h { filter: drop-shadow(var(--lc-shadow-x) var(--lc-shadow-y) var(--lc-shadow-blur) var(--lc-shadow-colour)) }')).toEqual([]);
    expect(rules('h { filter: blur(var(--lc-blur)) drop-shadow(var(--a, var(--b))) }')).toEqual([]);
  });

  it('longhand radius, the font shorthand and text shadows (self check)', () => {
    expect(rules('e { border-top-left-radius: 4px; border-end-start-radius: 2px }')).toEqual(['radius length', 'radius length']);
    expect(rules('e { font: 600 16px/1.2 Inter; font-family: Inter }')).toEqual(['font length']);
    expect(rules('e { text-shadow: 0 1px 2px black }')).toEqual(['shadow length']);
  });

  it('max-width: a literal length is a finding, a token, a percentage and none are not (self check)', () => {
    expect(rules('s { max-width: 240px }')).toEqual(['max-width length']);
    expect(rules('@container (max-width: 255px) { s { width: 1px } }')).toEqual(['max-width length']);
    expect(rules("styleMap({ maxWidth: '240px' })")).toEqual(['max-width length']);
    expect(rules('s { max-width: calc(100% - 8px) }')).toEqual(['max-width length']);
    expect(rules('s { max-width: ${NUMBER.stepsMaxWidth}px; } @container (max-width: ${SLIDER.row.narrowMax}px) { s { top: 0 } }')).toEqual([]);
    expect(rules('s { max-width: 52%; } t { max-width: none }')).toEqual([]);
  });

  it('container range syntax: a literal length is a finding, a token interpolation is not (self check)', () => {
    expect(rules('@container (width <= 255px) { s { top: 0 } }')).toEqual(['container range length']);
    expect(rules('@container (width < 282px) { s { top: 0 } }')).toEqual(['container range length']);
    expect(rules('@container (inline-size>=250.5px) { s { top: 0 } }')).toEqual(['container range length']);
    expect(rules('@container ( 255px >= width ) { s { top: 0 } }')).toEqual(['container range length']);
    expect(rules('@container (width <= ${NUMBER.stepsNarrowMax + padX(TILE.default.paddingWide) + TILE_BORDER}px) { s { top: 0 } }')).toEqual([]);
    expect(rules('@container (width < ${TILE.default.compactHeadBelow}px) { s { top: 0 } }')).toEqual([]);
  });

  it('styleMap keys, quoted keys and custom property definitions count too (self check)', () => {
    expect(rules("styleMap({ borderRadius: '8px' })")).toEqual(['radius length']);
    expect(rules("styleMap({ borderTopLeftRadius: '8px' })")).toEqual(['radius length']);
    expect(rules("styleMap({ fontSize: '14px' })")).toEqual(['font length']);
    expect(rules("styleMap({ boxShadow: '0 2px 4px black' })")).toEqual(['shadow length']);
    expect(rules("styleMap({ 'border-radius': '8px' })")).toEqual(['radius length']);
    expect(rules(':host { --lc-radius-default: 40px }')).toEqual(['custom property length']);
    expect(rules('f { --_blur: 22px }')).toEqual(['custom property length']);
    expect(rules("styleMap({ '--_blur': '22px' })")).toEqual(['custom property length']);
  });

  it('an interpolated length must read a liquid-core token or look.blur (self check)', () => {
    expect(rules('g { gap: ${gap}px; height: ${2 * h}rem }')).toEqual(['interpolated length', 'interpolated length']);
    expect(rules("styleMap({ width: `${size}px` })")).toEqual(['interpolated length']);
    const ok = 'g { gap: ${SLIDER.row.gap}px; font-size: ${DIAL.sub}px; width: ${CLUSTER_ICON.room.size}px; max: ${PILL_MODES.height}px }';
    expect(rules(ok)).toEqual([]);
    expect(rules("styleMap({ '--_blur': `${cfg.look.blur}px`, '--b': `${cfg.look?.blur ?? defaultLook.blur}px` })")).toEqual([]);
    // The CHOICE and NUMBER tokens are core tokens too (the chip, the steps cap).
    expect(rules('g { height: ${CHOICE.chip.height}px; max-width: ${NUMBER.stepsMaxWidth}px; margin: 0 -${NUMBER.stepsNarrowBleed / 2}px }')).toEqual([]);
    // Not a token namespace: a local constant with a similar name.
    expect(rules('g { gap: ${MY_DIAL_GAP}px }')).toEqual(['interpolated length']);
    // Token namespaces are upper case: a lower-case or mixed-case name is a local object, not a token.
    expect(rules('g { gap: ${dial.gap}px; width: ${Tile.size}px; top: ${Look.blur}px }')).toEqual(['interpolated length', 'interpolated length', 'interpolated length']);
  });
});
