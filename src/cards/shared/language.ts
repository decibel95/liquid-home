import { rawLanguage, type HomeAssistant } from '@decibel95/liquid-core';
import { LANGUAGES } from '../../i18n';

/**
 * Whether the hass language (full tag or base tag, as our t() resolves it) is one of our six. Only then is our own
 * word a measured translation; for any other language t() falls back to English, so HA's localized word goes first.
 */
export const ownLanguage = (hass: HomeAssistant | undefined): boolean => {
  const tag = rawLanguage(hass as Parameters<typeof rawLanguage>[0]).toLowerCase().replace(/_/g, '-');
  return (LANGUAGES as readonly string[]).includes(tag) || (LANGUAGES as readonly string[]).includes(tag.split('-')[0]);
};
