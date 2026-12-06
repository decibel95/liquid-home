import { expect, test, type Locator, type Page } from 'playwright/test';
import { cutTexts, stubFavicon, watchErrors } from './support/helpers';
import { codeInDom, freshCode, logCalls, logText, randomCode } from './support/secure';

/**
 * Lock card (plan 2.6, GD12, GD13): the open flow ("Really open?" 5 s, "Done" 2 s, a tap outside or a scroll changes nothing)
 * and the code field (the code lives only in the password input and is gone after the send). Built dev harness (/dev/, fake HA
 * that moves a lock through its 2 s window). Codes are random per run and never printed.
 */
let errors: string[];

async function openCell(page: Page, query: string): Promise<Locator> {
  errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto(`/dev/?${query}`);
  const card = page.locator('liquid-home-lock-card').first();
  await expect(card.locator('.body')).toBeVisible();
  await page.waitForTimeout(400);
  return card;
}
const mode = (card: Locator, action: string) => card.locator(`button.mode[data-action="${action}"]`);
const label = (card: Locator, action: string) => mode(card, action).getAttribute('aria-label');

test.afterEach(() => {
  expect(errors.filter((e) => !/Lit is in dev mode/.test(e))).toEqual([]);
});

test.describe('the open flow (GD12, GD13)', () => {
  test('the first tap shows "Really open?" and sends nothing; a tap outside and a scroll change nothing; the second tap sends lock.open once and shows "Done"', async ({ page }) => {
    const card = await openCell(page, 'lock=openable&glass=dark');
    expect(await label(card, 'open')).toBe('Open door');
    await mode(card, 'open').click();
    expect(await label(card, 'open')).toBe('Really open?');
    expect(await logCalls(page, 'lock.open')).toEqual([]);
    // GD13: a tap outside the card and a scroll do nothing.
    await page.mouse.click(4, 4);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(250);
    expect(await label(card, 'open')).toBe('Really open?');
    expect(await logCalls(page, 'lock.open')).toEqual([]);
    await mode(card, 'open').click();
    await expect.poll(() => logCalls(page, 'lock.open').then((l) => l.length)).toBe(1);
    await expect.poll(() => label(card, 'open')).toBe('Done');
    // "Done" is neutral, shows for 2 s, then the button is back to its word (disabled while the lock is open).
    await expect.poll(() => label(card, 'open'), { timeout: 4000 }).toBe('Open door');
    expect(await logCalls(page, 'lock.open')).toHaveLength(1);
  });

  test('"Really open?" goes back to "Open door" after 5 s without a second tap, nothing is sent', async ({ page }) => {
    const card = await openCell(page, 'lock=openable&glass=dark');
    await mode(card, 'open').click();
    expect(await label(card, 'open')).toBe('Really open?');
    await page.waitForTimeout(4200);
    expect(await label(card, 'open'), 'still asking at 4.2 s').toBe('Really open?');
    await expect.poll(() => label(card, 'open'), { timeout: 2500 }).toBe('Open door');
    expect(await logCalls(page, 'lock.open')).toEqual([]);
  });

  test('the flow state survives a disconnect and re-connect (F4, GD13); only the 5 s timer takes it back', async ({ page }) => {
    const card = await openCell(page, 'lock=openable&glass=dark');
    await mode(card, 'open').click();
    expect(await label(card, 'open')).toBe('Really open?');
    await card.evaluate((el) => {
      const parent = el.parentElement!;
      el.remove();
      parent.append(el);
    });
    await page.waitForTimeout(300);
    expect(await label(card, 'open')).toBe('Really open?');
    await expect.poll(() => label(card, 'open'), { timeout: 7000 }).toBe('Open door');
  });

  test('a width sweep logs no ResizeObserver loop error', async ({ page }) => {
    const loop: string[] = [];
    await page.addInitScript(() => window.addEventListener('error', (e) => ((window as unknown as { __ro: string[] }).__ro ??= []).push(e.message)));
    const card = await openCell(page, 'lock=openable&glass=dark&lang=fr');
    for (let w = 140; w <= 260; w += 6) {
      await card.evaluate((el, width) => {
        el.style.width = `${width}px`;
        el.style.minWidth = `${width}px`;
        el.style.maxWidth = `${width}px`;
      }, w);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(300);
    loop.push(...((await page.evaluate(() => (window as unknown as { __ro?: string[] }).__ro ?? [])) as string[]));
    expect(loop.filter((m) => /ResizeObserver/.test(m))).toEqual([]);
  });

  test('a failed lock.open shows the "Command failed" strip and no "Done"', async ({ page }) => {
    const card = await openCell(page, 'lock=openable&glass=dark&fail=1');
    await mode(card, 'open').click();
    await mode(card, 'open').click();
    await expect(card.locator('.alert[role="alert"]')).toHaveText(/Command failed/);
    expect(await label(card, 'open')).not.toBe('Done');
    errors = errors.filter((e) => !/service call failed|fake failure/.test(e));
  });

  test('the live region announces the flow word, the button keeps a label when disabled', async ({ page }) => {
    const card = await openCell(page, 'lock=openable&glass=dark');
    await mode(card, 'open').click();
    await expect(card.locator('.body > .sr[aria-live="polite"]')).toHaveText('Really open?');
    await mode(card, 'open').click();
    await expect(card.locator('.body > .sr[aria-live="polite"]')).toHaveText('Done');
    // A moving lock disables the buttons; their label stays.
    await expect(mode(card, 'lock')).toBeDisabled();
    expect(await label(card, 'lock')).toBe('Lock');
  });

  test('no Open door button on a lock without the open feature', async ({ page }) => {
    const card = await openCell(page, 'lock=locked&glass=dark');
    await expect(mode(card, 'open')).toHaveCount(0);
  });
});

test.describe('the code field', () => {
  test('a password field with the one-time-code hint; the button waits for a full match of code_format and is disabled until then', async ({ page }) => {
    const card = await openCell(page, 'lock=code&glass=dark');
    const field = card.locator('input.fin');
    await expect(field).toHaveAttribute('type', 'password');
    await expect(field).toHaveAttribute('autocomplete', 'one-time-code');
    await expect(field).toHaveAttribute('aria-label', 'Code');
    await expect(mode(card, 'unlock')).toBeDisabled();
    const code = randomCode(4);
    await field.fill(code.slice(0, 3));
    await expect(mode(card, 'unlock'), 'three digits do not match ^\\d{4}$').toBeDisabled();
    await field.fill(code);
    await expect(mode(card, 'unlock')).toBeEnabled();
  });

  test('after the send the field is empty and no digit sequence of the code is in the DOM, the log or any attribute', async ({ page }) => {
    const card = await openCell(page, 'lock=code&glass=dark');
    const field = card.locator('input.fin');
    const code = await freshCode(page, 4);
    await field.fill(code);
    expect(await codeInDom(page, code), 'the typed code lives in the input value only: that is the one allowed place').toBe(true);
    await mode(card, 'unlock').click();
    await expect.poll(() => logCalls(page, 'lock.unlock').then((l) => l.length)).toBe(1);
    expect(await field.inputValue()).toBe('');
    expect(await codeInDom(page, code), 'the code is nowhere in the DOM after the send').toBe(false);
    expect((await logText(page)).includes(code), 'the harness log masks the code').toBe(false);
    expect((await logCalls(page, 'lock.unlock'))[0]).toContain('"code":"****"');
    // Another run of the same flow with a different code leaves nothing of the first one either.
    const second = await freshCode(page, 4, code);
    await expect.poll(() => mode(card, 'lock').isVisible()).toBe(true);
    await field.fill(second);
    expect(await codeInDom(page, code)).toBe(false);
  });

  test('a typed code is dropped when the card is disconnected and connected again', async ({ page }) => {
    const card = await openCell(page, 'lock=code&glass=dark');
    const field = card.locator('input.fin');
    const code = await freshCode(page, 4);
    await field.fill(code);
    await card.evaluate((el) => {
      const parent = el.parentElement!;
      el.remove();
      parent.append(el);
    });
    await page.waitForTimeout(300);
    expect(await codeInDom(page, code), 'a disconnected card drops the typed code').toBe(false);
  });
});

/**
 * FX-H1 B3/F2: the lock card at the real minimum widths (148 to 168 px: 6 of 12 columns on a 320 to 360 px phone). When the
 * side-by-side row would cut a word the buttons stack one per row, and the name and the updated line then take the full width of
 * the body (threshold: the name box is as wide as the body, within 1 px; it used to collapse to 12 px). Cards whose row fits keep
 * the DV-7 header floor of 6ch (about 45 px).
 */
test.describe('buttons and header at the minimum widths (B3/F2)', () => {
  for (const lang of ['fr', 'es', 'en', 'de', 'nl', 'it']) {
    test(`no cut button word at 148, 156 and 168 px in ${lang}; the header name is readable`, async ({ page }) => {
      for (const [key, confirm] of [['jammed', false], ['openable', false], ['openable', true]] as const) {
        const card = await openCell(page, `lock=${key}&glass=dark&lang=${lang}`);
        for (const w of [148, 156, 168]) {
          await card.evaluate((el, width) => {
            el.style.width = `${width}px`;
            el.style.minWidth = `${width}px`;
            el.style.maxWidth = `${width}px`;
          }, w);
          if (confirm) await mode(card, 'open').click();
          await page.waitForTimeout(300);
          const cut = await card.locator('.modes .mode span').evaluateAll(cutTexts);
          expect(cut, `${lang} ${key}${confirm ? ' confirm' : ''} at ${w} px`).toEqual([]);
          const name = await card.locator('header h2').evaluate((e) => e.getBoundingClientRect().width);
          const body = await card.locator('.body').evaluate((e) => e.getBoundingClientRect().width);
          const stacked = await card.locator('.modes').evaluate((e) => e.classList.contains('stack'));
          expect(name, `${lang} header name at ${w} px`).toBeGreaterThanOrEqual(stacked ? body - 1 : 45);
        }
      }
    });
  }
});

test.describe('the state word line height (P5-TOK-11)', () => {
  /** font-size and line-height of the readout word as the browser computes them (px), with its text and step class. */
  const word = (card: Locator) =>
    card.locator('.big').evaluate((e) => {
      const cs = getComputedStyle(e);
      return { text: e.textContent?.trim() ?? '', small: e.classList.contains('s'), size: parseFloat(cs.fontSize), line: parseFloat(cs.lineHeight) };
    });

  test('the Unlocking word computes a line height of 1.15 times its font size', async ({ page }) => {
    const card = await openCell(page, 'lock=unlocking&glass=dark');
    const w = await word(card);
    expect(w.text).toBe('Unlocking');
    expect(w.small).toBe(false);
    expect(w.size).toBeGreaterThan(24);
    expect(w.line / w.size).toBeCloseTo(1.15, 2);
  });

  test('the same on light glass', async ({ page }) => {
    const card = await openCell(page, 'lock=unlocking&glass=light');
    const w = await word(card);
    expect(w.line / w.size).toBeCloseTo(1.15, 2);
  });
});
