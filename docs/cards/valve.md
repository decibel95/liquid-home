# Valve card {#valve}

Glass card for one valve: the state, a Close and Open pair, and a position slider for valves that report a position. Type: `custom:liquid-home-valve-card`. In the card picker it is called "Liquid Home valve card".

<img class="light-only" src="/media/valve-light.png" alt="Three valve cards in light glass: a valve open at 70 percent with a position slider, a closed valve with Close and Open buttons, and a compact gas valve" loading="lazy">
<img class="dark-only" src="/media/valve-dark.png" alt="Three valve cards in dark glass: a valve open at 70 percent with a position slider, a closed valve with Close and Open buttons, and a compact gas valve" loading="lazy">

```yaml
type: custom:liquid-home-valve-card
entity: valve.back_garden
```

A fuller example, a gas valve as one compact row:

```yaml
type: custom:liquid-home-valve-card
entity: valve.gas_main
name: Gas main
size: compact
icon: gauge
```

## Behavior {#valve-behavior}

- The slot shows a drop, or a gauge for a gas valve (`device_class: gas`). It is tinted in the neutral tint while the valve is open, opening or closing, and plain while it is closed. It is dimmed while the valve is unavailable. The state word follows Home Assistant's wording and language. The card never uses a warning colour.
- Tapping the name opens the Home Assistant more-info dialog of the valve, or runs `tap_action`. Holding the name runs `hold_action`. See [Actions](#valve-actions).
- The default size has a second row. A valve without a position shows two chips, Close and Open. Only Open is tinted, and only while the valve is open. Both chips are toggle buttons (`aria-pressed`). A chip is disabled when the valve lacks that feature, and pressing Open on an open valve (or Close on a closed one) sends nothing.
- A valve that can be set to a position and reports it shows a slider instead. The state line reads `Open, 40%` while it is open, opening or closing, and `Closed` at 0. Dragging the slider sends one `valve.set_valve_position` when you let go. The slider keeps the position you set until Home Assistant reports it, for at most 10 seconds.
- While a valve with the slider is opening or closing, a round Stop button appears at the end of the row (only for valves with the STOP feature, and only with the `stop` option on).
- The compact size is one row. The slot is the button: it closes an open or opening valve and opens a closed or closing one.
- A call that fails shows "Command failed" in the state line for a few seconds. The text of the error is never shown.

| Action | Service |
|--------|---------|
| Open | `valve.open_valve` |
| Close | `valve.close_valve` |
| Slider | `valve.set_valve_position` with `position` (0 to 100) |
| Stop | `valve.stop_valve` |

## Options {#valve-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | The valve entity |
| `name` | entity name | Name shown on the card |
| `size` | `default` | `default` has the second row with the controls; `compact` is one row and the slot opens and closes the valve |
| `controls` | `auto` | `auto`: the slider when the valve supports a position and reports it, else Close and Open. `pair`: always Close and Open. `position`: the slider whenever the valve supports a position, even when it does not report one (the fill then follows the state: full when open, empty otherwise) |
| `stop` | `true` | Show the Stop button while the valve moves (slider only, valves with the STOP feature) |
| `icon` | | `drop` or `gauge`. Without it a gas valve shows a gauge and every other valve a drop |
| `tap_action` | `more-info` | What a tap on the name does. See [Tap](#valve-tap-action) |
| `hold_action` | `none` | What holding the name does. See [Hold](#valve-hold-action) |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

In a sections view the default size is 12 columns wide and 2 rows high (not narrower than 6 columns); the compact size is 6 columns and 1 row (not narrower than 4).

## Editor groups {#valve-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#valve-entity}

Pick the valve entity. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

### Controls {#valve-controls}

Size (`size`), Controls (`controls`: Automatic, Close / Open, Position), the Stop while moving switch (`stop`, disabled for a valve without the STOP feature) and Icon (`icon`: Automatic, Drop, Gauge).

### Actions {#valve-actions}

What a tap and a hold on the name do. Options: `tap_action`, `hold_action`. The buttons, the chips and the slider keep their own function.

### Tap {#valve-tap-action}

Option: `tap_action`. The default is `more-info`, which opens the more-info dialog of the valve. The other actions are `navigate`, `url`, `perform-action` and `none`, written as in Home Assistant.

```yaml
tap_action:
  action: navigate
  navigation_path: /lovelace/garden
```

### Hold {#valve-hold-action}

Option: `hold_action`. The default is `none`. The actions are the same as for the tap.

### Look {#valve-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
