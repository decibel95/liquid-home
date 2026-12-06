// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../src/cards/tile';
import { $, FAKE_CLOCK, settle, type AnyEl } from '../cards/tile/helpers';
import { nsHass } from '../cards/tile/numsel';
import { WriterLease } from '@decibel95/liquid-core';
import { openChoice, selectWriters, type SelectWriter } from '../../src/selects';

/**
 * FX-H8 N1: a list opened from the select tile's chip closes with 'refresh' when the entity goes unavailable or its
 * options go empty. The same render disables the chip, so focus must land on the tile's body button, not on body.
 */

afterEach(async () => {
  document.body.innerHTML = '';
  await vi.runOnlyPendingTimersAsync();
  vi.useRealTimers();
});

async function openFromChip() {
  vi.useFakeTimers(FAKE_CLOCK);
  Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true });
  const ns = nsHass();
  const tile = document.createElement('liquid-home-tile') as AnyEl;
  tile.setConfig({ type: 'custom:liquid-home-tile', entity: ns.ids.speed });
  tile.hass = ns.hass;
  tile._width = 384;
  document.body.append(tile);
  await settle(tile);
  const chip = $(tile, 'button.chip') as HTMLButtonElement;
  chip.focus();
  chip.click();
  const choice = tile.shadowRoot!.querySelector('liquid-home-choice') as AnyEl;
  await choice.updateComplete;
  expect(choice.shadowRoot!.activeElement).not.toBeNull();
  return { ns, tile, chip, choice };
}

const closed = (tile: AnyEl) => !(tile.shadowRoot!.querySelector('liquid-home-choice') as AnyEl | null)?.isOpen;

const push = async (tile: AnyEl, hass: unknown) => {
  tile.hass = hass;
  await settle(tile);
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
};

describe('focus return when the chip gets disabled by the closing render (N1)', () => {
  it('the entity becoming unavailable: focus lands on the tile body button', async () => {
    const { ns, tile, chip } = await openFromChip();
    await push(tile, ns.update(ns.ids.speed, { state: 'unavailable' }));
    expect(tile.shadowRoot!.querySelector('liquid-home-choice')).toBeNull();
    expect(chip.disabled).toBe(true);
    const body = $(tile, 'button.body');
    expect(body).not.toBeNull();
    expect(tile.shadowRoot!.activeElement).toBe(body);
  });

  it('the options going empty: focus lands on the tile body button', async () => {
    const { ns, tile } = await openFromChip();
    await push(tile, ns.update(ns.ids.speed, { attributes: { options: [] } }));
    expect(tile.shadowRoot!.querySelector('liquid-home-choice')).toBeNull();
    expect(tile.shadowRoot!.activeElement).toBe($(tile, 'button.body'));
  });

  it('focus moved to another focusable element before the render: no rescue', async () => {
    const { ns, tile } = await openFromChip();
    const other = document.createElement('button');
    document.body.append(other);
    // The user tabs away right after the close, before the owner's render completes.
    tile.hass = ns.update(ns.ids.speed, { state: 'unavailable' });
    await Promise.resolve();
    expect(closed(tile)).toBe(true);
    other.focus();
    await settle(tile);
    await vi.advanceTimersByTimeAsync(0);
    expect(document.activeElement).toBe(other);
    expect(tile.shadowRoot!.activeElement).toBeNull();
  });

  it('an owner without a button.body (a badge) throws nothing and leaves focus alone', async () => {
    vi.useFakeTimers(FAKE_CLOCK);
    const ns = nsHass();
    const owner = document.createElement('div') as AnyEl;
    owner.attachShadow({ mode: 'open' }).innerHTML = '<div class="g-dark"><button class="pill">Speed</button></div>';
    owner.hass = ns.hass;
    owner.getBoundingClientRect = () => ({ top: 100, bottom: 144, left: 20, right: 320, width: 300, height: 44, x: 20, y: 100, toJSON() {} }) as DOMRect;
    document.body.append(owner);
    const pill = owner.shadowRoot!.querySelector('button') as HTMLButtonElement;
    const errors: unknown[] = [];
    const onRej = (e: PromiseRejectionEvent) => errors.push(e.reason);
    window.addEventListener('unhandledrejection', onRej);
    pill.focus();
    // A card's lease on the shared writer, fed with every hass as a tile does (it runs the list's refresh).
    const lease = new WriterLease<SelectWriter>(selectWriters, () => undefined);
    lease.get(ns.ids.speed).hass = ns.hass;
    openChoice(owner, ns.ids.speed, pill);
    const choice = owner.shadowRoot!.querySelector('liquid-home-choice') as AnyEl;
    await choice.updateComplete;
    pill.disabled = true;
    owner.hass = ns.update(ns.ids.speed, { state: 'unavailable' });
    lease.get(ns.ids.speed).observe(owner.hass);
    await settle(choice);
    await vi.advanceTimersByTimeAsync(0);
    window.removeEventListener('unhandledrejection', onRej);
    expect(owner.shadowRoot!.querySelector('liquid-home-choice')).toBeNull();
    expect(errors).toEqual([]);
    lease.release();
  });
});
