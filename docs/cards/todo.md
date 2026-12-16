# To-do list card {#todo}

Glass card for one to-do list: check items off, add new ones and remove them, with due dates and a collapsed Completed section. Type: `custom:liquid-home-todo-card`. In the card picker it is called "Liquid Home to-do card".

<img class="light-only" src="/media/todo-light.png" alt="Two to-do cards in light glass: a shopping list with an overdue, a due today and an undated item and two completed ones, and a chores list with Completed hidden" loading="lazy">
<img class="dark-only" src="/media/todo-dark.png" alt="Two to-do cards in dark glass: a shopping list with an overdue, a due today and an undated item and two completed ones, and a chores list with Completed hidden" loading="lazy">

The header has a list glyph, the name and the number of open items. A plus button in the header opens the add field: type and press Enter to add, Escape closes it. Open items are rows with a check circle, the summary, the due date (overdue ones in the warning colour, today as the words "Due today") and a remove cross. The cross shows when you hover a row or focus into it, and always on touch screens. The Completed section is collapsed under the list with a count; open it to uncheck an item, or use **Clear completed**.

The card follows the list live through Home Assistant's `todo/item/subscribe` subscription, so changes made elsewhere show at once. It only shows what the list supports: no plus button for a list that cannot add, no check circle action without update, no cross and no **Clear completed** without delete.

```yaml
type: custom:liquid-home-todo-card
entity: todo.shopping_list
name: Groceries
completed: collapsed
show_add: true
show_due: true
```

## Options {#todo-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | The to-do list entity (`todo.*`) |
| `name` | entity name | Name shown on the card |
| `completed` | `collapsed` | The Completed section: `collapsed` (a header with a count that opens on tap) or `hidden` |
| `show_add` | `true` | The plus button and the add field. Needs a list that supports adding |
| `show_due` | `true` | The due date of an item. Open items are then ordered by due date (earliest first), undated ones last in list order. With it off the list keeps Home Assistant's order |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

## Editor groups {#todo-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#todo-entity}

Pick the to-do list entity. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

The same tab has the Completed choice, **Collapsed** or **Hidden** (option: `completed`), a switch for the add field (option: `show_add`) and a switch for due dates (option: `show_due`).

### Look {#todo-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
