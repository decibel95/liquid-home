// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHOICE, DISABLED_OPACITY, ICONS, NUMBER, PALETTE, TILE, UNAVAILABLE_POWER_OPACITY, rgba, TINT, formatNumber, tileGridOptions, tone } from '@decibel95/liquid-core';
import '../../../src/cards/tile';
import { LiquidHomeTile } from '../../../src/cards/tile/liquid-home-tile';
import { normalizeConfig, tileSize } from '../../../src/cards/tile/config';
import { numberKey } from '../../../src/cards/tile/number-select';
import { openChoice } from '../../../src/selects';
import { numberWriters, selectWriters } from '../../../src/cards/tile/writers';
import { $, $$, FAKE_CLOCK, cssAtRules, cssRules, settle, text, type AnyEl } from './helpers';
import * as numbersModule from '../../../src/numbers';
import * as selectsModule from '../../../src/selects';
import { t } from '../../../src/i18n';
import { nsHass, type NsHass, type NsKey } from './numsel';

// The choice list itself is H2's (src/selects/choice.ts); the tile is checked for how it calls it.
vi.mock('../../../src/selects/choice', () => ({ openChoice: vi.fn(), closeChoice: vi.fn() }));

/** Liquid Home 0.7 number and select tiles (plan 2.3.3, P6-TOK-7, 10, 11, P6-CHO-9 to 18, GD7-1 to GD7-5). */

function mount(key: NsKey, cfg: Record<string, unknown> = {}, ns: NsHass = nsHass(), width?: number) {
  const tile = document.createElement('liquid-home-tile') as AnyEl;
  tile.setConfig({ type: 'custom:liquid-home-tile', entity: ns.ids[key], ...cfg });
  tile.hass = ns.hass;
  if (width !== undefined) tile._width = width;
  document.body.append(tile);
  return { tile, ns };
}

const at = (tile: AnyEl, width: number) => {
  tile._width = width;
  tile.requestUpdate();
};
const sub = (t: AnyEl) => text($(t, '.sub'));
const stepButtons = (t: AnyEl) => $$(t, '.steps .step');
const readout = (t: AnyEl) => $(t, '.steps .target');
const css = () => (LiquidHomeTile.styles as unknown as { cssText: string }[]).map((s) => s.cssText).join('\n');

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.mocked(openChoice).mockClear();
});

