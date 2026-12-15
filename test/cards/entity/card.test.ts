// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ICONS, PALETTE, TINT, rgba, tone, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../../src/const';
import { migrateConfig } from '../../../src/migrate';
import { defaultConfig, normalizeConfig, pruneConfig, LiquidHomeEntityCard } from '../../../src/cards/entity';
import { ERROR_CLEAR_MS } from '../../../src/cards/entity/card';
import { STEPS } from '../../../src/cards/entity/migrate';
import { PRESS_WRAP_BELOW } from '../../../src/cards/entity/frame';

type El = LiquidHomeEntityCard & HTMLElement;
type Call = { domain: string; service: string; data: unknown; target: unknown };

const NOW = Date.parse('2026-12-15T14:32:05Z');
const WORDS: Record<string, string> = { on: 'On', off: 'Off', unavailable: 'Unavailable', unknown: 'Unknown', active: 'Active', paused: 'Paused', idle: 'Idle' };
const ent = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes: { friendly_name: entity_id.split('.')[1]!.replace(/_/g, ' '), ...attributes }, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }) as HassEntity;

function makeHass(states: HassEntity[], opts: { fail?: boolean; darkMode?: boolean } = {}) {
  const calls: Call[] = [];
  const hass = {
    states: Object.fromEntries(states.map((s) => [s.entity_id, s])),
    entities: {},
    devices: {},
    language: 'en',
    locale: { language: 'en', time_zone: 'server', time_format: '24' },
    config: { time_zone: 'UTC', unit_system: { temperature: '°C' } },
    themes: { darkMode: opts.darkMode ?? true },
    formatEntityState: (s: HassEntity) => WORDS[s.state] ?? s.state,
    localize: (key: string) => (key === 'component.counter.title' ? 'Counter' : ''),
    callService: vi.fn(async (domain: string, service: string, data: unknown, target: unknown) => {
      calls.push({ domain, service, data, target });
      if (opts.fail) throw new Error('boom 123');
    }),
  } as unknown as HomeAssistant;
  return { hass, calls };
}

const mounted: El[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  for (const el of mounted.splice(0)) el.remove();
  vi.useRealTimers();
});

