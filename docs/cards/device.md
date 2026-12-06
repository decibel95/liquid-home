# Device card {#device}

A glass card for one device: all its entities in sections, with the battery in the header. Type: `custom:liquid-home-device-card`. In the card picker it is called "Liquid Home device card".

<img class="light-only" src="/media/device-light.png" alt="The device card in light glass: a Multisensor with sections and a device with a low battery" loading="lazy">
<img class="dark-only" src="/media/device-dark.png" alt="The device card in dark glass: a Multisensor with sections and a device with a low battery" loading="lazy">

```yaml
type: custom:liquid-home-device-card
device: 6ef6ab30d6c961354c1a738b65b502c4
```

`device` is the id of the device in Home Assistant, the long code in the address of the device page. The editor picks it for you from a list of devices.

## Behavior {#device-behavior}

### Header {#device-header}

The icon is the class icon of the first sensor of the device, else of its first control. The name is the name you gave the device in Home Assistant, else its own name. Under it the card shows the area of the device, else its model, else the number of entities. A device whose entities are all unavailable says so there.

### Sections {#device-sections}

The card sorts the entities as the device page of Home Assistant does:

| Section | What is in it | Starts |
|---------|---------------|--------|
| Controls | Lights, switches, covers, fans, selects, numbers, buttons and other things you operate | open |
| Sensors | Sensors, binary sensors, calendars, cameras, device trackers, images and weather | open |
| Configuration | Entities with the category config | closed |
| Diagnostic | Entities with the category diagnostic | closed, only with `show_diagnostic` |

- A section with no entities is not drawn. When only one section has entities it opens itself.
- Inside Sensors the order is temperature, humidity, pressure, illuminance, air quality, power, energy, voltage and current, then binary sensors, then the rest. Within that the main entity of the device comes first, then the names in order.
- The head of a section is a button with the number of entities. It folds without animation. A section you open or close stays that way for the rest of the browser session, per device.
- Assist entities (for example a voice satellite), events and notify entities are never shown.

### Battery {#device-battery}

The battery of the device is not a row. It sits in the header as a pill with the percentage, and the pill opens the battery in a sheet. The card takes the battery sensor, else the battery binary sensor. The icon of the pill takes the battery band: at or below 30 % it is `warn`, at or below 10 % `alert`. On a narrow card (under 353 px) the pill becomes a round button and the percentage moves into the line under the name. Charging state stays a normal row.

### Rows {#device-rows}

- Each row has the icon of its class (a sensor or binary sensor) or of its kind (a light bulb, a switch, a fan, and so on), the name, and the value as Home Assistant shows it. The name loses the device name in front of it. The main entity shows the device name. Older Home Assistant may show the device name in a row, see [Troubleshooting](/troubleshooting#troubleshooting-device-names).
- Sensors with a state class `measurement` get a small line of the last 24 hours next to the value. Turn them off with `sparklines`. A closed section draws no rows and so asks for no history.
- An unavailable row is dimmed and reads `Unavailable`.
- Only battery sensors and binary sensors in a danger class (see [Sensor card](/cards/sensor#sensor-binary)) colour their icon.

### Row taps {#device-taps}

There are no switches in the rows, a tap always opens something:

| Row | Opens |
|-----|-------|
| Light, cover, fan, media player | The card of that entity, as a sheet |
| Sensor, binary sensor | The [sensor card](/cards/sensor), as a sheet |
| Switch, button, number, select, update and any other | The standard Home Assistant dialog for the entity (`more-info`) |

The History button in the header opens the history of the whole device.

### Child devices {#device-children}

On Home Assistant 2026.9 and newer a device can have child devices. Each child gets its own panel after the sections, headed by its name, with its entities in the same order and no sub-sections. `show_hidden` and `show_diagnostic` apply to them. Older Home Assistant does not tell a device its children, so there are no panels, see [Troubleshooting](/troubleshooting#troubleshooting-device-children).

### Hidden and diagnostic {#device-hidden}

Disabled entities are never shown. Hidden entities (hidden in Home Assistant) are shown only with `show_hidden`. The Diagnostic section is shown by default and can be turned off with `show_diagnostic: false`.

## Options {#device-options}

| Option | Default | Description |
|--------|---------|-------------|
| `device` | required | The device id |
| `name` | device name | Name shown on the card |
| `show_diagnostic` | `true` | Show the Diagnostic section |
| `show_hidden` | `false` | Show hidden entities |
| `sparklines` | `true` | Show a line of history on measurement rows |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

```yaml
type: custom:liquid-home-device-card
device: 6ef6ab30d6c961354c1a738b65b502c4
name: Outside
show_diagnostic: false
sparklines: false
```

## Editor groups {#device-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The device is a plain list grouped by area, so it has no picker of Home Assistant.

### Device {#device-device}

Pick the device from a list grouped by area, devices without an area last. Only devices with at least one entity are listed. Option: `device`. The name field is optional and shows the device name as a hint. Option: `name`. Three switches follow: Show diagnostic (`show_diagnostic`), Show hidden (`show_hidden`) and Sparklines (`sparklines`).

### Look {#device-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
