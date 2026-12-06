// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WriterLease, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { closeChoice, openChoice, selectWriters, type SelectWriter } from '../../src/selects';
import { FIXTURES, createSim, lines } from '../numbers/helpers';

/**
 * openChoice (plan 2.3.2, 2.1.5): the core popover under a select tile or badge, rows from the option labels, a pick
 * through the shared SelectWriter. Gate 2: Q7 type-ahead, Q8 placement and close rules, Q9 refresh in place, Q10
 * optimistic pick with silent revert, Q14 Escape closes only the panel, focus back on the pressed control.
 */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
  Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true });
});
afterEach(async () => {
  document.body.innerHTML = '';
  await vi.runOnlyPendingTimersAsync();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const SPEED = 'select.lh_fixture_speed';
const format = (s: HassEntity, state?: string) => (state !== undefined ? `Label ${state}` : `Label state ${s.state}`);

type Owner = HTMLElement & { hass: HomeAssistant };

/** A tile or badge stand-in: an element with a shadow root, a `hass`, a pressed control and a settable box. */
function mount(sim: ReturnType<typeof createSim>, rect = { top: 100, bottom: 144, left: 20, width: 300 }) {
  const owner = document.createElement('div') as unknown as Owner;
  owner.attachShadow({ mode: 'open' }).innerHTML = '<div class="tile g-dark"><button class="body">Speed</button></div>';
  owner.hass = sim.hass;
  sim.onHass((hass) => (owner.hass = hass));
  const box = { ...rect };
  owner.getBoundingClientRect = () => ({ ...box, right: box.left + box.width, height: box.bottom - box.top, x: box.left, y: box.top, toJSON() {} }) as DOMRect;
  document.body.append(owner);
  const button = owner.shadowRoot!.querySelector('button') as HTMLButtonElement;
  return { owner, button, box };
}

const choiceEl = (owner: HTMLElement) => owner.shadowRoot!.querySelector('liquid-home-choice') as (HTMLElement & { updateComplete: Promise<boolean> }) | null;
const panel = (owner: HTMLElement) => choiceEl(owner)?.shadowRoot?.querySelector('.lc-pop') as HTMLElement | null | undefined;
const rows = (owner: HTMLElement) => [...(panel(owner)?.querySelectorAll<HTMLElement>('.mitem') ?? [])];
const focused = (owner: HTMLElement) => (choiceEl(owner)?.shadowRoot?.activeElement as HTMLElement | null)?.dataset.value;
const key = (target: HTMLElement, k: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }));
const settle = async (owner: HTMLElement) => {
  await choiceEl(owner)?.updateComplete;
  await Promise.resolve();
};

/** A card's lease on the shared writer, fed with every hass as a tile does. */
function lease(sim: ReturnType<typeof createSim>, id = SPEED) {
  const l = new WriterLease<SelectWriter>(selectWriters, () => {});
  const w = l.get(id);
  w.hass = sim.hass;
  sim.onHass((hass) => w.observe(hass));
  return { l, w };
}

describe('open and render (P6-TOK-8, 19, 20)', () => {
  it('opens a menu labelled "<name> options" with a radio row per option, labels from the option labels, the state checked', async () => {
    const sim = createSim([FIXTURES.speed()], { format });
    const { owner, button } = mount(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    expect(panel(owner)?.getAttribute('role')).toBe('menu');
    expect(panel(owner)?.getAttribute('aria-label')).toBe('Speed options');
    expect(rows(owner).map((r) => [r.getAttribute('role'), r.dataset.value, r.textContent?.trim(), r.getAttribute('aria-checked')])).toEqual([
      ['menuitemradio', 'low', 'Label low', 'false'],
      ['menuitemradio', 'medium', 'Label medium', 'true'],
      ['menuitemradio', 'high', 'Label high', 'false'],
    ]);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(focused(owner)).toBe('medium');
  });

  it('input_select shows the raw option text', async () => {
    const sim = createSim([FIXTURES.program()], { format });
    const { owner, button } = mount(sim);
    openChoice(owner, 'input_select.lh_fixture_program', button);
    await settle(owner);
    expect(rows(owner).map((r) => r.textContent?.trim())).toEqual(['Eco', 'Comfort', 'Boost', 'Away']);
  });

  it('the panel label uses the given name, else the friendly name', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    openChoice(owner, SPEED, button, 'Fan speed');
    await settle(owner);
    expect(panel(owner)?.getAttribute('aria-label')).toBe('Fan speed options');
    openChoice(owner, SPEED, button, 'Fan speed');
    await settle(owner);
    await Promise.resolve();
    openChoice(owner, SPEED, button, '');
    await settle(owner);
    expect(panel(owner)?.getAttribute('aria-label')).toBe('Speed options');
  });

  it('takes the glass of the owner', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    owner.shadowRoot!.querySelector('.tile')!.className = 'tile g-light';
    openChoice(owner, SPEED, button);
    await settle(owner);
    expect(choiceEl(owner)!.shadowRoot!.querySelector('.g-light')).not.toBeNull();
  });

  it('opens nothing for another domain, an unavailable or missing entity, no options, or a card in preview or edit mode', async () => {
    const sim = createSim([FIXTURES.speed(), FIXTURES.volume(), { ...FIXTURES.program(), state: 'unavailable' }, { ...FIXTURES.speed(), entity_id: 'select.lh_fixture_empty', attributes: {} }]);
    const { owner, button } = mount(sim);
    for (const id of ['number.lh_fixture_volume', 'input_select.lh_fixture_program', 'select.lh_fixture_missing', 'select.lh_fixture_empty']) {
      openChoice(owner, id, button);
      await Promise.resolve();
      expect(choiceEl(owner)).toBeNull();
    }
    (owner as unknown as { editMode: boolean }).editMode = true;
    openChoice(owner, SPEED, button);
    expect(choiceEl(owner)).toBeNull();
    (owner as unknown as { editMode: boolean }).editMode = false;
    (owner as unknown as { preview: boolean }).preview = true;
    openChoice(owner, SPEED, button);
    expect(choiceEl(owner)).toBeNull();
    expect(() => openChoice({} as HTMLElement, SPEED)).not.toThrow();
    expect(button.getAttribute('aria-expanded')).toBeNull();
  });
});

