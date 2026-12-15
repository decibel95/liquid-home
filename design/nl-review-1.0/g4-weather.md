# Dutch wording review, group g4-weather (weather card)

Choices made for the nl strings (src/cards/weather/i18n/nl.json). Please review.

| Key | Dutch | Note |
|-----|-------|------|
| weather.card.name | Weerkaart | existing |
| weather.aria | Weer: {name} | label of the card |
| weather.condition.* | Zonnig, Half bewolkt, Bewolkt, Mist, Regenachtig, Sneeuw, Onweer, Winderig, Uitzonderlijk (prototype); Helder, nacht; Hagel; Stortregen; Onweer, regen; Sneeuw en regen; Winderig, bewolkt | only a fallback: Home Assistant's own condition word wins (hass.localize), so users normally see HA's Dutch |
| weather.now | Nu | prototype |
| weather.today | Vandaag | prototype |
| weather.feelsLike | {condition}, voelt als {temp} | prototype "feels like {0}" is "voelt als {0}" |
| weather.highLow | H {high} L {low} | prototype keeps H and L in Dutch too (hoog, laag) |
| weather.unavailable | Niet beschikbaar | prototype |
| weather.weatherUnavailable | Weer niet beschikbaar | prototype |
| weather.forecastUnavailable | Voorspelling niet beschikbaar | prototype |
| weather.hourly | Uurvoorspelling | prototype, label of the strip |
| weather.daily | Dagvoorspelling | label of the rows |
| weather.rain.from | Regen vanaf {time}, {intensity} | prototype "Regen vanaf {0}, licht" |
| weather.rain.until | Regen tot {time}, {intensity} | |
| weather.rain.hour | Regen het hele komende uur, {intensity} | |
| weather.rain.none | Geen regen komend uur | |
| weather.rain.aria | Regen komend uur: {summary} | prototype "Regen komend uur: ..." |
| weather.rain.peak | het hardst rond {time} | prototype |
| weather.rain.light / moderate / heavy | licht / matig / zwaar | KNMI-style words |
| weather.editor.rain | Regen komend uur | prototype |
| weather.editor.rainHint | Een sensor met de status in mm/h en een forecast-attribuut: ... | the attribute and key names stay English (they are YAML) |
| weather.editor.temperature | Temperatuur-entiteit | prototype |
| weather.editor.sun | Zon-entiteit | prototype |
| weather.editor.sunHint | Nachticonen na zonsondergang. | prototype "Night icons after sunset." |
| weather.editor.clock | Klok | prototype |
| weather.editor.clockHint | Tijd en datum bovenaan. Uit: de naam en het weertype als kaartkop. | prototype "Tijd en datum bovenaan" plus the off case |
| weather.editor.view | Voorspelling getoond | prototype |
| weather.editor.viewBoth / viewHourly / viewDaily | Beide / Per uur / Per dag | prototype "Dagelijks" changed to "Per dag" to pair with "Per uur" |
| weather.editor.hours | Uurvoorspelling | prototype |
| weather.editor.hoursOff | Uit | |
| weather.editor.hoursValue | {n} u | "6 u", short for uur |
| weather.editor.days | Dagen | prototype |

Words that are not ours: the condition words in Home Assistant's own wording, the weekday (Intl, "wo") and the date (Intl, "dinsdag 15 december").
