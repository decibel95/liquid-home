# Dutch wording, g5 camera, picture and todo

Strings live in src/cards/{camera,picture,todo}/i18n/nl.json. Prototype wording is kept where it exists (nl.json of the prototype).

| key | nl | note |
|---|---|---|
| camera.card.name | `Camerakaart` | prototype |
| camera.card.unavailable | `Camera niet beschikbaar` | prototype |
| camera.aria | `Camera {name}` | label of the card |
| camera.live | `Live` | prototype, same word in Dutch |
| camera.snapshot | `Momentopname, {time}` | prototype "Momentopname, {0}" |
| camera.fullScreen | `Volledig scherm` | prototype |
| camera.editor.view | `Weergave` | prototype |
| camera.editor.viewHint | `Live valt terug op een momentopname elke 10 s als de camera geen stream heeft.` | prototype hint, made exact |
| camera.editor.showName | `Naamrij` | prototype |
| picture.card.name | `Afbeeldingskaart` | prototype |
| picture.card.noImage | `Geen afbeelding` | new |
| picture.card.imageUnavailable | `Afbeelding niet beschikbaar` | prototype |
| picture.moreInfo | `{name}: meer info` | prototype "meer info" |
| picture.editor.image | `Afbeeldings-URL` | |
| picture.editor.ratio | `Beeldverhouding` | prototype |
| picture.editor.showState | `Statusbadge` | prototype "Entiteitsbadge" renamed: the badge shows the state only |
| picture.editor.tap | `Tikactie` | as the tile editors |
| todo.card.name | `Takenlijstkaart` | prototype |
| todo.toDo | `{count} te doen` | prototype |
| todo.nothingToDo | `Niets te doen` | prototype |
| todo.addItem / addAnItem / add | `Item toevoegen` / `Voeg een item toe` / `Toevoegen` | prototype |
| todo.allDone | `Alles gedaan` | prototype |
| todo.completed | `Voltooid` | prototype |
| todo.clearCompleted | `Voltooide wissen` | new |
| todo.markDone / markNotDone | `Markeer als klaar: {item}` / `Markeer als niet klaar: {item}` | prototype |
| todo.remove | `Verwijder {item}` | prototype "Verwijderen: item", made an imperative with the item |
| todo.dueToday | `Vandaag` | prototype "Vandaag" (English "Due today") |
| todo.overdue | `Verlopen, {date}` | prototype "Verlopen, ma 14" |
| todo.failed | `Opdracht mislukt` | |
| todo.editor.showAdd | `Toevoegveld` | prototype |
| todo.editor.showDue | `Vervaldatums` | prototype |

Decisions: "momentopname" for snapshot (prototype), "takenlijst" for to-do list, "voltooid" for completed.
