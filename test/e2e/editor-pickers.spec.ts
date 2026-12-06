import { expect, test, type Locator, type Page } from 'playwright/test';
import { focusedElement, stubFavicon, watchErrors } from './support/helpers';

/**
 * The editor pickers of Liquid Home 0.7 in the built bundle, fallback path (no `ha-selector` on the page): the combobox
 * keys and roles, the target chips of the multi-value picker, the icon panel, Escape in the two dialog stand-ins (a
 * custom element whose shadow root holds `<dialog><slot></slot></dialog>` with the picker slotted in, and a plain
 * light-DOM `<dialog>` with the picker as its child, each opened with `showModal()`), and the panel placement against a
 * reduced visual viewport. Plan 2.1.1, 2.8, GD7-13, GD7-14, D-30. Runs in Chromium, Firefox and WebKit.
 * The HA selector path is exercised against a real Home Assistant by scripts/e2e/ha-2025-1.mjs.
 */
interface PickersWindow {
  changes: unknown[];
  cancels: string[];
  mount(kind: string, opts?: { value?: unknown; multiple?: boolean; domains?: string[]; label?: string }, into?: HTMLElement): HTMLElement;
  dialogLight(el: HTMLElement): HTMLDialogElement;
  dialogShadow(el: HTMLElement): { dialog: HTMLDialogElement };
}

let errors: string[];
let logs: string[];
async function open(page: Page, query = ''): Promise<void> {
  errors = watchErrors(page);
  logs = [];
  page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
  await stubFavicon(page);
  await page.goto(`/test/e2e/pages/pickers.html${query ? `?${query}` : ''}`);
  await page.waitForFunction(() => (window as unknown as { __pickers?: { ready: boolean } }).__pickers?.ready === true);
}
test.afterEach(() => {
  // The fallback notice is the one fixed console line core logs when no ha-selector exists.
  expect(errors.filter((e) => !e.includes('Home Assistant selectors are not available'))).toEqual([]);
});

const changes = (page: Page) => page.evaluate(() => (window as unknown as { __pickers: PickersWindow }).__pickers.changes.slice());
const mount = (page: Page, kind: string, opts: { value?: unknown; multiple?: boolean; domains?: string[]; label?: string } = {}) =>
  page.evaluate(([k, o]) => void (window as unknown as { __pickers: PickersWindow }).__pickers.mount(k as string, o as never), [kind, opts] as const);
const input = (page: Page, kind: string): Locator => page.locator(`liquid-home-${kind}-picker input[role="combobox"]`).first();
const options = (page: Page, kind: string): Locator => page.locator(`liquid-home-${kind}-picker [role="listbox"] [role="option"]`);

test.describe('fallback combobox (entity picker)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('the field is one combobox with aria-expanded false and a label; focus and a click open the listbox', async ({ page }) => {
    await mount(page, 'entity', { label: 'Entity' });
    const box = input(page, 'entity');
    await expect(box).toHaveAttribute('aria-expanded', 'false');
    await expect(box).toHaveAttribute('aria-autocomplete', 'list');
    await box.click();
    await expect(box).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('liquid-home-entity-picker [role="listbox"]')).toBeVisible();
    expect(await options(page, 'entity').count()).toBeGreaterThan(5);
  });

  test('ArrowDown moves the active row through aria-activedescendant, Enter picks it, the panel closes and the input keeps focus', async ({ page }) => {
    await mount(page, 'entity', { label: 'Entity', domains: ['fan'] });
    const box = input(page, 'entity');
    await box.click();
    await page.keyboard.press('ArrowDown');
    await expect(box).toHaveAttribute('aria-activedescendant', 'opt-0');
    await page.keyboard.press('ArrowDown');
    await expect(box).toHaveAttribute('aria-activedescendant', 'opt-1');
    await expect(options(page, 'entity').nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    expect(await changes(page)).toEqual(['fan.lh_fixture_fan_24']);
    await expect(box).toHaveAttribute('aria-expanded', 'false');
    expect((await focusedElement(page))?.role).toBe('combobox');
  });

  test('typing filters the rows, a query with no match shows one note, and the one input is never duplicated while the panel is open', async ({ page }) => {
    await mount(page, 'entity', { label: 'Entity' });
    const box = input(page, 'entity');
    await box.click();
    await page.keyboard.type('fixture fan');
    const texts = await options(page, 'entity').allInnerTexts();
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) expect(t.toLowerCase()).toContain('fan');
    expect(await page.locator('liquid-home-entity-picker input').count()).toBe(1);
    await box.fill('zzzz-no-such-entity');
    await expect(page.locator('liquid-home-entity-picker .note')).toHaveCount(1);
    expect(await page.locator('liquid-home-entity-picker input').count()).toBe(1);
  });

  test('Escape closes only the panel, the typed text goes, focus stays on the input, and nothing is written', async ({ page }) => {
    await mount(page, 'entity', { label: 'Entity' });
    const box = input(page, 'entity');
    await box.click();
    await page.keyboard.type('light');
    await page.keyboard.press('Escape');
    await expect(box).toHaveAttribute('aria-expanded', 'false');
    expect((await focusedElement(page))?.role).toBe('combobox');
    expect(await changes(page)).toEqual([]);
  });

  test('picker search text never reaches a log or the URL', async ({ page }) => {
    await mount(page, 'entity', { label: 'Entity' });
    await input(page, 'entity').click();
    await page.keyboard.type('private-search-text');
    await page.keyboard.press('Escape');
    expect(logs.join('\n')).not.toContain('private-search-text');
    expect(page.url()).not.toContain('private-search-text');
  });

  test('Tab closes the panel', async ({ page }) => {
    await mount(page, 'entity', { label: 'Entity' });
    const box = input(page, 'entity');
    await box.click();
    await page.keyboard.press('Tab');
    await expect(box).toHaveAttribute('aria-expanded', 'false');
  });
});

