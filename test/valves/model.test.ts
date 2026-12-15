import { describe, expect, it } from 'vitest';
import type { HassEntity } from '@decibel95/liquid-core';
import {
  VALVE_FEATURE,
  pairChips,
  showStop,
  sliderValue,
  slotToggle,
  valveCommand,
  valveGlyph,
  valveLayout,
  valveSub,
  valveTint,
  valveView,
  type ValveView,
  type ValveWords,
} from '../../src/valves/model';
import { valveEntity } from '../cards/valve/fixtures';

const view = (state: string, attrs: Record<string, unknown> = {}): ValveView => valveView(valveEntity('valve.test', state, attrs));
const words: ValveWords = { state: 'Open', open: 'Open', closed: 'Closed', percent: (n) => `${n}%` };

describe('feature bits', () => {
  it('are the bits of HA ValveEntityFeature', () => {
    expect(VALVE_FEATURE).toEqual({ OPEN: 1, CLOSE: 2, SET_POSITION: 4, STOP: 8 });
  });
});

describe('valveView', () => {
  it('reads the four features bit by bit', () => {
    const feats = (n: number) => view('open', { supported_features: n }).features;
    expect(feats(0)).toEqual({ open: false, close: false, setPosition: false, stop: false });
    expect(feats(1)).toEqual({ open: true, close: false, setPosition: false, stop: false });
    expect(feats(2)).toEqual({ open: false, close: true, setPosition: false, stop: false });
    expect(feats(4)).toEqual({ open: false, close: false, setPosition: true, stop: false });
    expect(feats(8)).toEqual({ open: false, close: false, setPosition: false, stop: true });
    expect(feats(15)).toEqual({ open: true, close: true, setPosition: true, stop: true });
    expect(feats(10)).toEqual({ open: false, close: true, setPosition: false, stop: true });
  });

  it('reads no feature from a missing or odd supported_features', () => {
    const none = { open: false, close: false, setPosition: false, stop: false };
    expect(view('open', { supported_features: undefined }).features).toEqual(none);
    expect(view('open', { supported_features: 'x' }).features).toEqual(none);
    expect(view('open', { supported_features: null }).features).toEqual(none);
  });

  it('keeps the five states and reads any other word as unknown', () => {
    for (const s of ['open', 'opening', 'closing', 'closed', 'unavailable'] as const) expect(view(s).state).toBe(s);
    expect(view('unknown').state).toBe('unknown');
    expect(view('on').state).toBe('unknown');
    expect(view('').state).toBe('unknown');
  });

  it('is available except while unavailable', () => {
    expect(view('open').available).toBe(true);
    expect(view('unknown').available).toBe(true);
    expect(view('unavailable').available).toBe(false);
  });

  it('moves while opening or closing only', () => {
    expect(view('opening').moving).toBe(true);
    expect(view('closing').moving).toBe(true);
    expect(view('open').moving).toBe(false);
    expect(view('closed').moving).toBe(false);
    expect(view('unavailable').moving).toBe(false);
  });

  it('reads reports_position only when it is true', () => {
    expect(view('open', { reports_position: true }).reportsPosition).toBe(true);
    expect(view('open', { reports_position: false }).reportsPosition).toBe(false);
    expect(view('open', { reports_position: 'true' }).reportsPosition).toBe(false);
    expect(view('open').reportsPosition).toBe(false);
  });

  it('reads current_position as a number from 0 to 100', () => {
    expect(view('open', { current_position: 40 }).position).toBe(40);
    expect(view('open', { current_position: 0 }).position).toBe(0);
    expect(view('open', { current_position: 100 }).position).toBe(100);
    expect(view('open', { current_position: 40.5 }).position).toBe(40.5);
    expect(view('open', { current_position: '40' }).position).toBe(40);
    expect(view('open', { current_position: 140 }).position).toBe(100);
    expect(view('open', { current_position: -5 }).position).toBe(0);
  });

  it('has no position when the attribute is missing, null or not a number', () => {
    expect(view('open').position).toBeNull();
    expect(view('open', { current_position: null }).position).toBeNull();
    expect(view('open', { current_position: 'abc' }).position).toBeNull();
    expect(view('open', { current_position: Number.NaN }).position).toBeNull();
    expect(view('open', { current_position: Infinity }).position).toBeNull();
  });

  it('names the valve by friendly_name, else the entity id', () => {
    expect(view('open', { friendly_name: 'Back Garden' }).name).toBe('Back Garden');
    expect(view('open', { friendly_name: '' }).name).toBe('valve.test');
    expect(view('open', { friendly_name: 4 }).name).toBe('valve.test');
    expect(view('open').entityId).toBe('valve.test');
  });

  it('reads device_class as a string or null', () => {
    expect(view('open', { device_class: 'gas' }).deviceClass).toBe('gas');
    expect(view('open', { device_class: 3 }).deviceClass).toBeNull();
    expect(view('open').deviceClass).toBeNull();
  });

  it('survives a state without attributes', () => {
    const s = { entity_id: 'valve.x', state: 'open' } as unknown as HassEntity;
    expect(valveView(s).features).toEqual({ open: false, close: false, setPosition: false, stop: false });
  });
});

