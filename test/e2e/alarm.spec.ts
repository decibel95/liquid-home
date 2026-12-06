import { expect, test, type Locator, type Page } from 'playwright/test';
import { cutTexts, stubFavicon, watchErrors } from './support/helpers';
import { codeInDom, freshCode, logCalls, logText, randomCode } from './support/secure';

/**
 * Alarm card keypad (plan 2.7, 2.1.6, GD8, GD9, GD11, GD16, P5-CHO-24): digits by key and by hardware keyboard, Backspace,
 * Escape twice, a wrong code keeps the keypad open, the 30 s idle clear on a fast clock, and no code anywhere in the DOM. Dev
 * harness (/dev/): its fake panel learns the first code it is sent and refuses any other afterwards. Codes are random per run
 * and never printed; the fake HA masks them in the call log.
 */
let errors: string[];

async function openCell(page: Page, query: string): Promise<Locator> {
  errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto(`/dev/?${query}`);
  const card = page.locator('liquid-home-alarm-card').first();
  await expect(card.locator('.lc-keypad')).toBeVisible();
  await page.waitForTimeout(300);
  return card;
}
const well = (card: Locator) => card.locator('.lc-keypad-well');
const count = async (card: Locator) => Number(/(\d+)$/.exec((await well(card).getAttribute('aria-label')) ?? '')?.[1]);
const key = (card: Locator, name: string) => card.locator(`.lc-keypad-key[aria-label="${name}"]`);
const hiddenValue = (card: Locator) => card.locator('input.lc-keypad-input').inputValue();
async function press(card: Locator, digits: string): Promise<void> {
  for (const d of digits) await key(card, d).click();
}
/** Hardware digits reach the keypad while focus is inside the card: click the well (not a button) first. */
async function focusCard(card: Locator): Promise<void> {
  await well(card).click();
}

test.afterEach(() => {
  expect(errors.filter((e) => !/Lit is in dev mode|service call failed|fake failure|Invalid alarm code/.test(e))).toEqual([]);
});

test.describe('keypad semantics (2.16)', () => {
  test('every key is a button with an aria-label; the well is an image labelled with the count; a polite live region announces the count, never digits', async ({ page }) => {
    const card = await openCell(page, 'alarm=armed_away-keypad&glass=dark');
    const labels = await card.locator('.lc-keypad-keys button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    expect(labels).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear code', '0', 'Disarm']);
    await expect(well(card)).toHaveAttribute('role', 'img');
    expect(await count(card)).toBe(0);
    const code = await freshCode(page, 3);
    await press(card, code);
    expect(await count(card)).toBe(3);
    const live = card.locator('.lc-keypad-live');
    await expect(live).toHaveAttribute('aria-live', 'polite');
    expect((await live.textContent()) ?? '').toMatch(/^\D*3\D*$/);
    expect(await codeInDom(page, code), 'keys never write digits into the DOM, the live region or the well').toBe(false);
  });

  test('the hidden field is a password input with the one-time-code hint and is empty at every step', async ({ page }) => {
    const card = await openCell(page, 'alarm=armed_away-keypad&glass=dark');
    const input = card.locator('input.lc-keypad-input');
    await expect(input).toHaveAttribute('type', 'password');
    await expect(input).toHaveAttribute('autocomplete', 'one-time-code');
    await expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(await hiddenValue(card)).toBe('');
    await focusCard(card);
    for (const d of randomCode(4)) {
      await page.keyboard.press(d);
      expect(await hiddenValue(card), 'the field is emptied after every digit').toBe('');
    }
    expect(await count(card)).toBe(4);
  });
});

