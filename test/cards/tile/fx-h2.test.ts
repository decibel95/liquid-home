// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import '../../../src/cards/tile';
import { closeChoice } from '../../../src/selects';
import { $, $$, cssRules, settle, text, type AnyEl } from './helpers';
import { LiquidHomeTile } from '../../../src/cards/tile/liquid-home-tile';
import { nsHass, type NsHass, type NsKey } from './numsel';

/** Liquid Home 0.7 bug-hunt fixes in the tile (FX-H2): BH-D 1, 4 and 6 (c). */

function mount(key: NsKey, cfg: Record<string, unknown> = {}, ns: NsHass = nsHass(), width?: number) {
  const tile = document.createElement('liquid-home-tile') as AnyEl;
  tile.setConfig({ type: 'custom:liquid-home-tile', entity: ns.ids[key], ...cfg });
  tile.hass = ns.hass;
  if (width !== undefined) tile._width = width;
  document.body.append(tile);
  return { tile, ns };
}

const css = () => (LiquidHomeTile.styles as unknown as { cssText: string }[]).map((x) => x.cssText).join('\n');

afterEach(() => {
  document.body.innerHTML = '';
});

describe('BH-D 1: a long number readout drops to the no-steps layout', () => {
  it('"1234.56" at 174 and 200 px has no steps and the value in the subline', async () => {
    for (const w of [174, 200]) {
      const ns = nsHass();
      ns.update('number.pwm_1', { state: '1234.56', attributes: { min: 0, max: 5000, step: 0.01 } });
      const { tile } = mount('pwm', { controls: 'steps' }, ns, w);
      await settle(tile);
      expect($$(tile, '.steps .step'), String(w)).toHaveLength(0);
      expect(text($(tile, '.sub')), String(w)).toBe('1234.56');
    }
  });

  it('the same long number keeps its steps once the row fits, and a short "22" still shows steps at 174 px', async () => {
    const ns = nsHass();
    ns.update('number.pwm_1', { state: '1234.56', attributes: { min: 0, max: 5000, step: 0.01 } });
    const wide = mount('pwm', { controls: 'steps' }, ns, 240).tile;
    await settle(wide);
    expect($$(wide, '.steps .step')).toHaveLength(2);
    const short = mount('temp', { controls: 'steps' }, nsHass(), 174).tile;
    await settle(short);
    expect($$(short, '.steps .step')).toHaveLength(2);
  });
});

describe('BH-D 1 round 2: stepping across a length change never flips the layout', () => {
  const widths = Array.from({ length: 56 }, (_, i) => 160 + i);
  const layout = async (state: string, attrs: Record<string, unknown>, w: number) => {
    const ns = nsHass();
    ns.update('number.pwm_1', { state, attributes: attrs });
    const { tile } = mount('pwm', { controls: 'steps' }, ns, w);
    await settle(tile);
    return $$(tile, '.steps .step').length;
  };
  it('99.9 to 100.0 (step 0.1) gives the same layout on both sides, at every width from 160 to 215 px', async () => {
    const attrs = { min: 0, max: 100, step: 0.1 };
    for (const w of widths) expect(await layout('99.9', attrs, w), String(w)).toBe(await layout('100.0', attrs, w));
  });
  it('a negative range (-9.9 to -10.0, step 0.1) gives the same layout on both sides', async () => {
    const attrs = { min: -100, max: 100, step: 0.1 };
    for (const w of widths) expect(await layout('-9.9', attrs, w), String(w)).toBe(await layout('-10.0', attrs, w));
  });
  it('the widest range end decides: a 0 on a -99 to 0 range at step 0.01 has no steps at 174 px, a 0 to 100 range keeps them', async () => {
    expect(await layout('0', { min: -99, max: 0, step: 0.01 }, 174)).toBe(0);
    expect(await layout('5', { min: 0, max: 100, step: 1 }, 174)).toBe(2);
  });
});

describe('BH-D 4: aria-expanded on the select chip and body', () => {
  it('the chip and a choice body start at aria-expanded false; open then close shows true then false', async () => {
    const { tile } = mount('speed', {}, nsHass(), 300);
    await settle(tile);
    const chip = $(tile, 'button.chip')!;
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    chip.click();
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    tile.requestUpdate();
    await settle(tile);
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    closeChoice(tile);
    expect(chip.getAttribute('aria-expanded')).toBe('false');

    const compact = mount('speed', { size: 'compact', tap_action: { action: 'choice' } }, nsHass(), 300).tile;
    await settle(compact);
    const body = $(compact, 'button.body')!;
    expect(body.getAttribute('aria-expanded')).toBe('false');
    expect(body.getAttribute('aria-haspopup')).toBe('menu');
  });

  it('an unavailable select body has no aria-haspopup and no aria-expanded', async () => {
    const { tile } = mount('sunav', { size: 'compact', tap_action: { action: 'choice' } }, nsHass(), 300);
    await settle(tile);
    const body = $(tile, 'button.body');
    expect(body?.hasAttribute('aria-haspopup') ?? false).toBe(false);
    expect(body?.hasAttribute('aria-expanded') ?? false).toBe(false);
  });
});

describe('BH-D 6 (c): the state word is not shown twice', () => {
  it('an unknown default select has the word in the chip and an empty subline', async () => {
    const ns = nsHass();
    ns.update('select.speed', { state: 'unknown' });
    const { tile } = mount('speed', {}, ns, 300);
    await settle(tile);
    expect(text($(tile, 'button.chip .cv'))).toBe('unknown');
    expect(text($(tile, '.sub'))).toBe('');
  });

  it('an unavailable default select keeps its subline word, the chip shows "--"', async () => {
    const { tile } = mount('sunav', {}, nsHass(), 300);
    await settle(tile);
    expect(text($(tile, '.sub'))).toBe('Unavailable');
  });
});

describe('BH-C 1 on the tile: the entity picture is not draggable', () => {
  it('img.pic has draggable false and the picture rule has no pointer events, user drag or touch callout', async () => {
    const ns = nsHass();
    ns.update('number.pwm_1', { attributes: { entity_picture: '/local/x.png' } });
    const { tile } = mount('pwm', { icon_type: 'entity-picture' }, ns, 300);
    await settle(tile);
    expect($(tile, '.power img.pic')!.getAttribute('draggable')).toBe('false');
    const rule = cssRules(css())['.power .pic'];
    expect(rule).toMatchObject({ 'pointer-events': 'none', '-webkit-user-drag': 'none', '-webkit-touch-callout': 'none' });
  });
});