describe('valveLayout', () => {
  const pos = view('open', { supported_features: 15, reports_position: true });
  const posNoReport = view('open', { supported_features: 15, reports_position: false });
  const plain = view('open', { supported_features: 3, reports_position: false });
  const plainReports = view('open', { supported_features: 3, reports_position: true });

  it('auto is the slider for a valve that sets and reports a position', () => {
    expect(valveLayout(pos, 'auto')).toBe('slider');
  });
  it('auto is the pair for a valve that does not report its position or cannot set one', () => {
    expect(valveLayout(posNoReport, 'auto')).toBe('pair');
    expect(valveLayout(plain, 'auto')).toBe('pair');
    expect(valveLayout(plainReports, 'auto')).toBe('pair');
  });
  it('pair is always the pair', () => {
    expect(valveLayout(pos, 'pair')).toBe('pair');
    expect(valveLayout(plain, 'pair')).toBe('pair');
  });
  it('position is the slider whenever the valve can be set to a position', () => {
    expect(valveLayout(pos, 'position')).toBe('slider');
    expect(valveLayout(posNoReport, 'position')).toBe('slider');
  });
  it('position falls back to the pair for a valve that cannot be set', () => {
    expect(valveLayout(plain, 'position')).toBe('pair');
    expect(valveLayout(plainReports, 'position')).toBe('pair');
  });
});

describe('valveTint (P7-COL-4)', () => {
  it('is neutral for open, opening and closing', () => {
    expect(valveTint('open')).toBe('neutral');
    expect(valveTint('opening')).toBe('neutral');
    expect(valveTint('closing')).toBe('neutral');
  });
  it('is plain for closed, unavailable and unknown', () => {
    expect(valveTint('closed')).toBe('plain');
    expect(valveTint('unavailable')).toBe('plain');
    expect(valveTint('unknown')).toBe('plain');
  });
});

describe('valveGlyph (P7-CHO-9 A)', () => {
  it('draws a drop by default and a gauge for gas', () => {
    expect(valveGlyph(view('open'))).toBe('drop');
    expect(valveGlyph(view('open', { device_class: 'water' }))).toBe('drop');
    expect(valveGlyph(view('open', { device_class: 'gas' }))).toBe('gauge');
  });
  it('lets the icon option win over the class', () => {
    expect(valveGlyph(view('open', { device_class: 'gas' }), 'drop')).toBe('drop');
    expect(valveGlyph(view('open', { device_class: 'water' }), 'gauge')).toBe('gauge');
    expect(valveGlyph(view('open'), undefined)).toBe('drop');
  });
});

describe('sliderValue', () => {
  it('is the reported position, 0 included', () => {
    expect(sliderValue(view('open', { current_position: 40 }))).toBe(40);
    expect(sliderValue(view('open', { current_position: 0 }))).toBe(0);
    expect(sliderValue(view('closed', { current_position: 100 }))).toBe(100);
  });
  it('follows the state without a position: full while open, empty otherwise', () => {
    expect(sliderValue(view('open'))).toBe(100);
    expect(sliderValue(view('closed'))).toBe(0);
    expect(sliderValue(view('opening'))).toBe(0);
    expect(sliderValue(view('closing'))).toBe(0);
    expect(sliderValue(view('unknown'))).toBe(0);
  });
});

