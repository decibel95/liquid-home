# Liquid Home

Liquid glass cards for Home Assistant lights, covers, fans, media players, sensors, devices, switches, locks, alarms, people, vacuums, lawn mowers, valves, updates, weather, cameras, pictures, to-do lists, numbers, selects, climate, water heaters and humidifiers. Twenty-seven cards: a light card, a cover card, a fan card, a media card, a sensor card, a device card, a lock card, an alarm card, a person card, a vacuum card, a lawn mower card, a valve card, an update card, a weather card, a camera card, a picture card, a to-do card, an entity card, a chips row, a heading, a tile, a badge and a room card, plus the climate dial, climate tile, climate badge and climate cluster (moved in from Liquid Climate).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/hero-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/hero-light.png">
  <img src="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/hero-light.png" alt="The Liquid Home light, cover, fan and media cards on top; below them tiles including a number and a select, badges including a person with a picture, a vacuum and a number, a sensor card and a device card; on the right the room card" width="900">
</picture>

<sub>Top row: light card, cover card, fan card and media card. Below: tiles (with a number and a select), badges (a person with a picture, a vacuum and a number), the sensor card and the device card, and on the right the room card.</sub>

Requires Home Assistant 2025.1 or newer.

<!-- ha-marketplace:exclude-start -->
## Install

