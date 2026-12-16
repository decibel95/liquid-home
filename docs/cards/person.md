# Person card {#person}

Tile for one person: their picture or the user glyph, with home, a zone name or away and since when. Type: `custom:liquid-home-person-card`. In the card picker it is called "Liquid Home person card".

<img class="light-only" src="/media/person-light.png" alt="Four person cards in light glass: at home with a picture, away with a picture, in a zone and away without a picture, at the compact and the default size, with the phone battery" loading="lazy">
<img class="dark-only" src="/media/person-dark.png" alt="Four person cards in dark glass: at home with a picture, away with a picture, in a zone and away without a picture, at the compact and the default size, with the phone battery" loading="lazy">

```yaml
type: custom:liquid-home-person-card
entity: person.anna
size: default
battery_entity: sensor.anna_phone_battery
```

The picture fills the slot as a circle. Without a picture the `user` glyph is neutral while the person is home or in a zone and plain when away. The line under the name is the state word and "since" the time of the last change. Unknown and unavailable are drawn dim.

## Options {#person-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | The person entity |
| `name` | entity name | Name shown on the card |
| `size` | `compact` | `compact` (one row of 56) or `default` (120, with the battery pill) |
| `show_picture` | `true` | Draw the person's picture; `false` draws the user glyph |
| `battery_entity` | | Battery sensor of the pill. Empty finds the battery sensor of the device of the person's device tracker |
| `tap_action` | `more-info` | Tap action |
| `hold_action` | `none` | Hold action |
| `double_tap_action` | `none` | Double tap action |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

## Editor groups {#person-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#person-entity}

Pick the person entity. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

### Actions {#person-tap-action}

Tap, hold and double tap. Options: `tap_action` (default more-info), `hold_action`, `double_tap_action` (default none).

### Display {#person-display}

Size, picture and battery. Options: `size`, `show_picture`, `battery_entity`. The default size shows the battery as a pill with the device name; when no battery sensor is found the card stays compact. The pill glyph turns warn at 30 % or less and alert at 10 % or less.

### Hold action {#person-hold-action}

What a hold on the text does. Option: `hold_action`. Default: none.

### Double tap action {#person-double-tap-action}

What a double tap on the text does. Option: `double_tap_action`. Default: none.

### Battery {#person-battery}

The battery sensor of the pill. Option: `battery_entity`. It must report a percentage.

### Look {#person-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).