describe('pick: optimistic through the shared writer (Q10 A)', () => {
  it('a click writes the raw option once, shows the pick at once, closes with focus back on the pressed control', async () => {
    const sim = createSim([FIXTURES.speed()], { format });
    const { owner, button } = mount(sim);
    const { l, w } = lease(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    rows(owner)[2].click();
    expect(w.option).toBe('high');
    expect(owner.shadowRoot!.activeElement).toBe(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    await vi.advanceTimersByTimeAsync(0);
    expect(lines(sim.calls)).toEqual(['select.select_option {"entity_id":"select.lh_fixture_speed","option":"high"}']);
    expect(choiceEl(owner)).toBeNull();
    l.release();
    expect(selectWriters.refs(SPEED)).toBe(0);
  });

  it('keyboard: Down then Enter picks; the list is gone and the pressed control has focus', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    const { l } = lease(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    key(rows(owner)[1], 'ArrowDown');
    await settle(owner);
    expect(focused(owner)).toBe('high');
    key(rows(owner)[2], 'Enter');
    await vi.advanceTimersByTimeAsync(0);
    expect(sim.calls.map((c) => c.data.option)).toEqual(['high']);
    expect(owner.shadowRoot!.activeElement).toBe(button);
    expect(choiceEl(owner)).toBeNull();
    l.release();
  });

  it('picking the current option writes nothing', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    const { l } = lease(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    rows(owner)[1].click();
    await vi.advanceTimersByTimeAsync(1000);
    expect(sim.calls).toEqual([]);
    l.release();
  });

  it('a failed pick reverts silently: no error text, one log string, no raw error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    const { l, w } = lease(sim);
    sim.failNext();
    openChoice(owner, SPEED, button);
    await settle(owner);
    rows(owner)[2].click();
    expect(w.option).toBe('high');
    await vi.advanceTimersByTimeAsync(0);
    expect(w.option).toBe('medium');
    expect(w.error).toBeNull();
    expect(log.mock.calls).toEqual([['liquid-home: service call failed (home_assistant_error)']]);
    expect(JSON.stringify(log.mock.calls)).not.toContain('SECRET-RAW-ERROR');
    l.release();
  });

  it('a tile and a badge on one entity open the same list (it moves) and a pick writes once', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const tile = mount(sim);
    const badge = mount(sim);
    const a = lease(sim);
    const b = lease(sim);
    openChoice(tile.owner, SPEED, tile.button);
    await settle(tile.owner);
    expect(rows(tile.owner)).toHaveLength(3);
    openChoice(badge.owner, SPEED, badge.button);
    await settle(badge.owner);
    await Promise.resolve();
    expect(choiceEl(tile.owner)).toBeNull();
    expect(rows(badge.owner)).toHaveLength(3);
    expect(document.querySelectorAll('liquid-home-choice')).toHaveLength(0); // inside shadow roots, never the light DOM
    rows(badge.owner)[0].click();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.w.option).toBe('low');
    expect(b.w).toBe(a.w);
    expect(lines(sim.calls)).toEqual(['select.select_option {"entity_id":"select.lh_fixture_speed","option":"low"}']);
    a.l.release();
    b.l.release();
  });

  it('the same owner and entity again while open closes the list (the anchor toggles)', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    openChoice(owner, SPEED, button);
    await settle(owner);
    await Promise.resolve();
    expect(choiceEl(owner)).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('type-ahead with a 500 ms buffer (Q7 A)', () => {
  it('jumps to the first row whose label starts with the typed letters; the buffer clears after 500 ms', async () => {
    const sim = createSim([FIXTURES.program()]);
    const { owner, button } = mount(sim);
    openChoice(owner, 'input_select.lh_fixture_program', button);
    await settle(owner);
    expect(focused(owner)).toBe('Eco');
    key(rows(owner)[0], 'c');
    await settle(owner);
    expect(focused(owner)).toBe('Comfort');
    await vi.advanceTimersByTimeAsync(300);
    key(rows(owner)[1], 'o');
    await settle(owner);
    expect(focused(owner)).toBe('Comfort'); // "co" still matches Comfort
    await vi.advanceTimersByTimeAsync(300);
    key(rows(owner)[1], 'b'); // 300 ms after the last key: the buffer is "cob", no row
    await settle(owner);
    expect(focused(owner)).toBe('Comfort');
    await vi.advanceTimersByTimeAsync(500);
    key(rows(owner)[1], 'b'); // the buffer was cleared: "b" alone
    await settle(owner);
    expect(focused(owner)).toBe('Boost');
  });
});

describe('placement and close rules (Q8 A)', () => {
  it('opens 6 px below the anchor, at least 188 wide, as wide as a wide anchor', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    expect(panel(owner)!.style.top).toBe('150px');
    expect(panel(owner)!.style.width).toBe('300px');
    expect(panel(owner)!.style.left).toBe('20px');
    openChoice(owner, SPEED, button);
    await settle(owner);
    const narrow = mount(sim, { top: 100, bottom: 144, left: 20, width: 120 });
    openChoice(narrow.owner, SPEED, narrow.button);
    await settle(narrow.owner);
    expect(panel(narrow.owner)!.style.width).toBe('188px');
  });

  it('flips above when there is no room below', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim, { top: 700, bottom: 744, left: 20, width: 300 });
    openChoice(owner, SPEED, button);
    await settle(owner);
    expect(Number.parseFloat(panel(owner)!.style.top)).toBeLessThan(700);
    expect(panel(owner)!.style.top).toBe(`${700 - 6 - 264}px`);
  });

  it('shifts sideways to stay inside the viewport', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true });
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim, { top: 100, bottom: 144, left: 330, width: 300 });
    openChoice(owner, SPEED, button);
    await settle(owner);
    expect(Number.parseFloat(panel(owner)!.style.left) + Number.parseFloat(panel(owner)!.style.width)).toBeLessThanOrEqual(400);
  });

  it('closes on a page scroll only when the anchor moved, and on a window resize', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button, box } = mount(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    window.dispatchEvent(new Event('scroll'));
    await settle(owner);
    expect(panel(owner)).not.toBeNull();
    box.top = 60;
    box.bottom = 104;
    window.dispatchEvent(new Event('scroll'));
    await settle(owner);
    await Promise.resolve();
    expect(choiceEl(owner)).toBeNull();

    openChoice(owner, SPEED, button);
    await settle(owner);
    window.dispatchEvent(new Event('resize'));
    await settle(owner);
    await Promise.resolve();
    expect(choiceEl(owner)).toBeNull();
  });

  it('keeps one listener set while open and none after close', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    for (let i = 0; i < 10; i++) {
      openChoice(owner, SPEED, button);
      await settle(owner);
      key(rows(owner)[0], 'Escape');
      await settle(owner);
      await Promise.resolve();
    }
    const count = (spy: typeof add) => spy.mock.calls.filter(([type]) => ['pointerdown', 'scroll', 'resize'].includes(type as string)).length;
    expect(count(add)).toBe(count(remove));
    expect(count(add)).toBe(30); // pointerdown, scroll and resize, ten times
  });

  it('closes when the card leaves the page and releases its writer', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    expect(selectWriters.refs(SPEED)).toBe(1);
    owner.remove();
    await Promise.resolve();
    expect(selectWriters.refs(SPEED)).toBe(0);
  });
});