describe('valveSub', () => {
  const pos = (state: string, p: number | null) => view(state, p === null ? {} : { current_position: p });

  it('adds the position to an open, opening or closing valve on the slider layout', () => {
    expect(valveSub(pos('open', 40), 'slider', words)).toBe('Open, 40%');
    expect(valveSub(pos('opening', 40), 'slider', { ...words, state: 'Opening' })).toBe('Opening, 40%');
    expect(valveSub(pos('closing', 12), 'slider', { ...words, state: 'Closing' })).toBe('Closing, 12%');
  });
  it('rounds the position', () => {
    expect(valveSub(pos('open', 40.4), 'slider', words)).toBe('Open, 40%');
    expect(valveSub(pos('open', 40.5), 'slider', words)).toBe('Open, 41%');
  });
  it('shows the word alone for closed, unknown and unavailable', () => {
    expect(valveSub(pos('closed', 0), 'slider', { ...words, state: 'Closed' })).toBe('Closed');
    expect(valveSub(pos('unknown', 40), 'slider', { ...words, state: 'Unknown' })).toBe('Unknown');
    expect(valveSub(pos('unavailable', 40), 'slider', { ...words, state: 'Unavailable' })).toBe('Unavailable');
  });
  it('shows the word alone on the pair layout and without a position', () => {
    expect(valveSub(pos('open', 40), 'pair', words)).toBe('Open');
    expect(valveSub(pos('open', null), 'slider', words)).toBe('Open');
  });
  it('shows 0% for an open valve at position 0', () => {
    expect(valveSub(pos('open', 0), 'slider', words)).toBe('Open, 0%');
  });
  it('follows the drag preview: 0 reads closed, anything else open with its percentage', () => {
    expect(valveSub(pos('open', 40), 'slider', words, 0)).toBe('Closed');
    expect(valveSub(pos('open', 40), 'slider', words, 0.4)).toBe('Closed');
    expect(valveSub(pos('closed', 0), 'slider', words, 70)).toBe('Open, 70%');
    expect(valveSub(pos('closed', 0), 'slider', words, 99.6)).toBe('Open, 100%');
    expect(valveSub(pos('closed', 0), 'slider', words, 250)).toBe('Open, 100%');
    expect(valveSub(pos('closed', 0), 'slider', words, -3)).toBe('Closed');
  });
});

describe('showStop (P7-TOK-7)', () => {
  const moving = view('opening', { supported_features: 15 });
  it('shows only on the slider, while moving, with STOP and the option on', () => {
    expect(showStop(moving, 'slider', true)).toBe(true);
    expect(showStop(view('closing', { supported_features: 15 }), 'slider', true)).toBe(true);
  });
  it('hides on the pair layout', () => {
    expect(showStop(moving, 'pair', true)).toBe(false);
  });
  it('hides when the option is off', () => {
    expect(showStop(moving, 'slider', false)).toBe(false);
  });
  it('hides without the STOP feature', () => {
    expect(showStop(view('opening', { supported_features: 7 }), 'slider', true)).toBe(false);
  });
  it('hides while the valve is not moving', () => {
    expect(showStop(view('open', { supported_features: 15 }), 'slider', true)).toBe(false);
    expect(showStop(view('closed', { supported_features: 15 }), 'slider', true)).toBe(false);
    expect(showStop(view('unavailable', { supported_features: 15 }), 'slider', true)).toBe(false);
  });
});

describe('valveCommand', () => {
  const both = (state: string) => view(state, { supported_features: 3 });
  it('opens a closed, closing, opening and unknown valve, and closes an open, opening, closing and unknown one', () => {
    expect(valveCommand(both('closed'), 'open')).toBe('open_valve');
    expect(valveCommand(both('closing'), 'open')).toBe('open_valve');
    expect(valveCommand(both('opening'), 'open')).toBe('open_valve');
    expect(valveCommand(both('unknown'), 'open')).toBe('open_valve');
    expect(valveCommand(both('open'), 'close')).toBe('close_valve');
    expect(valveCommand(both('opening'), 'close')).toBe('close_valve');
    expect(valveCommand(both('closing'), 'close')).toBe('close_valve');
    expect(valveCommand(both('unknown'), 'close')).toBe('close_valve');
  });
  it('sends nothing when already there', () => {
    expect(valveCommand(both('open'), 'open')).toBeNull();
    expect(valveCommand(both('closed'), 'close')).toBeNull();
  });
  it('sends nothing without the feature', () => {
    expect(valveCommand(view('closed', { supported_features: 2 }), 'open')).toBeNull();
    expect(valveCommand(view('open', { supported_features: 1 }), 'close')).toBeNull();
    expect(valveCommand(view('closed', { supported_features: 0 }), 'open')).toBeNull();
  });
  it('sends nothing while unavailable', () => {
    expect(valveCommand(both('unavailable'), 'open')).toBeNull();
    expect(valveCommand(both('unavailable'), 'close')).toBeNull();
  });
});

