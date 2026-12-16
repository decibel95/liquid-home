import { num, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { withUnit } from '../../sensors/format';
import { t } from '../../i18n';
import { isLightEntity, membersOn, type LightView } from '../../lights';
import { isCoverEntity } from '../../covers';
import { isFanEntity } from '../../fans';
import { isMediaEntity } from '../../media';
import { isSensorEntity } from '../../sensors';
import { toggleDomain } from '../../toggles';
import { isLockEntity } from '../../locks';
import { isAlarmEntity } from '../../alarms';
import { isNumberEntity } from '../../numbers';
import { isSelectEntity } from '../../selects';
import { isSupportedEntity } from '../../climate/domain';

/**
 * setConfig error of the tile and the badge: stays English (no hass yet when HA validates a config; see
 * CONTRIBUTING-translations.md). It starts with the 0.2 wording.
 */
export const ENTITY_ERROR =
  'Choose a light entity (light.*), a cover (cover.*), a fan (fan.*), a media player (media_player.*), a sensor (sensor.*), a binary sensor (binary_sensor.*), a switch, an input boolean, an automation, a script, a button, an input button, a scene, a lock (lock.*), an alarm control panel (alarm_control_panel.*), a number (number.* or input_number.*), a select (select.* or input_select.*), a climate (climate.*), a water heater (water_heater.*) or a humidifier (humidifier.*)';

/**
 * The domains the generic tile and badge draw (plan 2.6, 2.8; 0.6 plan 2.5 to 2.7); the tags stay generic (0.1 D-4).
 * `sensor` covers both `sensor.*` and `binary_sensor.*` (they open the same sensor card); `toggle` covers the seven
 * toggle domains of src/toggles (switch, input_boolean, automation, script, button, input_button, scene); `number` covers
 * number and input_number, `select` covers select and input_select (0.7, plan 2.3.3); `climate` covers climate, water_heater and
 * humidifier (0.8: they open the climate dial).
 */
export type TileDomain = 'light' | 'cover' | 'fan' | 'media' | 'sensor' | 'toggle' | 'lock' | 'alarm' | 'number' | 'select' | 'climate';

/** The domain of an entity id the tile and badge accept, or undefined for any other id. */
export const tileDomain = (id: unknown): TileDomain | undefined =>
  isLightEntity(id)
    ? 'light'
    : isCoverEntity(id)
      ? 'cover'
      : isFanEntity(id)
        ? 'fan'
        : isMediaEntity(id)
          ? 'media'
          : isSensorEntity(id)
            ? 'sensor'
            : toggleDomain(id)
              ? 'toggle'
              : isLockEntity(id)
                ? 'lock'
                : isAlarmEntity(id)
                  ? 'alarm'
                  : isNumberEntity(id)
                    ? 'number'
                    : isSelectEntity(id)
                      ? 'select'
                      : isSupportedEntity(id)
                        ? 'climate'
                        : undefined;

/** "45%" ("45 %" in cs, de, fi, fr, sk, sv) as HA spaces it, in the user's number format. */
export const percentText = (hass: HomeAssistant, pct: number): string => withUnit(hass, num(hass, pct, 0), '%');

/** The short value: "45%", "On" (an on/off-only light), "Off", "--" for unavailable. The badge says "Unavailable" itself. */
export function valueText(hass: HomeAssistant, v: LightView): string {
  if (!v.available) return '--';
  if (!v.on) return t(hass, 'core.off');
  return v.level === null ? t(hass, 'tile.on') : percentText(hass, v.level);
}

/**
 * The tile subline: "Unavailable", "Off", "On", "On, 2631 K" in colour temperature, "2 of 3 on" for a group
 * (the approved canvas wording).
 */
export function statusText(hass: HomeAssistant, s: HassEntity | undefined, v: LightView | undefined, entity: string): string {
  if (!s || !v) return t(hass, 'tile.entityNotFound', { entity });
  if (!v.available) return t(hass, 'core.unavailable');
  if (v.group) return t(hass, 'tile.groupOn', { on: membersOn(hass.states, v), total: v.members.length });
  if (!v.on) return t(hass, 'core.off');
  if (v.kelvin !== null) return t(hass, 'tile.onKelvin', { kelvin: num(hass, Math.round(v.kelvin), 0) });
  return t(hass, 'tile.on');
}