async function mount(entity: string, states: HassEntity[], config: Record<string, unknown> = {}, opts: { fail?: boolean; darkMode?: boolean } = {}) {
  const fake = makeHass(states, opts);
  const el = document.createElement(TAGS.entity) as El;
  el.setConfig({ type: CARD_TYPES.entity, entity, ...config });
  el.hass = fake.hass;
  document.body.append(el);
  mounted.push(el);
  await el.updateComplete;
  return { el, ...fake };
}
const q = (el: El, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement | null;
const qa = (el: El, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)] as HTMLElement[];
const text = (n: Element | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
const settle = async (el: El) => {
  await vi.advanceTimersByTimeAsync(0);
  await el.updateComplete;
};

describe('config', () => {
  it('has the documented defaults', () => {
    expect(customElements.get(TAGS.entity)).toBe(LiquidHomeEntityCard);
    expect(Object.keys(defaultConfig)).toEqual(['type', 'entity', 'size', 'tap_action', 'look', 'config_version']);
  });
  it('checks its entity option: any domain, but an id', () => {
    const card = new LiquidHomeEntityCard();
    expect(() => card.setConfig({ entity: 'nope' })).toThrow('entity id');
    expect(() => card.setConfig({ entity: 'Switch.A' })).toThrow();
    expect(() => card.setConfig(undefined as never)).toThrow();
    for (const id of ['switch.a', 'timer.laundry', 'sun.sun', 'event.doorbell']) expect(() => card.setConfig({ entity: id })).not.toThrow();
  });
  it('fills every default and stamps the version', () => {
    expect(normalizeConfig({ entity: 'timer.laundry' })).toEqual({
      type: CARD_TYPES.entity,
      entity: 'timer.laundry',
      name: undefined,
      size: 'compact',
      tap_action: 'more-info',
      look: { glass: 'theme', blur: 30, motion: 'rich' },
      config_version: 1,
    });
  });
  it('keeps valid options and drops invalid ones', () => {
    const cfg = normalizeConfig({ entity: 'timer.laundry', name: 'Laundry', icon: ' history ', size: 'default', tap_action: 'none', hold_action: { action: 'perform-action', perform_action: 'x.y' }, double_tap_action: 'more-info' });
    expect(cfg).toMatchObject({ name: 'Laundry', icon: 'history', size: 'default', tap_action: 'none', hold_action: { action: 'perform-action', perform_action: 'x.y' }, double_tap_action: 'more-info' });
    const bad = normalizeConfig({ entity: 'light.x', name: ' ', icon: '  ', size: 'big', tap_action: 'bogus', hold_action: 'bogus', double_tap_action: 4 });
    expect(bad).toMatchObject({ entity: 'light.x', name: undefined, size: 'compact', tap_action: 'more-info' });
    for (const k of ['icon', 'hold_action', 'double_tap_action']) expect(k in bad).toBe(false);
    expect(normalizeConfig({ entity: 'x' }).entity).toBe('');
  });
  it('prunes to the changed options', () => {
    const base = { type: CARD_TYPES.entity, entity: 'timer.laundry', config_version: 1 };
    expect(pruneConfig(normalizeConfig({ entity: 'timer.laundry' }))).toEqual(base);
    expect(pruneConfig(normalizeConfig({ entity: 'timer.laundry', size: 'default', icon: 'gauge', tap_action: 'none' }))).toEqual({ ...base, size: 'default', icon: 'gauge', tap_action: 'none' });
  });
  it('migrates: an unversioned config is only stamped', () => {
    expect(migrateConfig({ type: CARD_TYPES.entity, entity: 'sun.sun' }).config_version).toBe(1);
    expect(STEPS[0]({ type: 'x' })).toEqual({ type: 'x', config_version: 1 });
    expect(Object.keys(STEPS)).toEqual(['0']);
  });
  it('offers a stub config of its own type', () => {
    expect(LiquidHomeEntityCard.getStubConfig(undefined)).toEqual({ type: CARD_TYPES.entity, entity: 'input_boolean.example', config_version: 1 });
    expect(LiquidHomeEntityCard.getStubConfig({ states: { 'light.a': {}, 'timer.t': {} } } as never)).toMatchObject({ entity: 'timer.t' });
  });
});

describe('toggle (P7-TOK-4: the slot is the switch)', () => {
  const guest = (state: string) => [ent('input_boolean.guest_mode', state)];

  it('draws a switch button with aria-pressed, neutral while on', async () => {
    const { el } = await mount('input_boolean.guest_mode', guest('on'));
    const slot = q(el, 'button.power')!;
    expect(slot.getAttribute('aria-pressed')).toBe('true');
    expect(slot.getAttribute('aria-label')).toBe('Toggle guest mode');
    expect(slot.querySelector('path')!.getAttribute('d')).toBe(ICONS.power);
    expect(slot.getAttribute('style')).toContain(`background:${rgba(PALETTE.neutral, TINT.tile)}`);
    expect(text(q(el, '.sub'))).toBe('On');
    expect(q(el, '.name')!.textContent).toBe('guest mode');
    expect(q(el, '.chip')).toBeNull();
    expect(q(el, '.val')).toBeNull();
  });

  it('light glass uses the toned neutral', async () => {
    const { el } = await mount('input_boolean.guest_mode', guest('on'), { look: { glass: 'light' } });
    expect(q(el, 'button.power')!.getAttribute('style')).toContain(rgba(tone(PALETTE.neutral, 'light'), TINT.tile));
  });

  it('off is plain and not pressed', async () => {
    const { el } = await mount('input_boolean.guest_mode', guest('off'));
    const slot = q(el, 'button.power')!;
    expect(slot.getAttribute('aria-pressed')).toBe('false');
    expect(slot.getAttribute('style') ?? '').not.toContain('background');
    expect(text(q(el, '.sub'))).toBe('Off');
  });

  it('a tap on the slot calls turn_off when on and turn_on when off', async () => {
    const on = await mount('input_boolean.guest_mode', guest('on'));
    q(on.el, 'button.power')!.click();
    await settle(on.el);
    expect(on.calls).toEqual([{ domain: 'input_boolean', service: 'turn_off', data: {}, target: { entity_id: 'input_boolean.guest_mode' } }]);
    const off = await mount('switch.fan', [ent('switch.fan', 'off')]);
    q(off.el, 'button.power')!.click();
    await settle(off.el);
    expect(off.calls).toEqual([{ domain: 'switch', service: 'turn_on', data: {}, target: { entity_id: 'switch.fan' } }]);
  });

  it('the slot tap does not open more-info; the body does', async () => {
    const { el, calls } = await mount('switch.fan', [ent('switch.fan', 'on')]);
    const events: unknown[] = [];
    el.addEventListener('hass-more-info', (e) => events.push((e as CustomEvent).detail));
    q(el, 'button.power')!.click();
    await settle(el);
    expect(events).toEqual([]);
    q(el, 'button.body')!.click();
    await settle(el);
    expect(events).toEqual([{ entityId: 'switch.fan' }]);
    expect(calls).toHaveLength(1);
  });

  it('unavailable: dim and disabled, no call', async () => {
    const { el, calls } = await mount('switch.fan', [ent('switch.fan', 'unavailable')]);
    const slot = q(el, 'button.power') as HTMLButtonElement;
    expect(slot.disabled).toBe(true);
    expect(slot.classList.contains('un')).toBe(true);
    slot.click();
    await settle(el);
    expect(calls).toEqual([]);
    expect(text(q(el, '.sub'))).toBe('Unavailable');
  });

  it('a second tap while the first call is pending sends nothing', async () => {
    const { el, calls, hass } = await mount('switch.fan', [ent('switch.fan', 'off')]);
    let release: () => void = () => undefined;
    (hass.callService as ReturnType<typeof vi.fn>).mockImplementationOnce(
      (domain: string, service: string, data: unknown, target: unknown) => {
        calls.push({ domain, service, data, target });
        return new Promise<void>((r) => (release = r));
      },
    );
    q(el, 'button.power')!.click();
    await el.updateComplete;
    expect((q(el, 'button.power') as HTMLButtonElement).disabled).toBe(true);
    q(el, 'button.power')!.click();
    expect(calls).toHaveLength(1);
    release();
    await settle(el);
    expect((q(el, 'button.power') as HTMLButtonElement).disabled).toBe(false);
  });

  it('a refused call says "Command failed" and it goes after the clear time or on a new state', async () => {
    const { el, calls } = await mount('switch.fan', [ent('switch.fan', 'off')], {}, { fail: true });
    q(el, 'button.power')!.click();
    await settle(el);
    expect(calls).toHaveLength(1);
    expect(text(q(el, '.sub'))).toBe('Command failed');
    expect(q(el, '.sub')!.classList.contains('err')).toBe(true);
    expect(text(q(el, '[aria-live]'))).toBe('fan: Command failed');
    expect(text(q(el, 'article'))).not.toContain('boom');
    await vi.advanceTimersByTimeAsync(ERROR_CLEAR_MS);
    await el.updateComplete;
    expect(text(q(el, '.sub'))).toBe('Off');
  });

  it('a new state of the entity clears the failure', async () => {
    const { el } = await mount('switch.fan', [ent('switch.fan', 'off')], {}, { fail: true });
    q(el, 'button.power')!.click();
    await settle(el);
    expect(text(q(el, '.sub'))).toBe('Command failed');
    el.hass = makeHass([ent('switch.fan', 'on')]).hass;
    await el.updateComplete;
    expect(text(q(el, '.sub'))).toBe('On');
  });

  it('every toggle domain has its own service domain', async () => {
    for (const [id, domain] of [['automation.night', 'automation'], ['siren.alarm', 'siren'], ['humidifier.bed', 'humidifier'], ['remote.tv', 'remote']] as const) {
      const { el, calls } = await mount(id, [ent(id, 'off')]);
      q(el, 'button.power')!.click();
      await settle(el);
      expect(calls[0]).toMatchObject({ domain, service: 'turn_on' });
    }
  });
});

describe('press (a chip without chevron)', () => {
  it.each([
    ['button.restart_router', 'button', 'press', 'Press'],
    ['input_button.bell', 'input_button', 'press', 'Press'],
    ['script.movie_night', 'script', 'turn_on', 'Run'],
    ['scene.cosy', 'scene', 'turn_on', 'Activate'],
  ])('%s calls %s.%s and the chip says %s', async (id, domain, service, label) => {
    const { el, calls } = await mount(id, [ent(id, domain === 'script' ? 'off' : 'unknown')]);
    const chip = q(el, 'button.chip')!;
    expect(text(chip)).toBe(label);
    expect(chip.querySelector('svg')).toBeNull();
    expect(chip.getAttribute('aria-label')).toBe(`${label}, ${id.split('.')[1]!.replace(/_/g, ' ')}`);
    chip.click();
    await settle(el);
    expect(calls).toEqual([{ domain, service, data: {}, target: { entity_id: id } }]);
  });

  it('below the narrow width the chip or value moves under the name and the tile grows (CSS)', async () => {
    const css = (LiquidHomeEntityCard.styles as unknown as Array<{ cssText?: string }>).flat(3).map((s) => s.cssText ?? '').join('');
    const start = css.indexOf(`@container (width < ${PRESS_WRAP_BELOW}px)`);
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start, css.indexOf('@media', start));
    expect(block).toMatch(/\.tile\.compact\.wraps\s*\{[^}]*height:\s*auto;[^}]*min-height:\s*56px;[^}]*padding:\s*10px 12px/);
    expect(block).toMatch(/\.compact\.wraps \.hd\s*\{[^}]*flex-wrap:\s*wrap;[^}]*row-gap:\s*6px/);
    expect(block).toMatch(/\.compact\.wraps \.body\s*\{[^}]*flex:\s*1 1 calc\(100% - 48px\)/);
    expect(block).toMatch(/\.compact\.wraps \.chip\s*\{[^}]*flex:\s*1 1 100%/);
    expect(block).toMatch(/\.compact\.wraps \.val\s*\{[^}]*flex:\s*1 1 100%;[^}]*max-width:\s*none/);
    expect(css).not.toContain('.chip .ic');
  });

  it('only compact tiles with a chip or a value get the wraps class; toggles and default tiles do not', async () => {
    const wraps = async (id: string, state: string, config: Record<string, unknown> = {}) => q((await mount(id, [ent(id, state)], config)).el, 'article')!.classList.contains('wraps');
    expect(await wraps('button.b', 'unknown')).toBe(true);
    expect(await wraps('script.s', 'off')).toBe(true);
    expect(await wraps('sun.sun', 'above_horizon')).toBe(true);
    expect(await wraps('switch.fan', 'on')).toBe(false);
    expect(await wraps('event.e', 'unknown')).toBe(false);
    expect(await wraps('timer.t', 'idle', { size: 'default' })).toBe(false);
  });

  it('the chip keeps its label, its aria-label and no glyph of its own', async () => {
    const run = await mount('script.s', [ent('script.s', 'off')]);
    const chip = q(run.el, 'button.chip')!;
    expect(text(chip)).toBe('Run');
    expect(chip.querySelector('svg')).toBeNull();
    expect(chip.getAttribute('aria-label')).toBe('Run, s');
  });

  it('the slot of a press domain is no button', async () => {
    const { el } = await mount('button.restart_router', [ent('button.restart_router', 'unknown')]);
    expect(q(el, 'button.power')).toBeNull();
    expect(q(el, 'span.power')!.querySelector('path')!.getAttribute('d')).toBe(ICONS.none);
    expect(text(q(el, '.sub'))).toBe('Never pressed');
  });

  it('the sub line shows the last press and a running script is neutral', async () => {
    const pressed = await mount('button.b', [ent('button.b', '2026-12-15T14:02:00+00:00')]);
    expect(text(q(pressed.el, '.sub'))).toBe('Pressed 14:02');
    const script = await mount('script.s', [ent('script.s', 'on')]);
    expect(text(q(script.el, '.sub'))).toBe('Running');
    expect(q(script.el, '.power')!.getAttribute('style')).toContain(`background:${rgba(PALETTE.neutral, TINT.tile)}`);
    expect(q(script.el, '.power path')!.getAttribute('d')).toBe(ICONS.play);
  });

  it('unavailable disables the chip', async () => {
    const { el, calls } = await mount('button.b', [ent('button.b', 'unavailable')]);
    const chip = q(el, 'button.chip') as HTMLButtonElement;
    expect(chip.disabled).toBe(true);
    chip.click();
    await settle(el);
    expect(calls).toEqual([]);
  });
});

