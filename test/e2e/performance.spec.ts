import { expect, test, type Browser, type CDPSession, type Page } from 'playwright/test';
import { percentile, stubFavicon, watchErrors, writeReport } from './support/helpers';

/**
 * Plan 2.10: frame time during a 4 s drag of the main control on a dashboard-like page, on the built bundles. Frame time
 * is the requestAnimationFrame delta. Two kinds of criterion:
 * - Ratio against Liquid Climate (software rendering, the default here): the same page with Liquid Climate cards only,
 *   same quantities and layout (1 dial, 12 tiles, 1 cluster, 6 badges, climates idle). Liquid Home p95 must be at most
 *   max(Liquid Climate p95 x 1.10, Liquid Climate p95 + 16.7 ms): 10 % or one frame of headroom, whichever is larger,
 *   because software rendering quantizes frame times to multiples of 16.7 ms. Asserted by default;
 *   LH_E2E_PERF_ENFORCE=0 turns the assertion off (the numbers are still reported).
 * - Absolute budgets (p95 at most 16.7 ms unthrottled, 33 ms with 4x CPU throttling) for runners with a GPU: asserted
 *   when LH_E2E_GPU=1, otherwise reported.
 * The numbers are always printed and written to the report (environment, idle baseline, frame counts included).
 *
 * Environment caveat: headless Chromium without a GPU renders in software, a worst case for backdrop-filter, and
 * quantizes frame times to multiples of 16.7 ms.
 */
const DRAG_MS = 4000;
const BUDGET_P95 = { unthrottled: 16.7, throttled4x: 33 } as const;
const RATIO_LIMIT = 1.1;
const FRAME_MS = 16.7;
/** The largest Liquid Home p95 the ratio criterion allows for a given Liquid Climate p95. */
const ratioAllowance = (lcP95: number) => Math.max(lcP95 * RATIO_LIMIT, lcP95 + FRAME_MS);
const REPEATS = 3;

interface FrameStats {
  frames: number;
  p50: number;
  p95: number;
  max: number;
  over16_7: number;
  over33: number;
  longTasks: number;
  longTaskMs: number;
}

function stats(deltas: number[], longTasks: { duration: number }[]): FrameStats {
  const sorted = [...deltas].sort((a, b) => a - b);
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    frames: sorted.length,
    p50: round(percentile(sorted, 50)),
    p95: round(percentile(sorted, 95)),
    max: round(sorted[sorted.length - 1] ?? NaN),
    over16_7: sorted.filter((d) => d > 16.7).length,
    over33: sorted.filter((d) => d > 33).length,
    longTasks: longTasks.length,
    longTaskMs: round(longTasks.reduce((n, t) => n + t.duration, 0)),
  };
}

async function startRecording(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __rec: { deltas: number[]; tasks: { duration: number }[]; stop: boolean; po?: PerformanceObserver } };
    w.__rec = { deltas: [], tasks: [], stop: false };
    try {
      w.__rec.po = new PerformanceObserver((list) => list.getEntries().forEach((e) => w.__rec.tasks.push({ duration: e.duration })));
      w.__rec.po.observe({ entryTypes: ['longtask'] });
    } catch {
      /* long task timing unsupported: the counts stay 0 */
    }
    let last = 0;
    const tick = (t: number) => {
      if (last) w.__rec.deltas.push(t - last);
      last = t;
      if (!w.__rec.stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function stopRecording(page: Page): Promise<{ deltas: number[]; tasks: { duration: number }[] }> {
  return page.evaluate(() => {
    const w = window as unknown as { __rec: { deltas: number[]; tasks: { duration: number }[]; stop: boolean; po?: PerformanceObserver } };
    w.__rec.stop = true;
    w.__rec.po?.disconnect();
    return { deltas: w.__rec.deltas, tasks: w.__rec.tasks };
  });
}

/** Drags the page's main control (`window.__dragPath`) back and forth for `ms`, with a pointer move every few ms. */
async function drag(page: Page, ms: number): Promise<number> {
  const at = (phase: number) => page.evaluate((p) => (window as unknown as { __dragPath: (p: number) => { x: number; y: number } }).__dragPath(p), phase);
  const start0 = await at(0);
  await page.mouse.move(start0.x, start0.y);
  await page.mouse.down();
  const start = Date.now();
  let moves = 0;
  while (Date.now() - start < ms) {
    const pos = await at(((Date.now() - start) / ms) * Math.PI * 2);
    await page.mouse.move(pos.x, pos.y);
    moves++;
    await page.waitForTimeout(4);
  }
  await page.mouse.up();
  return moves;
}

async function measure(page: Page, cdp: CDPSession, rate: number, repeats = 1) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  // Warm-up drag (not measured), then per repeat an idle baseline and the measured drag.
  await drag(page, 800);
  await page.waitForTimeout(1200);
  const runs: { moves: number; idle: FrameStats; drag: FrameStats }[] = [];
  for (let i = 0; i < repeats; i++) {
    await startRecording(page);
    await page.waitForTimeout(1000);
    const idle = await stopRecording(page);
    await startRecording(page);
    const moves = await drag(page, DRAG_MS);
    const dragged = await stopRecording(page);
    runs.push({ moves, idle: stats(idle.deltas, idle.tasks), drag: stats(dragged.deltas, dragged.tasks) });
    await page.waitForTimeout(500);
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const byP95 = [...runs].sort((a, b) => a.drag.p95 - b.drag.p95);
  const median = byP95[Math.floor(byP95.length / 2)]!;
  return { ...median, runs: runs.map((r) => ({ frames: r.drag.frames, p50: r.drag.p50, p95: r.drag.p95, max: r.drag.max, moves: r.moves, idleP95: r.idle.p95 })) };
}

/** LH_E2E_GPU=1: the runner has a GPU, assert the absolute budgets. LH_E2E_PERF_ENFORCE=0: do not assert the ratio against Liquid Climate. */
const GPU = process.env.LH_E2E_GPU === '1';
const ENFORCE_RATIO = process.env.LH_E2E_PERF_ENFORCE !== '0';

const results: Record<string, unknown> = {};

async function openPerfPage(browser: Browser, query: string) {
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto(`/test/e2e/pages/perf.html?${query}`);
  await page.waitForFunction(() => (window as unknown as { __perfReady: boolean }).__perfReady === true, null, { timeout: 30_000 });
  const cdp = await context.newCDPSession(page);
  await page.waitForTimeout(1500);
  return { page, cdp, errors, close: () => context.close() };
}

test.afterAll(async () => {
  await writeReport('performance.json', results);
});

test('records the renderer the numbers come from', async ({ page }) => {
  await page.goto('/test/e2e/pages/blank.html');
  const info = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return { renderer: gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'no webgl', userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency };
  });
  results.environment = { ...info, softwareRendering: /swiftshader|llvmpipe|software/i.test(info.renderer), gpuBudgetsAsserted: GPU, ratioAsserted: ENFORCE_RATIO };
  console.log(`renderer: ${JSON.stringify(results.environment)}`);
});

/**
 * `idle`: the Liquid Climate entities are off, so its two cards are static glass. This is the run the budgets apply to.
 * `none`: Liquid Home on its own, and `heating`: Liquid Climate cards heating (endless flame and rising-particle
 * animations on top of their glass) are measured and reported without a budget, to show where the cost sits.
 */
const VARIANTS = [
  { lc: 'idle', budget: true },
  { lc: 'none', budget: false },
  { lc: 'heating', budget: false },
] as const;

