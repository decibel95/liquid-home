import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from 'playwright/test';
import { stubFavicon, watchErrors, writeReport } from './support/helpers';

/**
 * Plan 2.9 / D-9: an axe scan of the dev harness (/dev/, every fixture on dark and on light glass, all four cards).
 * Zero serious or critical violations. Every violation is printed and attached (id, impact, nodes), whatever its impact.
 */
interface Scan {
  scope: string;
  /** The harness URL to scan (default `/dev/`). */
  url?: string;
  include?: string;
  exclude?: string | string[];
  disable?: string[];
  /** The scan must have cards to look at: this selector must match at least `min` elements (a scan of nothing passes). */
  cards?: { selector: string; min: number };
}
/**
 * The editors section (#slot-editors) renders the editors on HA's default theme, where the selected segment is
 * --text-primary-color (#fff) on --primary-color (#03a9f4), 2.62:1. That is HA's theme, identical to Liquid Climate's
 * editors (same core editorStyles rule) and to HA's own primary-filled controls, so the whole-page scan leaves the
 * section out and a separate scan covers it with every rule except color-contrast.
 */
const SCANS: Scan[] = [
  // 0.6: the harness page holds about 26,000 nodes; one axe run over all of it crashes Chromium's renderer ("Target crashed", at 0.6
  // with the lock and alarm slots, reproducible on an idle machine). The page chrome and the light card slot are scanned here and every
  // other slot by the scans below (the dark and light glass scans cover every glass column of the page).
  { scope: 'harness page chrome and the light card slot, the other slots aside', exclude: ['#slot-editors', '#slot-cover', '#slot-fan', '#slot-media', '#slot-sensor', '#slot-device', '#slot-lock', '#slot-alarm', '#slot-tile', '#slot-badge', '#slot-room'] },
  { scope: 'editors section, all rules except color-contrast (HA default theme primary on white)', include: '#slot-editors', disable: ['color-contrast'] },
  { scope: 'dark glass', include: '[data-glass="dark"]' },
  { scope: 'light glass', include: '[data-glass="light"]' },
  // H9 (plan 2.12): every cover and fan fixture state, one scan per domain and glass.
  { scope: 'cover card states on dark glass', include: '#slot-cover [data-glass="dark"]', cards: { selector: '#slot-cover [data-glass="dark"] liquid-home-cover-card', min: 12 } },
  { scope: 'cover card states on light glass', include: '#slot-cover [data-glass="light"]', cards: { selector: '#slot-cover [data-glass="light"] liquid-home-cover-card', min: 12 } },
  { scope: 'fan card states on dark glass', include: '#slot-fan [data-glass="dark"]', cards: { selector: '#slot-fan [data-glass="dark"] liquid-home-fan-card', min: 15 } },
  { scope: 'fan card states on light glass', include: '#slot-fan [data-glass="light"]', cards: { selector: '#slot-fan [data-glass="light"] liquid-home-fan-card', min: 15 } },
  // H9 (plan 2.11): every media card fixture state (28 per glass), and the media tiles and badges of the tile and badge slots.
  { scope: 'media card states on dark glass', include: '#slot-media [data-glass="dark"]', cards: { selector: '#slot-media [data-glass="dark"] liquid-home-media-card', min: 28 } },
  { scope: 'media card states on light glass', include: '#slot-media [data-glass="light"]', cards: { selector: '#slot-media [data-glass="light"] liquid-home-media-card', min: 28 } },
  { scope: 'media tiles on dark glass', include: '#slot-tile [data-glass="dark"]', cards: { selector: '#slot-tile [data-glass="dark"] liquid-home-tile[data-entity^="media_player."]', min: 24 } },
  { scope: 'media tiles on light glass', include: '#slot-tile [data-glass="light"]', cards: { selector: '#slot-tile [data-glass="light"] liquid-home-tile[data-entity^="media_player."]', min: 24 } },
  { scope: 'media badges on dark glass', include: '#slot-badge [data-glass="dark"]', cards: { selector: '#slot-badge [data-glass="dark"] liquid-home-badge[data-entity^="media_player."]', min: 24 } },
  { scope: 'media badges on light glass', include: '#slot-badge [data-glass="light"]', cards: { selector: '#slot-badge [data-glass="light"] liquid-home-badge[data-entity^="media_player."]', min: 24 } },
  // H10 (plan 2.13): the 0.5 sensor and device states of the dev harness, both glasses (35 sensor card states, the 9 device cells,
  // 22 sensor and 10 binary sensor tiles, the sensor badges in pill and round form).
  { scope: 'sensor card states on dark glass', include: '#slot-sensor [data-glass="dark"]', cards: { selector: '#slot-sensor [data-glass="dark"] liquid-home-sensor-card', min: 35 } },
  { scope: 'sensor card states on light glass', include: '#slot-sensor [data-glass="light"]', cards: { selector: '#slot-sensor [data-glass="light"] liquid-home-sensor-card', min: 35 } },
  { scope: 'device card states on dark glass', include: '#slot-device [data-glass="dark"]', cards: { selector: '#slot-device [data-glass="dark"] liquid-home-device-card', min: 9 } },
  { scope: 'device card states on light glass', include: '#slot-device [data-glass="light"]', cards: { selector: '#slot-device [data-glass="light"] liquid-home-device-card', min: 9 } },
  { scope: 'sensor tiles on dark glass', include: '#slot-tile [data-glass="dark"]', cards: { selector: '#slot-tile [data-glass="dark"] liquid-home-tile[data-entity^="sensor."]', min: 22 } },
  { scope: 'sensor tiles on light glass', include: '#slot-tile [data-glass="light"]', cards: { selector: '#slot-tile [data-glass="light"] liquid-home-tile[data-entity^="sensor."]', min: 22 } },
  { scope: 'binary sensor tiles on dark glass', include: '#slot-tile [data-glass="dark"]', cards: { selector: '#slot-tile [data-glass="dark"] liquid-home-tile[data-entity^="binary_sensor."]', min: 10 } },
  { scope: 'binary sensor tiles on light glass', include: '#slot-tile [data-glass="light"]', cards: { selector: '#slot-tile [data-glass="light"] liquid-home-tile[data-entity^="binary_sensor."]', min: 10 } },
  { scope: 'sensor badges on dark glass', include: '#slot-badge [data-glass="dark"]', cards: { selector: '#slot-badge [data-glass="dark"] liquid-home-badge[data-entity^="sensor."]', min: 46 } },
  { scope: 'sensor badges on light glass', include: '#slot-badge [data-glass="light"]', cards: { selector: '#slot-badge [data-glass="light"] liquid-home-badge[data-entity^="sensor."]', min: 46 } },
  { scope: 'binary sensor badges on dark glass', include: '#slot-badge [data-glass="dark"]', cards: { selector: '#slot-badge [data-glass="dark"] liquid-home-badge[data-entity^="binary_sensor."]', min: 20 } },
  { scope: 'binary sensor badges on light glass', include: '#slot-badge [data-glass="light"]', cards: { selector: '#slot-badge [data-glass="light"] liquid-home-badge[data-entity^="binary_sensor."]', min: 20 } },
  // H10 (0.6, plan 2.16): the lock and alarm cards (every fixture state, the keypad cells open) and the compact tiles of the 0.6 board.
  { scope: 'lock card states on dark glass', include: '#slot-lock [data-glass="dark"]', cards: { selector: '#slot-lock [data-glass="dark"] liquid-home-lock-card', min: 13 } },
  { scope: 'lock card states on light glass', include: '#slot-lock [data-glass="light"]', cards: { selector: '#slot-lock [data-glass="light"] liquid-home-lock-card', min: 13 } },
  { scope: 'alarm card states with the keypads open on dark glass', include: '#slot-alarm [data-glass="dark"]', cards: { selector: '#slot-alarm [data-glass="dark"] liquid-home-alarm-card', min: 18 } },
  { scope: 'alarm card states with the keypads open on light glass', include: '#slot-alarm [data-glass="light"]', cards: { selector: '#slot-alarm [data-glass="light"] liquid-home-alarm-card', min: 18 } },
  { scope: 'compact tiles of the 0.6 board on dark glass', url: '/dev/?board06&size=compact&glass=dark', include: '[data-board="dark"]', cards: { selector: '[data-board="dark"] liquid-home-tile', min: 150 } },
  { scope: 'compact tiles of the 0.6 board on light glass', url: '/dev/?board06&size=compact&glass=light', include: '[data-board="light"]', cards: { selector: '[data-board="light"] liquid-home-tile', min: 150 } },
  { scope: 'default size tiles of the 0.6 board on dark glass', url: '/dev/?board06&size=default&glass=dark', include: '[data-board="dark"]', cards: { selector: '[data-board="dark"] liquid-home-tile', min: 100 } },
  { scope: 'default size tiles of the 0.6 board on light glass', url: '/dev/?board06&size=default&glass=light', include: '[data-board="light"]', cards: { selector: '[data-board="light"] liquid-home-tile', min: 100 } },
  { scope: 'room cards (sensor line and alert chip) on the harness', include: '#slot-room', cards: { selector: '#slot-room liquid-home-room', min: 36 } },
];

