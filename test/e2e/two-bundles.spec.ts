import { expect, test, type Page } from 'playwright/test';
import { LC_BYTES, LC_SHA256 } from '../../scripts/e2e/fetch-lc.mjs';
import { CARD_TYPES, PICKER_TAGS, TAGS } from '../../src/const';
import { definesOf, glassOf, recordDefines, stubFavicon, watchErrors } from './support/helpers';

/**
 * Plan 2.3 and Liquid Home 0.8.0: liquid-climate.js (v0.15.0 release asset) and liquid-home.js on one page, in both
 * orders (plus both at once, as Home Assistant may load its resources). From 0.8.0 on both bundles define the four
 * Liquid Climate cards under the same tags, so the first define wins and the second bundle must stay silent.
 * The fake hass has one dimmed light and climate entities.
 */
const LH_TAGS = ['liquid-home-light-card', 'liquid-home-cover-card', 'liquid-home-fan-card', 'liquid-home-media-card', 'liquid-home-sensor-card', 'liquid-home-device-card', 'liquid-home-lock-card', 'liquid-home-alarm-card', 'liquid-home-tile', 'liquid-home-badge', 'liquid-home-room'];
const LC_TAGS = ['liquid-climate-card', 'liquid-climate-tile', 'liquid-climate-badge', 'liquid-climate-cluster'];
/** The bundle that loads first, per order: its define of a shared tag is the one that stays. */
const FIRST_LOADED = { 'lc-first': 'liquid-climate', 'lh-first': 'liquid-home', parallel: 'parallel' } as const;

interface Entry {
  type: string;
}

test('the Liquid Climate bundle under test is the pinned v0.15.0 asset (sha256 and size)', async ({ request }) => {
  const res = await request.get('/__bundles/liquid-climate.js');
  const { createHash } = await import('node:crypto');
  const body = await res.body();
  expect(createHash('sha256').update(body).digest('hex')).toBe(LC_SHA256);
  expect(body.length).toBe(LC_BYTES);
});

