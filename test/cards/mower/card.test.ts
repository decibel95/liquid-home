// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { parseColor, rgba, thresholdColour, TINT, type HassEntity } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { LH_ICONS } from '../../../src/icons';
import { migrateConfig } from '../../../src/migrate';
import { defaultConfig, normalizeConfig, pruneConfig, LiquidHomeMowerCard } from '../../../src/cards/mower';
import { MOWER_BATTERY_ID, MOWER_ID, batterySensor, mowerIn } from '../vacuum/fixtures';
import { fakeHa, mountRobot, q, qa, text } from '../vacuum/helpers';

afterEach(() => {
  document.body.innerHTML = '';
});

const mount = async (m: HassEntity, config: Record<string, unknown> = {}, battery: string | null = '64', opts: { fail?: boolean; language?: string } = {}) => {
  const { ha, calls } = fakeHa([m, ...(battery === null ? [] : [batterySensor(MOWER_BATTERY_ID, battery)])], opts);
  const card = await mountRobot(TAGS.mower, { type: CARD_TYPES.mower, entity: m.entity_id, ...config }, ha);
  return { card, ha, calls };
};
const act = (card: HTMLElement, action: string) => card.shadowRoot!.querySelector<HTMLButtonElement>(`[data-action=${action}]`);
const tick = async (card: { updateComplete: Promise<boolean> }) => {
  await new Promise((r) => setTimeout(r, 0));
  await card.updateComplete;
};

describe('mower card config', () => {
  it('registers the tag and has the documented defaults, without a fan option', () => {
    expect(customElements.get(TAGS.mower)).toBe(LiquidHomeMowerCard);
    expect(defaultConfig).toEqual({ type: CARD_TYPES.mower, entity: '', size: 'default', dock: true, battery: true, look: { glass: 'theme', blur: 30, motion: 'rich' }, config_version: 1 });
  });

  it('checks its entity option', () => {
    const card = new LiquidHomeMowerCard();
    expect(() => card.setConfig({ entity: 'vacuum.a' })).toThrow('lawn_mower.*');
    expect(() => card.setConfig({ entity: MOWER_ID })).not.toThrow();
  });

  it('normalises and prunes', () => {
    expect(normalizeConfig({ entity: MOWER_ID })).toEqual({ type: CARD_TYPES.mower, entity: MOWER_ID, name: undefined, size: 'default', dock: true, battery: true, battery_entity: undefined, look: defaultConfig.look, config_version: 1 });
    expect(normalizeConfig({ entity: MOWER_ID, size: 'x', dock: 'yes', battery: 0, battery_entity: 'oops' })).toMatchObject({ size: 'default', dock: true, battery: true, battery_entity: undefined });
    expect(normalizeConfig({ entity: 'vacuum.a' }).entity).toBe('');
    expect(pruneConfig(normalizeConfig({ entity: MOWER_ID }))).toEqual({ type: CARD_TYPES.mower, entity: MOWER_ID, config_version: 1 });
    expect(pruneConfig(normalizeConfig({ entity: MOWER_ID, size: 'compact', dock: false, battery: false, battery_entity: 'sensor.b' }))).toEqual({
      type: CARD_TYPES.mower,
      entity: MOWER_ID,
      size: 'compact',
      dock: false,
      battery: false,
      battery_entity: 'sensor.b',
      config_version: 1,
    });
    expect(migrateConfig({ type: CARD_TYPES.mower }).config_version).toBe(1);
  });

  it('offers a stub config of its own type', () => {
    expect(LiquidHomeMowerCard.getStubConfig(undefined)).toEqual({ type: CARD_TYPES.mower, entity: 'lawn_mower.example', config_version: 1 });
    expect(LiquidHomeMowerCard.getStubConfig({ states: { 'vacuum.a': {}, 'lawn_mower.back': {} } } as never)).toMatchObject({ entity: 'lawn_mower.back' });
  });
});