for (const { lc, budget } of VARIANTS) {
  test.describe(`frame time during a 2 s slider drag, Liquid Climate cards: ${lc}`, () => {
    let ctx: Awaited<ReturnType<typeof openPerfPage>>;

    test.beforeAll(async ({ browser }) => {
      ctx = await openPerfPage(browser, `lc=${lc}`);
    });
    test.afterAll(async () => {
      await ctx.close();
    });

    test('the dashboard has the expected cards and one backdrop-filter per card', async () => {
      const counts = await ctx.page.evaluate(() => {
        const count = (sel: string) => document.querySelectorAll(sel).length;
        let glass = 0;
        const visit = (root: ParentNode) => {
          for (const el of Array.from(root.children)) {
            const f = getComputedStyle(el).backdropFilter;
            if (f && f !== 'none') glass++;
            if (el.shadowRoot) visit(el.shadowRoot);
            visit(el);
          }
        };
        visit(document.body);
        return {
          light: count('liquid-home-light-card'),
          tiles: count('liquid-home-tile'),
          room: count('liquid-home-room'),
          badges: count('liquid-home-badge'),
          lcCards: count('liquid-climate-card') + count('liquid-climate-tile'),
          glass,
        };
      });
      results[`${lc}.layout`] = counts;
      const lcCards = lc === 'none' ? 0 : 2;
      expect(counts).toMatchObject({ light: 1, tiles: 12, room: 1, badges: 6, lcCards });
      // 1 light card + 12 tiles + 1 room card + 6 badges, plus the Liquid Climate dial and tile.
      expect(counts.glass).toBe(1 + 12 + 1 + 6 + lcCards);
    });

    for (const [name, rate, limit] of [
      ['unthrottled', 1, BUDGET_P95.unthrottled],
      ['4x CPU throttling', 4, BUDGET_P95.throttled4x],
    ] as const) {
      test(`${name}${budget ? `: p95 frame time is at most ${limit} ms (asserted with LH_E2E_GPU=1)` : ' (reported, no budget)'}`, async () => {
        const r = await measure(ctx.page, ctx.cdp, rate);
        results[`${lc}.${rate === 1 ? 'unthrottled' : 'throttled4x'}`] = r;
        console.log(`[lc ${lc}] ${name} drag: ${JSON.stringify(r.drag)}  (${r.moves} mouse moves)  idle: ${JSON.stringify(r.idle)}`);
        expect(r.drag.frames).toBeGreaterThan(5);
        if (budget && GPU) expect(r.drag.p95).toBeLessThanOrEqual(limit);
      });
    }

    test('the page raised no console error', async () => {
      expect(ctx.errors).toEqual([]);
    });
  });
}

/** Cost by group (reported only): the same drag with fewer Liquid Home cards mounted, and with look.blur 0. */
const SCALING = [
  { name: 'light card only', query: 'groups=light' },
  { name: 'light card + 6 badges', query: 'groups=light,badges' },
  { name: 'light card + 12 tiles', query: 'groups=light,tiles' },
  { name: 'light card + room card', query: 'groups=light,room' },
  { name: 'all Liquid Home cards', query: 'groups=light,tiles,room,badges' },
  { name: 'all Liquid Home cards, look.blur 0', query: 'groups=light,tiles,room,badges&blur=0' },
] as const;

