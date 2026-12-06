// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ICONS, SPARKLINE, TILE, TINT, rgba, thresholdColour, tileGridOptions } from '@decibel95/liquid-core';
import '../../../src/cards/tile';
import { lightSheet } from '../../../src/cards/sheet/open';
import { LiquidHomeTile } from '../../../src/cards/tile/liquid-home-tile';
import { normalizeConfig, pruneConfig, sheetConfig, tileControls, tileSize } from '../../../src/cards/tile/config';
import { tickerTimers } from '../../../src/cards/tile/sensor';
import { $, $$, FAKE_CLOCK, cssAtRules, cssRules, settle, text, type AnyEl } from './helpers';
import { BOARD, BOARD_ORDER, boardHass, type BoardHass, type BoardKey } from './board06';
import { defineStubLightCard } from '../sheet/stub-light-card';
import { FakeHistory, installFakeHistory, tasks } from '../sheet/fake-history';
import { resetSheetHistory } from '../../../src/cards/sheet/history';

defineStubLightCard();

/** Liquid Home 0.6 tile (plan 2.4, tests of 2.4.9), over the board rows of TilesDark and TilesLight. */

function mount(key: BoardKey | string, cfg: Record<string, unknown> = {}, bh: BoardHass = boardHass()) {
  const tile = document.createElement('liquid-home-tile') as AnyEl;
  const entity = key in bh.ids ? bh.ids[key as BoardKey] : key;
  tile.setConfig({ type: 'custom:liquid-home-tile', entity, ...cfg });
  tile.hass = bh.hass;
  document.body.append(tile);
  return { tile, bh };
}

const css = () => (LiquidHomeTile.styles as unknown as { cssText: string }[]).map((s) => s.cssText).join('\n');
const at = () => cssAtRules(css());
const sub = (t: AnyEl) => text($(t, '.sub'));
const svgPath = (t: AnyEl) => $(t, '.power path')?.getAttribute('d');

