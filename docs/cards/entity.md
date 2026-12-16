# Entity card {#entity}

One tile for every domain without a Liquid card: a switch, a press button or a value, depending on the domain. Type: `custom:liquid-home-entity-card`. In the card picker it is called "Liquid Home entity card".

<img class="light-only" src="/media/entity-light.png" alt="Entity tiles in light glass: two toggles and an unavailable switch, a button and a script with a press button, a text value, the sun and an event, then a timer and a counter" loading="lazy">
<img class="dark-only" src="/media/entity-dark.png" alt="Entity tiles in dark glass: two toggles and an unavailable switch, a button and a script with a press button, a text value, the sun and an event, then a timer and a counter" loading="lazy">

```yaml
type: custom:liquid-home-entity-card
entity: timer.laundry
size: default
```

The behaviour follows the domain and is read only:

| Behaviour | Domains | What you get |
|-----------|---------|--------------|
| Switch | `input_boolean`, `switch`, `automation`, `siren`, `remote`, `humidifier` | The slot is the switch (`aria-pressed`): `turn_on` or `turn_off` |
| Press | `button`, `input_button`, `script`, `scene` | A chip without chevron: `button.press`, `input_button.press`, `script.turn_on`, `scene.turn_on` |
| Value | every other domain | The state on the right (16, weight 300) |

Active is the neutral tint and inactive is plain. A timer counts down; the default size adds pause or resume and cancel (`timer.pause`, `timer.start`, `timer.cancel`). A counter at the default size adds minus and plus (`counter.decrement`, `counter.increment`), which stop at `minimum` and `maximum`. Every other domain stays compact at any size.

## Options {#entity-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | The entity, any domain |
| `name` | entity name | Name shown on the card |
| `icon` | entity icon | A Liquid icon key or a mapped `mdi:` name |
| `size` | `compact` | `compact` (one row of 56) or `default` (120, for a timer or a counter) |
| `tap_action` | `more-info` | Tap on the text |
| `hold_action` | `none` | Hold action |
| `double_tap_action` | `none` | Double tap action |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

## Editor groups {#entity-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#entity-entity}

Pick the entity, any domain. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`. The icon picker sets `icon`.

### Actions {#entity-actions}

The Actions tab has one block per action. Options: `tap_action`, `hold_action`, `double_tap_action`.

#### Tap action {#entity-tap-action}

What a tap on the text does. Default: more-info.

#### Hold action {#entity-hold-action}

What a hold does. Default: none.

#### Double tap action {#entity-double-tap-action}

What a double tap does. Option: `double_tap_action`. Default: none.

### Display {#entity-display}

The size. Option: `size`.

### Look {#entity-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).

