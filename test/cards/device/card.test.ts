// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { thresholdColour } from '@decibel95/liquid-core';
import { CARD_TYPES } from '../../../src/const';
import '../../../src/cards/device';
import { foldKey } from '../../../src/cards/device/card';
import { $, $$, backup, bridge, cardHass, mount, multisensor, outsideLive, outsideTemperature, outsideUnavailable, panel, rowNames, settle, sun } from './helpers';
import { FakeConnection, streamEvent } from './fake-connection';
import { makeDeviceHass } from '../../devices/fixtures';

const sheet = vi.hoisted(() => ({ calls: [] as { host: HTMLElement; config: Record<string, unknown> }[] }));
vi.mock('../../../src/cards/sheet/open', () => ({
  openEntitySheet: (host: HTMLElement, config: Record<string, unknown>) => sheet.calls.push({ host, config }),
}));

const SENSOR_ROWS = ['Temperature', 'Humidity', 'Pressure', 'Illuminance', 'Carbon dioxide', 'Power', 'Energy', 'Voltage', 'Door', 'Moisture', 'Motion'];
const MEASUREMENT = [
  'sensor.multisensor_carbon_dioxide',
  'sensor.multisensor_humidity',
  'sensor.multisensor_illuminance',
  'sensor.multisensor_power',
  'sensor.multisensor_pressure',
  'sensor.multisensor_temperature',
  'sensor.multisensor_voltage',
];
const DIAG_MEASUREMENT = ['sensor.multisensor_link_quality', 'sensor.multisensor_signal_strength'];

beforeEach(() => {
  sessionStorage.clear();
  sheet.calls.length = 0;
});
afterEach(() => {
  document.body.textContent = '';
  vi.useRealTimers();
});