describe('domain, size, controls and grid (P6-CHO-9, 12, 16)', () => {
  it('number and select default to the default size (120); number controls default to steps at every size', () => {
    for (const e of ['number.a', 'input_number.a', 'select.a', 'input_select.a']) expect(tileSize({ entity: e }), e).toBe('default');
  });

  it('P6-CHO-9 A: number controls default to steps at the default size, none and slider are honoured, an invalid value is steps', async () => {
    const kinds = async (cfg: Record<string, unknown>) => {
      const { tile } = mount('temp', cfg, undefined, 384);
      await settle(tile);
      return { steps: stepButtons(tile).length, slider: $(tile, '.lc-slider-h') !== null };
    };
    expect(await kinds({})).toEqual({ steps: 2, slider: false });
    expect(await kinds({ controls: 'none' })).toEqual({ steps: 0, slider: false });
    expect(await kinds({ controls: 'slider' })).toEqual({ steps: 0, slider: true });
    expect(await kinds({ controls: { effects: true } })).toEqual({ steps: 2, slider: false });
    expect(await kinds({ controls: 'bogus' })).toEqual({ steps: 2, slider: false });
  });

  it('GD7-5, D-36: a range over 10,000 steps keeps its steps when the config says slider', async () => {
    const { tile } = mount('huge', { controls: 'slider' });
    await settle(tile);
    expect($(tile, '.lc-slider-h')).toBeNull();
    expect(stepButtons(tile)).toHaveLength(2);
    // The same range at exactly 10,000 steps still gets its slider.
    const ns = nsHass();
    ns.update('input_number.lh_fixture_huge', { attributes: { max: 10000 } });
    const ok = mount('huge', { controls: 'slider' }, ns).tile;
    await settle(ok);
    expect($(ok, '.lc-slider-h')).not.toBeNull();
  });

  it('below the width the steps row fits in (about 174 px) the default tile has no steps and the subline carries the value, never the unit alone', async () => {
    for (const w of [168, 170]) {
      const withUnit = mount('comfort', { controls: 'steps' }, nsHass(), w).tile;
      await settle(withUnit);
      expect($$(withUnit, '.steps .step')).toHaveLength(0);
      expect(text($(withUnit, '.sub'))).toBe('19.5 °C');
      const noUnit = mount('vol', { controls: 'steps' }, nsHass(), w).tile;
      await settle(noUnit);
      expect($$(noUnit, '.steps .step')).toHaveLength(0);
      expect(text($(noUnit, '.sub'))).toBe('42');
      const gone = mount('una', { controls: 'steps' }, nsHass(), w).tile;
      await settle(gone);
      expect($$(gone, '.steps .step')).toHaveLength(0);
      expect(text($(gone, '.sub'))).toBe('Unavailable');
    }
    // wide enough: the steps are back
    const fits = mount('comfort', { controls: 'steps' }, nsHass(), 188).tile;
    await settle(fits);
    expect($$(fits, '.steps .step')).toHaveLength(2);
  });

  it('a compact huge range set to slider is not a slider tile (steps stay), a small range is', async () => {
    const huge = mount('huge', { size: 'compact', controls: 'slider' }).tile as unknown as { _sliderTile(): boolean };
    expect(huge._sliderTile()).toBe(false);
    const ns = nsHass();
    ns.update('input_number.lh_fixture_huge', { attributes: { max: 10000 } });
    const ok = mount('huge', { size: 'compact', controls: 'slider' }, ns).tile as unknown as { _sliderTile(): boolean };
    expect(ok._sliderTile()).toBe(true);
  });

  it('the steps group is one centred group of at most NUMBER.stepsMaxWidth; up to NUMBER.stepsNarrowMax it bleeds out by NUMBER.stepsNarrowBleed (core tokens, no literal)', async () => {
    expect(NUMBER.stepsMaxWidth).toBe(240);
    expect(NUMBER.stepsNarrowMax).toBe(255);
    expect(NUMBER.stepsNarrowBleed).toBe(12);
    expect(cssRules(css())['.nsteps .r2 .steps']).toMatchObject({ 'max-width': `${NUMBER.stepsMaxWidth}px`, margin: '0 auto' });
    // the container query reads the outer width: the board's 255 is the content box, so 255 + the wide padding + the 2 px border
    const outer = NUMBER.stepsNarrowMax + 14 + 12 + 2;
    expect(outer).toBe(283);
    const narrow = cssAtRules(css())[`@container (width <= ${outer}px)`];
    expect(narrow['.nsteps .r2 .steps']).toMatchObject({ width: `calc(100% + ${NUMBER.stepsNarrowBleed}px)`, 'max-width': 'none', margin: `0 -${NUMBER.stepsNarrowBleed / 2}px`, flex: 'none' });
    expect(cssAtRules(css())[`@container (width <= ${NUMBER.stepsNarrowMax}px)`]).toBeUndefined();
    // below compactHeadBelow the row 2 bleeds by the touch inset each side and the padding is the narrower one: 12 - 8 - 2 is left, on the end side
    const compact = cssAtRules(css())[`@container (width < ${TILE.default.compactHeadBelow}px)`];
    expect(compact['.nsteps .r2 .steps']).toEqual({ '--_bleed': '2px', width: 'calc(100% + var(--_bleed))', margin: '0 calc(-1 * var(--_bleed)) 0 0' });
    // only a default number tile with steps carries the class; compact tiles and other controls do not
    const cls = async (key: NsKey, cfg: Record<string, unknown>) => {
      const { tile } = mount(key, cfg, undefined, 384);
      await settle(tile);
      return $(tile, 'article')!.classList.contains('nsteps');
    };
    expect(await cls('temp', {})).toBe(true);
    expect(await cls('temp', { size: 'compact', controls: 'steps' })).toBe(false);
    expect(await cls('pwm', { controls: 'slider' })).toBe(false);
    expect(await cls('speed', {})).toBe(false);
  });

  it('the steps group sits where the NumberSelect board puts it at 175, 188, 220, 255, 256, 270, 282, 283 and 284 px (shipped CSS, laid out by hand)', () => {
    // [outer width, group left, group right] measured on the board replica (.tile.td .stp: 14 start, 12 end padding, 1 px border)
    const board: [number, number, number][] = [
      [175, 9, 168],
      [188, 9, 181],
      [220, 9, 213],
      [255, 9, 248],
      [256, 9, 249],
      [270, 9, 263],
      [282, 9, 275],
      [283, 9, 276],
      [284, 23, 263],
    ];
    const at = cssAtRules(css());
    const base = cssRules(css());
    const px = (v: string | undefined) => (v === undefined ? 0 : parseFloat(v));
    /** Left and right edge of the group inside a tile of outer width w, from the shipped rules alone. */
    const edges = (w: number): [number, number] => {
      const query = (re: RegExp) => Object.entries(at).filter(([k]) => re.test(k)).filter(([k]) => {
        const m = /\(width (<=|<) (\d+)px\)/.exec(k)!;
        return m[1] === '<=' ? w <= +m[2] : w < +m[2];
      });
      const compactHead = w < TILE.default.compactHeadBelow;
      const [padStart, padEnd] = compactHead ? [12, 12] : [14, 12];
      const r2Bleed = compactHead ? TILE.compact.touchInset : 0;
      const border = 1;
      const content = w - 2 * border - padStart - padEnd;
      // row 2: the content box, less its negative margin (compact head only)
      const r2Left = border + padStart - r2Bleed;
      const r2Width = content + 2 * r2Bleed;
      // the group: the base rule, then each matching container rule in source order
      let decl: Record<string, string> = { ...base['.nsteps .r2 .steps'] };
      for (const [, rules] of query(/@container \(width <=? \d+px\)/)) if (rules['.nsteps .r2 .steps']) decl = { ...decl, ...rules['.nsteps .r2 .steps'] };
      const bleed = px(decl['--_bleed']);
      const calcPlus = /calc\(100% \+ (?:var\(--_bleed\)|(\d+)px)\)/.exec(decl.width ?? '');
      let width = Math.min(r2Width, decl['max-width'] === 'none' ? Infinity : px(decl['max-width']));
      if (calcPlus) width = r2Width + (calcPlus[1] ? +calcPlus[1] : bleed);
      // a margin shorthand of top, end and bottom, start: a length, a calc(-1 * var(--_bleed)) or auto
      const parts = (decl.margin ?? '0').match(/calc\([^()]*(?:\([^()]*\))?[^()]*\)|\S+/g)!;
      const [top, end = top, , start = end] = parts;
      const len = (v: string) => (v === 'auto' ? 0 : v.startsWith('calc(-1 * var(--_bleed))') ? -bleed : px(v));
      void top;
      void end;
      const left = start === 'auto' ? r2Left + (r2Width - width) / 2 : r2Left + len(start);
      return [left, left + width];
    };
    for (const [w, l, r] of board) expect(edges(w), `width ${w}`).toEqual([l, r]);
  });

  it('the number tile draws the real H2 producers: glyph, neutral tint and the core.number step names', async () => {
    const { tile, ns } = mount('temp', {}, undefined, 384);
    await settle(tile);
    expect(stepButtons(tile)[0].getAttribute('aria-label')).toBe(t(ns.hass, 'core.number.decrease', { name: 'Temperature setting' }));
    expect(stepButtons(tile)[1].getAttribute('aria-label')).toBe(t(ns.hass, 'core.number.increase', { name: 'Temperature setting' }));
    expect(stepButtons(tile)[0].getAttribute('aria-label')).toBe('Decrease Temperature setting');
    expect(numbersModule.numberGlyph(ns.states['number.temperature_setting'])).toBe(ICONS.thermometer);
  });

  it('getGridOptions: number compact {12, 1, 6}, number default {12, 2, 6}, select compact {6, 1, 6}, select default {12, 2, 6}; a user grid_options still wins in HA', () => {
    expect(tileGridOptions('compact', 'number')).toEqual({ columns: 12, rows: 1, min_columns: 6 });
    expect(tileGridOptions('compact', 'input_number')).toEqual({ columns: 12, rows: 1, min_columns: 6 });
    expect(tileGridOptions('compact', 'select')).toEqual({ columns: 6, rows: 1, min_columns: 6 });
    const grid = (key: NsKey, cfg: Record<string, unknown>) => (mount(key, cfg).tile as unknown as LiquidHomeTile).getGridOptions();
    expect(grid('temp', { size: 'compact' })).toEqual({ columns: 12, rows: 1, min_columns: 6 });
    expect(grid('temp', {})).toEqual({ columns: 12, rows: 2, min_columns: 6 });
    expect(grid('speed', { size: 'compact' })).toEqual({ columns: 6, rows: 1, min_columns: 6 });
    expect(grid('program', {})).toEqual({ columns: 12, rows: 2, min_columns: 6 });
  });
});

