// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { ICONS, PALETTE, STATUS_COLORS, UNAVAILABLE_POWER_OPACITY, parseColor, rgba, thresholdColour, TINT, TILE, type HassEntity } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import { defaultConfig, normalizeConfig, pruneConfig, LiquidHomeVacuumCard } from '../../../src/cards/vacuum';
import { robotStyles } from '../../../src/cards/vacuum/styles';
import { VACUUM_ID, VACUUM_BATTERY_ID, batterySensor, vacuumIn, DEMO_VACUUM_FEATURES } from './fixtures';
import { fakeHa, mountRobot, q, qa, text } from './helpers';

afterEach(() => {
  document.body.innerHTML = '';
});

const states = (v: HassEntity, battery: string | null = '82') => [v, ...(battery === null ? [] : [batterySensor(VACUUM_BATTERY_ID, battery)])];
const mount = (v: HassEntity, config: Record<string, unknown> = {}, battery: string | null = '82', opts: { fail?: boolean; language?: string } = {}) => {
  const { ha, calls } = fakeHa(states(v, battery), opts);
  return mountRobot(TAGS.vacuum, { type: CARD_TYPES.vacuum, entity: v.entity_id, ...config }, ha).then((card) => ({ card, ha, calls }));
};
const act = (card: HTMLElement, action: string) => card.shadowRoot!.querySelector<HTMLButtonElement>(`[data-action=${action}]`);
const tick = async (card: { updateComplete: Promise<boolean> }) => {
  await new Promise((r) => setTimeout(r, 0));
  await card.updateComplete;
};

