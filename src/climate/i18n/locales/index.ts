import en from './en.json';
import nl from './nl.json';
import de from './de.json';
import fr from './fr.json';
import es from './es.json';
import it from './it.json';
import pl from './pl.json';

/** The climate strings every climate card shares (modes, options, menu, editor), one tree per climate language. Merged by src/i18n/index.ts under `climate.`. */
export const CLIMATE_LOCALES = { en, nl, de, fr, es, it, pl };