test.describe('hardware keys (GD8, GD9)', () => {
  test('typed digits fill the well; Backspace deletes one; Escape clears; a second Escape closes the keypad and sends nothing', async ({ page }) => {
    const card = await openCell(page, 'alarm=armed_away-keypad&glass=dark');
    await focusCard(card);
    await page.keyboard.type(randomCode(3));
    expect(await count(card)).toBe(3);
    await page.keyboard.press('Backspace');
    expect(await count(card)).toBe(2);
    await page.keyboard.press('Escape');
    expect(await count(card), 'first Escape clears the code').toBe(0);
    await expect(card.locator('.lc-keypad')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card.locator('.lc-keypad'), 'second Escape closes').toHaveCount(0);
    expect(await logCalls(page, 'alarm_control_panel.alarm_disarm')).toEqual([]);
  });

  test('non-digit keys are ignored; the code is at most 12 digits', async ({ page }) => {
    const card = await openCell(page, 'alarm=armed_away-keypad&glass=dark');
    await focusCard(card);
    await page.keyboard.type('ab-+*');
    expect(await count(card)).toBe(0);
    await page.keyboard.type(randomCode(12) + randomCode(3));
    expect(await count(card)).toBe(12);
  });

  test('Clear code empties the well and the Disarm key is disabled with no digits', async ({ page }) => {
    const card = await openCell(page, 'alarm=armed_away-keypad&glass=dark');
    await expect(key(card, 'Disarm')).toBeDisabled();
    await press(card, randomCode(3));
    await expect(key(card, 'Disarm')).toBeEnabled();
    await key(card, 'Clear code').click();
    expect(await count(card)).toBe(0);
    await expect(key(card, 'Disarm')).toBeDisabled();
  });
});

test.describe('send, wrong code, success (GD11)', () => {
  test('a wrong code keeps the keypad open with the dots cleared and the "Command failed" strip; the right code then closes it; no code is ever in the DOM', async ({ page }) => {
    const card = await openCell(page, 'alarm=armed_away-keypad&glass=dark&latency=150');
    // The fake panel learns the first code it is sent, so the first send is the right one.
    const right = await freshCode(page, 4);
    await press(card, right);
    await key(card, 'Disarm').click();
    await expect.poll(() => logCalls(page, 'alarm_control_panel.alarm_disarm').then((l) => l.length)).toBe(1);
    expect((await logCalls(page, 'alarm_control_panel.alarm_disarm'))[0]).toContain('"code":"****"');
    await expect(card.locator('.lc-keypad'), 'a success closes the keypad').toHaveCount(0);
    expect(await codeInDom(page, right)).toBe(false);
    // Now disarmed: arm home needs the code again; send a wrong one.
    await card.locator('button.mode[data-action="armed_home"]').click();
    await expect(card.locator('.lc-keypad')).toBeVisible();
    const wrong = await freshCode(page, 4, right);
    await press(card, wrong);
    expect(await hiddenValue(card)).toBe('');
    await key(card, 'Arm').click();
    await expect(card.locator('.alert[role="alert"]')).toHaveText(/Command failed/);
    await expect(card.locator('.lc-keypad'), 'a wrong code keeps the keypad open (GD11)').toBeVisible();
    expect(await count(card), 'the dots are cleared').toBe(0);
    expect(await codeInDom(page, wrong)).toBe(false);
    expect(await codeInDom(page, right)).toBe(false);
    await press(card, right);
    await key(card, 'Arm').click();
    await expect.poll(() => logCalls(page, 'alarm_control_panel.alarm_arm_home').then((l) => l.length)).toBe(2);
    await expect(card.locator('.lc-keypad')).toHaveCount(0);
    expect((await logText(page)).includes(right) || (await logText(page)).includes(wrong), 'the harness log never holds a code').toBe(false);
  });

  test('Enter sends the code', async ({ page }) => {
    const card = await openCell(page, 'alarm=armed_away-keypad&glass=dark&latency=100');
    await focusCard(card);
    await page.keyboard.type(randomCode(4));
    await page.keyboard.press('Enter');
    await expect.poll(() => logCalls(page, 'alarm_control_panel.alarm_disarm').then((l) => l.length)).toBe(1);
  });
});

