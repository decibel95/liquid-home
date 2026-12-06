import { expect, test, type Page } from 'playwright/test';
import { focusedElement } from './support/helpers';
import { addTile, openTiles, tileCalls } from './support/tiles';

/**
 * Number and input_number tiles in the built bundle (plan 2.3.3, 2.8, 2.10; GD7-1 to GD7-5, P6-TOK-12): steps by mouse,
 * CDP touch and keyboard, the coalesce count (five quick taps are one set_value), the thin bar drag, a vertical swipe
 * that writes nothing, the live region text and the edge behaviour. The fake HA echoes a write after 300 ms.
 */
const TEMP = 'number.temperature_setting'; // 22 °C, 15 to 35, step 1
const COMFORT = 'input_number.lh_fixture_comfort'; // 19.5 °C, 15 to 25, step 0.5

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = await openTiles(page);
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const step = (page: Page, which: 'Decrease' | 'Increase', id = 't') => page.locator(`#${id}`).getByRole('button', { name: new RegExp(`^${which} `) });
const readout = (page: Page, id = 't') => page.locator(`#${id} [role="status"]`);
const setValues = (page: Page) => tileCalls(page).then((c) => c.filter((x) => x.service === 'set_value').map((x) => x.data.value));

test.describe('steps by mouse', () => {
  test('five quick clicks on Increase are one set_value 500 ms after the last click, and the readout moves at once', async ({ page }) => {
    await addTile(page, { id: 't', entity: TEMP, width: 300 });
    for (let i = 0; i < 5; i++) {
      await step(page, 'Increase').click();
      await expect(readout(page)).toHaveText(`${23 + i} °C`);
    }
    expect(await setValues(page), 'nothing before the debounce ends').toEqual([]);
    await expect.poll(() => setValues(page), { timeout: 3000 }).toEqual([27]);
    await page.waitForTimeout(800);
    expect(await setValues(page), 'exactly one write for the burst').toEqual([27]);
    await expect(readout(page)).toHaveText('27 °C');
  });

  test('Decrease and Increase cancel out: the value written is the net one, and an input_number uses its own service with the 0.5 step', async ({ page }) => {
    await addTile(page, { id: 't', entity: COMFORT, width: 300, config: { controls: 'steps' } });
    await step(page, 'Increase').click();
    await step(page, 'Increase').click();
    await step(page, 'Decrease').click();
    await expect.poll(() => tileCalls(page, 'input_number.set_value'), { timeout: 3000 }).toHaveLength(1);
    expect((await tileCalls(page, 'input_number.set_value'))[0]!.data).toEqual({ entity_id: COMFORT, value: 20 });
  });

  test('steps tile and compact tile show the same live region text', async ({ page }) => {
    await addTile(page, { id: 'a', entity: TEMP, width: 300 });
    await addTile(page, { id: 'b', entity: TEMP, width: 300, config: { size: 'compact' } });
    await expect(readout(page, 'a')).toHaveText('22 °C');
    await expect(readout(page, 'b')).toHaveText('22 °C');
    await expect(readout(page, 'a')).toHaveAttribute('aria-live', 'polite');
  });
});

