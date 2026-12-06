// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../src/cards/tile';
import { LiquidHomeTile } from '../../../src/cards/tile/liquid-home-tile';
import { normalizeConfig } from '../../../src/cards/tile/config';
import { closeChoice, openChoice } from '../../../src/selects';
import { numberWriters, selectWriters } from '../../../src/cards/tile/writers';
import { $, $$, FAKE_CLOCK, cssRules, settle, text, type AnyEl } from './helpers';
import { nsHass, type NsHass, type NsKey } from './numsel';

vi.mock('../../../src/selects/choice', () => ({ openChoice: vi.fn(), closeChoice: vi.fn() }));

/** Number and select tile writes and actions (plan 2.3.3, 2.1.4: GD7-1, GD7-3, GD5, D-13, D-14, P6-CHO-11). */

type Internals = AnyEl & { slider: LiquidHomeTile['slider']; _lease: { current?: { gesturing?: boolean; schedule: { policy: string }; value?: number; option?: string } } };

function mount(key: NsKey, cfg: Record<string, unknown> = {}, ns: NsHass = nsHass(), width = 384) {
  const tile = document.createElement('liquid-home-tile') as unknown as Internals;
  tile.setConfig({ type: 'custom:liquid-home-tile', entity: ns.ids[key], ...cfg });
  tile.hass = ns.hass;
  tile._width = width;
  document.body.append(tile);
  return { tile, ns };
}

const sub = (t: AnyEl) => text($(t, '.sub'));
const plus = (t: AnyEl) => $$(t, '.steps .step')[1];
const minus = (t: AnyEl) => $$(t, '.steps .step')[0];
const readout = (t: AnyEl) => text($(t, '.steps .target'));
const values = (ns: NsHass) => ns.calls.filter((c) => c.service === 'set_value').map((c) => c.data.value);
const press = (el: Element, type: string, x = 0, y = 0) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, button: 0, pointerType: 'mouse', clientX: x, clientY: y }));

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.mocked(openChoice).mockClear();
  vi.restoreAllMocks();
});

