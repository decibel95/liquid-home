import type { HaConnectionEvent, HaConnectionLike, HassEntity, HassEntityRegistryEntry, HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../src/const';
import { foldKey } from '../../src/cards/device/card';
import type { DeviceHass } from '../../src/devices';
import { backup, bridge, formatEntityState, multisensor, outsideTemperature, outsideUnavailable, sun } from '../../test/cards/device/fixtures';
import type { SlotMount } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void };

/** Harness grounds per glass, as the other slots (CHO-14). */
const GROUND = { dark: 'transparent', light: '#e7e9ee' } as const;
const INK = { dark: 'rgba(235, 240, 248, 0.6)', light: 'rgba(16, 20, 27, 0.62)' } as const;

/**
 * Synthetic 24 h hourly series of the items-D fixture (15:00 yesterday to 14:00 today, the last value is the state;
 * gate 1 canvas items-D.md). Carbon dioxide, voltage and link quality are derived (prototype section 5). Outside
 * Temperature has one history point (research-demo section 4), so its line is flat.
 */
const SERIES: Record<string, number[]> = {
  temperature: [20.1, 19.8, 19.5, 19.2, 19.0, 18.9, 18.8, 18.9, 19.4, 20.0, 20.6, 21.0, 21.3, 21.6, 21.8, 21.9, 21.7, 21.5, 21.2, 21.0, 21.1, 21.2, 21.3, 21.4],
  humidity: [52, 53, 54, 55, 56, 57, 57, 56, 54, 52, 50, 49, 48, 47, 46, 46, 47, 47, 48, 49, 49, 48, 48, 48],
  pressure: [1016, 1016, 1015, 1015, 1015, 1014, 1014, 1014, 1014, 1013, 1013, 1013, 1013, 1013, 1012, 1012, 1012, 1012, 1013, 1013, 1013, 1013, 1013, 1013],
  illuminance: [380, 220, 60, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 12, 90, 180, 240, 300, 360, 330, 320],
  power: [4.8, 4.9, 4.8, 4.8, 5.1, 4.8, 4.8, 4.9, 4.8, 4.8, 4.8, 4.9, 9.6, 18.4, 6.2, 4.8, 4.8, 11.8, 24.0, 7.5, 4.9, 5.2, 9.8, 12.5],
  signal_strength: [-62, -63, -61, -62, -64, -62, -61, -63, -65, -64, -62, -61, -62, -63, -62, -60, -61, -62, -63, -62, -61, -62, -63, -62],
  carbon_dioxide: [520, 510, 500, 495, 490, 488, 486, 490, 540, 610, 680, 720, 700, 690, 660, 640, 650, 700, 760, 720, 690, 670, 650, 640],
  voltage: [229.8, 230.0, 230.4, 230.6, 230.9, 231.0, 231.1, 230.8, 230.2, 229.9, 229.7, 229.6, 229.9, 230.1, 230.3, 230.2, 230.0, 229.8, 229.5, 229.7, 229.9, 230.0, 230.1, 230.1],
  link_quality: [182, 180, 181, 179, 178, 180, 183, 181, 177, 176, 179, 180, 181, 182, 180, 178, 179, 180, 181, 180, 179, 181, 180, 180],
};

/** The series of an entity id, by the end of its object id (multisensor_temperature, bridge_signal_strength). */
function seriesOf(entityId: string): number[] | undefined {
  if (entityId === 'sensor.outside_temperature') return [15.6];
  const key = Object.keys(SERIES).find((k) => entityId.endsWith(`_${k}`) || entityId.endsWith(`_${k}_b`));
  return key ? SERIES[key] : undefined;
}

/**
 * A fake `hass.connection`: each `history/stream` subscribe answers after 120 ms with the entity's hourly series
 * ending now (a single value as one point 20 h back), as HA's first historical event. Nothing talks to HA.
 */
class DevConnection implements HaConnectionLike {
  subscribeMessage<T>(callback: (msg: T) => void, msg: { type: string; entity_ids?: string[] }): Promise<() => Promise<void>> {
    const id = msg.entity_ids?.[0];
    let live = true;
    if (id && msg.type === 'history/stream') {
      setTimeout(() => {
        if (!live) return;
        const now = Date.now();
        const rows = seriesOf(id) ?? [];
        const lu = (i: number) => (rows.length === 1 ? now - 20 * 3_600_000 : now - (rows.length - 1 - i) * 3_600_000) / 1000;
        callback({ states: { [id]: rows.map((v, i) => ({ s: String(v), lu: lu(i) })) } } as T);
      }, 120);
    }
    return Promise.resolve(async () => {
      live = false;
    });
  }
  sendMessagePromise<T>(): Promise<T> {
    return new Promise<T>(() => undefined);
  }
  addEventListener(_e: HaConnectionEvent, _l: () => void): void {}
  removeEventListener(_e: HaConnectionEvent, _l: () => void): void {}
}

