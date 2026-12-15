import { describe, expect, it, vi } from 'vitest';
import enProduct from '../src/i18n/locales/en.json';
import nlProduct from '../src/i18n/locales/nl.json';
import deProduct from '../src/i18n/locales/de.json';
import frProduct from '../src/i18n/locales/fr.json';
import esProduct from '../src/i18n/locales/es.json';
import itProduct from '../src/i18n/locales/it.json';
import { CARD_LOCALES as light } from '../src/cards/light/i18n';
import { CARD_LOCALES as tile } from '../src/cards/tile/i18n';
import { CARD_LOCALES as badge } from '../src/cards/badge/i18n';
import { CARD_LOCALES as room } from '../src/cards/room/i18n';
import { CARD_LOCALES as cover } from '../src/cards/cover/i18n';
import { CARD_LOCALES as fan } from '../src/cards/fan/i18n';
import { CARD_LOCALES as media } from '../src/cards/media/i18n';
import { CARD_LOCALES as sensor } from '../src/cards/sensor/i18n';
import { CARD_LOCALES as device } from '../src/cards/device/i18n';
import { CARD_LOCALES as lock } from '../src/cards/lock/i18n';
import { CARD_LOCALES as alarm } from '../src/cards/alarm/i18n';
import { CARD_LOCALES as person } from '../src/cards/person/i18n';
import { CARD_LOCALES as chips } from '../src/cards/chips/i18n';
import { CARD_LOCALES as heading } from '../src/cards/heading/i18n';
import { CARD_LOCALES as entity } from '../src/cards/entity/i18n';
import { CARD_LOCALES as vacuum } from '../src/cards/vacuum/i18n';
import { CARD_LOCALES as mower } from '../src/cards/mower/i18n';
import { CARD_LOCALES as valve } from '../src/cards/valve/i18n';
import { CARD_LOCALES as update } from '../src/cards/update/i18n';
import { CARD_LOCALES as weather } from '../src/cards/weather/i18n';
import { CARD_LOCALES as camera } from '../src/cards/camera/i18n';
import { CARD_LOCALES as picture } from '../src/cards/picture/i18n';
import { CARD_LOCALES as todo } from '../src/cards/todo/i18n';

const CARDS_10 = { person, chips, heading, entity, vacuum, mower, valve, update, weather, camera, picture, todo };

type Tree = { [key: string]: string | Tree };
const flatten = (tree: Tree, prefix = ''): Record<string, string> =>
  Object.fromEntries(Object.entries(tree).flatMap(([k, v]) => (typeof v === 'string' ? [[prefix + k, v]] : Object.entries(flatten(v, `${prefix}${k}.`)))));
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

const LANGS = ['en', 'nl', 'de', 'fr', 'es', 'it'] as const;
const sets: Record<string, Record<(typeof LANGS)[number], Tree>> = {
  product: { en: enProduct, nl: nlProduct, de: deProduct, fr: frProduct, es: esProduct, it: itProduct },
  light,
  tile,
  badge,
  room,
  cover,
  fan,
  media,
  sensor,
  device,
  lock,
  alarm,
  person,
  chips,
  heading,
  entity,
  vacuum,
  mower,
  valve,
  update,
  weather,
  camera,
  picture,
  todo,
};

describe.each(Object.entries(sets))('%s strings', (_name, locales) => {
  const en = flatten(locales.en);

  it.each(LANGS)('%s has exactly the keys and placeholders of en', (lang) => {
    const flat = flatten(locales[lang]);
    expect(Object.keys(flat).sort()).toEqual(Object.keys(en).sort());
    for (const [key, value] of Object.entries(flat)) expect(placeholders(value), `${lang} ${key}`).toBe(placeholders(en[key]));
  });

  it.each(LANGS)('%s has no empty string and no em-dash', (lang) => {
    for (const [key, value] of Object.entries(flatten(locales[lang]))) {
      expect(value.trim(), `${lang} ${key}`).not.toBe('');
      expect(value, `${lang} ${key}`).not.toContain(String.fromCharCode(0x2014));
    }
  });
});