async function settle(page: Page, url = '/dev/'): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => document.querySelectorAll('liquid-home-light-card').length > 0);
  // The fill transition is 0.8 s; contrast is measured on the settled page.
  await page.waitForTimeout(1500);
}

async function scan(page: Page, { include, exclude, disable }: Scan, info: TestInfo) {
  let builder = new AxeBuilder({ page });
  if (include) builder = builder.include(include);
  // One exclude() per selector: an array is a path through shadow roots and frames in axe, not a list.
  for (const sel of [exclude ?? []].flat()) builder = builder.exclude(sel);
  if (disable) builder = builder.disableRules(disable);
  const results = await builder.analyze();
  const report = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.length,
    targets: v.nodes.map((n) => n.target.join(' >> ')),
    detail: v.nodes.map((n) => ({ html: n.html.slice(0, 300), why: n.failureSummary })),
  }));
  const summary = `axe (${results.testEngine.name} ${results.testEngine.version}): ${results.passes.length} rules passed, ${report.length} violations, ${results.incomplete.length} incomplete`;
  console.log(`${info.title}: ${summary}`);
  for (const v of report) console.log(`  violation ${v.id} [${v.impact}] x${v.nodes}: ${v.help}\n    first: ${v.targets[0]}`);
  await writeReport(`axe-${info.title.replace(/\W+/g, '-').toLowerCase()}.json`, {
    summary,
    violations: report,
    incomplete: results.incomplete.map((i) => ({ id: i.id, nodes: i.nodes.length })),
  });
  return report;
}

