// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CARD_TYPES, CONFIG_VERSION, configVersion, DOCS_URL, ISSUES_URL, REPO_URL, TAGS } from '../src/const';
import pkg from '../package.json';
import hacs from '../hacs.json';

const names = { fs: 'node:fs' };
const fs = (await import(/* @vite-ignore */ names.fs)) as { readFileSync: (file: string, enc: 'utf8') => string };
const issueConfig = fs.readFileSync('.github/ISSUE_TEMPLATE/config.yml', 'utf8');

describe('const.ts', () => {
  it('configVersion: the weather card is at 2, every other card and an unknown type at CONFIG_VERSION', () => {
    expect(configVersion(CARD_TYPES.weather)).toBe(2);
    for (const [card, type] of Object.entries(CARD_TYPES)) if (card !== 'weather') expect(configVersion(type), card).toBe(1);
    expect(configVersion('custom:other')).toBe(1);
    expect(configVersion(undefined)).toBe(CONFIG_VERSION);
  });

  it('DOCS_URL and the repo URLs match the issue template config', () => {
    expect(issueConfig).toContain(`url: ${DOCS_URL}\n`);
    expect(issueConfig).toContain(`url: ${REPO_URL}/discussions\n`);
    expect(ISSUES_URL).toBe(`${REPO_URL}/issues`);
  });

  it('package.json points at the same repository and docs', () => {
    expect(pkg.homepage).toBe(DOCS_URL);
    expect(pkg.bugs.url).toBe(ISSUES_URL);
    expect(pkg.repository.url).toBe(`git+${REPO_URL}.git`);
  });

  it('tag names follow the documented naming and are unique', () => {
    expect(TAGS).toEqual({
      light: 'liquid-home-light-card',
      lightEditor: 'liquid-home-light-card-editor',
      tile: 'liquid-home-tile',
      tileEditor: 'liquid-home-tile-editor',
      badge: 'liquid-home-badge',
      badgeEditor: 'liquid-home-badge-editor',
      room: 'liquid-home-room',
      roomEditor: 'liquid-home-room-editor',
      cover: 'liquid-home-cover-card',
      coverEditor: 'liquid-home-cover-card-editor',
      fan: 'liquid-home-fan-card',
      fanEditor: 'liquid-home-fan-card-editor',
      media: 'liquid-home-media-card',
      mediaEditor: 'liquid-home-media-card-editor',
      sensor: 'liquid-home-sensor-card',
      sensorEditor: 'liquid-home-sensor-card-editor',
      device: 'liquid-home-device-card',
      deviceEditor: 'liquid-home-device-card-editor',
      lock: 'liquid-home-lock-card',
      lockEditor: 'liquid-home-lock-card-editor',
      alarm: 'liquid-home-alarm-card',
      alarmEditor: 'liquid-home-alarm-card-editor',
      sheet: 'liquid-home-sheet',
      // Liquid Home 1.0 cards.
      person: 'liquid-home-person-card',
      personEditor: 'liquid-home-person-card-editor',
      chips: 'liquid-home-chips',
      chipsEditor: 'liquid-home-chips-editor',
      heading: 'liquid-home-heading',
      headingEditor: 'liquid-home-heading-editor',
      entity: 'liquid-home-entity-card',
      entityEditor: 'liquid-home-entity-card-editor',
      vacuum: 'liquid-home-vacuum-card',
      vacuumEditor: 'liquid-home-vacuum-card-editor',
      mower: 'liquid-home-mower-card',
      mowerEditor: 'liquid-home-mower-card-editor',
      valve: 'liquid-home-valve-card',
      valveEditor: 'liquid-home-valve-card-editor',
      update: 'liquid-home-update-card',
      updateEditor: 'liquid-home-update-card-editor',
      weather: 'liquid-home-weather-card',
      weatherEditor: 'liquid-home-weather-card-editor',
      camera: 'liquid-home-camera-card',
      cameraEditor: 'liquid-home-camera-card-editor',
      picture: 'liquid-home-picture-card',
      pictureEditor: 'liquid-home-picture-card-editor',
      todo: 'liquid-home-todo-card',
      todoEditor: 'liquid-home-todo-card-editor',
      // The climate cards keep Liquid Climate's tags (Liquid Home 0.8).
      climateDial: 'liquid-climate-card',
      climateDialEditor: 'liquid-climate-card-editor',
      climateTile: 'liquid-climate-tile',
      climateTileEditor: 'liquid-climate-tile-editor',
      climateBadge: 'liquid-climate-badge',
      climateBadgeEditor: 'liquid-climate-badge-editor',
      climateCluster: 'liquid-climate-cluster',
      climateClusterEditor: 'liquid-climate-cluster-editor',
      climateSheet: 'liquid-climate-sheet',
      // The editors' picker family (plan 2.4), from PICKER_TAGS: every tag the bundle defines is listed (plan 2.3, 4.2).
      entityPicker: 'liquid-home-entity-picker',
      areaPicker: 'liquid-home-area-picker',
      devicePicker: 'liquid-home-device-picker',
      labelPicker: 'liquid-home-label-picker',
      iconPicker: 'liquid-home-icon-picker',
      navigationPicker: 'liquid-home-navigation-field',
    });
    expect(new Set(Object.values(TAGS)).size).toBe(Object.keys(TAGS).length);
    expect(CARD_TYPES.room).toBe('custom:liquid-home-room');
    expect(CARD_TYPES.climateDial).toBe('custom:liquid-climate-card');
    expect(CARD_TYPES.person).toBe('custom:liquid-home-person-card');
    expect(CARD_TYPES.chips).toBe('custom:liquid-home-chips');
    expect(CARD_TYPES.heading).toBe('custom:liquid-home-heading');
    expect(CARD_TYPES.entity).toBe('custom:liquid-home-entity-card');
    expect(CARD_TYPES.vacuum).toBe('custom:liquid-home-vacuum-card');
    expect(CARD_TYPES.mower).toBe('custom:liquid-home-mower-card');
    expect(CARD_TYPES.valve).toBe('custom:liquid-home-valve-card');
    expect(CARD_TYPES.update).toBe('custom:liquid-home-update-card');
    expect(CARD_TYPES.weather).toBe('custom:liquid-home-weather-card');
    expect(CARD_TYPES.camera).toBe('custom:liquid-home-camera-card');
    expect(CARD_TYPES.picture).toBe('custom:liquid-home-picture-card');
    expect(CARD_TYPES.todo).toBe('custom:liquid-home-todo-card');
  });

  it('hacs.json is exactly as specified', () => {
    expect(hacs).toEqual({ name: 'Liquid Home', filename: 'liquid-home.js', homeassistant: '2025.1.0' });
  });
});

describe('package.json', () => {
  it('is private ESM with exact pins and no @mdi/js', () => {
    expect(pkg.private).toBe(true);
    expect(pkg.type).toBe('module');
    const all = { ...pkg.dependencies, ...pkg.devDependencies } as Record<string, string>;
    expect(all['@mdi/js']).toBeUndefined();
    for (const [name, spec] of Object.entries(all)) {
      if (name === '@decibel95/liquid-core') continue;
      expect(spec, name).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });
});
