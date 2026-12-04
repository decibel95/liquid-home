import { expect, test, type Page } from 'playwright/test';
import { expectCapped, measureBadges as measure } from './support/badges';
import { stubFavicon, watchErrors } from './support/helpers';

/**
 * Gate 3 fix (plan 2.6): at 390 px a badge with a long name must not widen the page, in every domain. Two layouts:
 * - the dev harness (/dev/, its `[data-long]` rows, one per glass), and
 * - a repro of Home Assistant's badge row, which applies `.badges > * { min-width: fit-content }` to each badge host
 *   (test/e2e/pages/domains.html, built bundle).
 * Each long badge must be capped at the row width and show its name with an ellipsis.
 */
test.use({ viewport: { width: 390, height: 844 } });

const horizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('dev harness at 390 px', () => {
  test('the long-name badge rows of both glasses cap every badge at the row width and ellipsize the name', async ({ page }) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto('/dev/');
    await page.waitForFunction(() => document.querySelectorAll('[data-long="true"] liquid-home-badge').length >= 10);
    await page.waitForTimeout(500);
    const measures = await measure(page, '[data-long="true"]');
    // Five badges (light, two covers, two fans) in each of the two glass rows.
    expectCapped(measures.filter((_, i) => i < 5), 5, 4);
    expectCapped(measures.filter((_, i) => i >= 5), 5, 4);
    expect(errors).toEqual([]);
  });
});

test.describe('media players at 390 px (RH4)', () => {
  test('the long-name media badge rows of the dev harness (data-long-media, both glasses) cap every badge at the row width and ellipsize the name', async ({ page }) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto('/dev/?domain=media');
    await page.waitForFunction(() => document.querySelectorAll('[data-long-media="true"] liquid-home-badge').length >= 4);
    await page.waitForTimeout(500);
    const measures = await measure(page, '[data-long-media="true"]');
    // Two badges (the fixture name, a longer `name` option) in each of the two glass rows.
    expect(measures.map((m) => m.entity)).toEqual(Array(4).fill('media_player.lh_fixture_long_title'));
    for (const half of [measures.slice(0, 2), measures.slice(2)]) expectCapped(half, 2, 1);
    expect(errors).toEqual([]);
  });

  for (const glass of ['dark', 'light'] as const) {
    test(`in Home Assistant's badge row (min-width: fit-content) a long-name media badge is capped at the row width with an ellipsis, ${glass} glass`, async ({ page }) => {
      const errors = watchErrors(page);
      await stubFavicon(page);
      await page.goto(`/test/e2e/pages/domains.html?show=badges-media&glass=${glass}`);
      await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
      await page.waitForTimeout(500);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      // The long `name` option is cut; the fixture's own name may nearly fit.
      expectCapped(await measure(page, '.badges.ha'), 2, 1);
      expect(errors).toEqual([]);
    });

    test(`a media tile with a long name, title and artist stays inside the page, the name wraps to two lines (P5-CHO-5 A) and the value stays one line with an ellipsis, ${glass} glass`, async ({ page }) => {
      const errors = watchErrors(page);
      await stubFavicon(page);
      await page.goto(`/test/e2e/pages/domains.html?show=tiles-media&glass=${glass}`);
      await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
      await page.waitForTimeout(600);
      expect(await horizontalOverflow(page), 'the page does not scroll sideways').toBeLessThanOrEqual(0);
      for (const id of ['long-media-tile', 'long-media-tile-named']) {
        const m = await page.locator(`#${id}`).evaluate((host) => {
          const root = host.shadowRoot!;
          const h = host.getBoundingClientRect();
          const text = (sel: string) => {
            const el = root.querySelector<HTMLElement>(sel);
            if (!el) return null;
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return { text: (el.textContent ?? '').trim().slice(0, 40), scroll: el.scrollWidth, client: el.clientWidth, textOverflow: cs.textOverflow, whiteSpace: cs.whiteSpace, right: r.right };
          };
          return { hostRight: h.right, hostWidth: h.width, name: text('button.body .name'), sub: text('button.body .sub') };
        });
        console.log(`[long media tile ${glass}] ${id}: ${JSON.stringify(m)}`);
        expect(m.hostWidth, `${id}: the tile fits the 390 px page`).toBeLessThanOrEqual(390);
        expect(m.hostRight).toBeLessThanOrEqual(390);
        for (const part of [m.name, m.sub]) {
          if (!part) continue;
          expect(part.whiteSpace, `${id} ${part.text}`).toBe('nowrap');
          expect(part.textOverflow, `${id} ${part.text}`).toBe('ellipsis');
          expect(part.right, `${id}: text ends inside the tile`).toBeLessThanOrEqual(m.hostRight);
        }
        expect(m.name, `${id}: a name element`).not.toBeNull();
        expect(m.name!.scroll, `${id}: the long name is cut`).toBeGreaterThan(m.name!.client);
      }
      expect(errors).toEqual([]);
    });
  }
});

