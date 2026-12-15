import { ICONS, type HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { vacuumControls, vacuumKind } from '../../vacuums/model';
import { sendFanSpeed, sendVacuum } from '../../vacuums/writer';
import { isVacuumEntity, normalizeConfig, type NormalizedVacuumConfig } from './config';
import { LiquidHomeRobotCard, type RobotAdapter } from './robot';

/** The vacuum model and writer behind the shared robot card (decisions P7-CON-4). */
const VACUUM: RobotAdapter<'start' | 'pause' | 'stop'> = {
  key: 'vacuum',
  glyph: ICONS.vacuum,
  isEntity: isVacuumEntity,
  kind: vacuumKind,
  controls: (stateObj, cfg) => vacuumControls(stateObj, { dock: cfg.dock, fan: cfg.fan ?? false }),
  send: sendVacuum,
  sendFan: sendFanSpeed,
};

/**
 * The Liquid Home vacuum card: a tile (compact 56 or default 120) with the state in the glyph tint and the sub line,
 * Start or Pause (Stop for a vacuum without PAUSE), Return to dock and the fan speed chip. See LiquidHomeRobotCard.
 */
export class LiquidHomeVacuumCard extends LiquidHomeRobotCard<NormalizedVacuumConfig, 'start' | 'pause' | 'stop'> {
  protected readonly _robot = VACUUM;

  protected _normalize(raw: Record<string, unknown>) {
    return normalizeConfig(raw);
  }

  protected _entityError(): string {
    return 'Liquid Home vacuum card: set `entity` to a vacuum entity (vacuum.*).';
  }

  /** The visual editor (`liquid-home-vacuum-card-editor`, src/editor/vacuum.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.vacuumEditor);
  }

  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const pick = Object.keys(hass?.states ?? {}).find(isVacuumEntity);
    return { type: CARD_TYPES.vacuum, entity: pick ?? 'vacuum.example', config_version: 1 };
  }
}
