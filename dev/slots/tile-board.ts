import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { TAGS } from '../../src/const';
import { BOARD_ORDER, GATE_WIDTHS, boardHass, type BoardKey } from '../../test/cards/tile/board06';
import { glassColumn } from './tile';
import type { SlotContext } from './types';

type Card = HTMLElement & { hass?: HomeAssistant; setConfig(c: Record<string, unknown>): void; getGridOptions?(): unknown };

/** One recorded service call of the board page, for the Playwright replays (window.__lh06board.calls). */
interface BoardCall {
  at: number;
  domain: string;
  service: string;
  data: Record<string, unknown>;
}

/**
 * The 0.6 tile board (`?board06`): every domain of the TilesDark and TilesLight boards at compact and default size, on
 * both glasses, at the gate 1 widths (122.7, 188, 206, 253 and 384 px; default from 188, its min_columns 6), plus the
 * interaction rows the prototype sections 1, 2 and 5 replay: actions with hold, double tap and confirmation, the thin
 * bar, and a sections grid at 384 px. A fake HA answers after `?latency=` ms (default 300): lights, covers, media volume,
 * switches, scripts and locks change state; every call is logged and kept in `window.__lh06board.calls`.
 * `?glass=dark|light`, `?size=compact|default` and `?w=188` narrow it down for screenshots.
 */
