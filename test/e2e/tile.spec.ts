import { expect, test, type Page } from 'playwright/test';
import { addTile, clearCalls, ids, inTile, openTiles, setWidth, shown, tileCalls } from './support/tiles';

/**
 * Liquid Home 0.6 tile (plan 2.4, 2.17): sizes in a sections grid, the 250 px value fold, the sparkline rules, the thin slider by
 * mouse, CDP touch and keyboard, and the write counts. Built bundle on the tiles page (fake hass, 300 ms answer time).
 */
let page: Page;
let errors: string[];
let id: Record<string, string>;

test.beforeEach(async ({ page: p }) => {
  page = p;
  errors = await openTiles(page);
  id = await ids(page);
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const sheetOpen = () => page.evaluate(() => !!(document.querySelector('liquid-home-sheet') as (HTMLElement & { isOpen?: boolean }) | null)?.isOpen);
const hostBox = (tile: string) => page.locator(`#${tile}`).boundingBox();

test.describe('sizes in a sections grid', () => {
  test('a compact tile fills one 56 px row and a default tile two rows (120 px), by getGridOptions', async () => {
    await addTile(page, { id: 'c', entity: id.lamp!, config: { size: 'compact' }, width: 'grid' });
    await addTile(page, { id: 'd', entity: id.lamp!, config: { size: 'default' }, width: 'grid' });
    expect((await hostBox('c'))!.height).toBe(56);
    expect((await hostBox('d'))!.height).toBe(120);
    expect(await page.locator('#c').getAttribute('data-grid')).toBe('6x1');
    expect(await page.locator('#d').getAttribute('data-grid')).toBe('12x2');
    // The tile fills its grid cell: 6 of 12 columns of a 384 px grid with 8 px gaps is 188 px wide.
    expect((await hostBox('c'))!.width).toBeCloseTo(188, 0);
    expect((await hostBox('d'))!.width).toBeCloseTo(384, 0);
  });

  test('in masonry (a plain width) the tile is 56 px compact and 120 px default, with no height of its own to stretch', async () => {
    await addTile(page, { id: 'c', entity: id.lamp!, config: { size: 'compact' }, width: 188 });
    await addTile(page, { id: 'd', entity: id.lamp!, config: { size: 'default' }, width: 188 });
    expect((await hostBox('c'))!.height).toBe(56);
    expect((await hostBox('d'))!.height).toBe(120);
  });

  test('a default tile 148 px wide with steps has nothing past its right edge (BH-C 10), and the steps are back from the fit width', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'default' }, width: 148 });
    const past = () =>
      page.locator('#t').evaluate((host) => {
        const root = host.shadowRoot!;
        const edge = root.querySelector('.tile')!.getBoundingClientRect().right;
        return [...root.querySelectorAll<HTMLElement>('.tile *')].filter((e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right > edge + 0.5).map((e) => e.className || e.tagName);
      });
    expect(await past()).toEqual([]);
    expect(await page.locator('#t').evaluate((h) => h.shadowRoot!.querySelector('.steps'))).toBeNull();
    await setWidth(page, 't', 200);
    expect(await page.locator('#t').evaluate((h) => !!h.shadowRoot!.querySelector('.steps'))).toBe(true);
    expect(await past()).toEqual([]);
  });

  test('every domain keeps the 56 px compact row in the grid, the alarm tile eight columns wide', async () => {
    const keys = ['lamp', 'cov', 'med', 'swon', 'spt', 'door', 'lku', 'alm'];
    for (const key of keys) await addTile(page, { id: `t-${key}`, entity: id[key]!, config: { size: 'compact' }, width: 'grid' });
    for (const key of keys) expect((await hostBox(`t-${key}`))!.height, key).toBe(56);
    expect(await page.locator('#t-alm').getAttribute('data-grid')).toBe('8x1');
  });
});