[![Open in Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=decibel95&repository=liquid-home&category=plugin)

**Home Assistant Marketplace (2026.11 and newer).** Open Settings, Marketplace, search for **Liquid Home** and install it. The dashboard resource is added for you.

**HACS (older versions).** Search for **Liquid Home** in HACS, download it and reload the browser.

**If the search does not find it.** Add `https://github.com/decibel95/liquid-home` from a link (Marketplace: **Add from link**, type Dashboard) or as a custom repository in HACS (three dots, Custom repositories, category Dashboard).

**Manual (last resort).** Download `liquid-home.js`, `liquid-inter.woff2` and `liquid-inter-OFL.txt` from the [latest release](https://github.com/decibel95/liquid-home/releases/latest) into `/config/www/liquid-home/`. Under Settings, Dashboards, three dots, Resources, add `/local/liquid-home/liquid-home.js` as a JavaScript module and hard refresh. If the card does not update, see [Troubleshooting](https://decibel95.github.io/liquid-home/troubleshooting).
<!-- ha-marketplace:exclude-end -->

## What is in it

- Climate, water heaters and humidifiers: a dial with a temperature ring and a fan ring, a tile, a badge and a cluster that shows every unit in the house by floor or area. They find the sensors of the unit by themselves (humidity, outdoor temperature, energy, Daikin Onecta's cloud limit, radiator valve battery and opening), send few service calls and also speak Polish. They came from Liquid Climate, the same YAML works, see [Moving from Liquid Climate](https://decibel95.github.io/liquid-home/getting-started#moving-from-climate). The Liquid Home tile, badge and room card open climate entities too.
- Sensors: the value, a line of the last 24 hours you can scrub to read a past value, and colours for thresholds and low batteries.
- Devices: every entity of one device in sections, with the battery in the header.
- Locks and alarms: a lock card with Open door and a code field, an alarm card with the arm modes and a keypad. The code is never stored.
- People, chips and headings: a person card with the picture, the zone and the phone battery, a chips row, and a heading with a title and figures or badges on the right.
- Entity card: toggles, buttons, scripts, values, timers and counters as tiles.
- Appliances: vacuum, lawn mower, valve and update cards. The update card installs with progress and opens the release notes.
- Weather: the clock, the conditions, rain in the next hour, an hourly strip and the daily forecast, at the full width of a section.
- Cameras and pictures: a camera card with a snapshot or the live stream, and a picture card for an image or an image entity with a state badge.
- To-do: a list card with due dates, check, add and remove, and a Completed section.
- Room compact and fan modes: the room card can be one tile for a home overview (`layout: compact`), and the climate cluster and tile have an optional fan mode row (`show_fan_modes`).
- Tile: two sizes (compact is one grid row), a slider for brightness, position and volume, plus and minus steps for numbers (the slider sets numbers too, and is a thin bar on a compact tile), a choice list for selects, your own tap, hold and double tap actions, and switches, scripts, scenes, locks and alarm panels. Pick the [Row control](https://decibel95.github.io/liquid-home/cards/tile#tile-controls) (slider, steps or none) and set the options of the card the tile opens with `card_controls`.
- Badge: any entity. People with their picture and zone, vacuums, number and select helpers, and every other domain as a plain state badge. Choose what the pill shows (name, state, icon, picture), pick an icon and a colour, and lay the badges out in the header of a sections view, where the row can [wrap or scroll sideways](https://decibel95.github.io/liquid-home/cards/badge#badge-header) (`badges_wrap: scroll`).
- Free values: any whole number of seconds from 0 to 3600 for how long a sent value stays on screen ([`write_hold`](https://decibel95.github.io/liquid-home/cards/tile#tile-write-hold)) and any [blur](https://decibel95.github.io/liquid-home/theming#theming-blur) strength (`blur`).
- Six languages: English, Dutch, German, French, Spanish and Italian (the climate cards also Polish), see [Languages](https://decibel95.github.io/liquid-home/languages).
- Tile, badge and room card show sensors and alerts too: the room card adds its temperature and humidity under the title.
- A visual editor for every option of every card, with searchable pickers.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/new-cards-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/new-cards-light.png">
  <img src="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/new-cards-light.png" alt="The Liquid Home 1.0 cards on one board: a heading and a row of chips on top; two people, a vacuum, a lawn mower and a picture; a valve, two updates, an entity tile and a timer; a camera and a to-do list" width="900">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/weather-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/weather-light.png">
  <img src="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/weather-light.png" alt="The weather card at the width of a section: the clock, the conditions, rain in the next hour, the hourly strip and the daily forecast" width="488">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/weather-sizes-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/weather-sizes-light.png">
  <img src="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/weather-sizes-light.png" alt="The weather card at 119, 246, 373 and 500 px wide with automatic height: at 119 px the icon above the temperature with the condition and the high and low, from 246 px the clock, the rain, the hourly strip and the daily rows. Below, fixed heights: at 3 rows the 246 and 373 px cards keep the clock and the conditions and drop the rain, the hourly strip and the days that do not fit; at 4 rows the 500 px card keeps the rain block and drops the strip and the days. Last, 500 px with a 12 hour strip: at 4 rows the days and the hours are dropped, at 6 rows only the days, and the strip scrolls" width="720">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/climate-hero-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/climate-hero-light.png">
  <img src="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/readme/climate-hero-light.png" alt="The climate dial, tile, badge and cluster cards" width="720">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/badge-header-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/badge-header-light.png">
  <img src="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/badge-header-light.png" alt="Badges for a person with a picture, vacuums, a number, a select and a heater, then the same badges with the name, state or icon hidden" width="480">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/tile-number-select-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/tile-number-select-light.png">
  <img src="https://raw.githubusercontent.com/decibel95/liquid-home/main/docs/public/media/tile-number-select-light.png" alt="Number and select tiles at the default size and compact: steps, a slider and a choice chip" width="720">
</picture>

## Use

Edit a dashboard, add a card and pick **Liquid Home**. Or in YAML:

```yaml
type: custom:liquid-home-light-card
entity: light.kitchen_lights
```

## Documentation

All options, theming, languages and troubleshooting: [decibel95.github.io/liquid-home](https://decibel95.github.io/liquid-home/).

## On the roadmap

What we plan next. Plans can change.

**1.0 is out.** The person, chips, heading, entity, vacuum, lawn mower, valve, update, weather, camera, picture and to-do cards are built.

**1.1 is out.** A room can span several areas, the weather card scales with its width and shows rain without a recipe, vacuum fan speeds are readable and the compact room tile fills its grid cell.

**Next.** A calendar card, and siren and remote cards only if wanted.

Missing something? Feature requests and ideas are welcome: [open an issue](https://github.com/decibel95/liquid-home/issues/new/choose).

## Liquid family

<!-- When a new Liquid repo is created, add its row to this table in every Liquid README. -->

| Project | What it is |
| --- | --- |
| [Liquid Climate](https://github.com/decibel95/liquid-climate) | Moved into Liquid Home from 0.8: the climate, water heater and humidifier cards live there now |
| **Liquid Home** (this repo) | Glass cards for lights, covers, fans, media players, sensors, devices, switches, locks, alarms, people, vacuums, lawn mowers, valves, updates, weather, cameras, pictures, to-do lists, numbers, selects, climate, water heaters and humidifiers (Home Assistant, HACS) |
| [Liquid Mist](https://github.com/decibel95/liquid-mist) | Optional Home Assistant theme that goes with the Liquid cards (HACS, Themes) |
| [liquid-core](https://github.com/decibel95/liquid-core) | Shared design library behind the Liquid cards (npm) |

## License

[MIT](LICENSE). The Liquid Inter font is under the SIL Open Font License 1.1 and the Lucide icons under the ISC license, see [NOTICE](NOTICE).
