import { vi } from 'vitest';
import type { HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import type { LiquidHomeDeviceCard } from '../../../src/cards/device/card';
import type { makeDeviceHass } from '../../devices/fixtures';
import { FakeConnection } from './fake-connection';
import { formatEntityState } from './fixtures';

/** Device card test helpers: the fixtures live in fixtures.ts (vitest-free, shared with the dev harness). */
export * from './fixtures';

/** A full hass for the card: the device hass plus formatEntityState, a fake connection and the HA zone. */
export function cardHass(device: ReturnType<typeof makeDeviceHass>, connection = new FakeConnection()): HomeAssistant & { connection: FakeConnection } {
  return {
    ...device,
    config: { unit_system: { temperature: '°C' }, time_zone: 'Europe/Amsterdam', components: ['history'] },
    locale: { language: 'en', time_zone: 'server', time_format: '24' },
    formatEntityState,
    callService: vi.fn(async () => undefined),
    connection,
  } as unknown as HomeAssistant & { connection: FakeConnection };
}

/** Mounts a device card with `config` on `hass` and waits for it to render. */
export async function mount(hass: HomeAssistant, config: Record<string, unknown>): Promise<LiquidHomeDeviceCard> {
  const card = document.createElement(TAGS.device) as LiquidHomeDeviceCard;
  card.setConfig({ type: CARD_TYPES.device, look: { glass: 'dark' }, ...config });
  card.hass = hass;
  document.body.append(card);
  await settle(card);
  return card;
}

/** Waits until the card has no update pending (row sparklines can ask for one after the first render). */
export async function settle(card: LiquidHomeDeviceCard): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await card.updateComplete;
    await Promise.resolve();
  }
}

export const $ = <T extends Element = HTMLElement>(card: Element, sel: string): T | null => card.shadowRoot!.querySelector<T>(sel);
export const $$ = <T extends Element = HTMLElement>(card: Element, sel: string): T[] => [...card.shadowRoot!.querySelectorAll<T>(sel)];

/** The row names of a panel, in order. */
export const rowNames = (panel: Element): string[] => [...panel.querySelectorAll('.mitem .mlabel')].map((e) => e.textContent!.trim());

/** The panel whose group label is `label`. */
export const panel = (card: Element, label: string): HTMLElement | null => $(card, `.mpanel[aria-label="${label}"]`);