test.describe('steps by keyboard', () => {
  test('Tab goes from Decrease to Increase; Enter and Space step', async ({ page }) => {
    await addTile(page, { id: 't', entity: TEMP, width: 300 });
    await step(page, 'Decrease').focus();
    expect((await focusedElement(page))?.label).toBe('Decrease Temperature setting');
    await page.keyboard.press('Tab');
    expect((await focusedElement(page))?.label).toBe('Increase Temperature setting');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await expect(readout(page)).toHaveText('24 °C');
    await expect.poll(() => setValues(page), { timeout: 3000 }).toEqual([24]);
  });

  test('PageUp, PageDown, Home and End on a focused step write nothing (the steps have no slider keys)', async ({ page }) => {
    await addTile(page, { id: 't', entity: TEMP, width: 300 });
    await step(page, 'Increase').focus();
    for (const k of ['PageUp', 'PageDown', 'Home', 'End']) await page.keyboard.press(k);
    await page.waitForTimeout(900);
    expect(await tileCalls(page)).toEqual([]);
    await expect(readout(page)).toHaveText('22 °C');
  });

  test('at the maximum Increase is aria-disabled, keeps focus, and a press writes nothing; Decrease still works', async ({ page }) => {
    await addTile(page, { id: 't', entity: TEMP, width: 300 });
    await page.evaluate((id) => (window as unknown as { __tiles: { update(i: string, p: unknown): void } }).__tiles.update(id, { state: '35' }), TEMP);
    await expect(readout(page)).toHaveText('35 °C');
    const inc = step(page, 'Increase');
    await expect(inc).toHaveAttribute('aria-disabled', 'true');
    await inc.focus();
    await page.keyboard.press('Enter');
    expect((await focusedElement(page))?.label, 'focus stays on the disabled step').toBe('Increase Temperature setting');
    await page.waitForTimeout(800);
    expect(await tileCalls(page)).toEqual([]);
    await expect(step(page, 'Decrease')).not.toHaveAttribute('aria-disabled', 'true');
  });
});