test.describe('the 250 px value fold', () => {
  test('below 250 px the value folds into the subline ("On, 71%"); from 250 px it is the right-side value', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact' }, width: 249 });
    expect(shown(await inTile(page, 't', '.val')), 'value hidden at 249').toBe(false);
    expect(shown(await inTile(page, 't', '.fold')), 'fold shown at 249').toBe(true);
    expect(await page.locator('#t').evaluate((h) => h.shadowRoot!.querySelector('.sub')!.textContent!.trim())).toBe('On, 71%');
    await setWidth(page, 't', 250);
    expect(shown(await inTile(page, 't', '.val')), 'value shown at 250').toBe(true);
    expect(shown(await inTile(page, 't', '.fold')), 'fold gone at 250').toBe(false);
    expect(await page.locator('#t').evaluate((h) => h.shadowRoot!.querySelector('.val')!.textContent!.trim())).toBe('71%');
  });

  test('a cover folds "Open, 70%" below 250 px as well', async () => {
    await addTile(page, { id: 't', entity: id.cov!, config: { size: 'compact' }, width: 249 });
    expect(await page.locator('#t').evaluate((h) => h.shadowRoot!.querySelector('.sub')!.textContent!.trim())).toBe('Open, 70%');
  });
});

test.describe('the compact sparkline rules (P5-TOK-4, P5-CHO-15 A)', () => {
  const RAMP = 'sensor.lh_fixture_ramp';
  const ENERGY = 'sensor.total_energy_kwh';

  test('auto: hidden at 249 px, a 64 x 24 sparkline from 250 px', async () => {
    await addTile(page, { id: 't', entity: RAMP, config: { size: 'compact' }, width: 249 });
    await page.waitForTimeout(300);
    expect(shown(await inTile(page, 't', '.cspark'))).toBe(false);
    await setWidth(page, 't', 250);
    const spark = await inTile(page, 't', '.cspark');
    expect(shown(spark)).toBe(true);
    expect([spark!.width, spark!.height]).toEqual([64, 24]);
  });

  test('forced (show_sparkline: true): ignored at 205 px, shown at 206 px while the name keeps 60 px', async () => {
    await addTile(page, { id: 't', entity: RAMP, config: { size: 'compact', show_sparkline: true }, width: 205 });
    await page.waitForTimeout(300);
    expect(shown(await inTile(page, 't', '.cspark')), '205').toBe(false);
    await setWidth(page, 't', 206);
    expect(shown(await inTile(page, 't', '.cspark')), '206').toBe(true);
    const name = await inTile(page, 't', '.name');
    expect(name!.width, 'the text column is the tile width minus 146').toBe(60);
  });

  test('forced: "1,876.00 kWh" does not fit beside the name at 206 px, so the sparkline stays hidden; it shows once the value fits', async () => {
    await addTile(page, { id: 't', entity: ENERGY, config: { size: 'compact', show_sparkline: true }, width: 206 });
    await page.waitForTimeout(300);
    expect(shown(await inTile(page, 't', '.cspark')), '206').toBe(false);
    await setWidth(page, 't', 253);
    expect(shown(await inTile(page, 't', '.cspark')), '253').toBe(true);
    // When the sparkline shows the value never ellipsizes: the name gives way first.
    const sub = await page.locator('#t').evaluate((h) => {
      const el = h.shadowRoot!.querySelector<HTMLElement>('.sub')!;
      return { client: el.clientWidth, scroll: el.scrollWidth, text: el.textContent!.trim() };
    });
    expect(sub.text).toContain('1,876.00');
    expect(sub.scroll, 'the value is not cut').toBeLessThanOrEqual(sub.client);
  });

  test('show_sparkline: false hides it at every width', async () => {
    await addTile(page, { id: 't', entity: RAMP, config: { size: 'compact', show_sparkline: false }, width: 384 });
    await page.waitForTimeout(300);
    expect(shown(await inTile(page, 't', '.cspark'))).toBe(false);
  });
});

/** The compact slider tile of a light in a 384 px column: the thin bar at the bottom, the whole 56 px tile is the hit area. */
async function sliderTile(entity: string, extra: Record<string, unknown> = {}, width = 384) {
  await addTile(page, { id: 't', entity, config: { size: 'compact', controls: 'slider', ...extra }, width });
  const slider = page.locator('#t').locator('[role="slider"]');
  return { slider, box: (await hostBox('t'))! };
}
const valuenow = (slider: ReturnType<Page['locator']>) => slider.getAttribute('aria-valuenow').then(Number);

