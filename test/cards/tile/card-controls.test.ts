import { describe, expect, it } from 'vitest';
import { defaultHold, defaultTap, domainOf, normalizeConfig, pruneConfig, sheetConfig } from '../../../src/cards/tile/config';

/** Plan 2.3.5 (P6-CHO-22 A): `card_controls` is the card map of the tile; a 0.5 object `controls` is still read. */

describe('card_controls (plan 2.3.5)', () => {
  it('reads card_controls and hands it to the opened card as its controls', () => {
    const n = normalizeConfig({ entity: 'light.a', card_controls: { modes: ['white'], effects: false } });
    expect(n.card_controls).toMatchObject({ modes: ['white'], effects: false });
    expect(n.controls).toBeUndefined();
    expect(sheetConfig(n).controls).toMatchObject({ modes: ['white'], effects: false });
    expect('card_controls' in sheetConfig(n)).toBe(false);
  });

  it('fan and media maps travel the same way', () => {
    const fan = normalizeConfig({ entity: 'fan.a', card_controls: { presets: false } });
    expect(sheetConfig(fan).controls).toMatchObject({ presets: false });
    const media = normalizeConfig({ entity: 'media_player.a', card_controls: { sources: false, sound_modes: false } });
    expect(sheetConfig(media).controls).toMatchObject({ sources: false, sound_modes: false });
  });

  it('a legacy object controls is still the card map and is not rewritten on open', () => {
    const raw = { entity: 'light.a', controls: { modes: ['white'] } };
    const before = JSON.stringify(raw);
    const n = normalizeConfig(raw);
    expect(JSON.stringify(raw)).toBe(before);
    expect(n.controls).toMatchObject({ modes: ['white'] });
    expect('card_controls' in n).toBe(false);
    expect(sheetConfig(n).controls).toMatchObject({ modes: ['white'] });
  });

  it('a string controls with a card map: both survive, the string stays the tile own', () => {
    const n = normalizeConfig({ entity: 'light.a', controls: 'slider', card_controls: { modes: ['colour'] } });
    expect(n.controls).toBe('slider');
    expect(n.card_controls).toMatchObject({ modes: ['colour'] });
    const s = sheetConfig(n);
    expect(s.controls).toMatchObject({ modes: ['colour'] });
  });

  it('both keys: card_controls wins and the legacy object is ignored', () => {
    const n = normalizeConfig({ entity: 'light.a', controls: { modes: ['white'] }, card_controls: { modes: ['colour'] } });
    expect(n.card_controls).toMatchObject({ modes: ['colour'] });
    expect(n.controls).toBeUndefined();
    expect(sheetConfig(n).controls).toMatchObject({ modes: ['colour'] });
  });

  it('migration round trip: a 0.5 config moved to card_controls normalizes to the same card options', () => {
    const old = normalizeConfig({ entity: 'light.a', controls: { modes: ['white', 'colour'], effects: false } });
    const moved = normalizeConfig({ entity: 'light.a', card_controls: { modes: ['white', 'colour'], effects: false } });
    expect(sheetConfig(moved)).toEqual(sheetConfig(old));
    expect(normalizeConfig(moved as never)).toEqual(moved);
  });

  it('picking the tile Controls string keeps the card map', () => {
    const n = normalizeConfig({ entity: 'light.a', card_controls: { modes: ['white'] }, controls: 'steps' });
    expect(n.card_controls).toMatchObject({ modes: ['white'] });
    expect(n.controls).toBe('steps');
  });

  it('prune drops default maps and keeps non-default ones', () => {
    expect(pruneConfig({ type: 'x', entity: 'fan.a', card_controls: { presets: true } } as never).card_controls).toBeUndefined();
    expect(pruneConfig({ type: 'x', entity: 'fan.a', card_controls: { presets: false } } as never).card_controls).toEqual({ presets: false });
    expect(pruneConfig({ type: 'x', entity: 'light.a', card_controls: { modes: ['white'] } } as never).card_controls).toEqual({ modes: ['white'] });
  });
});

describe('select tap and hold defaults (P6-CHO-11 A)', () => {
  const sel = { entity: 'select.a' };

  it('a select defaults to tap choice and hold more-info', () => {
    expect(defaultTap('select')).toBe('choice');
    expect(defaultHold('select')).toBe('more-info');
    const n = normalizeConfig(sel);
    expect(n.tap_action).toBe('choice');
    expect(n.hold_action).toBe('more-info');
  });

  it('an explicit hold on a select is kept', () => {
    expect(normalizeConfig({ ...sel, hold_action: 'none' }).hold_action).toBe('none');
  });

  it('prune keeps an explicit tap more-info on a select and drops tap choice', () => {
    expect(pruneConfig({ type: 'x', ...sel, tap_action: 'more-info' } as never).tap_action).toBe('more-info');
    expect(pruneConfig({ type: 'x', ...sel, tap_action: 'choice' } as never).tap_action).toBeUndefined();
    expect(pruneConfig({ type: 'x', ...sel, hold_action: 'more-info' } as never).hold_action).toBeUndefined();
  });

  it('an invalid tap string falls back per domain', () => {
    expect(normalizeConfig({ ...sel, tap_action: 'bogus' }).tap_action).toBe('choice');
    expect(normalizeConfig({ entity: 'light.a', tap_action: 'bogus' }).tap_action).toBe('sheet');
    expect(normalizeConfig({ entity: 'number.a', tap_action: 'bogus' }).tap_action).toBe('more-info');
  });

  it('choice is no default for any other domain, and no hold default either', () => {
    for (const d of ['light', 'cover', 'fan', 'media_player', 'sensor', 'lock', 'number', 'switch']) {
      const n = normalizeConfig({ entity: `${d}.a` });
      expect(n.tap_action).not.toBe('choice');
      expect(n.hold_action).toBeUndefined();
      expect(defaultHold(domainOf(n as never))).toBeUndefined();
    }
  });

  it('0.6 configs of other domains round trip unchanged', () => {
    for (const raw of [
      { entity: 'light.a', size: 'compact', controls: 'slider', tap_action: 'more-info' },
      { entity: 'cover.a', hold_action: 'more-info' },
      { entity: 'sensor.a', hours_to_show: 6, tap_action: 'none' },
      { entity: 'lock.a' },
    ]) {
      const n = normalizeConfig(raw);
      expect(normalizeConfig(n as never)).toEqual(n);
      expect(n.hold_action).toBe((raw as { hold_action?: string }).hold_action);
    }
  });
});
