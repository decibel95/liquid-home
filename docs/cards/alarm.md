# Alarm card {#alarm}

A glass card for one alarm control panel: its state in big type, a button for each arm mode it supports, Disarm, and a keypad for the code. Type: `custom:liquid-home-alarm-card`. In the card picker it is called "Liquid Home alarm card".

<img class="light-only" src="/media/alarm-light.png" alt="Three alarm cards in light glass: disarmed with the mode buttons, armed away with Disarm, and the keypad open" loading="lazy">
<img class="dark-only" src="/media/alarm-dark.png" alt="Three alarm cards in dark glass: disarmed with the mode buttons, armed away with Disarm, and the keypad open" loading="lazy">

```yaml
type: custom:liquid-home-alarm-card
entity: alarm_control_panel.security
```

## Behavior {#alarm-behavior}

- The header shows a shield, the name, when the state last changed and a History button. The shield is tinted with the neutral while armed, `warn` while arming or pending, `alert` while triggered, and plain while disarmed.
- A disarmed (or disarming, unknown or unavailable) panel shows a button for each mode it supports, in the order Home, Away, Night, Vacation, Custom (custom bypass). A panel that supports two modes shows two buttons. The buttons are disabled while the panel is unavailable or disarming.
- An armed, arming, pending or triggered panel shows one Disarm button. While triggered it is tinted `alert`.
- Arming and pending show the state word only: no countdown.
- A call that fails shows "Command failed". The text of the error is never shown. While a call is out the buttons are disabled.

### Code entry {#alarm-code}

Home Assistant decides when a code is needed: to disarm when the panel has a code format, to arm only when it also requires a code to arm. A default code set for the panel in Home Assistant means no code is asked.

- Without a code need, a tap on a mode or on Disarm sends the call at once.
- With a code need, the tap selects the button and opens the code entry in place, under the buttons. A second tap on the same button closes it. A tap on another button keeps the entry open for that button and drops what you typed.
- A numeric code (`code_format: number`) shows the keypad: round keys 1 to 9 and 0, a clear key (X) and a row of dots that counts the digits. The dots never show a digit, only how many you entered (at most 12). Any other code format shows a password field and a button to send it.
- Keypad: the keys of a hardware keyboard work while focus is inside the card. Backspace removes a digit, Enter sends and Escape clears the code. A second Escape closes the entry. Below 192 px of card width the keys are smaller.
- When you send, the code goes out once and is emptied at once. It is emptied again after 30 seconds without a key press, when you clear it or close the entry, when the state moves to one where the entry closes and when the card leaves the page.
- A wrong code makes the call fail: the dots are empty, the entry stays open and the strip says "Command failed". The strip goes away with the next digit. After a right code the entry closes.
- The card never stores the code. It is not in the configuration, in an attribute or in a log, and the page shows no digit after you send.

### Sheet and tile {#alarm-sheet}

The [tile](/cards/tile#tile-alarms) and the [badge](/cards/badge) of an alarm panel, and the room chip of a triggered panel, open this card as a sheet. A back swipe or the browser back button closes the sheet.

## Options {#alarm-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | The alarm control panel |
| `name` | entity name | Name shown on the card |
| `modes` | every supported mode | A subset of the modes the panel supports: `armed_home`, `armed_away`, `armed_night`, `armed_vacation`, `armed_custom_bypass` |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

There is no option for a code, and a `code` key in the configuration is dropped. See [Code entry](#alarm-code).

```yaml
type: custom:liquid-home-alarm-card
entity: alarm_control_panel.security
modes: [armed_home, armed_away, armed_night]
```

A mode the panel does not support never shows, whatever `modes` says. In a sections view the card is 12 columns wide, as high as its content, and not narrower than 8 columns.

## Editor groups {#alarm-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#alarm-entity}

Pick the alarm control panel. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

### Modes {#alarm-modes}

The arm modes shown on the card, out of the modes the panel supports. Empty shows every supported mode. Option: `modes`.

### Look {#alarm-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