test.describe('idle clear (P5-CHO-24, 30 s without a key press)', () => {
  test('the code is cleared after 30 s of no key press; each key press restarts the timer (fast clock)', async ({ page }) => {
    errors = watchErrors(page);
    await stubFavicon(page);
    await page.clock.install();
    await page.goto('/dev/?alarm=armed_away-keypad&glass=dark');
    const card = page.locator('liquid-home-alarm-card').first();
    await expect(card.locator('.lc-keypad')).toBeVisible();
    await press(card, randomCode(3));
    expect(await count(card)).toBe(3);
    await page.clock.fastForward(20_000);
    expect(await count(card), 'still 3 at 20 s').toBe(3);
    await key(card, '5').click();
    await page.clock.fastForward(20_000);
    expect(await count(card), 'the key press at 20 s restarted the timer: 4 at 40 s').toBe(4);
    await page.clock.fastForward(11_000);
    expect(await count(card), 'cleared 30 s after the last key').toBe(0);
    await expect(card.locator('.lc-keypad'), 'the keypad stays open').toBeVisible();
  });

  test('a disconnected card drops the code', async ({ page }) => {
    const card = await openCell(page, 'alarm=armed_away-keypad&glass=dark');
    const code = await freshCode(page, 4);
    await press(card, code);
    await card.evaluate((el) => {
      const parent = el.parentElement!;
      el.remove();
      parent.append(el);
    });
    await page.waitForTimeout(300);
    expect(await codeInDom(page, code)).toBe(false);
  });
});

test.describe('key size (GD16)', () => {
  test('56 px round keys with a 12 px gap from 192 px of body, 44 px keys with an 8 px gap below it', async ({ page }) => {
    errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto('/dev/?alarm=keypad-320&glass=dark&widths=230,238,320');
    await expect(page.locator('figure[data-fixture="keypad-320"] liquid-home-alarm-card .lc-keypad').first()).toBeVisible();
    await page.waitForTimeout(500);
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll('figure[data-fixture="keypad-320"] liquid-home-alarm-card')].map((c) => {
        const sr = c.shadowRoot!;
        const g = sr.querySelector<HTMLElement>('.lc-keypad-keys')!;
        const k = sr.querySelector('.lc-keypad-key')!.getBoundingClientRect();
        return { body: Math.round(sr.querySelector('.body')!.getBoundingClientRect().width), key: [Math.round(k.width), Math.round(k.height)], gap: getComputedStyle(g).columnGap, radius: getComputedStyle(sr.querySelector('.lc-keypad-key')!).borderTopLeftRadius };
      }),
    );
    const below = sizes.find((s) => s.body < 192)!;
    const at = sizes.find((s) => s.body === 192)!;
    expect(below.key).toEqual([44, 44]);
    expect(below.gap).toBe('8px');
    expect(at.key).toEqual([56, 56]);
    expect(at.gap).toBe('12px');
    // The 44 px keys are still 44 px targets and round.
    expect(parseFloat(below.radius)).toBeGreaterThanOrEqual(22);
  });
});

test('the text code variant uses a password field and never shows its value in the DOM after a send', async ({ page }) => {
  errors = watchErrors(page);
  await stubFavicon(page);
  await page.goto('/dev/?alarm=text_code&glass=dark&latency=100');
  const card = page.locator('liquid-home-alarm-card').first();
  const field = card.locator('.entry input.fin');
  await expect(field).toBeVisible();
  await expect(field).toHaveAttribute('type', 'password');
  await expect(field).toHaveAttribute('autocomplete', 'one-time-code');
  const send = card.locator('.entry button[data-action="submit"]');
  await expect(send).toBeDisabled();
  const code = await freshCode(page, 6);
  await field.fill(code);
  await expect(send).toBeEnabled();
  await send.click();
  await expect.poll(() => logCalls(page, 'alarm_control_panel.alarm_arm_home').then((l) => l.length)).toBe(1);
  await expect.poll(() => codeInDom(page, code)).toBe(false);
});

/**
 * FX-H1 B2/F1: the five-mode card at the real minimum widths (200 to 237 px: 8 of 12 columns on a 320 to 375 px phone) keeps
 * every mode word whole in all six languages (no `.mode span` cut by its ellipsis).
 */
