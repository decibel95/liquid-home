import type { ActionHost } from '@decibel95/liquid-core';
import type { LookConfig } from '../../config';
import { t } from '../../i18n';
import { confirmInSheet } from '../sheet/open';
import { openChoice } from '../../selects/choice';

/**
 * The ActionHost the tile and the badge hand to core handleAction() (plan 2.1.1, D-5): the sheet, the confirm panel and
 * the toast are Home's. `openSheet` is the card's own sheet path (the domain card with the card's options, or more-info
 * where the domain has no Liquid card, D-13); `confirm` is the sheet's confirm mode (plan 2.10, P5-CHO-18 A) with the
 * card's look; `toast` fires HA's `hass-notification` `{ message }` (facts b). `name` is the card's own name option: the
 * choice list names its panel with it (a select tile passes it; without one the list uses the entity's friendly name).
 */
export function actionHost(owner: HTMLElement, openSheet: (entityId: string, returnTo?: HTMLElement) => void, look?: LookConfig, name?: () => string | undefined): ActionHost {
  return {
    openSheet,
    confirm: (opts, returnTo) => confirmInSheet(owner, opts, look, returnTo),
    openChoice: (entityId, returnTo) => openChoice(owner, entityId, returnTo, name?.()),
    toast: (message) => owner.dispatchEvent(new CustomEvent('hass-notification', { detail: { message }, bubbles: true, composed: true })),
    i18n: { t },
  };
}

/** HA's more-info dialog for `entityId`, fired from `owner` (the path of `sheet` on a domain without a Liquid card, D-13). */
export function moreInfo(owner: HTMLElement, entityId: string): void {
  owner.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
}