for (const sc of SCANS) {
  const { scope } = sc;
  test(`axe: ${scope} has no serious or critical violation`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await settle(page, sc.url);
    if (sc.cards) expect(await page.locator(sc.cards.selector).count(), `cards in ${sc.scope}`).toBeGreaterThanOrEqual(sc.cards.min);
    const report = await scan(page, sc, info);
    expect(errors).toEqual([]);
    expect(report.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });
}

/**
 * H9: states a static scan does not see: a media card with its chip menu open (Source, a TV) and the media sheet (header
 * actions Shuffle, Repeat, History, Close around the hosted card), on both glasses.
 */
for (const glass of ['dark', 'light'] as const) {
  test(`axe: media card with the Source chip menu open on ${glass} glass has no serious or critical violation`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto(`/dev/?media=tv_sources&glass=${glass}`);
    await page.waitForFunction(() => document.querySelectorAll('liquid-home-media-card').length > 0);
    await page.locator(`#slot-media [data-glass="${glass}"] .chip[data-chip="source"]`).click();
    await expect(page.locator(`#slot-media [data-glass="${glass}"] .mitem`).first()).toBeVisible();
    await page.waitForTimeout(1200);
    const report = await scan(page, { scope: `open chip menu, ${glass}`, include: `#slot-media [data-glass="${glass}"]` }, info);
    expect(errors).toEqual([]);
    expect(report.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test(`axe: media sheet opened from a tile on ${glass} glass has no serious or critical violation`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto(`/dev/?domain=media&glass=${glass}`);
    await page.waitForFunction(() => document.querySelectorAll('liquid-home-tile[data-entity^="media_player."]').length > 5);
    await page.locator('#slot-tile liquid-home-tile[data-fixture="shuffle repeat"] button.body').click();
    await expect(page.locator('liquid-home-sheet liquid-home-media-card')).toBeVisible();
    await expect(page.locator('liquid-home-sheet button.history')).toBeVisible();
    await page.waitForTimeout(1500);
    const report = await scan(page, { scope: `media sheet, ${glass}`, include: 'liquid-home-sheet' }, info);
    expect(errors).toEqual([]);
    expect(report.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });
}

/**
 * H10 (plan 2.13): states a static scan does not see. A sensor card mid-scrub with keyboard focus on its sparkline (hairline,
 * dot, focus ring, live region), the device card with Configuration and Diagnostic open, and the sensor sheet opened from a
 * tile, on both glasses.
 */
for (const glass of ['dark', 'light'] as const) {
  test(`axe: sensor card mid-scrub with keyboard focus on ${glass} glass has no serious or critical violation`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto(`/dev/?sensor=ramp&glass=${glass}`);
    await page.waitForFunction(() => document.querySelectorAll('#slot-sensor liquid-home-sensor-card').length > 0);
    await page.waitForTimeout(800);
    await page.locator(`#slot-sensor [data-glass="${glass}"] .lc-spark-card`).focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator(`#slot-sensor [data-glass="${glass}"] .lc-spark-live`)).toHaveText(/\d{2}:\d{2}$/);
    await page.waitForTimeout(1200);
    const report = await scan(page, { scope: `sensor card scrub, ${glass}`, include: `#slot-sensor [data-glass="${glass}"]` }, info);
    expect(errors).toEqual([]);
    expect(report.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test(`axe: device card with Configuration and Diagnostic open on ${glass} glass has no serious or critical violation`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto(`/dev/?device=multisensor_open&glass=${glass}`);
    await page.waitForFunction(() => document.querySelectorAll('#slot-device liquid-home-device-card').length > 0);
    await page.waitForTimeout(800);
    await expect(page.locator(`#slot-device [data-glass="${glass}"] button.shead[aria-expanded="true"]`)).toHaveCount(2);
    const report = await scan(page, { scope: `device card open, ${glass}`, include: `#slot-device [data-glass="${glass}"]` }, info);
    expect(errors).toEqual([]);
    expect(report.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test(`axe: sensor sheet opened from a tile on ${glass} glass has no serious or critical violation`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto(`/dev/?domain=sensor&glass=${glass}`);
    await page.waitForFunction(() => document.querySelectorAll('#slot-tile liquid-home-tile[data-entity^="sensor."]').length > 5);
    await page.locator('#slot-tile liquid-home-tile[data-fixture="ramp"] button.body').first().click();
    await expect(page.locator('liquid-home-sheet liquid-home-sensor-card')).toBeVisible();
    await expect(page.locator('liquid-home-sheet button.history')).toBeVisible();
    await page.waitForTimeout(1500);
    const report = await scan(page, { scope: `sensor sheet, ${glass}`, include: 'liquid-home-sheet' }, info);
    expect(errors).toEqual([]);
    expect(report.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });
}

/**
 * H10 (plan 2.16): the keypad in use. An alarm card whose keypad is open with digits entered and a key focused, and the keypad at the
 * 44 px fallback (a 230 px card), on both glasses. The compact slider tile with keyboard focus (the ring at offset 3) is scanned too.
 */
for (const glass of ['dark', 'light'] as const) {
  test(`axe: alarm keypad with digits entered and a key focused on ${glass} glass has no serious or critical violation`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto(`/dev/?alarm=armed_away-keypad&glass=${glass}&widths=230,320`);
    await expect(page.locator(`#slot-alarm [data-glass="${glass}"] liquid-home-alarm-card .lc-keypad`).first()).toBeVisible();
    const keys = page.locator(`#slot-alarm [data-glass="${glass}"] liquid-home-alarm-card .lc-keypad-key[aria-label="5"]`);
    for (let i = 0; i < 2; i++) {
      await keys.nth(i).click();
      await keys.nth(i).click();
    }
    await keys.first().focus();
    await page.waitForTimeout(1200);
    const report = await scan(page, { scope: `alarm keypad in use, ${glass}`, include: `#slot-alarm [data-glass="${glass}"]` }, info);
    expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
    expect(report.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test(`axe: compact slider tile with keyboard focus on ${glass} glass has no serious or critical violation`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto(`/dev/?board06&size=compact&w=188&glass=${glass}`);
    await page.waitForFunction(() => document.querySelectorAll('[data-row="s2-thin-384"]').length > 0);
    await page.waitForTimeout(800);
    await page.locator(`[data-board="${glass}"] [data-row="s2-thin-384"] [role="slider"]`).focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(1000);
    const report = await scan(page, { scope: `compact slider tile focused, ${glass}`, include: `[data-board="${glass}"] [data-part="actions"]` }, info);
    expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
    expect(report.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });
}

/**
 * Liquid Home 0.7 (plan 2.8): the whole 0.7 badge matrix of the dev harness (the show_* switches, person, vacuum, the fault
 * rule, the generic state badge, number and select, the scrolling header row), one scan per glass.
 */
for (const glass of ['dark', 'light'] as const) {
  test(`axe: the 0.7 badge matrix on ${glass} glass has no serious or critical violation`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await settle(page, `/dev/?domain=matrix&glass=${glass}`);
    const matrix = `[data-board="${glass}"]`;
    expect(await page.locator(`${matrix} liquid-home-badge`).count(), 'badges in the matrix').toBeGreaterThanOrEqual(80);
    for (const prefix of ['select.', 'input_select.', 'number.', 'person.', 'vacuum.', 'valve.']) {
      expect(await page.locator(`${matrix} liquid-home-badge[data-entity^="${prefix}"]`).count(), prefix).toBeGreaterThanOrEqual(2);
    }
    const report = await scan(page, { scope: `0.7 badge matrix, ${glass}`, include: matrix }, info);
    expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
    expect(report.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });
}

/**
 * Liquid Home 0.7: the number steps tile, the number slider tile (default and thin bar), the select tile and its open
 * choice list, on both glasses, on the built bundle (tiles page).
 */
for (const glass of ['dark', 'light'] as const) {
  test(`axe: number and select tiles with the choice list open on ${glass} glass have no serious or critical violation`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto(`/test/e2e/pages/tiles.html?glass=${glass}`);
    await page.waitForFunction(() => (window as unknown as { __tiles?: { ready: boolean } }).__tiles?.ready === true);
    const add = (spec: Record<string, unknown>) => page.evaluate((s) => (window as unknown as { __tiles: { add(s: unknown): void } }).__tiles.add(s), spec);
    await add({ id: 'n1', entity: 'number.temperature_setting', width: 300 });
    await add({ id: 'n2', entity: 'number.temperature_setting', width: 300, config: { size: 'compact' } });
    await add({ id: 'n3', entity: 'input_number.lh_fixture_comfort', width: 300, config: { controls: 'slider' } });
    await add({ id: 'n4', entity: 'input_number.lh_fixture_comfort', width: 300, config: { size: 'compact', controls: 'slider' } });
    await add({ id: 's1', entity: 'select.speed', width: 300 });
    await add({ id: 's2', entity: 'input_select.lh_fixture_program', width: 300, config: { size: 'compact' } });
    await page.waitForTimeout(500);
    await page.locator('#s1 button.chip').click();
    await expect(page.locator('#s1 [role="menu"]')).toBeVisible();
    await page.waitForTimeout(600);
    const report = await scan(page, { scope: `number and select tiles with the list open, ${glass}`, include: '#stage' }, info);
    expect(errors).toEqual([]);
    expect(report.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });
}

/**
 * The pickers page: the entity combobox open with its rows, the multi-value picker with its chips and the icon panel open.
 * color-contrast is left out of the page scan (the selected chip is HA's default primary fill, #03a9f4, 2.01:1 with the
 * text colour, the same HA theme case as the editors scan above); the readability of the row text is its own test below.
 */
for (const kind of ['entity', 'multi', 'icon'] as const) {
  test(`axe: the ${kind} picker open has no serious or critical violation`, async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto('/test/e2e/pages/pickers.html');
    await page.waitForFunction(() => (window as unknown as { __pickers?: { ready: boolean } }).__pickers?.ready === true);
    await page.evaluate((k) => {
      const p = (window as unknown as { __pickers: { mount(kind: string, o: unknown): void } }).__pickers;
      if (k === 'icon') p.mount('icon', { label: 'Icon' });
      else p.mount('entity', { label: 'Entity', ...(k === 'multi' ? { multiple: true, value: ['light.lh_fixture_light_0', 'switch.lh_fixture_switch_1'] } : {}) });
    }, kind);
    await page.locator(`liquid-home-${kind === 'icon' ? 'icon' : 'entity'}-picker input[role="combobox"]`).first().click();
    await page.waitForTimeout(500);
    const report = await scan(page, { scope: `${kind} picker open`, disable: ['color-contrast'] }, info);
    expect(errors.filter((e) => !e.includes('Home Assistant selectors are not available'))).toEqual([]);
    expect(report.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });
}

/** WCAG contrast ratio of two CSS rgb() colours. */
const ratio = (a: string, b: string): number => {
  const lum = (c: string) => {
    const [r, g, bl] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map((v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

/**
 * The text of a picker row against the panel background, on a dark HA theme. The panel is a `popover`, whose user agent style
 * sets `color: CanvasText`; core 0.9.0-dev.6 sets `color: var(--primary-text-color)` on the panel, so the row name is light
 * on the dark panel whatever the page's `color-scheme` (the fixture sets none on purpose: this proves the independence).
 */
for (const kind of ['entity', 'icon'] as const) {
  test(`picker panel text is readable on a dark theme (${kind}, 4.5:1)`, async ({ page }) => {
    await stubFavicon(page);
    await page.goto('/test/e2e/pages/pickers.html');
    await page.waitForFunction(() => (window as unknown as { __pickers?: { ready: boolean } }).__pickers?.ready === true);
    await page.evaluate((k) => (window as unknown as { __pickers: { mount(kind: string, o: unknown): void } }).__pickers.mount(k, { label: 'Picker' }), kind);
    await page.locator(`liquid-home-${kind}-picker input[role="combobox"]`).first().click();
    const text = kind === 'entity' ? '.prow .pname span:first-child' : '[role="option"][data-icon="drop"]';
    const colours = await page.locator(`liquid-home-${kind}-picker ${text}`).first().evaluate((el) => {
      const panel = el.closest('[data-panel]')!;
      return { fg: getComputedStyle(el).color, bg: getComputedStyle(panel).backgroundColor };
    });
    expect(ratio(colours.fg, colours.bg), `${colours.fg} on ${colours.bg}`).toBeGreaterThanOrEqual(4.5);
  });
}
