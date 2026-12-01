import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from 'playwright/test';
import { watchErrors } from './support/helpers';

/**
 * The real-device perf page of the sensor cards (plan 2.14, D-16): scripts/e2e/build-perf-sensors.mjs builds
 * perf-sensors.html and a separate perf-sensors.js (identifiers and syntax minified, whitespace kept). Opened here from
 * file://, so the check also proves it needs no server: every request is the page, its script or a data URL, the cards
 * render, the controls change what is drawn, and one short scroll test returns numbers. (The fps values of this run mean
 * nothing: software rendering on a CI machine. The page is for a phone.)
 */
test('the sensor perf page runs from two files: 12 sensor cards and the device card, working controls, a scroll test with numbers', async ({ browser }) => {
  test.setTimeout(120_000);
  const out = mkdtempSync(join(tmpdir(), 'lh-perf-sensors-'));
  const built = JSON.parse(execFileSync(process.execPath, [resolve('scripts/e2e/build-perf-sensors.mjs'), '--out', out], { encoding: 'utf8' })) as { total: number; problems: string[] };
  expect(built.problems).toEqual([]);
  const context = await browser.newContext({ viewport: { width: 420, height: 6000 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(pathToFileURL(join(out, 'perf-sensors.html')).href);
  await page.waitForFunction(() => (window as unknown as { __perfSensorsPage?: { ready: boolean } }).__perfSensorsPage?.ready === true);
  await page.waitForTimeout(1200);
  const count = (tag: string) => page.evaluate((t) => document.querySelectorAll(t).length, tag);
  const rowSparks = () => page.evaluate(() => document.querySelector('liquid-home-device-card')!.shadowRoot!.querySelectorAll('.lc-spark-row').length);
  expect(await count('liquid-home-sensor-card')).toBe(12);
  expect(await count('liquid-home-device-card')).toBe(1);
  expect(await rowSparks(), 'the device card draws a sparkline per measurement row').toBe(12);
  // The viewport is tall so every card is on screen (a card outside it skips redraws and draws its line when it scrolls in, GD14).
  const lines = await page.evaluate(() => Array.from(document.querySelectorAll('liquid-home-sensor-card')).filter((c) => (c.shadowRoot?.querySelector('.lc-spark-line')?.getAttribute('d') ?? '').length > 20).length);
  expect(lines, 'sensor cards with a drawn line').toBe(12);
  // The controls.
  await page.locator('#counts button[aria-label="Sensor cards: 6"]').click();
  expect(await count('liquid-home-sensor-card')).toBe(6);
  await page.locator('#devices button[aria-label="Device card: Without"]').click();
  expect(await count('liquid-home-device-card')).toBe(0);
  await page.locator('#devices button[aria-label="Device card: With"]').click();
  await page.locator('#skips button[aria-label="Off-screen skip: Off"]').click();
  expect(await page.evaluate(() => typeof window.IntersectionObserver)).toBe('undefined');
  await page.locator('#skips button[aria-label="Off-screen skip: On"]').click();
  expect(await page.evaluate(() => typeof window.IntersectionObserver)).toBe('function');
  await page.locator('#lives button[aria-label="Live points: Every 1 s"]').click();
  await page.waitForTimeout(2500);
  expect(await page.locator('#out').textContent()).toMatch(/live ticks [1-9]/);
  await page.locator('#counts button[aria-label="Sensor cards: 12"]').click();
  expect(await count('liquid-home-sensor-card')).toBe(12);
  // One scroll test through the button (5 s).
  await page.locator('#run-one').click();
  await expect(page.locator('#result')).toContainText(/average [\d.]+ fps, worst 250 ms window [\d.]+ fps/, { timeout: 20_000 });
  const result = await page.locator('#result').textContent();
  console.log(`[perf sensors page] ${result}`);
  expect(result).toMatch(/12 sensor cards \+ device card, skip on , live 1 s/);
  expect(result).toMatch(/Criterion \(12 sensor cards \+ device card, skip on\): (MET|NOT MET)/);
  const external = requests.filter((u) => !u.startsWith('data:') && !u.startsWith('file:'));
  expect(external, 'no request leaves the files').toEqual([]);
  expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
  expect(readFileSync(join(out, 'perf-sensors.js'), 'utf8').length).toBeLessThan(built.total);
  await context.close();
});
