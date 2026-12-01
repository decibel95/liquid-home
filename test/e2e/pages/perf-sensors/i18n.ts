import { createI18n, flatten, type I18nHass } from '@decibel95/liquid-core';
import en from '../../../../src/i18n/locales/en.json';
import sensor from '../../../../src/cards/sensor/i18n/en.json';
import device from '../../../../src/cards/device/i18n/en.json';

/**
 * The real-device perf page (D-16) swaps src/i18n/index.ts for this module: the same `t()` over core createI18n, with the
 * English strings of the product, the sensor card and the device card only. The page needs no other language and no
 * other card's strings, and the 150 KB limit of the page counts every one of them.
 */
const I18N = createI18n([{ en: flatten(en) }, { en: flatten(sensor, 'sensor.') }, { en: flatten(device, 'device.') }]);

export function t(hass: unknown, key: string, vars?: Record<string, string | number>): string {
  return I18N.t(hass as I18nHass, key, vars);
}