describe('mower card', () => {
  it('draws the sprout glyph, the name and the state with the battery', async () => {
    const { card } = await mount(mowerIn('docked'));
    expect(q(card, '.power path')!.getAttribute('d')).toBe(LH_ICONS.sprout);
    expect(text(q(card, '.name'))).toBe('Demo lawn mower');
    expect(text(q(card, '.sub'))).toBe('Docked, battery 64%');
    expect(q(card, 'article.tile')!.classList.contains('default')).toBe(true);
  });

  it('has no fan chip even for an entity that lists fan speeds', async () => {
    const { card } = await mount(mowerIn('mowing', { fan_speed_list: ['a', 'b'], supported_features: 255 }));
    expect(q(card, '.chip')).toBeNull();
    expect(qa(card, '.r2 > *').length).toBe(2);
  });

  it('tints mowing and returning neutral, error alert, docked and paused plain (P7-COL-3)', async () => {
    for (const glass of ['dark', 'light'] as const) {
      for (const [state, tint] of [['mowing', 'normal'], ['returning', 'normal'], ['error', 'alert'], ['docked', null], ['paused', null]] as const) {
        const { card } = await mount(mowerIn(state), { look: { glass } });
        const slot = q(card, '.power')!;
        if (tint === null) expect(slot.style.background, `${glass} ${state}`).toBe('');
        else {
          expect(parseColor(slot.style.background), `${glass} ${state}`).toEqual(parseColor(rgba(thresholdColour(tint, glass), TINT.tile)));
          expect(slot.style.color).toBe('var(--lc-bright)');
        }
        document.body.innerHTML = '';
      }
    }
  });

  it('warns on an error and dims when unavailable', async () => {
    const { card } = await mount(mowerIn('error'));
    expect(text(q(card, '.sub'))).toBe('Error');
    expect(q(card, '.sub')!.classList.contains('err')).toBe(true);
    document.body.innerHTML = '';
    const { card: un } = await mount(mowerIn('unavailable'));
    expect(q(un, 'article.tile')!.classList.contains('una')).toBe(true);
    for (const b of qa(un, '.r2 button')) expect((b as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows Start and Dock while docked, Dock disabled', async () => {
    const { card } = await mount(mowerIn('docked'));
    expect(act(card, 'start')!.getAttribute('aria-label')).toBe('Start mowing with Demo lawn mower');
    expect(act(card, 'start')!.disabled).toBe(false);
    expect(act(card, 'dock')!.getAttribute('aria-label')).toBe('Send Demo lawn mower to its dock');
    expect(act(card, 'dock')!.disabled).toBe(true);
  });

  it('shows Pause while mowing, and no pause or stop button without the PAUSE feature', async () => {
    const { card } = await mount(mowerIn('mowing'));
    expect(act(card, 'pause')!.getAttribute('aria-label')).toBe('Pause Demo lawn mower');
    expect(act(card, 'dock')!.disabled).toBe(false);
    document.body.innerHTML = '';
    const { card: noPause } = await mount(mowerIn('mowing', { supported_features: 1 + 4 }));
    expect(act(noPause, 'pause')).toBeNull();
    expect(act(noPause, 'stop')).toBeNull();
    expect(act(noPause, 'start')).toBeNull();
    expect(act(noPause, 'dock')).not.toBeNull();
  });

  it('hides the dock button with its option or without the DOCK feature', async () => {
    expect(act((await mount(mowerIn('mowing'), { dock: false })).card, 'dock')).toBeNull();
    document.body.innerHTML = '';
    expect(act((await mount(mowerIn('mowing', { supported_features: 3 }))).card, 'dock')).toBeNull();
  });

  it.each([
    ['docked', 'start', 'start_mowing'],
    ['paused', 'start', 'start_mowing'],
    ['mowing', 'pause', 'pause'],
    ['mowing', 'dock', 'dock'],
  ])('%s: the %s button calls lawn_mower.%s', async (state, action, service) => {
    const { card, calls } = await mount(mowerIn(state));
    act(card, action)!.click();
    await tick(card);
    expect(calls).toEqual([{ domain: 'lawn_mower', service, data: { entity_id: MOWER_ID } }]);
  });

  it('is one row in compact, with the slot starting and pausing', async () => {
    const { card, calls } = await mount(mowerIn('docked'), { size: 'compact' });
    expect(q(card, '.r2')).toBeNull();
    expect(text(q(card, '.sub'))).toBe('Docked, 64%');
    (q(card, 'button.power') as HTMLButtonElement).click();
    await tick(card);
    expect(calls).toEqual([{ domain: 'lawn_mower', service: 'start_mowing', data: { entity_id: MOWER_ID } }]);
    document.body.innerHTML = '';
    const m = await mount(mowerIn('mowing'), { size: 'compact' });
    expect((q(m.card, 'button.power') as HTMLButtonElement).getAttribute('aria-label')).toBe('Pause Demo lawn mower');
    document.body.innerHTML = '';
    const none = await mount(mowerIn('mowing', { supported_features: 5 }), { size: 'compact' });
    expect(q(none.card, 'button.power')).toBeNull();
  });

  it('shows no battery without a sensor, with the option off, and reads battery_entity first', async () => {
    expect(text(q((await mount(mowerIn('docked'), {}, null)).card, '.sub'))).toBe('Docked');
    document.body.innerHTML = '';
    expect(text(q((await mount(mowerIn('docked'), { battery: false })).card, '.sub'))).toBe('Docked');
    document.body.innerHTML = '';
    const { ha } = fakeHa([mowerIn('docked'), batterySensor(MOWER_BATTERY_ID, '64'), batterySensor('sensor.mower_pack', '9')]);
    const card = await mountRobot(TAGS.mower, { entity: MOWER_ID, battery_entity: 'sensor.mower_pack' }, ha);
    expect(text(q(card, '.sub'))).toBe('Docked, battery 9%');
  });

  it('notifies when HA refuses a call', async () => {
    const { card } = await mount(mowerIn('docked'), {}, '64', { fail: true });
    const notes: string[] = [];
    card.addEventListener('hass-notification', (e) => notes.push((e as CustomEvent).detail.message));
    act(card, 'start')!.click();
    await tick(card);
    expect(notes).toEqual(['Command failed']);
  });

  it('says so when the entity does not exist', async () => {
    const { ha } = fakeHa([]);
    const card = await mountRobot(TAGS.mower, { entity: 'lawn_mower.gone' }, ha);
    expect(text(q(card, '.sub'))).toBe('Entity not found: lawn_mower.gone');
  });

  it.each([
    ['nl', 'Docked, batterij 64%'],
    ['de', 'Docked, Akku 64 %'],
    ['fr', 'Docked, batterie 64 %'],
    ['es', 'Docked, batería 64%'],
    ['it', 'Docked, batteria 64%'],
  ])('speaks %s', async (language, sub) => {
    const { card } = await mount(mowerIn('docked'), {}, '64', { language });
    expect(text(q(card, '.sub'))).toBe(sub);
  });
});