describe('Multisensor fixture', () => {
  it('closed: header, Controls and Sensors open, Configuration and Diagnostic collapsed, the child panel last', async () => {
    const card = await mount(cardHass(multisensor()), { device: 'multisensor' });
    expect($(card, 'h2')!.textContent).toBe('Multisensor');
    expect($(card, 'header .sub')!.textContent).toBe('Kitchen');
    // Battery pinned in the pill (87 %, normal band: the neutral), not repeated as a row.
    const pill = $(card, 'button.battery')!;
    expect(pill.classList.contains('pill')).toBe(true);
    expect(pill.getAttribute('aria-label')).toBe('Battery 87%');
    expect(pill.textContent!.trim()).toBe('87%');
    expect((pill.querySelector('svg') as SVGElement).style.color).toBe(thresholdColour('normal', 'dark'));
    expect($$(card, '.mitem .mlabel').map((e) => e.textContent)).not.toContain('Battery');
    // Panels in HA order, then the child device.
    expect($$(card, '.mpanel').map((p) => p.getAttribute('aria-label'))).toEqual(['Controls', 'Sensors', 'Configuration', 'Diagnostic', 'Socket']);
    expect(rowNames(panel(card, 'Controls')!)).toEqual(['Child lock', 'Indicator LED', 'Light']);
    expect(rowNames(panel(card, 'Sensors')!)).toEqual(SENSOR_ROWS);
    for (const label of ['Configuration', 'Diagnostic']) {
      const p = panel(card, label)!;
      const head = p.querySelector('button.shead')!;
      expect(head.getAttribute('aria-expanded')).toBe('false');
      expect(head.querySelector('.cnt')!.textContent).toBe('4');
      expect(head.querySelector('.chev')!.classList.contains('open')).toBe(false);
      const fold = p.querySelector('.fold')!;
      expect(fold.hasAttribute('inert')).toBe(true);
      expect(fold.querySelectorAll('.mitem')).toHaveLength(0);
    }
    // Controls and Sensors keep the plain head (not a button).
    expect(panel(card, 'Sensors')!.querySelector('.mhead')).not.toBeNull();
    expect(panel(card, 'Sensors')!.querySelector('button.shead')).toBeNull();
    // Hidden, event and notify entities are not shown (P4-CHO-34); GD10: every row, no cap.
    expect($$(card, '.mitem')).toHaveLength(3 + 11 + 1);
    expect($$(card, '.mitem').map((b) => b.dataset.entity)).not.toContain('sensor.multisensor_raw_value');
    // Seven measurement rows draw a row sparkline (Energy is total: none).
    expect($$(card, '[data-spark]').map((e) => e.dataset.spark).sort()).toEqual(MEASUREMENT);
    // One backdrop-filter: only the card glass (dialChrome .lc), across every style sheet of the card.
    expect($(card, 'section.lc')!.classList.contains('rim')).toBe(true);
    const styles = [(customElements.get('liquid-home-device-card') as unknown as { styles: unknown }).styles].flat(Infinity) as { cssText: string }[];
    expect(styles.map((c) => c.cssText).join('\n').match(/(?<!-)backdrop-filter:/g)).toHaveLength(1);
    // The section head's accessible name carries the count (as the board: "Configuration, 4") and it is a pointer target.
    expect(panel(card, 'Configuration')!.querySelector('button.shead')!.getAttribute('aria-label')).toBe('Configuration, 4');
    expect(styles.map((c) => c.cssText).join('\n')).toMatch(/\.shead\s*\{[^}]*cursor:\s*pointer/);
    // The header icon fades like the sensor card (GD8): the wrapper carries the colour and band-motion.
    expect($(card, 'header .hband')!.classList.contains('band-motion')).toBe(true);
    expect($(card, 'header .hband .hicon')).not.toBeNull();
  });

  it('open: both folds expanded show every row and the two diagnostic sparklines', async () => {
    const card = await mount(cardHass(multisensor()), { device: 'multisensor' });
    for (const label of ['Configuration', 'Diagnostic']) panel(card, label)!.querySelector<HTMLButtonElement>('button.shead')!.click();
    await settle(card);
    expect(rowNames(panel(card, 'Configuration')!)).toEqual(['Humidity offset', 'Reporting interval', 'Sensitivity', 'Temperature offset']);
    expect(rowNames(panel(card, 'Diagnostic')!)).toEqual(['Firmware', 'Last seen', 'Link quality', 'Signal strength']);
    for (const label of ['Configuration', 'Diagnostic']) {
      const head = panel(card, label)!.querySelector('button.shead')!;
      expect(head.getAttribute('aria-expanded')).toBe('true');
      expect(head.querySelector('.chev')!.classList.contains('open')).toBe(true);
      expect(panel(card, label)!.querySelector('.fold')!.hasAttribute('inert')).toBe(false);
    }
    expect($$(card, '[data-spark]').map((e) => e.dataset.spark).sort()).toEqual([...MEASUREMENT, ...DIAG_MEASUREMENT].sort());
    // Last seen is a timestamp: its clock time in HA's zone (13:02 UTC is 14:02 in Amsterdam).
    expect(panel(card, 'Diagnostic')!.querySelector('[data-entity="sensor.multisensor_last_seen"] .val')!.textContent).toBe('14:02');
  });

  it('rows: name and value in the accessible name, the value cell never takes a band colour', async () => {
    const hass = multisensor();
    hass.states['binary_sensor.multisensor_moisture'] = { ...hass.states['binary_sensor.multisensor_moisture'], state: 'on' };
    const card = await mount(cardHass(hass), { device: 'multisensor' });
    const row = (id: string) => $(card, `[data-entity="${id}"]`)!;
    expect(row('sensor.multisensor_humidity').getAttribute('aria-label')).toBe('Humidity, 48%');
    const icon = (id: string) => (row(id).querySelector('svg.ricon') as SVGElement).style.color;
    // Moisture is an alert class: on, its icon (and the header icon) take the alert colour (P4-CHO-32, board card 6).
    expect(icon('binary_sensor.multisensor_moisture')).toBe(thresholdColour('alert', 'dark'));
    expect(($(card, 'header .hband') as HTMLElement).style.color).toBe(thresholdColour('alert', 'dark'));
    // Door is not an alert class: off is plain (fg3); Motion on is the neutral; a switch that is off is fg3.
    expect(icon('binary_sensor.multisensor_door')).toBe('var(--lc-fg3)');
    expect(icon('binary_sensor.multisensor_motion')).toBe(thresholdColour('normal', 'dark'));
    expect(icon('switch.multisensor_child_lock')).toBe('var(--lc-fg3)');
    for (const v of $$(card, '.val')) expect(v.getAttribute('style')).toBeNull();
  });

  it('show_diagnostic off drops the Diagnostic panel; show_hidden on adds the hidden row; sparklines off draws none', async () => {
    const card = await mount(cardHass(multisensor()), { device: 'multisensor', show_diagnostic: false, show_hidden: true, sparklines: false });
    expect($$(card, '.mpanel').map((p) => p.getAttribute('aria-label'))).toEqual(['Controls', 'Sensors', 'Configuration', 'Socket']);
    expect(rowNames(panel(card, 'Sensors')!)).toContain('Raw value');
    expect($$(card, '[data-spark]')).toHaveLength(0);
  });
});