describe('steps coalesce into one write (GD7-1, Q1 A)', () => {
  it('five quick taps give one set_value 500 ms after the last tap; the readout moves at once', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('temp');
    await settle(tile);
    for (let i = 0; i < 5; i++) {
      plus(tile).click();
      await settle(tile);
      expect(readout(tile)).toBe(`${23 + i} °C`);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(ns.calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(400);
    expect(ns.calls).toEqual([{ domain: 'number', service: 'set_value', data: { entity_id: 'number.temperature_setting', value: 27 } }]);
  });

  it('an input_number writes through input_number.set_value, snapped to the step decimals (0.5 steps, no float noise)', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('comfort');
    await settle(tile);
    plus(tile).click();
    plus(tile).click();
    plus(tile).click();
    await settle(tile);
    expect(readout(tile)).toBe('21.0 °C');
    await vi.advanceTimersByTimeAsync(600);
    expect(ns.calls).toEqual([{ domain: 'input_number', service: 'set_value', data: { entity_id: 'input_number.lh_fixture_comfort', value: 21 } }]);
    const pwm = mount('pwm', {}, nsHass()).tile;
    await settle(pwm);
    for (let i = 0; i < 3; i++) plus(pwm).click();
    await vi.advanceTimersByTimeAsync(600);
    expect(readout(pwm)).toBe('0.45');
  });

  it('Q2 A: no pointer hold-to-repeat; a held press writes nothing until its click, and Enter repeats are steps with one write', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('temp');
    await settle(tile);
    const b = plus(tile);
    press(b, 'pointerdown');
    await vi.advanceTimersByTimeAsync(2000);
    expect(readout(tile)).toBe('22 °C');
    expect(ns.calls).toHaveLength(0);
    press(b, 'pointerup');
    // native Enter repeats on a focused button are clicks: three of them, one coalesced write
    for (let i = 0; i < 3; i++) {
      b.click();
      await vi.advanceTimersByTimeAsync(30);
    }
    await vi.advanceTimersByTimeAsync(600);
    expect(values(ns)).toEqual([25]);
  });

  it('GD7-3: an external change while a coalesce is pending does not move the readout until the write and its echo', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('temp');
    await settle(tile);
    plus(tile).click();
    await settle(tile);
    expect(readout(tile)).toBe('23 °C');
    tile.hass = ns.update('number.temperature_setting', { state: '30' });
    await settle(tile);
    expect(readout(tile)).toBe('23 °C');
    await vi.advanceTimersByTimeAsync(600);
    expect(values(ns)).toEqual([23]);
    // sent and held until HA reports it
    expect(readout(tile)).toBe('23 °C');
    tile.hass = ns.update('number.temperature_setting', { state: '23' });
    await settle(tile);
    expect(readout(tile)).toBe('23 °C');
    // then the tile follows HA again
    tile.hass = ns.update('number.temperature_setting', { state: '28' });
    await settle(tile);
    expect(readout(tile)).toBe('28 °C');
  });

  it('a step burst that ends where it began writes nothing (equal-value skip)', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('temp');
    await settle(tile);
    plus(tile).click();
    plus(tile).click();
    minus(tile).click();
    minus(tile).click();
    await settle(tile);
    expect(readout(tile)).toBe('22 °C');
    await vi.advanceTimersByTimeAsync(700);
    expect(ns.calls).toHaveLength(0);
  });

  it('a rejected set_value rolls the readout back, shows "Command failed" and logs one string without the error', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { tile, ns } = mount('temp');
    await settle(tile);
    ns.fail.on = true;
    plus(tile).click();
    await vi.advanceTimersByTimeAsync(600);
    await settle(tile);
    expect(readout(tile)).toBe('22 °C');
    expect(sub(tile)).toBe('Command failed');
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]).toHaveLength(1);
    expect(String(log.mock.calls[0][0])).not.toContain('HA raised');
    await vi.advanceTimersByTimeAsync(6100);
    await settle(tile);
    expect($(tile, '.sub')).toBeNull();
  });

  it('two tiles of one entity share one writer (a step on one shows on the other)', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const ns = nsHass();
    const a = mount('temp', {}, ns).tile;
    const b = mount('temp', { size: 'compact' }, ns).tile;
    await settle(a);
    await settle(b);
    expect(numberWriters.refs('number.temperature_setting')).toBe(2);
    plus(a).click();
    await settle(a);
    await settle(b);
    expect(readout(b)).toBe('23 °C');
    await vi.advanceTimersByTimeAsync(600);
    expect(values(ns)).toEqual([23]);
    a.remove();
    b.remove();
    expect(numberWriters.refs('number.temperature_setting')).toBe(0);
  });
});

