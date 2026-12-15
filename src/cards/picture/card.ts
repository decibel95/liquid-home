import { html, LitElement, nothing, svg, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  dialChrome,
  focusRing,
  classIcon,
  GestureController,
  glassTokens,
  handleAction,
  hasAction,
  ICONS,
  resolveAction,
  resolveGlass,
  type ActionConfig,
  type ActionKey,
  type ActionKeys,
  type HomeAssistant,
} from '@decibel95/liquid-core';
import { CARD_TYPES, TAGS } from '../../const';
import { defaultLook } from '../../config';
import { t } from '../../i18n';
import { pictureSource, ratioCss, showBadge } from '../../cameras/picture';
import { DOMAIN_BADGE_GLYPH, domainOfId, iconOverride } from '../../generic';
import type { SensorHass } from '../../sensors';
import { stateWord } from '../../toggles';
import { actionHost, moreInfo } from '../tile/host';
import { lightCardStyles } from '../light/styles';
import { sensorCardStyles } from '../sensor/styles';
import { normalizeConfig, isPictureEntity, type NormalizedPictureConfig } from './config';
import { pictureCardStyles } from './styles';

/** setConfig error: stays English (no hass yet when HA validates a config). */
const ENTITY_ERROR = 'Liquid Home picture card: `entity` must be an entity id (domain.object_id).';

/**
 * The glyph of the state badge: the entity's own icon (registry or attribute), the class icon of a sensor or binary sensor
 * (a temperature sensor draws the thermometer), or the glyph of the 1.0 domain cards; undefined draws the state alone.
 */
function badgeGlyph(hass: HomeAssistant, stateObj: NonNullable<HomeAssistant['states'][string]>): string | undefined {
  const domain = domainOfId(stateObj.entity_id);
  const cls = typeof stateObj.attributes.device_class === 'string' ? stateObj.attributes.device_class : undefined;
  const byClass = domain === 'sensor' || domain === 'binary_sensor' ? ICONS[classIcon(domain, cls)] : undefined;
  return iconOverride(hass as unknown as SensorHass, stateObj.entity_id, stateObj, undefined) ?? DOMAIN_BADGE_GLYPH[domain] ?? byClass;
}

/**
 * The Liquid Home picture card (P7-COL-9, P7-TOK-11, P7-CHO-17 A, P7-CON-3): the image is the card, radius 26, with the edge
 * and shine of the glass tokens over it. The image is the `image` URL or the picture of the entity (an image entity, a
 * camera snapshot, a person). The entity also draws a state badge, bottom left (state only, option `show_state`). Tap
 * opens more-info of the entity (`tap_action`). No colour.
 */
export class LiquidHomePictureCard extends LitElement {
  static override styles = [glassTokens, focusRing, dialChrome, lightCardStyles, sensorCardStyles, pictureCardStyles];

  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: NormalizedPictureConfig;
  /** The source that failed to load: it shows the placeholder instead of a broken image. */
  @state() private _failed = '';
  /** Tap and hold on the picture (tap_action, hold_action) through core's gesture recogniser and handleAction. */
  private readonly _gestures = new GestureController(this);

  // ---- Lovelace API ----------------------------------------------------

  setConfig(raw: Record<string, unknown>): void {
    const entity = raw?.entity;
    if (entity !== undefined && entity !== '' && !isPictureEntity(entity)) throw new Error(ENTITY_ERROR);
    this._config = normalizeConfig(raw ?? {});
  }

  getCardSize(): number {
    return 3;
  }

  /** The visual editor (`liquid-home-picture-card-editor`, src/editor/picture.ts). */
  static async getConfigElement(): Promise<HTMLElement> {
    return document.createElement(TAGS.pictureEditor);
  }

  static getStubConfig(hass: HomeAssistant | undefined): Record<string, unknown> {
    const pick = Object.keys(hass?.states ?? {}).find((id) => id.startsWith('image.') || id.startsWith('camera.'));
    return { type: CARD_TYPES.picture, ...(pick ? { entity: pick } : {}), config_version: 1 };
  }

  /** The action of `key`: the tap defaults to more-info of the entity (none without one), the hold to none. */
  private _action(key: ActionKey): ActionConfig {
    const entity = this._config?.entity;
    const action = resolveAction(this._config as unknown as ActionKeys, key, entity ? { tap_action: { action: 'more-info' } } : {});
    // more-info needs an entity: without one it is no action.
    return action.action === 'more-info' && !entity ? { action: 'none' } : action;
  }

