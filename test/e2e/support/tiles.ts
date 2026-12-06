import type { Page } from 'playwright/test';
import { stubFavicon, watchErrors } from './helpers';

/** One service call as the tiles page (test/e2e/pages/tiles.ts) recorded it. */
export interface TileCall {
  at: number;
  domain: string;
  service: string;
  data: Record<string, unknown>;
  target?: Record<string, unknown>;
}

export interface TileSpec {
  id: string;
  entity: string;
  config?: Record<string, unknown>;
  width?: number | 'grid';
  tag?: string;
}

export interface TilesWindow {
  calls: TileCall[];
  events: { type: string; detail: unknown }[];
  openCalls: { url: string; target?: string; features?: string }[];
  ids: Record<string, string>;
  add(spec: TileSpec): void;
  width(id: string, px: number): void;
  publish(): void;
  failNext(n?: number): void;
  update(id: string, patch: { state?: string; attributes?: Record<string, unknown> }): void;
  ready: boolean;
}

/** Opens the tile playground. The returned array collects console errors. */
export async function openTiles(page: Page, query = ''): Promise<string[]> {
  const errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto(`/test/e2e/pages/tiles.html${query ? `?${query}` : ''}`);
  await page.waitForFunction(() => (window as unknown as { __tiles?: { ready: boolean } }).__tiles?.ready === true);
  return errors;
}

/** Board entity ids by key (`lamp`, `cov`, `med`, `swon`, `lku`, `alm` ...). */
export async function ids(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => (window as unknown as { __tiles: TilesWindow }).__tiles.ids);
}

export async function addTile(page: Page, spec: TileSpec): Promise<void> {
  await page.evaluate(async (s) => {
    (window as unknown as { __tiles: TilesWindow }).__tiles.add(s);
    await (document.getElementById(s.id) as HTMLElement & { updateComplete?: Promise<unknown> }).updateComplete;
  }, spec);
  await page.waitForTimeout(80);
}

export async function setWidth(page: Page, id: string, px: number): Promise<void> {
  await page.evaluate(([i, w]) => (window as unknown as { __tiles: TilesWindow }).__tiles.width(i as string, w as number), [id, px]);
  await page.waitForTimeout(120);
}

export async function tileCalls(page: Page, name?: string): Promise<TileCall[]> {
  const all = await page.evaluate(() => (window as unknown as { __tiles: TilesWindow }).__tiles.calls.slice());
  return name ? all.filter((c) => `${c.domain}.${c.service}` === name) : all;
}

export async function clearCalls(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __tiles: TilesWindow }).__tiles.calls.splice(0));
}

export async function tileEvents(page: Page, type?: string): Promise<{ type: string; detail: unknown }[]> {
  const all = await page.evaluate(() => (window as unknown as { __tiles: TilesWindow }).__tiles.events.slice());
  return type ? all.filter((e) => e.type === type) : all;
}

export interface Visibility {
  display: string;
  width: number;
  height: number;
}

/** Computed display and size of an element of a tile's shadow root (null when it does not exist). */
export async function inTile(page: Page, id: string, selector: string): Promise<Visibility | null> {
  return page.evaluate(
    ([i, sel]) => {
      const el = document.getElementById(i!)!.shadowRoot!.querySelector(sel!);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { display: getComputedStyle(el).display, width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10 };
    },
    [id, selector],
  );
}

/** True when the element exists and takes room (a folded or hidden part has no box or a 1 px clip). */
export const shown = (v: Visibility | null): boolean => !!v && v.display !== 'none' && v.width > 2 && v.height > 2;
