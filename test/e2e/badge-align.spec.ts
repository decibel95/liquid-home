import { expect, test } from 'playwright/test';
import { stubFavicon, watchErrors } from './support/helpers';

/**
 * V9 F2: in a badge row the pills without an icon (a valve, a date) sat 1.2 px lower than the badges with an icon, because an inline host
 * sits on the text baseline of its row and the text-only grid has a different baseline. The badge host is top aligned now.
 * Three rows of the same four badges (test/e2e/pages/domains.html, built bundle): Home Assistant's flex row, inline hosts in a block, and
 * block wrappers (as hui-badge wraps a badge). The `.badge` tops inside each row must be equal.
 */
for (const width of [1024, 390]) {
  test(`icon and no-icon badges share one top in every row kind at ${width} px`, async ({ page }) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/test/e2e/pages/domains.html?show=badges-icon-mix');
    await page.waitForFunction(() => (window as unknown as { __domains: { ready: boolean } }).__domains.ready);
    await page.waitForTimeout(500);
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll('.badges')].map((row) => ({
        kind: row.className,
        badges: [...row.querySelectorAll('liquid-home-badge')].map((host) => {
          const b = host.shadowRoot!.querySelector('.badge')!;
          return { entity: (host as HTMLElement).dataset.entity!, noicon: b.classList.contains('noicon'), top: b.getBoundingClientRect().top, height: b.getBoundingClientRect().height };
        }),
      })),
    );
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.badges.some((b) => b.noicon), `${row.kind}: has a no-icon pill`).toBe(true);
      expect(row.badges.some((b) => !b.noicon), `${row.kind}: has an icon badge`).toBe(true);
      // At 390 px the row may wrap: compare the badges of one line (the same host top) with each other.
      const first = row.badges[0]!;
      for (const b of row.badges) {
        expect(b.height, `${row.kind} ${b.entity}: 36 px high`).toBeCloseTo(36, 1);
        if (Math.abs(b.top - first.top) < 20) expect(b.top, `${row.kind} ${b.entity}: same top as ${first.entity}`).toBeCloseTo(first.top, 2);
      }
    }
    expect(errors).toEqual([]);
  });
}