describe('real and live devices', () => {
  // Divergence from board card 1: the live HA files the charging sensor under Diagnostic and gives the device an area,
  // so the subline is "Living Room" and Sensors holds only the temperature.
  it('Outside Temperature (live): area subline, battery pinned, charging in a collapsed Diagnostic section', async () => {
    const card = await mount(cardHass(outsideLive()), { device: 'outside' });
    expect($(card, 'header .sub')!.textContent).toBe('Living Room');
    expect($(card, 'button.battery')!.textContent!.trim()).toBe('12%');
    expect($$(card, '.mpanel').map((p) => p.getAttribute('aria-label'))).toEqual(['Sensors', 'Diagnostic']);
    expect(rowNames(panel(card, 'Sensors')!)).toEqual(['Outside Temperature']);
    const head = panel(card, 'Diagnostic')!.querySelector<HTMLButtonElement>('button.shead')!;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    head.click();
    await settle(card);
    expect(rowNames(panel(card, 'Diagnostic')!)).toEqual(['Battery charging']);
  });

  it('Outside Temperature (board card 1): 3 entities, battery 12 % pinned in the warn band, no child panel', async () => {
    const card = await mount(cardHass(outsideTemperature()), { device: 'outside' });
    expect($(card, 'h2')!.textContent).toBe('Outside Temperature');
    expect($(card, 'header .sub')!.textContent).toBe('3 entities');
    const pill = $(card, 'button.battery')!;
    expect(pill.textContent!.trim()).toBe('12%');
    // Above the alert edge of 10, at or below the warn edge of 30: warn, on the icon only.
    expect((pill.querySelector('svg') as SVGElement).style.color).toBe(thresholdColour('warn', 'dark'));
    expect(pill.querySelector('span')!.getAttribute('style')).toBeNull();
    expect(rowNames(panel(card, 'Sensors')!)).toEqual(['Outside Temperature', 'Battery charging']);
    expect($(card, '.mpanel.child')).toBeNull();
  });

  it('Sun: six timestamp sensors in the lone Diagnostic section, which opens itself; no controls, no sparkline', async () => {
    const card = await mount(cardHass(sun()), { device: 'sun' });
    expect($$(card, '.mpanel').map((p) => p.getAttribute('aria-label'))).toEqual(['Diagnostic']);
    expect($(card, 'header .sub')!.textContent).toBe('6 entities');
    expect($(card, 'button.battery')).toBeNull();
    expect(panel(card, 'Diagnostic')!.querySelector('button.shead')!.getAttribute('aria-expanded')).toBe('true');
    expect(rowNames(panel(card, 'Diagnostic')!)).toEqual(['Next dawn', 'Next dusk', 'Next midnight', 'Next noon', 'Next rising', 'Next setting']);
    // Clock times in HA's zone (Europe/Amsterdam, UTC+1 in December).
    expect($(card, '[data-entity="sensor.sun_next_noon"] .val')!.textContent).toBe('12:24');
    expect($$(card, '[data-spark]')).toHaveLength(0);
  });

  it('Backup: the event entity is not shown; the subline is the model', async () => {
    const card = await mount(cardHass(backup()), { device: 'backup' });
    expect($(card, 'header .sub')!.textContent).toBe('Home Assistant Backup');
    const ids = $$(card, '.mitem').map((b) => b.dataset.entity);
    expect(ids).toHaveLength(5);
    expect(ids).not.toContain('event.backup_automatic_backup');
    // Unknown states read as HA's word, at the unavailable look.
    expect($(card, '[data-entity="sensor.backup_next_scheduled_automatic_backup"] .val.un')!.textContent).toBe('Unknown');
  });

  it('Bridge: a diagnostic-only device opens its lone section; the subline is the area', async () => {
    const card = await mount(cardHass(bridge()), { device: 'bridge' });
    expect($(card, 'header .sub')!.textContent).toBe('Hall');
    const head = panel(card, 'Diagnostic')!.querySelector('button.shead')!;
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(rowNames(panel(card, 'Diagnostic')!)).toEqual(['Connectivity', 'Firmware', 'Last seen', 'Signal strength']);
    expect($$(card, '[data-spark]').map((e) => e.dataset.spark)).toEqual(['sensor.bridge_signal_strength']);
  });

  it('every entity unavailable: header icon at 0.5, subline Unavailable, pill "--", rows dimmed, no sparkline', async () => {
    const card = await mount(cardHass(outsideUnavailable()), { device: 'outside' });
    expect($(card, 'header .hicon')!.classList.contains('un')).toBe(true);
    expect($(card, 'header .sub')!.textContent).toBe('Unavailable');
    const pill = $(card, 'button.battery')!;
    expect(pill.textContent!.trim()).toBe('--');
    expect(pill.getAttribute('aria-label')).toBe('Battery --');
    expect((pill.querySelector('svg') as SVGElement).style.color).toBe('var(--lc-fg3)');
    const rows = $$(card, '.mitem');
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.querySelector('svg.ricon')!.classList.contains('un')).toBe(true);
      expect(r.querySelector('.val.un')!.textContent).toBe('Unavailable');
    }
    expect($$(card, '[data-spark]')).toHaveLength(0);
  });
});