describe('number layout by width (P6-TOK-7, P6-CHO-9, 17, 18)', () => {
  it('the rules at the gate 1 widths: 299, 300, 250, 249, 188 and an unmeasured tile (rendered)', async () => {
    type Row = [string, NsKey, 'compact' | 'default', string, number, { steps: number; val: string | null; sub: string | null }];
    const rows: Row[] = [
      // compact steps need 300 px; the value goes right from 250 px, into the subline below it
      ['compact 299 steps', 'comfort', 'compact', 'steps', 299, { steps: 0, val: '19.5 °C', sub: null }],
      ['compact 300 steps', 'comfort', 'compact', 'steps', 300, { steps: 2, val: null, sub: null }],
      ['compact 250 none', 'comfort', 'compact', 'none', 250, { steps: 0, val: '19.5 °C', sub: null }],
      ['compact 249 none', 'comfort', 'compact', 'none', 249, { steps: 0, val: null, sub: '19.5 °C' }],
      ['compact 188 steps', 'comfort', 'compact', 'steps', 188, { steps: 0, val: null, sub: '19.5 °C' }],
      ['compact 384 slider (thin bar)', 'comfort', 'compact', 'slider', 384, { steps: 0, val: null, sub: '19.5 °C' }],
      // default size: the unit stays in the readout from 250 px and moves to the subline below
      ['default 250 steps', 'comfort', 'default', 'steps', 250, { steps: 2, val: null, sub: null }],
      ['default 249 steps', 'comfort', 'default', 'steps', 249, { steps: 2, val: null, sub: '°C' }],
      ['default 188 steps, no unit', 'vol', 'default', 'steps', 188, { steps: 2, val: null, sub: null }],
      ['default 384 slider', 'comfort', 'default', 'slider', 384, { steps: 0, val: null, sub: '19.5 °C' }],
      ['default 384 none', 'comfort', 'default', 'none', 384, { steps: 0, val: null, sub: '19.5 °C' }],
      // unavailable: the state word, compact steps at 300 px and more draw no subline
      ['default 384 steps unavailable', 'una', 'default', 'steps', 384, { steps: 2, val: null, sub: 'Unavailable' }],
      ['compact 384 steps unavailable', 'una', 'compact', 'steps', 384, { steps: 2, val: null, sub: null }],
      ['compact 188 none unavailable', 'una', 'compact', 'none', 188, { steps: 0, val: null, sub: 'Unavailable' }],
      // not measured yet: laid out wide
      ['compact unmeasured steps (the model needs 300 px measured)', 'comfort', 'compact', 'steps', 0, { steps: 0, val: '19.5 °C', sub: null }],
    ];
    for (const [label, key, size, controls, width, want] of rows) {
      const { tile } = mount(key, { size, controls }, undefined, width);
      await settle(tile);
      expect({ steps: stepButtons(tile).length, val: $(tile, '.val') ? text($(tile, '.val')) : null, sub: $(tile, '.sub') ? sub(tile) : null }, label).toEqual(want);
      tile.remove();
    }
    // the select chevron: from 250 px, none below it and none while the width is unknown (H2 selectParts)
    for (const [width, chevron] of [[0, false], [249, false], [CHOICE.compactChevronFrom, true]] as const) {
      const { tile } = mount('speed', { size: 'compact' }, undefined, width);
      await settle(tile);
      expect($(tile, '.chv') !== null, `chevron at ${width}`).toBe(chevron);
      tile.remove();
    }
  });

  it('default steps at 384: the name alone, the readout 24 / 300 with the unit in the 64 px target', async () => {
    const { tile } = mount('temp', {}, undefined, 384);
    await settle(tile);
    expect($(tile, '.name')!.textContent).toContain('Temperature setting');
    expect($(tile, '.sub')).toBeNull();
    expect(text(readout(tile))).toBe('22 °C');
    expect($(tile, '.val')).toBeNull();
    const rules = cssRules(css());
    expect(rules['.target']).toMatchObject({ 'min-width': `${TILE.target}px` });
  });

  it('default steps below 250 px: the readout shows the number alone and the unit moves to the subline (P6-CHO-17 A)', async () => {
    const { tile } = mount('comfort', {}, undefined, 188);
    await settle(tile);
    expect(sub(tile)).toBe('°C');
    // The live region still announces the unit, in a hidden span (GD7-4).
    expect(readout(tile)!.textContent!.replace(/\s+/g, '')).toBe('19.5°C');
    expect(text(readout(tile)!.querySelector('[aria-hidden]'))).toBe('');
    expect(readout(tile)!.querySelector('.sr')!.textContent).toBe('\u00A0°C');
    expect(readout(tile)!.firstElementChild!.textContent).toBe('19.5');
    at(tile, 250);
    await settle(tile);
    expect($(tile, '.sub')).toBeNull();
    expect(text(readout(tile))).toBe('19.5 °C');
  });

  it('compact at 300 and 299 px: steps beside the name from 300, the value on the right below it', async () => {
    const { tile } = mount('temp', { size: 'compact' }, undefined, 300);
    await settle(tile);
    expect(stepButtons(tile)).toHaveLength(2);
    expect($(tile, '.val')).toBeNull();
    expect($(tile, '.sub')).toBeNull();
    expect(text(readout(tile))).toBe('22 °C');
    expect($(tile, 'article')!.classList.contains('has-steps')).toBe(true);
    at(tile, 299);
    await settle(tile);
    expect(stepButtons(tile)).toHaveLength(0);
    expect(text($(tile, '.val'))).toBe('22 °C');
    expect($(tile, '.sub')).toBeNull();
  });

  it('compact at 250 px and 188 px (steps or none): value on the right from 250, the subline below (P6-CHO-18 A)', async () => {
    for (const controls of ['steps', 'none']) {
      const { tile } = mount('comfort', { size: 'compact', controls }, undefined, 250);
      await settle(tile);
      expect(text($(tile, '.val')), controls).toBe('19.5 °C');
      expect($(tile, '.sub'), controls).toBeNull();
      at(tile, 249);
      await settle(tile);
      expect($(tile, '.val'), controls).toBeNull();
      expect(sub(tile), controls).toBe('19.5 °C');
      at(tile, 188);
      await settle(tile);
      expect(sub(tile), controls).toBe('19.5 °C');
    }
  });

  it('compact slider is the thin bar: the value is the subline, the name one line, 100 % and 0 % ends', async () => {
    const { tile, ns } = mount('vol', { size: 'compact', controls: 'slider' }, undefined, 384);
    await settle(tile);
    expect($(tile, '.lc-slider-thin')).not.toBeNull();
    // core 0.9.0-dev.4 numberDecimals: step 1 and state "42.0" prints 42 (the board's value)
    expect(sub(tile)).toBe(formatNumber(ns.hass, ns.states['number.volume'], 42));
    expect($(tile, '.lc-slider-thin')!.getAttribute('aria-valuemin')).toBe('0');
    expect($(tile, '.lc-slider-thin')!.getAttribute('aria-valuemax')).toBe('100');
    expect($(tile, '.lc-slider-thin')!.getAttribute('role')).toBe('slider');
  });

  it('default slider: SLIDER.horizontal in row 2 with the entity range, the value in the subline', async () => {
    const { tile } = mount('pwm', { controls: 'slider' }, undefined, 384);
    await settle(tile);
    const sl = $(tile, '.r2 .lc-slider-h')!;
    expect(sl.getAttribute('role')).toBe('slider');
    expect(sl.getAttribute('aria-valuemin')).toBe('0');
    expect(sl.getAttribute('aria-valuemax')).toBe('1');
    expect(sl.getAttribute('aria-valuenow')).toBe('0.42');
    expect(sl.getAttribute('aria-valuetext')).toBe('0.42');
    expect(sl.getAttribute('aria-label')).toBe('PWM 1');
    expect(sub(tile)).toBe('0.42');
    expect($(tile, '.steps')).toBeNull();
  });

  it('default none: the value is the subline and the head sits centred (no row 2)', async () => {
    const { tile } = mount('temp', { controls: 'none' }, undefined, 384);
    await settle(tile);
    expect(sub(tile)).toBe('22 °C');
    expect($(tile, '.r2')).toBeNull();
    expect($(tile, 'article')!.classList.contains('single')).toBe(true);
  });
});