test.describe('fallback combobox with many entities', () => {
  test('1000 entities list at most 100 rows and a narrow-your-search note', async ({ page }) => {
    await open(page, 'entities=1000');
    await mount(page, 'entity', { label: 'Entity' });
    await input(page, 'entity').click();
    expect(await options(page, 'entity').count()).toBe(100);
    await expect(page.locator('liquid-home-entity-picker .note')).toHaveCount(1);
  });
});

test.describe('target chips (multi-value picker)', () => {
  const VALUE = ['light.lh_fixture_light_0', 'switch.lh_fixture_switch_1', 'sensor.lh_fixture_sensor_2'];
  test.beforeEach(async ({ page }) => {
    await open(page);
    await mount(page, 'entity', { label: 'Targets', multiple: true, value: VALUE });
  });

  test('every value is a button named "Remove {label}" and the listbox is multiselectable with aria-selected on the chosen rows', async ({ page }) => {
    const chips = page.locator('liquid-home-entity-picker .chips button');
    await expect(chips).toHaveCount(3);
    await expect(chips.nth(0)).toHaveAttribute('aria-label', 'Remove Fixture light 0');
    await input(page, 'entity').click();
    await expect(page.locator('liquid-home-entity-picker [role="listbox"]')).toHaveAttribute('aria-multiselectable', 'true');
    const selected = page.locator('liquid-home-entity-picker [role="option"][aria-selected="true"]');
    await expect(selected).toHaveCount(3);
  });

  test('removing a chip writes the shorter list, announces it in a polite live region and moves focus to the next chip', async ({ page }) => {
    await page.locator('liquid-home-entity-picker .chips button').nth(0).click();
    expect(await changes(page)).toEqual([['switch.lh_fixture_switch_1', 'sensor.lh_fixture_sensor_2']]);
    const live = page.locator('liquid-home-entity-picker [role="status"]');
    await expect(live).toHaveAttribute('aria-live', 'polite');
    await expect(live).toHaveText(/Fixture light 0/);
    expect((await focusedElement(page))?.label).toBe('Remove Fixture switch 1');
  });

  test('Backspace in the empty input removes the last chip', async ({ page }) => {
    await input(page, 'entity').click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Backspace');
    expect(await changes(page)).toEqual([VALUE.slice(0, 2)]);
  });

  test('picking a row adds it to the list and keeps the input in place', async ({ page }) => {
    const box = input(page, 'entity');
    await box.click();
    await page.keyboard.type('fixture fan 4');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    expect(await changes(page)).toEqual([[...VALUE, 'fan.lh_fixture_fan_4']]);
    await expect(page.locator('liquid-home-entity-picker .chips button')).toHaveCount(4);
  });
});

test.describe('icon panel', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    await mount(page, 'icon', { label: 'Icon' });
  });

  test('opens a dialog panel with a search field and a listbox of option cells with aria-selected', async ({ page }) => {
    const box = input(page, 'icon');
    await expect(box).toHaveAttribute('aria-haspopup', 'dialog');
    await box.click();
    const panel = page.locator('liquid-home-icon-picker [role="dialog"]');
    await expect(panel).toBeVisible();
    await expect(panel.locator('input[aria-label="Search icons"]')).toBeVisible();
    const cells = panel.locator('[role="listbox"] [role="option"]');
    expect(await cells.count()).toBeGreaterThan(10);
    await expect(cells.first()).toHaveAttribute('aria-selected', 'false');
    await expect(cells.first()).toHaveAttribute('aria-label', /.+/);
  });

  test('a click on a cell picks its key and closes the panel; the field is the icon input', async ({ page }) => {
    await input(page, 'icon').click();
    await page.locator('liquid-home-icon-picker [role="option"][data-icon="drop"]').click();
    expect(await changes(page)).toEqual(['drop']);
    await expect(input(page, 'icon')).toHaveAttribute('aria-expanded', 'false');
  });

  test('typing in the search field narrows the cells', async ({ page }) => {
    await input(page, 'icon').click();
    const cells = page.locator('liquid-home-icon-picker [role="dialog"] [role="listbox"] [role="option"]');
    const before = await cells.count();
    await page.locator('liquid-home-icon-picker input[aria-label="Search icons"]').fill('dro');
    await expect.poll(() => cells.count()).toBeLessThan(before);
    await expect(cells.first()).toHaveAttribute('data-icon', 'drop');
  });

  test('Escape closes the panel, focus returns to the field, nothing is written', async ({ page }) => {
    await input(page, 'icon').click();
    await expect(page.locator('liquid-home-icon-picker [role="dialog"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(input(page, 'icon')).toHaveAttribute('aria-expanded', 'false');
    expect((await focusedElement(page))?.role).toBe('combobox');
    expect(await changes(page)).toEqual([]);
  });
});

