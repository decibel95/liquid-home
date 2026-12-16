import { describe, expect, it } from 'vitest';
import type { HassEntity } from '@decibel95/liquid-core';
import {
  NOTES_MAX_BLOCKS,
  NOTES_MAX_CHARS,
  NOTES_MAX_INPUT,
  NOTES_MAX_LINE,
  UPDATE_FEATURE,
  installPlan,
  releaseNotesBlocks,
  updateActions,
  updateLayout,
  updateProgress,
  updateSub,
  updateTint,
  updateView,
  type UpdateView,
} from '../../src/updates/model';
import { F, updateEntity } from '../cards/update/fixtures';

const view = (state: string, attrs: Record<string, unknown> = {}): UpdateView => updateView(updateEntity('update.test', state, attrs));

describe('feature bits', () => {
  it('are the bits of HA UpdateEntityFeature', () => {
    expect(UPDATE_FEATURE).toEqual({ INSTALL: 1, SPECIFIC_VERSION: 2, PROGRESS: 4, BACKUP: 8, RELEASE_NOTES: 16 });
  });
});

describe('updateView features', () => {
  const feats = (n: unknown) => view('on', { supported_features: n }).features;
  it('reads the five bits one by one', () => {
    expect(feats(0)).toEqual({ install: false, specificVersion: false, progress: false, backup: false, releaseNotes: false });
    expect(feats(1)).toEqual({ install: true, specificVersion: false, progress: false, backup: false, releaseNotes: false });
    expect(feats(2)).toEqual({ install: false, specificVersion: true, progress: false, backup: false, releaseNotes: false });
    expect(feats(4)).toEqual({ install: false, specificVersion: false, progress: true, backup: false, releaseNotes: false });
    expect(feats(8)).toEqual({ install: false, specificVersion: false, progress: false, backup: true, releaseNotes: false });
    expect(feats(16)).toEqual({ install: false, specificVersion: false, progress: false, backup: false, releaseNotes: true });
    expect(feats(31)).toEqual({ install: true, specificVersion: true, progress: true, backup: true, releaseNotes: true });
    expect(feats(F.INSTALL | F.NOTES)).toEqual({ install: true, specificVersion: false, progress: false, backup: false, releaseNotes: true });
  });
  it('reads nothing from a missing or odd value', () => {
    const none = { install: false, specificVersion: false, progress: false, backup: false, releaseNotes: false };
    expect(feats(undefined)).toEqual(none);
    expect(feats('31')).toEqual(none);
    expect(feats(null)).toEqual(none);
    expect(feats(Number.NaN)).toEqual(none);
  });
});

describe('updateView state', () => {
  it('on is available', () => expect(view('on').state).toBe('available'));
  it('off is up to date', () => expect(view('off').state).toBe('uptodate'));
  it('off with a skipped version is skipped', () => expect(view('off', { skipped_version: '1.0.1' }).state).toBe('skipped'));
  it('off with an empty skipped version is up to date', () => {
    expect(view('off', { skipped_version: '' }).state).toBe('uptodate');
    expect(view('off', { skipped_version: '  ' }).state).toBe('uptodate');
    expect(view('off', { skipped_version: null }).state).toBe('uptodate');
  });
  it('unavailable and unknown keep their own state, anything else is unknown', () => {
    expect(view('unavailable').state).toBe('unavailable');
    expect(view('unknown').state).toBe('unknown');
    expect(view('installing').state).toBe('unknown');
  });
  it('on with in_progress true is installing', () => expect(view('on', { in_progress: true }).state).toBe('installing'));
  it('on with the older numeric in_progress above 0 is installing', () => {
    expect(view('on', { in_progress: 40 }).state).toBe('installing');
    expect(view('on', { in_progress: 1 }).state).toBe('installing');
  });
  it('on with in_progress false, 0 or missing is available', () => {
    expect(view('on', { in_progress: false }).state).toBe('available');
    expect(view('on', { in_progress: 0 }).state).toBe('available');
    expect(view('on', { in_progress: undefined }).state).toBe('available');
    expect(view('on', { in_progress: 'true' }).state).toBe('available');
  });
  it('in_progress does not make an off entity installing', () => {
    expect(view('off', { in_progress: true }).state).toBe('uptodate');
  });
});