  private async _run(key: ActionKey, el: HTMLElement): Promise<void> {
    const cfg = this._config;
    const action = this._action(key);
    if (!cfg || !this.hass || action.action === 'none') return;
    const host = actionHost(this, () => moreInfo(this, cfg.entity), cfg.look, () => cfg.name || undefined);
    const res = await handleAction(el, this.hass, cfg.entity, action, host);
    if (!res.ok) this.dispatchEvent(new CustomEvent('hass-notification', { detail: { message: t(this.hass, 'common.commandFailed') }, bubbles: true, composed: true }));
  }

  private _badgeIcon(hass: HomeAssistant, stateObj: NonNullable<HomeAssistant['states'][string]>): TemplateResult | typeof nothing {
    const path = badgeGlyph(hass, stateObj);
    return path ? svg`<svg class="i" width="16" height="16" viewBox="0 0 24 24" stroke-width="2" aria-hidden="true"><path d=${path}></path></svg>` : nothing;
  }

  protected override updated(): void {
    const tap = this.renderRoot.querySelector<HTMLElement>('button.tap');
    this._gestures.bind(tap, {
      hasHold: hasAction(this._action('hold_action')),
      hasDoubleTap: false,
      onTap: () => tap && void this._run('tap_action', tap),
      onHold: () => tap && void this._run('hold_action', tap),
      onDoubleTap: () => undefined,
    });
  }

  protected override render(): TemplateResult {
    const cfg = this._config;
    if (!cfg || !this.hass) {
      return html`<div class="lc g-dark unavailable" style=${styleMap({ '--_blur': `${cfg?.look.blur ?? defaultLook.blur}px` })}>
        ${t(this.hass, 'picture.card.loading')}
      </div>`;
    }
    const hass = this.hass;
    const glass = resolveGlass(cfg.look.glass, hass, this);
    const vars = { '--_blur': `${cfg.look.blur}px` };
    const stateObj = cfg.entity ? hass.states[cfg.entity] : undefined;
    if (cfg.entity && !stateObj && !cfg.image) {
      const name = cfg.name || cfg.entity;
      return html`<section class="lc rim g-${glass}" style=${styleMap(vars)} aria-label=${name}>
        <h2>${name}</h2>
        <div class="unavailable">${t(hass, 'picture.card.entityNotFound', { entity: cfg.entity })}</div>
      </section>`;
    }
    const name = cfg.name || String(stateObj?.attributes.friendly_name ?? '') || cfg.entity || t(hass, 'picture.picture');
    const picture = pictureSource(cfg.image, stateObj);
    const hassUrl = (hass as { hassUrl?: (path?: string) => string }).hassUrl;
    const src = typeof hassUrl === 'function' && picture.startsWith('/') ? hassUrl(picture) : picture;
    const ratio = ratioCss(cfg.aspect_ratio);
    const shape = ratio ? { 'aspect-ratio': ratio } : {};
    const unavailable = stateObj?.state === 'unavailable';
    const image =
      src && this._failed !== src
        ? html`<img class="picture ${ratio ? 'fixed' : ''}" src=${src} alt="" style=${styleMap(shape)} @error=${() => (this._failed = src)} />`
        : html`<div class="ph ${ratio ? 'fixed' : ''}" style=${styleMap(shape)}>
            <span>${t(hass, unavailable ? 'picture.card.imageUnavailable' : 'picture.card.noImage')}</span>
          </div>`;
    const badge =
      stateObj && showBadge(cfg.entity, stateObj, cfg.show_state)
        ? html`<div class="ovl"><span class="badge ${unavailable ? 'un' : ''}">${this._badgeIcon(hass, stateObj)}${stateWord(hass as SensorHass, stateObj)}</span></div>`
        : nothing;
    return html`<section class="lc pic g-${glass} m-${cfg.look.motion}" style=${styleMap(vars)} aria-label=${name}>
      ${image}
      <span class="edge" aria-hidden="true"></span>
      ${hasAction(this._action('tap_action')) || hasAction(this._action('hold_action')) ? html`<button class="tap" type="button" aria-label=${name}></button>` : nothing}
      ${badge}
    </section>`;
  }
}