describe('child devices', () => {
  it('a child panel headed by the child name, rows by deviceRows, no sub-sections', async () => {
    const card = await mount(cardHass(multisensor()), { device: 'multisensor' });
    const child = $(card, '.mpanel.child')!;
    expect(child.getAttribute('aria-label')).toBe('Socket');
    expect(child.querySelector('.mhead')!.textContent).toBe('Socket');
    expect(child.querySelector('button.shead')).toBeNull();
    expect([...child.querySelectorAll<HTMLElement>('.mitem')].map((b) => b.dataset.entity)).toEqual(['switch.socket_switch']);
  });

  it('a child keeps its battery entity as a row (the child has no pill); the parent battery stays pinned', async () => {
    const hass = multisensor();
    hass.entities!['sensor.socket_battery'] = { entity_id: 'sensor.socket_battery', platform: 'x', device_id: 'socket', name: 'Battery' } as never;
    hass.states['sensor.socket_battery'] = { entity_id: 'sensor.socket_battery', state: '64', attributes: { device_class: 'battery', unit_of_measurement: '%', state_class: 'measurement' } } as never;
    const card = await mount(cardHass(hass), { device: 'multisensor' });
    expect([...$(card, '.mpanel.child')!.querySelectorAll<HTMLElement>('.mitem')].map((b) => b.dataset.entity)).toEqual(['switch.socket_switch', 'sensor.socket_battery']);
    expect($$(card, '.mitem .mlabel').filter((e) => e.textContent === 'Battery')).toHaveLength(1);
  });

  it('no parent_device_id (HA before 2026.9): no child panel; a device reached via_device_id is not a child', async () => {
    const hass = multisensor();
    hass.devices!.socket = { ...hass.devices!.socket, parent_device_id: undefined };
    const card = await mount(cardHass(hass), { device: 'multisensor' });
    expect($(card, '.mpanel.child')).toBeNull();
    expect($$(card, '.mpanel').map((p) => p.getAttribute('aria-label'))).not.toContain('Remote');
  });
});

