# Tile {#tile}

A glass row for one light, cover, fan, media player, sensor, binary sensor, switch, helper, script, scene, button, lock, alarm panel, number or select: an icon button, name and status, and a slider, steppers or a small line of history. It comes in two sizes, `compact` (one grid row) and `default` (two rows). A sensor tile shows its value and a small line. Type: `custom:liquid-home-tile`. In the card picker it is called "Liquid Home tile".

<img class="light-only" src="/media/tile-compact-light.png" alt="Compact tiles in light glass: sliders, a switch, a script, a scene, locks, alarm panels and a sensor" loading="lazy">
<img class="dark-only" src="/media/tile-compact-dark.png" alt="Compact tiles in dark glass: sliders, a switch, a script, a scene, locks, alarm panels and a sensor" loading="lazy">

The tiles above are `size: compact`.

A climate, water heater or humidifier entity works on a tile too: it opens the [climate dial](/cards/climate-dial) in the sheet. The [climate tile](/cards/climate-tile) is the tile made for these entities, with power and target steppers. On a climate tile the icon is not a button, so `icon_tap_action`, `icon_hold_action` and `icon_double_tap_action` do nothing. A tap on the body opens the dial.

<img class="light-only" src="/media/tile-light.png" alt="The tile in light glass" loading="lazy">
<img class="dark-only" src="/media/tile-dark.png" alt="The tile in dark glass" loading="lazy">

```yaml
type: custom:liquid-home-tile
entity: light.ceiling_lights
```

A number and a select tile, at the default size (left) and `compact` (right):

<img class="light-only" src="/media/tile-number-select-light.png" alt="Number and select tiles in light glass: steps, a slider and a choice chip at the default size, and the compact rows" loading="lazy">
<img class="dark-only" src="/media/tile-number-select-dark.png" alt="Number and select tiles in dark glass: steps, a slider and a choice chip at the default size, and the compact rows" loading="lazy">

The same tile works for a cover, a fan, a media player or a sensor, only the `entity` changes:

```yaml
type: custom:liquid-home-tile
entity: cover.living_room_window
```

## Behavior {#tile-behavior}

### Lights {#tile-lights}

