import type { HassEntity, HomeAssistant } from '@decibel95/liquid-core';
import { buildView, getCapabilities } from '../../climate/capabilities';
import { normalizeConfig, type LiquidClimateConfig } from '../../climate/config';
import { domainOf } from '../../climate/domain';
import { roomTemperatureOf } from '../../climate/detect/resolve';
import { num, numAuto, t as ct } from '../../climate/i18n';
import { powerOnModeOf, rememberedMode } from '../../climate/shared/writer';
import { statusWord } from '../../climate/shared/status';
import { entityModeInfo, modeVerb, tone } from '../../climate/ui/modes';
import { withUnit } from '../../sensors/format';

/** What a climate, water heater or humidifier looks like on the Home tile and badge: the climate cards' own words and colours. */
export interface ClimateFace {
  /** The mode glyph (an ICONS path), the muted power-on mode while off. */
  glyph: string;
  /** The mode colour as drawn on the glass; null while off, unavailable or missing. */
  tint: string | null;
  unavailable: boolean;
  /** The state line: "Heating, 21.4° inside" (the climate tile's words), or the unavailable and missing words. */
  sub: string;
  /** The target ("22°", "20", an en dash and "24°" for a dual setpoint, "50%"), or null when the mode has none. */
  target: string | null;
  /** The current figure with its unit (21.4°, 45%), or null. */
  figure: string | null;
  /** The figure alone ("21.4") and its unit ("°"), the room tile's big value and unit. */
  value: string | null;
  unit: string;
}

/** The tile aria key of the entity's kind: climate, water heater, humidifier or dehumidifier. */
export function climateAriaKey(stateObj: HassEntity | undefined, entity: string): string {
  const domain = domainOf(entity);
  if (domain === 'water_heater') return 'climate.tile.ariaWaterHeater';
  if (domain === 'humidifier') return stateObj?.attributes.device_class === 'dehumidifier' ? 'climate.tile.ariaDehumidifier' : 'climate.tile.ariaHumidifier';
  return 'climate.tile.ariaTile';
}

/**
 * The face of a climate-like entity, from the climate helpers (capabilities, view, status words, mode colours), so the
 * Home tile and badge say what the Liquid Climate tile and badge say. `cfg` carries `temperature_sensor` and the dial
 * options; the badge passes only the entity.
 */
export function climateFace(hass: HomeAssistant, s: HassEntity | undefined, glass: 'dark' | 'light', entity: string, cfg?: Partial<LiquidClimateConfig>): ClimateFace {
  const none = { tint: null, unavailable: true, target: null, figure: null, value: null, unit: '', glyph: entityModeInfo(undefined, 'off').icon };
  if (!s) return { ...none, sub: ct(hass, 'common.entityNotFound', { entity }) };
  if (s.state === 'unavailable' || s.state === 'unknown') return { ...none, glyph: entityModeInfo(s, 'off').icon, sub: ct(hass, 'common.unavailable') };
  // A tile config is already normalized; the badge and the room pass only the entity.
  const config = cfg?.controls && typeof cfg.controls === 'object' ? ({ ...cfg, entity } as LiquidClimateConfig) : normalizeConfig({ ...cfg, entity });
  const caps = getCapabilities(s, config, hass);
  const view = buildView(s, caps, {});
  const mode = view.mode;
  const on = mode !== 'off';
  const shown = on ? mode : (powerOnModeOf(s, rememberedMode(entity)) ?? 'off');
  const info = entityModeInfo(s, shown);
  const sym = caps.symbol ?? '°';
  const room = roomTemperatureOf(hass, config);
  const humidifier = caps.domain === 'humidifier';
  const value = room == null ? null : humidifier ? numAuto(hass, room, 1) : num(hass, room, 1);
  const figure = value === null ? null : withUnit(hass, value, sym);
  const word = statusWord(hass, s, mode, false, view.subMode);
  const sub = figure ? ct(hass, caps.domain === 'climate' ? 'tile.insideSub' : 'tile.currentSub', { word, temp: figure }) : word;
  const nf = (v: number) => num(hass, v, caps.decimals ?? 1);
  const target = !on || !view.hasSetpoint ? null : view.dual ? withUnit(hass, `${nf(view.low!)}\u2013${nf(view.high!)}`, sym) : view.target != null ? withUnit(hass, nf(view.target), sym) : null;
  return { glyph: info.icon, tint: on ? tone(info.color, glass) : null, unavailable: false, sub, target, figure, value, unit: sym };
}

/** The badge value of a climate-like entity: the current figure, else the state word (as the Liquid Climate badge). */
export function climateBadgeValue(hass: HomeAssistant, s: HassEntity, face: ClimateFace): string {
  if (face.figure) return face.figure;
  const mode = s.state;
  return domainOf(s.entity_id) === 'climate' ? modeVerb(hass, mode) : statusWord(hass, s, mode, false);
}