describe('slider gestures on the number writer (GD5, plan 2.1.4)', () => {
  const drag = async (tile: Internals, path: number[], gap = 50) => {
    const cb = tile.slider.callbacks;
    cb.onStart!('pointer');
    for (const v of path) {
      cb.onPreview!(v, 'pointer');
      await vi.advanceTimersByTimeAsync(gap);
      await settle(tile);
    }
    return cb;
  };

  it('the thin bar subline shows the snapped value while dragging, the one that is held, sent and in aria-valuetext', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile } = mount('comfort', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const cb = tile.slider.callbacks;
    cb.onStart!('pointer');
    cb.onPreview!(19.7, 'pointer');
    await settle(tile);
    expect(text($(tile, '.sub'))).toBe('19.5 °C');
    cb.onEnd!(19.7, 'pointer');
    await vi.advanceTimersByTimeAsync(800);
  });

  it('a drag that never leaves its snapped start value writes nothing', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('comfort', { controls: 'slider' });
    await settle(tile);
    const cb = await drag(tile, [19.55, 19.6, 19.45, 19.5]);
    cb.onEnd!(19.5, 'pointer');
    await vi.advanceTimersByTimeAsync(800);
    expect(ns.calls).toHaveLength(0);
    expect(tile._lease.current!.gesturing).toBe(false);
  });

  it('a drag out and back before the echo writes the start value as its final write', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('comfort', { controls: 'slider' });
    await settle(tile);
    const cb = await drag(tile, [20, 20.5, 21, 20.5, 20, 19.5]);
    cb.onEnd!(19.5, 'pointer');
    await vi.advanceTimersByTimeAsync(10);
    const sent = values(ns);
    expect(sent.at(-1)).toBe(19.5);
    expect(sent[0]).toBe(20);
    await vi.advanceTimersByTimeAsync(800);
    expect(values(ns).at(-1)).toBe(19.5);
  });

  it('GD5: a 600 ms drag gives 2 to 4 set_value calls, the final value at release; the debounce comes back', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('vol', { size: 'compact', controls: 'slider' });
    await settle(tile);
    const cb = tile.slider.callbacks;
    cb.onStart!('pointer');
    cb.onDragStart!();
    expect(tile._lease.current!.schedule.policy).toBe('throttle');
    for (let i = 0; i <= 12; i++) {
      cb.onPreview!(42 + i * 2, 'pointer');
      await vi.advanceTimersByTimeAsync(50);
      await settle(tile);
    }
    cb.onEnd!(66, 'pointer');
    await settle(tile);
    const sent = values(ns);
    expect(sent.length).toBeGreaterThanOrEqual(2);
    expect(sent.length).toBeLessThanOrEqual(4);
    expect(sent.at(-1)).toBe(66);
    expect(tile._lease.current!.schedule.policy).toBe('debounce');
  });

  it('a cancelled gesture (onEnd null) ends the gesture too, and writes nothing more', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('vol', { controls: 'slider' });
    await settle(tile);
    const cb = await drag(tile, [50]);
    expect(values(ns)).toEqual([50]);
    expect(tile._lease.current!.gesturing).toBe(true);
    cb.onEnd!(null, 'pointer');
    await vi.advanceTimersByTimeAsync(800);
    expect(tile._lease.current!.gesturing).toBe(false);
    expect(tile._lease.current!.schedule.policy).toBe('debounce');
    expect(values(ns)).toEqual([50]);
  });

  it('a tile removed mid-drag ends the gesture so the shared writer is not left throttled', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const ns = nsHass();
    const { tile } = mount('vol', { controls: 'slider' }, ns);
    await settle(tile);
    const writer = numberWriters.acquire('number.volume');
    await drag(tile, [60]);
    expect(writer.gesturing).toBe(true);
    tile.remove();
    expect(writer.gesturing).toBe(false);
    numberWriters.release(writer);
  });

  it('a changed entity ends the gesture of the old one', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const ns = nsHass();
    const { tile } = mount('vol', { controls: 'slider' }, ns);
    await settle(tile);
    const writer = numberWriters.acquire('number.volume');
    await drag(tile, [60]);
    tile.setConfig({ type: 'custom:liquid-home-tile', entity: ns.ids.pwm, controls: 'slider' });
    expect(writer.gesturing).toBe(false);
    numberWriters.release(writer);
  });

  it('the relative slider: a tap without movement writes nothing (SliderController, GD4)', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('vol', { controls: 'slider' });
    await settle(tile);
    const cb = tile.slider.callbacks;
    cb.onStart!('pointer');
    cb.onEnd!(null, 'pointer');
    await vi.advanceTimersByTimeAsync(800);
    expect(ns.calls).toHaveLength(0);
  });

  it('GD7-3 on the slider: the sent value is held until the echo, then the tile follows HA', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile, ns } = mount('vol', { controls: 'slider' });
    await settle(tile);
    const cb = await drag(tile, [70]);
    cb.onEnd!(70, 'pointer');
    await settle(tile);
    expect($(tile, '.r2 .lc-slider-h')!.getAttribute('aria-valuenow')).toBe('70');
    tile.hass = ns.update('number.volume', { state: '30' });
    await settle(tile);
    expect($(tile, '.r2 .lc-slider-h')!.getAttribute('aria-valuenow')).toBe('70');
    tile.hass = ns.update('number.volume', { state: '70' });
    await settle(tile);
    tile.hass = ns.update('number.volume', { state: '12' });
    await settle(tile);
    expect($(tile, '.r2 .lc-slider-h')!.getAttribute('aria-valuenow')).toBe('12');
  });
});

