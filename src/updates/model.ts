import type { HassEntity } from '@decibel95/liquid-core';

/** UpdateEntityFeature of Home Assistant: the bits of `supported_features`. */
export const UPDATE_FEATURE = { INSTALL: 1, SPECIFIC_VERSION: 2, PROGRESS: 4, BACKUP: 8, RELEASE_NOTES: 16 } as const;

/**
 * The states of the card. HA's entity is `on` while an update is available and `off` otherwise; an `off` entity with a
 * `skipped_version` is skipped. `installing` is an `on` entity with `in_progress`.
 */
export type UpdateState = 'available' | 'installing' | 'uptodate' | 'skipped' | 'unavailable' | 'unknown';

/** What the card reads of an update entity. */
export interface UpdateView {
  entityId: string;
  name: string;
  state: UpdateState;
  installed: string | null;
  latest: string | null;
  /** The version the user skipped, when skipped. */
  skippedVersion: string | null;
  features: { install: boolean; specificVersion: boolean; progress: boolean; backup: boolean; releaseNotes: boolean };
  /** The install progress, 0 to 100, only while installing, with the PROGRESS feature and a reported percentage. */
  percent: number | null;
  /** HA's `release_summary`, shown when the release notes call has nothing. */
  summary: string | null;
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** A finite number, or NaN. */
const finite = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);

/** A non-empty string, or null. */
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

/** `in_progress` is a boolean, or in older Home Assistant a percentage: a number above 0 counts as installing. */
const isInstalling = (v: unknown): boolean => v === true || (typeof v === 'number' && v > 0);

/** The update model of one entity state. */
export function updateView(stateObj: HassEntity): UpdateView {
  const attrs = stateObj.attributes ?? {};
  const bits = finite(attrs.supported_features);
  const has = (bit: number): boolean => Number.isFinite(bits) && (bits & bit) !== 0;
  const features = {
    install: has(UPDATE_FEATURE.INSTALL),
    specificVersion: has(UPDATE_FEATURE.SPECIFIC_VERSION),
    progress: has(UPDATE_FEATURE.PROGRESS),
    backup: has(UPDATE_FEATURE.BACKUP),
    releaseNotes: has(UPDATE_FEATURE.RELEASE_NOTES),
  };
  const skippedVersion = text(attrs.skipped_version);
  let state: UpdateState;
  if (stateObj.state === 'unavailable') state = 'unavailable';
  else if (stateObj.state === 'on') state = isInstalling(attrs.in_progress) ? 'installing' : 'available';
  else if (stateObj.state === 'off') state = skippedVersion ? 'skipped' : 'uptodate';
  else state = 'unknown';
  // update_percentage first; the older numeric in_progress when that is absent.
  const reported = Number.isNaN(finite(attrs.update_percentage)) ? finite(attrs.in_progress) : finite(attrs.update_percentage);
  const friendly = text(attrs.friendly_name) ?? text(attrs.title);
  return {
    entityId: stateObj.entity_id,
    name: friendly ?? stateObj.entity_id,
    state,
    installed: text(attrs.installed_version),
    latest: text(attrs.latest_version),
    skippedVersion,
    features,
    percent: state === 'installing' && features.progress && !Number.isNaN(reported) ? clamp(reported, 0, 100) : null,
    summary: text(attrs.release_summary),
  };
}

/** Available and installing take the neutral tint, everything else is plain; never warn (P7-COL-5). */
export const updateTint = (state: UpdateState): 'neutral' | 'plain' => (state === 'available' || state === 'installing' ? 'neutral' : 'plain');

/** What the card draws: nothing, the default tile with row 2, or the compact tile (up to date, skipped, unavailable, unknown). */
export type UpdateLayout = 'hidden' | 'default' | 'compact';

export function updateLayout(view: UpdateView, hideUpToDate: boolean): UpdateLayout {
  if (view.state === 'available' || view.state === 'installing') return 'default';
  if (view.state === 'uptodate' && hideUpToDate) return 'hidden';
  return 'compact';
}

/** The buttons of row 2 of an available update. */
export interface UpdateActions {
  /** The Release notes chip: only with the RELEASE_NOTES feature. */
  notes: boolean;
  /** The Skip text button: the `skip` option. */
  skip: boolean;
  /** The Install chip: only with the INSTALL feature, never shown disabled. */
  install: boolean;
  /** Row 2 draws at all: false when none of the chips shows (no empty row, no gap). */
  row: boolean;
}

