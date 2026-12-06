/**
 * The shared writers of number, input_number, select and input_select (plan 2.3.2): one writer per entity for the whole
 * bundle, so the tile, the badge and the choice list coalesce into one queue. H2 owns the registries; the tile reaches them
 * from here.
 */
export { numberWriters } from '../../numbers';
export { selectWriters } from '../../selects';
