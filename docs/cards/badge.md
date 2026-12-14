# Badge {#badge}

A glass pill with the icon of an entity, the name and one value, for example the brightness or the position. It shows lights, covers, fans, media players, sensors, binary sensors, switches, helpers, scripts, scenes, buttons, locks, alarm panels, people, vacuums, numbers and selects, and any other entity as a plain state badge. Type: `custom:liquid-home-badge`. It works as a view badge (Edit dashboard, Badges) and as a card in a grid. In the pickers it is called "Liquid Home badge" and it is listed in both the card picker and the badge picker.

<img class="light-only" src="/media/badge-light.png" alt="The badge in light glass, as a pill and icon only, and a third row of a person with a picture, a person away, two vacuums, a number, a select, a timer, a heater with a flame icon and a name-only pill" loading="lazy">
<img class="dark-only" src="/media/badge-dark.png" alt="The badge in dark glass, as a pill and icon only, and a third row of a person with a picture, a person away, two vacuums, a number, a select, a timer, a heater with a flame icon and a name-only pill" loading="lazy">

```yaml
badges:
  - type: custom:liquid-home-badge
    entity: light.ceiling_lights
```

## Behavior {#badge-behavior}

- A light shows the brightness while on, for example `71%`, or `On` for a light that only switches on and off. The icon is tinted with the light's colour.
- A cover shows the position, for example `70%`, `Closed`, `Opening` or `Closing`. A cover without a position shows `Open` or `Closed`.
- A fan shows its speed, for example `67%`, the name of the preset, `On` or `Off`.
- A media player shows its state: `Playing`, `Paused`, `Buffering`, `Idle`, `Standby`, `Off`, `On`, `Unavailable` or `Unknown`. The speaker icon is tinted while it plays or buffers, or while an on/off-only player is on. The badge never plays or pauses, and a tap does what `tap_action` says even while the player buffers.
- A sensor or binary sensor shows its value as Home Assistant shows it, for example `15.6 °C`, `Detected` or `Wet`. The icon is tinted with the colour of its band (see [Sensor card](/cards/sensor#sensor-thresholds)): the neutral for a normal reading, `cool`, `warn` or `alert` for a threshold or a low battery. The value is never coloured. A binary sensor that is off is plain. The first rule of `thresholds` that matches wins, and no match is the neutral.
- A switch, input boolean, automation or script shows its state as Home Assistant words it, for example `On`. A button, input button and scene show when they were last used, for example `3 minutes ago`.
- A lock shows `Locked`, `Unlocked`, `Jammed` and the other lock states. The icon is tinted `warn` while unlocked or open and `alert` while jammed. An alarm panel shows its state, for example `Armed away` or `Disarmed`, with the shield tinted the neutral while armed, `warn` while arming or pending and `alert` while triggered.
- A person shows its state as Home Assistant words it: `Home`, the name of a zone or `Away`. The icon is tinted the neutral at home and in a zone, and plain when away. With `show_entity_picture` the picture of the person fills the icon circle.
- A vacuum shows its state, for example `Docked`, `Cleaning` or `Returning to dock`. The icon is tinted the neutral while it cleans or returns, plain while docked, idle or paused, and `alert` on an error.
- A number or input number shows its value with its unit, and a select or input select shows the chosen option. The icon is tinted the neutral while there is a value and plain while unavailable or unknown. A tap on a select badge opens the list of options, see [Tap on the badge](#badge-tap-action).
- A climate, water heater or humidifier entity shows its current figure, for example `21.0°`, and the state word only when there is no figure, in the mode colour while it runs. The default tap still opens more-info; with `tap_action: sheet` it opens the [climate dial](/cards/climate-dial) in the sheet. The [climate badge](/cards/climate-badge) is the badge made for these entities, with the Paused and Error states.
- Any other entity, for example a timer or a device tracker, shows its state as Home Assistant words it, with the icon from `icon`, the entity or its attributes. Without an icon it is a plain pill with the state. With `color` the glyph circle takes the neutral tint while the entity is active.
- A badge never toggles anything by default: a tap opens more-info.
- Off, closed and unavailable are drawn in grey. In the icon-only badge, a closed cover and a fan that is off are plain glass, without the tint.
- A tap does what `tap_action` says, a press and hold what `hold_action` says and a double tap what `double_tap_action` says (nothing by default). By default it opens the standard Home Assistant dialog for the entity (`more-info`). With `tap_action: sheet` it opens the card of the entity (light, cover, fan, media, sensor, lock or alarm card) in a sheet, with a history button next to the close button.
- A long name is cut short with an ellipsis when it does not fit the badge row of Home Assistant, for example on a narrow phone. Give the badge a shorter `name` to see all of it.
- With the three switches `show_name`, `show_state` and `show_icon` you choose what the pill shows. With all three off the badge is the round icon. Its accessible name still reads the name and the value. A pill with the name only is one button named after the entity.
- `icon_only` is deprecated but still read: it means `show_name: false` and `show_state: false`, and an explicit `show_*` wins.

## In the header {#badge-header}

In a sections view the badges sit in the header row. Home Assistant owns that row: `badges_position` puts it at the `top` (default) or `bottom` of the view and `badges_wrap` lets it `wrap` onto more lines (default) or `scroll` sideways on a narrow screen. The badge keeps its width while the row scrolls.

```yaml
type: sections
badges_position: bottom
badges_wrap: scroll
badges:
  - type: custom:liquid-home-badge
    entity: person.anna
    show_entity_picture: true
  - type: custom:liquid-home-badge
    entity: vacuum.living_room
  - type: custom:liquid-home-badge
    entity: input_number.comfort_temperature
  - type: custom:liquid-home-badge
    entity: input_select.heating_program
  - type: custom:liquid-home-badge
    entity: climate.heater
    icon: flame
    color: primary
sections: []
```

<img class="light-only" src="/media/badge-header-light.png" alt="A header row of badges in light glass: a person with a picture, a vacuum, a number, a select and a heater, then the same badges with the name, state or icon hidden" loading="lazy">
<img class="dark-only" src="/media/badge-header-dark.png" alt="A header row of badges in dark glass: a person with a picture, a vacuum, a number, a select and a heater, then the same badges with the name, state or icon hidden" loading="lazy">

## Options {#badge-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | required | Any entity: a `light`, `cover`, `fan`, `media_player`, `sensor`, `binary_sensor`, `switch`, `input_boolean`, `automation`, `script`, `scene`, `button`, `input_button`, `lock`, `alarm_control_panel`, `person`, `vacuum`, `number`, `input_number`, `select` or `input_select`, or any other domain as a state badge |
| `name` | entity name | Name on the badge |
| `tap_action` | `more-info` | Tap on the badge: `more-info`, `sheet` (the card of the entity, with History), `none` or, for a select, `choice` (the list of options, the default for a select), or any other action, see [Actions](#badge-actions) |
| `hold_action` | `none` | Press and hold on the badge, see [Actions](#badge-actions) |
| `double_tap_action` | `none` | Double tap on the badge, see [Actions](#badge-actions) |
| `icon` | domain icon | A Liquid icon name or an `mdi:` name from the [table](/cards/tile#tile-icon). Empty uses the icon of the entity |
| `show_name` | `true` | Show the name, see [Show](#badge-show) |
| `show_state` | `true` | Show the state, see [Show](#badge-show) |
| `show_icon` | `true` | Show the icon, see [Show](#badge-show) |
| `show_entity_picture` | `false` | Draw the picture of the entity in the icon circle (needs `show_icon`) |
| `color` | `state` | `state` or empty: the colour of the domain. Any other value: the neutral tint while the entity is active. A warning or an alert always shows, see [Colour](#badge-color) |
| `icon_only` | `false` | Deprecated, still read: the same as `show_name: false` and `show_state: false` |
| `thresholds` | | Sensors only: rules for the colour, as on the [sensor card](/cards/sensor#sensor-thresholds). Passed on to the sheet |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

```yaml
type: custom:liquid-home-badge
entity: sensor.living_room_temperature
thresholds:
  - { above: 22, colour: warn }
```

```yaml
type: custom:liquid-home-badge
entity: light.ceiling_lights
name: Ceiling
show_name: false
show_state: false
tap_action: sheet
```

```yaml
type: custom:liquid-home-badge
entity: person.anna
show_name: false
show_entity_picture: true
```

## Editor groups {#badge-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field and the target fields of an action show Home Assistant's own pickers (entity, area, device and label) when Home Assistant has loaded them, otherwise Liquid's own search field. The icon field always uses the Liquid icon panel.

### Entity {#badge-entity}

Pick the entity. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

Below it sit the Icon picker (option `icon`), the switches of [Show](#badge-show) and the [Colour](#badge-color) select. For a sensor the editor also shows the list of Thresholds. Option: `thresholds`.

### Show {#badge-show}

Four switches: Show name, Show state, Show icon and Show entity picture. Options: `show_name`, `show_state`, `show_icon`, `show_entity_picture`. Name and state show by default. Show entity picture is off by default and needs Show icon. With all three of name, state and icon off the badge is the round icon, never an empty pill. The editor writes these keys and drops `icon_only` on the first change you make.

### Icon {#badge-icon}

A search field with the Liquid icons and the `mdi:` names we map. Option: `icon`. An unknown name shows "Unknown icon, using the default".

```yaml
type: custom:liquid-home-badge
entity: climate.heater
icon: flame
```

### Colour {#badge-color}

Choices: Automatic (the colour of the domain, nothing written) and Neutral tint when active (`primary`). Option: `color`. Any other value you type in YAML is kept as written and also means the neutral tint while the entity is active and plain otherwise. A warning, an alert and the colour of a light never change.

```yaml
type: custom:liquid-home-badge
entity: climate.heater
icon: flame
color: primary
```

### Tap on the badge {#badge-tap-action}

Choices: More info (`more-info`), Open card (`sheet`), Nothing (`none`), for a select the Choice list (`choice`, the default for a select), plus the other actions, see [Actions](#badge-actions). Default: `more-info`. Option: `tap_action`.

With `sheet` the tap opens the card of the entity in a sheet: the [light card](/cards/light), [cover card](/cards/cover), [fan card](/cards/fan), [media card](/cards/media), [sensor card](/cards/sensor), [lock card](/cards/lock) or [alarm card](/cards/alarm), with the history button for that entity. With `none` the badge is not a button.

### Actions {#badge-actions}

The badge has three action keys, `tap_action`, `hold_action` and `double_tap_action`, on the one target of the pill. It has no icon keys. The actions are the ones of the [tile](/cards/tile#tile-actions): `sheet`, `more-info`, `toggle`, `navigate`, `url`, `perform-action` and `none`, each with an optional [confirmation](/cards/tile#tile-confirmation). The same warning holds: do not put a code in the `data` of an action, because it is stored in the dashboard configuration in plain text.

```yaml
type: custom:liquid-home-badge
entity: switch.decorative_lights
hold_action: { action: toggle }
```

### Hold {#badge-hold-action}

The action of a press and hold. Option: `hold_action`. Default: nothing.

### Double tap {#badge-double-tap-action}

The action of a double tap. Option: `double_tap_action`. Default: nothing.

### Look {#badge-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
