import { expect, test } from 'playwright/test';
import { stubFavicon, watchErrors } from './support/helpers';
import { addTile, ids, openTiles, tileCalls } from './support/tiles';
import { logCalls, randomCode } from './support/secure';

/**
 * Plan 2.16: a right-to-left page (`dir="rtl"` on the document element). The thin bar of the compact slider tile fills from the
 * right edge, a drag towards the left raises the value, the arrow keys follow the reading direction; the alarm keypad keeps its
 * meaning (the key labelled 7 enters 7 whatever the layout does) and the code field and well stay usable.
 */
test.describe('thin bar in RTL', () => {
  test('the page is right to left and the fill grows from the right edge of the bar', async ({ page }) => {
    const errors = await openTiles(page, 'dir=rtl');
    const id = await ids(page);
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', controls: 'slider' }, width: 300 });
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('t')!).direction)).toBe('rtl');
    const geo = await page.locator('#t').evaluate((host) => {
      const b = host.shadowRoot!.querySelector('.lc-slider-bar')!.getBoundingClientRect();
      const f = host.shadowRoot!.querySelector('.lc-slider-fill')!.getBoundingClientRect();
      return { barLeft: b.left, barRight: b.right, fillLeft: f.left, fillRight: f.right, width: b.width };
    });
    // 71 % lit: anchored at the right edge, the left part is empty.
    expect(Math.abs(geo.fillRight - geo.barRight), 'fill ends at the right edge').toBeLessThanOrEqual(2);
    expect(geo.fillLeft - geo.barLeft, 'fill leaves the left part empty').toBeGreaterThan(geo.width * 0.2);
    expect((geo.fillRight - geo.fillLeft) / geo.width).toBeCloseTo(0.71, 1);
    expect(errors).toEqual([]);
  });

  test('a drag to the left raises the value, a drag to the right lowers it; the arrow keys follow the reading direction', async ({ page }) => {
    const errors = await openTiles(page, 'dir=rtl&latency=50');
    const id = await ids(page);
    await addTile(page, { id: 't', entity: id.lamp!, config: { size: 'compact', controls: 'slider' }, width: 300 });
    const slider = page.locator('#t [role="slider"]');
    const box = (await page.locator('#t').boundingBox())!;
    const y = box.y + 28;
    const value = async () => Number(await slider.getAttribute('aria-valuenow'));
    expect(await value()).toBe(71);
    await page.mouse.move(box.x + box.width * 0.5, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5 - 40, y, { steps: 6 });
    const raised = await value();
    await page.mouse.up();
    expect(raised, 'left raises').toBeGreaterThan(71);
    await page.waitForTimeout(500);
    await page.mouse.move(box.x + box.width * 0.5, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5 + 60, y, { steps: 6 });
    const lowered = await value();
    await page.mouse.up();
    expect(lowered, 'right lowers').toBeLessThan(raised);
    await page.waitForTimeout(500);
    await slider.focus();
    const before = await value();
    await page.keyboard.press('ArrowLeft');
    const afterLeft = await value();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const afterRight = await value();
    // Up and Down never swap; Left and Right follow the reading direction (as the media seek bar of 0.4).
    expect(afterLeft).toBeGreaterThan(before);
    expect(afterRight).toBeLessThan(afterLeft);
    await page.keyboard.press('ArrowUp');
    expect(await value()).toBeGreaterThan(afterRight);
    expect((await tileCalls(page, 'light.turn_on')).length).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
});

