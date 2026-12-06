import { SelectWriter, WriterRegistry, type HassEntity, type HomeAssistant } from '@decibel95/liquid-core';

export type { SelectWriter } from '@decibel95/liquid-core';

/**
 * Core `SelectWriter` (optimistic pick shown until the echo, silent revert when HA raises, the raw option sent, an equal
 * pick skipped) that also tells its subscribers when the entity's state object changed. The open choice list follows the
 * entity through that (GD7-8: options change while open, the list refreshes in place); a tile or badge feeds the writer
 * with `observe(hass)` on every hass update, as the other domains do.
 */
class FollowingSelectWriter extends SelectWriter {
  private seen: HassEntity | undefined;

  override observe(hass: HomeAssistant): void {
    super.observe(hass);
    const s = this.entity();
    if (s === this.seen) return;
    this.seen = s;
    this.changed();
  }
}

/** The select writer of one entity; the log line names Liquid Home and carries the error code only. */
export const createSelectWriter = (entityId: string): SelectWriter => new FollowingSelectWriter(entityId, { logLabel: 'liquid-home' });

/**
 * One shared writer per select or input_select entity for the whole bundle: a tile, a badge and the choice list of the
 * same entity share one queue and one optimistic pick, so a pick writes once. Cards reach it through a
 * `WriterLease<SelectWriter>(selectWriters, onChange)`.
 */
export const selectWriters = new WriterRegistry<SelectWriter>(createSelectWriter);
