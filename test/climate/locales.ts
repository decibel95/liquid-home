import { LOCALES as MERGED } from '../../src/climate/i18n';

type Table = Record<string, Record<string, string>>;

/** Per language, the merged strings whose key passes `keep`, under the key `rename` gives. */
const view = (keep: (key: string) => string | null): Table =>
  Object.fromEntries(
    Object.entries(MERGED).map(([lang, strings]) => [
      lang,
      Object.fromEntries(Object.entries(strings).flatMap(([k, v]) => (keep(k) === null ? [] : [[keep(k)!, v]]))),
    ]),
  );

const climate = (k: string) => (k.startsWith('climate.') ? k.slice('climate.'.length) : null);

/**
 * Liquid Climate's LOCALES as its tests read it: per language, the climate strings under their Liquid Climate keys
 * (`dial.sending`, without `climate.`) and core's `core.*` strings. A snapshot of Liquid Home's merged table, read only.
 */
export const LOCALES: Table = view((k) => climate(k) ?? (k.startsWith('core.') ? k : null));

/** The climate strings alone (Liquid Climate's LC_LAYER): no `core.*` key. */
export const LC_LAYER: Table = view(climate);
