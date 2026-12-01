import { expect, test, type Locator, type Page } from 'playwright/test';
import { focusedElement } from './support/helpers';
import { api, card, mountDevice, openSensors, report } from './support/sensors';

/**
 * The device card in Chromium (plan 2.7, 2.13; GD10 to GD13, P4-CHO-22 to 30): the built bundle on
 * test/e2e/pages/sensors.html with the Multisensor fixture (child device Socket, 26 entities, a hidden raw value, an event
 * and a notify entity that are never shown). Fold, the sessionStorage memory, inert, row taps, the child panel and the
 * battery pill at 353 px.
 */
const D = 'd1';
const KEY = (section: string) => `liquid-home:fold:multisensor:${section}`;

const head = (page: Page, section: 'config' | 'diagnostic'): Locator => card(page, D).locator(`button.shead[aria-controls="fold-${section}"]`);
const rows = (page: Page, scope = ''): Locator => card(page, D).locator(`${scope} button.mitem`);
const names = (loc: Locator) => loc.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));

async function open(page: Page, width = 400, query = ''): Promise<string[]> {
  const errors = await openSensors(page, query);
  await mountDevice(page, { device: 'multisensor', width, id: D });
  await expect(card(page, D).locator('header h2')).toHaveText('Multisensor');
  return errors;
}

test.describe('sections and rows', () => {
  test('Controls and Sensors are plain heads, Configuration and Diagnostic are fold buttons with their count, collapsed by default', async ({ page }) => {
    const errors = await open(page);
    await expect(card(page, D).locator('.mpanel[role="group"]')).toHaveCount(5);
    expect(await card(page, D).locator('.mpanel').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual(['Controls', 'Sensors', 'Configuration', 'Diagnostic', 'Socket']);
    await expect(card(page, D).locator('span.mhead')).toHaveText(['Controls', 'Sensors', 'Socket']);
    await expect(head(page, 'config')).toHaveAttribute('aria-label', 'Configuration, 4');
    await expect(head(page, 'config')).toHaveAttribute('aria-expanded', 'false');
    await expect(head(page, 'diagnostic')).toHaveAttribute('aria-label', 'Diagnostic, 4');
    await expect(head(page, 'diagnostic')).toHaveAttribute('aria-expanded', 'false');
    expect(errors).toEqual([]);
  });

  test('every row is a button whose accessible name holds the name and the value, in the section order; the battery is the pill, not a row', async ({ page }) => {
    await open(page);
    expect(await names(rows(page, '.mpanel[aria-label="Controls"]'))).toEqual(['Child lock, Off', 'Indicator LED, On', 'Light, On']);
    const sensors = await names(rows(page, '.mpanel[aria-label="Sensors"]'));
    expect(sensors.slice(0, 3)).toEqual(['Temperature, 21.4 °C', 'Humidity, 48%', 'Pressure, 1013 hPa']);
    expect(sensors).toHaveLength(11);
    const all = await names(rows(page));
    expect(all.some((n) => n?.startsWith('Battery,')), 'no Battery row').toBe(false);
    expect(all.some((n) => n?.startsWith('Raw value')), 'hidden entity is not shown').toBe(false);
    expect(all.some((n) => /^(Button|Display)/.test(n ?? '')), 'event and notify entities are not shown').toBe(false);
    await expect(card(page, D).locator('button.battery')).toHaveAttribute('aria-label', 'Battery 87%');
  });

  test('measurement sensors draw a 64 x 24 row sparkline that is not focusable; a closed section draws and acquires none', async ({ page }) => {
    await open(page);
    const boxes = await card(page, D).locator('.lc-spark-row').evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { w: r.width, h: r.height, role: e.getAttribute('role'), tabindex: e.getAttribute('tabindex'), hair: e.querySelector('.lc-spark-hair') !== null };
      }),
    );
    expect(boxes).toHaveLength(7);
    for (const b of boxes) expect(b).toEqual({ w: 64, h: 24, role: 'img', tabindex: null, hair: false });
    await expect.poll(async () => (await report(page)).open.length).toBe(7);
    // Energy is a total sensor: no row sparkline.
    await expect(card(page, D).locator('[data-entity="sensor.multisensor_energy"] .lc-spark-row')).toHaveCount(0);
  });
});