describe('vacuum card config', () => {
  it('registers the tag and has the documented defaults', () => {
    expect(customElements.get(TAGS.vacuum)).toBe(LiquidHomeVacuumCard);
    expect(defaultConfig).toEqual({ type: CARD_TYPES.vacuum, entity: '', size: 'default', dock: true, fan: true, battery: true, look: { glass: 'theme', blur: 30, motion: 'rich' }, config_version: 1 });
  });

  it('checks its entity option', () => {
    const card = new LiquidHomeVacuumCard();
    expect(() => card.setConfig({ entity: 'light.a' })).toThrow('vacuum.*');
    expect(() => card.setConfig({})).toThrow();
    expect(() => card.setConfig(undefined as never)).toThrow();
    expect(() => card.setConfig({ entity: VACUUM_ID })).not.toThrow();
  });

  it('normalises: defaults filled, wrong values fall back, unknown keys kept', () => {
    expect(normalizeConfig({ entity: VACUUM_ID })).toEqual({ type: CARD_TYPES.vacuum, entity: VACUUM_ID, name: undefined, size: 'default', dock: true, fan: true, battery: true, battery_entity: undefined, look: defaultConfig.look, config_version: 1 });
    const odd = normalizeConfig({ entity: VACUUM_ID, size: 'huge', dock: 'no', fan: 1, battery: null, battery_entity: 'not an id', name: '  ', extra: 5 });
    expect(odd).toMatchObject({ size: 'default', dock: true, fan: true, battery: true, battery_entity: undefined, name: undefined, extra: 5 });
    expect(normalizeConfig({ entity: 'light.x' }).entity).toBe('');
    expect(normalizeConfig({ entity: VACUUM_ID, size: 'compact', dock: false, fan: false, battery: false, battery_entity: ' sensor.vac_battery ', name: 'Robo' })).toMatchObject({
      size: 'compact',
      dock: false,
      fan: false,
      battery: false,
      battery_entity: 'sensor.vac_battery',
      name: 'Robo',
    });
  });

  it('prunes to what differs from the defaults and keeps type, entity and the version', () => {
    expect(pruneConfig(normalizeConfig({ entity: VACUUM_ID }))).toEqual({ type: CARD_TYPES.vacuum, entity: VACUUM_ID, config_version: 1 });
    expect(pruneConfig(normalizeConfig({ entity: VACUUM_ID, size: 'compact', fan: false, battery_entity: 'sensor.b', look: { glass: 'dark' } }))).toEqual({
      type: CARD_TYPES.vacuum,
      entity: VACUUM_ID,
      size: 'compact',
      fan: false,
      battery_entity: 'sensor.b',
      look: { glass: 'dark' },
      config_version: 1,
    });
  });

  it('keeps fan_labels only as an object of non-blank string labels, trimmed', () => {
    expect(normalizeConfig({ entity: VACUUM_ID }).fan_labels).toBeUndefined();
    expect('fan_labels' in normalizeConfig({ entity: VACUUM_ID, fan_labels: 'x' })).toBe(false);
    expect('fan_labels' in normalizeConfig({ entity: VACUUM_ID, fan_labels: ['a'] })).toBe(false);
    expect('fan_labels' in normalizeConfig({ entity: VACUUM_ID, fan_labels: null })).toBe(false);
    expect('fan_labels' in normalizeConfig({ entity: VACUUM_ID, fan_labels: {} })).toBe(false);
    expect('fan_labels' in normalizeConfig({ entity: VACUUM_ID, fan_labels: { a: '  ', b: 3 } })).toBe(false);
    expect(normalizeConfig({ entity: VACUUM_ID, fan_labels: { Quiet: ' Night ', b: '', c: 4, d: null, ' ': 'x', eco: 'Eco' } }).fan_labels).toEqual({ Quiet: 'Night', eco: 'Eco' });
  });

  it('keeps fan_labels for speeds named __proto__ and constructor as own keys', () => {
    const labels = normalizeConfig({ entity: VACUUM_ID, fan_labels: JSON.parse('{"__proto__": " Mine ", "constructor": "Ctor", "toString": 5}') }).fan_labels!;
    expect(Object.keys(labels)).toEqual(['__proto__', 'constructor']);
    expect(Object.getPrototypeOf(labels)).toBe(Object.prototype);
    expect(Object.values(labels)).toEqual(['Mine', 'Ctor']);
  });

  it('writes fan_labels only when it holds a label, and no config_version bump', () => {
    expect(pruneConfig(normalizeConfig({ entity: VACUUM_ID, fan_labels: { Quiet: 'Night' } }))).toEqual({ type: CARD_TYPES.vacuum, entity: VACUUM_ID, fan_labels: { Quiet: 'Night' }, config_version: 1 });
    expect(pruneConfig({ type: CARD_TYPES.vacuum, entity: VACUUM_ID, fan_labels: {} })).toEqual({ type: CARD_TYPES.vacuum, entity: VACUUM_ID });
    expect(pruneConfig({ type: CARD_TYPES.vacuum, entity: VACUUM_ID, fan_labels: undefined })).toEqual({ type: CARD_TYPES.vacuum, entity: VACUUM_ID });
  });

  it('stamps config_version 1 on a config without one', () => {
    expect(migrateConfig({ type: CARD_TYPES.vacuum, entity: VACUUM_ID }).config_version).toBe(1);
    expect(migrateConfig({ type: CARD_TYPES.vacuum, entity: VACUUM_ID, size: 'compact' })).toMatchObject({ size: 'compact', config_version: 1 });
  });

  it('offers a stub config of its own type, with the first vacuum of the instance', () => {
    expect(LiquidHomeVacuumCard.getStubConfig(undefined)).toEqual({ type: CARD_TYPES.vacuum, entity: 'vacuum.example', config_version: 1 });
    expect(LiquidHomeVacuumCard.getStubConfig({ states: { 'light.a': {}, 'vacuum.robo': {} } } as never)).toMatchObject({ entity: 'vacuum.robo' });
  });

  it('sizes the grid by the tile size', async () => {
    const card = new LiquidHomeVacuumCard();
    card.setConfig({ entity: VACUUM_ID });
    expect(card.getCardSize()).toBe(2);
    expect(card.getGridOptions()).toMatchObject({ columns: 12, rows: 2, min_columns: 6 });
    card.setConfig({ entity: VACUUM_ID, size: 'compact' });
    expect(card.getCardSize()).toBe(1);
    expect(card.getGridOptions()).toMatchObject({ rows: 1 });
  });

  it('opens its editor element', async () => {
    const el = await LiquidHomeVacuumCard.getConfigElement();
    expect(el.tagName.toLowerCase()).toBe(TAGS.vacuumEditor);
  });
});

