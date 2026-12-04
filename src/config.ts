import { CONFIG_VERSION } from './const';

export { CONFIG_VERSION };

export type RawConfig = Record<string, any>;

/** Options every card shares (the shared card config). No look.tint, no write_delay. */
export interface LookConfig {
  glass?: 'theme' | 'dark' | 'light';
  blur?: number;
  motion?: 'rich' | 'subtle' | 'minimal';
}

export const defaultLook: Required<LookConfig> = { glass: 'theme', blur: 30, motion: 'rich' };

/**
 * The one warning for a dropped `code` key (plan 2.15): a fixed text that never contains the value. No card has a code
 * option; a code typed into YAML would otherwise sit in the dashboard config in plain text.
 */
export const CODE_DROPPED =
  'Liquid Home: a "code" option in a card config is not supported and was ignored. Codes are typed on the card and never stored; remove the option from the YAML.';

let codeWarned = false;

/**
 * The shared normaliser step every card runs first (through migrateConfig): a `code` key is dropped from any card
 * config, with CODE_DROPPED logged once per page. The value is never read, logged or copied.
 */
export function dropCode(raw: RawConfig): RawConfig {
  if (!Object.prototype.hasOwnProperty.call(raw, 'code')) return raw;
  const { code: _dropped, ...rest } = raw;
  if (!codeWarned) {
    codeWarned = true;
    console.warn(CODE_DROPPED);
  }
  return rest;
}

/** Keys that stay in a pruned config even when they equal the default. */
const ALWAYS_KEPT = ['type', 'entity', 'config_version'];

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => equal(v, b[i]));
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => equal(a[k], b[k]));
  }
  return false;
}

/**
 * The config without options that equal their default, so editors write only what the user changed.
 * `type`, `entity` and `config_version` are always kept. Objects are pruned recursively and dropped when empty.
 */
export function pruneDefaults<T extends RawConfig>(config: T, defaults: RawConfig): Partial<T> {
  const out: RawConfig = {};
  for (const [key, value] of Object.entries(config)) {
    if (value === undefined) continue;
    if (ALWAYS_KEPT.includes(key)) {
      out[key] = value;
      continue;
    }
    const def = defaults[key];
    if (isPlainObject(value) && isPlainObject(def)) {
      const nested = pruneDefaults(value, def);
      if (Object.keys(nested).length) out[key] = nested;
      continue;
    }
    if (!equal(value, def)) out[key] = value;
  }
  return out as Partial<T>;
}

/** Fill the shared look options with their defaults (a new object, the input is not changed). */
export function withLook(look: LookConfig | undefined): Required<LookConfig> {
  return { ...defaultLook, ...(look ?? {}) };
}

/** The longest `write_hold` in seconds (one hour): a longer time in milliseconds would overflow the browser's timer, which then fires at once. */
export const MAX_WRITE_HOLD = 3600;

/** A checked `write_hold` (seconds, a finite number or NaN): a negative or missing value is `fallback`, a longer one is MAX_WRITE_HOLD. */
export const writeHold = (hold: number, fallback: number): number => (Number.isFinite(hold) && hold >= 0 ? Math.min(hold, MAX_WRITE_HOLD) : fallback);