test.describe('fold (GD11, GD12)', () => {
  test('a fold head opens and closes its section at once; collapsed rows are removed and the fold is inert', async ({ page }) => {
    const errors = await open(page);
    const group = card(page, D).locator('#fold-config');
    await expect(group).toHaveAttribute('inert', '');
    await expect(rows(page, '#fold-config')).toHaveCount(0);
    // Instant (GD12): the rows have their height in the same task as the click, no transition runs.
    const instant = await card(page, D).evaluate(async (host) => {
      const root = host.shadowRoot!;
      const btn = root.querySelector<HTMLButtonElement>('button.shead[aria-controls="fold-config"]')!;
      const fold = root.querySelector<HTMLElement>('#fold-config')!;
      btn.click();
      await (host as unknown as { updateComplete: Promise<unknown> }).updateComplete;
      return { height: fold.getBoundingClientRect().height, animations: fold.getAnimations({ subtree: true }).length, duration: getComputedStyle(fold).transitionDuration, rows: fold.querySelectorAll('button.mitem').length };
    });
    expect(instant.rows).toBe(4);
    expect(instant.height).toBeGreaterThanOrEqual(4 * 44);
    expect(instant.animations).toBe(0);
    expect(['0s', '']).toContain(instant.duration);
    await expect(head(page, 'config')).toHaveAttribute('aria-expanded', 'true');
    expect(await group.getAttribute('inert')).toBeNull();
    await expect(rows(page, '#fold-config')).toHaveCount(4);
    expect(await names(rows(page, '#fold-config'))).toEqual(['Humidity offset, 0%', 'Reporting interval, 10 min', 'Sensitivity, medium', 'Temperature offset, 0.5 °C']);
    await head(page, 'config').click();
    await expect(head(page, 'config')).toHaveAttribute('aria-expanded', 'false');
    await expect(group).toHaveAttribute('inert', '');
    await expect(rows(page, '#fold-config')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Diagnostic opens on its own: 4 rows and 2 more row sparklines (signal strength and link quality), the battery stays the pill', async ({ page }) => {
    await open(page);
    await head(page, 'diagnostic').click();
    expect(await names(rows(page, '#fold-diagnostic'))).toEqual(['Firmware, Up-to-date', 'Last seen, 14:02', 'Link quality, 180 lqi', 'Signal strength, -62 dBm']);
    await expect(card(page, D).locator('.lc-spark-row')).toHaveCount(9);
    await expect.poll(async () => (await report(page)).open.length).toBe(9);
  });

  test('closing a section lets its row streams go (they stay for the 5 s grace, then close)', async ({ page }) => {
    await open(page);
    await head(page, 'diagnostic').click();
    await expect.poll(async () => (await report(page)).open.length).toBe(9);
    await head(page, 'diagnostic').click();
    await expect(card(page, D).locator('.lc-spark-row')).toHaveCount(7);
    await expect.poll(async () => (await report(page)).open.length, { timeout: 9000 }).toBe(7);
  });

  test('the open state is remembered per section in sessionStorage and survives a reload of the same tab', async ({ page }) => {
    await open(page);
    await head(page, 'config').click();
    expect(await page.evaluate((k) => sessionStorage.getItem(k), KEY('config'))).toBe('1');
    expect(await page.evaluate((k) => sessionStorage.getItem(k), KEY('diagnostic'))).toBeNull();
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __s: { ready: boolean } }).__s.ready);
    await mountDevice(page, { device: 'multisensor', width: 400, id: D });
    await expect(head(page, 'config')).toHaveAttribute('aria-expanded', 'true');
    await expect(head(page, 'diagnostic')).toHaveAttribute('aria-expanded', 'false');
    await head(page, 'config').click();
    expect(await page.evaluate((k) => sessionStorage.getItem(k), KEY('config'))).toBe('0');
  });

  test('a new tab (new session) starts collapsed again', async ({ browser }) => {
    const first = await browser.newContext();
    const a = await first.newPage();
    await open(a);
    await head(a, 'config').click();
    expect(await a.evaluate((k) => sessionStorage.getItem(k), KEY('config'))).toBe('1');
    const second = await browser.newContext();
    const b = await second.newPage();
    await open(b);
    await expect(head(b, 'config')).toHaveAttribute('aria-expanded', 'false');
    await first.close();
    await second.close();
  });

  test('blocked storage (a private window): the card still folds and unfolds and raises no error', async ({ page }) => {
    await page.addInitScript(() => {
      const deny = () => {
        throw new DOMException('denied', 'SecurityError');
      };
      Storage.prototype.getItem = deny;
      Storage.prototype.setItem = deny;
    });
    const errors = await open(page);
    await head(page, 'config').click();
    await expect(head(page, 'config')).toHaveAttribute('aria-expanded', 'true');
    await expect(rows(page, '#fold-config')).toHaveCount(4);
    await head(page, 'config').click();
    await expect(head(page, 'config')).toHaveAttribute('aria-expanded', 'false');
    expect(errors).toEqual([]);
  });
});

