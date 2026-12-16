# Mower card {#mower}

Glass card for one lawn mower: start, pause and return to dock. Type: `custom:liquid-home-mower-card`. In the card picker it is called "Liquid Home mower card".

<img class="light-only" src="/media/mower-light.png" alt="Two lawn mower cards in light glass, one mowing and one docked, at the default size with pause and dock buttons and at the compact size" loading="lazy">
<img class="dark-only" src="/media/mower-dark.png" alt="Two lawn mower cards in dark glass, one mowing and one docked, at the default size with pause and dock buttons and at the compact size" loading="lazy">

The card is the [vacuum card](/cards/vacuum) without the fan speed chip, with the sprout glyph. Tap the name to open the more-info dialog.

```yaml
type: custom:liquid-home-mower-card
entity: lawn_mower.example
```

A compact tile with every option written out:

```yaml
type: custom:liquid-home-mower-card
entity: lawn_mower.example
name: Garden mower
size: compact
dock: true
battery: true
battery_entity: sensor.example_battery
look:
  glass: theme
  blur: 30
  motion: rich
tap_action:
  action: more-info
hold_action:
  action: none
```

## Options {#mower-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | The lawn mower entity |
| `name` | entity name | Name shown on the card |
| `size` | `default` | `default` is a 120 px tile with a row of buttons. `compact` is one 56 px row where the glyph is the Start or Pause button |
| `dock` | `true` | The Dock button of the default size. It is dimmed and disabled while the mower is docked or returning |
| `battery` | `true` | Show "battery 80%" after the state word (compact: "80%"). Nothing is shown when no battery level is found |
| `battery_entity` | | The sensor to read the battery from. Empty uses the sensor with the battery device class on the mower's device |
| `tap_action` | `more-info` | What a tap on the name does. See [Tap](#mower-tap-action) |
| `hold_action` | `none` | What holding the name does. See [Hold](#mower-hold-action) |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

## Editor groups {#mower-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#mower-entity}

Pick the lawn mower entity. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

### Controls {#mower-controls}

Size, the buttons and the battery. Options: `size`, `dock`, `battery`, `battery_entity`.

Start (start mowing) needs the START_MOWING feature of the entity; without it there is no Start button. The card only shows what the mower can do, whatever the options say. The first button is Start (start mowing) in every state except mowing. While mowing it is Pause when the mower has the pause feature. Home Assistant has no stop service for a lawn mower, so a mower without the pause feature has no button while it mows. Dock needs the dock feature.

| State | Glyph | Second line |
|-------|-------|-------------|
| Mowing, returning | Neutral tint | State word, and the battery while mowing |
| Docked, paused | Plain | State word and battery |
| Error | Alert tint | The word Error in the warning text colour, no battery |
| Unavailable | The whole card is dimmed and every button is disabled | The unavailable word |

The services are `lawn_mower.start_mowing`, `lawn_mower.pause` and `lawn_mower.dock`. A call that Home Assistant refuses shows Home Assistant's notification "Command failed".

**Battery.** A lawn mower has no battery attribute, so the card looks for a sensor. With `battery_entity` it reads that sensor. Without it, it takes the sensor with the battery device class that belongs to the same device as the mower. When none is found, or its state is not a number, the card shows no battery. Set `battery: false` to hide it.

### Actions {#mower-actions}

What a tap and a hold on the name do. Options: `tap_action`, `hold_action`. The buttons of the card keep their own function.

### Tap {#mower-tap-action}

Option: `tap_action`. The default is `more-info`, which opens the more-info dialog of the lawn mower. The other actions are `navigate`, `url`, `perform-action` and `none`, written as in Home Assistant.

```yaml
tap_action:
  action: navigate
  navigation_path: /lovelace/garden
```

### Hold {#mower-hold-action}

Option: `hold_action`. The default is `none`. The actions are the same as for the tap.

### Look {#mower-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