describe('updateView versions and names', () => {
  it('reads installed, latest, skipped versions and the summary as non-empty strings', () => {
    const v = view('on', { installed_version: '1.0.0', latest_version: '1.0.1', skipped_version: '0.9', release_summary: 'Fixes' });
    expect([v.installed, v.latest, v.skippedVersion, v.summary]).toEqual(['1.0.0', '1.0.1', '0.9', 'Fixes']);
    const none = view('on', { installed_version: null, latest_version: '', skipped_version: undefined, release_summary: '  ' });
    expect([none.installed, none.latest, none.skippedVersion, none.summary]).toEqual([null, null, null, null]);
    expect(view('on', { latest_version: 7 }).latest).toBeNull();
  });
  it('names by friendly_name, then title, then the entity id', () => {
    expect(view('on', { friendly_name: 'Core', title: 'T' }).name).toBe('Core');
    expect(view('on', { friendly_name: '', title: 'T' }).name).toBe('T');
    expect(view('on', { friendly_name: '', title: '' }).name).toBe('update.test');
    expect(view('on').entityId).toBe('update.test');
  });
  it('survives a state without attributes', () => {
    const v = updateView({ entity_id: 'update.x', state: 'on' } as unknown as HassEntity);
    expect(v.state).toBe('available');
    expect(v.features.install).toBe(false);
  });
});

describe('updateView percent (P7-TOK-8)', () => {
  const installing = (attrs: Record<string, unknown>) => view('on', { in_progress: true, supported_features: F.INSTALL | F.PROGRESS, ...attrs });
  it('reads update_percentage while installing with the PROGRESS feature', () => {
    expect(installing({ update_percentage: 40 }).percent).toBe(40);
    expect(installing({ update_percentage: 0 }).percent).toBe(0);
    expect(installing({ update_percentage: 100 }).percent).toBe(100);
    expect(installing({ update_percentage: 12.5 }).percent).toBe(12.5);
  });
  it('clamps to 0 to 100', () => {
    expect(installing({ update_percentage: 150 }).percent).toBe(100);
    expect(installing({ update_percentage: -4 }).percent).toBe(0);
  });
  it('falls back to the older numeric in_progress', () => {
    expect(installing({ in_progress: 55 }).percent).toBe(55);
    expect(installing({ in_progress: 55, update_percentage: null }).percent).toBe(55);
  });
  it('prefers update_percentage over the numeric in_progress', () => {
    expect(installing({ in_progress: 55, update_percentage: 60 }).percent).toBe(60);
  });
  it('is null when no percentage is known', () => {
    expect(installing({ update_percentage: null }).percent).toBeNull();
    expect(installing({}).percent).toBeNull();
    expect(installing({ update_percentage: 'x' }).percent).toBeNull();
  });
  it('is null without the PROGRESS feature', () => {
    expect(view('on', { in_progress: true, update_percentage: 40, supported_features: F.INSTALL }).percent).toBeNull();
    expect(view('on', { in_progress: 40, supported_features: F.INSTALL }).percent).toBeNull();
  });
  it('is null while not installing', () => {
    expect(view('on', { in_progress: false, update_percentage: 40, supported_features: F.PROGRESS }).percent).toBeNull();
    expect(view('off', { update_percentage: 40, supported_features: F.PROGRESS }).percent).toBeNull();
  });
});

describe('updateProgress', () => {
  it('is determinate with the percentage, indeterminate without', () => {
    expect(updateProgress(view('on', { in_progress: true, update_percentage: 33, supported_features: 4 }))).toEqual({ kind: 'determinate', value: 33 });
    expect(updateProgress(view('on', { in_progress: true, update_percentage: 0, supported_features: 4 }))).toEqual({ kind: 'determinate', value: 0 });
    expect(updateProgress(view('on', { in_progress: true, supported_features: 4 }))).toEqual({ kind: 'indeterminate' });
    expect(updateProgress(view('on', { in_progress: true, update_percentage: 33, supported_features: 1 }))).toEqual({ kind: 'indeterminate' });
  });
});

describe('updateTint (P7-COL-5)', () => {
  it('is neutral while available or installing', () => {
    expect(updateTint('available')).toBe('neutral');
    expect(updateTint('installing')).toBe('neutral');
  });
  it('is plain for up to date, skipped, unavailable and unknown', () => {
    for (const s of ['uptodate', 'skipped', 'unavailable', 'unknown'] as const) expect(updateTint(s)).toBe('plain');
  });
});

