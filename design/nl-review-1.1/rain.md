# Dutch wording, 1.1 rain (weather card, rain without a recipe)

Source: the gate 2 prototype (proto-app.js winLong, winShort, rainWord, the head and line texts). Please review.

| key (weather.rain.*) | nl | note |
|---|---|---|
| headline | `Regen {window}, {intensity}` | block head, e.g. "Regen komende 2 uur, licht" |
| dry | `Droog {window}` | head and line when there is no rain |
| line | `Regen {window}` | one-line form, before the total |
| avg | `gem. {value}` | right of the total, value joined with the sensor's unit (e.g. gem. 1,7 mm/h) |
| noneExpected | `geen regen verwacht` | right of the total when dry |
| windowHour | `komend uur` | 60 minutes, long |
| windowHours | `komende {n} uur` | whole hours, long |
| windowMinutes | `komende {n} minuten` | other windows, long |
| shortHour | `1 u` | 60 minutes, short |
| shortHours | `{n} u` | whole hours, short |
| shortMinutes | `{n} min` | other windows, short |

Decisions: the units are the sensor's own (mm, mm/h, in, in/h), so the card shows "mm/h" where the prototype wrote "mm/u"; HA's own formatting does the same. The words licht, matig and zwaar are the existing weather.rain.light, moderate and heavy keys. The bars text (Regen vanaf, Regen tot) is unchanged from 1.0.