describe('fold state (GD11, GD12)', () => {
  it('survives a remount and is kept per section', async () => {
    const hass = cardHass(multisensor());
    const card = await mount(hass, { device: 'multisensor' });
    panel(card, 'Configuration')!.querySelector<HTMLButtonElement>('button.shead')!.click();
    await settle(card);
    expect(sessionStorage.getItem(foldKey('multisensor', 'config'))).toBe('1');
    expect(sessionStorage.getItem(foldKey('multisensor', 'diagnostic'))).toBeNull();
    card.remove();
    const again = await mount(hass, { device: 'multisensor' });
    expect(panel(again, 'Configuration')!.querySelector('button.shead')!.getAttribute('aria-expanded')).toBe('true');
    expect(panel(again, 'Diagnostic')!.querySelector('button.shead')!.getAttribute('aria-expanded')).toBe('false');
    // Collapsing again is stored too, and the rows are removed at once.
    panel(again, 'Configuration')!.querySelector<HTMLButtonElement>('button.shead')!.click();
    await settle(again);
    expect(sessionStorage.getItem(foldKey('multisensor', 'config'))).toBe('0');
    expect(panel(again, 'Configuration')!.querySelectorAll('.mitem')).toHaveLength(0);
  });

  it('works when sessionStorage throws (private window): the default, then the card keeps the toggle', async () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const card = await mount(cardHass(multisensor()), { device: 'multisensor' });
    const head = () => panel(card, 'Diagnostic')!.querySelector<HTMLButtonElement>('button.shead')!;
    expect(head().getAttribute('aria-expanded')).toBe('false');
    head().click();
    await settle(card);
    expect(head().getAttribute('aria-expanded')).toBe('true');
    get.mockRestore();
    set.mockRestore();
  });
});