describe('updateLayout', () => {
  it('is the default tile while available or installing, whatever hide says', () => {
    expect(updateLayout(view('on'), false)).toBe('default');
    expect(updateLayout(view('on'), true)).toBe('default');
    expect(updateLayout(view('on', { in_progress: true }), true)).toBe('default');
  });
  it('is the compact tile for up to date, skipped, unavailable and unknown', () => {
    expect(updateLayout(view('off'), false)).toBe('compact');
    expect(updateLayout(view('off', { skipped_version: '1' }), false)).toBe('compact');
    expect(updateLayout(view('unavailable'), false)).toBe('compact');
    expect(updateLayout(view('unknown'), false)).toBe('compact');
  });
  it('hides an up to date entity when asked, and only that one', () => {
    expect(updateLayout(view('off'), true)).toBe('hidden');
    expect(updateLayout(view('off', { skipped_version: '1' }), true)).toBe('compact');
    expect(updateLayout(view('unavailable'), true)).toBe('compact');
    expect(updateLayout(view('unknown'), true)).toBe('compact');
  });
});

describe('updateActions', () => {
  it('shows the Release notes chip only with RELEASE_NOTES', () => {
    expect(updateActions(view('on', { supported_features: 16 }), true).notes).toBe(true);
    expect(updateActions(view('on', { supported_features: 15 }), true).notes).toBe(false);
  });
  it('shows Skip as the option says', () => {
    expect(updateActions(view('on'), true).skip).toBe(true);
    expect(updateActions(view('on'), false).skip).toBe(false);
  });
  it('shows the Install chip only with the INSTALL bit', () => {
    expect(updateActions(view('on', { supported_features: 1 }), true).install).toBe(true);
    expect(updateActions(view('on', { supported_features: 31 }), true).install).toBe(true);
    expect(updateActions(view('on', { supported_features: 30 }), true).install).toBe(false);
    expect(updateActions(view('on', { supported_features: 0 }), true).install).toBe(false);
  });
  it('draws row 2 when any one chip shows', () => {
    expect(updateActions(view('on', { supported_features: 1 }), false).row).toBe(true);
    expect(updateActions(view('on', { supported_features: 16 }), false).row).toBe(true);
    expect(updateActions(view('on', { supported_features: 0 }), true).row).toBe(true);
    expect(updateActions(view('on', { supported_features: 30 }), false)).toEqual({ notes: true, skip: false, install: false, row: true });
  });
  it('draws no row 2 without INSTALL, RELEASE_NOTES and skip', () => {
    expect(updateActions(view('on', { supported_features: 0 }), false)).toEqual({ notes: false, skip: false, install: false, row: false });
    expect(updateActions(view('on', { supported_features: 14 }), false).row).toBe(false);
  });
});

describe('updateSub', () => {
  it('names the latest version of an available update', () => {
    expect(updateSub(view('on', { latest_version: '2.0' }))).toEqual({ key: 'update.sub.available', version: '2.0' });
    expect(updateSub(view('on', { latest_version: null }))).toEqual({ key: 'update.sub.availableNoVersion' });
  });
  it('names the latest version of an installing update', () => {
    expect(updateSub(view('on', { in_progress: true, latest_version: '2.0' }))).toEqual({ key: 'update.sub.installing', version: '2.0' });
    expect(updateSub(view('on', { in_progress: true, latest_version: null }))).toEqual({ key: 'update.sub.installingNoVersion' });
  });
  it('names the installed version of an up to date entity, else the latest, else HA\'s word', () => {
    expect(updateSub(view('off', { installed_version: '1.5', latest_version: '1.6' }))).toEqual({ key: 'update.sub.upToDate', version: '1.5' });
    expect(updateSub(view('off', { installed_version: null, latest_version: '1.6' }))).toEqual({ key: 'update.sub.upToDate', version: '1.6' });
    expect(updateSub(view('off', { installed_version: null, latest_version: null }))).toEqual({ key: null });
  });
  it('names the skipped version, else the latest, else HA\'s word', () => {
    expect(updateSub(view('off', { skipped_version: '1.7', latest_version: '1.8' }))).toEqual({ key: 'update.sub.skipped', version: '1.7' });
    expect(updateSub(view('off', { skipped_version: '1.7', latest_version: null }))).toEqual({ key: 'update.sub.skipped', version: '1.7' });
  });
  it('leaves unavailable and unknown to HA\'s word', () => {
    expect(updateSub(view('unavailable'))).toEqual({ key: null });
    expect(updateSub(view('unknown'))).toEqual({ key: null });
  });
});