describe('vacuum card, default size', () => {
  it('renders the tile frame with the name, the state word and the battery', async () => {
    const { card } = await mount(vacuumIn('docked'));
    const article = q(card, 'article.tile.rim')!;
    expect(article.classList.contains('default')).toBe(true);
    expect(article.classList.contains('compact')).toBe(false);
    expect(text(q(card, '.name'))).toBe('Demo vacuum');
    expect(text(q(card, '.sub'))).toBe('Docked, battery 82%');
    expect(q(card, 'section')).toBeNull();
    expect(q(card, 'ha-card')).toBeNull();
  });

  it('shows the vacuum glyph in a plain slot while docked', async () => {
    const { card } = await mount(vacuumIn('docked'));
    const slot = q(card, '.power')!;
    expect(slot.tagName).toBe('SPAN');
    expect(slot.getAttribute('aria-hidden')).toBe('true');
    expect(slot.querySelector('path')!.getAttribute('d')).toBe(ICONS.vacuum);
    expect(slot.style.background).toBe('');
    expect(slot.style.color).toBe('var(--lc-fg2)');
  });

  it('tints the slot neutral while cleaning and returning, alert on error, plain otherwise (P7-COL-2)', async () => {
    for (const glass of ['dark', 'light'] as const) {
      for (const [state, tint] of [['cleaning', 'normal'], ['returning', 'normal'], ['error', 'alert'], ['docked', null], ['paused', null], ['idle', null]] as const) {
        const { card } = await mount(vacuumIn(state), { look: { glass } });
        const slot = q(card, '.power')!;
        if (tint === null) expect(slot.style.background, `${glass} ${state}`).toBe('');
        else {
          const colour = thresholdColour(tint, glass);
          expect(parseColor(slot.style.background), `${glass} ${state} bg`).toEqual(parseColor(rgba(colour, TINT.tile)));
          expect(parseColor(slot.style.borderColor), `${glass} ${state} edge`).toEqual(parseColor(rgba(colour, TINT.tileEdge)));
          expect(slot.style.color).toBe('var(--lc-bright)');
        }
        document.body.innerHTML = '';
      }
    }
    // the core neutral and alert are the palette's
    expect(thresholdColour('normal', 'dark')).toBe(PALETTE.neutral);
    expect(thresholdColour('alert', 'dark')).toBe(STATUS_COLORS.error);
  });

  it('says Error in the warn text style on an error and drops the battery', async () => {
    const { card } = await mount(vacuumIn('error'));
    const sub = q(card, '.sub')!;
    expect(text(sub)).toBe('Error');
    expect(sub.classList.contains('err')).toBe(true);
    const { card: ok } = await mount(vacuumIn('docked'));
    expect(q(ok, '.sub')!.classList.contains('err')).toBe(false);
  });

  it('uses HA\'s state word when HA has one, and drops the battery while returning', async () => {
    const { ha } = fakeHa(states(vacuumIn('returning')));
    ha.formatEntityState = ((s: HassEntity) => (s.state === 'returning' ? 'Returning to dock' : s.state)) as never;
    const card = await mountRobot(TAGS.vacuum, { entity: VACUUM_ID }, ha);
    expect(text(q(card, '.sub'))).toBe('Returning to dock');
  });

  it('dims the whole card when unavailable and disables every button', async () => {
    const { card } = await mount(vacuumIn('unavailable'));
    const article = q(card, 'article.tile')!;
    expect(article.classList.contains('una')).toBe(true);
    expect(cssText()).toMatch(new RegExp(`\\.tile\\.una\\s*\\{\\s*opacity:\\s*${UNAVAILABLE_POWER_OPACITY}`));
    expect(text(q(card, '.sub'))).toBe('Unavailable');
    for (const b of qa(card, '.r2 button')) expect((b as HTMLButtonElement).disabled).toBe(true);
    expect(q(card, '.power')!.style.background).toBe('');
  });

  it('shows Start, Return to dock and the fan chip when docked, with Return to dock disabled', async () => {
    const { card } = await mount(vacuumIn('docked'));
    expect(qa(card, '.r2 > *').map((e) => e.className.split(' ').filter((c) => ['r44', 'chip'].includes(c)).join())).toEqual(['r44', 'r44', 'chip']);
    expect(act(card, 'start')!.getAttribute('aria-label')).toBe('Start Demo vacuum');
    expect(act(card, 'start')!.disabled).toBe(false);
    expect(act(card, 'dock')!.getAttribute('aria-label')).toBe('Return Demo vacuum to dock');
    expect(act(card, 'dock')!.disabled).toBe(true);
    expect(act(card, 'pause')).toBeNull();
  });

  it('draws the play, pause and house glyphs on the round buttons', async () => {
    const { card } = await mount(vacuumIn('cleaning'));
    expect(act(card, 'pause')!.querySelector('path')!.getAttribute('d')).toBe(ICONS.pause);
    expect(act(card, 'dock')!.querySelector('path')!.getAttribute('d')).toBe(ICONS.house);
    document.body.innerHTML = '';
    const { card: docked } = await mount(vacuumIn('docked'));
    expect(act(docked, 'start')!.querySelector('path')!.getAttribute('d')).toBe(ICONS.play);
  });

  it('shows Pause while cleaning, and Stop for a vacuum without the PAUSE feature', async () => {
    const { card } = await mount(vacuumIn('cleaning'));
    expect(act(card, 'pause')!.getAttribute('aria-label')).toBe('Pause Demo vacuum');
    expect(act(card, 'dock')!.disabled).toBe(false);
    document.body.innerHTML = '';
    const { card: noPause } = await mount(vacuumIn('cleaning', { supported_features: DEMO_VACUUM_FEATURES - 4 }));
    expect(act(noPause, 'pause')).toBeNull();
    expect(act(noPause, 'stop')!.getAttribute('aria-label')).toBe('Stop Demo vacuum');
    expect(act(noPause, 'stop')!.querySelector('path')!.getAttribute('d')).toBe(ICONS.stop);
  });

  it('hides what the entity cannot do', async () => {
    const { card } = await mount(vacuumIn('docked', { supported_features: 0 }));
    expect(q(card, '.r2')).toBeNull();
    expect(q(card, 'article.tile')!.classList.contains('single')).toBe(true);
  });

  it('hides the dock button and the fan chip with their options', async () => {
    const { card } = await mount(vacuumIn('docked'), { dock: false, fan: false });
    expect(act(card, 'dock')).toBeNull();
    expect(q(card, '.chip')).toBeNull();
    expect(act(card, 'start')).not.toBeNull();
  });

  it('hides the fan chip when the vacuum lists no fan speeds or lacks FAN_SPEED', async () => {
    expect(q((await mount(vacuumIn('docked', { fan_speed_list: [] }))).card, '.chip')).toBeNull();
    document.body.innerHTML = '';
    expect(q((await mount(vacuumIn('docked', { supported_features: DEMO_VACUUM_FEATURES - 32 }))).card, '.chip')).toBeNull();
  });

  it('shows the key and the current fan speed in the chip, with a menu popup', async () => {
    const { card } = await mount(vacuumIn('cleaning', { fan_speed: 'Turbo' }));
    const chip = q(card, '.chip')!;
    expect(text(chip)).toBe('Fan Turbo');
    expect(chip.getAttribute('aria-haspopup')).toBe('menu');
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    expect(chip.getAttribute('aria-label')).toBe('Demo vacuum, fan Turbo');
    expect(chip.querySelector('path')!.getAttribute('d')).toBe(ICONS.chevronDown);
  });

  it('keeps every visible word in the accessible name of its button', async () => {
    const { card } = await mount(vacuumIn('docked'));
    const body = q(card, 'button.body')!;
    expect(body.getAttribute('aria-label')).toBe('Demo vacuum, Docked, battery 82%');
    expect(text(body)).toBe('Demo vacuum Docked, battery 82%');
  });

  it('shows no battery when none is found, the option is off, or the sensor has no number', async () => {
    expect(text(q((await mount(vacuumIn('docked'), {}, null)).card, '.sub'))).toBe('Docked');
    document.body.innerHTML = '';
    expect(text(q((await mount(vacuumIn('docked'), { battery: false })).card, '.sub'))).toBe('Docked');
    document.body.innerHTML = '';
    expect(text(q((await mount(vacuumIn('docked'), {}, 'unavailable')).card, '.sub'))).toBe('Docked');
  });

  it('reads the configured battery_entity before the device sensor', async () => {
    const { ha } = fakeHa([vacuumIn('docked'), batterySensor(VACUUM_BATTERY_ID, '82'), batterySensor('sensor.my_pack', '17')]);
    const card = await mountRobot(TAGS.vacuum, { entity: VACUUM_ID, battery_entity: 'sensor.my_pack' }, ha);
    expect(text(q(card, '.sub'))).toBe('Docked, battery 17%');
  });

  it('follows a battery change and the vacuum state without a new config', async () => {
    const { card, ha } = await mount(vacuumIn('docked'));
    card.hass = { ...ha, states: { ...ha.states, [VACUUM_BATTERY_ID]: batterySensor(VACUUM_BATTERY_ID, '64') } } as never;
    await card.updateComplete;
    expect(text(q(card, '.sub'))).toBe('Docked, battery 64%');
    card.hass = { ...ha, states: { ...ha.states, [VACUUM_ID]: vacuumIn('cleaning') } } as never;
    await card.updateComplete;
    expect(text(q(card, '.sub'))).toBe('Cleaning, battery 82%');
  });

  it('uses the config name before the friendly name, then the entity id', async () => {
    expect(text(q((await mount(vacuumIn('docked'), { name: 'Robo' })).card, '.name'))).toBe('Robo');
    document.body.innerHTML = '';
    expect(text(q((await mount(vacuumIn('docked', { friendly_name: undefined }))).card, '.name'))).toBe(VACUUM_ID);
  });

  it('says so when the entity does not exist, and while there is no hass', async () => {
    const { ha } = fakeHa([]);
    const card = await mountRobot(TAGS.vacuum, { entity: 'vacuum.gone', name: 'Robo' }, ha);
    expect(text(q(card, '.name'))).toBe('Robo');
    expect(text(q(card, '.sub'))).toBe('Entity not found: vacuum.gone');
    const bare = document.createElement(TAGS.vacuum) as never as HTMLElement & { setConfig(c: unknown): void; updateComplete: Promise<boolean> };
    bare.setConfig({ entity: VACUUM_ID });
    document.body.append(bare);
    await bare.updateComplete;
    expect(text(bare.shadowRoot!.querySelector('.name'))).toBe('Loading');
  });

  it('takes the glass from the look option and the blur from look.blur', async () => {
    const { card } = await mount(vacuumIn('docked'), { look: { glass: 'light', blur: 12 } });
    const article = q(card, 'article.tile')!;
    expect(article.classList.contains('g-light')).toBe(true);
    expect(article.style.getPropertyValue('--_blur')).toBe('12px');
  });

  it('opens more-info from the body', async () => {
    const { card } = await mount(vacuumIn('docked'));
    let id = '';
    card.addEventListener('hass-more-info', (e) => (id = (e as CustomEvent).detail.entityId));
    q(card, 'button.body')!.click();
    expect(id).toBe(VACUUM_ID);
  });

  it('has the tile row heights from core: 120 default, 56 compact, 44 px buttons', () => {
    const css = cssText();
    expect(css).toContain(`height: ${TILE.default.height}px`);
    expect(css).toContain(`height: ${TILE.compact.height}px`);
    expect(css).toMatch(/\.r44\s*\{[^}]*width: 44px;\s*height: 44px/);
  });
});

