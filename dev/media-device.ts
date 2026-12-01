import type { HomeAssistant } from '@decibel95/liquid-core';
import { FakeHistoryConnection, type RawRow } from '../test/cards/sensor/fake-connection';
import { formatEntityState, multisensor, outsideTemperature } from '../test/cards/device/fixtures';
import type { DeviceHass } from '../src/devices';

/**
 * The device card of the media scenes: the Multisensor and Outside Temperature fixtures with 24 h hourly series served
 * by a fake connection (the series of dev/slots/device.ts, gate 1 items-D; carbon dioxide, voltage and link quality are
 * derived). Outside Temperature has one history point, so its line is flat. Nothing talks to Home Assistant.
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

const HOUR = 3_600_000;

/** The raw rows of an entity: its series hourly, the last one now; a flat sensor one row 20 h back. */
function rowsOf(entityId: string, now: number): RawRow[] | undefined {
  if (entityId === 'sensor.outside_temperature') return [{ t: now - 20 * HOUR, s: '15.6' }];
  const key = Object.keys(SERIES).find((k) => entityId.endsWith(`_${k}`));
  return key ? SERIES[key].map((v, i, all) => ({ t: now - (all.length - 1 - i) * HOUR, s: String(v) })) : undefined;
}

/** The device scenes: the Multisensor (default, sections closed) and Outside Temperature (the battery pill). */
export const DEVICES = { multisensor: { id: 'multisensor', make: multisensor }, outside: { id: 'outside', make: outsideTemperature } } as const;

/** A hass for one device fixture over `base`, with the history of its entities. */
export function deviceHass(base: HomeAssistant, make: () => DeviceHass): HomeAssistant {
  const fixture = make();
  const now = Date.now();
  const raw: Record<string, RawRow[]> = {};
  for (const id of Object.keys(fixture.states)) {
    const rows = rowsOf(id, now);
    if (rows) raw[id] = rows;
  }
  return {
    ...base,
    ...fixture,
    config: { ...base.config, time_zone: 'Europe/Amsterdam', components: ['history'] },
    locale: { ...base.locale, time_zone: 'server' },
    formatEntityState,
    connection: new FakeHistoryConnection({ raw }),
  } as unknown as HomeAssistant;
}