export function mountBoard(ctx: SlotContext): void {
  const params = new URLSearchParams(location.search);
  const latency = Number(params.get('latency') ?? 300);
  const glasses = (['dark', 'light'] as const).filter((g) => !params.get('glass') || params.get('glass') === g);
  const sizes = (['compact', 'default'] as const).filter((s) => !params.get('size') || params.get('size') === s);
  const widths = GATE_WIDTHS.filter((w) => !params.get('w') || Number(params.get('w')) === w);
  const fake = boardHass({ darkMode: true });
  const calls: BoardCall[] = [];
  const cards: Card[] = [];
  let hass: HomeAssistant = fake.hass;
  const publish = () => {
    hass = { ...fake.hass, callService } as HomeAssistant;
    for (const c of cards) c.hass = hass;
  };
  const apply = (domain: string, service: string, data: Record<string, unknown>) => {
    const id = data.entity_id as string;
    const s: HassEntity | undefined = fake.states[id];
    if (!s) return;
    if (domain === 'light') {
      if (service === 'turn_off') fake.update(id, { state: 'off' });
      else if (service === 'turn_on') fake.update(id, { state: 'on', attributes: typeof data.brightness_pct === 'number' ? { brightness: Math.round(((data.brightness_pct as number) / 100) * 255) } : {} });
      else if (service === 'toggle') fake.update(id, { state: s.state === 'on' ? 'off' : 'on' });
    } else if (domain === 'cover' && service === 'set_cover_position') fake.update(id, { state: (data.position as number) > 0 ? 'open' : 'closed', attributes: { current_position: data.position } });
    else if (domain === 'media_player' && service === 'volume_set') fake.update(id, { attributes: { volume_level: data.volume_level } });
    else if (service === 'turn_on' || service === 'turn_off') fake.update(id, { state: service === 'turn_on' ? 'on' : 'off' });
    else if (service === 'toggle') fake.update(id, { state: s.state === 'on' ? 'off' : 'on' });
    else if (domain === 'lock') fake.update(id, { state: service === 'lock' ? 'locked' : 'unlocked' });
    else if (service === 'press') fake.update(id, { state: new Date().toISOString() });
    else return;
    publish();
  };
  const callService = async (domain: string, service: string, data: Record<string, unknown> = {}) => {
    calls.push({ at: performance.now(), domain, service, data });
    ctx.log(`${new Date().toLocaleTimeString()}  ${domain}.${service} ${JSON.stringify(data)}`);
    setTimeout(() => apply(domain, service, data), latency);
  };
  hass = { ...fake.hass, callService } as HomeAssistant;
  (window as unknown as { __lh06board: unknown }).__lh06board = { calls, cards, ids: fake.ids, publish, update: (id: string, patch: Record<string, unknown>) => (fake.update(id, patch), publish()) };

  const tile = (glass: 'dark' | 'light', key: BoardKey | string, cfg: Record<string, unknown>, width: number | string): Card => {
    const el = document.createElement(TAGS.tile) as Card;
    const entity = key in fake.ids ? fake.ids[key as BoardKey] : key;
    el.setConfig({ type: `custom:${TAGS.tile}`, entity, look: { glass }, ...cfg });
    el.style.cssText = `display:block;width:${typeof width === 'number' ? `${width}px` : width};flex:none`;
    el.dataset.key = String(key);
    el.dataset.glass = glass;
    el.hass = hass;
    cards.push(el);
    return el;
  };

  for (const glass of glasses) {
    const col = glassColumn(ctx.container, glass, `0.6 board, ${glass} glass`);
    col.dataset.board = glass;
    // Interaction rows (prototype sections 1 and 2): fixed keys for the replays.
    const act = document.createElement('div');
    act.dataset.part = 'actions';
    act.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;width:384px';
    const actions = {
      hold_action: { action: 'perform-action', perform_action: 'light.turn_on', data: { brightness_pct: 100 }, target: { entity_id: fake.ids.lamp }, confirmation: { text: 'Full brightness?' } },
      double_tap_action: { action: 'more-info' },
      icon_hold_action: { action: 'toggle' },
    };
    const rows: [string, BoardKey, Record<string, unknown>, number][] = [
      ['s1-light-compact', 'lamp', { size: 'compact', ...actions }, 188],
      ['s1-light-default', 'lamp', { size: 'default', ...actions }, 188],
      ['s1-switch', 'swon', {}, 188],
      ['s1-sensor', 'spt', { size: 'compact' }, 188],
      ['s1-lock', 'lku', {}, 188],
      ['s1-lock-code', 'lkc', {}, 188],
      ['s2-thin-188', 'lamp', { size: 'compact', controls: 'slider' }, 188],
      ['s2-thin-384', 'lamp', { size: 'compact', controls: 'slider' }, 384],
      ['s2-row2-384', 'lamp', { size: 'default', controls: 'slider' }, 384],
      ['s2-row2-188', 'lamp', { size: 'default', controls: 'slider' }, 188],
      ['s2-thin-hold', 'lamp', { size: 'compact', controls: 'slider', hold_action: { action: 'more-info' } }, 188],
      ['s2-cover-thin', 'cov', { size: 'compact', controls: 'slider' }, 188],
      ['s2-media-thin', 'med', { size: 'compact', controls: 'slider' }, 188],
    ];
    for (const [id, key, cfg, w] of rows) {
      const el = tile(glass, key, cfg, w);
      el.dataset.row = id;
      act.append(el);
    }
    col.append(act);
    // The board grid: every domain at both sizes and the gate widths.
    for (const size of sizes) {
      for (const width of widths) {
        if (size === 'default' && width < 188) continue;
        const cap = document.createElement('div');
        cap.textContent = `${size} at ${width} px`;
        cap.style.cssText = 'font-size:11px;opacity:.6;margin-top:8px';
        col.append(cap);
        const grid = document.createElement('div');
        grid.dataset.size = size;
        grid.dataset.width = String(width);
        grid.style.cssText = `display:flex;flex-wrap:wrap;gap:8px;width:${width * 3 + 16}px`;
        for (const key of BOARD_ORDER) grid.append(tile(glass, key, { size }, width));
        col.append(grid);
      }
    }
    // Prototype section 5: a 384 px sections grid (12 columns, row 56, gap 8) with every domain at its getGridOptions.
    const sec = document.createElement('div');
    sec.dataset.part = 'grid';
    sec.style.cssText = 'display:grid;grid-template-columns:repeat(12,1fr);grid-auto-rows:56px;gap:8px;width:384px;margin-top:12px';
    for (const key of BOARD_ORDER) {
      for (const size of ['compact', 'default'] as const) {
        const el = tile(glass, key, { size }, '100%');
        const g = el.getGridOptions?.() as { columns: number; rows: number | 'auto' };
        el.setAttribute('layout', 'grid');
        (el as unknown as { layout: string }).layout = 'grid';
        el.style.cssText = `display:block;grid-column:span ${g.columns};grid-row:span ${g.rows === 'auto' ? 1 : g.rows};min-width:0`;
        el.dataset.grid = `${g.columns}x${g.rows}`;
        sec.append(el);
      }
    }
    col.append(sec);
  }
}