describe('vacuum card, compact size', () => {
  it('is one row where the slot is the Start button while docked', async () => {
    const { card, calls } = await mount(vacuumIn('docked'), { size: 'compact' });
    expect(q(card, 'article.tile')!.classList.contains('compact')).toBe(true);
    expect(q(card, '.r2')).toBeNull();
    const slot = q(card, 'button.power') as HTMLButtonElement;
    expect(slot.getAttribute('aria-label')).toBe('Start Demo vacuum');
    expect(slot.querySelector('path')!.getAttribute('d')).toBe(ICONS.vacuum);
    expect(text(q(card, '.sub'))).toBe('Docked, 82%');
    slot.click();
    await tick(card);
    expect(calls).toEqual([{ domain: 'vacuum', service: 'start', data: { entity_id: VACUUM_ID } }]);
  });

  it('pauses from the slot while cleaning', async () => {
    const { card, calls } = await mount(vacuumIn('cleaning'), { size: 'compact' });
    const slot = q(card, 'button.power') as HTMLButtonElement;
    expect(slot.getAttribute('aria-label')).toBe('Pause Demo vacuum');
    slot.click();
    await tick(card);
    expect(calls).toEqual([{ domain: 'vacuum', service: 'pause', data: { entity_id: VACUUM_ID } }]);
  });

  it('draws a plain glyph and dims the card when unavailable', async () => {
    const { card } = await mount(vacuumIn('unavailable'), { size: 'compact' });
    expect(q(card, 'article.tile')!.classList.contains('una')).toBe(true);
    expect((q(card, 'button.power') as HTMLButtonElement).disabled).toBe(true);
    expect(text(q(card, '.sub'))).toBe('Unavailable');
  });

  it('has a static glyph when the entity cannot start or pause', async () => {
    const { card } = await mount(vacuumIn('docked', { supported_features: 0 }), { size: 'compact' });
    expect(q(card, 'button.power')).toBeNull();
    expect(q(card, 'span.power')).not.toBeNull();
  });

  it('shows the error word in the warn style', async () => {
    const { card } = await mount(vacuumIn('error'), { size: 'compact' });
    expect(q(card, '.sub')!.classList.contains('err')).toBe(true);
  });
});

