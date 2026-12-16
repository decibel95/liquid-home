// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import '../../../src/index';
import { lightSheet } from '../../../src/cards/sheet/open';
import { normalizeConfig, pruneConfig, sheetConfig, hasSheetCard, defaultTap } from '../../../src/cards/tile/config';
import { normalizeConfig as normalizeBadge, sheetConfig as badgeSheetConfig } from '../../../src/cards/badge/config';
import { tileDomain } from '../../../src/cards/tile/text';
import { climateFace } from '../../../src/cards/tile/climate';
import { t } from '../../../src/i18n';
import { LANGUAGES } from '../../../src/i18n';
import { allFixtures, appliances, makeHass, mergeFixtures, APPLIANCE_IDS } from '../../../src/climate/demo/fixtures';

type AnyEl = HTMLElement & Record<string, any>;

const K = 'climate.keuken_airco';

function hassOf(language = 'en') {
  const f = mergeFixtures(allFixtures, appliances());
  return { ...makeHass(f), language, locale: { language }, themes: { darkMode: true } } as never;
}

function mount(tag: 'liquid-home-tile' | 'liquid-home-badge', cfg: Record<string, unknown>, hass = hassOf()) {
  const el = document.createElement(tag) as AnyEl;
  el.setConfig({ type: `custom:${tag}`, ...cfg });
  el.hass = hass;
  document.body.append(el);
  return el;
}

const root = (el: AnyEl) => el.shadowRoot!;
const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

afterEach(() => {
  lightSheet()?.close();
  document.body.innerHTML = '';
});

describe('Home tile config for climate-like entities', () => {
  it('reads climate, water_heater and humidifier as the climate domain, with the dial as its card', () => {
    for (const id of [K, APPLIANCE_IDS.waterHeater, APPLIANCE_IDS.humidifier]) {
      expect(tileDomain(id)).toBe('climate');
      expect(hasSheetCard('climate')).toBe(true);
      expect(defaultTap('climate')).toBe('sheet');
      expect(normalizeConfig({ entity: id }).tap_action).toBe('sheet');
      expect(sheetConfig(normalizeConfig({ entity: id }) as never)).toMatchObject({ type: 'custom:liquid-climate-card', entity: id });
    }
  });

  it('keeps the dial options and the Home look, and prunes the defaults again', () => {
    const cfg = normalizeConfig({ entity: K, name: 'Keuken', look: { glass: 'dark' } });
    expect(cfg.look).toMatchObject({ glass: 'dark', blur: 30, motion: 'rich' });
    expect(cfg).toMatchObject({ name: 'Keuken', write_hold: 10, controls: { fan: true, presets: true } });
    expect(pruneConfig(cfg)).toEqual({ type: 'custom:liquid-home-tile', entity: K, name: 'Keuken', look: { glass: 'dark' }, config_version: 1 });
  });

  it('the badge sheet config is the dial too', () => {
    expect(badgeSheetConfig(normalizeBadge({ entity: K }))).toMatchObject({ type: 'custom:liquid-climate-card', entity: K });
  });
});

describe('Home tile face', () => {
  it('shows the current temperature, the mode and the target like the climate tile', async () => {
    const tile = mount('liquid-home-tile', { entity: K });
    await tile.updateComplete;
    const sub = text(root(tile).querySelector('.sub'));
    expect(sub).toMatch(/inside/);
    expect(sub).toContain('21.0°');
    expect(text(root(tile).querySelector('.val'))).toBe('19.5°');
    expect(root(tile).querySelector('article')!.getAttribute('aria-label')).toBe('Keuken Airco climate');
  });

  it('names a water heater and a humidifier by their kind', async () => {
    const heater = mount('liquid-home-tile', { entity: APPLIANCE_IDS.waterHeater });
    const humid = mount('liquid-home-tile', { entity: APPLIANCE_IDS.humidifier });
    await heater.updateComplete;
    await humid.updateComplete;
    expect(root(heater).querySelector('article')!.getAttribute('aria-label')).toMatch(/water heater$/);
    expect(root(humid).querySelector('article')!.getAttribute('aria-label')).toMatch(/humidifier$/);
  });

  it('says so when the entity is unavailable or missing', async () => {
    const hass = hassOf() as any;
    hass.states[K] = { ...hass.states[K], state: 'unavailable' };
    const gone = mount('liquid-home-tile', { entity: 'climate.nope' }, hass);
    const dead = mount('liquid-home-tile', { entity: K }, hass);
    await gone.updateComplete;
    await dead.updateComplete;
    expect(text(root(gone).querySelector('.sub'))).toContain('climate.nope');
    expect(text(root(dead).querySelector('.sub'))).toBe('Unavailable');
  });

  it('does not crash on the tile row-control strings and still shows the face', async () => {
    for (const controls of ['none', 'steps', 'slider']) {
      const tile = mount('liquid-home-tile', { entity: K, controls });
      await tile.updateComplete;
      expect(text(root(tile).querySelector('.sub'))).toContain('21.0°');
      expect(text(root(tile).querySelector('.val'))).toBe('19.5°');
    }
  });

  it('follows its temperature sensor', async () => {
    const hass = hassOf() as any;
    hass.states['sensor.own'] = { entity_id: 'sensor.own', state: '18.5', attributes: { unit_of_measurement: '°C' } };
    const tile = mount('liquid-home-tile', { entity: K, temperature_sensor: 'sensor.own' }, hass);
    await tile.updateComplete;
    expect(text(root(tile).querySelector('.sub'))).toContain('18.5°');
  });
});