describe('closeChoice (the owner got another entity)', () => {
  it('closes the list of the owner, leaves another owner alone, is idempotent and throws nothing when none is open', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const a = mount(sim);
    const b = mount(sim);
    expect(() => closeChoice(a.owner)).not.toThrow();
    openChoice(a.owner, SPEED, a.button);
    await settle(a.owner);
    closeChoice(b.owner);
    await settle(a.owner);
    expect(panel(a.owner)).not.toBeNull();
    closeChoice(a.owner);
    closeChoice(a.owner);
    await settle(a.owner);
    await Promise.resolve();
    expect(choiceEl(a.owner)).toBeNull();
    expect(a.button.getAttribute('aria-expanded')).toBe('false');
    expect(sim.calls).toEqual([]);
  });

  it('two lists opened on one owner in the same tick: closeChoice closes the current one', async () => {
    const sim = createSim([FIXTURES.speed(), FIXTURES.program()]);
    const { owner, button } = mount(sim);
    openChoice(owner, SPEED, button);
    openChoice(owner, 'input_select.lh_fixture_program', button);
    await settle(owner);
    closeChoice(owner);
    await settle(owner);
    await Promise.resolve();
    expect(owner.shadowRoot!.querySelectorAll('liquid-home-choice')).toHaveLength(0);
  });

  it('leaves no property on the owner after open, close and reopen', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    const own = () => Object.getOwnPropertyNames(owner).sort();
    const before = own();
    for (let i = 0; i < 3; i++) {
      openChoice(owner, SPEED, button);
      await settle(owner);
      closeChoice(owner);
      await settle(owner);
      await Promise.resolve();
    }
    openChoice(owner, SPEED, button);
    await settle(owner);
    expect(own()).toEqual(before);
    closeChoice(owner);
    await settle(owner);
    await Promise.resolve();
    expect(own()).toEqual(before);
  });
});