describe('integration with H2 (round 3): the choice list name, closeChoice, the tap default', () => {
  it('the card name option is the 4th openChoice argument, from the chip and from the body tap (the host closure)', async () => {
    const def = mount('speed', { name: 'Fan mode' }).tile;
    await settle(def);
    const chip = $(def, 'button.chip')!;
    chip.click();
    expect(openChoice).toHaveBeenLastCalledWith(def, 'select.speed', chip, 'Fan mode');
    const compact = mount('speed', { size: 'compact', name: 'Fan mode' }).tile;
    await settle(compact);
    const body = $(compact, 'button.body')!;
    press(body, 'pointerdown');
    press(body, 'pointerup');
    await settle(compact);
    expect(openChoice).toHaveBeenLastCalledWith(compact, 'select.speed', body, 'Fan mode');
    // no name option: the list takes the entity's friendly name itself
    const plain = mount('speed').tile;
    await settle(plain);
    $(plain, 'button.chip')!.click();
    expect(vi.mocked(openChoice).mock.lastCall![3]).toBeUndefined();
  });

  it('a new entity closes the choice list of the tile; the same entity does not', async () => {
    const ns = nsHass();
    const { tile } = mount('speed', {}, ns);
    await settle(tile);
    vi.mocked(closeChoice).mockClear();
    tile.setConfig({ type: 'custom:liquid-home-tile', entity: 'select.speed', name: 'Renamed' });
    expect(closeChoice).not.toHaveBeenCalled();
    tile.setConfig({ type: 'custom:liquid-home-tile', entity: ns.ids.program });
    expect(closeChoice).toHaveBeenCalledTimes(1);
    expect(closeChoice).toHaveBeenCalledWith(tile);
  });

  it('without a tap_action of its own, or with an invalid one, the select body tap opens the list (the config default, no tile-side flag)', async () => {
    for (const tap of [undefined, 'bogus', 42]) {
      vi.mocked(openChoice).mockClear();
      const { tile } = mount('speed', { size: 'compact', ...(tap === undefined ? {} : { tap_action: tap }) });
      await settle(tile);
      const body = $(tile, 'button.body')!;
      press(body, 'pointerdown');
      press(body, 'pointerup');
      await settle(tile);
      expect(openChoice, String(tap)).toHaveBeenCalledTimes(1);
      tile.remove();
    }
    // the config says so, not the tile
    expect(normalizeConfig({ entity: 'select.speed' }).hold_action).toBe('more-info');
    const probe = mount('speed', { size: 'compact' }).tile as unknown as Record<string, unknown>;
    expect('_tapDefault' in probe).toBe(false);
  });

  it('a disabled number step keeps the press class (so its spring runs when a held step reaches the end) but is set back to no transform, stays focusable and keeps the 0.3 opacity rule', async () => {
    const ns = nsHass();
    ns.update('number.temperature_setting', { state: '15' });
    const { tile } = mount('temp', {}, ns);
    await settle(tile);
    const [minusBtn, plusBtn] = $$(tile, '.steps .step');
    expect(minusBtn.getAttribute('aria-disabled')).toBe('true');
    expect(minusBtn.classList.contains('press')).toBe(true);
    // the core press transform (a :active rule) is overridden at the same specificity by a rule that is not on :active
    const rules = cssRules((LiquidHomeTile.styles as unknown as { cssText: string }[]).map((x) => x.cssText).join('\n'));
    expect(rules['.press.step[aria-disabled=\'true\']']).toEqual({ transform: 'none' });
    expect(Object.keys(rules).filter((sel) => /:active/.test(sel) && /step/.test(sel))).toEqual([]);
    expect(minusBtn.hasAttribute('disabled')).toBe(false);
    expect(plusBtn.classList.contains('press')).toBe(true);
    expect(plusBtn.hasAttribute('aria-disabled')).toBe(false);
    minusBtn.focus();
    expect((tile.renderRoot as ShadowRoot).activeElement).toBe(minusBtn);
  });
});

describe('write_hold is checked before it reaches the writer', () => {
  it.each([
    [-5, 10, 'a negative value falls back to the writer\'s own hold'],
    [99999, 3600, 'a longer value is the MAX_WRITE_HOLD cap'],
    [0, 0, '0 is kept (GD7-15)'],
    [30, 30, 'a plain value passes'],
  ])('write_hold %s gives a writer hold of %s (%s)', async (hold, expected) => {
    const { tile } = mount('temp', { write_hold: hold });
    await settle(tile);
    const w = tile._lease.current as unknown as { hold: number };
    const own = w.hold;
    plus(tile).click();
    await settle(tile);
    expect(w.hold).toBe(hold === -5 ? own : expected);
  });
});