describe('value (16 / 300 on the right)', () => {
  it('shows the state word on the right and the domain title in the sub line, plain', async () => {
    const { el } = await mount('sun.sun', [ent('sun.sun', 'above_horizon')]);
    expect(text(q(el, '.val'))).toBe('above_horizon');
    expect(text(q(el, '.sub'))).toContain('Sun');
    expect(q(el, '.power')!.getAttribute('style') ?? '').not.toContain('background');
    expect(q(el, '.power path')!.getAttribute('d')).toBe(ICONS.sun);
    expect(q(el, 'button.power')).toBeNull();
    expect(q(el, '.chip')).toBeNull();
  });

  it('the value rides in the accessible text of the body', async () => {
    const { el } = await mount('sun.sun', [ent('sun.sun', 'above_horizon')]);
    expect(text(q(el, 'button.body'))).toBe('sun Sun, above_horizon');
  });

  it('a timestamp domain shows the time and no right value', async () => {
    const { el } = await mount('event.doorbell', [ent('event.doorbell', '2026-12-15T14:02:00.000+00:00')]);
    expect(text(q(el, '.sub'))).toBe('Last 14:02');
    expect(q(el, '.val')).toBeNull();
  });

  it('unavailable shows the word and no value, dim', async () => {
    const { el } = await mount('sun.sun', [ent('sun.sun', 'unavailable')]);
    expect(q(el, '.val')).toBeNull();
    expect(text(q(el, '.sub'))).toBe('Unavailable');
    expect(q(el, '.power')!.classList.contains('un')).toBe(true);
  });

  it('the icon option wins, also a 1.0 icon', async () => {
    const { el } = await mount('sun.sun', [ent('sun.sun', 'above_horizon')], { icon: 'sprout' });
    expect(q(el, '.power path')!.getAttribute('d')).toContain('M7 20h10');
    const mdi = await mount('sun.sun', [ent('sun.sun', 'above_horizon')], { icon: 'gauge' });
    expect(mdi.el.shadowRoot!.querySelector('.power path')!.getAttribute('d')).toBe(ICONS.gauge);
  });

  it('a tap on the body opens more-info of the entity', async () => {
    const { el, calls } = await mount('sun.sun', [ent('sun.sun', 'above_horizon')]);
    const events: unknown[] = [];
    el.addEventListener('hass-more-info', (e) => events.push((e as CustomEvent).detail));
    q(el, 'button.body')!.click();
    await settle(el);
    expect(events).toEqual([{ entityId: 'sun.sun' }]);
    expect(calls).toEqual([]);
  });
});

