// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { CARD_TYPES, TAGS } from '../../../src/const';
import '../../../src/cards/device';
import { defaultConfig, normalizeConfig, pruneConfig } from '../../../src/cards/device/config';
import { LiquidHomeDeviceCard } from '../../../src/cards/device/card';
import { cardHass, multisensor } from './helpers';

describe('device card config (plan section 4)', () => {
  it('is registered under its tag', () => {
    expect(customElements.get(TAGS.device)).toBe(LiquidHomeDeviceCard);
  });

  it('fills the defaults and prunes them again', () => {
    const cfg = normalizeConfig({ device: 'abc' });
    expect(cfg).toMatchObject({ type: CARD_TYPES.device, show_diagnostic: true, show_hidden: false, sparklines: true, config_version: 1, look: { glass: 'theme', blur: 30, motion: 'rich' } });
    expect(pruneConfig(cfg)).toEqual({ type: defaultConfig.type, device: 'abc', config_version: 1 });
  });

  it('checks every option: unknown values fall back to the default', () => {
    const cfg = normalizeConfig({ device: 'abc', name: '  ', show_diagnostic: 'no', sparklines: 0, look: { glass: 'pink', blur: -1, motion: 'fast' } });
    expect(cfg).toMatchObject({ name: undefined, show_diagnostic: true, sparklines: true, look: { glass: 'theme', blur: 30, motion: 'rich' } });
    expect(normalizeConfig({ device: 'abc', look: { blur: '12' } }).look.blur).toBe(12);
  });

  it('stub config: the first device that has entities', () => {
    const hass = cardHass(multisensor());
    const stub = LiquidHomeDeviceCard.getStubConfig(hass);
    expect(stub).toEqual({ type: CARD_TYPES.device, device: 'multisensor', config_version: 1 });
  });
});