describe('Escape closes only the panel (Q14 A)', () => {
  it('stops the event before it reaches the page, closes the list, returns focus', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    const page = vi.fn();
    document.addEventListener('keydown', page);
    openChoice(owner, SPEED, button);
    await settle(owner);
    key(rows(owner)[1], 'Escape');
    await settle(owner);
    await Promise.resolve();
    expect(page).not.toHaveBeenCalled();
    expect(choiceEl(owner)).toBeNull();
    expect(owner.shadowRoot!.activeElement).toBe(button);
    expect(sim.calls).toEqual([]);
    document.removeEventListener('keydown', page);
  });
});

describe('focus returns to the pressed control when the list closes under focus (RFX-core M2)', () => {
  it('a window resize close returns focus to the control', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    expect(focused(owner)).toBe('medium');
    window.dispatchEvent(new Event('resize'));
    await settle(owner);
    await Promise.resolve();
    expect(choiceEl(owner)).toBeNull();
    expect(owner.shadowRoot!.activeElement).toBe(button);
  });

  it('a scroll close returns focus to the control', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button, box } = mount(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    box.top = 60;
    box.bottom = 104;
    window.dispatchEvent(new Event('scroll'));
    await settle(owner);
    await Promise.resolve();
    expect(choiceEl(owner)).toBeNull();
    expect(owner.shadowRoot!.activeElement).toBe(button);
  });

  it('the options going empty closes the list with focus on the control', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    const { l } = lease(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    sim.external(SPEED, { attributes: { options: [] } });
    await settle(owner);
    await Promise.resolve();
    expect(choiceEl(owner)).toBeNull();
    expect(owner.shadowRoot!.activeElement).toBe(button);
    l.release();
  });

  it('the entity becoming unavailable closes the list with focus on the control', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    const { l } = lease(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    sim.external(SPEED, { state: 'unavailable' });
    await settle(owner);
    await Promise.resolve();
    expect(choiceEl(owner)).toBeNull();
    expect(owner.shadowRoot!.activeElement).toBe(button);
    l.release();
  });

  it('an outside close does not take focus', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    closeChoice(owner);
    await settle(owner);
    await Promise.resolve();
    expect(choiceEl(owner)).toBeNull();
    expect(owner.shadowRoot!.activeElement).not.toBe(button);
  });
});

describe('options change while open: refresh in place (Q9 A)', () => {
  it('rows follow the entity, focus stays on the same option', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    const { l } = lease(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    key(rows(owner)[1], 'ArrowDown');
    await settle(owner);
    expect(focused(owner)).toBe('high');
    sim.external(SPEED, { attributes: { options: ['low', 'medium', 'high', 'turbo'] } });
    await settle(owner);
    expect(rows(owner).map((r) => r.dataset.value)).toEqual(['low', 'medium', 'high', 'turbo']);
    expect(focused(owner)).toBe('high');
    l.release();
  });

  it('when the focused option is gone, focus moves to the selected one', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    const { l } = lease(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    key(rows(owner)[1], 'ArrowDown');
    await settle(owner);
    sim.external(SPEED, { attributes: { options: ['low', 'medium', 'turbo'] } });
    await settle(owner);
    expect(rows(owner).map((r) => r.dataset.value)).toEqual(['low', 'medium', 'turbo']);
    expect(focused(owner)).toBe('medium');
    l.release();
  });

  it('the checked row follows an external state change', async () => {
    const sim = createSim([FIXTURES.speed()]);
    const { owner, button } = mount(sim);
    const { l } = lease(sim);
    openChoice(owner, SPEED, button);
    await settle(owner);
    sim.external(SPEED, { state: 'low' });
    await settle(owner);
    expect(rows(owner).map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    l.release();
  });
});
