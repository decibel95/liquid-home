# Dutch wording, group g7-fan-row (climate cluster and tile fan row)

Keys are in src/climate/i18n/locales/nl.json (`fan.*`, `editor.fan*`), src/cards/climate-cluster/i18n/nl.json (`fanKept`) and src/cards/climate-tile/i18n/nl.json (`fanSub`).

| Key | English | Dutch | Note |
|---|---|---|---|
| fan.group | Fan mode | Ventilatorstand | Group label of the row and label of the menu. Same word as HA's fan_mode attribute name. |
| fan.button | Fan {mode} | Ventilator {mode} | aria-label of a button, as the prototype ("Ventilator Auto"). |
| fan.chip | Fan mode, {mode} | Ventilatorstand, {mode} | aria-label of the chip that opens the menu. |
| editor.fanModes | Fan modes | Ventilatorstanden | Switch (show_fan_modes). Prototype wording. |
| editor.fanModesHint | A row of fan mode buttons. Narrow cards show one chip. | Een rij knoppen voor de ventilatorstand. Smalle kaarten tonen één chip. | |
| editor.fanLabels | Fan labels | Ventilatorlabels | Prototype wording. |
| editor.fanLabelsAuto / Full | Automatic / Full | Automatisch / Volledig | Prototype wording. |
| editor.fanLabelsHint | Automatic: full names, then short ones (A, Q, 1 to 5), then one chip. | Automatisch: volledige namen, dan korte (A, S, 1 tot 5), dan één chip. | The short letters follow the Dutch names (Stil gives S). |
| cluster.fanKept | fan {value} kept | ventilator {value} bewaard | Status line while hvac is off: "Uit, ventilator auto bewaard". Prototype wording. Lower case, as `cluster.fan`. |
| tile.fanSub | {word}, fan {value} | {word}, ventilator {value} | Tile status line with the fan row on: "Koelen, ventilator laag". |

Choices: the fan word in a sentence is lower case (as `cluster.fan`, "ventilator laag"); on buttons and in the menu it keeps HA's own capitalisation ("Laag").