afterEach(() => {
  lightSheet()?.close();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('every domain at compact and default, both glasses (P5-TOK-1, P5-TOK-2, P5-COL-1 to 3)', () => {
  // The state colour of the slot per board row: neutral (active), warn, alert, the lamp colour, or plain.
  const KIND: Partial<Record<BoardKey, 'normal' | 'warn' | 'alert'>> = {
    swon: 'normal',
    ib: 'normal',
    scr: 'normal',
    lkl: 'normal',
    lku: 'warn',
    lkc: 'warn',
    lkj: 'alert',
    alma: 'normal',
    almb: 'normal',
    almr: 'warn',
    almt: 'alert',
  };
  const PLAIN: BoardKey[] = ['swoff', 'btn', 'btn2', 'inb', 'scn', 'scri', 'alm', 'una', 'loff', 'covc', 'mot'];
  for (const glass of ['dark', 'light'] as const) {
    for (const size of ['compact', 'default'] as const) {
      for (const key of BOARD_ORDER) {
        it(`${glass} glass, ${size}, ${key}`, async () => {
          const { tile } = mount(key, { size, look: { glass } });
          await settle(tile);
          const article = $(tile, 'article.tile')!;
          const shown = key.startsWith('lk') || key.startsWith('alm') ? 'compact' : size;
          expect(article.classList.contains(shown)).toBe(true);
          expect(article.classList.contains(`g-${glass}`)).toBe(true);
          expect(text($(tile, '.name'))).toBe(BOARD[key]().attributes.friendly_name);
          expect(sub(tile)).not.toBe('');
          // The 0.5 class names stay (D-10).
          for (const cls of ['.power', '.body', '.name', '.sub']) expect($(tile, cls), cls).not.toBeNull();
          const style = $(tile, '.power')!.getAttribute('style') ?? '';
          const kind = KIND[key];
          if (kind) {
            expect(style).toContain(rgba(thresholdColour(kind, glass), TINT.tile).replace(/\s/g, ''));
            expect(style).toContain('var(--lc-bright)');
          } else if (PLAIN.includes(key)) expect(style).not.toContain('rgba');
          // The glyph is 18 / 2 at compact, 22 / 1.9 on the default head (the compact head below 282 px is CSS).
          const svg = $(tile, '.power svg');
          if (svg) expect(svg.getAttribute('width')).toBe(String(shown === 'compact' ? TILE.compact.glyph.size : 22));
        });
      }
    }
  }

  it('state words and glyphs of the new domains (P5-ICO-7, P5-CHO-19 A)', async () => {
    const rows: [BoardKey, string, string][] = [
      ['swon', 'On', ICONS.power],
      ['btn', 'Unknown', ICONS.power],
      ['btn2', '3 minutes ago', ICONS.power],
      ['scn', '5 hours ago', ICONS.play],
      ['scr', 'On', ICONS.play],
      ['lkl', 'Locked', ICONS.lock],
      ['lku', 'Unlocked', ICONS.lockOpen],
      ['lkj', 'Jammed', ICONS.lock],
      ['alma', 'Armed away', ICONS.shield],
      ['almb', 'Armed custom bypass', ICONS.shield],
    ];
    for (const [key, word, glyph] of rows) {
      const { tile } = mount(key);
      await settle(tile);
      expect(sub(tile), key).toBe(word);
      expect(svgPath(tile), key).toBe(glyph);
      tile.remove();
    }
  });

  it('unavailable: the icon button disabled (core .power:disabled, 0.5)', async () => {
    const { tile } = mount('una');
    await settle(tile);
    expect(($(tile, 'button.power') as HTMLButtonElement).disabled).toBe(true);
    expect(sub(tile)).toBe('Unavailable');
  });

  it('the article is labelled per domain (switch, script, scene, button, lock, alarm)', async () => {
    const rows: [BoardKey, string][] = [
      ['swon', 'Decorative Lights switch'],
      ['scr', 'Goodnight script'],
      ['scn', 'Evening scene'],
      ['btn', 'Push button'],
      ['lkl', 'Front Door lock'],
      ['alm', 'Security alarm control panel'],
    ];
    for (const [key, label] of rows) {
      const { tile } = mount(key);
      await settle(tile);
      expect($(tile, 'article')!.getAttribute('aria-label')).toBe(label);
      tile.remove();
    }
  });
});

describe('size and grid options (P5-CHO-2 A, D-9, GD15, GD17, P5-TOK-5)', () => {
  it('absent size per domain: default for the 0.5 domains, compact for the new ones; lock and alarm always compact', () => {
    for (const e of ['light.a', 'cover.a', 'fan.a', 'media_player.a', 'sensor.a', 'binary_sensor.a']) expect(tileSize({ entity: e }), e).toBe('default');
    for (const e of ['switch.a', 'input_boolean.a', 'automation.a', 'script.a', 'button.a', 'input_button.a', 'scene.a', 'lock.a', 'alarm_control_panel.a']) expect(tileSize({ entity: e }), e).toBe('compact');
    expect(tileSize({ entity: 'lock.a', size: 'default' })).toBe('compact');
    expect(tileSize({ entity: 'alarm_control_panel.a', size: 'default' })).toBe('compact');
    expect(tileSize({ entity: 'switch.a', size: 'default' })).toBe('default');
    expect(tileSize({ entity: 'light.a', size: 'compact' })).toBe('compact');
    expect(tileSize({ entity: 'light.a', size: 'huge' })).toBe('default');
  });

  it('getGridOptions per size and domain through tileGridOptions; card size 1 or 2', () => {
    const cases: [string, Record<string, unknown>][] = [
      ['light.kitchen_lights', {}],
      ['light.kitchen_lights', { size: 'compact' }],
      ['switch.ac', {}],
      ['lock.front_door', { size: 'default' }],
      ['alarm_control_panel.security', {}],
      ['sensor.outside_temperature', { size: 'compact' }],
    ];
    for (const [entity, cfg] of cases) {
      const tile = document.createElement('liquid-home-tile') as AnyEl;
      tile.setConfig({ entity, ...cfg });
      const size = tileSize({ entity, ...cfg });
      expect(tile.getGridOptions(), entity).toEqual(tileGridOptions(size, entity.split('.')[0]));
      expect(tile.getCardSize()).toBe(size === 'compact' ? 1 : 2);
    }
    const lock = document.createElement('liquid-home-tile') as AnyEl;
    lock.setConfig({ entity: 'lock.front_door' });
    expect(lock.getGridOptions()).toEqual({ columns: 6, rows: 1, min_columns: 6 });
    const alarm = document.createElement('liquid-home-tile') as AnyEl;
    alarm.setConfig({ entity: 'alarm_control_panel.security' });
    expect(alarm.getGridOptions()).toEqual({ columns: 8, rows: 1, min_columns: 8 });
  });

  it('a user grid_options stays in the config for HA to merge per key; getGridOptions is unchanged by it', () => {
    const tile = document.createElement('liquid-home-tile') as AnyEl;
    tile.setConfig({ entity: 'switch.ac', grid_options: { columns: 12 } });
    expect((normalizeConfig({ entity: 'switch.ac', grid_options: { columns: 12 } }) as unknown as Record<string, unknown>).grid_options).toEqual({ columns: 12 });
    expect(tile.getGridOptions()).toEqual({ columns: 6, rows: 1, min_columns: 4 });
  });

  it('the layout property reflects, so the tile fills its sections cell (facts g)', async () => {
    const { tile } = mount('swon');
    tile.layout = 'grid';
    await settle(tile);
    expect(tile.getAttribute('layout')).toBe('grid');
    expect(css()).toMatch(/:host\(\[layout='grid'\]\),\s*:host\(\[layout='grid'\]\) \.tile \{\s*height: 100%;/);
  });

  it('compact 56 and default 120 come from TILE.compact and TILE.default', () => {
    expect(css()).toContain(`.tile.compact {\n        height: ${TILE.compact.height}px;`);
    expect(css()).toContain(`.tile.default {\n        height: ${TILE.default.height}px;`);
  });
});

describe('names, state words and the value fold (P5-CHO-5 A, P5-CHO-6 A, P5-TOK-3, decision 25)', () => {
  it('a name with a space wraps to two lines; a single word stays one line with the ellipsis', async () => {
    const { tile } = mount('long', { size: 'compact' });
    await settle(tile);
    expect($(tile, '.name')!.classList.contains('two')).toBe(true);
    const one = mount('swon', { size: 'compact', name: 'Superlongsinglewordname' }).tile;
    await settle(one);
    expect($(one, '.name')!.classList.contains('two')).toBe(false);
  });

  it('decision 25: when the state word does not fit, the name clamps to one line first', async () => {
    const { tile } = mount('almb');
    await settle(tile);
    expect($(tile, '.name')!.classList.contains('two')).toBe(false); // "Security" is one word anyway
    const lamp = mount('long', { size: 'compact' }).tile;
    await settle(lamp);
    (lamp as unknown as { _clamp: boolean })._clamp = true;
    await settle(lamp);
    expect($(lamp, '.name')!.classList.contains('two')).toBe(false);
  });

  it('compact light: the value folds into the subline below 250 px and is the right-side 16/300 value from 250 px', async () => {
    const { tile } = mount('lamp', { size: 'compact' });
    await settle(tile);
    expect(sub(tile)).toBe('On, 71%');
    expect(text($(tile, '.fold'))).toBe(', 71%');
    expect(text($(tile, '.val'))).toBe('71%');
    expect(css()).toMatch(new RegExp(`@container \\(width < ${TILE.foldBelow}px\\) \\{\\s*\\.compact \\.val \\{\\s*display: none;`));
    expect(css()).toMatch(new RegExp(`@container \\(width >= ${TILE.foldBelow}px\\) \\{\\s*\\.compact \\.fold \\{\\s*position: absolute;[^}]*clip: rect\\(0 0 0 0\\);`));
    expect(TILE.foldBelow).toBe(250);
  });

  it('cover folds its position ("Open, 70%"); a closed cover without position folds nothing; toggles have no value', async () => {
    const cov = mount('cov', { size: 'compact' }).tile;
    await settle(cov);
    expect(sub(cov)).toBe('Open, 70%');
    const covc = mount('covc', { size: 'compact' }).tile;
    await settle(covc);
    expect($(covc, '.fold')).toBeNull();
    const sw = mount('swon').tile;
    await settle(sw);
    expect($(sw, '.val')).toBeNull();
  });

  it('default size shows a value once: the subline word over the row 2 readout', async () => {
    const { tile } = mount('lamp');
    await settle(tile);
    expect(sub(tile)).toBe('On');
    expect(text($(tile, '.r2 .target'))).toBe('71%');
    expect($(tile, '.val')).toBeNull();
  });

  it('the compact head of a default tile below 282 px: slot 36, glyph 18, name 13, sub 12 (P5-TOK-2)', () => {
    const rules = at()[`@container (width < ${TILE.default.compactHeadBelow}px)`];
    expect(rules['.default .power']).toMatchObject({ width: `${TILE.compact.slot}px`, height: `${TILE.compact.slot}px` });
    expect(rules['.default .name']).toMatchObject({ 'font-size': `${TILE.compact.name.size}px` });
    expect(rules['.default .sub']).toMatchObject({ 'font-size': `${TILE.compact.sub.size}px` });
    expect(rules['.tile.default']).toEqual({ padding: TILE.default.padding });
  });
});

describe('sparkline on the tile (P5-TOK-4, P5-CHO-8, P5-CHO-15 A, D-11)', () => {
  it('unset: compact draws SPARKLINE.row, hidden below 250 px by container query; default draws row 2 at fluid width', async () => {
    const c = mount('spt', { size: 'compact' }).tile;
    await settle(c);
    expect($(c, '.cspark.auto .lc-spark-row')).not.toBeNull();
    expect(css()).toMatch(new RegExp(`@container \\(width < ${TILE.sparkAuto}px\\) \\{\\s*\\.compact \\.cspark\\.auto \\{\\s*display: none;`));
    const d = mount('spt').tile;
    await settle(d);
    (d as unknown as { _width: number })._width = 384;
    await settle(d);
    const spark = $(d, '.r2 .lc-spark-tile')!;
    expect(spark.classList.contains('lc-spark-fluid')).toBe(true);
    // 384 - 2 border - 26 wide padding = 356 px wide, 44 high.
    expect(spark.querySelector('svg')!.getAttribute('width')).toBe('356');
    expect(spark.querySelector('svg')!.getAttribute('height')).toBe(String(SPARKLINE.tile.height));
  });

  it('true: forced from 206 px only while the name keeps 60 px and the value fits; ignored below 206', () => {
    const tile = document.createElement('liquid-home-tile') as LiquidHomeTile;
    expect(tile.forcedSparkShows(205, 0)).toBe(false);
    expect(tile.forcedSparkShows(206, 0)).toBe(true); // text column 206 - 146 = 60
    expect(tile.forcedSparkShows(206, 50)).toBe(true); // "15.6 °C" fits
    expect(tile.forcedSparkShows(206, 75)).toBe(false); // "1,876.00 kWh", about 75 px, does not fit
    expect(tile.forcedSparkShows(250, 75)).toBe(true); // column 104
  });

  it('true at 205 and 206 px on a mounted compact sensor; "1,876.00 kWh" hides it', async () => {
    const { tile } = mount('spt', { size: 'compact', show_sparkline: true });
    (tile as unknown as { _width: number })._width = 205;
    await settle(tile);
    expect($(tile, '.cspark')).toBeNull();
    (tile as unknown as { _width: number })._width = 206;
    await settle(tile);
    expect($(tile, '.cspark')).not.toBeNull();
    (tile as unknown as { _valueWidth: number })._valueWidth = 75;
    await settle(tile);
    expect($(tile, '.cspark')).toBeNull();
  });

  it('false hides it everywhere; non-numeric sensors never draw one', async () => {
    const c = mount('spt', { size: 'compact', show_sparkline: false }).tile;
    const d = mount('spt', { show_sparkline: false }).tile;
    const door = mount('door', { size: 'default' }).tile;
    await settle(c);
    await settle(d);
    await settle(door);
    expect($(c, '.lc-spark')).toBeNull();
    expect($(d, '.lc-spark')).toBeNull();
    expect($(door, '.lc-spark')).toBeNull();
  });
});

describe('controls (P5-CHO-9, P5-CHO-10 A, P5-CHO-11 A, P5-TOK-6, GD4 to GD7)', () => {
  it('defaults: steps at default size, none at compact; the string sets the tile control, an object stays the sheet card option', () => {
    expect(tileControls({ entity: 'light.a' })).toBe('steps');
    expect(tileControls({ entity: 'light.a', size: 'compact' })).toBe('none');
    expect(tileControls({ entity: 'light.a', controls: 'slider' })).toBe('slider');
    const n = normalizeConfig({ entity: 'light.a', controls: 'slider' });
    expect(n.controls).toBe('slider');
    expect(sheetConfig(n).controls).toBeUndefined();
    const o = normalizeConfig({ entity: 'light.a', controls: { modes: ['white'] } });
    expect(sheetConfig(o).controls).toMatchObject({ modes: ['white'] });
    expect(tileControls(o)).toBe('steps');
  });

  it('compact steps show from 300 px (container query) and then replace the value; below 300 the value rules apply', async () => {
    const { tile } = mount('lamp', { size: 'compact', controls: 'steps' });
    await settle(tile);
    expect($$(tile, '.hd .step')).toHaveLength(2);
    expect($(tile, 'article')!.classList.contains('has-steps')).toBe(true);
    const a = at();
    expect(a[`@container (width < ${TILE.controlsBelow}px)`]['.compact .steps']).toEqual({ display: 'none' });
    expect(a[`@container (width >= ${TILE.controlsBelow}px)`]['.compact.has-steps .val, .compact.has-steps .fold']).toEqual({ display: 'none' });
    expect(TILE.controlsBelow).toBe(300);
  });

  it('compact slider: the thin bar is the one tab stop, role slider with value and text, icon and body are not focusable', async () => {
    const { tile } = mount('lamp', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const thin = $(tile, '.lc-slider-thin')!;
    expect(thin.getAttribute('role')).toBe('slider');
    expect(thin.getAttribute('aria-valuenow')).toBe('71');
    expect(thin.getAttribute('aria-valuetext')).toBe('71%');
    expect(thin.getAttribute('aria-label')).toBe('Kitchen Lights level');
    expect($$(tile, 'button, [tabindex="0"]')).toHaveLength(1);
    expect($(tile, '.power')!.getAttribute('aria-hidden')).toBe('true');
    // P5-CHO-11 A: "71%" replaces "On"; the name is one line (P5-CHO-10).
    expect(sub(tile)).toBe('71%');
    expect($(tile, '.name')!.classList.contains('two')).toBe(false);
    expect(css()).toMatch(/\.tile \.lc-slider-thin \{\s*border-radius: inherit;/);
  });

  it('the thin bar ends stay out of the corner curves: an end at a corner is inset by the tile radius (DC1)', () => {
    const rules = cssRules(css());
    // The radius the tile draws (--lc-radius, default 26), clamped to half the 56 px row as CSS does, never under the 12 px end padding.
    expect(rules['.slider .lc-slider-bar']).toEqual({
      '--_corner': 'max(12px, min(var(--lc-radius, 26px), 28px))',
      'inset-inline-start': '60px',
      'inset-inline-end': 'var(--_corner)',
    });
    expect(rules['.slider.no-icon .lc-slider-bar']).toEqual({ 'inset-inline-start': 'var(--_corner)' });
    expect([TILE.radius, TILE.compact.height]).toEqual([26, 56]);
  });

  it('an off light reads "Off" on the thin bar; unavailable reads Unavailable with the bar disabled', async () => {
    const bh = boardHass();
    bh.update(bh.ids.lamp, { state: 'off' });
    const { tile } = mount('lamp', { size: 'compact', controls: 'slider' }, bh);
    await settle(tile);
    expect(sub(tile)).toBe('Off');
    expect($(tile, '.lc-slider-thin')!.getAttribute('aria-valuetext')).toBe('Off');
    tile.hass = bh.update(bh.ids.lamp, { state: 'unavailable' });
    await settle(tile);
    expect($(tile, '.lc-slider-thin')!.getAttribute('aria-disabled')).toBe('true');
  });

  it('a drag of 600 ms writes 2 to 4 times (throttle 300 ms, leading and final), holds the sent value until the echo, follows live', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, bh } = mount('lamp', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const cb = (tile as LiquidHomeTile).slider.callbacks;
    cb.onStart!('pointer');
    cb.onDragStart!();
    for (let i = 0; i <= 12; i++) {
      cb.onPreview!(71 + i, 'pointer');
      await vi.advanceTimersByTimeAsync(50);
      await settle(tile);
    }
    cb.onEnd!(83, 'pointer');
    await settle(tile);
    const writes = bh.calls.filter((c) => c.domain === 'light');
    expect(writes.length).toBeGreaterThanOrEqual(2);
    expect(writes.length).toBeLessThanOrEqual(4);
    expect(writes.at(-1)!.data).toMatchObject({ brightness_pct: 83 });
    // Hold until the echo: the state still says 71 %, the tile shows the sent 83 %.
    expect(sub(tile)).toBe('83%');
    tile.hass = bh.update(bh.ids.lamp, { attributes: { brightness: Math.round(0.83 * 255) } });
    await settle(tile);
    expect(sub(tile)).toBe('83%');
  });

  it('a key burst writes once, 300 ms after its last key (GD5)', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, bh } = mount('lamp', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const cb = (tile as LiquidHomeTile).slider.callbacks;
    for (let i = 1; i <= 5; i++) {
      cb.onStart!('key');
      cb.onPreview!(71 + i, 'key');
      cb.onEnd!(71 + i, 'key');
      await vi.advanceTimersByTimeAsync(60);
      await settle(tile);
    }
    expect(sub(tile)).toBe('76%');
    expect(bh.calls.filter((c) => c.domain === 'light')).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(300);
    await settle(tile);
    expect(bh.calls.filter((c) => c.domain === 'light').map((c) => c.data.brightness_pct)).toEqual([76]);
  });

  it('0 % on a light sends turn_off on release (prototype section 2)', async () => {
    const { tile, bh } = mount('lamp', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const cb = (tile as LiquidHomeTile).slider.callbacks;
    cb.onStart!('pointer');
    cb.onPreview!(0, 'pointer');
    cb.onEnd!(0, 'pointer');
    await settle(tile);
    expect(bh.calls.filter((c) => c.domain === 'light').map((c) => c.service)).toContain('turn_off');
  });

  it('a drag start cancels the gesture recogniser; the click that ends a plain drag is not a tap (GD4)', async () => {
    const { tile, bh } = mount('lamp', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const thin = $(tile, '.lc-slider-thin')!;
    (tile as LiquidHomeTile).slider.callbacks.onDragStart!();
    // The pointer click that ends the drag (detail 1); an assistive click (detail 0) is always a tap.
    thin.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }));
    await settle(tile);
    expect(lightSheet()?.isOpen ?? false).toBe(false);
    thin.click();
    await settle(tile);
    expect(lightSheet()!.isOpen).toBe(true);
    expect(bh.calls).toHaveLength(0);
  });

  it('Enter and Space on the thin bar run the tap action (GD7)', async () => {
    const { tile } = mount('swon');
    await settle(tile);
    const lamp = mount('lamp', { size: 'compact', controls: 'slider' }).tile;
    await settle(lamp);
    const thin = $(lamp, '.lc-slider-thin')!;
    thin.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    await settle(lamp);
    expect(lightSheet()!.isOpen).toBe(true);
  });

  it('default size with controls slider: SLIDER.horizontal in row 2, no steps', async () => {
    const { tile } = mount('lamp', { controls: 'slider' });
    await settle(tile);
    expect($(tile, '.r2 .lc-slider-h')).not.toBeNull();
    expect($(tile, '.r2 .lc-slider-thin')).toBeNull();
    expect($(tile, '.step')).toBeNull();
  });

  it('cover position and media volume get the thin bar; a fan or an on/off light does not', async () => {
    for (const [key, has] of [['cov', true], ['med', true], ['fan', false]] as const) {
      const { tile } = mount(key, { size: 'compact', controls: 'slider' });
      await settle(tile);
      expect(!!$(tile, '.lc-slider-thin'), key).toBe(has);
      tile.remove();
    }
  });
});

describe('icon, icon type and info lines (P5-CHO-12 A, P5-CHO-13, P5-CHO-14 A, P5-CHO-32, D-21, D-22)', () => {
  it('icon: a Liquid key or an mdi name from the table; an unknown name falls back to the domain icon', async () => {
    for (const [icon, want] of [['mdi:ceiling-light', ICONS.bulb], ['thermometer', ICONS.thermometer], ['mdi:no-such-icon', ICONS.power], ['nonsense', ICONS.power]] as const) {
      const { tile } = mount('swon', { icon });
      await settle(tile);
      expect(svgPath(tile), icon).toBe(want);
      tile.remove();
    }
  });

  it('a registry or attribute mdi icon goes through the same table; the card icon wins', async () => {
    const bh = boardHass();
    (bh.hass.entities as Record<string, unknown>)[bh.ids.swon] = { entity_id: bh.ids.swon, icon: 'mdi:fan' };
    const { tile } = mount('swon', {}, bh);
    await settle(tile);
    expect(svgPath(tile)).toBe(ICONS.fan);
    const own = mount('swon', { icon: 'mdi:sofa' }, bh).tile;
    await settle(own);
    expect(svgPath(own)).toBe(ICONS.sofa);
    const attr = boardHass();
    attr.update(attr.ids.swoff, { attributes: { icon: 'mdi:leaf' } });
    const a = mount('swoff', {}, attr).tile;
    await settle(a);
    expect(svgPath(a)).toBe(ICONS.leaf);
  });

  it('icon_type entity-picture fills the slot (local first, through hassUrl); an image error falls back to the icon', async () => {
    const bh = boardHass();
    bh.update(bh.ids.med, { attributes: { entity_picture: '/api/media_player_proxy/x', entity_picture_local: '/local/x.png' } });
    (bh.hass as unknown as { hassUrl: (p: string) => string }).hassUrl = (p) => `http://ha.test${p}`;
    const { tile } = mount('med', { icon_type: 'entity-picture' }, bh);
    await settle(tile);
    const img = $(tile, '.power img.pic') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('http://ha.test/local/x.png');
    img.dispatchEvent(new Event('error'));
    await settle(tile);
    expect($(tile, '.power img')).toBeNull();
    expect(svgPath(tile)).toBe(ICONS.speaker);
    const none = mount('swon', { icon_type: 'entity-picture' }).tile;
    await settle(none);
    expect(svgPath(none)).toBe(ICONS.power);
  });

  it('icon_type none drops the slot and the icon button; icon actions are ignored', async () => {
    const { tile, bh } = mount('swon', { icon_type: 'none', icon_tap_action: 'toggle' });
    await settle(tile);
    expect($(tile, '.power')).toBeNull();
    expect($$(tile, 'button')).toHaveLength(1);
    expect(bh.calls).toHaveLength(0);
  });

  it('primary_info and secondary_info: state over name, last-changed, none; media title and artist', async () => {
    const swapped = mount('swon', { primary_info: 'state', secondary_info: 'name' }).tile;
    await settle(swapped);
    expect(text($(swapped, '.name'))).toBe('On');
    expect(sub(swapped)).toBe('Decorative Lights');
    const changed = mount('swon', { secondary_info: 'last-changed' }).tile;
    await settle(changed);
    expect(sub(changed)).toBe('1 hour ago');
    const only = mount('swon', { secondary_info: 'none' }).tile;
    await settle(only);
    expect($(only, '.sub')).toBeNull();
    const media = mount('med', { primary_info: 'title', secondary_info: 'artist' }).tile;
    await settle(media);
    expect(text($(media, '.name'))).toBe('I Wanna Be A Hippy (Flamman & Abraxas Radio Mix)');
    expect(sub(media)).toBe('Technohead');
  });

  it('relative times share one ticker per document (D-22), 1 s under a minute', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const bh = boardHass();
    bh.update(bh.ids.btn2, { state: new Date(Date.now() - 10_000).toISOString() });
    const a = mount('btn2', {}, bh).tile;
    const b = mount('scn', {}, bh).tile;
    const c = mount('swon', { secondary_info: 'last-changed' }, bh).tile;
    await settle(a);
    await settle(b);
    await settle(c);
    expect(tickerTimers()).toBe(1);
    expect(sub(a)).toBe('10 seconds ago');
    await vi.advanceTimersByTimeAsync(1000);
    await settle(a);
    expect(sub(a)).toBe('11 seconds ago');
    a.remove();
    b.remove();
    c.remove();
    expect(tickerTimers()).toBe(0);
  });
});

describe('actions on the tile (P5-TOK-14, P5-CHO-16 A, P5-CHO-17, P5-CHO-26, GD1 to GD3, GD14)', () => {
  const tapIcon = async (t: AnyEl) => {
    ($(t, '.power') as HTMLElement).click();
    await settle(t);
    await settle(t);
  };
  const tapBody = async (t: AnyEl) => {
    ($(t, '.body') as HTMLElement).click();
    await settle(t);
  };

  it('icon tap defaults: toggle, press, scene on, script run and stop, lock when unlocked', async () => {
    const rows: [BoardKey, string][] = [
      ['swon', 'switch.turn_off'],
      ['swoff', 'switch.turn_on'],
      ['ib', 'input_boolean.turn_off'],
      ['btn', 'button.press'],
      ['inb', 'input_button.press'],
      ['scn', 'scene.turn_on'],
      ['scr', 'script.turn_off'],
      ['scri', 'script.turn_on'],
      ['lku', 'lock.lock'],
    ];
    for (const [key, want] of rows) {
      const { tile, bh } = mount(key);
      await settle(tile);
      await tapIcon(tile);
      expect(bh.calls.map((c) => `${c.domain}.${c.service}`), key).toEqual([want]);
      expect(bh.calls[0].data).toMatchObject({ entity_id: bh.ids[key] });
      tile.remove();
    }
  });

  it('lock: locked, jammed or a code needed open the lock card in the sheet; unavailable ignores the tap; toggle with a code still opens the card', async () => {
    for (const key of ['lkl', 'lkj', 'lkc'] as const) {
      const { tile, bh } = mount(key);
      await settle(tile);
      await tapIcon(tile);
      expect(bh.calls, key).toHaveLength(0);
      expect(lightSheet()!.isOpen, key).toBe(true);
      lightSheet()!.close();
      tile.remove();
    }
    const bh = boardHass();
    bh.update(bh.ids.lku, { state: 'unavailable' });
    const gone = mount('lku', {}, bh).tile;
    await settle(gone);
    await tapIcon(gone);
    expect(bh.calls).toHaveLength(0);
    const code = mount('lkc', { icon_tap_action: 'toggle' }).tile;
    await settle(code);
    await tapIcon(code);
    expect(lightSheet()!.isOpen).toBe(true);
    lightSheet()!.close();
    const plain = mount('lkl', { icon_tap_action: { action: 'toggle' } });
    await settle(plain.tile);
    await tapIcon(plain.tile);
    expect(plain.bh.calls.map((c) => c.service)).toEqual(['unlock']);
  });

  it('body tap defaults: the sheet for card domains (lock and alarm included), more-info for the toggle domains (D-13)', async () => {
    for (const key of ['lamp', 'cov', 'spt', 'lkl', 'alm'] as const) {
      const { tile } = mount(key);
      await settle(tile);
      await tapBody(tile);
      expect(lightSheet()!.isOpen, key).toBe(true);
      lightSheet()!.close();
      tile.remove();
    }
    for (const key of ['swon', 'btn', 'scn', 'scr'] as const) {
      const { tile } = mount(key);
      await settle(tile);
      const seen: string[] = [];
      document.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId), { once: true });
      await tapBody(tile);
      expect(seen, key).toEqual([tile.hass.states[Object.keys(tile.hass.states).find((id) => id === (tile as AnyEl)._config.entity)!].entity_id]);
      tile.remove();
    }
  });

  it('tap_action sheet on a toggle domain runs more-info; alarm icon tap opens the card; a sensor icon tap is the body tap', async () => {
    const sw = mount('swon', { tap_action: 'sheet' }).tile;
    await settle(sw);
    const seen: string[] = [];
    document.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    await tapBody(sw);
    expect(seen).toEqual(['switch.decorative_lights']);
    const alarm = mount('alma').tile;
    await settle(alarm);
    await tapIcon(alarm);
    expect(lightSheet()!.isOpen).toBe(true);
    lightSheet()!.close();
    const sensor = mount('spt').tile;
    await settle(sensor);
    expect($(sensor, 'button.power')).toBeNull();
    await tapIcon(sensor);
    expect(lightSheet()!.isOpen).toBe(true);
  });

  it('an icon tap with none forwards to the body tap; hold and double tap on the icon use only the icon keys', async () => {
    const { tile, bh } = mount('swon', { icon_tap_action: 'none', tap_action: { action: 'toggle' } });
    await settle(tile);
    await tapIcon(tile);
    expect(bh.calls.map((c) => c.service)).toEqual(['turn_off']);
  });

  it('explicit actions: navigate, url, perform-action with data and target, none', async () => {
    const nav = mount('swon', { tap_action: { action: 'navigate', navigation_path: '/lovelace/lights' } }).tile;
    await settle(nav);
    // A page on an HA origin (the navigate action allows same-origin paths only).
    (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL('http://localhost:8123/lovelace/0');
    const push = vi.spyOn(history, 'pushState');
    const changed: unknown[] = [];
    window.addEventListener('location-changed', (e) => changed.push((e as CustomEvent).detail), { once: true });
    await tapBody(nav);
    expect(push.mock.calls.at(-1)?.[2]).toBe('/lovelace/lights');
    expect(changed).toHaveLength(1);
    push.mockRestore();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const url = mount('swon', { tap_action: { action: 'url', url_path: 'https://example.com/' } }).tile;
    await settle(url);
    await tapBody(url);
    expect(open).toHaveBeenCalledWith('https://example.com/', '_blank', 'noopener,noreferrer');
    const perf = mount('swon', { tap_action: { action: 'perform-action', perform_action: 'light.turn_on', data: { brightness_pct: 100 }, target: { entity_id: 'light.kitchen_lights' } } });
    await settle(perf.tile);
    await tapBody(perf.tile);
    expect(perf.bh.calls).toEqual([{ domain: 'light', service: 'turn_on', data: { brightness_pct: 100 } }]);
    const none = mount('swon', { tap_action: 'none' }).tile;
    await settle(none);
    expect($(none, 'button.body')).toBeNull();
  });

  it("confirmation asks in the sheet's confirm mode (H5 confirmInSheet); Cancel runs nothing, OK runs the action", async () => {
    // The answer comes once the sheet's history step has landed (BH-S 1, 2): happy-dom's history never fires popstate.
    resetSheetHistory();
    const undo = installFakeHistory(new FakeHistory());
    const panel = () => lightSheet()?.shadowRoot?.querySelector('div.confirm')?.shadowRoot?.querySelector('.lc-confirm') as HTMLElement | null | undefined;
    const answer = async (t: AnyEl, button: 'ok' | 'cancel') => {
      await settle(t);
      await lightSheet()!.updateComplete;
      await settle(t);
      expect(text(panel()!.querySelector('.lc-confirm-text'))).toBe('Really?');
      (panel()!.querySelector(`button.${button}`) as HTMLButtonElement).click();
      await tasks();
      await settle(t);
      await settle(t);
    };
    const cfg = { tap_action: { action: 'toggle', confirmation: { text: 'Really?' } } };
    try {
      const { tile, bh } = mount('swon', cfg);
      await settle(tile);
      await tapBody(tile);
      await answer(tile, 'cancel');
      expect(bh.calls).toHaveLength(0);
      await tapBody(tile);
      await answer(tile, 'ok');
      expect(bh.calls.map((c) => c.service)).toEqual(['turn_off']);
    } finally {
      lightSheet()?.close();
      await tasks();
      undo();
      resetSheetHistory();
    }
  });

  it('a single tap waits the 250 ms window only when a double-tap action is set; a double tap runs it instead', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const plain = mount('swon', { tap_action: { action: 'toggle' } });
    await settle(plain.tile);
    const body = $(plain.tile, '.body')!;
    body.click();
    await settle(plain.tile);
    expect(plain.bh.calls).toHaveLength(1);
    const dbl = mount('swoff', { tap_action: { action: 'toggle' }, double_tap_action: { action: 'more-info' } });
    await settle(dbl.tile);
    const b2 = $(dbl.tile, '.body')!;
    const press = () => {
      b2.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerId: 1, button: 0, pointerType: 'mouse' }));
      b2.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true, pointerId: 1, button: 0, pointerType: 'mouse' }));
      b2.click();
    };
    press();
    await settle(dbl.tile);
    expect(dbl.bh.calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(250);
    expect(dbl.bh.calls.map((c) => c.service)).toEqual(['turn_on']);
    const seen: string[] = [];
    document.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    press();
    await vi.advanceTimersByTimeAsync(80);
    press();
    await vi.advanceTimersByTimeAsync(300);
    expect(seen).toEqual(['switch.ac']);
    expect(dbl.bh.calls).toHaveLength(1);
  });

  it('a hold fires on release after 500 ms (GD3); hold none by default (GD14)', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, bh } = mount('swon', { hold_action: { action: 'toggle' } });
    await settle(tile);
    const body = $(tile, '.body')!;
    body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerId: 1, button: 0, pointerType: 'mouse' }));
    await vi.advanceTimersByTimeAsync(600);
    expect(bh.calls).toHaveLength(0);
    body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true, pointerId: 1, button: 0, pointerType: 'mouse' }));
    await settle(tile);
    expect(bh.calls.map((c) => c.service)).toEqual(['turn_off']);
    expect(normalizeConfig({ entity: 'switch.a' }).hold_action).toBeUndefined();
  });

  it('a failed call shows the shared "Command failed" subline until the entity changes (plan 2.4.8)', async () => {
    let fail = true;
    const bh = boardHass({ fail: () => fail });
    const { tile } = mount('swon', {}, bh);
    await settle(tile);
    await tapIcon(tile);
    await settle(tile);
    expect(sub(tile)).toBe('Command failed');
    expect($(tile, '.sub')!.classList.contains('err')).toBe(true);
    fail = false;
    tile.hass = bh.update(bh.ids.swon, { state: 'off' });
    await settle(tile);
    expect(sub(tile)).toBe('Off');
  });

  it('accessible names of the icon buttons (Toggle, Press, Activate, Run, Stop, Lock, Show)', async () => {
    const rows: [BoardKey, string][] = [
      ['swon', 'Toggle Decorative Lights'],
      ['btn', 'Press Push'],
      ['scn', 'Activate Evening'],
      ['scri', 'Run Goodnight'],
      ['scr', 'Stop Goodnight'],
      ['lku', 'Lock Kitchen Door'],
      ['lkl', 'Show Front Door'],
    ];
    for (const [key, label] of rows) {
      const { tile } = mount(key);
      await settle(tile);
      expect($(tile, 'button.power')!.getAttribute('aria-label'), key).toBe(label);
      tile.remove();
    }
  });
});