describe('count strings (no plural form)', () => {
  const products: Record<(typeof LANGS)[number], Tree> = { en: enProduct, nl: nlProduct, de: deProduct, fr: frProduct, es: esProduct, it: itProduct };
  it.each(LANGS)('%s writes the count after a label, never "{n} things"', (lang) => {
    const flat = flatten(products[lang]);
    for (const k of ['editor.effectCount', 'editor.presetCount', 'editor.sourceCount', 'editor.soundModeCount']) expect(flat[k], `${lang} ${k}`).toMatch(/^\D+\{n\}$/);
  });
});

describe('t() layer merge', () => {
  it('uses the hass language, then en, then the key', async () => {
    const { t } = await import('../src/i18n');
    expect(t({ language: 'nl' }, 'light.card.name')).toBe('Lichtkaart');
    expect(t({ language: 'nl-BE' }, 'product.name')).toBe('Liquid Home');
    expect(t({ language: 'pt-BR' }, 'product.name')).toBe('Liquid Home');
    expect(t(null, 'no.such.key')).toBe('no.such.key');
  });
});

describe('t() smoke', () => {
  it('interpolates {param} and leaves unknown placeholders', async () => {
    const { t } = await import('../src/i18n');
    expect(t({ language: 'en' }, 'no.key {x}')).toBe('no.key {x}');
    expect(t({ language: 'en' }, 'hello {name}, {n}', { name: 'Kim', n: 2 })).toBe('hello Kim, 2');
  });

  it('falls back to en for a language without strings', async () => {
    const { t } = await import('../src/i18n');
    expect(t({ language: 'pl' }, 'light.card.name')).toBe('Light card');
  });

  it('keeps card strings apart: no key occurs in two card namespaces', async () => {
    const { t } = await import('../src/i18n');
    const names = ['light', 'tile', 'badge', 'room'].map((c) => t({ language: 'nl' }, `${c}.card.name`));
    expect(new Set(names).size).toBe(4);
    expect(t({ language: 'nl' }, 'card.name')).toBe('card.name');
  });
});

describe('t() precedence', () => {
  it('card strings win over product strings', async () => {
    vi.resetModules();
    const tree = (v: string) => ({ light: { x: v } });
    vi.doMock('../src/i18n/locales/en.json', () => ({ default: tree('product') }));
    vi.doMock('../src/cards/light/i18n', () => ({ CARD_LOCALES: { en: { x: 'card' }, nl: { x: 'card' }, de: { x: 'card' }, fr: { x: 'card' }, es: { x: 'card' }, it: { x: 'card' } } }));
    const { t } = await import('../src/i18n');
    expect(t({ language: 'en' }, 'light.x')).toBe('card');
    vi.doUnmock('../src/i18n/locales/en.json');
    vi.doUnmock('../src/cards/light/i18n');
    vi.resetModules();
  });
});

describe('alarm locale (FX-H1 I3, E7)', () => {
  it('es arm labels share the "Activar ..." pattern', async () => {
    const es = (await import('../src/cards/alarm/i18n/es.json')).default as unknown as Record<string, string>;
    expect(es.armNight).toBe('Activar modo noche');
    expect(es.armVacation).toBe('Activar modo vacaciones');
    for (const k of ['armHome', 'armAway', 'armNight', 'armVacation', 'armCustom']) expect(es[k]).toMatch(/^Activar /);
  });

  it('the unused keypad keys are gone from every alarm locale (the keypad words come from core.keypad.*)', async () => {
    for (const l of ['en', 'de', 'es', 'fr', 'it', 'nl']) {
      const j = (await import(`../src/cards/alarm/i18n/${l}.json`)).default as unknown as Record<string, string>;
      for (const k of ['keypad', 'clearCode', 'codeCount']) expect(k in j, `${l}.${k}`).toBe(false);
    }
  });
});

describe('1.0 cards strings', () => {
  it.each(Object.keys(CARDS_10))('%s has a name, a description, a loading and a not found string in every language', async (card) => {
    const { t } = await import('../src/i18n');
    for (const lang of LANGS) {
      for (const key of ['card.name', 'card.description', 'card.loading']) expect(t({ language: lang }, `${card}.${key}`), `${lang} ${card}.${key}`).not.toBe(`${card}.${key}`);
      expect(t({ language: lang }, `${card}.card.entityNotFound`, { entity: 'x.y' }), `${lang} ${card}`).toContain('x.y');
    }
  });
});
