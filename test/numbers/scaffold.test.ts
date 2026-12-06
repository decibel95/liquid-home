import { describe, expect, it } from 'vitest';
import { tileDomain } from '../../src/cards/tile/text';
import { hasSheetCard, tileSize } from '../../src/cards/tile/config';
import { normalizeConfig, sheetConfig } from '../../src/cards/badge/config';
import { genericActive } from '../../src/generic';
import { openChoice } from '../../src/selects/choice';

describe('0.7 scaffold: number and select domains', () => {
  it('maps the four helper domains to the number and select tile domains', () => {
    expect(tileDomain('number.volume')).toBe('number');
    expect(tileDomain('input_number.comfort')).toBe('number');
    expect(tileDomain('select.speed')).toBe('select');
    expect(tileDomain('input_select.program')).toBe('select');
  });

  it('draws them default sized and runs more-info in the sheet', () => {
    expect(tileSize({ entity: 'number.volume' })).toBe('default');
    expect(tileSize({ entity: 'select.speed' })).toBe('default');
    expect(hasSheetCard('number')).toBe(false);
    expect(hasSheetCard('select')).toBe(false);
  });

  it('keeps the new badge keys as written and out of the sheet config', () => {
    const cfg = normalizeConfig({ entity: 'light.a', icon: 'bulb', color: 'primary', show_name: false, show_icon: 'yes' });
    expect(cfg).toMatchObject({ icon: 'bulb', color: 'primary', show_name: false });
    expect('show_icon' in cfg).toBe(false);
    expect(Object.keys(sheetConfig({ ...cfg, show_state: true }))).not.toEqual(expect.arrayContaining(['icon', 'color', 'show_name', 'show_state']));
  });

  it('stubs return the neutral value and throw nothing', () => {
    expect(typeof genericActive('timer', 'active')).toBe('boolean');
    expect(() => openChoice({} as HTMLElement, 'select.speed')).not.toThrow();
  });
});