test.describe('steps by touch (CDP)', () => {
  test.use({ hasTouch: true, viewport: { width: 500, height: 800 } });

  test('five CDP taps on Increase are one set_value', async ({ page }) => {
    await addTile(page, { id: 't', entity: TEMP, width: 300 });
    const box = (await step(page, 'Increase').boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    for (let i = 0; i < 5; i++) {
      const p = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(60);
    }
    await expect(readout(page)).toHaveText('27 °C');
    await expect.poll(() => setValues(page), { timeout: 3000 }).toEqual([27]);
    await page.waitForTimeout(700);
    expect(await setValues(page)).toEqual([27]);
  });
});

test.describe('the slider tile', () => {
  const slider = (page: Page) => page.locator('#t [role="slider"]');

  test('exposes slider semantics with min, max, now and the value text with its unit', async ({ page }) => {
    await addTile(page, { id: 't', entity: COMFORT, width: 300, config: { controls: 'slider' } });
    const s = slider(page);
    await expect(s).toHaveAttribute('aria-valuemin', '15');
    await expect(s).toHaveAttribute('aria-valuemax', '25');
    await expect(s).toHaveAttribute('aria-valuenow', '19.5');
    await expect(s).toHaveAttribute('aria-valuetext', '19.5 °C');
  });

  test('arrow keys move one step, Home and End the ends; a key burst is one write', async ({ page }) => {
    await addTile(page, { id: 't', entity: COMFORT, width: 300, config: { controls: 'slider' } });
    await slider(page).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowUp');
    await expect(slider(page)).toHaveAttribute('aria-valuenow', '20.5');
    await page.keyboard.press('ArrowLeft');
    await expect(slider(page)).toHaveAttribute('aria-valuenow', '20');
    await page.keyboard.press('Home');
    await expect(slider(page)).toHaveAttribute('aria-valuenow', '15');
    await page.keyboard.press('End');
    await expect(slider(page)).toHaveAttribute('aria-valuenow', '25');
    await expect.poll(() => tileCalls(page, 'input_number.set_value'), { timeout: 3000 }).toHaveLength(1);
    expect((await tileCalls(page, 'input_number.set_value'))[0]!.data.value).toBe(25);
  });

  test('a mouse drag writes snapped values: 2 to 4 writes in a 600 ms drag, the last equal to the slider value', async ({ page }) => {
    await addTile(page, { id: 't', entity: COMFORT, width: 300, config: { controls: 'slider' } });
    const box = (await slider(page).boundingBox())!;
    const y = box.y + box.height / 2;
    const x0 = box.x + box.width * 0.45;
    await page.mouse.move(x0, y);
    await page.mouse.down();
    const t0 = Date.now();
    let elapsed = 0;
    while (elapsed < 600) {
      elapsed = Date.now() - t0;
      await page.mouse.move(x0 + box.width * 0.4 * Math.min(1, elapsed / 600), y);
      await page.waitForTimeout(25);
    }
    await page.mouse.up();
    const held = Date.now() - t0;
    await page.waitForTimeout(900);
    const writes = await tileCalls(page, 'input_number.set_value');
    console.log(`number slider: ${writes.length} writes in a ${held} ms drag (${writes.map((c) => c.data.value).join(', ')})`);
    expect(writes.length, writes.map((c) => c.data.value).join(', ')).toBeGreaterThanOrEqual(2);
    expect(writes.length, `${held} ms drag`).toBeLessThanOrEqual(Math.max(4, Math.floor(held / 300) + 2));
    for (const w of writes) expect(((w.data.value as number) * 2) % 1, 'snapped to the 0.5 step').toBe(0);
    expect(writes.at(-1)!.data.value).toBe(Number(await slider(page).getAttribute('aria-valuenow')));
  });

  test('a drag that returns to its snapped start value writes nothing', async ({ page }) => {
    await addTile(page, { id: 't', entity: COMFORT, width: 300, config: { controls: 'slider' } });
    const box = (await slider(page).boundingBox())!;
    const y = box.y + box.height / 2;
    const x0 = box.x + box.width * 0.45;
    await page.mouse.move(x0, y);
    await page.mouse.down();
    await page.mouse.move(x0 + 1, y);
    await page.mouse.move(x0, y);
    await page.mouse.up();
    await page.waitForTimeout(900);
    expect(await tileCalls(page, 'input_number.set_value')).toEqual([]);
  });
});

test.describe('the thin bar of a compact slider tile', () => {
  test('a mouse drag on the bar changes the value and writes at the end', async ({ page }) => {
    await addTile(page, { id: 't', entity: COMFORT, width: 384, config: { size: 'compact', controls: 'slider' } });
    const s = page.locator('#t [role="slider"]');
    const box = (await page.locator('#t').boundingBox())!;
    const y = box.y + 28;
    await page.mouse.move(box.x + box.width * 0.4, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.55, y, { steps: 5 });
    await page.mouse.move(box.x + box.width * 0.8, y, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await tileCalls(page, 'input_number.set_value')).length, { timeout: 3000 }).toBeGreaterThan(0);
    const last = (await tileCalls(page, 'input_number.set_value')).at(-1)!;
    expect(last.data.value).toBe(Number(await s.getAttribute('aria-valuenow')));
    expect(last.data.value as number).toBeGreaterThan(19.5);
  });

  test.describe('by touch', () => {
    test.use({ hasTouch: true, viewport: { width: 500, height: 800 } });

    async function touch(p: Page, pts: { x: number; y: number; wait?: number }[]) {
      const cdp = await p.context().newCDPSession(p);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0]!.x, y: pts[0]!.y }] });
      for (const s of pts.slice(1)) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: s.x, y: s.y }] });
        if (s.wait) await p.waitForTimeout(s.wait);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }

    test('a vertical swipe over the bar writes nothing and leaves the value', async ({ page }) => {
      await addTile(page, { id: 't', entity: COMFORT, width: 384, config: { size: 'compact', controls: 'slider' } });
      const box = (await page.locator('#t').boundingBox())!;
      const x = box.x + box.width * 0.5;
      await touch(page, [
        { x, y: box.y + 28 },
        { x, y: box.y + 40, wait: 30 },
        { x, y: box.y + 90, wait: 30 },
        { x, y: box.y + 150, wait: 30 },
      ]);
      await page.waitForTimeout(900);
      expect(await tileCalls(page)).toEqual([]);
      await expect(page.locator('#t [role="slider"]')).toHaveAttribute('aria-valuenow', '19.5');
    });

    test('a horizontal touch drag moves the value and writes', async ({ page }) => {
      await addTile(page, { id: 't', entity: COMFORT, width: 384, config: { size: 'compact', controls: 'slider' } });
      const box = (await page.locator('#t').boundingBox())!;
      const y = box.y + 28;
      const x0 = box.x + box.width * 0.4;
      await touch(page, Array.from({ length: 16 }, (_, i) => ({ x: x0 + (box.width * 0.4 * i) / 15, y, wait: 30 })));
      await expect.poll(async () => (await tileCalls(page, 'input_number.set_value')).length, { timeout: 3000 }).toBeGreaterThan(0);
    });
  });
});
