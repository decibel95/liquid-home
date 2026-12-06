/**
 * Dev only (H4, LA1): never imported by the bundle (the e2e spec sheet-back.spec.ts greps the built bundle for it).
 *
 * No shipped card hosted in the sheet forwards HA's more-info (facts V0 (d)), so the path behind 0.6 V9 finding 1 is
 * driven by hand: this fires `hass-more-info` from the card the open sheet hosts, exactly as a hosted card would, and the
 * sheet forwards it to `<home-assistant>`. Self-contained (no imports, no outer names), so a test or a live check can run
 * it in the page as it is, for example Playwright `page.evaluate(lhDevForwardMoreInfo, 'light.kitchen')`.
 *
 * Returns false when no sheet shows a card (nothing fired).
 */
export function lhDevForwardMoreInfo(entityId: string): boolean {
  const sheet = document.querySelector('liquid-home-sheet') as (HTMLElement & { isOpen?: boolean }) | null;
  const card = sheet?.isOpen ? sheet.shadowRoot?.querySelector('dialog > .frame')?.firstElementChild : null;
  if (!card || card.matches('div.confirm')) return false;
  card.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
  return true;
}