describe('bug hunt fixes', () => {
  const text = (card: Element, sel: string) => $(card, sel)!.textContent!.trim();

  it('a child device without an area shows the parent area in the subline (HA 2026.9)', async () => {
    const card = await mount(cardHass(multisensor()), { device: 'socket' });
    expect(text(card, 'header .sub')).toBe('Kitchen');
  });

  it('a device that is its own parent draws once, with no child panel and no render loop (DV-1)', async () => {
    const h = makeDeviceHass([{ id: 'loop', name: 'Loop', parent_device_id: 'loop', model: 'L-1' }], [{ id: 'sensor.loop_t', state: '1', device_id: 'loop', name: 'T' }]);
    const card = await mount(cardHass(h), { device: 'loop' });
    expect($$(card, '.mpanel')).toHaveLength(1);
    expect($$(card, '.mitem')).toHaveLength(1);
    expect($$(card, '.mpanel.child')).toHaveLength(0);
  });

  it('the subline counts all the own entities, shown or not (DV-4)', async () => {
    const h = makeDeviceHass(
      [{ id: 'pad', name: 'Pad' }],
      [
        { id: 'event.pad_button', state: 'unknown', device_id: 'pad', name: 'Button' },
        { id: 'notify.pad_display', state: 'unknown', device_id: 'pad', name: 'Display' },
        { id: 'sensor.pad_hidden', state: '1', device_id: 'pad', name: 'Hidden', hidden: true },
      ],
    );
    const card = await mount(cardHass(h), { device: 'pad' });
    expect(text(card, 'header .sub')).toBe('3 entities');
  });

  it('draws a short empty line when no row is shown (DV-4)', async () => {
    const h = makeDeviceHass([{ id: 'pad', name: 'Pad' }], [{ id: 'event.pad_button', state: 'unknown', device_id: 'pad', name: 'Button' }]);
    const card = await mount(cardHass(h), { device: 'pad' });
    expect($$(card, '.mitem')).toHaveLength(0);
    expect(text(card, '.body .empty')).toBe('No entities to show');
    const full = await mount(cardHass(outsideTemperature()), { device: 'outside' });
    expect($(full, '.empty')).toBeNull();
  });

  it('an unknown state alone does not make a device unavailable (DV-5)', async () => {
    const h = makeDeviceHass(
      [{ id: 'remote', name: 'Remote', model: 'R-1' }],
      [{ id: 'button.remote_identify', state: 'unknown', device_id: 'remote', name: 'Identify' }],
    );
    const card = await mount(cardHass(h), { device: 'remote' });
    expect(text(card, 'header .sub')).toBe('R-1');
    expect($(card, 'header .hicon')!.classList.contains('un')).toBe(false);
    h.states['button.remote_identify'] = { ...h.states['button.remote_identify'], state: 'unavailable' };
    const gone = await mount(cardHass(h), { device: 'remote' });
    expect(text(gone, 'header .sub')).toBe('Unavailable');
    expect($(gone, 'header .hicon')!.classList.contains('un')).toBe(true);
  });

  it('a device without any name is titled by model, manufacturer, then the unnamed word (DV-6)', async () => {
    const h = makeDeviceHass(
      [
        { id: 'a', name: null, model: 'M-1' },
        { id: 'b', name: null, manufacturer: 'Acme' },
        { id: 'c', name: null },
      ],
      [],
    );
    for (const [id, title] of [['a', 'M-1'], ['b', 'Acme'], ['c', 'Unnamed device']]) {
      const card = await mount(cardHass(h), { device: id });
      expect(text(card, 'h2')).toBe(title);
    }
  });

  it('below 230 px the row sparklines are not drawn and the name keeps a minimum width (DV-7)', async () => {
    const observers: { cb: ResizeObserverCallback; el?: Element }[] = [];
    const Original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      private o: { cb: ResizeObserverCallback; el?: Element };
      constructor(cb: ResizeObserverCallback) {
        this.o = { cb };
        observers.push(this.o);
      }
      observe(el: Element) {
        this.o.el = el;
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    try {
      const card = await mount(cardHass(multisensor()), { device: 'multisensor' });
      const resize = (width: number) =>
        observers[0].cb([{ target: observers[0].el!, borderBoxSize: [{ inlineSize: width, blockSize: 300 }] } as unknown as ResizeObserverEntry], {} as ResizeObserver);
      resize(230);
      await settle(card);
      expect($$(card, '[data-spark]')).toHaveLength(MEASUREMENT.length);
      expect($(card, 'section.lc')!.classList.contains('tiny')).toBe(false);
      resize(229);
      await settle(card);
      expect($$(card, '[data-spark]')).toHaveLength(0);
      expect($(card, 'section.lc')!.classList.contains('tiny')).toBe(true);
      const css = ((customElements.get('liquid-home-device-card') as unknown as { styles: unknown }).styles as unknown[])
        .flat(Infinity)
        .map((c) => (c as { cssText: string }).cssText)
        .join('\n');
      expect(css).toMatch(/\.tiny \.mlabel\s*\{[^}]*min-width:\s*8ch/);
      resize(300);
      await settle(card);
      expect($$(card, '[data-spark]')).toHaveLength(MEASUREMENT.length);
    } finally {
      globalThis.ResizeObserver = Original;
    }
  });
});

describe('battery pill below 353 px (P4-TOK-8)', () => {
  it('turns into a 44 round button and the value moves into the subline', async () => {
    const observers: { cb: ResizeObserverCallback; el?: Element }[] = [];
    const Original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      private o: { cb: ResizeObserverCallback; el?: Element };
      constructor(cb: ResizeObserverCallback) {
        this.o = { cb };
        observers.push(this.o);
      }
      observe(el: Element) {
        this.o.el = el;
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    try {
      const card = await mount(cardHass(outsideTemperature()), { device: 'outside' });
      const resize = (width: number) =>
        observers[0].cb([{ target: observers[0].el!, borderBoxSize: [{ inlineSize: width, blockSize: 300 }] } as unknown as ResizeObserverEntry], {} as ResizeObserver);
      expect(observers[0].el).toBe($(card, 'section.lc'));
      resize(353);
      await settle(card);
      expect($(card, 'button.battery')!.classList.contains('pill')).toBe(true);
      resize(352);
      await settle(card);
      const pill = $(card, 'button.battery')!;
      expect(pill.classList.contains('power')).toBe(true);
      expect(pill.classList.contains('pill')).toBe(false);
      expect(pill.querySelector('span')).toBeNull();
      expect(pill.getAttribute('aria-label')).toBe('Battery 12%');
      expect($(card, 'header .sub')!.textContent).toBe('3 entities, 12%');
    } finally {
      globalThis.ResizeObserver = Original;
    }
  });
});

describe('taps (P4-CHO-26, D-10, D-11)', () => {
  const routing: [string, 'sheet' | 'more-info', string?][] = [
    ['light.multisensor_light', 'sheet', CARD_TYPES.light],
    ['sensor.multisensor_temperature', 'sheet', CARD_TYPES.sensor],
    ['binary_sensor.multisensor_motion', 'sheet', CARD_TYPES.sensor],
    ['switch.multisensor_child_lock', 'more-info'],
    ['switch.socket_switch', 'more-info'],
    ['number.multisensor_temperature_offset', 'more-info'],
    ['select.multisensor_sensitivity', 'more-info'],
    ['update.multisensor_firmware', 'more-info'],
  ];

  it.each(routing)('%s opens %s', async (entityId, where, type) => {
    const card = await mount(cardHass(multisensor()), { device: 'multisensor' });
    for (const label of ['Configuration', 'Diagnostic']) panel(card, label)!.querySelector<HTMLButtonElement>('button.shead')!.click();
    await settle(card);
    const moreInfo: string[] = [];
    card.addEventListener('hass-more-info', (e) => moreInfo.push((e as CustomEvent).detail.entityId));
    const before = { ...(card.hass!.states[entityId] ?? {}) };
    $(card, `[data-entity="${entityId}"]`)!.click();
    if (where === 'sheet') {
      expect(sheet.calls).toEqual([{ host: card, config: { type, entity: entityId, look: expect.objectContaining({ glass: 'dark' }) } }]);
      expect(moreInfo).toEqual([]);
    } else {
      expect(moreInfo).toEqual([entityId]);
      expect(sheet.calls).toEqual([]);
    }
    // No inline toggle: the state is unchanged and no service was called.
    expect(card.hass!.states[entityId]).toMatchObject(before);
    expect(card.hass!.callService).not.toHaveBeenCalled();
  });

  it('the battery pill opens the battery sensor in the sheet', async () => {
    const card = await mount(cardHass(multisensor()), { device: 'multisensor' });
    $(card, 'button.battery')!.click();
    expect(sheet.calls.map((c) => c.config)).toEqual([{ type: CARD_TYPES.sensor, entity: 'sensor.multisensor_battery', look: expect.anything() }]);
  });

  it('History opens the history panel for the device through core openHistoryFor (D-11 branch 1)', async () => {
    const card = await mount(cardHass(multisensor()), { device: 'multisensor' });
    const events: CustomEvent[] = [];
    const on = (e: Event) => events.push(e as CustomEvent);
    window.addEventListener('location-changed', on);
    const history = $(card, 'button.history')!;
    expect(history.getAttribute('aria-label')).toBe('History');
    history.click();
    window.removeEventListener('location-changed', on);
    expect(window.location.pathname + window.location.search).toBe('/history?device_id=multisensor');
    expect(events).toHaveLength(1);
    expect(events[0].detail).toEqual({ replace: false });
  });
});

describe('hub keys (GD13, GD15, D-8)', () => {
  it('collapsed sections acquire no history key; opening acquires, collapsing releases after the grace', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const connection = new FakeConnection();
    const card = await mount(cardHass(multisensor(), connection), { device: 'multisensor' });
    expect(connection.everStreamed()).toEqual(MEASUREMENT);
    // One 24 h stream per row (D-8): the start time is about 24 h back.
    const start = Date.parse(connection.stream('sensor.multisensor_temperature')!.msg.start_time as string);
    expect(Math.round((Date.now() - start) / 3_600_000)).toBe(24);
    const diagnostic = () => panel(card, 'Diagnostic')!.querySelector<HTMLButtonElement>('button.shead')!;
    diagnostic().click();
    await settle(card);
    expect(connection.openStreams()).toEqual([...MEASUREMENT, ...DIAG_MEASUREMENT].sort());
    diagnostic().click();
    await settle(card);
    vi.advanceTimersByTime(5000);
    await Promise.resolve();
    expect(connection.openStreams()).toEqual(MEASUREMENT);
    card.remove();
    vi.advanceTimersByTime(5000);
    await Promise.resolve();
    expect(connection.openStreams()).toEqual([]);
  });

  it('draws the 24 h line of a row from the hub data', async () => {
    const connection = new FakeConnection();
    const card = await mount(cardHass(multisensor(), connection), { device: 'multisensor' });
    const now = Date.now();
    const rows = [20.1, 19.5, 18.9, 20.6, 21.9, 21.4].map((v, i) => [String(v), now - (5 - i) * 3_600_000] as const);
    connection.stream('sensor.multisensor_temperature')!.push(streamEvent('sensor.multisensor_temperature', rows));
    await new Promise((r) => setTimeout(r, 40));
    await settle(card);
    const spark = $(card, '[data-spark="sensor.multisensor_temperature"] .lc-spark-row')!;
    expect(spark.getAttribute('role')).toBe('img');
    expect(spark.hasAttribute('tabindex')).toBe(false);
    expect(spark.querySelector('path')!.getAttribute('d')).toMatch(/^M/);
    expect(spark.getAttribute('aria-label')).toContain('Temperature');
  });
});

describe('hass forwarding', () => {
  it('a new config.components alone still renders, so the history controllers see the loaded component', async () => {
    const hass = cardHass(multisensor());
    const card = await mount({ ...hass, config: { ...hass.config, components: [] } } as typeof hass, { device: 'multisensor' });
    const spy = vi.spyOn(card as unknown as { render(): unknown }, 'render');
    card.hass = { ...card.hass!, config: { ...card.hass!.config, components: ['history'] } };
    await settle(card);
    expect(spy).toHaveBeenCalled();
  });
});

describe('config', () => {
  it('rejects a config without a device and shows "not found" for an unknown id', async () => {
    const card = document.createElement('liquid-home-device-card') as HTMLElement & { setConfig(c: unknown): void };
    expect(() => card.setConfig({})).toThrow(/device/);
    const shown = await mount(cardHass(multisensor()), { device: 'nope' });
    expect($(shown, '.unavailable')!.textContent).toContain('Device not found: nope');
  });

  it('the name option overrides the device name', async () => {
    const card = await mount(cardHass(multisensor()), { device: 'multisensor', name: 'Kitchen sensor' });
    expect($(card, 'h2')!.textContent).toBe('Kitchen sensor');
  });
});
