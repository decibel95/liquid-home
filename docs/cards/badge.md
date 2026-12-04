# Badge {#badge}

A glass pill with the icon of a light, cover, fan, media player, sensor, binary sensor, switch, helper, script, scene, button, lock or alarm panel, the name and one value, for example the brightness or the position. Type: `custom:liquid-home-badge`. It works as a view badge (Edit dashboard, Badges) and as a card in a grid. In the pickers it is called "Liquid Home badge" and it is listed in both the card picker and the badge picker.

<img class="light-only" src="/media/badge-light.png" alt="The badge in light glass, as a pill and icon only" loading="lazy">
<img class="dark-only" src="/media/badge-dark.png" alt="The badge in dark glass, as a pill and icon only" loading="lazy">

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
- A badge never toggles anything by default: a tap opens more-info.
- Off, closed and unavailable are drawn in grey. In the icon-only badge, a closed cover and a fan that is off are plain glass, without the tint.
- A tap does what `tap_action` says, a press and hold what `hold_action` says and a double tap what `double_tap_action` says (nothing by default). By default it opens the standard Home Assistant dialog for the entity (`more-info`). With `tap_action: sheet` it opens the card of the entity (light, cover, fan, media, sensor, lock or alarm card) in a sheet, with a history button next to the close button.
- A long name is cut short with an ellipsis when it does not fit the badge row of Home Assistant, for example on a narrow phone. Give the badge a shorter `name` to see all of it.
- With `icon_only` the badge is a round icon without name and value. Its accessible name still reads the name and the value.

## Options {#badge-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | required | A `light`, `cover`, `fan`, `media_player`, `sensor`, `binary_sensor`, `switch`, `input_boolean`, `automation`, `script`, `scene`, `button`, `input_button`, `lock` or `alarm_control_panel` entity |
| `name` | entity name | Name on the badge |
| `tap_action` | `more-info` | Tap on the badge: `more-info`, `sheet` (the card of the entity, with History) or `none`, or any other action, see [Actions](#badge-actions) |
| `hold_action` | `none` | Press and hold on the badge, see [Actions](#badge-actions) |
| `double_tap_action` | `none` | Double tap on the badge, see [Actions](#badge-actions) |
| `icon_only` | `false` | Show only the round icon |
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
icon_only: true
tap_action: sheet
```

## Editor groups {#badge-editor}

### Entity {#badge-entity}

Pick the entity. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

The Icon only switch sits below it. Option: `icon_only`. For a sensor the editor also shows the list of Thresholds. Option: `thresholds`.

### Tap on the badge {#badge-tap-action}

Choices: More info (`more-info`), Open card (`sheet`), Nothing (`none`), plus the other actions, see [Actions](#badge-actions). Default: `more-info`. Option: `tap_action`.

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