- The icon button turns the light on or off. While on it is tinted with the light's colour.
- The status line reads `On`, `On, 2631 K` for a light in colour temperature, `Off`, `Unavailable`, or `2 of 3 on` for a light group.
- The steppers lower and raise the brightness by 10 % per press, between 1 % and 100 %. They go through the same 300 ms throttle as the light card, see [How changes are sent](/cards/light#light-writes). A light that only switches on and off has no steppers.

### Covers {#tile-covers}

- The icon button toggles the cover: it opens a closed cover and closes an open one. It does this only for a cover that supports both Open and Close. A tilt-only cover toggles its tilt instead (when it supports Open tilt and Close tilt).
- While the cover moves, the icon button stops it. If the cover has no way to toggle, or no Stop, the icon is the Stop button: it is enabled while the cover moves and the cover supports Stop, and disabled otherwise. It never turns into something else, so nothing appears or disappears on the tile.
- The tile has no separate Stop button. Stop is always the icon. The [cover card](/cards/cover) and the [room card](/cards/room) have their own Stop.
- The steppers read Close 10 % and Open 10 % (Close tilt 10 % and Open tilt 10 % on a tilt-only cover). Each tap moves 10 % from where the cover is going, and the taps are collected: one call goes out 500 ms after the last tap. A cover that only toggles (no position), and a tilt-only cover that cannot set its tilt position, has no steppers. See [How changes are sent](/cards/cover#cover-writes).
- The status line reads `Open`, `Closed`, `Opening`, `Closing` or `Unavailable`, with the tilt added when the cover reports one, for example `Open, tilt 50%`.
- The icon is a blinds icon, or a door icon for doors, garage doors and gates. It is tinted while the cover is open or moving, and plain while closed.

### Fans {#tile-fans}

- The icon button turns the fan on or off. A fan that supports neither turning on nor off has an icon that is not a button.
- The steppers read Slower and Faster and move one speed step, see [Speed steps](/cards/fan#fan-steps). Slower is disabled at the lowest step and while a preset is active, Faster at full speed, and Slower and Faster are disabled while the fan is off. A fan without speeds (on/off or presets only) has no steppers. Taps go through the same 300 ms throttle as the fan card.
- The status line reads `On`, `On, oscillating`, `On, reverse`, `On, oscillating, reverse`, the preset name, `Off` or `Unavailable`.
- The icon is a fan icon, tinted while the fan is on.

### Media players {#tile-media}

- While the player is off, in standby or unknown, the icon is a Power button (`Switch Kitchen`) that turns the player on when it supports turning on, and a disabled Power button when it does not. Otherwise the icon plays or pauses: it sends `media_play` or `media_pause` according to the state, and the label follows the action (`Play, Kitchen` or `Pause, Kitchen`). A player with Play and Pause missing but with turning on and off gets the Power button as its icon, and a player with neither has a disabled icon. The icon is also disabled while the player buffers.
- The steppers lower and raise the volume by 5 % per press, between 0 and 100, and show the volume in percent. Taps are collected as on the light tile, see [How the volume is sent](/cards/media#media-writes). A player that only has volume steps sends one `volume_down` or `volume_up` per tap and shows no percentage. A muted player shows its volume dimmed, and the steppers stay enabled. A player without volume control, and a player that is off or in standby, has no steppers.
- The status line reads `Artist, Title` (`Series, Title` for a TV show, the title alone when there is no second line) while playing, otherwise `Playing`, `Paused`, `Buffering`, `Idle`, `Standby`, `Off`, `On`, `Unavailable` or `Unknown`.
- The icon is a speaker, tinted while the player plays or buffers, or while an on/off-only player is on. While it plays, pauses or buffers and has a cover, the cover is drawn blurred behind the tile, see [Artwork](/cards/media#media-artwork). An unavailable player is dimmed.

### Sensors and binary sensors {#tile-sensors}

- The icon is the class icon of the sensor. It is not a button. It is tinted with the colour of its band (see [Sensor card](/cards/sensor#sensor-thresholds)): the neutral for a normal reading, `cool`, `warn` or `alert` for a threshold or a low battery. A binary sensor that is on in a danger class is tinted `alert`, one in another class the neutral, and one that is off is plain.
- The status line is the value as Home Assistant shows it, for example `14.0 °C`, `Detected` or `Unavailable`. The value is never coloured.
- A numeric sensor draws a small line of its last `hours_to_show` hours (default 24), see [Show sparkline](#tile-show-sparkline). A scrub is only on the [sensor card](/cards/sensor#sensor-scrub). Other sensors draw nothing there.
- A tap on the name opens the [sensor card](/cards/sensor) as a sheet. `thresholds` and `hours_to_show` on the tile are passed on to it. The first rule that matches wins, and no match is the neutral: put the strictest rule first, for example `above: 1200` before `above: 800`. The sensor card has no write hold.

### Switches, helpers, scripts, scenes and buttons {#tile-toggles}

- Domains: `switch`, `input_boolean`, `automation`, `script`, `scene`, `button` and `input_button`. They are compact by default.
- The icon is a power icon for a switch, input boolean, automation and button, and a play icon for a script and a scene. Its tap does the obvious thing: a switch, input boolean and automation toggle, a button presses, a scene activates, a script runs (and stops while it runs).
- The status line is the state as Home Assistant words it, for example `On` or `Off`. A button, input button and scene show when they were last used, for example `3 minutes ago`, and `Unknown` before the first press.
- The icon is tinted while the entity is on, plain while off and grey while unavailable. The tap on the name opens the more-info dialog: these domains have no card of their own.

### Numbers {#tile-numbers}

- Domains: `number` and `input_number`. They are `default` by default. The icon is a gauge, or the icon of the device class, for example a thermometer for a temperature.
- The row below shows the steps (minus, the value with its unit and plus). The value uses the decimals of the step and the unit of the entity. Five quick taps are one write, sent 500 ms after the last tap. `controls: slider` (Row control: Slider) draws a slider and `controls: none` nothing. A range of more than 10,000 steps keeps the steps.
- A `compact` tile shows the steps from 300 px wide and the value on the right from 250 px. The tap on the name opens the more-info dialog; the icon has no action of its own: a tap on the icon does what a tap on the name does.
- Below 250 px the unit moves into the state line and the readout shows the number alone.

<img class="light-only" src="/media/tile-number-light.png" alt="Number tiles in light glass: steps, a slider and steps at the default size, and compact tiles with steps, a thin bar and an unavailable number" loading="lazy">
<img class="dark-only" src="/media/tile-number-dark.png" alt="Number tiles in dark glass: steps, a slider and steps at the default size, and compact tiles with steps, a thin bar and an unavailable number" loading="lazy">

```yaml
type: custom:liquid-home-tile
entity: input_number.comfort_temperature
controls: slider
```

GUI: Display tab, Row control. A range of more than 10,000 steps hides the slider in the editor.

### Selects {#tile-selects}

- Domains: `select` and `input_select`. They are `default` by default. The option is shown as Home Assistant words it.
- A `default` tile has a chip below the name with the chosen option. A tap on the chip, or on the name of a compact tile, opens the list of options as a popover. Pick one to send it; Escape closes the list. A press and hold opens more-info. The icon has no action of its own: a tap on the icon does what a tap on the chip does.
- The tap is the `choice` action, see [Actions](#tile-actions). The list is at most 264 px high and scrolls past that, with the chosen option scrolled into view.
- A select has no Row control: its second row is the chip.

<img class="light-only" src="/media/tile-select-light.png" alt="Select tiles in light glass: a chip with the chosen option at the default size, and compact rows" loading="lazy">
<img class="dark-only" src="/media/tile-select-dark.png" alt="Select tiles in dark glass: a chip with the chosen option at the default size, and compact rows" loading="lazy">

```yaml
type: custom:liquid-home-tile
entity: input_select.heating_program
tap_action: choice
```

GUI: Actions tab, Tap, Choice list.

### Locks {#tile-locks}

- The tile is always compact. The icon shows a closed lock while locked, locking or jammed, and an open lock while unlocked, unlocking, open or opening. The icon is tinted `warn` while the lock is unlocked or open, `alert` while it is jammed, and the neutral otherwise.
- A tap on the icon of an unlocked lock locks it. The icon of an unavailable lock is disabled and does nothing. In every other state, and for a lock that needs a code, it opens the [lock card](/cards/lock) as a sheet. To unlock with one tap, set `icon_tap_action: toggle`. A lock that needs a code still opens the card. A tap on the name opens the lock card. Hold and double tap do nothing unless you set them.

### Alarm panels {#tile-alarms}

- The tile is always compact and always has the shield icon. The icon is tinted with the neutral while armed, `warn` while arming or pending, `alert` while triggered and plain while disarmed.
- A tap on the icon or on the name opens the [alarm card](/cards/alarm) as a sheet, where the code is asked when the panel needs one. The tile never sends a code.

### Tap on the name {#tile-tap}

- Tapping the name and status does what `tap_action` says. By default it opens the card of the entity as a sheet, a modal dialog above the dashboard: the [light card](/cards/light), the [cover card](/cards/cover), the [fan card](/cards/fan), the [media card](/cards/media), the [sensor card](/cards/sensor), the [lock card](/cards/lock) or the [alarm card](/cards/alarm). A switch, helper, script, scene or button opens the more-info dialog instead. Escape, the close button or a click outside closes it.
- The sheet has a history button next to the close button, for lights, covers, fans, media players and sensors alike. It closes the sheet and opens the Home Assistant history for that entity.
- The tile, the card in its sheet and any other Liquid Home card on the same entity share one writer, so their changes go out together.

## Options {#tile-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | required | A `light`, `cover`, `fan`, `media_player`, `sensor`, `binary_sensor`, `switch`, `input_boolean`, `automation`, `script`, `scene`, `button`, `input_button`, `lock`, `alarm_control_panel`, `number`, `input_number`, `select` or `input_select` entity |
| `name` | entity name | Name on the tile |
| `size` | per domain (`default` for a number and a select) | `compact` (one grid row, 56 px) or `default` (two rows, 120 px), see [Size](#tile-size) |
| `controls` | per size | The control of the row (editor: Row control): `slider`, `steps` or `none`, see [Row control](#tile-controls). An object is still read as `card_controls` |
| `card_controls` | | Options passed on to the card in the sheet (a map), see [Card options](#tile-card-controls). Wins over an object `controls` |
| `icon` | domain icon | A Liquid icon name or an `mdi:` name from the [table](#tile-icon) |
| `icon_type` | `icon` | `icon`, `entity-picture` or `none` |
| `primary_info` | `name` | First line: `name`, `state`, `last-changed`, `last-updated` or `none` (media players also `title` and `artist`) |
| `secondary_info` | `state` | Second line, the same values |
| `show_sparkline` | automatic | Numeric sensors: `true` forces the line on a compact tile, `false` hides it, see [Show sparkline](#tile-show-sparkline) |
| `tap_action` | `sheet` | Tap on the name: `sheet` (the card of the entity), `more-info`, `none` or, for a select, `choice` (the list of options, the default for a select), or any other action, see [Actions](#tile-actions) |
| `hold_action` | `none` | Press and hold on the name, see [Actions](#tile-actions). A select holds into `more-info` |
| `double_tap_action` | `none` | Double tap on the name, see [Actions](#tile-actions) |
| `icon_tap_action` | per domain | Tap on the icon, see [Actions](#tile-actions) |
| `icon_hold_action` | `none` | Press and hold on the icon. YAML only |
| `icon_double_tap_action` | `none` | Double tap on the icon. YAML only |
| `write_hold` | `10` | Seconds a sent value stays on screen while Home Assistant has not reported it back. Passed on to the card in the sheet. Whole seconds, 0 to 3600 |
| `card_controls.modes` | what the light supports | Passed on to the light card sheet: `brightness`, `white`, `colour` |
| `controls.effects` | `true` | Passed on to the light card sheet: the effect chip. Written as `card_controls.effects` by the editor |
| `card_controls.presets` | `true` | Passed on to the fan card sheet: the preset chip |
| `card_controls.sources` | `true` | Passed on to the media card sheet: the Source chip |
| `card_controls.sound_modes` | `true` | Passed on to the media card sheet: the Sound mode chip |
| `thresholds` | | Sensors only: rules for the colour, as on the [sensor card](/cards/sensor#sensor-thresholds). Passed on to the sheet |
| `hours_to_show` | `24` | Sensors only: hours of the small line, 1 to 168. Passed on to the sheet |
| `look` | | `glass`, `blur` (any whole number, 0 or more) and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

Card options can sit in the tile config too and are passed on to the sheet it opens, in `card_controls` (or in the older object `controls`): `modes` and `effects` for a light, `presets` for a fan, `sources` and `sound_modes` for a media player. They change only the sheet, not the tile. The tile itself reads `name`, `size`, `controls` (as a string), `icon`, `icon_type`, `primary_info`, `secondary_info`, `show_sparkline`, the six action keys, `write_hold` and `look`, and for a sensor `thresholds` and `hours_to_show`.

A sensor tile with colours for its value:

```yaml
type: custom:liquid-home-tile
entity: sensor.living_room_temperature
thresholds:
  - { below: 19, colour: cool }
  - { above: 22, colour: warn }
```

```yaml
type: custom:liquid-home-tile
entity: light.living_room_rgbww_lights
name: Sofa
tap_action: sheet
write_hold: 30
card_controls:
  modes: [brightness, white]
```

## Editor groups {#tile-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field and the target fields of an action (entity, area, device and label) show Home Assistant's own pickers when Home Assistant has loaded them, otherwise Liquid's own search field. The icon field always uses the Liquid icon panel.

The tile editor has five tabs: Setup (entity, name, icon, icon type, size), Display (primary and secondary info, Row control, and for a sensor the line and thresholds), Controls (the options of the card the tile opens, see [Card options](#tile-card-controls)), Actions (the six actions) and Look (glass, blur and the write hold). The Controls tab exists only for a light, a fan, a media player and an alarm panel.

### Entity {#tile-entity}

Pick the light, cover, fan, media player, sensor, binary sensor, switch, helper, script, scene, button, lock, alarm panel, number or select. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

For a sensor, the editor also shows Hours to show (option `hours_to_show`) and the list of Thresholds (option `thresholds`), as on the sensor card.

### Tap on the name {#tile-tap-action}

Choices: Open card (`sheet`), More info (`more-info`) and Nothing (`none`), for a select Choice list (`choice`), plus the other actions, see [Actions](#tile-actions). Default: `sheet` where the domain has a card, `more-info` for switches, helpers, scripts, scenes, buttons and numbers, `choice` for a select. Option: `tap_action`.

With `more-info` the tap opens the standard Home Assistant dialog for the entity. With `none` the name is not a button.

### Show sent value for {#tile-write-hold}

Seconds a sent value stays on screen while the entity has not reported it back, for slow devices. Choices: 10 s, 30 s, 60 s, and a text field for any whole number of seconds from 0 to 3600 (one hour). A comma or a point both work as a decimal mark, a value out of range is clamped when you leave the field, and an empty field is the default of 10 and is not written. Option: `write_hold`. The field is on the Look tab, and only for a light, a cover, a fan and a media player.

```yaml
type: custom:liquid-home-tile
entity: cover.living_room_window
write_hold: 45
```

### Look {#tile-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. Blur has the choices 8, 30 and 60 and a text field for any whole number, 0 or more. See [Theming](/theming).

### Size {#tile-size}

Choices: Compact (`compact`) and Default (`default`). Option: `size`. The editor hides it for a lock and an alarm panel, which are always compact.

| Size | Height | Grid rows | Layout |
|------|--------|-----------|--------|
| `compact` | 56 px | 1 | One row: icon, name and state, and the value on the right from 250 px wide. A slider is a thin bar under the state |
| `default` | 120 px | 2 | The icon, name and state on top and a row of its own below it: the steppers, the slider or the line of a sensor |

Without `size`, a light, cover, fan, media player, sensor and binary sensor are `default` and every other domain is `compact`, so a config from an earlier version looks as before. Add `size: compact` for a half-height tile. The editor writes `size: compact` when you pick a binary sensor or a switch, helper, script, scene or button, while YAML without `size` keeps a binary sensor at `default`. A name wraps to two lines on a half-width tile. Below 250 px the value on the right of a compact tile moves into the state line (`On, 71%`).

In a sections view the tile tells the grid how big it wants to be. You can still set `grid_options` yourself, and your values win.

| Tile | Columns | Rows | Smallest width (columns) |
|------|---------|------|--------------------------|
| `default` | 12 | 2 | 6 |
| `compact`: light, fan, cover, media player, sensor, lock | 6 | 1 | 6 |
| `compact`: alarm panel | 8 | 1 | 8 |
| `compact`: number | 12 | 1 | 6 |
| `compact`: select | 6 | 1 | 6 |
| `compact`: every other domain | 6 | 1 | 4 |

### Row control {#tile-controls}

The Display tab calls it Row control (it was Controls before 0.7, and the Controls tab now holds the card options). Choices: Slider (`slider`), Steps (`steps`) and None (`none`). Option: `controls`. It applies to lights (brightness), covers (position), media players (volume) and numbers (the value). A fan has steps or none, no slider. A select has no row control.

- `steps`: the lower and raise buttons with the value between them. This is the default of a `default` tile.
- `slider`: a thin bar on a `compact` tile, a horizontal slider in the second row of a `default` tile. Drag it to set the value. The writes go out as on the cards: at most one every 300 ms while you drag, and one when you let go. On a compact tile the whole tile is the drag area: a horizontal drag of 8 px starts it, a vertical move still scrolls the page. The slider is also keyboard operable: arrows move 1 %, Page Up and Page Down 10 %, Home and End go to the ends. A light at 0 % is switched off.
- `none`: no control. This is the default of a `compact` tile.

Only a `compact` tile with `steps` falls back to `none` below 300 px wide. A `default` tile keeps its steps and its slider at every width, and the thin slider of a compact tile is never hidden.

The older object form (`controls: { modes: [...], effects: false }`) still works and is passed on to the card in the sheet, see [Card options](#tile-card-controls). A tile with such an object uses the default control of its size.

### Card options {#tile-card-controls}

Option: `card_controls`, a map passed on to the card the tile opens: `modes` and `effects` for a light, `presets` for a fan, `sources` and `sound_modes` for a media player. The editor shows them on the Controls tab: mode chips and an Effects switch for a light, a Presets switch for a fan, and Sources and Sound mode switches for a media player. For an alarm panel the Controls tab shows the arm mode chips and writes `modes` at the top level of the tile, as on the [alarm card](/cards/alarm#alarm-modes).

The move rule: since 0.7 the tile's own row control is the string `controls` and the card options live in the map `card_controls`. A map found under `controls` (the 0.5 form) is read as before. On the first change you make in the editor, on any tab, the map moves to `card_controls` before your change is applied, and the editor shows "Moved from controls". When both exist, `card_controls` wins. Nothing changes when you only open the editor.

The Controls tab exists only for a light, a fan, a media player and an alarm panel. Every other domain has none.

```yaml
type: custom:liquid-home-tile
entity: light.ceiling_lights
card_controls:
  modes: [brightness, white]
  effects: false
```

The same tile in the form before 0.7, which still works and moves when you edit it:

```yaml
type: custom:liquid-home-tile
entity: light.ceiling_lights
controls:
  modes: [brightness, white]
  effects: false
```

### Icon {#tile-icon}

Option: `icon`. A Liquid icon name (for example `bulb`, `fan`, `thermometer`, `lock`) or an `mdi:` name from the table below. A name that is not in the table, or a Liquid name that does not exist, is ignored and the tile shows the icon of its domain. The editor then shows "Unknown icon, using the default". The tile draws its own line icons, so it knows only these names:

| Liquid icon | `mdi:` names |
|-------------|--------------|
| `thermometer` | `mdi:thermometer`, `mdi:thermometer-low`, `mdi:thermometer-high`, `mdi:home-thermometer` |
| `wind` | `mdi:molecule-co2`, `mdi:molecule-co`, `mdi:air-filter`, `mdi:weather-windy` |
| `bulb` | `mdi:lightbulb`, `mdi:lightbulb-outline`, `mdi:ceiling-light`, `mdi:floor-lamp` |
| `drop` | `mdi:water`, `mdi:water-percent`, `mdi:water-outline` |
| `zap` | `mdi:flash`, `mdi:lightning-bolt`, `mdi:power-plug` |
| `power` | `mdi:power`, `mdi:power-socket-eu` |
| `fan` | `mdi:fan` |
| `flame` | `mdi:fire`, `mdi:gas-burner`, `mdi:radiator` |
| `snow` | `mdi:snowflake`, `mdi:air-conditioner` |
| `sun` | `mdi:white-balance-sunny`, `mdi:weather-sunny` |
| `moon` | `mdi:weather-night`, `mdi:sleep` |
| `house` | `mdi:home`, `mdi:home-outline` |
| `sofa` | `mdi:sofa` |
| `lock` | `mdi:lock`, `mdi:lock-outline` |
| `lockOpen` | `mdi:lock-open`, `mdi:lock-open-variant` |
| `shield` | `mdi:shield`, `mdi:shield-outline` |
| `plane` | `mdi:airplane` |
| `door` | `mdi:door`, `mdi:door-open`, `mdi:door-closed` |
| `blinds` | `mdi:blinds`, `mdi:window-shutter`, `mdi:roller-shade` |
| `speaker` | `mdi:speaker`, `mdi:speaker-wireless` |
| `play` | `mdi:play` |
| `pause` | `mdi:pause` |
| `battery` | `mdi:battery`, `mdi:battery-50` |
| `wifi` | `mdi:wifi`, `mdi:wifi-strength-4` |
| `gauge` | `mdi:gauge`, `mdi:speedometer` |
| `personStanding` | `mdi:walk`, `mdi:motion-sensor` |
| `history` | `mdi:history`, `mdi:clock-outline` |
| `leaf` | `mdi:leaf`, `mdi:sprout` |
| `alert` | `mdi:alert`, `mdi:alert-outline` |
| `volumeX` | `mdi:volume-off`, `mdi:volume-mute` |

The icon the entity has in Home Assistant (a custom icon you set there) goes through the same table.

```yaml
type: custom:liquid-home-tile
entity: sensor.kitchen_air_temperature
icon: mdi:thermometer
```

### Icon type {#tile-icon-type}

Choices: Icon (`icon`), Entity picture (`entity-picture`) and None (`none`). Default: `icon`. Option: `icon_type`.

- `entity-picture` fills the icon slot with the picture of the entity, for example the cover of a media player. A picture that does not load falls back to the icon.
- `none` removes the icon slot. The icon actions then do nothing.

### Show sparkline {#tile-show-sparkline}

Choices: Auto (not set), On (`true`) and Off (`false`). Option: `show_sparkline`. Numeric sensors only.

- Auto: a `default` tile draws the line in its second row. A `compact` tile draws a small line on the right from 250 px wide.
- On: a `compact` tile draws the line from 206 px wide, as long as the name keeps at least 60 px and the whole value fits. Below 206 px it stays hidden.
- Off: no line, on either size.

The line reads the last `hours_to_show` hours, see [Entity](#tile-entity). A value that is long, for example `1,876.00 kWh`, hides the line first: the value never gets cut.

### Primary info {#tile-primary-info}

Choices: Name (`name`), State (`state`), Last changed (`last-changed`), Last updated (`last-updated`) and None (`none`). A media player also has Title (`title`) and Artist (`artist`). Option: `primary_info`. Default: `name`.

### Secondary info {#tile-secondary-info}

The same choices for the second line. Option: `secondary_info`. Default: `state`. A media player shows the artist and title as its state line by default.

Last changed and last updated read as a relative time, for example `3 minutes ago`, and tick along by themselves.

```yaml
type: custom:liquid-home-tile
entity: binary_sensor.front_door
size: compact
secondary_info: last-changed
```

### Actions {#tile-actions}

The tile has six action keys: `tap_action`, `hold_action` and `double_tap_action` on the name and state, and `icon_tap_action`, `icon_hold_action` and `icon_double_tap_action` on the icon. A hold is a press of 500 ms. A double tap is two taps within 250 ms. The single tap waits for that time only when a double tap action is set. The editor has the first four of the six actions below; the icon hold and icon double tap are set in YAML only.

An action is a name or, for the actions that need more, an object as Home Assistant writes them:

| Action | Does | Extra keys |
|--------|------|------------|
| `choice` | Opens the list of options of a select or input select (select only, the default tap of a select) | |
| `sheet` | Opens the card of the entity in a sheet. A switch, helper, script, scene or button opens more-info | |
| `more-info` | Opens the Home Assistant dialog | `entity`: another entity |
| `toggle` | Toggles the entity (a lock locks or unlocks, a button presses, a scene activates) | |
| `navigate` | Goes to a dashboard path without reloading | `navigation_path`, for example `/lovelace/lights`, `navigation_replace` |
| `url` | Opens a web address in a new tab | `url_path`: an `http` or `https` address, or a path starting with `/` |
| `perform-action` | Calls a Home Assistant action (`call-service` also works) | `perform_action` as `domain.service`, `data`, `target` |
| `none` | Nothing | |

`choice`, `sheet`, `more-info` and `none` are written as plain words. Every other action is written as an object. A navigation path must stay on your own Home Assistant. Any other address is refused.

Defaults:

| Key | Default |
|-----|---------|
| `tap_action` | `sheet` for lights, covers, fans, media players, sensors, binary sensors, locks and alarm panels. `more-info` for switches, helpers, scripts, scenes, buttons and numbers. `choice` for a select |
| `icon_tap_action` | None for a number and a select: the icon has no action of its own, a tap on it does what a tap on the body does. Toggle for lights, fans, switches, input booleans and automations. Press for buttons. Activate for scenes. Run (and stop while running) for scripts. Cover and media player keep their icon actions. A lock and an alarm panel as described above. A sensor has none: the tap goes to `tap_action` |
| `hold_action` | `none`, and `more-info` for a select |
| `double_tap_action`, `icon_hold_action`, `icon_double_tap_action` | `none` |

An icon tap set to `none` passes the tap on to `tap_action`.

```yaml
type: custom:liquid-home-tile
entity: light.kitchen_lights
tap_action: sheet
icon_tap_action: { action: toggle }
hold_action:
  action: perform-action
  perform_action: light.turn_on
  data: { brightness_pct: 100 }
  confirmation: { text: Full brightness? }
double_tap_action: { action: navigate, navigation_path: /lovelace/lights }
```

Do not put a code into the `data` of an action, for example for `alarm_control_panel.alarm_disarm`. Whatever you write there is stored in the dashboard configuration in plain text. The [lock card](/cards/lock) and [alarm card](/cards/alarm) never store a code, so use them for anything that needs one.

The editor shows the action types of Home Assistant that Liquid Home does not run (`assist` and `fire-dom-event`) as Nothing. In YAML they do nothing as well.

#### Confirmation {#tile-confirmation}

Any action except `none` can ask first. Write `confirmation: true`, or an object:

| Key | Description |
|-----|-------------|
| `text` | The question. Empty uses the question of Home Assistant |
| `title` | The title of the panel, shown by the Liquid confirm panel |
| `confirm_text` | The label of the OK button, shown by the Liquid confirm panel |
| `dismiss_text` | The label of the cancel button, shown by the Liquid confirm panel |
| `exemptions` | A list of `user: <user id>`. These users are not asked |

The question opens in the sheet with Cancel and OK. Cancel, Escape, the close button and a tap outside run nothing. In the editor, the Confirmation switch under an action has the text, title, confirm and dismiss fields on every Home Assistant version, and a Not asked list of users.

```yaml
type: custom:liquid-home-tile
entity: lock.back_door
hold_action:
  action: toggle
  confirmation:
    text: Unlock the back door?
    exemptions:
      - user: 0123456789abcdef0123456789abcdef
```

### Icon tap {#tile-icon-tap-action}

The action of a tap on the icon. Same choices as [Actions](#tile-actions). Option: `icon_tap_action`. The editor shows it as Icon tap.

### Hold {#tile-hold-action}

The action of a press and hold on the name and state. Option: `hold_action`. Default: nothing.

### Double tap {#tile-double-tap-action}

The action of a double tap on the name and state. Option: `double_tap_action`. Default: nothing. With a double tap action set, a single tap waits 250 ms to see whether a second one follows.

## Moving from card_mod overrides {#tile-card-mod}

Before the tile had sizes, a compact tile took `card_mod` styles that hid the steppers and set heights. They hung on the class names `.tile`, `.power`, `.steps`, `.body`, `.name`, `.sub` and `.lc-spark`. Those names did not change, but you no longer need the styles: remove them, or the old values fight the new layout. The four patterns and their options:

| Old override | What it did | Now |
|--------------|-------------|-----|
| A. `.tile { height: 56px }`, `.steps { display: none }`, `.lc-spark { display: none }`, smaller `.name` and `.sub` | A one-row sensor tile without a line | `size: compact` and `show_sparkline: false` |
| B. `.tile { height: 120px; flex-wrap: wrap }`, `.steps` on its own row, a 6 x 2 tile | A two-row, half-width tile with the steppers below | `size: default` (the default for a light, cover, fan, media player and sensor) and `grid_options: { columns: 6 }` |
| C. `.tile { height: 56px }`, `.steps { display: none }` | A one-row light tile without steppers | `size: compact`, and `controls: slider` if you want a brightness bar |
| D. The same as A, with `.lc-spark-tile` placed over the tile on the right | A one-row sensor tile with a line | `size: compact`, with the line on automatically from 250 px wide, or `show_sparkline: true` from 206 px |

Steps to move one tile:

1. Delete the `card_mod:` block of the tile.
2. Add `size: compact` for a one-row tile. A compact tile in a sections view also takes the right `grid_options` by itself now (6 columns, 1 row), so the `grid_options` rows you added for the override can go. A `default` tile spans 12 columns, 2 rows by default (smallest 6), so for a half-width one keep `grid_options: { columns: 6 }`.
3. Add `show_sparkline: false` to a sensor tile that must not draw a line.
4. Add `controls: slider` to a light, cover or media player tile that needs a bar on one row.

```yaml
type: custom:liquid-home-tile
entity: sensor.living_room_temperature
size: compact
show_sparkline: false
thresholds:
  - { above: 22, colour: warn }
```