export const updateActions = (view: UpdateView, skip: boolean): UpdateActions => {
  const notes = view.features.releaseNotes;
  const install = view.features.install;
  return { notes, skip, install, row: notes || skip || install };
};

/** The progress bar: a percentage, or an indeterminate segment. */
export type UpdateProgress = { kind: 'determinate'; value: number } | { kind: 'indeterminate' };

export const updateProgress = (view: UpdateView): UpdateProgress => (view.percent === null ? { kind: 'indeterminate' } : { kind: 'determinate', value: view.percent });

/** The sub line as a string key of the card and its version; a null key means HA's own state word. */
export interface UpdateSub {
  key: 'update.sub.available' | 'update.sub.availableNoVersion' | 'update.sub.installing' | 'update.sub.installingNoVersion' | 'update.sub.upToDate' | 'update.sub.skipped' | null;
  version?: string;
}

export function updateSub(view: UpdateView): UpdateSub {
  switch (view.state) {
    case 'available':
      return view.latest ? { key: 'update.sub.available', version: view.latest } : { key: 'update.sub.availableNoVersion' };
    case 'installing':
      return view.latest ? { key: 'update.sub.installing', version: view.latest } : { key: 'update.sub.installingNoVersion' };
    case 'uptodate': {
      const version = view.installed ?? view.latest;
      return version ? { key: 'update.sub.upToDate', version } : { key: null };
    }
    case 'skipped': {
      const version = view.skippedVersion ?? view.latest;
      return version ? { key: 'update.sub.skipped', version } : { key: null };
    }
    default:
      return { key: null };
  }
}

/** What an Install press does. */
export interface InstallPlan {
  /** Ask first (the `ask` option). */
  ask: boolean;
  /** The "Back up first" switch shows and a `backup` value goes out: the entity supports backups. */
  backupSupported: boolean;
  /** The initial position of the switch (the `backup` option, only when supported). */
  backup: boolean;
}

export const installPlan = (view: UpdateView, ask: boolean, backup: boolean): InstallPlan => ({
  ask,
  backupSupported: view.features.backup,
  backup: view.features.backup && backup,
});

/** One block of the release notes text. */
export interface NotesBlock {
  kind: 'heading' | 'item' | 'text';
  text: string;
}

/** The most blocks and characters of one block the dialog draws. */
export const NOTES_MAX_BLOCKS = 300;
export const NOTES_MAX_CHARS = 1000;
/** The longest text and the longest raw line read at all, before any pattern runs (a hostile or runaway answer). */
export const NOTES_MAX_INPUT = 100_000;
export const NOTES_MAX_LINE = 4000;

/** Inline markdown reduced to its words: images and links to their text, emphasis, code and HTML tags dropped. */
function plain(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
    .replace(/\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
    .replace(/<[^>\n]*>/g, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/`+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The release notes as safe text blocks (no markup is ever interpreted): `#` headings, `-`, `*`, `+` and numbered list
 * items, and text lines; blank lines are dropped. The result is drawn as text nodes only.
 */
export function releaseNotesBlocks(notes: string): NotesBlock[] {
  const blocks: NotesBlock[] = [];
  // Capped first, so no pattern below runs on more than NOTES_MAX_INPUT characters; HTML comments go before the lines split.
  const text = notes.slice(0, NOTES_MAX_INPUT).replace(/<!--[\s\S]*?-->/g, '').replace(/\r\n?/g, '\n');
  for (const line of text.split('\n')) {
    if (blocks.length >= NOTES_MAX_BLOCKS) break;
    const raw = line.slice(0, NOTES_MAX_LINE);
    const heading = /^\s{0,3}#{1,6}\s+(.*)$/.exec(raw);
    const item = heading ? null : /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(raw);
    const kind: NotesBlock['kind'] = heading ? 'heading' : item ? 'item' : 'text';
    const body = plain((heading ?? item)?.[1] ?? raw).slice(0, NOTES_MAX_CHARS);
    if (body) blocks.push({ kind, text: body });
  }
  return blocks;
}