test.describe('the thin bar inside the rounded tile (DC1)', () => {
  /**
   * The gap from each end of the bar (its round cap) to the tile's outer outline, and the gap below the bar. In the straight
   * part the outline is the bottom edge; within a corner it is the arc of the drawn radius (clamped to half the height as CSS does).
   */
  const gaps = (tile: string) =>
    page.locator(`#${tile}`).evaluate((host) => {
      const t = host.shadowRoot!.querySelector('.tile')!.getBoundingClientRect();
      const b = host.shadowRoot!.querySelector('.lc-slider-bar')!.getBoundingClientRect();
      const r = Math.min(parseFloat(getComputedStyle(host.shadowRoot!.querySelector('.tile')!).borderBottomLeftRadius), t.height / 2);
      const cap = b.height / 2;
      const cy = b.top + cap;
      const end = (cx: number, left: boolean) => {
        const dx = left ? Math.min(0, cx - (t.left + r)) : Math.max(0, cx - (t.right - r));
        return (dx === 0 ? t.bottom - cy : r - Math.hypot(dx, cy - (t.bottom - r))) - cap;
      };
      return { below: t.bottom - b.bottom, start: end(b.left + cap, true), end: end(b.right - cap, false), radius: r, insetEnd: t.right - b.right };
    });

  for (const [label, extra] of [
    ['with the icon', {}],
    ['without the icon', { icon_type: 'none' }],
  ] as const) {
    for (const width of [148, 360]) {
      test(`${label} at ${width} px: both ends clear the corners by the gap below the bar`, async () => {
        await sliderTile(id.lamp!, extra, width);
        const g = await gaps('t');
        expect(g.below).toBeCloseTo(7, 0);
        expect(g.start, 'start end').toBeGreaterThanOrEqual(g.below - 0.5);
        expect(g.end, 'end end').toBeGreaterThanOrEqual(g.below - 0.5);
      });
    }
  }

  test('right to left: the ends swap sides and both still clear the corners; the corner inset follows the end side', async () => {
    await page.evaluate(() => (document.documentElement.dir = 'rtl'));
    for (const [label, extra] of [
      ['with the icon', {}],
      ['without the icon', { icon_type: 'none' }],
    ] as const) {
      for (const width of [148, 360]) {
        await page.evaluate(() => document.getElementById('t')?.remove());
        await sliderTile(id.lamp!, extra, width);
        const g = await gaps('t');
        expect(g.below, `${label} ${width}`).toBeCloseTo(7, 0);
        expect(g.start, `${label} ${width} left end`).toBeGreaterThanOrEqual(g.below - 0.5);
        expect(g.end, `${label} ${width} right end`).toBeGreaterThanOrEqual(g.below - 0.5);
      }
    }
    // The corner inset is the inline end: the physical left edge now (the icon side moved to the right).
    await page.evaluate(() => document.getElementById('t')?.remove());
    await sliderTile(id.cov!, {}, 200);
    const left = (radius: string) =>
      page.locator('#t').evaluate((host, v) => {
        host.style.setProperty('--lc-radius', v);
        const t = host.shadowRoot!.querySelector('.tile')!.getBoundingClientRect();
        return host.shadowRoot!.querySelector('.lc-slider-bar')!.getBoundingClientRect().left - t.left;
      }, radius);
    expect(await left('40px')).toBeCloseTo(28 + 1, 0);
    expect(await left('8px')).toBeCloseTo(12 + 1, 0);
  });

  test('a theme radius moves the ends with the corners: --lc-radius 40px clamps to the 28 px half row, 8px keeps the 12 px end padding', async () => {
    await sliderTile(id.cov!, {}, 200);
    for (const [radius, inset] of [
      ['40px', 28 + 1],
      ['8px', 12 + 1],
    ] as const) {
      await page.locator('#t').evaluate((host, v) => host.style.setProperty('--lc-radius', v), radius);
      const g = await gaps('t');
      expect(g.insetEnd, radius).toBeCloseTo(inset, 0);
      expect(g.end, radius).toBeGreaterThanOrEqual(g.below - 0.5);
    }
  });
});

