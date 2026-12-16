# Climate tile {#climate-tile}

A compact glass row: power button, name and status, target steppers. Type: `custom:liquid-climate-tile`. In the card picker it is called "Liquid Climate tile". The [Liquid Home tile](/cards/tile) opens climate entities as well.

<img class="light-only" src="/media/climate-tile-light.png" alt="The tile card in light glass" loading="lazy">
<img class="dark-only" src="/media/climate-tile-dark.png" alt="The tile card in dark glass" loading="lazy">

<LiveCard type="tile" />

The demo runs on fake data. Changes stay in your browser.

```yaml
type: custom:liquid-climate-tile
entity: climate.living_room
```

## Behavior {#climate-tile-behavior}

- The power button turns the unit off, and back on to the last mode it was seen in during this browser session. With nothing seen yet it picks heat, cool, heat_cool, auto, fan_only or dry, the first one the entity supports. It is tinted with the mode colour while on, and the flame flickers only while the unit is actually heating.
- The status line uses `hvac_action` when the entity reports one (Heating, Idle) and the mode otherwise, followed by the room temperature, for example `Heating, 17.3° inside`.
- The steppers move the target by `target_temp_step` within `min_temp` and `max_temp`. They are disabled while off, unavailable or in a mode without a setpoint. Presses are collected for `write_delay` seconds and sent as one call, the same as the dial.
- A dual setpoint shows the range, for example 19.0 to 24.0°, without steppers. Tapping it opens the sheet.
- The status line also follows `hvac_action` for radiator valves, so a valve at its target reads `Idle, 19.4° inside`. A low battery replaces it with `Battery low, 12%` in the warning colour, see [Radiator valves](/climate-sensors#climate-sensors-valves).
- When a health problem flag is on, the power button turns red with an alert icon and the status line reads `Error`, plus the error code when there is one. Screen readers hear it through a live region.
- `unavailable` and `unknown` both show `Unavailable` with every control disabled.
- A water heater steps its temperature in its own step and names its operation mode (`Eco`). A humidifier steps the target humidity in %, reads its `action` and its current humidity (`Humidifying, 45% now`). Power works as on the dial.

<LiveCard type="tile" :config="{ entity: 'climate.studio' }" />

<LiveCard type="tile" :config="{ entity: 'humidifier.humidifier' }" />

## Options {#climate-tile-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | required | Climate, water heater or humidifier entity |
| `name` | entity name | Name on the tile |
| `temperature_sensor` | | Room temperature shown instead of the entity's own reading |
| `tap_action` | `sheet` | Tap on the name: `sheet` (dial), `more-info` or `none` |
| `write_delay` | `1.5` | Seconds to collect presses before sending, `0` sends immediately. Use `0` or `1` for local devices |
| `write_hold` | `10` | Seconds a sent value stays on screen while the device has not reported it back |
| `show_history` | `true` | History button in the dial sheet. `false` hides it |
| `show_fan_modes` | `false` | A second row of fan mode buttons, for a climate entity that offers fan modes. The tile grows from 96 to 120 high. See [Fan modes](#climate-tile-show-fan-modes) |
| `fan_labels` | `auto` | Labels of that row: `auto` (full, then short, then one chip) or `full` (full, then one chip) |
| `sensors.battery` | `auto` | `auto`, `false` or an entity id. A low battery shows on the status line |
| `sensors.health` | `auto` | As on the dial: `auto`, `false` or entity ids. Decides the error state of the power button and status line |
| `look` | | `glass`, `blur` and `motion` as for the dial. `motion: minimal` stops the flame. `look.tint` has no effect on the tile, it is passed to the dial sheet |
| `config_version` | `1` | Written by the editor |

Every dial option can sit in the tile config too and is passed to the dial it opens. The tile itself only reads `sensors` (for the error state, see `sensors.health`). `controls` (including `controls.modes`) and `status_entities` do not change the tile, the power button always picks from the modes the entity supports. `look.tint` has no effect on the tile.

```yaml
type: custom:liquid-climate-tile
entity: climate.bedroom
name: Bedroom
temperature_sensor: sensor.bedroom_temperature
tap_action: sheet
controls:
  modes: [off, heat, cool]
```

## Editor groups {#climate-tile-editor}

### Entity {#climate-tile-entity}

Pick the climate, water heater or humidifier entity. Option: `entity`.

### Name {#climate-tile-name}

Empty uses the entity name. Option: `name`.

### Room temperature sensor {#climate-tile-room-sensor}

A temperature sensor shown instead of the unit's own reading. Option: `temperature_sensor`.

### Tap on the name {#climate-tile-tap-action}

Choices: Open dial (`sheet`), More info (`more-info`), Nothing (`none`). Option: `tap_action`.

Tapping the name with `sheet` opens the dial in a sheet, a modal dialog above the dashboard. Escape, the close button or a click outside closes it. The tile, the dial in its sheet and any other Liquid Climate card on the same entity share one write queue, so their changes go out together.

<img src="/media/climate-sheet-open.webp" alt="Tapping the tile name opens the dial as a sheet" loading="lazy">

### History button {#climate-tile-history}

A button next to the power button of the dial in the sheet opens Home Assistant's history page for the entity. The sheet closes first. On by default. Option: `show_history`.

The switch only has effect when Tap on the name is Open dial (`tap_action: sheet`, the default).

### Fan modes {#climate-tile-show-fan-modes}

A second row under the tile with one button per fan mode, for a climate entity that supports fan modes and has at least two of them. The tile grows from 96 to 120 high to hold it. Off by default: switch on Fan modes in the editor, or set `show_fan_modes: true`. Without it, or for an entity without fan modes, the tile is as before.

<img class="light-only" src="/media/climate-fan-modes-light.png" alt="The climate cluster and two climate tiles in light glass with the fan mode row on: the Living Room selected with its fan mode 2 pressed" loading="lazy">
<img class="dark-only" src="/media/climate-fan-modes-dark.png" alt="The climate cluster and two climate tiles in dark glass with the fan mode row on: the Living Room selected with its fan mode 2 pressed" loading="lazy">

- The current fan mode takes the neutral tint, never the colour of the hvac mode.
- While the hvac mode is off the row stays, dimmed and disabled, with nothing pressed.
- With the row on, the status line names the fan mode instead of the room temperature while the unit is on: `Cooling, fan low`.
- A press goes through the same write queue as the other controls and calls `climate.set_fan_mode`.
- Names come from Home Assistant's translation of the fan mode, then from ours.
- With `fan_labels: auto` (the default) the row shows the full names with a fan glyph in front. When they do not fit, it shortens the names (numbers stay, words become their first letter) and drops the glyph. When even that does not fit, as on a narrow tile, one chip shows the current mode and opens a menu. `fan_labels: full` never shortens: full names, then the chip.

Options: `show_fan_modes`, `fan_labels`.

### Sensors {#climate-tile-sensors}

Shows what was found for humidity, outdoor temperature, energy today, cloud call limit and unit health, and battery and valve position when the device has them. **Change** picks another entity and sets a display name, the switch hides a role. Energy today and unit health take a list of sensors, see [Energy and health lists](/cards/climate-dial#climate-dial-sensor-lists). The window contact is for the badge and the cluster. Option: `sensors`, see [Sensors](/climate-sensors).

### Controls {#climate-tile-controls}

Modes (`controls.modes`) and the Fan ring, Vertical swing, Horizontal swing and Presets switches (`controls.fan`, `controls.swing`, `controls.swing_horizontal`, `controls.presets`). They apply to the dial the tile opens. The power button of the tile always picks from the modes the entity supports. Modes and switches show for climate entities only.

### Status rows {#climate-tile-status-rows}

Rows under the dial in the sheet, each with an entity, a name and an icon. Option: `status_entities`, see [Status rows](/climate-status-rows).

### Write delay {#climate-tile-write-delay}

Seconds to collect presses before sending. Choices: Instant (`0`), 1 s, 1.5 s, 3 s, or type any value from 0 to 10, see [Other values](/cards/climate-dial#climate-dial-custom-seconds). Option: `write_delay`.

### Show sent value for {#climate-tile-write-hold}

Seconds a sent value stays on screen while the entity has not reported it back, for slow battery devices. Choices: 10 s, 30 s, 60 s, or type any value from 0 to 3600, see [Other values](/cards/climate-dial#climate-dial-custom-seconds). Option: `write_hold`; `0` means no hold.

### Look {#climate-tile-look}

Glass, mode tint, blur and motion. Options: `look.glass`, `look.tint`, `look.blur`, `look.motion`. Mode tint has no effect on this card, it is passed to the dial sheet. See [Theming](/theming).

Sensors, controls and status rows set in the tile config apply to the dial it opens too.
