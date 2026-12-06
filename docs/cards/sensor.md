# Sensor card {#sensor}

A glass card for one sensor or binary sensor: its value, a line of its recent history and colours for thresholds. Type: `custom:liquid-home-sensor-card`. In the card picker it is called "Liquid Home sensor card".

<img class="light-only" src="/media/sensor-light.png" alt="The sensor card in light glass: a temperature in the warn colour with its line, and a wet floor sensor" loading="lazy">
<img class="dark-only" src="/media/sensor-dark.png" alt="The sensor card in dark glass: a temperature in the warn colour with its line, and a wet floor sensor" loading="lazy">

```yaml
type: custom:liquid-home-sensor-card
entity: sensor.living_room_temperature
```

## Behavior {#sensor-behavior}

### Value and formatting {#sensor-value}

- The value and its unit are what Home Assistant shows for the sensor: its unit, its display precision and your language. The card never rounds on its own. The value text is always the normal text colour, never a colour of a band.
- A number that is too wide for the card steps down in size. A long text, such as a message from a washing machine, wraps to two lines and ends with an ellipsis.
- Sensors that are not numbers show their text. An enum sensor shows the translated option, or the option itself when Home Assistant has no translation. A timestamp sensor shows the local time in the zone of Home Assistant, with the day word (`Today`, `Tomorrow`, `Yesterday`, else the date) under it.
- Under the name the card says when the value last changed: `Updated 14:02` for a sensor, `Since 14:02` for a binary sensor, with the date added when it was not today.
- An unavailable or unknown sensor shows `--`, dimmed, with the word of Home Assistant under the name. It has no colour band.
- The History button in the header opens the history of Home Assistant for the sensor. It is hidden when the card sits in a sheet, where the sheet has its own.

### Line and window {#sensor-sparkline}

- A numeric sensor draws a line of its last `hours_to_show` hours (default 24) under the value. A sensor is numeric when it has a unit, a state class or a numeric device class. Text, enum, timestamp and binary sensors draw no line.
- Up to 48 hours the line comes from the history that Home Assistant keeps. Above 48 hours it comes from long-term statistics, which only sensors with a state class (`measurement`, `total` or `total_increasing`) have. A sensor without them shows at most 48 hours, see [Troubleshooting](/troubleshooting#troubleshooting-sparkline).
- A gap in the data is a gap in the line. A sensor that is unknown now keeps the line of the hours before it became unknown.
- The line colour is the neutral of the card. It never takes a threshold colour.

### Scrub {#sensor-scrub}

<img src="/media/sensor-scrub.webp" alt="The pointer moves over the line of the sensor card; the value and the time under the name follow it, then the card shows the live value again" loading="lazy">

Move the pointer over the line, or press and drag on a touch screen, to read a past value. A dot follows the pointer, the big value becomes the value at that moment and the line under the name reads the time with the lowest and highest value of the window, for example `14:05, min 14.0, max 17.9`. Leave the line to see the live value again.

With the keyboard, focus the line and use Left and Right to step through time, Home and End to jump to the oldest and the newest, and Escape to return to live. The value is announced as you step. On a window above 48 hours the scrub snaps to the hour and shows the mean of that hour.

### Thresholds and battery bands {#sensor-thresholds}

The icon in the header takes a colour from a band:

| Band | When |
|------|------|
| neutral | the normal reading |
| `cool`, `warn`, `alert` | a `thresholds` rule matched, or a battery default (below) |

- `thresholds` is a list of rules, each `below` or `above` a number plus a `colour`. The numbers are in the unit the card shows. A rule matches at or below (`below`) or at or above (`above`) the number the card shows, so rounding by display precision applies. The first rule that matches wins, no match is the neutral.
- `colour` is spelled the British way in every Liquid option. The values are `cool`, `warn` and `alert`.
- A battery sensor (device class `battery`) without `thresholds` uses defaults: at or below 30 it is `warn`, at or below 10 it is `alert`.
- A rule that is not valid is dropped and a warning is written to the browser console. It never breaks the card.
- A band does not move the value or the line, only the colour of the icon, and the tint of the tile and badge. See [Theming](/theming#theming-bands).

```yaml
type: custom:liquid-home-sensor-card
entity: sensor.living_room_temperature
thresholds:
  - { below: 19, colour: cool }
  - { above: 22, colour: warn }
```

### Binary sensors {#sensor-binary}

A binary sensor shows the state word of Home Assistant (`Detected`, `Clear`, `Open`, `Closed`, `Wet`, `Dry`) and draws no line. The icon takes the class of the sensor. When it is on, a class that signals danger (battery, carbon monoxide, gas, glass break, heat, lock, moisture, problem, safety, smoke, sound, tamper) colours the icon `alert`, any other class uses the neutral. When it is off the icon is plain. `thresholds` and `hours_to_show` do not apply.

## Options {#sensor-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | required | A `sensor` or `binary_sensor` entity |
| `name` | entity name | Name shown on the card |
| `hours_to_show` | `24` | Hours of history, 1 to 168. Above 48 needs long-term statistics |
| `thresholds` | | Rules for the colour of the icon, first match wins. Each rule is `below` or `above` plus `colour` (`cool`, `warn` or `alert`) |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

## Editor groups {#sensor-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#sensor-entity}

Pick the sensor or binary sensor. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

For a sensor, the editor also shows Hours to show (option `hours_to_show`, empty is 24, a number outside 1 to 168 is set to the nearest edge) and the list of Thresholds. Add a rule with When (Below or Above), a value and a Colour (Cool, Warn or Alert). Option: `thresholds`. A binary sensor has neither.

### Look {#sensor-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
