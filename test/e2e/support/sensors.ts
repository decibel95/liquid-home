import { expect, type Locator, type Page } from 'playwright/test';
import { stubFavicon, watchErrors } from './helpers';

/** Helpers of the specs that drive test/e2e/pages/sensors.html (the built bundle over a scriptable connection). */
export interface SensorsApi {
  ready: boolean;
  error?: string;
}

/** Opens the page and waits until the bundle is loaded; returns the console errors seen so far (live array). */
export async function openSensors(page: Page, query = ''): Promise<string[]> {
  const errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto(`/test/e2e/pages/sensors.html${query ? `?${query}` : ''}`);
  await page.waitForFunction(() => (window as unknown as { __s: SensorsApi }).__s?.ready === true);
  expect(await page.evaluate(() => (window as unknown as { __s: SensorsApi }).__s.error)).toBeUndefined();
  return errors;
}

type Sensor = { key?: string; entity?: string; config?: Record<string, unknown>; width?: number; id?: string };
type Device = { device: string; config?: Record<string, unknown>; width?: number; id?: string };

/** Mounts a sensor card (a fixture key such as `ramp`, or an entity id) and returns its id. */
export function mountSensor(page: Page, o: Sensor): Promise<string> {
  return page.evaluate((arg) => (window as unknown as { __s: { mountSensor(o: Sensor): Promise<string> } }).__s.mountSensor(arg), o);
}

export function mountDevice(page: Page, o: Device): Promise<string> {
  return page.evaluate((arg) => (window as unknown as { __s: { mountDevice(o: Device): Promise<string> } }).__s.mountDevice(arg), o);
}

export function mountTile(page: Page, o: { entity: string; config?: Record<string, unknown>; width?: number; id?: string }): Promise<string> {
  return page.evaluate((arg) => (window as unknown as { __s: { mountTile(o: unknown): Promise<string> } }).__s.mountTile(arg), o);
}

/** Runs `fn(__s)` in the page. */
export function api<R, A = undefined>(page: Page, fn: (s: Record<string, any>, arg: A) => R, arg?: A): Promise<Awaited<R>> {
  return page.evaluate(`(${fn.toString()})(window.__s, ${JSON.stringify(arg ?? null)})`) as Promise<Awaited<R>>;
}

/** What the connection saw: subscriptions, open streams, commands (E2eConnection.report()). */
export interface ConnReport {
  connected: boolean;
  socket: number;
  attemptsWhileDown: number;
  subs: { id: number; entity: string; start: number; resubscribe: boolean | undefined; socket: number; unsubscribed: boolean; unsubscribeCalls: number }[];
  open: { id: number; entity: string; start: number; resubscribe: boolean | undefined; socket: number }[];
  commands: { type: string; entity: string; start: number; period?: unknown; types?: unknown }[];
}

export const report = (page: Page): Promise<ConnReport> => page.evaluate(() => (window as unknown as { __s: { conn: { report(): unknown } } }).__s.conn.report() as never);

export const card = (page: Page, id: string): Locator => page.locator(`[data-id="${id}"]`);
export const spark = (page: Page, id: string): Locator => card(page, id).locator('.lc-spark-card');
export const sub = (page: Page, id: string): Locator => card(page, id).locator('header .sub');
export const big = (page: Page, id: string): Locator => card(page, id).locator('.big');
export const live = (page: Page, id: string): Locator => card(page, id).locator('.lc-spark-live');
export const pathOf = (page: Page, id: string): Promise<string> => card(page, id).locator('.lc-spark-line').getAttribute('d').then((d) => d ?? '');

/** The page x of the sparkline plot at fraction `f` (0 oldest, 1 newest), and the y of its middle. */
export async function sparkAt(page: Page, id: string, f: number): Promise<{ x: number; y: number }> {
  const box = (await spark(page, id).boundingBox())!;
  // The plot spans the host minus the inset of 2 px on each side (P4-TOK-5).
  return { x: box.x + 2 + f * (box.width - 4), y: box.y + box.height / 2 };
}

/** Scrolls the card into the middle of the viewport so a pointer or touch lands on it. */
export async function reveal(page: Page, id: string): Promise<void> {
  await card(page, id).scrollIntoViewIfNeeded();
  await page.evaluate((i) => document.querySelector(`[data-id="${i}"]`)!.scrollIntoView({ block: 'center' }), id);
}

/** The scrub subline: "14:05, min 14.0, max 17.9" (a window above 24 h: "Nov 28, 14:05, min ..., max ..."). */
export const SCRUB_SUB = /^(?:[A-Z][a-z]{2} \d{1,2}, )?\d{2}:\d{2}, min -?[\d,.]+, max -?[\d,.]+$/;

/**
 * How many minutes `older` lies before `newer`, two scrub sublines of a 24 hour window. The readout is a bare clock time and the
 * window can cross midnight ("23:47" is older than "00:03"), so this is the difference modulo a day, never a text comparison.
 * One step is well under 12 hours, so a real older step gives 0 < minutes < 720.
 */
export function minutesBefore(older: string, newer: string): number {
  const clock = (readout: string) => {
    const [h, m] = readout.split(',')[0]!.split(':').map(Number);
    return h! * 60 + m!;
  };
  return (clock(newer) - clock(older) + 1440) % 1440;
}