describe('Home tile and badge open the climate dial in the sheet', () => {
  it('tile: a tap on the body opens the dial with its config', async () => {
    const tile = mount('liquid-home-tile', { entity: K, name: 'Keuken' });
    await tile.updateComplete;
    (root(tile).querySelector('button.body') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    const sheet = lightSheet()!;
    expect(sheet.isOpen).toBe(true);
    expect(sheet.owner).toBe(tile);
    const dial = sheet.shadowRoot!.querySelector('liquid-climate-card') as AnyEl;
    expect(dial).not.toBeNull();
    expect(dial._config).toMatchObject({ entity: K, name: 'Keuken' });
    // The dial has its own History button: the sheet header adds none.
    expect(sheet.shadowRoot!.querySelector('button.history')).toBeNull();
  });

  it('badge: tap_action sheet opens the dial for a water heater and a humidifier', async () => {
    for (const id of [APPLIANCE_IDS.waterHeater, APPLIANCE_IDS.humidifier]) {
      const badge = mount('liquid-home-badge', { entity: id, tap_action: 'sheet' });
      await badge.updateComplete;
      (root(badge).querySelector('button.badge') as HTMLButtonElement).click();
      await new Promise((r) => setTimeout(r, 0));
      const sheet = lightSheet()!;
      expect(sheet.isOpen).toBe(true);
      expect((sheet.shadowRoot!.querySelector('liquid-climate-card') as AnyEl)._config.entity).toBe(id);
      sheet.close();
      badge.remove();
    }
  });

  it('the dial closes the sheet when it leaves for History', async () => {
    const tile = mount('liquid-home-tile', { entity: K });
    await tile.updateComplete;
    (root(tile).querySelector('button.body') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    const sheet = lightSheet()!;
    sheet.shadowRoot!.querySelector('liquid-climate-card')!.dispatchEvent(new CustomEvent('liquid-climate-close', { bubbles: true, composed: true }));
    expect(sheet.isOpen).toBe(false);
  });

  it('badge: the value is the current figure in the climate badge words', async () => {
    const badge = mount('liquid-home-badge', { entity: K });
    await badge.updateComplete;
    expect(text(root(badge).querySelector('.v'))).toBe('21.0°');
    expect(root(badge).querySelector('button')!.getAttribute('aria-label')).toBe('Keuken Airco: 21.0°');
  });

  it('badge: missing and unavailable entities read as unavailable', async () => {
    const hass = hassOf() as any;
    hass.states[K] = { ...hass.states[K], state: 'unavailable' };
    const badge = mount('liquid-home-badge', { entity: K }, hass);
    await badge.updateComplete;
    expect(root(badge).querySelector('button')!.className).toContain('k-unavailable');
    const gone = mount('liquid-home-badge', { entity: 'climate.nope' }, hass);
    await gone.updateComplete;
    expect(root(gone).querySelector('button')!.className).toContain('k-unavailable');
  });
});

describe('words in every language', () => {
  it('the climate tile words resolve in en nl de fr es it and pl, without a new key', () => {
    for (const language of [...LANGUAGES, 'pl']) {
      const h = { language, locale: { language } };
      for (const key of ['climate.tile.ariaTile', 'climate.tile.ariaWaterHeater', 'climate.tile.ariaHumidifier', 'climate.tile.ariaDehumidifier', 'climate.tile.insideSub', 'climate.tile.currentSub']) {
        expect(t(h, key, { name: 'X', word: 'W', temp: '1°' }), `${language} ${key}`).not.toBe(key);
      }
    }
  });
});

describe('Home tile face: the blank before the unit follows Home Assistant', () => {
  const face = (language: string, id: string) => {
    const hass = hassOf(language) as never as { states: Record<string, never> };
    return climateFace(hass as never, hass.states[id], 'dark', id);
  };

  it('a humidifier: "45 %" in German, "45%" in Dutch, current figure and target', () => {
    const de = face('de', APPLIANCE_IDS.humidifier);
    expect([de.figure, de.target]).toEqual(['45 %', '65 %']);
    const nl = face('nl', APPLIANCE_IDS.humidifier);
    expect([nl.figure, nl.target]).toEqual(['45%', '65%']);
  });

  it('a climate keeps the bare degree sign, the target too', () => {
    const f = face('de', K);
    expect(f.figure).toBe('21,0°');
    expect(f.target).not.toMatch(/\s/);
  });

  it('a range target takes the common.range words and the unit once', () => {
    const hass = hassOf('en') as never as { states: Record<string, { attributes: Record<string, unknown>; state: string }> };
    const s = hass.states[K];
    const dual = { ...s, state: 'heat_cool', attributes: { ...s.attributes, hvac_modes: ['off', 'heat_cool'], supported_features: 2, target_temp_low: 20, target_temp_high: 24, temperature: null } } as never;
    expect(climateFace(hass as never, dual, 'dark', K).target).toBe('20.0\u201324.0°');
  });
});