describe('installPlan (P7-CHO-11 A, P7-CHO-12 A)', () => {
  const withBackup = view('on', { supported_features: F.INSTALL | F.BACKUP });
  const noBackup = view('on', { supported_features: F.INSTALL });
  it('passes the ask option through', () => {
    expect(installPlan(withBackup, true, true).ask).toBe(true);
    expect(installPlan(withBackup, false, true).ask).toBe(false);
  });
  it('offers the backup switch only for entities that support backups', () => {
    expect(installPlan(withBackup, true, true).backupSupported).toBe(true);
    expect(installPlan(noBackup, true, true).backupSupported).toBe(false);
  });
  it('starts the switch as the option says, never on without support', () => {
    expect(installPlan(withBackup, true, true).backup).toBe(true);
    expect(installPlan(withBackup, true, false).backup).toBe(false);
    expect(installPlan(noBackup, true, true).backup).toBe(false);
  });
});

describe('releaseNotesBlocks', () => {
  it('splits headings, list items and text lines', () => {
    expect(releaseNotesBlocks('# Title\n\nIntro line\n- one\n* two\n+ three\n1. four\n2) five')).toEqual([
      { kind: 'heading', text: 'Title' },
      { kind: 'text', text: 'Intro line' },
      { kind: 'item', text: 'one' },
      { kind: 'item', text: 'two' },
      { kind: 'item', text: 'three' },
      { kind: 'item', text: 'four' },
      { kind: 'item', text: 'five' },
    ]);
  });
  it('reads headings of every level, with up to three spaces before them', () => {
    expect(releaseNotesBlocks('## Two\n###### Six\n   ### Indented')).toEqual([
      { kind: 'heading', text: 'Two' },
      { kind: 'heading', text: 'Six' },
      { kind: 'heading', text: 'Indented' },
    ]);
  });
  it('does not take a hash without a space for a heading', () => {
    expect(releaseNotesBlocks('#tag')).toEqual([{ kind: 'text', text: '#tag' }]);
  });
  it('handles Windows and old Mac line ends', () => {
    expect(releaseNotesBlocks('a\r\nb\rc')).toEqual([
      { kind: 'text', text: 'a' },
      { kind: 'text', text: 'b' },
      { kind: 'text', text: 'c' },
    ]);
  });
  it('drops blank lines and lines that are empty after cleaning', () => {
    expect(releaseNotesBlocks('\n  \n- \n<br>\nx')).toEqual([{ kind: 'text', text: 'x' }]);
    expect(releaseNotesBlocks('')).toEqual([]);
  });
  it('reduces inline markdown to words', () => {
    expect(releaseNotesBlocks('A **bold** and __strong__ `code` [link](https://x.y/z) ![alt](p.png) end')[0].text).toBe('A bold and strong code link alt end');
  });
  it('strips HTML tags and never keeps markup', () => {
    const blocks = releaseNotesBlocks('<script>alert(1)</script>Hello <b>you</b>');
    expect(blocks).toEqual([{ kind: 'text', text: 'alert(1)Hello you' }]);
    for (const b of blocks) expect(b.text).not.toMatch(/[<>]/);
  });
  it('collapses white space', () => {
    expect(releaseNotesBlocks('a   b\t c')[0].text).toBe('a b c');
  });
  it('keeps a dash without a space as text', () => {
    expect(releaseNotesBlocks('-5 degrees')).toEqual([{ kind: 'text', text: '-5 degrees' }]);
  });
  it('cuts a long line and a long text', () => {
    expect(releaseNotesBlocks('x'.repeat(NOTES_MAX_CHARS + 50))[0].text).toHaveLength(NOTES_MAX_CHARS);
    const many = releaseNotesBlocks(Array.from({ length: NOTES_MAX_BLOCKS + 20 }, (_, i) => `line ${i}`).join('\n'));
    expect(many).toHaveLength(NOTES_MAX_BLOCKS);
    expect(many[NOTES_MAX_BLOCKS - 1].text).toBe(`line ${NOTES_MAX_BLOCKS - 1}`);
  });
});


