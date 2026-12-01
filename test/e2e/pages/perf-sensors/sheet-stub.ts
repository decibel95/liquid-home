/**
 * Stands in for src/cards/sheet/open.ts on the real-device perf page (D-16): the page measures scrolling, not taps, and
 * the sheet would pull the light, cover, fan and media cards into the bundle. A tap on a device row does nothing here.
 */
export const openEntitySheet = (): void => undefined;
export const reconfigureLightSheet = (): void => undefined;
export const defineSheet = (): void => undefined;
