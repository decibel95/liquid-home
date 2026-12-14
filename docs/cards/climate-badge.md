# Climate badge {#climate-badge}

A glass pill with the status icon, the name and one value. Type: `custom:liquid-climate-badge`. In the card picker it is called "Liquid Climate badge". Works as a view badge (Edit dashboard, Badges) and as a card in a grid.

<img class="light-only" src="/media/climate-badge-light.png" alt="The badge card in light glass" loading="lazy">
<img class="dark-only" src="/media/climate-badge-dark.png" alt="The badge card in dark glass" loading="lazy">

<LiveCard type="badge" />

The demo runs on fake data. Changes stay in your browser.

```yaml
badges:
  - type: custom:liquid-climate-badge
    entity: climate.living_room
    pause_entity: binary_sensor.living_room_window
```

## The value {#climate-badge-value}

The value is the first that applies. Unavailable wins over a low battery:

| Value | When | Colour |
|-------|------|--------|
| Error | A health problem flag is on (error codes are only detail, as on the dial) | red |
| Paused | `pause_entity` is `on`, or without `pause_entity` the window contact of the device is open | amber |
| `--` | The entity is unavailable, unknown or missing | grey |
| Battery low | The battery is under 20 percent or its low flag is on. It ranks below Paused and replaces the room temperature | amber |
| Off | The unit is off | grey |
| `21.0°` | Otherwise: the room temperature (`temperature_sensor` wins) | mode colour |
| `45%` | A humidifier: its current humidity. A water heater shows its tank temperature. Without a reading, the mode (`Eco`) | domain colour |

On light glass the amber, red and fan colours are drawn darker so they stay readable.

## Options {#climate-badge-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | required | Climate, water heater or humidifier entity |
| `name` | entity name | Name on the badge |
| `temperature_sensor` | | Room temperature shown instead of the entity's own reading |
| `pause_entity` | | Entity that shows the badge as Paused while `on`, for example a window contact. Wins over `sensors.window` |
| `icon_only` | `false` | Round icon badge |
| `tap_action` | `more-info` | `more-info`, `sheet` (dial) or `none` |
| `show_history` | `true` | History button in the dial sheet. `false` hides it |
| `sensors.health` | `auto` | As on the dial: `auto`, `false` or entity ids |
| `sensors.window` | `auto` | `auto`, `false` or an entity id. The device's window contact pauses the badge when `pause_entity` is not set |
| `sensors.battery` | `auto` | `auto`, `false` or an entity id. A low battery shows as Battery low |
| `sensors.humidity`, `sensors.outdoor`, `sensors.energy`, `sensors.cloud_limit`, `sensors.valve` | `auto` | As on the dial: `auto`, `false`, an entity id or (energy) a list. Used by the dial sheet |
| `controls` | | `modes`, `fan`, `swing`, `swing_horizontal` and `presets` of the dial sheet, as on the dial |
| `status_entities` | | Status rows of the dial sheet, as on the dial |
| `write_delay` | `1.5` | Seconds the dial sheet waits before sending a change. `0` sends at once |
| `write_hold` | `10` | Seconds the dial sheet shows a sent value while the device has not reported it |
| `look` | | `glass`, `blur` and `motion`. `motion: minimal` stops the dot pulsing |
| `config_version` | `1` | Written by the editor |

```yaml
type: custom:liquid-climate-badge
entity: climate.bedroom
icon_only: true
tap_action: sheet
```

## Editor groups {#climate-badge-editor}

### Entity {#climate-badge-entity}

Pick the climate, water heater or humidifier entity. Option: `entity`.

### Name {#climate-badge-name}

Empty uses the entity name. Option: `name`.

### Room temperature sensor {#climate-badge-room-sensor}

A temperature sensor shown instead of the unit's own reading. Option: `temperature_sensor`.

### Pause entity {#climate-badge-pause}

While this entity is `on`, the badge shows Paused. Use a window contact, for example. Radiator valves with their own window detection (Zigbee2MQTT `window_open`) need no pause entity, the badge uses that contact by itself, see [Radiator valves](/climate-sensors#climate-sensors-valves). The editor lists `binary_sensor`, `input_boolean` and `switch` entities. Option: `pause_entity`.

<LiveCard type="badge" :config="{ entity: 'climate.living_room', pause_entity: 'input_boolean.window' }" />

In the demo, the pause entity is the helper `input_boolean.window`.

### Icon only {#climate-badge-icon-only}

`icon_only: true` shows a round badge with just the icon. It gets a pulsing dot for Error and Paused only. Screen readers always hear "Name: value".

<LiveCard type="badge" :config="{ entity: 'climate.living_room', icon_only: true }" />

### Tap action {#climate-badge-tap-action}

Choices: More info (`more-info`, the default), Open dial (`sheet`), Nothing (`none`). Option: `tap_action`.

### History button {#climate-badge-history}

A button next to the power button of the dial in the sheet opens Home Assistant's history page for the entity. The sheet closes first. On by default. Option: `show_history`.

The switch only has effect when Tap action is Open dial (`tap_action: sheet`). With the default, More info, there is no dial and no button.

### Sensors {#climate-badge-sensors}

The sensors found on the device, as in the dial editor, with health, window and battery first. The badge itself reads those three; the others go to the dial sheet. Energy and unit health take a list of sensors, see [Energy and health lists](/cards/climate-dial#climate-dial-sensor-lists). Change sets an entity and a name, the switch hides a sensor. Options: `sensors.*`. See [Sensors](/climate-sensors).

### Controls {#climate-badge-controls}

Modes on the dial sheet and the fan, swing and preset switches. They only matter when Tap action is Open dial. Option: `controls`.

### Status rows {#climate-badge-status-rows}

Extra entities shown as rows in the dial sheet. Option: `status_entities`.

### Write delay {#climate-badge-write-delay}

Seconds the dial sheet waits after a change before it sends. Pick a preset or type any value from 0 to 10, see [Other values](/cards/climate-dial#climate-dial-custom-seconds). Option: `write_delay`.

### Show sent value for {#climate-badge-write-hold}

Seconds a sent value stays on the dial sheet while a slow device has not reported it back. Pick a preset or type any value from 0 to 3600, see [Other values](/cards/climate-dial#climate-dial-custom-seconds). Option: `write_hold`.

### Look {#climate-badge-look}

Glass, mode tint, blur and motion. Options: `look.glass`, `look.tint`, `look.blur`, `look.motion`. Mode tint has no effect on this card, it is passed to the dial sheet. See [Theming](/theming).

## Size and theme {#climate-badge-size}

The badge has HA's own badge size and type: 36px high, 18px icon, a 10px name over a 12px value. It reads HA's theme variables, so a theme or font scale changes it the same way as the built-in badges: `--ha-badge-size`, `--ha-badge-border-radius`, `--ha-badge-icon-size`, `--ha-badge-font-size`, `--ha-font-size-xs`, `--ha-font-size-s`, `--ha-font-weight-medium`, `--ha-line-height-condensed` and `--ha-space-2`.
