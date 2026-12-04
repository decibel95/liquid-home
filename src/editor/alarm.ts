import { html, type TemplateResult } from 'lit';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { ALARM_MODES, alarmModes, type AlarmMode } from '../alarms';
import { normalizeConfig, pruneConfig, type NormalizedAlarmConfig } from '../cards/alarm/config';
import { LiquidHomeTabbedEditor, type TabDef } from './big';

/** Setup and Look; the alarm card has no Controls tab (plan 2.11). */
const TABS: readonly TabDef[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['look', 'editor.tabLook', 'look'],
];

/** The alarm card's own mode words (H4), in HA's order. */
const MODE_LABELS: Record<AlarmMode, string> = {
  armed_home: 'alarm.modeHome',
  armed_away: 'alarm.modeAway',
  armed_night: 'alarm.modeNight',
  armed_vacation: 'alarm.modeVacation',
  armed_custom_bypass: 'alarm.modeCustom',
};

/**
 * Alarm card editor (plan 2.11): Setup (an alarm control panel, name, the modes on the card) and Look tabs. Modes is a
 * multiple choice over the modes the panel supports (every mode when the panel is not there); all of them picked is
 * the default, so nothing is written, and the last one cannot be switched off. No code option exists (plan 2.15).
 */
export class LiquidHomeAlarmCardEditor extends LiquidHomeTabbedEditor<NormalizedAlarmConfig> {
  protected readonly _card: CardKey = 'alarm';

  protected override get _tabs(): readonly TabDef[] {
    return TABS;
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedAlarmConfig) {
    return pruneConfig(c);
  }

  protected _setup(cfg: NormalizedAlarmConfig): unknown {
    return [this._entity(cfg.entity, ['alarm_control_panel']), this._name(cfg.name, cfg.entity), this._modes(cfg)];
  }

  /** E1: the modes are picked from one panel's supported list, so a new panel starts from all of its modes. */
  protected override _dropForeign(raw: RawConfig, oldEntity: string): RawConfig {
    const next = super._dropForeign(raw, oldEntity);
    return raw.entity === oldEntity ? next : Object.fromEntries(Object.entries(next).filter(([k]) => k !== 'modes'));
  }

  /** Multiple choice on the core segmented control (aria-pressed), as the light card's modes. */
  private _modes(cfg: NormalizedAlarmConfig): TemplateResult {
    const s = this.hass?.states[cfg.entity];
    const supported = s ? alarmModes(s) : ALARM_MODES.map((m) => m.mode);
    const current = cfg.modes ? supported.filter((m) => cfg.modes!.includes(m)) : supported;
    const label = this._t('editor.alarmModes');
    return html`<div class="field">
      <div class="lblrow"><span class="lbl">${label}</span>${this._help('modes', 'editor.alarmModes')}</div>
      <div class="seg" role="group" aria-label=${label}>
        ${supported.map((m) => {
          const on = current.includes(m);
          const last = on && current.length === 1;
          return html`<button
            aria-pressed=${on ? 'true' : 'false'}
            class=${on ? 'on' : ''}
            ?disabled=${last}
            @click=${() => {
              const next = supported.filter((x) => (x === m ? !on : current.includes(x)));
              this._fire({ modes: next.length === supported.length ? undefined : next });
            }}
          >
            ${this._t(MODE_LABELS[m])}
          </button>`;
        })}
      </div>
      <span class="hint">${this._t(supported.length ? 'editor.alarmModesHint' : 'editor.alarmModesNone')}</span>
    </div>`;
  }
}