describe('every fixture entity renders (gate 1 table, P6-CHO-10 A, P6-ICO-7)', () => {
  const VALUES: [NsKey, string, string][] = [
    ['temp', '22 °C', 'Temperature setting'],
    ['comfort', '19.5 °C', 'Comfort temperature'],
    ['vol', '42', 'volume'],
    ['pwm', '0.42', 'PWM 1'],
    ['neg', '-124', 'input_number.lh_fixture_negative_value'],
  ];
  for (const [key, value, name] of VALUES) {
    it(`${key}: default steps and compact value show ${value}`, async () => {
      const d = mount(key, {}, undefined, 384).tile;
      const c = mount(key, { size: 'compact', controls: 'none' }, undefined, 384).tile;
      await settle(d);
      await settle(c);
      expect(text(readout(d))).toBe(value);
      expect(text($(d, '.name'))).toBe(name);
      expect(text($(c, '.val'))).toBe(value);
      // a value is shown once at default size (the readout), never also as the right-side value
      expect($(d, '.val')).toBeNull();
    });
  }

  it('the read-out equals core formatNumber (unit after a space); an off-step state keeps the state string decimals', async () => {
    const ns = nsHass();
    const { tile } = mount('comfort', {}, ns, 384);
    await settle(tile);
    expect(text(readout(tile))).toBe(formatNumber(ns.hass, ns.states['input_number.lh_fixture_comfort'], 19.5));
    const odd = nsHass();
    odd.update('input_number.lh_fixture_comfort', { state: '19.25' });
    const t2 = mount('comfort', {}, odd, 384).tile;
    await settle(t2);
    expect(text(readout(t2))).toBe('19.25 °C');
  });

  it('the icon is the producer glyph in the static slot: gauge, thermometer for a temperature number, neutral tint, plain when unavailable (P6-COL-3)', async () => {
    const t = mount('temp', {}, undefined, 384).tile;
    const v = mount('vol', {}, undefined, 384).tile;
    const u = mount('una', {}, undefined, 384).tile;
    await settle(t);
    await settle(v);
    await settle(u);
    const path = (el: AnyEl) => $(el, '.power path')!.getAttribute('d');
    expect(path(t)).toBe(ICONS.thermometer);
    expect(path(v)).toBe(ICONS.gauge);
    expect($(t, 'span.power.static')).not.toBeNull();
    expect($(t, 'button.power')).toBeNull();
    const neutral = tone(PALETTE.neutral, 'dark');
    expect(($(t, '.power') as HTMLElement).style.background.replace(/ /g, '')).toContain(rgba(neutral, TINT.tile).replace(/ /g, ''));
    expect(($(u, '.power') as HTMLElement).style.background).toBe('');
    expect(($(u, '.power') as HTMLElement).style.opacity).toBe(String(UNAVAILABLE_POWER_OPACITY));
  });

  it('light glass draws the light neutral', async () => {
    const { tile } = mount('temp', { look: { glass: 'light' } }, undefined, 384);
    await settle(tile);
    expect(($(tile, '.power') as HTMLElement).style.background.replace(/ /g, '')).toContain(rgba(tone(PALETTE.neutral, 'light'), TINT.tile).replace(/ /g, ''));
  });
});