describe('pairChips (P7-CHO-10 A)', () => {
  it('tints only Open, only while open', () => {
    expect(pairChips(view('open', { supported_features: 3 }))).toEqual({
      close: { disabled: false, pressed: false, tinted: false },
      open: { disabled: false, pressed: true, tinted: true },
    });
  });
  it('presses and tints nothing for Open while closed; Close is pressed but never tinted', () => {
    expect(pairChips(view('closed', { supported_features: 3 }))).toEqual({
      close: { disabled: false, pressed: true, tinted: false },
      open: { disabled: false, pressed: false, tinted: false },
    });
  });
  it('presses and tints neither while opening or closing', () => {
    for (const s of ['opening', 'closing']) {
      expect(pairChips(view(s, { supported_features: 3 }))).toEqual({
        close: { disabled: false, pressed: false, tinted: false },
        open: { disabled: false, pressed: false, tinted: false },
      });
    }
  });
  it('disables the chip whose feature is missing', () => {
    expect(pairChips(view('open', { supported_features: 1 })).close.disabled).toBe(true);
    expect(pairChips(view('open', { supported_features: 1 })).open.disabled).toBe(false);
    expect(pairChips(view('open', { supported_features: 2 })).open.disabled).toBe(true);
    expect(pairChips(view('open', { supported_features: 2 })).close.disabled).toBe(false);
  });
  it('disables both while unavailable', () => {
    const chips = pairChips(view('unavailable', { supported_features: 3 }));
    expect(chips.close.disabled).toBe(true);
    expect(chips.open.disabled).toBe(true);
  });
});

describe('slotToggle (compact size)', () => {
  const both = (state: string) => view(state, { supported_features: 3 });
  it('closes an open or opening valve and shows it pressed', () => {
    expect(slotToggle(both('open'))).toEqual({ command: 'close_valve', pressed: true, disabled: false });
    expect(slotToggle(both('opening'))).toEqual({ command: 'close_valve', pressed: true, disabled: false });
  });
  it('opens a closed, closing or unknown valve', () => {
    expect(slotToggle(both('closed'))).toEqual({ command: 'open_valve', pressed: false, disabled: false });
    expect(slotToggle(both('closing'))).toEqual({ command: 'open_valve', pressed: false, disabled: false });
    expect(slotToggle(both('unknown'))).toEqual({ command: 'open_valve', pressed: false, disabled: false });
  });
  it('is disabled without the feature it would use', () => {
    expect(slotToggle(view('open', { supported_features: 1 })).disabled).toBe(true);
    expect(slotToggle(view('closed', { supported_features: 2 })).disabled).toBe(true);
    expect(slotToggle(view('closed', { supported_features: 1 })).disabled).toBe(false);
  });
  it('is disabled while unavailable', () => {
    expect(slotToggle(both('unavailable')).disabled).toBe(true);
  });
});


describe('numeric reading of current_position and supported_features (strings)', () => {
  it.each([
    ['-5', 0],
    ['1.5', 1.5],
    [' 40 ', 40],
    ['4e1', null],
    ['', null],
    [' ', null],
    ['40%', null],
    ['+40', null],
    ['.5', null],
    ['5.', null],
    ['0', 0],
    ['100', 100],
    ['101', 100],
    ['-0.5', 0],
    ['0x10', null],
  ])('current_position %j reads as %j', (input, expected) => {
    expect(view('open', { current_position: input }).position).toBe(expected);
  });

  it.each([
    ['15', { open: true, close: true, setPosition: true, stop: true }],
    [' 4 ', { open: false, close: false, setPosition: true, stop: false }],
    ['4e1', { open: false, close: false, setPosition: false, stop: false }],
    ['1.5', { open: true, close: false, setPosition: false, stop: false }],
    ['-1', { open: true, close: true, setPosition: true, stop: true }],
  ])('supported_features %j reads as %j', (input, expected) => {
    expect(view('open', { supported_features: input }).features).toEqual(expected);
  });
});
