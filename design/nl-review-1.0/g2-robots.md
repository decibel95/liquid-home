# Dutch wording review, group g2-robots (vacuum card, mower card)

Choices made for the nl strings (src/cards/vacuum/i18n/nl.json, src/cards/mower/i18n/nl.json). Please review.

| Key | Dutch | Note |
|-----|-------|------|
| vacuum.card.name | Stofzuigerkaart | existing |
| mower.card.name | Grasmaaierkaart | from the prototype "Lawn mower card" |
| vacuum.sub, mower.sub | {word}, batterij {battery}% | prototype "battery {0}%"; the word is HA's state word |
| vacuum.subCompact, mower.subCompact | {word}, {battery}% | compact tile, no label |
| vacuum.fan | Ventilator | key in the chip, prototype "Fan" |
| vacuum.fanSpeed | Ventilatorsnelheid | label of the list, prototype "Fan speed" |
| vacuum.aria.start | {name} starten | label of the start button |
| vacuum.aria.pause, mower.aria.pause | {name} pauzeren | |
| vacuum.aria.stop | {name} stoppen | |
| vacuum.aria.dock | {name} terug naar het dock sturen | prototype "Return to dock" is "Terug naar dock" |
| vacuum.aria.fan | {name}, ventilator {value} | |
| mower.aria.start | Maaien starten met {name} | start_mowing |
| mower.aria.dock | {name} naar het dock sturen | |
| editor size | Grootte / Compact / Standaard | prototype "Default" is "Standaard" |
| vacuum.editor.dock | Knop Terug naar dock | |
| mower.editor.dock | Dockknop | prototype "Dock button" |
| vacuum.editor.fan | Ventilatorchip | prototype "Fan speed chip (A)" |
| editor battery | Batterij in de ondertitel | the sub line is "ondertitel" as elsewhere |
| editor batteryEntity | Batterijsensor | |
| editor batteryEntityPlaceholder | Gevonden op het apparaat | prototype "Found on the device" |

Words that are not ours: the state words (Docked, Cleaning, Mowing, Returning to dock, Paused, Error) are Home Assistant's own, in the language of the user.

## Additional strings

| Key | Dutch | Note |
|-----|-------|------|
| vacuum.editor.dockHint | Een ronde knop naast Starten of Pauzeren. Gedimd zolang de stofzuiger gedockt is of terugkeert. | hint under the dock switch |
| vacuum.editor.fanHint | Opent de lijst met ventilatorsnelheden. Verborgen als de stofzuiger geen ventilatorsnelheden heeft. | hint under the fan switch |
| vacuum.editor.fanNone | Deze stofzuiger heeft geen ventilatorsnelheden. | replaces the hint and disables the switch |
| vacuum.editor.batteryHint | Toont "batterij 80%" achter de status. Verborgen als er geen batterijsensor is. | |
| vacuum.editor.batteryEntityHint | Optioneel. Leeg gebruikt de batterijsensor van het apparaat van de stofzuiger. | |
| mower.editor.dockHint | Een ronde knop naast Starten of Pauzeren. Gedimd zolang de maaier gedockt is of terugkeert. | |
| mower.editor.batteryHint | Toont "batterij 80%" achter de status. Verborgen als er geen batterijsensor is. | |
| mower.editor.batteryEntityHint | Optioneel. Leeg gebruikt de batterijsensor van het apparaat van de maaier. | |

The Actions tab and its two blocks (Tap, Hold) use the product's own editor strings.