describe('config shape (plan section 4, D-28)', () => {
  it('the 0.6 keys round-trip; invalid values are dropped; bare strings stay strings', () => {
    const yaml = {
      type: 'custom:liquid-home-tile',
      entity: 'light.kitchen_lights',
      size: 'compact',
      controls: 'slider',
      icon: 'mdi:ceiling-light',
      icon_type: 'icon',
      primary_info: 'name',
      secondary_info: 'state',
      icon_tap_action: { action: 'toggle' },
      hold_action: { action: 'perform-action', perform_action: 'light.turn_on', data: { brightness_pct: 100 }, confirmation: { text: 'Full brightness?' } },
      double_tap_action: { action: 'navigate', navigation_path: '/lovelace/lights' },
      config_version: 1,
    };
    expect(pruneConfig(normalizeConfig(structuredClone(yaml)))).toEqual(yaml);
    const bad = normalizeConfig({ entity: 'light.a', size: 'huge', controls: 'knob', icon_type: 'x', primary_info: 'x', hold_action: 'bogus', show_sparkline: 'yes' });
    for (const k of ['size', 'icon_type', 'primary_info', 'hold_action', 'show_sparkline']) expect(bad[k as keyof typeof bad], k).toBeUndefined();
    expect(typeof bad.controls).toBe('object');
    expect(normalizeConfig({ entity: 'switch.a' }).tap_action).toBe('more-info');
    expect(pruneConfig(normalizeConfig({ entity: 'switch.a' }))).toEqual({ type: 'custom:liquid-home-tile', entity: 'switch.a', config_version: 1 });
    expect(pruneConfig(normalizeConfig({ entity: 'switch.a', tap_action: 'sheet' })).tap_action).toBe('sheet');
  });

  it('sheetConfig drops every tile-only key', () => {
    const s = sheetConfig(normalizeConfig({ entity: 'light.a', size: 'compact', icon: 'bulb', hold_action: 'more-info', show_sparkline: true, controls: 'slider' }));
    for (const k of ['size', 'icon', 'hold_action', 'show_sparkline', 'tap_action', 'controls']) expect(s[k], k).toBeUndefined();
  });
});