describe('vacuum card actions', () => {
  it('normalises tap_action and hold_action, dropping what is not an action', () => {
    expect(normalizeConfig({ entity: VACUUM_ID })).not.toHaveProperty('tap_action');
    expect(normalizeConfig({ entity: VACUUM_ID, tap_action: 'none', hold_action: { action: 'url', url_path: 'https://x.test' } })).toMatchObject({ tap_action: 'none', hold_action: { action: 'url', url_path: 'https://x.test' } });
    const odd = normalizeConfig({ entity: VACUUM_ID, tap_action: 'fly', hold_action: 5 });
    expect(odd).not.toHaveProperty('tap_action');
    expect(odd).not.toHaveProperty('hold_action');
    expect(pruneConfig(normalizeConfig({ entity: VACUUM_ID, tap_action: 'none' }))).toMatchObject({ tap_action: 'none' });
  });

  it('a tap on the name runs tap_action: navigate fires location-changed, none does nothing', async () => {
    const { card } = await mount(vacuumIn('docked'), { tap_action: { action: 'navigate', navigation_path: '/garden' } });
    let path = '';
    window.addEventListener('location-changed', () => (path = location.pathname), { once: true });
    q(card, 'button.body')!.click();
    await tick(card);
    expect(path).toBe('/garden');
    document.body.innerHTML = '';
    const { card: none } = await mount(vacuumIn('docked'), { tap_action: 'none' });
    let more = false;
    none.addEventListener('hass-more-info', () => (more = true));
    q(none, 'button.body')!.click();
    await tick(none);
    expect(more).toBe(false);
  });

  it('a hold runs hold_action (more-info) while a tap stays more-info by default', async () => {
    const { card } = await mount(vacuumIn('docked'), { hold_action: 'none' });
    let more = 0;
    card.addEventListener('hass-more-info', () => more++);
    q(card, 'button.body')!.click();
    await tick(card);
    expect(more).toBe(1);
  });

  it('dims the unavailable card once: its disabled parts are not dimmed again', () => {
    expect(cssText()).toMatch(/\.una \.power:disabled,\s*\.una \.r44:disabled,\s*\.una \.chip:disabled\s*\{\s*opacity: 1;/);
  });
});

describe('vacuum card services', () => {
  it.each([
    ['docked', 'start', 'start'],
    ['paused', 'start', 'start'],
    ['idle', 'start', 'start'],
    ['cleaning', 'pause', 'pause'],
    ['cleaning', 'dock', 'return_to_base'],
    ['paused', 'dock', 'return_to_base'],
  ])('%s: the %s button calls vacuum.%s', async (state, action, service) => {
    const { card, calls } = await mount(vacuumIn(state));
    act(card, action)!.click();
    await tick(card);
    expect(calls).toEqual([{ domain: 'vacuum', service, data: { entity_id: VACUUM_ID } }]);
  });

  it('calls vacuum.stop for a vacuum without PAUSE', async () => {
    const { card, calls } = await mount(vacuumIn('cleaning', { supported_features: DEMO_VACUUM_FEATURES - 4 }));
    act(card, 'stop')!.click();
    await tick(card);
    expect(calls).toEqual([{ domain: 'vacuum', service: 'stop', data: { entity_id: VACUUM_ID } }]);
  });

  it('sends nothing from a disabled button', async () => {
    const { card, calls } = await mount(vacuumIn('docked'));
    act(card, 'dock')!.click();
    await tick(card);
    expect(calls).toEqual([]);
  });

  it('opens the fan speed list, marks the current speed and sets the picked one', async () => {
    const { card, calls } = await mount(vacuumIn('cleaning', { fan_speed: 'Medium' }));
    (q(card, '.chip') as HTMLButtonElement).click();
    await tick(card);
    expect(q(card, '.chip')!.getAttribute('aria-expanded')).toBe('true');
    const rows = qa(card, '[role=menuitemradio]');
    expect(rows.map((r) => text(r))).toEqual(['Silent', 'Standard', 'Medium', 'Turbo']);
    expect(rows.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true', 'false']);
    rows[3].click();
    await tick(card);
    expect(calls).toEqual([{ domain: 'vacuum', service: 'set_fan_speed', data: { entity_id: VACUUM_ID, fan_speed: 'Turbo' } }]);
    // the pick shows at once, before HA reports it
    expect(text(q(card, '.chip'))).toBe('Fan Turbo');
    expect(q(card, '.chip')!.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows prettified and translated fan speeds on the chip, in the menu and in the aria label', async () => {
    const list = ['quiet', 'max_plus', 'Turbo'];
    const { card } = await mount(vacuumIn('cleaning', { fan_speed_list: list, fan_speed: 'max_plus' }));
    const chip = q(card, '.chip') as HTMLButtonElement;
    expect(text(chip)).toBe('Fan Max+');
    expect(chip.getAttribute('aria-label')).toBe('Demo vacuum, fan Max+');
    chip.click();
    await tick(card);
    expect(qa(card, '[role=menuitemradio]').map((r) => text(r))).toEqual(['Quiet', 'Max+', 'Turbo']);
    document.body.innerHTML = '';
    const unknown = await mount(vacuumIn('cleaning', { fan_speed_list: ['eco_boost'], fan_speed: 'eco_boost' }));
    expect(text(q(unknown.card, '.chip'))).toBe('Fan Eco boost');
    expect(q(unknown.card, '.chip')!.getAttribute('aria-label')).toBe('Demo vacuum, fan Eco boost');
  });

  it('translates fan speeds into the language of Home Assistant', async () => {
    const { card } = await mount(vacuumIn('cleaning', { fan_speed_list: ['quiet', 'turbo'], fan_speed: 'quiet' }), {}, '82', { language: 'nl' });
    expect(text(q(card, '.chip'))).toBe('Ventilator Rustig');
    expect(q(card, '.chip')!.getAttribute('aria-label')).toBe('Demo vacuum, ventilator Rustig');
  });

  it('shows the fan_labels override everywhere, and sends the raw value', async () => {
    const { card, calls } = await mount(vacuumIn('cleaning', { fan_speed_list: ['quiet', 'max_plus'], fan_speed: 'quiet' }), { fan_labels: { quiet: 'Night', max_plus: 'Full blast' } });
    const chip = q(card, '.chip') as HTMLButtonElement;
    expect(text(chip)).toBe('Fan Night');
    expect(chip.getAttribute('aria-label')).toBe('Demo vacuum, fan Night');
    chip.click();
    await tick(card);
    const rows = qa(card, '[role=menuitemradio]');
    expect(rows.map((r) => text(r))).toEqual(['Night', 'Full blast']);
    expect(rows.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    rows[1].click();
    await tick(card);
    expect(calls).toEqual([{ domain: 'vacuum', service: 'set_fan_speed', data: { entity_id: VACUUM_ID, fan_speed: 'max_plus' } }]);
    expect(text(q(card, '.chip'))).toBe('Fan Full blast');
  });

  it('shows the speed HA reports once HA reports another one', async () => {
    const { card, ha } = await mount(vacuumIn('cleaning', { fan_speed: 'Medium' }));
    (q(card, '.chip') as HTMLButtonElement).click();
    await tick(card);
    qa(card, '[role=menuitemradio]')[1].click();
    await tick(card);
    expect(text(q(card, '.chip'))).toBe('Fan Standard');
    card.hass = { ...ha, states: { ...ha.states, [VACUUM_ID]: vacuumIn('cleaning', { fan_speed: 'Silent' }) } } as never;
    await card.updateComplete;
    expect(text(q(card, '.chip'))).toBe('Fan Silent');
  });

  it('sends nothing when the current speed is picked again', async () => {
    const { card, calls } = await mount(vacuumIn('cleaning', { fan_speed: 'Medium' }));
    (q(card, '.chip') as HTMLButtonElement).click();
    await tick(card);
    qa(card, '[role=menuitemradio]')[2].click();
    await tick(card);
    expect(calls).toEqual([]);
  });

  it('closes the list on a second tap of the chip', async () => {
    const { card } = await mount(vacuumIn('cleaning'));
    const chip = q(card, '.chip') as HTMLButtonElement;
    chip.click();
    await tick(card);
    expect(qa(card, '[role=menuitemradio]').length).toBe(4);
    chip.click();
    await tick(card);
    expect(qa(card, '[role=menuitemradio]').length).toBe(0);
  });

  it('disables the fan chip when unavailable', async () => {
    const { card } = await mount(vacuumIn('unavailable'));
    expect((q(card, '.chip') as HTMLButtonElement).disabled).toBe(true);
  });

  it('answers a refused call with a notification and no error, and shows the old fan speed again', async () => {
    const { card, calls } = await mount(vacuumIn('docked', { fan_speed: 'Medium' }), {}, '82', { fail: true });
    const notes: string[] = [];
    card.addEventListener('hass-notification', (e) => notes.push((e as CustomEvent).detail.message));
    act(card, 'start')!.click();
    await tick(card);
    expect(notes).toEqual(['Command failed']);
    (q(card, '.chip') as HTMLButtonElement).click();
    await tick(card);
    qa(card, '[role=menuitemradio]')[0].click();
    await tick(card);
    expect(calls.map((c) => c.service)).toEqual(['start', 'set_fan_speed']);
    expect(notes).toEqual(['Command failed', 'Command failed']);
    expect(text(q(card, '.chip'))).toBe('Fan Medium');
  });

  it('ignores a second tap while a call is out', async () => {
    const { card, ha, calls } = await mount(vacuumIn('docked'));
    let release!: () => void;
    (ha.callService as unknown as { mockImplementation(f: unknown): void }).mockImplementation(
      (domain: string, service: string, data: Record<string, unknown>) => {
        calls.push({ domain, service, data });
        return new Promise<void>((r) => (release = r));
      },
    );
    act(card, 'start')!.click();
    act(card, 'start')!.click();
    expect(calls.length).toBe(1);
    release();
    await tick(card);
    act(card, 'start')!.click();
    expect(calls.length).toBe(2);
  });
});

describe('vacuum card words', () => {
  it.each([
    ['nl', 'Docked, batterij 82%', 'Demo vacuum starten'],
    ['de', 'Docked, Akku 82 %', 'Demo vacuum starten'],
    ['fr', 'Docked, batterie 82 %', 'Démarrer Demo vacuum'],
    ['es', 'Docked, batería 82%', 'Iniciar Demo vacuum'],
    ['it', 'Docked, batteria 82%', 'Avvia Demo vacuum'],
  ])('speaks %s', async (language, sub, start) => {
    const { card } = await mount(vacuumIn('docked'), {}, '82', { language });
    expect(text(q(card, '.sub'))).toBe(sub);
    expect(act(card, 'start')!.getAttribute('aria-label')).toBe(start);
  });
});

/** The styles of the card as one string. */
function cssText(): string {
  return robotStyles.cssText;
}