/** The Multisensor again under its own device id, so one cell shows it opened while the first stays closed. */
function multisensorOpen(): DeviceHass {
  const base = multisensor();
  const states: Record<string, HassEntity> = {};
  const entities: Record<string, HassEntityRegistryEntry> = {};
  for (const [id, e] of Object.entries(base.entities ?? {})) {
    if (e.device_id !== 'multisensor') continue;
    entities[`${id}_b`] = { ...e, entity_id: `${id}_b`, device_id: 'multisensor_open' };
    if (base.states[id]) states[`${id}_b`] = { ...base.states[id], entity_id: `${id}_b` };
  }
  return { ...base, states, entities, devices: { multisensor_open: { ...base.devices!.multisensor, id: 'multisensor_open' } } };
}

/** The cells, in the order of the canvas boards DeviceCardDark and DeviceCardLight; `width` 320 draws the narrow card. */
const CELLS: { name: string; device: string; width?: number; make: () => DeviceHass; note: string }[] = [
  { name: 'multisensor', device: 'multisensor', make: multisensor, note: 'Multisensor, default (board card 3)' },
  { name: 'multisensor_open', device: 'multisensor_open', make: multisensorOpen, note: 'Multisensor, Configuration and Diagnostic open (board card 5)' },
  { name: 'multisensor_320', device: 'multisensor', width: 320, make: multisensor, note: 'Multisensor at 320 px (board card 4)' },
  { name: 'outside', device: 'outside', make: outsideTemperature, note: 'Outside Temperature (board card 1)' },
  { name: 'outside_320', device: 'outside', width: 320, make: outsideTemperature, note: 'Outside Temperature at 320 px (board card 2)' },
  { name: 'outside_unavailable', device: 'outside', make: outsideUnavailable, note: 'Every entity unavailable (board card 9)' },
  { name: 'bridge', device: 'bridge', make: bridge, note: 'Bridge, diagnostic only (board card 8)' },
  { name: 'sun', device: 'sun', make: sun, note: 'Sun, live test HA device' },
  { name: 'backup', device: 'backup', make: backup, note: 'Backup, live test HA device (event not shown)' },
];

/**
 * Dev harness slot of the device card (plan 2.7): the Multisensor closed and open, Outside Temperature, the
 * unavailable device, Bridge, Sun and Backup on dark and on light glass, with 24 h row sparklines from a fake
 * connection. `?device=<cell>` shows one cell only, `?glass=dark|light` one glass only (for screenshots).
 */
export const mount: SlotMount = (ctx) => {
  const params = new URLSearchParams(location.search);
  const only = params.get('device');
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  const cells = CELLS.filter((c) => !only || c.name === only);
  // The closed cell starts closed and the open cell open on every load (fold state is per browser session, GD11).
  try {
    for (const s of ['config', 'diagnostic']) {
      sessionStorage.removeItem(foldKey('multisensor', s));
      sessionStorage.setItem(foldKey('multisensor_open', s), '1');
    }
  } catch {
    // Storage blocked: both cells start closed.
  }
  const connection = new DevConnection();
  const cards: { card: Card; make: () => DeviceHass }[] = [];
  const build = (base: HomeAssistant, make: () => DeviceHass): HomeAssistant =>
    ({
      ...base,
      ...make(),
      config: { ...base.config, time_zone: 'Europe/Amsterdam', components: ['history'] },
      locale: { ...base.locale, time_zone: 'server' },
      formatEntityState,
      connection,
    }) as unknown as HomeAssistant;

  for (const glass of glasses) {
    const row = document.createElement('div');
    row.dataset.glass = glass;
    Object.assign(row.style, {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '24px',
      alignItems: 'flex-start',
      padding: '24px',
      borderRadius: '24px',
      background: GROUND[glass],
      width: '100%',
      boxSizing: 'border-box',
    });
    for (const cell of cells) {
      const figure = document.createElement('figure');
      figure.dataset.fixture = cell.name;
      Object.assign(figure.style, { margin: '0', display: 'flex', flexDirection: 'column', gap: '8px', width: `${cell.width ?? 400}px`, maxWidth: '100%' });
      const cap = document.createElement('figcaption');
      cap.textContent = `${cell.note} (${glass} glass)`;
      Object.assign(cap.style, { fontSize: '12px', color: INK[glass] });
      const card = document.createElement(TAGS.device) as Card;
      card.setConfig({ type: CARD_TYPES.device, device: cell.device, look: { glass } });
      card.hass = build(ctx.hass, cell.make);
      cards.push({ card, make: cell.make });
      figure.append(cap, card);
      row.append(figure);
    }
    ctx.container.append(row);
  }
  ctx.onHass((next) => {
    for (const c of cards) c.card.hass = build(next, c.make);
  });
};