test.describe('inert (collapsed content is out of the tab order)', () => {
  test('Tab from the Configuration head goes straight to the Diagnostic head; once open it enters the rows', async ({ page }) => {
    await open(page);
    await head(page, 'config').focus();
    await page.keyboard.press('Tab');
    expect((await focusedElement(page))?.label).toBe('Diagnostic, 4');
    await head(page, 'config').focus();
    await page.keyboard.press('Enter');
    await expect(head(page, 'config')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    expect((await focusedElement(page))?.label).toBe('Humidity offset, 0%');
  });

  test('a collapsed fold has no focusable descendant', async ({ page }) => {
    await open(page);
    const focusable = await card(page, D).locator('#fold-diagnostic').evaluate((el) => el.querySelectorAll('button, [tabindex]').length);
    expect(focusable).toBe(0);
  });
});

test.describe('row taps (P4-CHO-26, D-10)', () => {
  const sheet = (page: Page) => page.locator('liquid-home-sheet');

  test('a sensor row opens the Liquid sheet with the sensor card, History and Close', async ({ page }) => {
    const errors = await open(page);
    await card(page, D).locator('button.mitem[data-entity="sensor.multisensor_temperature"]').click();
    await expect(sheet(page).locator('liquid-home-sensor-card')).toBeVisible();
    await expect(sheet(page).locator('liquid-home-sensor-card h2')).toHaveText('Multisensor Temperature');
    await expect(sheet(page).locator('button.history')).toBeVisible();
    await expect(sheet(page).getByRole('button', { name: /close/i }).first()).toBeVisible();
    expect(await api(page, (s) => s.moreInfo)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a binary sensor row and the battery pill open the sheet with the sensor card too', async ({ page }) => {
    await open(page);
    await card(page, D).locator('button.mitem[data-entity="binary_sensor.multisensor_motion"]').click();
    await expect(sheet(page).locator('liquid-home-sensor-card')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect.poll(() => sheet(page).evaluate((el) => (el as HTMLElement & { isOpen: boolean }).isOpen)).toBe(false);
    await card(page, D).locator('button.battery').click();
    await expect(sheet(page).locator('liquid-home-sensor-card h2')).toHaveText('Multisensor Battery');
  });

  for (const [what, entity, section] of [
    ['a switch', 'switch.multisensor_indicator_led', undefined],
    ['a number', 'number.multisensor_temperature_offset', 'config'],
    ['a select', 'select.multisensor_sensitivity', 'config'],
    ['an update', 'update.multisensor_firmware', 'diagnostic'],
  ] as const) {
    test(`${what} row opens HA more-info and toggles nothing`, async ({ page }) => {
      await open(page);
      if (section) await head(page, section).click();
      await card(page, D).locator(`button.mitem[data-entity="${entity}"]`).click();
      await expect.poll(() => api(page, (s) => s.moreInfo)).toEqual([entity]);
      expect(await api(page, (s) => s.calls), 'no service call, nothing toggles inline').toEqual([]);
      await expect(sheet(page)).toHaveCount(0);
    });
  }
});

test.describe('child device panel (P4-CHO-29)', () => {
  test('the Socket child has its own panel after the sections, with its row; the Remote (via_device_id) has none', async ({ page }) => {
    await open(page);
    const panel = card(page, D).locator('.mpanel.child');
    await expect(panel).toHaveCount(1);
    await expect(panel).toHaveAttribute('aria-label', 'Socket');
    await expect(panel.locator('.mhead')).toHaveText('Socket');
    expect(await names(panel.locator('button.mitem'))).toEqual(['Socket, On']);
    const labels = await card(page, D).locator('.mpanel').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    expect(labels.at(-1), 'the child panel is last').toBe('Socket');
    expect(labels).not.toContain('Remote');
  });

  test('a child row opens more-info', async ({ page }) => {
    await open(page);
    await card(page, D).locator('.mpanel.child button.mitem').click();
    await expect.poll(() => api(page, (s) => s.moreInfo)).toEqual(['switch.socket_switch']);
  });
});

test.describe('battery pill (P4-TOK-8)', () => {
  const pill = (page: Page) => card(page, D).locator('button.battery');
  const subline = (page: Page) => card(page, D).locator('header .sub');

  test('at 400 px a 44 px high pill shows the value; the subline is the area', async ({ page }) => {
    await open(page, 400);
    await expect(pill(page)).toHaveClass(/pill/);
    await expect(pill(page)).toHaveText('87%');
    expect(await pill(page).evaluate((e) => Math.round(e.getBoundingClientRect().height))).toBe(44);
    await expect(subline(page)).toHaveText('Kitchen');
  });

  test('at 353 px it is still the pill; at 352 px it is a 44 px round icon button and the value moves into the subline', async ({ page }) => {
    await open(page, 353);
    await expect(pill(page)).toHaveClass(/pill/);
    await expect(pill(page)).toHaveText('87%');
    await expect(subline(page)).toHaveText('Kitchen');
    await card(page, D).evaluate((el) => ((el as HTMLElement).style.width = '352px'));
    await expect(pill(page)).toHaveClass(/power/);
    await expect(pill(page)).not.toHaveClass(/pill/);
    await expect(pill(page)).toHaveText('');
    expect(await pill(page).evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })).toEqual([44, 44]);
    await expect(pill(page)).toHaveAttribute('aria-label', 'Battery 87%');
    await expect(subline(page)).toHaveText('Kitchen, 87%');
    await card(page, D).evaluate((el) => ((el as HTMLElement).style.width = '353px'));
    await expect(pill(page)).toHaveClass(/pill/);
    await expect(subline(page)).toHaveText('Kitchen');
  });

  test('the pill value is "--" when the battery is unavailable', async ({ page }) => {
    await open(page);
    await api(page, (s) => s.setState('sensor.multisensor_battery', 'unavailable'));
    await expect(pill(page)).toHaveText('--');
  });
});