describe('number steps: disabled edges, unavailable, accessibility (GD7-4, P6-TOK-7)', () => {
  it('the minus is aria-disabled at the minimum and the plus at the maximum, focus kept, nothing written', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const ns = nsHass();
    ns.update('number.temperature_setting', { state: '15' });
    const { tile } = mount('temp', {}, ns, 384);
    await settle(tile);
    const [minus, plus] = stepButtons(tile);
    expect(minus.getAttribute('aria-disabled')).toBe('true');
    expect(minus.hasAttribute('disabled')).toBe(false);
    expect(plus.hasAttribute('aria-disabled')).toBe(false);
    minus.click();
    await vi.advanceTimersByTimeAsync(700);
    expect(ns.calls).toHaveLength(0);
    const max = nsHass();
    max.update('number.temperature_setting', { state: '35' });
    const t2 = mount('temp', {}, max, 384).tile;
    await settle(t2);
    expect(stepButtons(t2)[1].getAttribute('aria-disabled')).toBe('true');
    stepButtons(t2)[1].click();
    await vi.advanceTimersByTimeAsync(700);
    expect(max.calls).toHaveLength(0);
    // DISABLED_OPACITY on the aria-disabled step, as the core steps
    expect(cssRules(css())[".step[aria-disabled='true']"]).toMatchObject({ opacity: String(DISABLED_OPACITY) });
  });

  it('unavailable: the state word in the subline, both steps disabled, readout "--" muted, nothing writes', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('una', {}, undefined, 384);
    await settle(tile);
    expect(sub(tile)).toBe('Unavailable');
    expect(stepButtons(tile).map((b) => b.getAttribute('aria-disabled'))).toEqual(['true', 'true']);
    expect(text(readout(tile))).toBe('--');
    expect(readout(tile)!.classList.contains('muted')).toBe(true);
    stepButtons(tile)[0].click();
    stepButtons(tile)[1].click();
    await vi.advanceTimersByTimeAsync(700);
    expect(ns.calls).toHaveLength(0);
    // compact steps at 300 px draw no subline; below it the state word
    const c = mount('una', { size: 'compact' }, undefined, 384).tile;
    await settle(c);
    expect($(c, '.sub')).toBeNull();
    expect(stepButtons(c)).toHaveLength(2);
    at(c, 188);
    await settle(c);
    expect(sub(c)).toBe('Unavailable');
  });

  it('unavailable with the slider: the pill is drawn at its unavailable opacity and takes no input', async () => {
    const { tile } = mount('una', { controls: 'slider' }, undefined, 384);
    await settle(tile);
    const sl = $(tile, '.lc-slider-h')!;
    expect(sl.getAttribute('aria-disabled')).toBe('true');
  });

  it('Q4 A: one tab stop per button plus the tile body; names carry the entity; the readout is a polite live region', async () => {
    const { tile } = mount('comfort', {}, undefined, 384);
    await settle(tile);
    const stops = $$(tile, 'button, [tabindex]').filter((el) => el.getAttribute('tabindex') !== '-1');
    expect(stops.map((b) => b.className.split(' ')[0] === 'body' || b.classList.contains('step'))).toEqual([true, true, true]);
    expect(stepButtons(tile).map((b) => b.getAttribute('aria-label'))).toEqual(['Decrease Comfort temperature', 'Increase Comfort temperature']);
    const r = readout(tile)!;
    expect(r.getAttribute('role')).toBe('status');
    expect(r.getAttribute('aria-live')).toBe('polite');
    expect($(tile, 'button.body')!.getAttribute('aria-label')).toBe('Comfort temperature, 19.5 °C');
    // no PageUp, PageDown, Home or End handler on the steps: a key on a step button only reaches the native click
    const key = new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true, cancelable: true });
    stepButtons(tile)[1].dispatchEvent(key);
    expect(key.defaultPrevented).toBe(false);
  });

  it('numberKey: arrows one step, Page keys max(step, range / 10), Home and End the ends, snapped (P6-TOK-12)', () => {
    const r = { min: 15, max: 25, step: 0.5 };
    expect(numberKey(r, 19.5, 'ArrowUp')).toBe(20);
    expect(numberKey(r, 19.5, 'ArrowLeft')).toBe(19);
    expect(numberKey(r, 19.5, 'PageUp')).toBe(20.5);
    expect(numberKey(r, 19.5, 'PageDown')).toBe(18.5);
    expect(numberKey(r, 19.5, 'Home')).toBe(15);
    expect(numberKey(r, 19.5, 'End')).toBe(25);
    expect(numberKey(r, 25, 'ArrowUp')).toBe(25);
    expect(numberKey({ min: 0, max: 1, step: 0.01 }, 0.42, 'PageUp')).toBe(0.52);
    expect(numberKey({ min: 0, max: 5, step: 1 }, 2, 'PageUp')).toBe(3);
    expect(numberKey(r, 19.5, 'a')).toBeUndefined();
  });

  it('the slider keys: Arrow, PageUp and Home on the row 2 slider move the readout by the entity step', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('comfort', { controls: 'slider' }, undefined, 384);
    await settle(tile);
    const sl = $(tile, '.r2 .lc-slider-h')!;
    sl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    await settle(tile);
    expect(sl.getAttribute('aria-valuenow')).toBe('20');
    sl.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowUp', bubbles: true }));
    await vi.advanceTimersByTimeAsync(600);
    expect(ns.calls.map((c) => c.data)).toEqual([{ entity_id: 'input_number.lh_fixture_comfort', value: 20 }]);
    expect(ns.calls[0]).toMatchObject({ domain: 'input_number', service: 'set_value' });
  });
});