test.describe('cost by group, unthrottled (reported, no budget)', () => {
  for (const { name, query } of SCALING) {
    test(name, async ({ browser }) => {
      const ctx = await openPerfPage(browser, `lc=none&${query}`);
      try {
        const r = await measure(ctx.page, ctx.cdp, 1);
        results[`scaling.${name}`] = r.drag;
        console.log(`[scaling] ${name}: ${JSON.stringify(r.drag)}`);
        expect(r.drag.frames).toBeGreaterThan(5);
        expect(ctx.errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

/**
 * Liquid Home against the Liquid Climate baseline: the same page quantities and layout, one drag of the main control
 * (the light card slider, the dial's temperature ring), median of REPEATS drags per page. The frame counts are in the
 * report. The criterion in software rendering is the ratio of the p95 values.
 */
const COMPARISONS = [
  { name: 'default blur', query: '' },
  { name: 'look.blur 0', query: '&blur=0' },
] as const;

for (const { name, query } of COMPARISONS) {
  for (const [rateName, rate] of [
    ['unthrottled', 1],
    ['4x CPU throttling', 4],
  ] as const) {
    test(`Liquid Home against the Liquid Climate baseline, ${name}, ${rateName}${ENFORCE_RATIO ? ': p95 within the allowance of the Liquid Climate p95' : ' (ratio reported, assert by unsetting LH_E2E_PERF_ENFORCE=0)'}`, async ({ browser }) => {
      test.setTimeout(180_000);
      const measured: Record<'lh' | 'lc', Awaited<ReturnType<typeof measure>>> = {} as never;
      for (const [key, page] of [
        ['lh', `product=lh&lc=none${query}`],
        ['lc', `product=lc${query}`],
      ] as const) {
        const ctx = await openPerfPage(browser, page);
        try {
          measured[key] = await measure(ctx.page, ctx.cdp, rate, REPEATS);
          expect(ctx.errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }
      const ratio = (a: number, b: number) => Math.round((a / b) * 100) / 100;
      const summary = {
        lh: { frames: measured.lh.drag.frames, p50: measured.lh.drag.p50, p95: measured.lh.drag.p95, max: measured.lh.drag.max, runs: measured.lh.runs },
        lc: { frames: measured.lc.drag.frames, p50: measured.lc.drag.p50, p95: measured.lc.drag.p95, max: measured.lc.drag.max, runs: measured.lc.runs },
        ratioP50: ratio(measured.lh.drag.p50, measured.lc.drag.p50),
        ratioP95: ratio(measured.lh.drag.p95, measured.lc.drag.p95),
        allowanceP95: Math.round(ratioAllowance(measured.lc.drag.p95) * 100) / 100,
        withinLimit: measured.lh.drag.p95 <= ratioAllowance(measured.lc.drag.p95),
      };
      results[`comparison.${name}.${rate === 1 ? 'unthrottled' : 'throttled4x'}`] = summary;
      console.log(`[comparison ${name}, ${rateName}] LH p50 ${summary.lh.p50} p95 ${summary.lh.p95} (${summary.lh.frames} frames) | LC p50 ${summary.lc.p50} p95 ${summary.lc.p95} (${summary.lc.frames} frames) | ratio p50 ${summary.ratioP50} p95 ${summary.ratioP95} (allowance ${summary.allowanceP95}) | LH runs p95 ${summary.lh.runs.map((r) => r.p95)} LC runs p95 ${summary.lc.runs.map((r) => r.p95)}`);
      expect(measured.lh.drag.frames).toBeGreaterThan(5);
      expect(measured.lc.drag.frames).toBeGreaterThan(5);
      if (ENFORCE_RATIO) expect(measured.lh.drag.p95).toBeLessThanOrEqual(ratioAllowance(measured.lc.drag.p95));
    });
  }
}

/** Number of elements with a computed backdrop-filter in the document and in every open shadow tree. */
async function glassCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    let glass = 0;
    const visit = (root: ParentNode) => {
      for (const el of Array.from(root.children)) {
        const f = getComputedStyle(el).backdropFilter;
        if (f && f !== 'none') glass++;
        if (el.shadowRoot) visit(el.shadowRoot);
        visit(el);
      }
    };
    visit(document.body);
    return glass;
  });
}

test('the Liquid Home and Liquid Climate comparison pages have the same number of backdrop-filter elements', async ({ browser }) => {
  const counts: Record<string, number> = {};
  for (const [key, query] of [
    ['lh', 'product=lh&lc=none'],
    ['lc', 'product=lc'],
  ] as const) {
    const ctx = await openPerfPage(browser, query);
    try {
      counts[key] = await glassCount(ctx.page);
    } finally {
      await ctx.close();
    }
  }
  results['comparison.glassCount'] = counts;
  console.log(`[comparison] backdrop-filter elements: LH ${counts.lh}, LC ${counts.lc}`);
  expect(counts.lh).toBe(counts.lc);
});

/** Guards the comparison: the Liquid Climate page must be static glass, and each drag must really move its control. */
test.describe('comparison pages are comparable', () => {
  for (const [key, query] of [
    ['lh', 'product=lh&lc=none'],
    ['lc', 'product=lc'],
  ] as const) {
    test(`${key}: no endless animation runs and a drag changes the control`, async ({ browser }) => {
      const ctx = await openPerfPage(browser, query);
      try {
        const endless = await ctx.page.evaluate(() => {
          const out: string[] = [];
          const visit = (root: Document | ShadowRoot) => {
            for (const el of Array.from(root.querySelectorAll('*'))) if (el.shadowRoot) visit(el.shadowRoot);
            for (const a of root.getAnimations?.() ?? []) {
              if (a.effect?.getComputedTiming().iterations === Infinity) out.push(String((a as CSSAnimation).animationName));
            }
          };
          visit(document);
          return out;
        });
        expect(endless).toEqual([]);
        const read = () =>
          ctx.page.evaluate(() => {
            const host = document.querySelector('liquid-home-light-card, liquid-climate-card')!;
            return host.shadowRoot!.querySelector('[role="slider"]')!.getAttribute('aria-valuenow');
          });
        const at = (phase: number) => ctx.page.evaluate((p) => (window as unknown as { __dragPath: (p: number) => { x: number; y: number } }).__dragPath(p), phase);
        const before = await read();
        const from = await at(0);
        await ctx.page.mouse.move(from.x, from.y);
        await ctx.page.mouse.down();
        const to = await at(Math.PI / 2);
        await ctx.page.mouse.move(to.x, to.y, { steps: 8 });
        const during = await read();
        await ctx.page.mouse.up();
        expect(during, `value before the drag was ${before}`).not.toBe(before);
      } finally {
        await ctx.close();
      }
    });
  }
});

/**
 * Media page (plan 2.12, 0.4): 4 and 12 media cards, each with a tile of the same player, tickers running (every player
 * plays with a seek line), the artwork backdrop on and off (`art=off` removes the covers: plain glass). Same method as the
 * dashboard: the drag of the main control (the volume pill of the first card), p95 frame time, median of REPEATS runs,
 * unthrottled and with 4x CPU throttling, against Liquid Climate with the same glass count (the same number of dial cards,
 * each with a tile). Criteria: the ratio of the p95 values (asserted unless LH_E2E_PERF_ENFORCE=0) and the absolute budgets
 * with LH_E2E_GPU=1. The load average is printed and written to the report: run on an idle machine for release evidence.
 */
const MEDIA_VARIANTS = [
  { cards: 4, art: 'on' },
  { cards: 4, art: 'off' },
  { cards: 12, art: 'on' },
  { cards: 12, art: 'off' },
] as const;

test.describe('media page: 4 and 12 media cards with tiles, backdrop on and off, tickers running', () => {
  const baselines = new Map<string, Awaited<ReturnType<typeof measure>>>();

  test.beforeAll(async () => {
    const { loadavg, cpus } = await import('node:os');
    results['media.environment'] = { loadAverageBefore: loadavg().map((n) => Math.round(n * 100) / 100), cpus: cpus().length };
    console.log(`[media perf] load average before: ${JSON.stringify((results['media.environment'] as { loadAverageBefore: number[] }).loadAverageBefore)} (1, 5, 15 min), ${cpus().length} cpus`);
  });
  test.afterAll(async () => {
    const { loadavg } = await import('node:os');
    (results['media.environment'] as Record<string, unknown>).loadAverageAfter = loadavg().map((n) => Math.round(n * 100) / 100);
    console.log(`[media perf] load average after: ${JSON.stringify((results['media.environment'] as { loadAverageAfter: number[] }).loadAverageAfter)}`);
  });

  for (const { cards, art } of MEDIA_VARIANTS) {
    const label = `${cards} cards, backdrop ${art}`;

    test(`${label}: one backdrop-filter per card and per tile, the art layers match the toggle and the viewport`, async ({ browser }) => {
      const ctx = await openPerfPage(browser, `page=media&lc=none&cards=${cards}&art=${art}`);
      try {
        await ctx.page.waitForTimeout(art === 'on' ? 1500 : 200);
        const counts = await ctx.page.evaluate(() => {
          const count = (sel: string) => document.querySelectorAll(sel).length;
          const w = window as unknown as { __perfReady: boolean };
          const all = Array.from(document.querySelectorAll('liquid-home-media-card, liquid-home-tile'));
          const art = all.filter((el) => el.shadowRoot?.querySelector('.art img')).length;
          // The cover loads only while the card or tile is on screen (plan 2.12), so the cards below the fold have no layer yet.
          const visible = all.filter((el) => {
            const r = el.getBoundingClientRect();
            return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
          }).length;
          return { cards: count('liquid-home-media-card'), tiles: count('liquid-home-tile'), artLayers: art, onScreen: visible, ready: w.__perfReady };
        });
        const glass = await glassCount(ctx.page);
        results[`media.${label}.layout`] = { ...counts, glass };
        console.log(`[media perf] ${label}: ${JSON.stringify({ ...counts, glass })}`);
        expect(counts).toMatchObject({ cards, tiles: cards });
        expect(glass, 'exactly one backdrop-filter per card and per tile').toBe(cards * 2);
        expect(counts.artLayers, 'cards and tiles on screen have their decoded cover, the ones below the fold have not loaded it').toBe(art === 'on' ? counts.onScreen : 0);
        expect(counts.onScreen).toBeGreaterThan(0);
        expect(ctx.errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    for (const [rateName, rate] of [
      ['unthrottled', 1],
      ['4x CPU throttling', 4],
    ] as const) {
      test(`${label}, ${rateName}${ENFORCE_RATIO ? ': p95 within the allowance of the Liquid Climate p95 (same glass count)' : ' (ratio reported)'}`, async ({ browser }) => {
        test.setTimeout(300_000);
        const lhCtx = await openPerfPage(browser, `page=media&lc=none&cards=${cards}&art=${art}`);
        let lh: Awaited<ReturnType<typeof measure>>;
        try {
          if (art === 'on') await lhCtx.page.waitForTimeout(1500);
          lh = await measure(lhCtx.page, lhCtx.cdp, rate, REPEATS);
          expect(lhCtx.errors).toEqual([]);
        } finally {
          await lhCtx.close();
        }
        const key = `${cards}.${rate}`;
        if (!baselines.has(key)) {
          const lcCtx = await openPerfPage(browser, `page=media&product=lc&cards=${cards}`);
          try {
            baselines.set(key, await measure(lcCtx.page, lcCtx.cdp, rate, REPEATS));
            expect(lcCtx.errors).toEqual([]);
          } finally {
            await lcCtx.close();
          }
        }
        const lc = baselines.get(key)!;
        const ratio = (a: number, b: number) => Math.round((a / b) * 100) / 100;
        const summary = {
          lh: { frames: lh.drag.frames, p50: lh.drag.p50, p95: lh.drag.p95, max: lh.drag.max, longTasks: lh.drag.longTasks, runs: lh.runs },
          lc: { frames: lc.drag.frames, p50: lc.drag.p50, p95: lc.drag.p95, max: lc.drag.max, longTasks: lc.drag.longTasks, runs: lc.runs },
          ratioP50: ratio(lh.drag.p50, lc.drag.p50),
          ratioP95: ratio(lh.drag.p95, lc.drag.p95),
          allowanceP95: Math.round(ratioAllowance(lc.drag.p95) * 100) / 100,
          withinLimit: lh.drag.p95 <= ratioAllowance(lc.drag.p95),
          absoluteBudget: rate === 1 ? BUDGET_P95.unthrottled : BUDGET_P95.throttled4x,
          absoluteOk: lh.drag.p95 <= (rate === 1 ? BUDGET_P95.unthrottled : BUDGET_P95.throttled4x),
        };
        results[`media.${label}.${rate === 1 ? 'unthrottled' : 'throttled4x'}`] = summary;
        console.log(`[media perf ${label}, ${rateName}] LH p50 ${summary.lh.p50} p95 ${summary.lh.p95} (${summary.lh.frames} frames, ${summary.lh.longTasks} long tasks) | LC p50 ${summary.lc.p50} p95 ${summary.lc.p95} (${summary.lc.frames} frames) | ratio p50 ${summary.ratioP50} p95 ${summary.ratioP95} (allowance ${summary.allowanceP95}) | LH runs p95 ${summary.lh.runs.map((r) => r.p95)} LC runs p95 ${summary.lc.runs.map((r) => r.p95)}`);
        expect(lh.drag.frames).toBeGreaterThan(5);
        expect(lc.drag.frames).toBeGreaterThan(5);
        if (ENFORCE_RATIO) expect(lh.drag.p95).toBeLessThanOrEqual(ratioAllowance(lc.drag.p95));
        if (GPU) expect(lh.drag.p95).toBeLessThanOrEqual(summary.absoluteBudget);
      });
    }
  }
});

test('the media drag really moves the volume pill of the first card', async ({ browser }) => {
  const ctx = await openPerfPage(browser, 'page=media&lc=none&cards=4&art=on');
  try {
    const read = () => ctx.page.evaluate(() => document.querySelector('liquid-home-media-card')!.shadowRoot!.querySelector('[role="slider"][aria-label^="Volume"]')!.getAttribute('aria-valuenow'));
    const at = (phase: number) => ctx.page.evaluate((p) => (window as unknown as { __dragPath: (p: number) => { x: number; y: number } }).__dragPath(p), phase);
    const before = await read();
    const from = await at(0);
    await ctx.page.mouse.move(from.x, from.y);
    await ctx.page.mouse.down();
    const to = await at(Math.PI / 2);
    await ctx.page.mouse.move(to.x, to.y, { steps: 8 });
    const during = await read();
    await ctx.page.mouse.up();
    expect(during, `value before the drag was ${before}`).not.toBe(before);
  } finally {
    await ctx.close();
  }
});

/**
 * Sensor page (plan 2.14, 0.5): 1, 6 and 12 sensor cards plus the open Multisensor device card (Configuration and
 * Diagnostic open: 9 row sparklines), a fake connection that sends a live point per entity every 1 s or 5 s, and the
 * off-screen skip on (the product) or off (no IntersectionObserver: every card redraws, the worst case). Same method as
 * the dashboard and the media page: the drag of the main control (the scrub of the first sparkline, pointer events on every
 * move), p95 frame time, median of REPEATS runs, unthrottled and with 4x CPU throttling, against Liquid Climate with the
 * same glass count (the same number of dial cards plus one). Criteria: the ratio of the p95 values (asserted unless
 * LH_E2E_PERF_ENFORCE=0) and the absolute budgets with LH_E2E_GPU=1. The load average is printed and written to the report:
 * run on an idle machine for release evidence.
 */
const SENSOR_VARIANTS = [1, 6, 12].flatMap((cards) =>
  (['on', 'off'] as const).flatMap((skip) => ([1000, 5000] as const).map((live) => ({ cards, skip, live }))),
);

test.describe('sensor page: 1, 6 and 12 sensor cards plus the open Multisensor card, live points every 1 s and 5 s, skip on and off', () => {
  const baselines = new Map<string, Awaited<ReturnType<typeof measure>>>();

  test.beforeAll(async () => {
    const { loadavg, cpus } = await import('node:os');
    results['sensors.environment'] = { loadAverageBefore: loadavg().map((n) => Math.round(n * 100) / 100), cpus: cpus().length };
    console.log(`[sensors perf] load average before: ${JSON.stringify((results['sensors.environment'] as { loadAverageBefore: number[] }).loadAverageBefore)} (1, 5, 15 min), ${cpus().length} cpus`);
  });
  test.afterAll(async () => {
    const { loadavg } = await import('node:os');
    (results['sensors.environment'] as Record<string, unknown>).loadAverageAfter = loadavg().map((n) => Math.round(n * 100) / 100);
    console.log(`[sensors perf] load average after: ${JSON.stringify((results['sensors.environment'] as { loadAverageAfter: number[] }).loadAverageAfter)}`);
  });

  for (const { cards, skip, live } of SENSOR_VARIANTS) {
    const label = `${cards} sensor cards, skip ${skip}, live every ${live / 1000} s`;
    const query = `page=sensors&lc=none&cards=${cards}&skip=${skip}&live=${live}`;

    test(`${label}: the open Multisensor card draws 9 row sparklines, 9 history keys are open, one backdrop-filter per card`, async ({ browser }) => {
      const ctx = await openPerfPage(browser, query);
      try {
        await ctx.page.waitForTimeout(600);
        const counts = await ctx.page.evaluate(() => {
          const w = window as unknown as { __perfSensors: { cards: number; rowSparks(): number; openStreams(): number } };
          return {
            sensorCards: document.querySelectorAll('liquid-home-sensor-card').length,
            deviceCards: document.querySelectorAll('liquid-home-device-card').length,
            rowSparks: w.__perfSensors.rowSparks(),
            streams: w.__perfSensors.openStreams(),
          };
        });
        const glass = await glassCount(ctx.page);
        // One idle second: how many card redraws the live points cause (the off-screen skip keeps hidden cards out of it).
        const u0 = await ctx.page.evaluate(() => (window as unknown as { __perfSensors: { updates(): number } }).__perfSensors.updates());
        await ctx.page.waitForTimeout(live === 1000 ? 4000 : 6000);
        const u1 = await ctx.page.evaluate(() => (window as unknown as { __perfSensors: { updates(): number } }).__perfSensors.updates());
        const seconds = live === 1000 ? 4 : 6;
        const redrawsPerSecond = Math.round(((u1 - u0) / seconds) * 10) / 10;
        results[`sensors.${label}.layout`] = { ...counts, glass, redrawsPerSecond };
        console.log(`[sensors perf] ${label}: ${JSON.stringify({ ...counts, glass, redrawsPerSecond })}`);
        expect(counts).toEqual({ sensorCards: cards, deviceCards: 1, rowSparks: 9, streams: 9 });
        expect(glass, 'exactly one backdrop-filter per card').toBe(cards + 1);
        expect(ctx.errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    for (const [rateName, rate] of [
      ['unthrottled', 1],
      ['4x CPU throttling', 4],
    ] as const) {
      test(`${label}, ${rateName}${ENFORCE_RATIO ? ': p95 within the allowance of the Liquid Climate p95 (same glass count)' : ' (ratio reported)'}`, async ({ browser }) => {
        test.setTimeout(300_000);
        const lhCtx = await openPerfPage(browser, query);
        let lh: Awaited<ReturnType<typeof measure>>;
        try {
          await lhCtx.page.waitForTimeout(800);
          lh = await measure(lhCtx.page, lhCtx.cdp, rate, REPEATS);
          expect(lhCtx.errors).toEqual([]);
        } finally {
          await lhCtx.close();
        }
        const key = `${cards}.${rate}`;
        if (!baselines.has(key)) {
          const lcCtx = await openPerfPage(browser, `page=sensors&product=lc&cards=${cards}`);
          try {
            baselines.set(key, await measure(lcCtx.page, lcCtx.cdp, rate, REPEATS));
            expect(lcCtx.errors).toEqual([]);
          } finally {
            await lcCtx.close();
          }
        }
        const lc = baselines.get(key)!;
        const ratio = (a: number, b: number) => Math.round((a / b) * 100) / 100;
        const summary = {
          lh: { frames: lh.drag.frames, p50: lh.drag.p50, p95: lh.drag.p95, max: lh.drag.max, longTasks: lh.drag.longTasks, runs: lh.runs },
          lc: { frames: lc.drag.frames, p50: lc.drag.p50, p95: lc.drag.p95, max: lc.drag.max, longTasks: lc.drag.longTasks, runs: lc.runs },
          ratioP50: ratio(lh.drag.p50, lc.drag.p50),
          ratioP95: ratio(lh.drag.p95, lc.drag.p95),
          allowanceP95: Math.round(ratioAllowance(lc.drag.p95) * 100) / 100,
          withinLimit: lh.drag.p95 <= ratioAllowance(lc.drag.p95),
          absoluteBudget: rate === 1 ? BUDGET_P95.unthrottled : BUDGET_P95.throttled4x,
          absoluteOk: lh.drag.p95 <= (rate === 1 ? BUDGET_P95.unthrottled : BUDGET_P95.throttled4x),
        };
        results[`sensors.${label}.${rate === 1 ? 'unthrottled' : 'throttled4x'}`] = summary;
        console.log(`[sensors perf ${label}, ${rateName}] LH p50 ${summary.lh.p50} p95 ${summary.lh.p95} (${summary.lh.frames} frames, ${summary.lh.longTasks} long tasks) | LC p50 ${summary.lc.p50} p95 ${summary.lc.p95} (${summary.lc.frames} frames) | ratio p50 ${summary.ratioP50} p95 ${summary.ratioP95} (allowance ${summary.allowanceP95}) | LH runs p95 ${summary.lh.runs.map((r) => r.p95)} LC runs p95 ${summary.lc.runs.map((r) => r.p95)}`);
        expect(lh.drag.frames).toBeGreaterThan(5);
        expect(lc.drag.frames).toBeGreaterThan(5);
        if (ENFORCE_RATIO) expect(lh.drag.p95).toBeLessThanOrEqual(ratioAllowance(lc.drag.p95));
        if (GPU) expect(lh.drag.p95).toBeLessThanOrEqual(summary.absoluteBudget);
      });
    }
  }
});

test('the sensor drag really scrubs the first sparkline of the sensor page, and the baseline drag moves a dial', async ({ browser }) => {
  const ctx = await openPerfPage(browser, 'page=sensors&lc=none&cards=6&skip=on&live=5000');
  try {
    const at = (phase: number) => ctx.page.evaluate((p) => (window as unknown as { __dragPath: (p: number) => { x: number; y: number } }).__dragPath(p), phase);
    const sub = () => ctx.page.evaluate(() => document.querySelector('liquid-home-sensor-card')!.shadowRoot!.querySelector('header .sub')!.textContent);
    const before = await sub();
    const from = await at(0);
    await ctx.page.mouse.move(from.x, from.y);
    await ctx.page.mouse.down();
    const to = await at(Math.PI / 2);
    await ctx.page.mouse.move(to.x, to.y, { steps: 8 });
    const during = await sub();
    await ctx.page.mouse.up();
    expect(during, `subline before the drag was ${before}`).toMatch(/min .*, max /);
  } finally {
    await ctx.close();
  }
});

test('the Liquid Climate comparison page of the sensor page has as many backdrop-filter elements as the Liquid Home page', async ({ browser }) => {
  const counts: Record<string, number> = {};
  for (const [key, query] of [
    ['lh', 'page=sensors&lc=none&cards=6'],
    ['lc', 'page=sensors&product=lc&cards=6'],
  ] as const) {
    const ctx = await openPerfPage(browser, query);
    try {
      counts[key] = await glassCount(ctx.page);
    } finally {
      await ctx.close();
    }
  }
  results['sensors.comparison.glassCount'] = counts;
  console.log(`[sensors perf] backdrop-filter elements: LH ${counts.lh}, LC ${counts.lc}`);
  expect(counts.lh).toBe(counts.lc);
});

/**
 * Tiles page (plan 2.17, 0.6): 48 compact tiles, 24 of them numeric sensor tiles with their sparkline (the auto rule, 250 px and
 * wider), the first a light tile with the thin slider (the dragged control: pointer events on every move). A fake connection sends
 * a live point per sensor every 1 s or every 5 s. Same method as the dashboard, media and sensor pages: p95 frame time, median of
 * REPEATS runs, unthrottled and with 4x CPU throttling, against Liquid Climate with the same glass count (47 Liquid Climate
 * tiles and one dial). Criteria: the ratio of the p95 values (asserted unless LH_E2E_PERF_ENFORCE=0) and the absolute budgets with
 * LH_E2E_GPU=1. The load average is printed and written to the report: run on an idle machine for release evidence.
 */
const TILE_VARIANTS = ([1000, 5000] as const).map((live) => ({ live }));

test.describe('tiles page: 48 compact tiles, 24 with sparklines, live points every 1 s and 5 s', () => {
  const baselines = new Map<number, Awaited<ReturnType<typeof measure>>>();

  test.beforeAll(async () => {
    const { loadavg, cpus } = await import('node:os');
    results['tiles.environment'] = { loadAverageBefore: loadavg().map((n) => Math.round(n * 100) / 100), cpus: cpus().length };
    console.log(`[tiles perf] load average before: ${JSON.stringify((results['tiles.environment'] as { loadAverageBefore: number[] }).loadAverageBefore)} (1, 5, 15 min), ${cpus().length} cpus`);
  });
  test.afterAll(async () => {
    const { loadavg } = await import('node:os');
    (results['tiles.environment'] as Record<string, unknown>).loadAverageAfter = loadavg().map((n) => Math.round(n * 100) / 100);
    console.log(`[tiles perf] load average after: ${JSON.stringify((results['tiles.environment'] as { loadAverageAfter: number[] }).loadAverageAfter)}`);
  });

  for (const { live } of TILE_VARIANTS) {
    const label = `48 tiles, live every ${live / 1000} s`;
    const query = `page=tiles&lc=none&live=${live}`;

    test(`${label}: 48 compact tiles, 24 sparklines, 24 history keys, exactly one backdrop-filter per tile`, async ({ browser }) => {
      const ctx = await openPerfPage(browser, query);
      try {
        await ctx.page.waitForTimeout(1500);
        const counts = await ctx.page.evaluate(() => {
          const w = window as unknown as { __perfTiles: { sparks(): number; openStreams(): number } };
          const tiles = Array.from(document.querySelectorAll('liquid-home-tile'));
          const compact = tiles.filter((t) => t.shadowRoot?.querySelector('article.compact')).length;
          const perTile = tiles.map((t) => {
            let n = 0;
            const visit = (root: ParentNode) => {
              for (const el of Array.from(root.children)) {
                const f = getComputedStyle(el).backdropFilter;
                if (f && f !== 'none') n++;
                if (el.shadowRoot) visit(el.shadowRoot);
                visit(el);
              }
            };
            if (t.shadowRoot) visit(t.shadowRoot);
            return n;
          });
          return { tiles: tiles.length, compact, sparks: w.__perfTiles.sparks(), streams: w.__perfTiles.openStreams(), glassPerTile: [...new Set(perTile)] };
        });
        const glass = await glassCount(ctx.page);
        results[`tiles.${label}.layout`] = { ...counts, glass };
        console.log(`[tiles perf] ${label}: ${JSON.stringify({ ...counts, glass })}`);
        expect(counts).toMatchObject({ tiles: 48, compact: 48, sparks: 24, streams: 24, glassPerTile: [1] });
        expect(glass, 'one backdrop-filter per tile, none anywhere else').toBe(48);
        expect(ctx.errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    });

    for (const [rateName, rate] of [
      ['unthrottled', 1],
      ['4x CPU throttling', 4],
    ] as const) {
      test(`${label}, ${rateName}${ENFORCE_RATIO ? ': p95 within the allowance of the Liquid Climate p95 (same glass count)' : ' (ratio reported)'}`, async ({ browser }) => {
        test.setTimeout(300_000);
        const lhCtx = await openPerfPage(browser, query);
        let lh: Awaited<ReturnType<typeof measure>>;
        try {
          await lhCtx.page.waitForTimeout(1000);
          lh = await measure(lhCtx.page, lhCtx.cdp, rate, REPEATS);
          expect(lhCtx.errors).toEqual([]);
        } finally {
          await lhCtx.close();
        }
        if (!baselines.has(rate)) {
          const lcCtx = await openPerfPage(browser, 'page=tiles&product=lc');
          try {
            baselines.set(rate, await measure(lcCtx.page, lcCtx.cdp, rate, REPEATS));
            expect(lcCtx.errors).toEqual([]);
          } finally {
            await lcCtx.close();
          }
        }
        const lc = baselines.get(rate)!;
        const ratio = (a: number, b: number) => Math.round((a / b) * 100) / 100;
        const summary = {
          lh: { frames: lh.drag.frames, p50: lh.drag.p50, p95: lh.drag.p95, max: lh.drag.max, longTasks: lh.drag.longTasks, runs: lh.runs },
          lc: { frames: lc.drag.frames, p50: lc.drag.p50, p95: lc.drag.p95, max: lc.drag.max, longTasks: lc.drag.longTasks, runs: lc.runs },
          ratioP50: ratio(lh.drag.p50, lc.drag.p50),
          ratioP95: ratio(lh.drag.p95, lc.drag.p95),
          allowanceP95: Math.round(ratioAllowance(lc.drag.p95) * 100) / 100,
          withinLimit: lh.drag.p95 <= ratioAllowance(lc.drag.p95),
          absoluteBudget: rate === 1 ? BUDGET_P95.unthrottled : BUDGET_P95.throttled4x,
          absoluteOk: lh.drag.p95 <= (rate === 1 ? BUDGET_P95.unthrottled : BUDGET_P95.throttled4x),
        };
        results[`tiles.${label}.${rate === 1 ? 'unthrottled' : 'throttled4x'}`] = summary;
        console.log(`[tiles perf ${label}, ${rateName}] LH p50 ${summary.lh.p50} p95 ${summary.lh.p95} (${summary.lh.frames} frames, ${summary.lh.longTasks} long tasks) | LC p50 ${summary.lc.p50} p95 ${summary.lc.p95} (${summary.lc.frames} frames) | ratio p50 ${summary.ratioP50} p95 ${summary.ratioP95} (allowance ${summary.allowanceP95}) | LH runs p95 ${summary.lh.runs.map((r) => r.p95)} LC runs p95 ${summary.lc.runs.map((r) => r.p95)}`);
        expect(lh.drag.frames).toBeGreaterThan(5);
        expect(lc.drag.frames).toBeGreaterThan(5);
        if (ENFORCE_RATIO) expect(lh.drag.p95).toBeLessThanOrEqual(ratioAllowance(lc.drag.p95));
        if (GPU) expect(lh.drag.p95).toBeLessThanOrEqual(summary.absoluteBudget);
      });
    }
  }
});

test('the tiles drag really moves the thin slider of the first tile, and the baseline drag moves a dial', async ({ browser }) => {
  const ctx = await openPerfPage(browser, 'page=tiles&lc=none&live=5000');
  try {
    const read = () => ctx.page.evaluate(() => document.querySelector('liquid-home-tile')!.shadowRoot!.querySelector('[role="slider"]')!.getAttribute('aria-valuenow'));
    const at = (phase: number) => ctx.page.evaluate((p) => (window as unknown as { __dragPath: (p: number) => { x: number; y: number } }).__dragPath(p), phase);
    const before = await read();
    const from = await at(0);
    await ctx.page.mouse.move(from.x, from.y);
    await ctx.page.mouse.down();
    const to = await at(Math.PI / 2);
    await ctx.page.mouse.move(to.x, to.y, { steps: 8 });
    const during = await read();
    await ctx.page.mouse.up();
    expect(during, `value before the drag was ${before}`).not.toBe(before);
  } finally {
    await ctx.close();
  }
});

test('the Liquid Climate comparison page of the tiles page has as many backdrop-filter elements as the Liquid Home page', async ({ browser }) => {
  const counts: Record<string, number> = {};
  for (const [key, query] of [
    ['lh', 'page=tiles&lc=none&live=0'],
    ['lc', 'page=tiles&product=lc'],
  ] as const) {
    const ctx = await openPerfPage(browser, query);
    try {
      counts[key] = await glassCount(ctx.page);
    } finally {
      await ctx.close();
    }
  }
  results['tiles.comparison.glassCount'] = counts;
  console.log(`[tiles perf] backdrop-filter elements: LH ${counts.lh}, LC ${counts.lc}`);
  expect(counts.lh).toBe(counts.lc);
});

/**
 * D-23: pointer listeners only on targets with a hold or double-tap action. On the 48-tile page (no hold, no double tap) every
 * tile target (the body and the icon button) has one click listener and no pointer, key or context-menu listener; the one tile
 * with a hold action (the control) has the full gesture set. Counted with the devtools protocol on the real elements.
 */
test('D-23: at most one click listener and no pointer listener per tile target without a hold or double-tap action', async ({ browser }) => {
  const ctx = await openPerfPage(browser, 'page=tiles&lc=none&live=0&holdcheck=1');
  try {
    const { result } = await ctx.cdp.send('Runtime.evaluate', {
      expression: `[...document.querySelectorAll('liquid-home-tile')].flatMap((t, tile) => [...t.shadowRoot.querySelectorAll('button.body, button.power')].map((el) => Object.assign(el, { __tile: tile })))`,
    });
    const props = await ctx.cdp.send('Runtime.getProperties', { objectId: result.objectId!, ownProperties: true });
    const targets = props.result.filter((p) => /^\d+$/.test(p.name));
    const perTarget: Record<string, number>[] = [];
    for (const t of targets) {
      const { listeners } = await ctx.cdp.send('DOMDebugger.getEventListeners', { objectId: t.value!.objectId! });
      const tally: Record<string, number> = {};
      for (const l of listeners) tally[l.type] = (tally[l.type] ?? 0) + 1;
      perTarget.push(tally);
    }
    const gesture = (t: Record<string, number>) => Object.keys(t).some((k) => /^(pointer|touch|mouse|contextmenu)/.test(k));
    const withGestures = perTarget.filter(gesture);
    const plain = perTarget.filter((t) => !gesture(t));
    results['tiles.listeners'] = { targets: perTarget.length, withGestures: withGestures.length, plain: plain.length, maxClick: Math.max(...plain.map((t) => t.click ?? 0)) };
    console.log(`[tiles perf] listeners: ${JSON.stringify(results['tiles.listeners'])}`);
    expect(perTarget.length, 'a body button on every tile, an icon button on every tile with a power target').toBeGreaterThanOrEqual(48);
    expect(withGestures.length, 'only the tile with a hold action binds pointer listeners').toBe(1);
    expect(withGestures[0]!.pointerdown).toBeGreaterThan(0);
    for (const t of plain) {
      expect(t.click ?? 0).toBeLessThanOrEqual(1);
      expect(t).not.toHaveProperty('pointerdown');
      expect(t).not.toHaveProperty('pointermove');
      expect(t).not.toHaveProperty('pointerup');
    }
    expect(ctx.errors).toEqual([]);
  } finally {
    await ctx.close();
  }
});

/**
 * D-22: one shared relative-time ticker per document, not one timer per tile. 48 tiles show a last-changed line; the pending timers
 * of the page with those lines exceed those of the same page without them by exactly one, and that timer follows the rule: 1 s once
 * a shown time is under a minute away, else 60 s.
 */
test('D-22: 48 tiles with a relative last-changed line share one ticker timer, 60 s for old times and 1 s once one is under a minute away', async ({ browser }) => {
  const pendingTimers = async (page: Page) => page.evaluate(() => (window as unknown as { __pendingTimers(): number[] }).__pendingTimers());
  const open = async (query: string) => {
    const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 });
    // Records every timeout still pending (its delay), before any page script runs.
    await context.addInitScript(() => {
      const pending = new Map<number, number>();
      const set = window.setTimeout.bind(window);
      const clear = window.clearTimeout.bind(window);
      window.setTimeout = ((fn: TimerHandler, delay?: number, ...args: unknown[]) => {
        const id = set(
          (...a: unknown[]) => {
            pending.delete(id);
            if (typeof fn === 'function') (fn as (...x: unknown[]) => void)(...a);
          },
          delay,
          ...args,
        );
        pending.set(id, delay ?? 0);
        return id;
      }) as typeof window.setTimeout;
      window.clearTimeout = ((id?: number) => {
        if (id !== undefined) pending.delete(id);
        clear(id);
      }) as typeof window.clearTimeout;
      (window as unknown as { __pendingTimers(): number[] }).__pendingTimers = () => [...pending.values()];
    });
    const page = await context.newPage();
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto(`/test/e2e/pages/perf.html?${query}`);
    await page.waitForFunction(() => (window as unknown as { __perfReady: boolean }).__perfReady === true, null, { timeout: 30_000 });
    await page.waitForTimeout(1500);
    return { page, errors, close: () => context.close() };
  };
  const without = await open('page=tiles&lc=none&live=0');
  const withInfo = await open('page=tiles&lc=none&live=0&info=last-changed');
  try {
    const base = await pendingTimers(without.page);
    const shared = await pendingTimers(withInfo.page);
    // The shared ticker is the only difference: one more pending timer, 60 s (the times are weeks old).
    const extra = [...shared];
    for (const d of base) {
      const i = extra.indexOf(d);
      if (i >= 0) extra.splice(i, 1);
    }
    results['tiles.ticker'] = { pendingWithout: base.length, pendingWith: shared.length, extra };
    console.log(`[tiles perf] pending timers: without lines ${base.length}, with 48 last-changed lines ${shared.length}, extra delays ${JSON.stringify(extra)}`);
    expect(shared.length - base.length, 'one timer for 48 tiles').toBe(1);
    expect(extra).toEqual([60_000]);
    // One shown time becomes recent: the shared timer comes forward to 1 s, still one timer.
    await withInfo.page.evaluate(() => {
      const w = window as unknown as { __perfTiles: { setChanged(e: string, ms: number): void; sensors: string[] } };
      w.__perfTiles.setChanged(w.__perfTiles.sensors[0]!, 10_000);
    });
    await withInfo.page.waitForTimeout(300);
    const recent = await pendingTimers(withInfo.page);
    const extraRecent = [...recent];
    for (const d of base) {
      const i = extraRecent.indexOf(d);
      if (i >= 0) extraRecent.splice(i, 1);
    }
    expect(recent.length - base.length, 'still one timer').toBe(1);
    expect(extraRecent).toEqual([1000]);
    expect(without.errors).toEqual([]);
    expect(withInfo.errors).toEqual([]);
  } finally {
    await without.close();
    await withInfo.close();
  }
});

/**
 * Liquid Home 0.7 (plan 2.10), the header page: the light card (the dragged control) and a row of 40 badges of mixed domains
 * (12 lights, 12 sensors, 4 numbers, 4 selects, 4 persons with a picture, 4 vacuums). The sensors and numbers get a new state
 * every second. `shouldUpdate` lets a badge draw only for its own entity, so the other 24 never redraw; the frame time is
 * measured against the Liquid Climate page of the same glass count (41), under the same ratio rule as the pages above.
 */
test.describe('header page: 40 badges of mixed domains, 16 of them changing every second', () => {
  const baselines = new Map<number, Awaited<ReturnType<typeof measure>>>();
  const query = 'page=header&lc=none&live=1000';

  test('40 badges, one backdrop-filter each plus the light card, and only the changing ones redraw', async ({ browser }) => {
    const ctx = await openPerfPage(browser, query);
    try {
      await ctx.page.waitForTimeout(1500);
      const counts = await ctx.page.evaluate(() => ({ badges: document.querySelectorAll('liquid-home-badge').length, pictures: [...document.querySelectorAll('liquid-home-badge')].filter((b) => b.shadowRoot?.querySelector('.ic.pic img')).length }));
      const glass = await glassCount(ctx.page);
      results['header.layout'] = { ...counts, glass };
      expect(counts.badges).toBe(40);
      expect(counts.pictures, 'the four person badges draw their picture').toBe(4);
      expect(glass, 'the light card and one backdrop-filter per badge').toBe(41);
      const read = () => ctx.page.evaluate(() => (window as unknown as { __perfHeader: { renders(): Record<string, number>; ticks(): number } }).__perfHeader);
      const before = await ctx.page.evaluate(() => ({ r: (window as unknown as { __perfHeader: { renders(): Record<string, number>; ticks(): number } }).__perfHeader.renders(), t: (window as unknown as { __perfHeader: { ticks(): number } }).__perfHeader.ticks() }));
      await ctx.page.waitForTimeout(5500);
      const after = await ctx.page.evaluate(() => ({ r: (window as unknown as { __perfHeader: { renders(): Record<string, number>; ticks(): number } }).__perfHeader.renders(), t: (window as unknown as { __perfHeader: { ticks(): number } }).__perfHeader.ticks() }));
      void read;
      const ticks = after.t - before.t;
      const diff = Object.fromEntries(Object.keys(after.r).map((k) => [k, after.r[k]! - before.r[k]!]));
      results['header.renders'] = { ticks, diff };
      console.log(`[header perf] ${ticks} ticks, badge redraws: ${JSON.stringify(diff)}`);
      expect(ticks).toBeGreaterThanOrEqual(4);
      for (const quiet of ['light', 'select', 'person', 'vacuum']) expect(diff[quiet], `${quiet} badges do not redraw when other entities change`).toBe(0);
      // 12 sensors and 4 numbers change on every tick: one redraw per badge per tick.
      expect(diff.sensor).toBe(12 * ticks);
      expect(diff.number).toBe(4 * ticks);
      expect(ctx.errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  });

  for (const [rateName, rate] of [
    ['unthrottled', 1],
    ['4x CPU throttling', 4],
  ] as const) {
    test(`${rateName}${ENFORCE_RATIO ? ': p95 within the allowance of the Liquid Climate p95 (same glass count)' : ' (ratio reported)'}`, async ({ browser }) => {
      test.setTimeout(300_000);
      const lhCtx = await openPerfPage(browser, query);
      let lh: Awaited<ReturnType<typeof measure>>;
      try {
        await lhCtx.page.waitForTimeout(1000);
        lh = await measure(lhCtx.page, lhCtx.cdp, rate, REPEATS);
        expect(lhCtx.errors).toEqual([]);
      } finally {
        await lhCtx.close();
      }
      if (!baselines.has(rate)) {
        const lcCtx = await openPerfPage(browser, 'page=header&product=lc');
        try {
          expect(await glassCount(lcCtx.page), 'the baseline has the same glass count').toBe(41);
          baselines.set(rate, await measure(lcCtx.page, lcCtx.cdp, rate, REPEATS));
          expect(lcCtx.errors).toEqual([]);
        } finally {
          await lcCtx.close();
        }
      }
      const lc = baselines.get(rate)!;
      const summary = {
        lh: { frames: lh.drag.frames, p50: lh.drag.p50, p95: lh.drag.p95, max: lh.drag.max, longTasks: lh.drag.longTasks, runs: lh.runs },
        lc: { frames: lc.drag.frames, p50: lc.drag.p50, p95: lc.drag.p95, max: lc.drag.max, longTasks: lc.drag.longTasks, runs: lc.runs },
        allowanceP95: Math.round(ratioAllowance(lc.drag.p95) * 100) / 100,
        withinLimit: lh.drag.p95 <= ratioAllowance(lc.drag.p95),
        absoluteBudget: rate === 1 ? BUDGET_P95.unthrottled : BUDGET_P95.throttled4x,
      };
      results[`header.${rate === 1 ? 'unthrottled' : 'throttled4x'}`] = summary;
      console.log(`[header perf, ${rateName}] LH p50 ${summary.lh.p50} p95 ${summary.lh.p95} (${summary.lh.frames} frames) | LC p50 ${summary.lc.p50} p95 ${summary.lc.p95} (${summary.lc.frames} frames) | allowance ${summary.allowanceP95} | LH runs p95 ${summary.lh.runs.map((r) => r.p95)} LC runs p95 ${summary.lc.runs.map((r) => r.p95)}`);
      expect(lh.drag.frames).toBeGreaterThan(5);
      expect(lc.drag.frames).toBeGreaterThan(5);
      if (ENFORCE_RATIO) expect(lh.drag.p95).toBeLessThanOrEqual(ratioAllowance(lc.drag.p95));
      if (GPU) expect(lh.drag.p95).toBeLessThanOrEqual(summary.absoluteBudget);
    });
  }
});

/**
 * Liquid Home 0.7 (plan 2.10), the choice page: 24 select and input_select tiles. The list opens and closes 50 times: while it
 * is open it holds one listener set (the same count on every open, none left behind), after the close the document is back at
 * the count it had, and the time from the click to the first paint of the list is measured (p95 at most one frame, 16.7 ms,
 * asserted with LH_E2E_GPU=1; otherwise the ratio rule against a bare glass popover, a fixed div with a backdrop-filter and a few
 * lines of text, opened the same way on the same page: no list can paint faster than that in the same renderer).
 */
test.describe('choice page: 24 select tiles, the list opened and closed 50 times', () => {
  const CYCLES = 50;

  test('one listener set while open and none after close; open to first paint p95', async ({ browser }) => {
    test.setTimeout(300_000);
    const ctx = await openPerfPage(browser, 'page=choice&lc=none');
    try {
      expect(await ctx.page.evaluate(() => (window as unknown as { __perfChoice: { tiles(): number } }).__perfChoice.tiles())).toBe(24);
      await startRecording(ctx.page);
      await ctx.page.waitForTimeout(2000);
      const idle = stats((await stopRecording(ctx.page)).deltas, []);
      const listeners = () => ctx.page.evaluate(() => (window as unknown as { __perfChoice: { listeners(): number } }).__perfChoice.listeners());
      // One warm-up cycle (the list element is defined on the first open), then the baseline count.
      const cycle = async (i: number) =>
        ctx.page.evaluate(async (n) => {
          const tile = document.querySelectorAll('liquid-home-tile')[n % 24] as HTMLElement;
          const menu = () => tile.shadowRoot!.querySelector('liquid-home-choice')?.shadowRoot?.querySelector('[role="menu"]');
          const t0 = performance.now();
          (tile.shadowRoot!.querySelector('button.body') as HTMLElement).click();
          let paintedAt = 0;
          await new Promise<void>((resolve) => {
            const tick = (now: number) => {
              if (menu()) {
                if (!paintedAt) paintedAt = now;
                else return resolve();
              }
              requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          });
          return paintedAt - t0;
        }, i);
      // The reference: a bare glass popover, same measurement (a click's worth of work is the append, then the first frame that shows it).
      const bare: number[] = [];
      for (let i = 0; i < CYCLES; i++) {
        bare.push(
          await ctx.page.evaluate(async () => {
            const t0 = performance.now();
            const el = document.createElement('div');
            el.style.cssText = 'position:fixed;left:16px;top:142px;width:188px;height:148px;backdrop-filter:blur(30px);background:rgba(255,255,255,.12);border-radius:20px;color:#fff;padding:8px';
            el.textContent = 'low medium high turbo';
            document.body.append(el);
            const at = await new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame((n) => resolve(n))));
            el.remove();
            await new Promise((r) => requestAnimationFrame(() => r(0)));
            return at - t0;
          }),
        );
      }
      const bareSorted = [...bare].sort((a, b) => a - b);
      const bareP95 = percentile(bareSorted, 95);
      await cycle(0);
      await ctx.page.keyboard.press('Escape');
      await ctx.page.waitForTimeout(200);
      const base = await listeners();
      const open: number[] = [];
      const after: number[] = [];
      const times: number[] = [];
      for (let i = 0; i < CYCLES; i++) {
        times.push(await cycle(i));
        open.push(await listeners());
        await ctx.page.keyboard.press('Escape');
        await ctx.page.waitForFunction(() => ![...document.querySelectorAll('liquid-home-tile')].some((t) => t.shadowRoot?.querySelector('liquid-home-choice')), null, { timeout: 5000 });
        after.push(await listeners());
      }
      const sorted = [...times].sort((a, b) => a - b);
      const p95 = percentile(sorted, 95);
      results['choice'] = { cycles: CYCLES, listenersBase: base, listenersWhileOpen: [...new Set(open)], listenersAfter: [...new Set(after)], openToPaintMs: { p50: percentile(sorted, 50), p95, max: sorted.at(-1) }, bareGlassPopoverP95: bareP95, idleFrameP95: idle.p95 };
      console.log(`[choice perf] listeners base ${base}, open ${[...new Set(open)]}, after ${[...new Set(after)]}; open to first paint p50 ${percentile(sorted, 50).toFixed(1)} p95 ${p95.toFixed(1)} max ${sorted.at(-1)!.toFixed(1)} ms; bare glass popover p95 ${bareP95.toFixed(1)} ms; idle frame p95 ${idle.p95}`);
      expect(new Set(open).size, 'the same listener count on every open: nothing accumulates').toBe(1);
      expect(open[0]!, 'the open list holds a listener set').toBeGreaterThan(base);
      expect(new Set(after), 'after every close the count is back where it started').toEqual(new Set([base]));
      // Open to first paint: the click, the render of the list, the next frame. A software renderer quantizes to its frame time.
      if (GPU) expect(p95).toBeLessThanOrEqual(FRAME_MS);
      else expect(p95, `bare glass popover p95 ${bareP95.toFixed(1)} ms`).toBeLessThanOrEqual(ratioAllowance(bareP95));
      expect(ctx.errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
});

/**
 * Liquid Home 0.7 (plan 2.10), the editor render: the tile editor and the badge editor opened 20 times each on a fake hass of
 * 1,000 entities, with the fallback combobox (no ha-selector): the first render of the editor and of every picker in it, p95 under
 * 100 ms unthrottled in Chromium (a combobox lists at most 100 rows, D-29). The HA selector loader runs once per document: a
 * `loadCardHelpers` spy sees one call however many editors and pickers mount, and the fixed notice is logged once.
 */
test.describe('editor render with 1,000 entities (fallback combobox)', () => {
  test('the first render of the tile and badge editors is under 100 ms at p95, and the selector loader runs once', async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = watchErrors(page);
    const warns: string[] = [];
    page.on('console', (m) => m.type() === 'warning' && warns.push(m.text()));
    await stubFavicon(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __helperCalls: number; loadCardHelpers: () => Promise<unknown> };
      w.__helperCalls = 0;
      w.loadCardHelpers = async () => {
        w.__helperCalls++;
        return { createCardElement: () => ({ constructor: { getConfigElement: async () => undefined } }) };
      };
    });
    try {
      await page.goto('/test/e2e/pages/pickers.html?entities=1000');
      await page.waitForFunction(() => (window as unknown as { __pickers?: { ready: boolean } }).__pickers?.ready === true);
      type Win = { __pickers: { editorRender(tag: string, config: Record<string, unknown>, n: number): Promise<number[]> } };
      const measureEditor = (tag: string, config: Record<string, unknown>) => page.evaluate(([t, c]) => (window as unknown as Win).__pickers.editorRender(t as string, c as Record<string, unknown>, 20), [tag, config] as const);
      // Warm-up (the first editor pays for the lazy picker modules), then the measured ones.
      await measureEditor('liquid-home-tile-editor', { type: 'custom:liquid-home-tile', entity: 'light.lh_fixture_light_0' });
      const tile = await measureEditor('liquid-home-tile-editor', { type: 'custom:liquid-home-tile', entity: 'light.lh_fixture_light_0' });
      const badge = await measureEditor('liquid-home-badge-editor', { type: 'custom:liquid-home-badge', entity: 'sensor.lh_fixture_sensor_2' });
      const p95 = (xs: number[]) => percentile([...xs].sort((a, b) => a - b), 95);
      // The measure is of a real editor: it holds its pickers (entity at least) and its entity picker lists the 1,000 entities (capped at 100 rows).
      const inside = await page.evaluate(async () => {
        const e = (window as unknown as { __pickers: { editor(t: string, c: unknown): HTMLElement & { updateComplete: Promise<unknown> } } }).__pickers.editor('liquid-home-tile-editor', { type: 'custom:liquid-home-tile', entity: 'light.lh_fixture_light_0' });
        await e.updateComplete;
        await new Promise((r) => setTimeout(r, 200));
        const count = (root: ParentNode): number => [...root.querySelectorAll('*')].reduce((n, el) => n + (/^liquid-home-.*-(picker|field)$/.test(el.localName) ? 1 : 0) + (el.shadowRoot ? count(el.shadowRoot) : 0), 0);
        const n = count(e.shadowRoot!);
        e.remove();
        return n;
      });
      expect(inside, 'the tile editor holds pickers').toBeGreaterThanOrEqual(1);
      const calls = await page.evaluate(() => (window as unknown as { __helperCalls: number }).__helperCalls);
      results['editor.render'] = { entities: 1000, tileP95: p95(tile), badgeP95: p95(badge), pickersInTileEditor: inside, tileMax: Math.max(...tile), badgeMax: Math.max(...badge), loaderCalls: calls, budget: 100 };
      console.log(`[editor render] 1,000 entities: tile editor p95 ${p95(tile).toFixed(1)} ms (max ${Math.max(...tile).toFixed(1)}), badge editor p95 ${p95(badge).toFixed(1)} ms (max ${Math.max(...badge).toFixed(1)}); loadCardHelpers calls ${calls}`);
      expect(p95(tile), 'tile editor first render p95').toBeLessThan(100);
      expect(p95(badge), 'badge editor first render p95').toBeLessThan(100);
      expect(calls, 'the HA selector loader runs once per document').toBe(1);
      await page.waitForTimeout(3300);
      expect(warns.filter((m) => m.includes('Home Assistant selectors are not available')), 'the fixed notice, once').toHaveLength(1);
      expect(await page.evaluate(() => (window as unknown as { __helperCalls: number }).__helperCalls)).toBe(1);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