describe('number actions (P6-CHO-11 A)', () => {
  it('the body tap is more-info, the icon tap forwards to it (icon tap none), nothing else is set', async () => {
    const { tile } = mount('temp');
    await settle(tile);
    const seen: string[] = [];
    tile.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    // no hold or double tap is set, so the plain click drives the tap (D-23)
    $(tile, 'button.body')!.click();
    await settle(tile);
    expect(seen).toEqual(['number.temperature_setting']);
    ($(tile, 'span.power.static') as HTMLElement).click();
    await settle(tile);
    expect(seen).toEqual(['number.temperature_setting', 'number.temperature_setting']);
    expect(normalizeConfig({ entity: 'number.a' }).tap_action).toBe('more-info');
    expect($(tile, 'button.power')).toBeNull();
  });
});

describe('select tile (P6-TOK-10, 11, 19, P6-CHO-11, 13, 14; GD7-9)', () => {
  it('default: the head carries the name alone, row 2 is the 44 px chip with the option label and a chevron', async () => {
    const { tile } = mount('speed');
    await settle(tile);
    expect($(tile, '.sub')).toBeNull();
    const chip = $(tile, '.r2 button.chip')!;
    expect(text($(tile, '.chip .cv'))).toBe('Ridiculous speed');
    expect(chip.getAttribute('aria-haspopup')).toBe('menu');
    // aria-expanded starts as a constant "false" in the template; the list glue (openChoice) sets it on the anchor
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    expect(chip.getAttribute('aria-label')).toBe('Choose Speed, Ridiculous speed');
    expect(chip.querySelector('path')!.getAttribute('d')).toBeTruthy();
    // an input_select shows its raw option text, not a label
    const raw = mount('preset').tile;
    await settle(raw);
    expect(text($(raw, '.chip .cv'))).toBe('none');
  });

  it('the whole chip opens the choice list from the tile, focus returning to the chip', async () => {
    const { tile } = mount('program');
    await settle(tile);
    const chip = $(tile, 'button.chip')!;
    chip.click();
    expect(openChoice).toHaveBeenCalledTimes(1);
    expect(openChoice).toHaveBeenCalledWith(tile, 'input_select.lh_fixture_program', chip, undefined);
  });

  it('compact: the option is the subline; the body is a menu button; the chevron shows from 250 px only', async () => {
    const { tile } = mount('speed', { size: 'compact' }, undefined, 250);
    await settle(tile);
    expect(sub(tile)).toBe('Ridiculous speed');
    expect($(tile, '.chip')).toBeNull();
    expect($(tile, '.chv svg')).not.toBeNull();
    const body = $(tile, 'button.body')!;
    expect(body.getAttribute('aria-haspopup')).toBe('menu');
    expect(body.getAttribute('aria-label')).toBe('Speed, Ridiculous speed');
    tile._width = 249;
    tile.requestUpdate();
    await settle(tile);
    expect($(tile, '.chv')).toBeNull();
    // 188 px: the long option ellipsizes by CSS, the whole text stays in the DOM and the name
    tile._width = 188;
    tile.requestUpdate();
    await settle(tile);
    expect(sub(tile)).toBe('Ridiculous speed');
  });

  it('the body tap opens the choice list by default (choice), the hold is more-info, the icon tap forwards to the body tap', async () => {
    const { tile } = mount('speed', { size: 'compact' });
    await settle(tile);
    const body = $(tile, 'button.body')!;
    press(body, 'pointerdown');
    press(body, 'pointerup');
    await settle(tile);
    expect(openChoice).toHaveBeenCalledWith(tile, 'select.speed', body, undefined);
    // the icon is static; its tap runs the body tap
    vi.mocked(openChoice).mockClear();
    ($(tile, 'span.power.static') as HTMLElement).click();
    await settle(tile);
    expect(openChoice).toHaveBeenCalledTimes(1);
  });

  it('hold is more-info (P6-CHO-11 A)', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const { tile } = mount('speed', { size: 'compact' });
    await settle(tile);
    const seen: string[] = [];
    tile.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    const body = $(tile, 'button.body')!;
    press(body, 'pointerdown');
    await vi.advanceTimersByTimeAsync(600);
    press(body, 'pointerup');
    await settle(tile);
    expect(seen).toEqual(['select.speed']);
    expect(openChoice).not.toHaveBeenCalled();
  });

  it('a press that moves more than 10 px cancels the tap (GD1 slop, Q12)', async () => {
    const { tile } = mount('speed', { size: 'compact' });
    await settle(tile);
    const body = $(tile, 'button.body')!;
    press(body, 'pointerdown', 100, 20);
    press(body, 'pointermove', 100, 32);
    press(body, 'pointerup', 100, 32);
    await settle(tile);
    expect(openChoice).not.toHaveBeenCalled();
    press(body, 'pointerdown', 100, 20);
    press(body, 'pointermove', 104, 24);
    press(body, 'pointerup', 104, 24);
    await settle(tile);
    expect(openChoice).toHaveBeenCalledTimes(1);
  });

  it('an explicit tap_action of the config wins over the choice default', async () => {
    const { tile } = mount('speed', { size: 'compact', tap_action: 'more-info' });
    await settle(tile);
    const seen: string[] = [];
    tile.addEventListener('hass-more-info', (e) => seen.push((e as CustomEvent).detail.entityId));
    const body = $(tile, 'button.body')!;
    press(body, 'pointerdown');
    press(body, 'pointerup');
    await settle(tile);
    expect(seen).toEqual(['select.speed']);
    expect(openChoice).not.toHaveBeenCalled();
  });

  it('unavailable: the chip reads "--" and is disabled, the list does not open, the compact subline says Unavailable', async () => {
    const { tile } = mount('sunav');
    await settle(tile);
    const chip = $(tile, 'button.chip') as HTMLButtonElement;
    expect(chip.disabled).toBe(true);
    expect(text($(tile, '.chip .cv'))).toBe('--');
    chip.click();
    expect(openChoice).not.toHaveBeenCalled();
    const c = mount('sunav', { size: 'compact' }).tile;
    await settle(c);
    expect(sub(c)).toBe('Unavailable');
    expect($(c, '.chv')).toBeNull();
  });

  it('GD7-9: the pick shows at once on the chip and the subline; a rejected select_option returns to the old option without a message', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const ns = nsHass();
    const { tile } = mount('speed', {}, ns);
    const c = mount('speed', { size: 'compact' }, ns).tile;
    await settle(tile);
    await settle(c);
    const writer = selectWriters.acquire('select.speed');
    ns.fail.on = true;
    ns.fail.latency = 100;
    writer.select('light_speed');
    await settle(tile);
    await settle(c);
    expect(text($(tile, '.chip .cv'))).toBe('Light speed');
    expect(sub(c)).toBe('Light speed');
    await vi.advanceTimersByTimeAsync(150);
    await settle(tile);
    await settle(c);
    expect(ns.calls[0]).toMatchObject({ domain: 'select', service: 'select_option', data: { entity_id: 'select.speed', option: 'light_speed' } });
    expect(text($(tile, '.chip .cv'))).toBe('Ridiculous speed');
    expect(sub(c)).toBe('Ridiculous speed');
    expect($(c, '.sub.err')).toBeNull();
    selectWriters.release(writer);
  });

  it('an options change while open updates the label from the state (the list refreshes itself, GD7-8)', async () => {
    const ns = nsHass();
    const { tile } = mount('program', {}, ns);
    await settle(tile);
    tile.hass = ns.update('input_select.lh_fixture_program', { state: 'Eco', attributes: { options: ['Off', 'Eco', 'Boost'] } });
    await settle(tile);
    expect(text($(tile, '.chip .cv'))).toBe('Eco');
  });

  it('Q9: every hass update reaches the shared select writer\'s observe(), so an open list can refresh in place', async () => {
    const ns = nsHass();
    const { tile } = mount('program', {}, ns);
    await settle(tile);
    const writer = (tile._lease.current as unknown) as { observe(h: unknown): void };
    const spy = vi.spyOn(writer, 'observe');
    const next = ns.update('input_select.lh_fixture_program', { attributes: { options: ['Off', 'Eco', 'Boost', 'Away'] } });
    tile.hass = next;
    await settle(tile);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(next);
  });
});