describe('the tile keeps its 0.6 look (no new token)', () => {
  it('the new rules use CHOICE.chip and DISABLED_OPACITY; the 250 and 300 cuts are the existing core tokens', () => {
    const rules = cssRules(css());
    expect(rules['.chip']).toMatchObject({ height: `${CHOICE.chip.height}px`, 'border-radius': `${CHOICE.chip.radius}px`, gap: `${CHOICE.chip.gap}px`, padding: CHOICE.chip.padding });
    expect(rules['.chip .cv']).toMatchObject({ 'font-size': `${CHOICE.chip.size}px`, 'font-weight': String(CHOICE.chip.weight) });
    expect(rules['.chip svg']).toMatchObject({ opacity: String(CHOICE.chip.chevron.opacity) });
    expect(rules['.chv']).toMatchObject({ color: 'var(--lc-fg3)' });
    expect(TILE.controlsBelow).toBe(300);
    expect(TILE.foldBelow).toBe(250);
  });

  it('the registries are the bundle-wide ones: the very registries H2 exports (one writer per entity, no own copy)', () => {
    expect(numberWriters).toBe(numbersModule.numberWriters);
    expect(selectWriters).toBe(selectsModule.selectWriters);
    expect(normalizeConfig({ type: 'custom:liquid-home-tile', entity: 'select.speed' }).tap_action).toBeDefined();
  });
});