for (const glass of ['dark', 'light'] as const) {
  test.describe(`Home Assistant badge row (min-width: fit-content), ${glass} glass`, () => {
    test(`a long-name badge of each domain is capped at the row width with an ellipsis, and the page does not scroll sideways`, async ({ page }) => {
      const errors = watchErrors(page);
      await stubFavicon(page);
      await page.goto(`/test/e2e/pages/domains.html?show=badges-ha&glass=${glass}`);
      await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
      await page.waitForTimeout(500);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      const measures = await measure(page, '.badges.ha');
      // Three of the five carry a name option longer than the row; the fixture names of the other two nearly fit.
      expectCapped(measures, 5, 3);
      // The domains in the row: light, two covers, two fans.
      expect(measures.map((m) => m.entity.split('.')[0])).toEqual(['light', 'cover', 'cover', 'fan', 'fan']);
      expect(errors).toEqual([]);
    });

    test('in a plain wrapping row the same badges stay inside the row too', async ({ page }) => {
      await stubFavicon(page);
      await page.goto(`/test/e2e/pages/domains.html?show=badges-plain&glass=${glass}`);
      await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
      await page.waitForTimeout(500);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      expectCapped(await measure(page, '.badges.plain'), 5, 3);
    });
  });
}

test('a short name keeps its natural width in the Home Assistant row (the cap only bites on long names)', async ({ page }) => {
  await stubFavicon(page);
  await page.goto('/test/e2e/pages/domains.html?show=history&glass=dark');
  await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
  const width = await page.locator('#hist-badge').evaluate((el) => el.getBoundingClientRect().width);
  expect(width).toBeGreaterThan(80);
  expect(width).toBeLessThan(260);
});

/**
 * 0.4.1: a long value (a fan preset far wider than the phone) is clipped inside the badge with an ellipsis, like the
 * name (Home rule on `.v`; core badgeChrome `.v` keeps the Liquid Climate value).
 */
