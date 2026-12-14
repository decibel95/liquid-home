// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/editor-look-0.12.0.json';
import { EDITORS, LANGUAGES, VARIANTS, blurFieldProbe, editorHandlers, maskBlur, editorLook, type HandlerRecord, type LookSnapshot } from './editor-look-snapshot';

// Patch B moves the editors' Look section to liquid-core's lookFields. This snapshot was captured once from the
// unmodified 0.12.0 code (see the fixture's `source`) and is never regenerated: the Look section and the History
// button switch of every editor, in English and Dutch, must keep the same normalised DOM, and each of those controls
// must send the same config. The one exception is the blur field: liquid-core 0.9.0 draws presets 8, 30, 60 and a free
// whole number where 0.12.0 drew a range slider, so that field is masked on both sides and tested on its own below.
const recorded = fixture.editors as unknown as Record<string, Record<string, Record<string, LookSnapshot>>>;
const recordedHandlers = fixture.handlers as unknown as Record<string, HandlerRecord[]>;

/**
 * The one deliberate change since Liquid Climate: the help links go to Liquid Home's docs, on the climate card pages
 * (`liquid-climate/cards/dial#dial-look` is now `liquid-home/cards/climate-dial#climate-dial-look`).
 */
const movedDocs = (lines: string[]): string[] =>
  lines.map((l) => l.replace(/https:\/\/decibel95\.github\.io\/liquid-climate\/cards\/(\w+)#\1-/, 'https://decibel95.github.io/liquid-home/cards/climate-$1#climate-$1-'));

describe('editor Look section equals Liquid Climate 0.12.0', async () => {
  const now = await editorLook();
  const handlers = await editorHandlers();

  it('covers every editor, language and variant', () => {
    expect(Object.keys(now)).toEqual(Object.keys(EDITORS));
    expect(Object.keys(recorded)).toEqual(Object.keys(EDITORS));
    expect(Object.keys(recordedHandlers)).toEqual(Object.keys(EDITORS));
    for (const editor of Object.keys(EDITORS)) {
      expect(Object.keys(recorded[editor])).toEqual([...LANGUAGES]);
      expect(handlers[editor].map((h) => h.action)).toEqual(recordedHandlers[editor].map((h) => h.action));
      for (const lang of LANGUAGES) expect(Object.keys(recorded[editor][lang])).toEqual(Object.keys(VARIANTS));
    }
  });

  for (const editor of Object.keys(EDITORS)) {
    for (const lang of LANGUAGES) {
      for (const variant of Object.keys(VARIANTS)) {
        it(`${editor} ${lang} ${variant}: Look section`, () => {
          expect(now[editor][lang][variant].look).toEqual(movedDocs(maskBlur(recorded[editor][lang][variant].look)));
        });
        it(`${editor} ${lang} ${variant}: History button switch`, () => {
          expect(now[editor][lang][variant].history).toEqual(recorded[editor][lang][variant].history);
        });
      }
    }
    it(`${editor}: the Look controls and the History switch send the same config`, () => {
      expect(handlers[editor]).toEqual(recordedHandlers[editor]);
    });
  }
});

describe('blur field (liquid-core 0.9.0 presetNumberField)', async () => {
  const probe = await blurFieldProbe();
  const texts = { en: { label: 'Blur', hint: 'Whole number, 0 or more.' }, nl: { label: 'Vervaging', hint: 'Geheel getal, 0 of meer.' } } as const;
  for (const editor of Object.keys(EDITORS)) {
    for (const lang of LANGUAGES) {
      it(`${editor} ${lang}: presets 8, 30, 60 and a whole number field, default 30 shown, text in the language`, () => {
        expect(probe[editor][lang]).toMatchObject({ presets: ['8', '30', '60'], pressed: ['30'], value: '30', hint: texts[lang].hint, label: texts[lang].label, ariaLabel: texts[lang].label });
      });
      it(`${editor} ${lang}: a preset and a typed number send the blur, no maximum, a negative number clamps to 0, a decimal rounds, 1.000 is one in English and a thousand in Dutch`, () => {
        expect(probe[editor][lang].sent).toEqual(lang === 'nl' ? [60, 100, 0, 13, 40, 13, 1000] : [60, 100, 0, 13, 1]);
      });
    }
  }
});