test.describe('the thin slider by mouse', () => {
  test('a horizontal drag changes the value and the subline follows live; releasing writes the final value', async () => {
    const { slider, box } = await sliderTile(id.lamp!);
    expect(await valuenow(slider)).toBe(71);
    const y = box.y + 28;
    await page.mouse.move(box.x + box.width * 0.5, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5 + 20, y, { steps: 4 });
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 6 });
    const live = await valuenow(slider);
    expect(live).not.toBe(71);
    await expect(page.locator('#t').locator('.sub')).toContainText(`${live}%`);
    await page.mouse.up();
    await expect.poll(async () => (await tileCalls(page, 'light.turn_on')).at(-1)?.data.brightness_pct).toBe(await valuenow(slider));
    expect(errors).toEqual([]);
  });

  test('dragging all the way to 0 % sends turn_off for a light on release (the drag is relative to where it started)', async () => {
    const { box } = await sliderTile(id.lamp!);
    const y = box.y + 28;
    await page.mouse.move(box.x + box.width * 0.5, y);
    await page.mouse.down();
    await page.mouse.move(box.x - 200, y, { steps: 14 });
    await page.mouse.up();
    await expect.poll(async () => (await tileCalls(page, 'light.turn_off')).length).toBeGreaterThan(0);
  });

  for (const [name, entity, service, field] of [
    ['a light', 'lamp', 'light.turn_on', 'brightness_pct'],
    ['a cover', 'cov', 'cover.set_cover_position', 'position'],
  ] as const) {
    test(`a 600 ms drag of ${name} makes 2 to 4 writes (throttle 300 ms plus the final write)`, async () => {
      const { box } = await sliderTile(id[entity]!);
      await clearCalls(page);
      const y = box.y + 28;
      const x0 = box.x + box.width * 0.3;
      await page.mouse.move(x0, y);
      await page.mouse.down();
      // The pointer moves by the clock, from 30 % to 85 % of the tile width in 600 ms (a loaded machine stretches single moves, not the plan).
      const t0 = Date.now();
      let elapsed = 0;
      while (elapsed < 600) {
        elapsed = Date.now() - t0;
        await page.mouse.move(x0 + box.width * 0.55 * Math.min(1, elapsed / 600), y);
        await page.waitForTimeout(25);
      }
      await page.mouse.up();
      const held = Date.now() - t0;
      await page.waitForTimeout(700);
      const writes = await tileCalls(page, service);
      const allowed = Math.max(4, Math.floor(held / 300) + 2);
      console.log(`${name}: ${writes.length} writes in a ${held} ms drag (${writes.map((c) => c.data[field]).join(', ')})`);
      expect(writes.length, `${service} calls: ${writes.map((c) => c.data[field]).join(', ')}`).toBeGreaterThanOrEqual(2);
      expect(writes.length, `${held} ms drag`).toBeLessThanOrEqual(allowed);
      expect(errors).toEqual([]);
    });
  }
});

test.describe('the thin slider by touch (CDP)', () => {
  test.use({ hasTouch: true, viewport: { width: 500, height: 800 } });

  async function touch(p: Page, steps: { x: number; y: number; wait?: number }[]) {
    const cdp = await p.context().newCDPSession(p);
    const [first, ...rest] = steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: first!.x, y: first!.y }] });
    for (const s of rest) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: s.x, y: s.y }] });
      if (s.wait) await p.waitForTimeout(s.wait);
    }
    const last = steps[steps.length - 1]!;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return last;
  }

  test('a horizontal touch drag after 8 px moves the value and writes 2 to 4 times in 600 ms', async () => {
    const { slider, box } = await sliderTile(id.lamp!, {}, 384);
    await clearCalls(page);
    const y = box.y + 28;
    const x0 = box.x + box.width * 0.3;
    const steps = Array.from({ length: 21 }, (_, i) => ({ x: x0 + (box.width * 0.55 * i) / 20, y, wait: 30 }));
    const t0 = Date.now();
    await touch(page, steps);
    const held = Date.now() - t0;
    await page.waitForTimeout(700);
    expect(await valuenow(slider)).toBeGreaterThan(71);
    const writes = await tileCalls(page, 'light.turn_on');
    expect(writes.length, writes.map((c) => c.data.brightness_pct).join(', ')).toBeGreaterThanOrEqual(2);
    expect(writes.length, `${held} ms touch drag`).toBeLessThanOrEqual(Math.max(4, Math.floor(held / 300) + 2));
  });

  test('a vertical touch move scrolls and writes nothing (touch-action pan-y)', async () => {
    const { slider, box } = await sliderTile(id.lamp!, {}, 384);
    await clearCalls(page);
    const x = box.x + box.width * 0.5;
    await touch(page, [
      { x, y: box.y + 28 },
      { x, y: box.y + 40, wait: 30 },
      { x, y: box.y + 80, wait: 30 },
      { x, y: box.y + 140, wait: 30 },
    ]);
    await page.waitForTimeout(500);
    expect(await valuenow(slider)).toBe(71);
    expect(await tileCalls(page)).toEqual([]);
  });

  test('a tap (no movement past the slop) writes nothing and opens the sheet', async () => {
    const { box } = await sliderTile(id.lamp!, {}, 384);
    await clearCalls(page);
    await touch(page, [{ x: box.x + box.width * 0.5, y: box.y + 28 }]);
    await expect.poll(sheetOpen).toBe(true);
    expect(await tileCalls(page)).toEqual([]);
  });
});