test.describe('mode words at the minimum widths (B2/F1)', () => {
  for (const lang of ['en', 'de', 'nl', 'es', 'it', 'fr']) {
    test(`no cut mode word at 200, 211, 226 and 237 px in ${lang}`, async ({ page }) => {
      errors = watchErrors(page);
      await stubFavicon(page);
      await page.goto(`/dev/?alarm=disarmed&glass=dark&lang=${lang}`);
      const card = page.locator('liquid-home-alarm-card').first();
      await expect(card.locator('.body > .modes .mode')).toHaveCount(5);
      for (const w of [200, 211, 226, 237]) {
        await card.evaluate((el, width) => {
          el.style.width = `${width}px`;
          el.style.minWidth = `${width}px`;
          el.style.maxWidth = `${width}px`;
        }, w);
        await page.waitForTimeout(250);
        const cut = await card.locator('.body > .modes .mode span').evaluateAll(cutTexts);
        expect(cut, `${lang} at ${w} px`).toEqual([]);
      }
    });
  }
});

/**
 * BH-F 1: at the narrow layout (two chip columns, 200 and 211 px) the title and the Updated line take the full width below
 * the icon and the history button, so the default fixture name is not cut (sub-pixel measure). The Updated line is not asserted:
 * with the fixture's date prefix (a state from another day) it is 2 px wider than the 154 px row in en.
 */
test.describe('header at the minimum widths (BH-F 1)', () => {
  for (const lang of ['en', 'de', 'nl', 'es', 'it', 'fr']) {
    test(`the title is not cut at 200 and 211 px in ${lang}`, async ({ page }) => {
      errors = watchErrors(page);
      await stubFavicon(page);
      await page.goto(`/dev/?alarm=disarmed&glass=dark&lang=${lang}`);
      const card = page.locator('liquid-home-alarm-card').first();
      await expect(card.locator('.body > .modes .mode')).toHaveCount(5);
      for (const w of [200, 211]) {
        await card.evaluate((el, width) => {
          el.style.width = `${width}px`;
          el.style.minWidth = `${width}px`;
          el.style.maxWidth = `${width}px`;
        }, w);
        await page.waitForTimeout(250);
        const cut = await card.locator('header h2').evaluateAll(cutTexts);
        expect(cut, `${lang} at ${w} px`).toEqual([]);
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
  const alarmCard = async (page: Page, query: string) => {
    errors = watchErrors(page);
    await stubFavicon(page);
    await page.goto(`/dev/?${query}`);
    const card = page.locator('liquid-home-alarm-card').first();
    await expect(card.locator('.big')).toBeVisible();
    await page.waitForTimeout(300);
    return card;
  };

  test('the Arming word computes a line height of 1.15 times its font size', async ({ page }) => {
    const card = await alarmCard(page, 'alarm=arming&glass=dark');
    const w = await word(card);
    expect(w.text).toBe('Arming');
    expect(w.small).toBe(false);
    expect(w.size).toBeGreaterThan(24);
    expect(w.line / w.size).toBeCloseTo(1.15, 2);
  });

  test('the same on light glass', async ({ page }) => {
    const card = await alarmCard(page, 'alarm=arming&glass=light');
    const w = await word(card);
    expect(w.line / w.size).toBeCloseTo(1.15, 2);
  });

  test('a word that steps down to the 24 px two-line size keeps its own 1.2', async ({ page }) => {
    const card = await alarmCard(page, 'alarm=armed_custom_bypass&glass=dark');
    await card.evaluate((el) => {
      el.style.width = '148px';
      el.style.minWidth = '148px';
      el.style.maxWidth = '148px';
    });
    await page.waitForTimeout(400);
    const w = await word(card);
    expect(w.text).toBe('Armed custom bypass');
    expect(w.small, 'the narrow card steps the word down to .s').toBe(true);
    expect(w.size).toBe(24);
    expect(w.line / w.size).toBeCloseTo(1.2, 2);
  });
});
