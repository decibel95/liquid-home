import { CHOICE, ICONS, optionLabel, thresholdColour, type ChoiceOption, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';
import { NO_VALUE, isUnusable } from '../sensors';
import { partsName, stateWord, type PartsHass, type PartsOptions, type TileParts } from '../toggles';

/**
 * Select and input_select model (plan 2.3.2; P6-TOK-10, 11, 19; P6-COL-3). Pure functions over the entity state: the
 * options and their labels (select through HA's translated state, input_select the raw text, core `optionLabel`), what a
 * tile draws at a given width, and the tile and badge producers. The list itself is `openChoice` (choice.ts), the writer
 * `selectWriters` (writer.ts).
 */

/** `select.*` and `input_select.*` entity ids. */
export const isSelectEntity = (id: unknown): id is string => typeof id === 'string' && /^(?:input_)?select\.[a-z0-9_]+$/.test(id);

/** The raw options of the entity (`attributes.options`, strings only); the write always sends one of these, never a label. */
export function selectOptions(stateObj: HassEntity | undefined): string[] {
  const raw = stateObj?.attributes.options;
  return Array.isArray(raw) ? raw.filter((o): o is string => typeof o === 'string') : [];
}

/** The list rows: the raw option written and the label shown (P6-TOK-19). */
export function selectChoices(hass: PartsHass, stateObj: HassEntity): ChoiceOption[] {
  return selectOptions(stateObj).map((value) => ({ value, label: optionLabel(hass as unknown as HomeAssistant, stateObj, value) }));
}

/** The option to show as chosen: `shown` (the writer's optimistic pick) or the state, when the entity lists it. */
export function selectedOption(stateObj: HassEntity, shown?: string): string | undefined {
  const options = selectOptions(stateObj);
  const wanted = shown ?? stateObj.state;
  return options.includes(wanted) ? wanted : undefined;
}

/**
 * The text of the chosen option: the label of `shown` or the state, HA's state word while the entity is unavailable or
 * unknown (or the state is not one of its options).
 */
export function selectLabel(hass: PartsHass, stateObj: HassEntity, shown?: string): string {
  const chosen = isUnusable(stateObj) ? undefined : selectedOption(stateObj, shown);
  return chosen === undefined ? stateWord(hass, stateObj) : optionLabel(hass as unknown as HomeAssistant, stateObj, chosen);
}

/** The neutral tint of a chosen option on this glass (P6-COL-3); the caller applies `color` and the fault rule. */
export const choiceTint = (glass: 'dark' | 'light'): string => thresholdColour('normal', glass);

export interface SelectPartsOptions {
  /** The tile's display name (default the friendly name, then the entity id). */
  name?: string;
  /** The option the tile shows instead of the HA state: `SelectWriter.option` (the pick, held until its echo, GD7-9). */
  shown?: string;
}

/** What a select tile draws at a given size and width. */
export interface SelectParts {
  /** The list rows. */
  options: ChoiceOption[];
  /** The checked option, when the entity lists it. */
  selected: string | undefined;
  /** The chosen option's label, or HA's state word. */
  label: string;
  /** Unavailable or unknown: the plain look (P6-COL-3). */
  unavailable: boolean;
  /** The list cannot open: the entity is unavailable or lists no option. */
  disabled: boolean;
  /** The subline: the label on a compact tile, HA's state word while unusable, else ''. */
  sub: string;
  /** The default tile's chip text (P6-TOK-10), else null; `--` while unavailable. */
  chip: string | null;
  /** The compact tile's trailing chevron (P6-TOK-11): from 250 px, else the tile alone is the target. */
  chevron: boolean;
}

/** What a select tile draws; `width` is the tile's measured width in px (0 while unmeasured: no chevron). */
export function selectParts(hass: PartsHass, stateObj: HassEntity, size: 'default' | 'compact', width: number, options: SelectPartsOptions = {}): SelectParts {
  const choices = selectChoices(hass, stateObj);
  const unavailable = isUnusable(stateObj);
  const disabled = stateObj.state === 'unavailable' || choices.length === 0;
  const label = selectLabel(hass, stateObj, options.shown);
  const def = size === 'default';
  return {
    options: choices,
    selected: unavailable ? undefined : selectedOption(stateObj, options.shown),
    label,
    unavailable,
    disabled,
    sub: unavailable || !def ? label : '',
    chip: def ? (stateObj.state === 'unavailable' ? NO_VALUE : label) : null,
    chevron: !def && !disabled && width >= CHOICE.compactChevronFrom,
  };
}

/** The `TileParts` of a select tile (H0 signature): glyph, tint, plain icon and the label as the subline; H3 uses `selectParts` for the size-dependent parts. */
export function selectTileProducer(hass: PartsHass, stateObj: HassEntity, options?: PartsOptions): TileParts {
  const unavailable = isUnusable(stateObj);
  return {
    glyph: ICONS.gauge,
    tint: unavailable ? null : choiceTint(options?.glass ?? 'dark'),
    icon: { button: false, label: partsName(stateObj, options), disabled: false },
    unavailable,
    sub: selectLabel(hass, stateObj),
    steps: null,
  };
}
