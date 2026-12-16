# Dutch review notes, group G-weather (weather card 1.1)

Wording follows the gate 2 prototype (proto-app.js, weatherEditor) where it had a string; the rest is ours. The rain strings (weather.rain.*) are G-rain's.

## Taken from the prototype
- Setup: "Regen (sensor met totaal in mm, of met verwachting)" for rain_entity, with the hint "Een sensor met het totaal in mm voor het venster, of een sensor met een forecast-attribuut (5 minuten per stap): dan tekent de kaart balken."
- "Regen: gemiddelde in mm/u (optioneel)" for rain_rate_entity.
- "Venster in minuten (5 tot 120)" for rain_window; the hint "Gelijk aan de tijdsduur van de Buienradar-integratie. Standaard 60. De kaart schrijft zelf komend uur, komende 2 uur of komende 45 minuten."
- Display switches: "Klok", "Datum" (hint "Onder de klok."), "Huidig weer", "Regen", "Uurverwachting", "Dagverwachting".
- "Alleen met een regen-sensor in ..." for the rain switch hint.
- "Klok en huidig weer uit: de naam wordt de kaartkop." (W-8 A hint).
- "Aantal uren", "Aantal dagen" for the count buttons (the prototype's aria labels).
- "Vand." for today in a narrow daily list, screen readers hear "Vandaag".
- "Opent meer informatie" after the condition in the label of the narrow (below 100 px) button.

## Our own
- The rain switch hint names the real tab: "Alleen met een regen-sensor in Instellen." (the prototype says "in Setup"; the editor's Dutch tab is "Instellen").
- The window hint adds "Een verwachting met stappen van 5 minuten is altijd een uur." (the prototype showed it only as the hint for a bars sensor).
- rain_rate_entity hint: "Geeft het woord voor de hoeveelheid en het gemiddelde rechts. Zonder deze sensor rekent de kaart met het totaal over het venster."
- "Huidig weer" hint: "Pictogram, temperatuur, weerregel en de hoogste en laagste temperatuur van vandaag."
- Count hints: "Boven 6 uren scrollt de strook. Elk aantal van 1 tot 12 werkt in YAML." and "Elk aantal van 1 tot 10 werkt in YAML." (the prototype had one line for both).
- The setup heading "Regen" (was "Regen komend uur" in 1.0: the window is no longer always an hour).
- Hour buttons keep the 1.0 "{n} u" labels (3 u, 6 u, 12 u).

## Review round (window field)
- Invalid window text, from the prototype: "Geef een geheel getal van {min} tot {max}. De kaart gebruikt tot die tijd {n} minuten."
- Bars sensor, from the prototype: "Bij een verwachting met stappen van 5 minuten is het venster altijd een uur." (now its own hint; the general window hint no longer repeats it).
- "Kies eerst een regen-sensor." for the greyed-out average and window without a rain sensor (ours).
- "Balken komen uit de verwachting: geen gemiddelde, en altijd een uur." for a bars sensor, under the greyed-out average and window (ours).