test.describe('the thin slider by keyboard', () => {
  test('one tab stop with slider semantics: valuenow, valuetext, min and max', async () => {
    const { slider } = await sliderTile(id.lamp!);
    await expect(slider).toHaveAttribute('aria-valuemin', '0');
    await expect(slider).toHaveAttribute('aria-valuemax', '100');
    await expect(slider).toHaveAttribute('aria-valuenow', '71');
    await expect(slider).toHaveAttribute('aria-valuetext', '71%');
    expect(await page.locator('#t').evaluate((h) => h.shadowRoot!.querySelectorAll('button, [tabindex="0"]').length), 'one tab stop').toBe(1);
  });

  test('arrows move 1 %, PageUp and PageDown 10 %, End and Home the ends; a burst of keys is one write', async () => {
    const { slider } = await sliderTile(id.lamp!);
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    expect(await valuenow(slider)).toBe(72);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    expect(await valuenow(slider)).toBe(70);
    await page.keyboard.press('PageUp');
    expect(await valuenow(slider)).toBe(80);
    await page.keyboard.press('PageDown');
    await page.keyboard.press('PageDown');
    expect(await valuenow(slider)).toBe(60);
    await page.waitForTimeout(900);
    await clearCalls(page);
    // A burst: ten presses within 300 ms are one write.
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(900);
    const writes = await tileCalls(page, 'light.turn_on');
    expect(writes.length, writes.map((c) => c.data.brightness_pct).join(', ')).toBe(1);
    expect(writes[0]!.data.brightness_pct).toBe(70);
    await page.keyboard.press('End');
    expect(await valuenow(slider)).toBe(100);
    await page.keyboard.press('Home');
    expect(await valuenow(slider)).toBeLessThanOrEqual(1);
  });

  test('a cover key burst is one write as well', async () => {
    const { slider } = await sliderTile(id.cov!);
    await slider.focus();
    await clearCalls(page);
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(900);
    expect(await tileCalls(page, 'cover.set_cover_position')).toHaveLength(1);
  });

  test('Enter and Space run the tap action (the sheet), the arrow keys never do (GD7)', async () => {
    const { slider } = await sliderTile(id.lamp!);
    await slider.focus();
    await page.keyboard.press('Enter');
    await expect.poll(sheetOpen).toBe(true);
    expect(await tileCalls(page)).toEqual([]);
  });

  test('the focus ring is drawn at offset 3 on the slider tile', async () => {
    const { slider } = await sliderTile(id.lamp!);
    await page.keyboard.press('Tab');
    await slider.focus();
    const ring = await slider.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { style: cs.outlineStyle, width: cs.outlineWidth, offset: cs.outlineOffset };
    });
    expect(ring.style).not.toBe('none');
    expect(ring.width).toBe('2px');
    expect(ring.offset).toBe('3px');
  });
});