describe('RH1 round 2', () => {
  it('the value stays in the body text (its accessible name) at every width; the fold is sr-only from 250 px, never display none', async () => {
    const { tile } = mount('lamp', { size: 'compact' });
    (tile as unknown as { _width: number })._width = 280;
    await settle(tile);
    const body = $(tile, 'button.body')!;
    expect(body.hasAttribute('aria-label')).toBe(false);
    expect(text(body)).toBe('Kitchen Lights On, 71%');
    expect($(tile, '.val')!.getAttribute('aria-hidden')).toBe('true');
    expect(css()).not.toMatch(/\.compact \.fold \{\s*display: none;/);
    // A media volume (no fold) is in the text as sr-only; decision 27: the whole state word is there too.
    const media = mount('med', { size: 'compact' }).tile;
    await settle(media);
    expect(text($(media, '.sub .sr'))).toBe(', 100%');
    const sw = mount('almb').tile;
    await settle(sw);
    expect(text($(sw, 'button.body'))).toBe('Security Armed custom bypass');
  });

  it('measures once per change of text, width or size, in a frame; a state update with the same text does not measure again', async () => {
    const { tile, bh } = mount('swon');
    const spy = vi.spyOn(tile as unknown as { _measureNow: () => void }, '_measureNow');
    await settle(tile);
    await new Promise((r) => setTimeout(r, 40));
    expect(spy).toHaveBeenCalledTimes(1);
    tile.hass = bh.update(bh.ids.swon, { attributes: { friendly_name: 'Decorative Lights', extra: 1 } });
    await settle(tile);
    await new Promise((r) => setTimeout(r, 40));
    expect(spy).toHaveBeenCalledTimes(1);
    tile.hass = bh.update(bh.ids.swon, { state: 'off' });
    await settle(tile);
    await new Promise((r) => setTimeout(r, 40));
    expect(spy).toHaveBeenCalledTimes(2);
    (tile as unknown as { _width: number })._width = 300;
    await settle(tile);
    await new Promise((r) => setTimeout(r, 40));
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it('GD7: Enter or an assistive click after a press on the icon slot runs the body tap, never the stale icon action', async () => {
    const { tile, bh } = mount('lamp', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const thin = $(tile, '.lc-slider-thin')!;
    (tile as unknown as { _pressOnIcon: boolean })._pressOnIcon = true;
    thin.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
    await settle(tile);
    expect(lightSheet()!.isOpen).toBe(true);
    expect(bh.calls).toHaveLength(0);
    lightSheet()!.close();
    (tile as unknown as { _pressOnIcon: boolean })._pressOnIcon = true;
    thin.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 0 }));
    await settle(tile);
    expect(lightSheet()!.isOpen).toBe(true);
    expect(bh.calls).toHaveLength(0);
  });

  it('an explicit icon action other than toggle names itself and drops aria-pressed', async () => {
    const rows: [BoardKey, Record<string, unknown>, string][] = [
      ['swon', { icon_tap_action: 'more-info' }, 'Show Decorative Lights'],
      ['lamp', { icon_tap_action: { action: 'navigate', navigation_path: '/x' } }, 'Open Kitchen Lights'],
      ['lamp', { icon_tap_action: { action: 'perform-action', perform_action: 'light.turn_on' } }, 'Activate Kitchen Lights'],
    ];
    for (const [key, cfg, label] of rows) {
      const { tile } = mount(key, cfg);
      await settle(tile);
      expect($(tile, 'button.power')!.getAttribute('aria-label')).toBe(label);
      expect($(tile, 'button.power')!.hasAttribute('aria-pressed')).toBe(false);
      tile.remove();
    }
    const plain = mount('lamp').tile;
    await settle(plain);
    expect($(plain, 'button.power')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('GD5 for the cover thin bar: a 600 ms drag gives 2 to 4 set_cover_position calls; the cover writer gets its debounce back', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, bh } = mount('cov', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const t = tile as unknown as { slider: LiquidHomeTile['slider']; _lease: { current?: { schedule: { policy: string } } } };
    const cb = t.slider.callbacks;
    cb.onStart!('pointer');
    cb.onDragStart!();
    expect(t._lease.current!.schedule.policy).toBe('throttle');
    for (let i = 0; i <= 12; i++) {
      cb.onPreview!(70 - i * 2, 'pointer');
      await vi.advanceTimersByTimeAsync(50);
      await settle(tile);
    }
    cb.onEnd!(46, 'pointer');
    await settle(tile);
    const writes = bh.calls.filter((c) => c.service === 'set_cover_position');
    expect(writes.length).toBeGreaterThanOrEqual(2);
    expect(writes.length).toBeLessThanOrEqual(4);
    expect(writes.at(-1)!.data).toMatchObject({ position: 46 });
    expect(t._lease.current!.schedule.policy).toBe('debounce');
  });
});
