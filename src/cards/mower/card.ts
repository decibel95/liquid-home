import type { HomeAssistant } from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { LH_ICONS } from '../../icons';
import { mowerControls, mowerKind } from '../../mowers/model';
import { sendMower } from '../../mowers/writer';
import { LiquidHomeRobotCard, type RobotAdapter } from '../vacuum/robot';
import { isMowerEntity, normalizeConfig, type NormalizedMowerConfig } from './config';

/** The lawn mower model and writer behind the shared robot card. Stop does not exist for a mower: the action type has no stop. */
const MOWER: RobotAdapter<'start' | 'pause'> = {
  key: 'mower',
  glyph: LH_ICONS.sprout,
  isEntity: isMowerEntity,
  kind: mowerKind,
  controls: (stateObj, cfg) => mowerControls(stateObj, { dock: cfg.dock }),
  send: sendMower,
};

/** The Liquid Home mower card: the vacuum card without the fan speed chip, with the `sprout` glyph. See LiquidHomeRobotCard. */
export class LiquidHomeMowerCard extends LiquidHomeRobotCard<NormalizedMowerConfig, 'start' | 'pause'> {
  protected readonly _robot = MOWER;

  protected _normalize(raw: Record<string, unknown>) {
    return normalizeConfig(raw);
  }

  protected _entityError(): string {
    return 'Liquid Home mower card: set `entity` to a lawn mower entity (lawn_mower.*).';
  }

  /** The visual editor (`liquid-home-mower-card-editor`, src/editor/mower.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.mowerEditor);
  }

  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const pick = Object.keys(hass?.states ?? {}).find(isMowerEntity);
    return { type: CARD_TYPES.mower, entity: pick ?? 'lawn_mower.example', config_version: 1 };
  }
}