describe('timer', () => {
  const timer = (state: string, attrs: Record<string, unknown> = {}) => ent('timer.laundry', state, { duration: '0:15:00', ...attrs });
  const active = timer('active', { finishes_at: '2026-12-15T14:44:45+00:00' });

  it('compact: the countdown on the right, ends at in the sub line, neutral while active', async () => {
    const { el } = await mount('timer.laundry', [active]);
    expect(text(q(el, '.val'))).toBe('12:40');
    expect(text(q(el, '.sub'))).toContain('Active, ends 14:44');
    expect(q(el, '.power')!.getAttribute('style')).toContain(`background:${rgba(PALETTE.neutral, TINT.tile)}`);
    expect(q(el, '.power path')!.getAttribute('d')).toBe(ICONS.history);
    expect(q(el, '.r2')).toBeNull();
  });

  it('the countdown runs once a second and stops when the timer is not active', async () => {
    const { el } = await mount('timer.laundry', [active]);
    await vi.advanceTimersByTimeAsync(1000);
    await el.updateComplete;
    expect(text(q(el, '.val'))).toBe('12:39');
    await vi.advanceTimersByTimeAsync(3000);
    await el.updateComplete;
    expect(text(q(el, '.val'))).toBe('12:36');
    el.hass = makeHass([timer('paused', { remaining: '0:12:36' })]).hass;
    await el.updateComplete;
    expect(text(q(el, '.val'))).toBe('12:36');
    await vi.advanceTimersByTimeAsync(5000);
    await el.updateComplete;
    expect(text(q(el, '.val'))).toBe('12:36');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('the countdown ends at 00:00 and never goes negative', async () => {
    const { el } = await mount('timer.laundry', [timer('active', { finishes_at: '2026-12-15T14:32:07+00:00' })]);
    await vi.advanceTimersByTimeAsync(5000);
    await el.updateComplete;
    expect(text(q(el, '.val'))).toBe('00:00');
  });

  it('removing the card stops the tick', async () => {
    const { el } = await mount('timer.laundry', [active]);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a timer that was detached and attached again counts down again', async () => {
    const { el } = await mount('timer.laundry', [active]);
    el.remove();
    document.body.append(el);
    await el.updateComplete;
    await vi.advanceTimersByTimeAsync(2000);
    await el.updateComplete;
    expect(text(q(el, '.val'))).toBe('12:38');
  });

  it('compact has no controls even with size default for a domain without them', async () => {
    const { el } = await mount('switch.fan', [ent('switch.fan', 'on')], { size: 'default' });
    expect(q(el, 'article')!.classList.contains('compact')).toBe(true);
    expect(el.getGridOptions()).toEqual({ columns: 6, rows: 1, min_columns: 4 });
  });

  it('press and value tiles need 6 columns, toggle tiles keep 4', async () => {
    for (const [id, min] of [['switch.fan', 4], ['input_boolean.a', 4], ['button.b', 6], ['script.s', 6], ['scene.c', 6], ['input_button.d', 6], ['sun.sun', 6], ['counter.c', 6]] as const) {
      const { el } = await mount(id, [ent(id, 'off')]);
      expect(el.getGridOptions()).toEqual({ columns: 6, rows: min === 4 ? 1 : 'auto', min_columns: min });
    }
    const timer = await mount('timer.t', [ent('timer.t', 'idle')], { size: 'default' });
    expect(timer.el.getGridOptions()).toEqual({ columns: 12, rows: 2, min_columns: 6 });
  });

  it('default: pause and cancel buttons of 44 and the countdown in row 2', async () => {
    const { el, calls } = await mount('timer.laundry', [active], { size: 'default' });
    expect(q(el, 'article')!.classList.contains('default')).toBe(true);
    expect(q(el, '.hd .val')).toBeNull();
    const [pause, cancel] = qa(el, '.r2 button.step') as HTMLButtonElement[];
    expect(pause!.getAttribute('aria-label')).toBe('Pause, laundry');
    expect(pause!.querySelector('path')!.getAttribute('d')).toBe(ICONS.pause);
    expect(cancel!.getAttribute('aria-label')).toBe('Cancel, laundry');
    expect(cancel!.querySelector('path')!.getAttribute('d')).toBe(ICONS.close);
    expect(text(q(el, '.r2 .val.big'))).toBe('12:40');
    pause!.click();
    await settle(el);
    cancel!.click();
    await settle(el);
    expect(calls).toEqual([
      { domain: 'timer', service: 'pause', data: {}, target: { entity_id: 'timer.laundry' } },
      { domain: 'timer', service: 'cancel', data: {}, target: { entity_id: 'timer.laundry' } },
    ]);
    expect(el.getGridOptions()).toEqual({ columns: 12, rows: 2, min_columns: 6 });
    expect(el.getCardSize()).toBe(2);
  });

  it('default paused: the button resumes with timer.start', async () => {
    const { el, calls } = await mount('timer.laundry', [timer('paused', { remaining: '0:09:12' })], { size: 'default' });
    const [resume] = qa(el, '.r2 button.step') as HTMLButtonElement[];
    expect(resume!.getAttribute('aria-label')).toBe('Resume, laundry');
    expect(resume!.querySelector('path')!.getAttribute('d')).toBe(ICONS.play);
    expect(text(q(el, '.r2 .val'))).toBe('09:12');
    resume!.click();
    await settle(el);
    expect(calls).toEqual([{ domain: 'timer', service: 'start', data: {}, target: { entity_id: 'timer.laundry' } }]);
    expect(q(el, '.power')!.getAttribute('style') ?? '').not.toContain('background');
  });

  it('default idle: both buttons disabled, the duration shown', async () => {
    const { el } = await mount('timer.laundry', [timer('idle')], { size: 'default' });
    const buttons = qa(el, '.r2 button.step') as HTMLButtonElement[];
    expect(buttons.map((b) => b.disabled)).toEqual([true, true]);
    expect(text(q(el, '.r2 .val'))).toBe('15:00');
  });

  it('default unavailable: buttons disabled', async () => {
    const { el } = await mount('timer.laundry', [timer('unavailable')], { size: 'default' });
    expect((qa(el, '.r2 button.step') as HTMLButtonElement[]).map((b) => b.disabled)).toEqual([true, true]);
  });
});

describe('counter', () => {
  const counter = (state: string, attrs: Record<string, unknown> = {}) => ent('counter.coffees', state, attrs);

  it('compact: the value on the right and the domain title', async () => {
    const { el } = await mount('counter.coffees', [counter('3')]);
    expect(text(q(el, '.val'))).toBe('3');
    expect(text(q(el, '.sub'))).toContain('Counter');
    expect(q(el, '.power path')!.getAttribute('d')).toBe(ICONS.gauge);
    expect(q(el, '.r2')).toBeNull();
  });

  it('default: minus, the value, plus; each calls its service', async () => {
    const { el, calls } = await mount('counter.coffees', [counter('3')], { size: 'default' });
    const [minus, plus] = qa(el, '.r2 button.step') as HTMLButtonElement[];
    expect(minus!.getAttribute('aria-label')).toBe('Decrement, coffees');
    expect(plus!.getAttribute('aria-label')).toBe('Increment, coffees');
    expect(minus!.querySelector('path')!.getAttribute('d')).toBe(ICONS.minus);
    expect(plus!.querySelector('path')!.getAttribute('d')).toBe(ICONS.plus);
    expect(text(q(el, '.r2 .mid'))).toBe('3');
    minus!.click();
    await settle(el);
    plus!.click();
    await settle(el);
    expect(calls).toEqual([
      { domain: 'counter', service: 'decrement', data: {}, target: { entity_id: 'counter.coffees' } },
      { domain: 'counter', service: 'increment', data: {}, target: { entity_id: 'counter.coffees' } },
    ]);
  });

  it('the limits disable the step that would leave them', async () => {
    const low = await mount('counter.coffees', [counter('0', { minimum: 0, maximum: 5 })], { size: 'default' });
    expect((qa(low.el, '.r2 button.step') as HTMLButtonElement[]).map((b) => b.disabled)).toEqual([true, false]);
    const high = await mount('counter.coffees', [counter('5', { minimum: 0, maximum: 5 })], { size: 'default' });
    expect((qa(high.el, '.r2 button.step') as HTMLButtonElement[]).map((b) => b.disabled)).toEqual([false, true]);
  });

  it('unavailable disables both', async () => {
    const { el } = await mount('counter.coffees', [counter('unavailable')], { size: 'default' });
    expect((qa(el, '.r2 button.step') as HTMLButtonElement[]).map((b) => b.disabled)).toEqual([true, true]);
  });
});

describe('states and API', () => {
  it('loading before hass', async () => {
    const el = document.createElement(TAGS.entity) as El;
    el.setConfig({ entity: 'sun.sun' });
    document.body.append(el);
    mounted.push(el);
    await el.updateComplete;
    expect(text(q(el, 'article'))).toBe('Loading');
  });

  it('an entity that does not exist says so', async () => {
    const { el } = await mount('sun.sun', []);
    expect(text(q(el, '.sub'))).toBe('Entity not found: sun.sun');
    expect(q(el, '.name')!.textContent).toBe('sun.sun');
    expect((await mount('sun.sun', [], { name: 'Sun' })).el.shadowRoot!.querySelector('.name')!.textContent).toBe('Sun');
  });

  it('the name option wins and the card is a tile frame without ha-card', async () => {
    const { el } = await mount('sun.sun', [ent('sun.sun', 'below_horizon')], { name: 'Daylight' });
    expect(q(el, '.name')!.textContent).toBe('Daylight');
    expect(q(el, 'article.tile.rim.g-dark.compact')).not.toBeNull();
    expect(q(el, 'ha-card')).toBeNull();
    expect(q(el, 'article')!.getAttribute('aria-label')).toBe('Daylight');
  });

  it('a hass change of another entity does not redraw, a change of this one does', async () => {
    const { el } = await mount('sun.sun', [ent('sun.sun', 'a'), ent('light.x', 'on')]);
    const before = q(el, '.val');
    const same = makeHass([ent('sun.sun', 'a'), ent('light.x', 'off')]).hass;
    same.states['sun.sun'] = (el.hass as HomeAssistant).states['sun.sun']!;
    Object.assign(same, { entities: (el.hass as HomeAssistant).entities, devices: (el.hass as HomeAssistant).devices, locale: (el.hass as HomeAssistant).locale, themes: (el.hass as HomeAssistant).themes, formatEntityState: (el.hass as HomeAssistant).formatEntityState });
    el.hass = same;
    await el.updateComplete;
    expect(q(el, '.val')).toBe(before);
    el.hass = makeHass([ent('sun.sun', 'b')]).hass;
    await el.updateComplete;
    expect(text(q(el, '.val'))).toBe('b');
  });

  it('getConfigElement makes the editor', async () => {
    expect((await LiquidHomeEntityCard.getConfigElement()).localName).toBe(TAGS.entityEditor);
  });
});
