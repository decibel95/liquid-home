# Dutch wording, g6 room (compact layout)

| key | nl | note |
|---|---|---|
| room.compactHalf | `{n} van {total}` | half width sub line; the full width one is the existing `{n} van {total} aan` |
| room.compactOpenRoom | `{name}, kamer openen` | tile label, "<room>, open room" (prototype: "kamer openen") |
| room.compactOn | `Zet de lampen in {name} aan` | prototype wording kept |
| room.compactOff | `Zet de lampen in {name} uit` | prototype wording kept |
| room.editor.layout | `Indeling` | prototype "Indeling" |
| room.editor.layoutFull | `Volledig` | |
| room.editor.layoutCompact | `Compact` | |
| room.editor.layoutHint | `Compact: één tegel voor een thuisoverzicht.` | prototype hint, without the tap part |
| room.editor.navigationPath | `Tik opent` | field label, prototype "Tik opent" |
| room.editor.navigationPathLabel | `Navigatiepad` | aria label of the input, prototype |
| room.editor.navigationPathHint | `Een pad zoals /lovelace/woonkamer. Leeg: een tik opent het eerste apparaat.` | differs from the prototype ("meer info van het gebied"): the build opens the first member's card, there is no area more-info |

Decisions: "tegel" for tile, "lampen" for lights (as the existing room strings), "kamer" for room.
