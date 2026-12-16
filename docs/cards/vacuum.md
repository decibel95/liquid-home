# Vacuum card {#vacuum}

Glass card for one vacuum: start, pause, return to dock and fan speed. Type: `custom:liquid-home-vacuum-card`. In the card picker it is called "Liquid Home vacuum card".

<img class="light-only" src="/media/vacuum-light.png" alt="Two vacuum cards in light glass, one cleaning and one docked, at the default size with pause, return and fan speed controls and at the compact size" loading="lazy">
<img class="dark-only" src="/media/vacuum-dark.png" alt="Two vacuum cards in dark glass, one cleaning and one docked, at the default size with pause, return and fan speed controls and at the compact size" loading="lazy">

The card is a tile. The glyph shows the state, the second line shows the state word and the battery, the buttons start or pause, send the vacuum back to its dock and open the list of fan speeds. Tap the name to open the more-info dialog.

```yaml
type: custom:liquid-home-vacuum-card
entity: vacuum.example
```

A compact tile with every option written out:

```yaml
type: custom:liquid-home-vacuum-card
entity: vacuum.example
name: Robo
size: compact
dock: true
fan: true
battery: true
battery_entity: sensor.example_battery
fan_labels:
  quiet: Night
  max_plus: Full blast
look:
  glass: theme
  blur: 30
  motion: rich
tap_action:
  action: more-info
hold_action:
  action: none
```

## Options {#vacuum-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | The vacuum entity |
| `name` | entity name | Name shown on the card |
| `size` | `default` | `default` is a 120 px tile with a row of buttons. `compact` is one 56 px row where the glyph is the Start or Pause button |
| `dock` | `true` | The Return to dock button of the default size. It is dimmed and disabled while the vacuum is docked or returning |
| `fan` | `true` | The fan speed chip of the default size. It shows only when the vacuum has the fan speed feature and lists fan speeds |
| `fan_labels` | | Names for fan speeds: the value from the vacuum's fan speed list on the left, the label shown on the right. See [Fan speed labels](#vacuum-fan-labels) |
| `battery` | `true` | Show "battery 80%" after the state word (compact: "80%"). Nothing is shown when no battery level is found |
| `battery_entity` | | The sensor to read the battery from. Empty uses the sensor with the battery device class on the vacuum's device |
| `tap_action` | `more-info` | What a tap on the name does. See [Tap](#vacuum-tap-action) |
| `hold_action` | `none` | What holding the name does. See [Hold](#vacuum-hold-action) |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

## Editor groups {#vacuum-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#vacuum-entity}

Pick the vacuum entity. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

### Controls {#vacuum-controls}

Size, the buttons, the fan speed labels and the battery. Options: `size`, `dock`, `fan`, `fan_labels`, `battery`, `battery_entity`.

Start needs the START feature of the entity; without it there is no Start button. The card only shows what the vacuum can do, whatever the options say. The first button is Start in every state except cleaning. While cleaning it is Pause when the vacuum supports pausing, otherwise Stop (for a vacuum that has the stop feature but not the pause feature). There is no option that forces Stop. A vacuum without the start feature has no Start button. Return to dock needs the return to base feature. The fan speed chip needs the fan speed feature and a `fan_speed_list`.

| State | Glyph | Second line |
|-------|-------|-------------|
| Cleaning, returning | Neutral tint | State word, and the battery while cleaning |
| Docked, idle, paused | Plain | State word and battery |
| Error | Alert tint | The word Error in the warning text colour, no battery |
| Unavailable | The whole card is dimmed and every button is disabled | The unavailable word |

The services are `vacuum.start`, `vacuum.pause`, `vacuum.stop`, `vacuum.return_to_base` and `vacuum.set_fan_speed` (the speed is sent as the vacuum lists it). A call that Home Assistant refuses shows Home Assistant's notification "Command failed".

**Battery.** A vacuum has no battery attribute, so the card looks for a sensor. With `battery_entity` it reads that sensor. Without it, it takes the sensor with the battery device class that belongs to the same device as the vacuum. When none is found, or its state is not a number, the card shows no battery. Set `battery: false` to hide it.

### Fan speed labels {#vacuum-fan-labels}

A vacuum reports its fan speeds as plain values such as `max_plus` or `Turbo`. The card shows them as words: underscores and hyphens become spaces and the first letter is a capital (`extra_quiet` is shown as Extra quiet). Common values are translated into the six languages of the card, whatever the capitals: quiet, silent, standard, balanced, medium, turbo, max, max_plus, strong, gentle, auto, off, low, high and mop. This holds on the chip, in the list and in the accessible names. The vacuum still receives the original value. To pick your own words, write `fan_labels`: the value from the vacuum's fan speed list, then the label. A label wins over the translation, and a value without a label keeps its translated or prettified name.

```yaml
type: custom:liquid-home-vacuum-card
entity: vacuum.example
fan_labels:
  quiet: Night
  max_plus: Full blast
```

The Controls tab lists the fan speeds of the vacuum with one text field each. The field shows the default label as its placeholder; an empty field removes the label, and the option is not written when no label is left.

### Actions {#vacuum-actions}

What a tap and a hold on the name do. Options: `tap_action`, `hold_action`. The buttons of the card keep their own function.

### Tap {#vacuum-tap-action}

Option: `tap_action`. The default is `more-info`, which opens the more-info dialog of the vacuum. The other actions are `navigate`, `url`, `perform-action` and `none`, written as in Home Assistant.

```yaml
tap_action:
  action: navigate
  navigation_path: /lovelace/garden
```

### Hold {#vacuum-hold-action}

Option: `hold_action`. The default is `none`. The actions are the same as for the tap.

### Look {#vacuum-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