describe('releaseNotesBlocks: the inline patterns, one by one', () => {
  it.each([
    ['an image keeps its alt text', 'x ![logo](a.png) y', 'x logo y'],
    ['a link keeps its text', 'x [site](https://a.b) y', 'x site y'],
    ['an image is not a link with a bang left over', '![a](b)', 'a'],
    ['a link with a parenthesis in the address', '[x](https://a.b/c_(d)) end', 'x end'],
    ['a link with a script address', '[x](javascript:alert(1))', 'x'],
    ['an empty link text', 'a [](u) b', 'a b'],
    ['bold with stars', '**b**', 'b'],
    ['bold with underscores', '__b__', 'b'],
    ['mixed bold markers are not a pair', '**b__', '**b__'],
    ['bold twice in a line', '**a** and **b**', 'a and b'],
    ['code ticks', '`x` and ``y``', 'x and y'],
    ['an HTML tag', 'a <span class="x">b</span> c', 'a b c'],
    ['white space runs', 'a \t  b', 'a b'],
  ])('%s', (_name, input, expected) => {
    expect(releaseNotesBlocks(input)).toEqual([{ kind: 'text', text: expected }]);
  });

  it.each([
    ['1. one', 'item', 'one'],
    ['12. twelve', 'item', 'twelve'],
    ['3) three', 'item', 'three'],
    ['  - indented', 'item', 'indented'],
    ['1.5 is a version', 'text', '1.5 is a version'],
    ['2026.12 release', 'text', '2026.12 release'],
    ['1.one', 'text', '1.one'],
    ['#### Four', 'heading', 'Four'],
    ['####### seven', 'text', '####### seven'],
    ['    # four spaces', 'text', '# four spaces'],
  ])('%j is %s', (input, kind, text) => {
    expect(releaseNotesBlocks(input)).toEqual([{ kind, text }]);
  });

  it('strips HTML comments, also across lines, before the lines are read', () => {
    expect(releaseNotesBlocks('a <!-- hidden --> b')).toEqual([{ kind: 'text', text: 'a b' }]);
    expect(releaseNotesBlocks('start\n<!--\n- secret\n# no\n-->\nend')).toEqual([
      { kind: 'text', text: 'start' },
      { kind: 'text', text: 'end' },
    ]);
    expect(releaseNotesBlocks('<!-- a --><!-- b -->x')).toEqual([{ kind: 'text', text: 'x' }]);
  });

  it('reads at most NOTES_MAX_INPUT characters and NOTES_MAX_LINE of a line', () => {
    expect(NOTES_MAX_LINE).toBeLessThan(NOTES_MAX_INPUT);
    const first = 'a'.repeat(NOTES_MAX_INPUT);
    expect(releaseNotesBlocks(`${first}\nsecond line`)).toHaveLength(1);
    const line = releaseNotesBlocks('b'.repeat(NOTES_MAX_LINE + 500));
    expect(line).toHaveLength(1);
    expect(line[0].text).toHaveLength(NOTES_MAX_CHARS);
    // The tail of a long line is never read: a marker after the cap does not show.
    expect(releaseNotesBlocks(`${'c '.repeat(NOTES_MAX_LINE / 2)}TAIL`).every((b) => !b.text.includes('TAIL'))).toBe(true);
    expect(releaseNotesBlocks(`${'d\n'.repeat(NOTES_MAX_INPUT / 2)}TAIL`).some((b) => b.text === 'TAIL')).toBe(false);
  });

  it('is fast on a hostile line', () => {
    const t0 = Date.now();
    releaseNotesBlocks(`${'[a]('.repeat(NOTES_MAX_LINE)}\n${'<'.repeat(NOTES_MAX_LINE)}\n${'**'.repeat(NOTES_MAX_LINE)}`);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});

describe('in_progress boundary and number reading', () => {
  const state = (inProgress: unknown) => view('on', { in_progress: inProgress, supported_features: 4 }).state;
  it.each([
    [true, 'installing'],
    [false, 'available'],
    [1, 'installing'],
    [0.5, 'installing'],
    [0.0001, 'installing'],
    [0, 'available'],
    [-1, 'available'],
    [-0.5, 'available'],
    ['1', 'available'],
    [null, 'available'],
    [undefined, 'available'],
    [Number.NaN, 'available'],
  ])('in_progress %j reads as %s', (value, expected) => {
    expect(state(value)).toBe(expected);
  });

  it.each([
    [{ update_percentage: 40 }, 40],
    [{ update_percentage: '40' }, null],
    [{ update_percentage: Number.NaN, in_progress: 25 }, 25],
    [{ update_percentage: Infinity, in_progress: 25 }, 25],
    [{ update_percentage: null, in_progress: 0.5 }, 0.5],
  ])('the percentage of %j is %s', (attrs, expected) => {
    const v = view('on', { in_progress: true, supported_features: 4, ...attrs });
    expect(v.percent).toBe(expected);
  });
});
