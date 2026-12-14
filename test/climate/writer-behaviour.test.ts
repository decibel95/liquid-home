// What a caller of the shared climate writer can observe: the power-on rules, the remembered mode, the rate-limit text, the
// optimistic values and when they are dropped. Complements writer.test.ts; written to pin behaviour that mutation testing
// found unpinned, not the write-trace fixtures (those record the 0.12.0 timing and stay unchanged).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POWER_ON_ORDER, acquireWriter, forgetModes, powerOnMode, powerOnModeOf, releaseWriter, rememberMode, rememberedMode } from '../../src/climate/shared/writer';
import { t } from '../../src/climate/i18n';
import type { HassEntity, HomeAssistant } from '../../src/climate/types';
import { APPLIANCE_IDS as ID, allFixtures, appliances, makeHass, mergeFixtures } from './fixtures';

const KITCHEN = 'climate.keuken_airco';
const WH = ID.waterHeater;

const fixture = () => mergeFixtures(allFixtures, appliances());
const entityOf = (id: string, patch: Partial<HassEntity> = {}, attrs: Record<string, unknown> = {}): HassEntity => {
  const s = fixture().states[id];
  return { ...s, ...patch, attributes: { ...s.attributes, ...attrs } };
};

describe('power on mode', () => {
  it('tries heat, cool, heat_cool, auto, fan_only, dry in that order', () => {
    expect(POWER_ON_ORDER).toEqual(['heat', 'cool', 'heat_cool', 'auto', 'fan_only', 'dry']);
    const chain = ['dry', 'fan_only', 'auto', 'heat_cool', 'cool', 'heat'];
    for (let i = 0; i < chain.length; i++) {
      // Only the modes up to here, plus an unknown one listed first: the first of the known order wins.
      expect(powerOnMode(['eco', 'off', ...chain.slice(0, i + 1)])).toBe(chain[i]);
      expect(powerOnMode(['eco', 'off', chain[i]])).toBe(chain[i]);
    }
  });

  it('never goes back to off, also when off is the remembered mode', () => {
    expect(powerOnMode(['off', 'heat'], 'off')).toBe('heat');
    expect(powerOnMode(['off', 'cool', 'heat'], 'off')).toBe('heat');
    expect(powerOnMode(['off'], 'off')).toBeUndefined();
  });
});

describe('remembered mode', () => {
  beforeEach(() => forgetModes());

  it('keeps only real modes: not off, unavailable or unknown, and not without an entity or a mode', () => {
    rememberMode('climate.a', 'cool');
    for (const m of ['off', 'unavailable', 'unknown', '']) {
      rememberMode('climate.a', m);
      expect(rememberedMode('climate.a')).toBe('cool');
    }
    rememberMode('climate.b', 'unavailable');
    rememberMode('climate.c', 'unknown');
    rememberMode('climate.d', 'off');
    for (const id of ['climate.b', 'climate.c', 'climate.d']) expect(rememberedMode(id)).toBeUndefined();
    rememberMode('', 'heat');
    expect(rememberedMode('')).toBeUndefined();
  });
});

describe('power on mode of any entity', () => {
  it('a humidifier turns on to on, no entity to nothing', () => {
    expect(powerOnModeOf(entityOf(ID.humidifier))).toBe('on');
    expect(powerOnModeOf(undefined)).toBeUndefined();
  });

  it('a water heater goes back to the last operation it still has, else the first one that is not off', () => {
    const wh = entityOf(WH);
    expect(wh.attributes.operation_list).toContain('off');
    expect(powerOnModeOf(wh)).toBe('eco');
    expect(powerOnModeOf(wh, 'gas')).toBe('gas');
    expect(powerOnModeOf(wh, 'off')).toBe('eco');
    expect(powerOnModeOf(wh, 'not_an_operation')).toBe('eco');
    expect(powerOnModeOf(wh, null)).toBe('eco');
  });

  it('a water heater without operations turns on with on, when it can turn on at all', () => {
    expect(powerOnModeOf(entityOf(WH, {}, { operation_list: undefined, supported_features: 1 | 8 }))).toBe('on');
    expect(powerOnModeOf(entityOf(WH, {}, { operation_list: ['off'], supported_features: 8 }))).toBe('on');
    expect(powerOnModeOf(entityOf(WH, {}, { operation_list: undefined, supported_features: 1 }))).toBeUndefined();
  });

  it('a climate uses its hvac modes', () => {
    expect(powerOnModeOf(entityOf(KITCHEN, {}, { hvac_modes: ['off', 'cool', 'heat'] }), 'cool')).toBe('cool');
  });
});