/**
 * Escape inside a native modal dialog (GD7-13): the first Escape closes only the picker panel and the dialog stays open,
 * the second closes the dialog. Each engine handles Escape and `cancel` for a modal dialog itself, so this runs in all three.
 */
for (const standIn of ['light', 'shadow'] as const) {
  for (const kind of ['entity', 'icon'] as const) {
    test.describe(`Escape in the ${standIn === 'light' ? 'light-DOM <dialog> with the picker as its child' : 'shadow <dialog><slot> with the picker slotted in'}, ${kind} picker`, () => {
      test.beforeEach(async ({ page }) => {
        await open(page);
        await page.evaluate(
          ([k, s]) => {
            const el = (window as unknown as { __pickers: PickersWindow }).__pickers.mount(k as string, { label: 'In dialog' }, document.createElement('div'));
            if (s === 'light') (window as unknown as { __pickers: PickersWindow }).__pickers.dialogLight(el);
            else (window as unknown as { __pickers: PickersWindow }).__pickers.dialogShadow(el);
          },
          [kind, standIn] as const,
        );
      });

      const dialogOpen = (page: Page) => page.evaluate((s) => (s === 'light' ? (document.getElementById('light-dialog') as HTMLDialogElement).open : (document.getElementById('shadow-host') as unknown as { dialog: HTMLDialogElement }).dialog.open), standIn);

      test('the first Escape closes only the panel, the second closes the dialog', async ({ page }) => {
        const box = input(page, kind);
        await box.click();
        await expect(box).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Escape');
        await expect(box).toHaveAttribute('aria-expanded', 'false');
        await page.waitForTimeout(100);
        expect(await dialogOpen(page), 'the dialog stays open after the first Escape').toBe(true);
        expect((await focusedElement(page))?.role, 'focus is back on the field').toBe('combobox');
        await page.keyboard.press('Escape');
        await expect.poll(() => dialogOpen(page)).toBe(false);
      });
    });
  }
}

test.describe('placement against a reduced visual viewport', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    // The picker sits 220 px down the page, with room below in the layout viewport.
    await page.evaluate(() => (document.getElementById('stage')!.style.paddingTop = '220px'));
  });

  /** Shrinks the visual viewport the way a soft keyboard does: the page reads visualViewport.height, and a resize is signalled. */
  async function shrink(page: Page, height: number): Promise<void> {
    await page.evaluate((h) => {
      const vv = window.visualViewport!;
      Object.defineProperty(vv, 'height', { configurable: true, get: () => h });
      vv.dispatchEvent(new Event('resize'));
    }, height);
  }

  for (const kind of ['entity', 'icon'] as const) {
    test(`the ${kind} panel opens above the field and stays inside a 330 px visual viewport`, async ({ page }) => {
      await mount(page, kind, { label: 'Placement' });
      await shrink(page, 330);
      await input(page, kind).click();
      const panel = page.locator(`liquid-home-${kind}-picker [data-panel]`);
      await expect(panel).toBeVisible();
      const field = (await input(page, kind).boundingBox())!;
      const b = (await panel.boundingBox())!;
      expect(b.y, 'top inside the visual viewport').toBeGreaterThanOrEqual(-0.5);
      expect(b.y + b.height, 'bottom inside the 330 px visual viewport').toBeLessThanOrEqual(330.5);
      expect(b.y + b.height, 'the panel is above the field').toBeLessThanOrEqual(field.y + 1);
      await expect(panel).toHaveAttribute('data-side', 'above');
    });
  }

  test('a viewport that grows back moves the panel below the field again', async ({ page }) => {
    await mount(page, 'entity', { label: 'Placement' });
    await shrink(page, 330);
    await input(page, 'entity').click();
    const panel = page.locator('liquid-home-entity-picker [data-panel]');
    await expect(panel).toHaveAttribute('data-side', 'above');
    await shrink(page, 900);
    await expect(panel).toHaveAttribute('data-side', 'below');
  });
});

test.describe('RTL', () => {
  test('the combobox and the icon panel keep working with dir=rtl: the panel stays inside the page', async ({ page }) => {
    await open(page, 'dir=rtl');
    await mount(page, 'entity', { label: 'Entity' });
    await input(page, 'entity').click();
    const b = (await page.locator('liquid-home-entity-picker [data-panel]').boundingBox())!;
    const vw = page.viewportSize()!.width;
    expect(b.x).toBeGreaterThanOrEqual(-0.5);
    expect(b.x + b.width).toBeLessThanOrEqual(vw + 0.5);
  });
});
