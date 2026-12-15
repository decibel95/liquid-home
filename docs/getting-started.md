# Getting started {#getting-started}

## Requirements {#requirements}

- Home Assistant 2025.1.0 or newer.
- At least one `light`, `cover`, `fan`, `media_player`, `sensor`, `binary_sensor`, `switch`, `lock`, `alarm_control_panel`, `climate`, `water_heater` or `humidifier` entity, a helper, script, scene or button, or a device.

## Install {#install-hacs}

The resource `/local/community/liquid-home/liquid-home.js` is added automatically.

### Marketplace (Home Assistant 2026.11 and newer) {#install-marketplace}

Home Assistant 2026.11 and newer has a built-in Marketplace under Settings, Marketplace (for administrators).

<img class="light-only" src="/media/readme/marketplace-entry-light.png" alt="The Home Assistant Settings page with the Marketplace entry" loading="lazy">
<img class="dark-only" src="/media/readme/marketplace-entry-dark.png" alt="The Home Assistant Settings page with the Marketplace entry" loading="lazy">

1. Open Settings, Marketplace. The first time, read "Before you install from the Marketplace", tick "I understand the risks and agree" and select Continue.
2. Search for **Liquid Home**, or use the [Open in Home Assistant](https://my.home-assistant.io/redirect/hacs_repository/?owner=decibel95&repository=liquid-home&category=plugin) link.
3. Select Install, then reload the browser.

The Marketplace downloads all three release files into `/config/www/community/liquid-home/` and adds the dashboard resource for you. If your dashboards use YAML resources (`lovelace: resource_mode: yaml`), it does not add the resource: add `/local/community/liquid-home/liquid-home.js` yourself, as a JavaScript module. The install dialog shows the exact URL to add.

### HACS (older Home Assistant) {#install-hacs-classic}

1. Open HACS and search for **Liquid Home**.
2. Download it.
3. Reload the browser.

### Add by link (fallback) {#install-by-link}

If Liquid Home does not show up in the search, add it as a custom repository.

- Marketplace: select **Add from link** at the top right (it needs a GitHub connection; the Marketplace asks you to connect GitHub if you have not yet). Enter `https://github.com/decibel95/liquid-home` and choose the type Dashboard.
- HACS: open the menu (three dots), choose Custom repositories, enter the same URL with the category Dashboard, then download Liquid Home.

## Install by hand {#install-manual}

1. Download all three files from the latest release: `liquid-home.js`, `liquid-inter.woff2` (the Inter font) and `liquid-inter-OFL.txt` (the font licence).
2. Copy all three into the same folder, `config/www/liquid-home/`. The card loads the font from next to itself.
3. Under Settings, Dashboards, three dots, Resources add `/local/liquid-home/liquid-home.js` as a JavaScript module.
4. Hard refresh the browser.

If a card shows "Configuration error" in the Home Assistant Companion app after an update, the app is holding the old file. Close the app completely, then clear the app's frontend cache in its settings (menu names differ per app version). See [Troubleshooting](/troubleshooting#troubleshooting-companion).

Liquid Home ships the Inter font, so the cards look the same on every device, with no internet connection needed. Without `liquid-inter.woff2` next to `liquid-home.js` the cards still work and fall back to an installed Inter or the system font.

## Add a card {#add-card}

The eleven cards from 0.8 are in the card picker:

| Picker name | Type |
|-------------|------|
| Liquid Home light card | `custom:liquid-home-light-card` |
| Liquid Home cover card | `custom:liquid-home-cover-card` |
| Liquid Home fan card | `custom:liquid-home-fan-card` |
| Liquid Home media card | `custom:liquid-home-media-card` |
| Liquid Home sensor card | `custom:liquid-home-sensor-card` |
| Liquid Home device card | `custom:liquid-home-device-card` |
| Liquid Home lock card | `custom:liquid-home-lock-card` |
| Liquid Home alarm card | `custom:liquid-home-alarm-card` |
| Liquid Home tile | `custom:liquid-home-tile` |
| Liquid Home badge | `custom:liquid-home-badge` |
| Liquid Home room | `custom:liquid-home-room` |

The tile takes lights, covers, fans, media players, sensors and binary sensors, switches, input booleans, automations, scripts, scenes, buttons, input buttons, locks, alarm panels, numbers, input numbers, selects and input selects. The badge takes the same, plus people and vacuums, and any other entity as a plain state badge. The lock card takes one lock and the alarm card one alarm control panel. The room card takes lights, covers, fans and media players, and shows the temperature, humidity and alerts of its area. The sensor card takes one sensor or binary sensor, the device card one device. The badge is also in the badge picker (Edit dashboard, Badges). Every card has a visual editor, and the YAML works as well:

```yaml
type: custom:liquid-home-light-card
entity: light.kitchen_lights
```

Options named `colour` use the British spelling, in every Liquid card.

Twelve more cards came with 1.0. They are in the card picker too:

| Picker name | Type |
|-------------|------|
| "Liquid Home person card" | `custom:liquid-home-person-card` |
| "Liquid Home chips" | `custom:liquid-home-chips` |
| "Liquid Home heading" | `custom:liquid-home-heading` |
| "Liquid Home entity card" | `custom:liquid-home-entity-card` |
| "Liquid Home vacuum card" | `custom:liquid-home-vacuum-card` |
| "Liquid Home mower card" | `custom:liquid-home-mower-card` |
| "Liquid Home valve card" | `custom:liquid-home-valve-card` |
| "Liquid Home update card" | `custom:liquid-home-update-card` |
| "Liquid Home weather card" | `custom:liquid-home-weather-card` |
| "Liquid Home camera card" | `custom:liquid-home-camera-card` |
| "Liquid Home picture card" | `custom:liquid-home-picture-card` |
| "Liquid Home to-do card" | `custom:liquid-home-todo-card` |

See the pages of the [person card](/cards/person), [chips](/cards/chips), [heading](/cards/heading), [entity card](/cards/entity), [vacuum card](/cards/vacuum), [mower card](/cards/mower), [valve card](/cards/valve), [update card](/cards/update), [weather card](/cards/weather), [camera card](/cards/camera), [picture card](/cards/picture) and [to-do card](/cards/todo).

See the pages of the [light card](/cards/light), [cover card](/cards/cover), [fan card](/cards/fan), [media card](/cards/media), [sensor card](/cards/sensor), [device card](/cards/device), [lock card](/cards/lock), [alarm card](/cards/alarm), [tile](/cards/tile), [badge](/cards/badge) and [room card](/cards/room) for every option.

### The climate cards {#add-climate}

Four more cards, from Liquid Climate, are in the card picker too. They work with `climate`, `water_heater` and `humidifier` entities:

| Picker name | Type | Use |
|-------------|------|-----|
| Liquid Climate | `custom:liquid-climate-card` | Full control for one unit: the [climate dial](/cards/climate-dial) |
| Liquid Climate tile | `custom:liquid-climate-tile` | Compact row, opens the dial as a sheet: the [climate tile](/cards/climate-tile) |
| Liquid Climate badge | `custom:liquid-climate-badge` | Status pill for view badges or a grid: the [climate badge](/cards/climate-badge) |
| Liquid Climate cluster | `custom:liquid-climate-cluster` | Every unit in one card, grouped by floor or area: the [climate cluster](/cards/climate-cluster) |

```yaml
type: custom:liquid-climate-card
entity: climate.living_room
```

The climate dial editor has four tabs: Setup, Sensors, Controls and Look. Each section of every climate editor has a help link to its docs. The Liquid Home tile, badge and room card also open climate entities, see [Liquid Home tile](/cards/tile). Climate sensors are found on the device family of the unit, see [Climate sensors](/climate-sensors). Extra rows under the dial are set with [status rows](/climate-status-rows).

<img class="light-only" src="/media/climate-editor-light.png" alt="The climate dial editor with the Setup, Sensors, Controls and Look tabs" loading="lazy">
<img class="dark-only" src="/media/climate-editor-dark.png" alt="The climate dial editor with the Setup, Sensors, Controls and Look tabs" loading="lazy">

## Moving from Liquid Climate {#moving-from-climate}

The climate dial, tile, badge and cluster cards of [Liquid Climate](https://github.com/decibel95/liquid-climate) now live in Liquid Home, from 0.8. The card types are unchanged (`custom:liquid-climate-card`, `custom:liquid-climate-tile`, `custom:liquid-climate-badge` and `custom:liquid-climate-cluster`), so your dashboards keep working and your YAML stays as it is.

1. Install or update Liquid Home, as above.
2. Remove Liquid Climate. Under Settings, Dashboards, three dots, Resources, delete the old `liquid-climate.js` resource (`/local/liquid-climate.js` or `/local/community/liquid-climate/liquid-climate.js`). If you installed it from the Marketplace or HACS, remove the Liquid Climate entry there as well.
3. Reload the browser.

If both files are loaded, nothing breaks: the one that loads first defines the cards and the other leaves them alone, without errors. You then see the older code until you remove the old resource.

The shared parts (the glass, the pill, the sheet, the font and the shared translations) live in the [liquid-core](https://github.com/decibel95/liquid-core) library. It comes from npm as [@decibel95/liquid-core](https://www.npmjs.com/package/@decibel95/liquid-core) and is bundled into `liquid-home.js`, so there is nothing extra to install.