test.describe('alarm keypad in RTL', () => {
  test('the key labelled with a digit enters that digit: a code typed with the keys is the code typed with the keyboard', async ({ page }) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto('/dev/?alarm=armed_away-keypad&glass=dark&latency=100');
    await page.evaluate(() => (document.documentElement.dir = 'rtl'));
    const card = page.locator('liquid-home-alarm-card').first();
    await expect(card.locator('.lc-keypad')).toBeVisible();
    expect(await card.evaluate((el) => getComputedStyle(el).direction)).toBe('rtl');
    const key = (n: string) => card.locator(`.lc-keypad-key[aria-label="${n}"]`);
    const code = randomCode(4);
    // First send: the fake panel learns this code (keys). Disarmed afterwards.
    for (const d of code) await key(d).click();
    await card.locator('.lc-keypad-key[aria-label="Disarm"]').click();
    await expect.poll(() => logCalls(page, 'alarm_control_panel.alarm_disarm').then((l) => l.length)).toBe(1);
    await expect(card.locator('.lc-keypad')).toHaveCount(0);
    // Arm: the same code by the hardware keyboard must be accepted (a mirrored mapping would send another code and fail).
    await card.locator('button.mode[data-action="armed_home"]').click();
    await expect(card.locator('.lc-keypad')).toBeVisible();
    await card.locator('.lc-keypad-well').click();
    await page.keyboard.type(code);
    await page.keyboard.press('Enter');
    await expect.poll(() => logCalls(page, 'alarm_control_panel.alarm_arm_home').then((l) => l.length)).toBe(1);
    await expect(card.locator('.alert')).toHaveCount(0);
    await expect(card.locator('.lc-keypad'), 'accepted: the keypad closes').toHaveCount(0);
    expect(errors.filter((e) => !/Lit is in dev mode|Invalid alarm code/.test(e))).toEqual([]);
  });

  test('the keys are 56 px round and the well shows the count with Backspace and Escape working as in left to right', async ({ page }) => {
    const errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto('/dev/?alarm=armed_away-keypad&glass=dark');
    await page.evaluate(() => (document.documentElement.dir = 'rtl'));
    const card = page.locator('liquid-home-alarm-card').first();
    await expect(card.locator('.lc-keypad')).toBeVisible();
    const sizes = await card.locator('.lc-keypad-key').evaluateAll((els) => els.map((e) => [Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]));
    expect(new Set(sizes.map((s) => s.join('x')))).toEqual(new Set(['56x56']));
    await card.locator('.lc-keypad-well').click();
    await page.keyboard.type(randomCode(3));
    await expect(card.locator('.lc-keypad-well')).toHaveAttribute('aria-label', 'Digits entered: 3');
    await page.keyboard.press('Backspace');
    await expect(card.locator('.lc-keypad-well')).toHaveAttribute('aria-label', 'Digits entered: 2');
    await page.keyboard.press('Escape');
    await expect(card.locator('.lc-keypad-well')).toHaveAttribute('aria-label', 'Digits entered: 0');
    await page.keyboard.press('Escape');
    await expect(card.locator('.lc-keypad')).toHaveCount(0);
    expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
  });
});

/** Liquid Home 0.7 (plan 2.8): the number slider and the choice list on a right-to-left page. */
test.describe('number and select tiles in RTL', () => {
  test('the number slider fills from the right and ArrowLeft raises, ArrowRight lowers', async ({ page }) => {
    const errors = await openTiles(page, 'dir=rtl');
    await addTile(page, { id: 't', entity: 'input_number.lh_fixture_comfort', width: 300, config: { controls: 'slider' } });
    const slider = page.locator('#t [role="slider"]');
    const geo = await slider.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const f = el.querySelector('.lc-slider-fill')!.getBoundingClientRect();
      return { barRight: b.right, fillRight: f.right };
    });
    expect(Math.abs(geo.fillRight - geo.barRight), 'fill ends at the right edge').toBeLessThanOrEqual(2);
    await slider.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuenow', '20');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuenow', '19');
    expect(errors).toEqual([]);
  });

  test('the choice list keeps the option order top to bottom and stays inside the page', async ({ page }) => {
    const errors = await openTiles(page, 'dir=rtl');
    await addTile(page, { id: 't', entity: 'select.speed', width: 300 });
    await page.locator('#t button.chip').click();
    const rows = page.locator('#t [role="menuitemradio"]');
    await expect(rows).toHaveCount(3);
    expect(await rows.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.value))).toEqual(['light_speed', 'ridiculous_speed', 'ludicrous_speed']);
    const ys = await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    const b = (await page.locator('#t [role="menu"]').boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(-0.5);
    expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize()!.width + 0.5);
    await rows.nth(0).click();
    expect((await tileCalls(page, 'select.select_option')).map((c) => c.data.option)).toEqual(['light_speed']);
    expect(errors).toEqual([]);
  });

  test('the steps keep Decrease first in the DOM, drawn on the reading side', async ({ page }) => {
    const errors = await openTiles(page, 'dir=rtl');
    await addTile(page, { id: 't', entity: 'number.temperature_setting', width: 300 });
    const xs = await page.locator('#t .step').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
    expect(xs[0], 'Decrease (first in the DOM) is to the right of Increase').toBeGreaterThan(xs[1]!);
    expect(errors).toEqual([]);
  });
});