describe('climate writer behaviour', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    forgetModes();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const held: ReturnType<typeof acquireWriter>[] = [];
  afterEach(() => held.splice(0).forEach(releaseWriter));

  const make = (entity: string, patch: Partial<HassEntity> = {}, onCall?: (service: string, data: any) => void | Promise<void>) => {
    const f = fixture();
    f.states[entity] = { ...f.states[entity], ...patch };
    const calls: { domain: string; service: string; data: any }[] = [];
    const hass = makeHass(f, '°C', ((domain: string, service: string, data: any) => {
      calls.push({ domain, service, data });
      return onCall?.(service, data);
    }) as HomeAssistant['callService']);
    const w = acquireWriter(entity);
    held.push(w);
    w.hass = hass;
    return { w, calls, hass };
  };
  const report = (hass: HomeAssistant, id: string, state: string | undefined, attrs: Record<string, unknown> = {}) => {
    hass.states[id] = { ...hass.states[id], ...(state === undefined ? {} : { state }), attributes: { ...hass.states[id].attributes, ...attrs } };
  };

  it('the delay is in seconds and decides when pending changes go out', async () => {
    const { w, calls } = make(KITCHEN);
    expect(w.delay).toBe(1.5);
    w.delay = 3;
    expect(w.delay).toBe(3);
    w.set({ temperature: 22 });
    await vi.advanceTimersByTimeAsync(2999);
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(1);
  });

  it('setting a mode remembers it for the power button', () => {
    const { w } = make(KITCHEN);
    w.setMode('heat_cool');
    expect(rememberedMode(KITCHEN)).toBe('heat_cool');
    w.setMode('off');
    expect(rememberedMode(KITCHEN)).toBe('heat_cool');
    expect(w.modeChanging).toBe(true);
  });

  it('observing the entity remembers its mode, and off is not remembered', () => {
    const { w, hass } = make(KITCHEN, { state: 'heat' });
    w.observe(hass);
    expect(rememberedMode(KITCHEN)).toBe('heat');
    report(hass, KITCHEN, 'off');
    w.observe(hass);
    expect(rememberedMode(KITCHEN)).toBe('heat');
  });

  it('the power button sends nothing when the unit has no mode to turn on to', async () => {
    const { w, calls } = make(KITCHEN, { state: 'off', attributes: { ...fixture().states[KITCHEN].attributes, hvac_modes: ['off'] } });
    w.togglePower('off');
    expect(w.modeChanging).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toEqual([]);
  });

  it('the power button sends off when on', async () => {
    const { w, calls } = make(KITCHEN, { state: 'cool' });
    w.togglePower('cool');
    await vi.advanceTimersByTimeAsync(1500);
    expect(calls).toEqual([{ domain: 'climate', service: 'set_hvac_mode', data: { entity_id: KITCHEN, hvac_mode: 'off' } }]);
  });

  describe('a held value', () => {
    it('stays held while the entity reports another value, and goes when it reports the same', async () => {
      const { w, hass } = make(KITCHEN);
      w.set({ temperature: 22 });
      await vi.advanceTimersByTimeAsync(1500);
      report(hass, KITCHEN, undefined, { temperature: 19 });
      w.observe(hass);
      expect(w.local).toEqual({ temperature: 22 });
      report(hass, KITCHEN, undefined, { temperature: 22 });
      w.observe(hass);
      expect(w.local).toEqual({});
      // Reported again, with nothing held: nothing comes back.
      w.observe(hass);
      expect(w.local).toEqual({});
    });

    it('one that was set from outside has no send record and is dropped only when reported', () => {
      const { w, hass } = make(KITCHEN);
      w.inflight = { temperature: 22 };
      expect(() => w.observe(hass)).not.toThrow();
      expect(w.local).toEqual({ temperature: 22 });
      report(hass, KITCHEN, undefined, { temperature: 22 });
      w.observe(hass);
      expect(w.local).toEqual({});
    });

    it('a climate mode stays held when the entity reports another mode, however it changed', async () => {
      const { w, hass } = make(KITCHEN, { state: 'off' });
      w.setMode('cool');
      await vi.advanceTimersByTimeAsync(1500);
      report(hass, KITCHEN, 'heat');
      w.observe(hass);
      expect(w.local).toEqual({ hvac_mode: 'cool' });
    });
  });

  describe('a water heater', () => {
    it('answers turn_on in its own mode: the held mode goes when the state moved', async () => {
      const { w, hass, calls } = make(WH, { state: 'off' });
      w.setMode('on');
      await vi.advanceTimersByTimeAsync(1500);
      expect(calls.map((c) => c.service)).toContain('turn_on');
      expect(w.local).toEqual({ hvac_mode: 'on' });
      report(hass, WH, 'eco');
      w.observe(hass);
      expect(w.local).toEqual({});
    });

    it('keeps the held mode while the state has not moved', async () => {
      const { w, hass } = make(WH, { state: 'eco' });
      w.setMode('gas');
      await vi.advanceTimersByTimeAsync(1500);
      w.observe(hass);
      expect(w.local).toEqual({ hvac_mode: 'gas' });
    });

    it('a mode set from outside has no send record: a new state does not answer it', () => {
      const { w, hass } = make(WH, { state: 'eco' });
      w.inflight = { hvac_mode: 'gas' };
      w.observe(hass);
      expect(w.local).toEqual({ hvac_mode: 'gas' });
    });

    it('a held setpoint is not answered by a change of state', async () => {
      const { w, hass } = make(WH, { state: 'eco' });
      w.set({ temperature: 55 });
      await vi.advanceTimersByTimeAsync(1500);
      report(hass, WH, 'gas');
      w.observe(hass);
      expect(w.local).toEqual({ temperature: 55 });
    });
  });

  describe('a failed call', () => {
    const fail = async (err: unknown) => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      spy.mockClear();
      const { w, hass } = make(KITCHEN, {}, () => Promise.reject(err));
      w.observe(hass);
      w.set({ temperature: 22 });
      await vi.advanceTimersByTimeAsync(1500);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(w.local).toEqual({});
      const error = w.error;
      held.splice(0).forEach(releaseWriter);
      return { error, hass };
    };

    it('shows the rate-limit text for a rate limit, whichever way HA words it', async () => {
      const rate = t(makeHass(fixture()), 'common.rateLimited');
      const failed = t(makeHass(fixture()), 'common.commandFailed');
      expect(rate).not.toBe(failed);
      const limited: unknown[] = [
        new Error('Rate limit reached'),
        { message: 'rate_limit exceeded' },
        { message: 'Too Many Requests' },
        { message: 'rate-limit' },
        { message: 'ratelimit' },
        new Error('Error 429 from the cloud'),
        { code: 'home_assistant_error', message: 'RATE LIMIT' },
      ];
      for (const err of limited) expect((await fail(err)).error).toBe(rate);
    });

    it('shows the plain text for any other failure, also one without a readable message', async () => {
      const failed = t(makeHass(fixture()), 'common.commandFailed');
      const other: unknown[] = [new Error('Device offline'), { code: 'unknown_error' }, { message: 429 }, { message: 'rate  limit' }, { message: 'error 4290' }, 'rate limit', new Error('')];
      for (const err of other) expect((await fail(err)).error).toBe(failed);
    });
  });
});
