import { describe, expect, it } from 'vitest';
import en from '../../src/climate/i18n/locales/en.json';
import nl from '../../src/climate/i18n/locales/nl.json';
import de from '../../src/climate/i18n/locales/de.json';
import fr from '../../src/climate/i18n/locales/fr.json';
import es from '../../src/climate/i18n/locales/es.json';
import it_ from '../../src/climate/i18n/locales/it.json';
import pl from '../../src/climate/i18n/locales/pl.json';
import clusterEn from '../../src/cards/climate-cluster/i18n/en.json';
import clusterNl from '../../src/cards/climate-cluster/i18n/nl.json';
import clusterDe from '../../src/cards/climate-cluster/i18n/de.json';
import clusterFr from '../../src/cards/climate-cluster/i18n/fr.json';
import clusterEs from '../../src/cards/climate-cluster/i18n/es.json';
import clusterIt from '../../src/cards/climate-cluster/i18n/it.json';
import clusterPl from '../../src/cards/climate-cluster/i18n/pl.json';
import tileEn from '../../src/cards/climate-tile/i18n/en.json';
import tileNl from '../../src/cards/climate-tile/i18n/nl.json';
import tileDe from '../../src/cards/climate-tile/i18n/de.json';
import tileFr from '../../src/cards/climate-tile/i18n/fr.json';
import tileEs from '../../src/cards/climate-tile/i18n/es.json';
import tileIt from '../../src/cards/climate-tile/i18n/it.json';
import tilePl from '../../src/cards/climate-tile/i18n/pl.json';

const shared = { en, nl, de, fr, es, it: it_, pl } as Record<string, any>;
const cluster = { en: clusterEn, nl: clusterNl, de: clusterDe, fr: clusterFr, es: clusterEs, it: clusterIt, pl: clusterPl } as Record<string, any>;
const tile = { en: tileEn, nl: tileNl, de: tileDe, fr: tileFr, es: tileEs, it: tileIt, pl: tilePl } as Record<string, any>;

const FAN_KEYS = ['group', 'button', 'chip'];
const EDITOR_KEYS = ['fanModes', 'fanModesHint', 'fanLabels', 'fanLabelsAuto', 'fanLabelsFull', 'fanLabelsHint'];
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

describe('fan row strings in every climate language', () => {
  for (const lang of ['en', 'nl', 'de', 'fr', 'es', 'it', 'pl']) {
    it(`${lang}: every fan.* and editor.fan* key, the cluster fanKept and the tile fanSub are non-empty text`, () => {
      const all: string[] = [];
      for (const k of FAN_KEYS) {
        expect(typeof shared[lang].fan[k], `fan.${k}`).toBe('string');
        all.push(shared[lang].fan[k]);
      }
      for (const k of EDITOR_KEYS) {
        expect(typeof shared[lang].editor[k], `editor.${k}`).toBe('string');
        all.push(shared[lang].editor[k]);
      }
      expect(typeof cluster[lang].fanKept).toBe('string');
      expect(typeof tile[lang].fanSub).toBe('string');
      all.push(cluster[lang].fanKept, tile[lang].fanSub);
      for (const v of all) {
        expect(v.trim()).not.toBe('');
        expect(v).not.toMatch(/[\u2013\u2014]/);
      }
      expect(Object.keys(shared[lang].fan).sort()).toEqual([...FAN_KEYS].sort());
      // Placeholders match English.
      for (const k of FAN_KEYS) expect(holes(shared[lang].fan[k]), `fan.${k}`).toEqual(holes(shared.en.fan[k]));
      expect(holes(cluster[lang].fanKept)).toEqual(['{value}']);
      expect(holes(tile[lang].fanSub)).toEqual(['{value}', '{word}']);
    });
  }
});
