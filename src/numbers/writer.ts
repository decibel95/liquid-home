import { NumberWriter, WriterRegistry } from '@decibel95/liquid-core';
import { t } from '../i18n';

export type { NumberWriter } from '@decibel95/liquid-core';

/**
 * The number writer of one entity (plan 2.3.2): core `NumberWriter` (steps coalesce into one `set_value` 500 ms after
 * the last tap, a slider gesture throttles at 300 ms with a final write, the sent value is held until its echo, a failure
 * rolls back and sets the fixed `common.commandFailed` text). The log line names Liquid Home and carries the error code
 * only, never the error or the data.
 */
export const createNumberWriter = (entityId: string): NumberWriter => new NumberWriter(entityId, { t: (hass, key) => t(hass, key), errorKey: 'common.commandFailed', logLabel: 'liquid-home' });

/**
 * One shared writer per number or input_number entity for the whole bundle: a tile and a badge (or two tiles) of the
 * same entity coalesce into one queue and agree on what is held, so the entity is written once. Cards reach it through
 * a `WriterLease<NumberWriter>(numberWriters, onChange)`.
 */
export const numberWriters = new WriterRegistry<NumberWriter>(createNumberWriter);