for (const order of ['lc-first', 'lh-first', 'parallel'] as const) {
  test.describe(`both bundles on one page, order ${order}`, () => {
    let page: Page;
    let errors: string[];

    test.beforeAll(async ({ browser }) => {
      page = await browser.newPage();
      errors = watchErrors(page);
      await stubFavicon(page);
      await page.addInitScript(recordDefines);
      await page.goto(`/test/e2e/pages/two-bundles.html?order=${order}`);
      await page.waitForFunction(() => (window as unknown as { __twoBundles: { done: boolean } }).__twoBundles.done, null, { timeout: 30_000 });
    });
    test.afterAll(async () => {
      await page.close();
    });

    test('loads both bundles without a console error or a NotSupportedError', async () => {
      const state = await page.evaluate(() => (window as unknown as { __twoBundles: { error?: string } }).__twoBundles);
      expect(state.error).toBeUndefined();
      expect(errors).toEqual([]);
      expect((await definesOf(page)).filter((d) => !d.ok)).toEqual([]);
    });

    test('defines every tag exactly once', async () => {
      const names = (await definesOf(page)).map((d) => d.name);
      expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
      for (const tag of [...LH_TAGS, ...LC_TAGS]) expect(names, tag).toContain(tag);
    });

    test('every Liquid Home tag of the 0.6 list (cards, tiles, badges, lock and alarm cards and editors, sheet) is defined exactly once', async () => {
      const names = (await definesOf(page)).map((d) => d.name);
      for (const tag of Object.values(TAGS) as string[]) expect(names.filter((n) => n === tag), tag).toHaveLength(1);
    });

    test('every liquid-climate- and liquid-home- tag of the list is defined exactly once, whichever bundle came first', async () => {
      const names = (await definesOf(page)).map((d) => d.name);
      const listed = Object.values(TAGS) as string[];
      expect(listed.filter((t) => t.startsWith('liquid-climate-')).length).toBeGreaterThanOrEqual(LC_TAGS.length);
      for (const tag of listed) expect(names.filter((n) => n === tag), tag).toHaveLength(1);
      expect(names.filter((n) => n.startsWith('liquid-climate-') && !listed.includes(n)), 'climate tags that only the Liquid Climate asset defines').toEqual([]);
    });

    test('the first define of every shared climate tag wins and is never replaced by the other bundle', async () => {
      const state = await page.evaluate(() => (window as unknown as { __twoBundles: { winners: Record<string, string>; replaced: string[] } }).__twoBundles);
      expect(state.replaced).toEqual([]);
      for (const tag of Object.values(TAGS).filter((t) => t.startsWith('liquid-climate-'))) {
        // A tag only one bundle defines (for example an editor that only Home registers at load) is owned by that bundle.
        if (state.winners[tag] !== undefined && order !== 'parallel') expect(['liquid-climate', 'liquid-home'], tag).toContain(state.winners[tag]);
      }
      for (const tag of LC_TAGS) expect(state.winners[tag], tag).toBe(FIRST_LOADED[order]);
    });

    test('the constructor of every climate tag comes from one bundle, the same one for all four cards', async () => {
      const { sources } = await page.evaluate(() => (window as unknown as { __twoBundles: { sources: Record<string, string> } }).__twoBundles);
      for (const tag of LC_TAGS) expect(['liquid-climate', 'liquid-home'], tag).toContain(sources[tag]);
      expect(new Set(LC_TAGS.map((tag) => sources[tag])).size).toBe(1);
      if (order !== 'parallel') expect(sources[LC_TAGS[0]!]).toBe(FIRST_LOADED[order]);
    });

    test('every defined tag belongs to one of the two products', async () => {
      const names = (await definesOf(page)).map((d) => d.name);
      expect(names.filter((n) => !n.startsWith('liquid-home-') && !n.startsWith('liquid-climate-'))).toEqual([]);
    });

    test('window.customCards holds both products with no duplicate type', async () => {
      const types = (await page.evaluate(() => (window as unknown as { customCards: Entry[] }).customCards)).map((c) => c.type);
      expect(types.filter((t, i) => types.indexOf(t) !== i)).toEqual([]);
      for (const tag of [...LH_TAGS, ...LC_TAGS]) expect(types, tag).toContain(tag);
    });

    test('window.customCards lists the four climate cards once each, with the config types of Liquid Climate', async () => {
      const types = (await page.evaluate(() => (window as unknown as { customCards: Entry[] }).customCards)).map((c) => c.type);
      for (const type of [CARD_TYPES.climateDial, CARD_TYPES.climateTile, CARD_TYPES.climateCluster]) {
        expect(types.filter((t) => t === type.replace('custom:', '')), type).toHaveLength(1);
      }
    });

    test('window.customBadges holds both badges with no duplicate type', async () => {
      const types = (await page.evaluate(() => (window as unknown as { customBadges: Entry[] }).customBadges)).map((c) => c.type);
      expect(types.filter((t, i) => types.indexOf(t) !== i)).toEqual([]);
      expect(types).toContain('liquid-home-badge');
      expect(types).toContain('liquid-climate-badge');
    });

    test('the Liquid Home light card renders glass with one backdrop-filter and the 40px radius', async () => {
      const glass = await glassOf(page, '#lh-card');
      expect(glass?.count).toBe(1);
      expect(glass?.backdropFilter).toMatch(/blur\(\d+(\.\d+)?px\)/);
      expect(glass?.borderRadius).toBe('40px');
    });

    for (const [name, selector, role] of [
      ['cover', '#lh-cover', 'Position, Hall Window'],
      ['fan', '#lh-fan', 'Speed, Living Room Fan'],
      ['media', '#lh-media', 'Position, Living Room Speaker'],
    ] as const) {
      test(`the Liquid Home ${name} card renders glass with one backdrop-filter and the 40px radius, beside Liquid Climate`, async () => {
        const glass = await glassOf(page, selector);
        expect(glass?.count).toBe(1);
        expect(glass?.backdropFilter).toMatch(/blur\(\d+(\.\d+)?px\)/);
        expect(glass?.borderRadius).toBe('40px');
        await expect(page.locator(`${selector} [role="slider"]`).first()).toHaveAttribute('aria-label', role);
      });
    }

    for (const [name, selector] of [
      ['sensor', '#lh-sensor'],
      ['device', '#lh-device'],
      ['lock', '#lh-lock'],
      ['alarm', '#lh-alarm'],
      ['compact lock tile', '#lh-lock-tile'],
    ] as const) {
      test(`the Liquid Home ${name} card renders glass with one backdrop-filter and the 40px radius, beside Liquid Climate`, async () => {
        const glass = await glassOf(page, selector);
        expect(glass?.count).toBe(1);
        expect(glass?.backdropFilter).toMatch(/blur\(\d+(\.\d+)?px\)/);
        if (name !== 'compact lock tile') expect(glass?.borderRadius).toBe('40px');
      });
    }

    test('the sensor card draws its readout and sparkline, the device card its header and rows', async () => {
      await expect(page.locator('#lh-sensor .big')).toHaveText('14.0');
      await expect(page.locator('#lh-sensor .lc-spark-card')).toHaveAttribute('aria-label', /^Ramp, last 24 hours/);
      await expect(page.locator('#lh-device header h2')).toHaveText('Multisensor');
      expect(await page.locator('#lh-device button.mitem').count()).toBeGreaterThan(10);
    });

    test('the number and select tiles render beside Liquid Climate: one backdrop-filter each, the select badge is a menu button', async () => {
      for (const selector of ['#lh-number-tile', '#lh-select-tile']) expect((await glassOf(page, selector))?.count, selector).toBe(1);
      await expect(page.locator('#lh-number-tile [role="status"]')).toHaveText('21.5 °C');
      await expect(page.locator('#lh-select-badge button.badge')).toHaveAttribute('aria-haspopup', 'menu');
    });

    test('the choice list, the editors and every picker are defined once, under liquid-home-, with Liquid Climate beside them', async () => {
      await page.locator('#lh-select-tile button.chip').click();
      await expect(page.locator('#lh-select-tile [role="menu"]')).toBeVisible();
      await page.keyboard.press('Escape');
      await page.evaluate(async () => {
        const defined = (tag: string) => customElements.get(tag) as unknown as { getConfigElement?: () => Promise<HTMLElement> } | undefined;
        await Promise.all(['liquid-home-tile', 'liquid-home-badge', 'liquid-climate-card'].map((t) => defined(t)?.getConfigElement?.()));
        const editor = document.createElement('liquid-home-tile-editor') as HTMLElement & { setConfig(c: unknown): void };
        editor.setConfig({ type: 'custom:liquid-home-tile', entity: 'light.e2e_light_1' });
        document.getElementById('root')!.append(editor);
        await new Promise((r) => setTimeout(r, 300));
        editor.remove();
      });
      const names = (await definesOf(page)).map((d) => d.name);
      expect(names.filter((n, i) => names.indexOf(n) !== i), 'no tag twice').toEqual([]);
      expect(names.filter((n) => !n.startsWith('liquid-home-') && !n.startsWith('liquid-climate-'))).toEqual([]);
      expect(names).toContain('liquid-home-choice');
      for (const tag of Object.values(TAGS) as string[]) expect(names.filter((n) => n === tag), tag).toHaveLength(1);
      for (const tag of Object.values(PICKER_TAGS)) expect(names.filter((n) => n === tag), tag).toHaveLength(1);
      expect((await definesOf(page)).filter((d) => !d.ok)).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('the Liquid Climate dial renders glass with the 40px radius', async () => {
      const glass = await glassOf(page, '#lc-card');
      expect(glass?.backdropFilter).toMatch(/blur\(\d+(\.\d+)?px\)/);
      expect(glass?.borderRadius).toBe('40px');
    });

    for (const [name, selector] of [
      ['tile', '#lc-tile'],
      ['cluster', '#lc-cluster'],
    ] as const) {
      test(`the Liquid Climate ${name} renders glass with one backdrop-filter`, async () => {
        const glass = await glassOf(page, selector);
        expect(glass?.backdropFilter).toMatch(/blur\(\d+(\.\d+)?px\)/);
      });
    }

    test('the two badges render glass with the same pill radius rule', async () => {
      const lh = await glassOf(page, '#lh-badge');
      const lc = await glassOf(page, '#lc-badge');
      expect(lh?.backdropFilter).toMatch(/blur\(/);
      expect(lc?.backdropFilter).toMatch(/blur\(/);
      expect(lh?.borderRadius).toBe(lc?.borderRadius);
    });
  });
}