for (const glass of ['dark', 'light'] as const) {
  test(`a very long badge value is clipped inside the badge with an ellipsis at 390 px, ${glass} glass`, async ({ page }) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto(`/test/e2e/pages/domains.html?show=badge-long-value&glass=${glass}`);
    await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
    await page.waitForTimeout(500);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    const values = await page.locator('.badges.ha liquid-home-badge').evaluateAll((badges) =>
      badges.map((b) => {
        const v = b.shadowRoot!.querySelector<HTMLElement>('.pill .v')!;
        const pill = b.shadowRoot!.querySelector<HTMLElement>('.pill')!.getBoundingClientRect();
        const r = v.getBoundingClientRect();
        const cs = getComputedStyle(v);
        return { text: v.textContent ?? '', client: v.clientWidth, scroll: v.scrollWidth, right: r.right, pillRight: pill.right, overflow: cs.overflowX, textOverflow: cs.textOverflow };
      }),
    );
    expect(values.length).toBe(1);
    for (const v of values) {
      expect(v.textOverflow, `${v.text}: ellipsis`).toBe('ellipsis');
      expect(v.overflow, `${v.text}: clipped`).toBe('hidden');
      expect(v.right, `${v.text}: the value ends inside the badge`).toBeLessThanOrEqual(v.pillRight + 0.5);
    }
    expect(values.filter((v) => v.scroll > v.client).length, 'the long value is really cut').toBeGreaterThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}

/**
 * H10 (plan 2.8, 2.13): sensors and binary sensors at 390 px. The long-name sensor badge rows of the dev harness, the same
 * badges in Home Assistant's badge row (min-width: fit-content), a text sensor whose value is far wider than the phone, the
 * long-name sensor tiles, and the sensor and device cards themselves.
 */
test.describe('sensors at 390 px (H10)', () => {
  test('the long-name sensor badge rows of the dev harness (data-long-sensor, both glasses) cap every badge at the row width and ellipsize the name', async ({ page }) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto('/dev/?domain=sensor');
    await page.waitForFunction(() => document.querySelectorAll('[data-long-sensor="true"] liquid-home-badge').length >= 4);
    await page.waitForTimeout(500);
    const measures = await measure(page, '[data-long-sensor="true"]');
    expect(measures.map((m) => m.entity)).toEqual(Array(4).fill('sensor.backup_last_successful_automatic_backup_size'));
    for (const half of [measures.slice(0, 2), measures.slice(2)]) expectCapped(half, 2, 1);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  for (const glass of ['dark', 'light'] as const) {
    test(`in Home Assistant's badge row a long-name sensor badge, a long-name binary sensor badge and a very long text value stay inside the row, ${glass} glass`, async ({ page }) => {
      const errors = watchErrors(page);
      await stubFavicon(page);
      await page.goto(`/test/e2e/pages/domains.html?show=badges-sensors&glass=${glass}`);
      await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
      await page.waitForTimeout(500);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      const measures = await measure(page, '.badges.ha');
      expect(measures.map((m) => m.entity)).toEqual(['sensor.long_name_sensor', 'sensor.long_name_sensor', 'sensor.lh_fixture_long_value', 'binary_sensor.lh_fixture_moisture_wet']);
      // Three of the four carry a name longer than the row; the text sensor has a short name and a very long value.
      for (const m of measures) {
        expect(m.host.width, `${m.entity}: not wider than its row`).toBeLessThanOrEqual(m.rowWidth + 0.5);
        expect(m.rowScrollWidth, `${m.entity}: the row does not scroll sideways`).toBeLessThanOrEqual(m.rowClientWidth);
      }
      expect(measures.filter((m) => m.name && m.name.scrollWidth > m.name.clientWidth).length, 'the long names are cut with an ellipsis').toBeGreaterThanOrEqual(3);
      const value = await page.locator('.badges.ha liquid-home-badge[data-entity="sensor.lh_fixture_long_value"]').evaluate((b) => {
        const v = b.shadowRoot!.querySelector<HTMLElement>('.pill .v')!;
        const pill = b.shadowRoot!.querySelector<HTMLElement>('.pill')!.getBoundingClientRect();
        const cs = getComputedStyle(v);
        return { client: v.clientWidth, scroll: v.scrollWidth, right: v.getBoundingClientRect().right, pillRight: pill.right, overflow: cs.overflowX, textOverflow: cs.textOverflow };
      });
      expect(value.textOverflow).toBe('ellipsis');
      expect(value.overflow).toBe('hidden');
      expect(value.right, 'the value ends inside the badge').toBeLessThanOrEqual(value.pillRight + 0.5);
      expect(value.scroll, 'the long value is really cut').toBeGreaterThan(value.client);
      expect(errors).toEqual([]);
    });

    test(`a sensor tile with a very long name and a tile with a very long text value stay inside the page, the name wraps to two lines (P5-CHO-5 A) and the value stays one line with an ellipsis, ${glass} glass`, async ({ page }) => {
      const errors = watchErrors(page);
      await stubFavicon(page);
      await page.goto(`/test/e2e/pages/domains.html?show=tiles-sensors&glass=${glass}`);
      await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
      await page.waitForTimeout(600);
      expect(await horizontalOverflow(page), 'the page does not scroll sideways').toBeLessThanOrEqual(0);
      for (const id of ['long-sensor-tile', 'long-value-tile']) {
        const m = await page.locator(`#${id}`).evaluate((host) => {
          const root = host.shadowRoot!;
          const h = host.getBoundingClientRect();
          const text = (sel: string) => {
            const el = root.querySelector<HTMLElement>(sel);
            if (!el) return null;
            const cs = getComputedStyle(el);
            return {
              text: (el.textContent ?? '').trim().slice(0, 40),
              scroll: el.scrollWidth,
              client: el.clientWidth,
              scrollH: el.scrollHeight,
              clientH: el.clientHeight,
                            lineClamp: cs.getPropertyValue('-webkit-line-clamp'),
              textOverflow: cs.textOverflow,
              whiteSpace: cs.whiteSpace,
              right: el.getBoundingClientRect().right,
            };
          };
          return { hostRight: h.right, hostWidth: h.width, name: text('button.body .name'), sub: text('button.body .sub') };
        });
        console.log(`[long sensor tile ${glass}] ${id}: ${JSON.stringify(m)}`);
        expect(m.hostRight, `${id}: the tile fits the 390 px page`).toBeLessThanOrEqual(390);
        expect(m.name, `${id}: a name element`).not.toBeNull();
        // Approved P5-CHO-5 A: the 13/600 name wraps at spaces and is clamped at two lines (line 16); it never widens the tile.
        expect(m.name!.right, `${id}: the name ends inside the tile`).toBeLessThanOrEqual(m.hostRight);
        expect(m.name!.scroll, `${id}: the name does not scroll sideways`).toBeLessThanOrEqual(m.name!.client);
        expect(m.name!.clientH, `${id}: the name is at most two lines (13 px, about 17 px each)`).toBeLessThanOrEqual(36);
        if (id === 'long-sensor-tile') {
          expect(m.name!.whiteSpace, 'the long name wraps').toBe('normal');
          expect(m.name!.lineClamp, 'the long name is clamped at two lines').toBe('2');
          expect(m.name!.clientH, 'the long name takes two lines').toBeGreaterThan(26);
          expect(m.name!.scrollH, 'the long name is really cut after two lines').toBeGreaterThan(m.name!.clientH);
        }
        // The value (subline) keeps its single line with an ellipsis.
        expect(m.sub, `${id}: a subline`).not.toBeNull();
        expect(m.sub!.whiteSpace).toBe('nowrap');
        expect(m.sub!.textOverflow).toBe('ellipsis');
        expect(m.sub!.right, `${id}: the subline ends inside the tile`).toBeLessThanOrEqual(m.hostRight);
      }
      expect(errors).toEqual([]);
    });
  }

  test('the sensor card and the device card slots of the dev harness do not widen the page at 390 px and keep every card inside it', async ({ page }) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto('/dev/');
    await page.waitForFunction(() => document.querySelectorAll('#slot-sensor liquid-home-sensor-card').length >= 35 && document.querySelectorAll('#slot-device liquid-home-device-card').length >= 9);
    await page.waitForTimeout(800);
    const wide = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of Array.from(document.querySelectorAll('#slot-sensor liquid-home-sensor-card, #slot-device liquid-home-device-card'))) {
        const r = el.getBoundingClientRect();
        if (r.right > 390.5) out.push(`${el.localName} ${(el.parentElement as HTMLElement).dataset.fixture}: right ${Math.round(r.right)}`);
      }
      return out;
    });
    expect(wide, 'cards wider than the 390 px page').toEqual([]);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
  });
});