test.describe('no ripple while a hold is pending (GD2)', () => {
  /**
   * Presses the part with the mouse and, while the 500 ms hold is still pending, reads what every element of the card
   * computes at 350 ms and at 450 ms (also ::before and ::after), plus every running animation of the card. The press
   * stays down for the whole read, so only :active can apply. Returns the card's own :active transform for comparison.
   */
  async function holdReads(host: string, part: string) {
    const target = page.locator(host).locator(part).first();
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    const reads = await page.locator(host).evaluate(async (el, partSel) => {
      const root = el.shadowRoot!;
      const props = ['transform', 'animationName', 'animationDuration', 'boxShadow', 'filter', 'opacity', 'backgroundImage', 'backgroundColor', 'outlineStyle', 'borderTopColor'] as const;
      const read = () => {
        const out: Record<string, string> = {};
        const parts = [...root.querySelectorAll<HTMLElement>('*')];
        parts.forEach((e, i) => {
          for (const pseudo of [null, '::before', '::after']) {
            const cs = getComputedStyle(e, pseudo);
            for (const p of props) out[`${i} ${e.tagName}.${e.className} ${pseudo ?? ''} ${p}`] = String(cs[p]);
            if (pseudo) out[`${i} ${pseudo} content`] = cs.content;
          }
        });
        return out;
      };
      const running = () => (document.getAnimations() as Animation[]).filter((a) => !!a.effect && root.contains((a.effect as KeyframeEffect).target)).map((a) => `${a.constructor.name} ${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty}`);
      const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
      const t0 = performance.now();
      await wait(350 - (performance.now() - t0));
      const at350 = read();
      const running350 = running();
      await wait(450 - (performance.now() - t0));
      const at450 = read();
      const running450 = running();
      const part = root.querySelector<HTMLElement>(partSel)!;
      // The :active rule of the card's own stylesheets: the transform it declares for a pressed .press part.
      let activeTransform = '';
      for (const sheet of root.adoptedStyleSheets) for (const rule of sheet.cssRules) if (rule instanceof CSSStyleRule && /\.press:active/.test(rule.selectorText)) activeTransform = rule.style.transform;
      return { at350, at450, running350, running450, held: getComputedStyle(part).transform, activeTransform, ms: performance.now() - t0 };
    }, part);
    return reads;
  }

  test('on the tile icon, 450 ms into a press, nothing changes between 350 and 450 ms, no CSS animation runs and the press look is the :active transform only', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'default' }, width: 188 });
    await clearCalls(page);
    const r = await holdReads('#t', '.power');
    expect(r.ms).toBeLessThan(500);
    expect(await sheetOpen(), 'the hold has not fired yet').toBe(false);
    await page.mouse.up();
    expect(r.at450).toEqual(r.at350);
    expect(r.running450.filter((a) => a.startsWith('CSSAnimation'))).toEqual([]);
    expect(r.running350.filter((a) => a.startsWith('CSSAnimation'))).toEqual([]);
    // The core press rule is a transform only: the held icon computes exactly that scale.
    const scale = /scale\(([\d.]+)\)/.exec(r.activeTransform)?.[1];
    expect(scale).toBeTruthy();
    expect(r.held).toBe(`matrix(${scale}, 0, 0, ${scale}, 0, 0)`);
  });

  test('on the tile body, 450 ms into a press, nothing changes between 350 and 450 ms and no CSS animation runs', async () => {
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'default' }, width: 188 });
    const r = await holdReads('#t', '.body');
    expect(r.ms).toBeLessThan(500);
    await page.mouse.up();
    expect(r.at450).toEqual(r.at350);
    expect([...r.running350, ...r.running450].filter((a) => a.startsWith('CSSAnimation'))).toEqual([]);
  });

  test('on the badge, 450 ms into a press, nothing changes between 350 and 450 ms and no CSS animation runs', async () => {
    await addTile(page, { id: 'b', entity: id.lamp!, tag: 'liquid-home-badge', width: 188 });
    const r = await holdReads('#b', 'button.badge');
    expect(r.ms).toBeLessThan(500);
    await page.mouse.up();
    expect(r.at450).toEqual(r.at350);
    expect([...r.running350, ...r.running450].filter((a) => a.startsWith('CSSAnimation'))).toEqual([]);
  });
});
