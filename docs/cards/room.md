# Room card {#room}

One glass card for a room: a header with a power button, one tile per light (and, if you want, per cover, fan and media player) and a strip to control the selected one. Type: `custom:liquid-home-room`. In the card picker it is called "Liquid Home room".

<img class="light-only" src="/media/room-light.png" alt="The room card in light glass" loading="lazy">
<img class="dark-only" src="/media/room-dark.png" alt="The room card in dark glass" loading="lazy">

```yaml
type: custom:liquid-home-room
source: area
area: living_room
```

## Behavior {#room-behavior}

- A room takes climate, water heater and humidifier entities only when `domains` includes `climate`, `water_heater` or `humidifier` (the default is lights only). Their tile shows the current figure and the state word. A climate member has no controls in the strip: the name button in the strip opens the [climate dial](/cards/climate-dial) in the sheet. Selecting the tile does not.
- The title is `title`, else the name of the area, else `Lights`. The header also reads how many are on. A room with only lights reads `1 of 3 on`. A room with a cover, a fan or a media player reads `3 of 5 active`: lights that are on, covers that are open or moving, fans that are on, and media players that are playing or buffering (a player that only switches on and off counts when it is on).
- By default the room shows lights only, as before. Choose what it shows with `domains`, see [Domains](#room-domains).
- Tap a tile to select that entity. The strip below shows its name and status and the quick controls of its kind: for a light White and Colour buttons when it supports them and brightness steppers (10 % per press); for a cover Open, Stop and Close and 10 % steps; for a fan power, Oscillate and Slower and Faster speed steps; for a media player Previous, Play or Pause and Next (each when the player supports it) and volume steps of 5 %. Direction and presets stay on the [fan card](/cards/fan). Mute, Source, Sound mode and Power stay on the [media card](/cards/media): an off player is turned on from its sheet.
- The name in the strip, and the White and Colour buttons, open the card of that entity ([light](/cards/light), [cover](/cards/cover), [fan](/cards/fan) or [media](/cards/media)) as a sheet. The sheet has a history button next to the close button that opens the Home Assistant history for that entity.
- A media player tile shows the volume in percent while the player is on and can set its volume, otherwise the state word, with the tile status line under it. The speaker is tinted while it plays. A tile has no artwork. Media players send their changes through the same writer as the media card, so the strip, the tile and the sheet share one queue.
- A cover or a fan tile shows the position or speed, `Open`, `Closed`, `On` or `Off`, and a door icon for doors, garage doors and gates. Covers and fans in the strip send their changes the same way as on the tile, and share one writer with the tile and the sheet, so their steps are collected into one call.
- The header power button is for the lights of the room: it turns them off when any is on, and on otherwise, in one service call. With a power entity, its state decides. See [Power entity](#room-power-entity). A room without the `light` domain has no power button.
- With `source: area` the card lists every light, cover, fan and media player (of the domains you chose) in that area, whether the entity or its device is assigned to it, hidden and disabled entities excluded. A media player without an area (many demo and custom players have none) is not listed, see [Troubleshooting](/troubleshooting#troubleshooting-room). A card with no area and no entities shows a placeholder that asks you to choose an area. An area without any entity of the chosen domains reads `No devices in this area.` (`No lights in this area.` for a lights-only room).

### Compact layout {#room-compact}

`layout: compact` turns the card into one tile for a home overview, a row of rooms you tap to open. The default, `layout: full`, is the card above and is unchanged.

<img class="light-only" src="/media/room-compact-light.png" alt="The compact room card in light glass: the living room tile with temperature, humidity and a wet floor alert, the same tile without figures, a room with every light off, the tile in a half width column, and tiles filling grid cells of 1 and 2 rows: the alert as a button in row 1, a list room with temperature and humidity sensors, and an area with no sensors" loading="lazy">
<img class="dark-only" src="/media/room-compact-dark.png" alt="The compact room card in dark glass: the living room tile with temperature, humidity and a wet floor alert, the same tile without figures, a room with every light off, the tile in a half width column, and tiles filling grid cells of 1 and 2 rows: the alert as a button in row 1, a list room with temperature and humidity sensors, and an area with no sensors" loading="lazy">

```yaml
type: custom:liquid-home-room
area: living_room
layout: compact
navigation_path: /lovelace/living-room
```

- The tile shows the area icon (never tinted), the room name with a chevron and, only while at least one light is on, `2 of 3 on` under it. Only lights are counted. With every light off, or without lights, there is no second line.
- Temperature and humidity (from the area sensors, see above) sit in a second row, 13 px in the secondary colour, and at most one alert pill: the most severe alert of the room. A binary sensor alert counts first, then a triggered alarm or a jammed lock, then an unlocked lock. The glyph takes the alert or warn colour. A tap on the pill opens that sensor, alarm or lock card in the sheet. `show_sensors: false` removes the figures and the sensor alert.
- A power button on the right, only when the room has lights (or a power entity). It acts as the power button of the full card: one call turns every available light on or off. It is tinted in the neutral colour while a light is on, and that is the only accent of the tile. Its label is `Turn on the lights in <room>` or `Turn off the lights in <room>`, and it is a toggle (`aria-pressed`).
- The tile fills its cell in the Home Assistant layout (the card's layout settings in the dashboard editor). **Rows 1** gives the tile of 56 px: one row, no figures. **Rows 2** gives the tile of 120 px with the figures in the second row. **Rows auto** keeps the natural height: 56 px without figures and alert, 120 px with either. The card allows at most 2 rows (`max_rows: 2`): a saved 3 or higher is set back to 2. A tile under 282 px wide uses the small head of the 56 px tile, also at 120 px. Inside a stack or grid card (`horizontal-stack`, `vertical-stack`, `grid`) the card is not in a cell of its own: it keeps the natural height there, also when a taller card next to it stretches the row.
- At rows 1 an active alert is a button of 44 px in the first row (the same card as the pill opens, named `<alert>, <state>`): left of the lights button on a full tile, at the end of a half tile, where the area icon stays the lights button. Under 130 px wide the alert takes the place of the lights button, so it stays visible; the lights are then in the sheet of the room.
- In a narrow column (a tile under 250 px wide, half a section or a phone) the area icon becomes the lights button, the power button on the right is gone, the second line reads `2 of 3` and the alert shows its glyph only. The humidity stays as long as temperature and humidity (about 122 px) and the alert button (52 px) fit in the second row, which is the tile width less 26 px; otherwise the alert goes first and only the temperature stays. There are no fixed widths: with the alert the humidity needs a tile of 200 px, without it 148 px.
- An area room with `show_sensors` on and no figures and no alert reads `No sensors` in the second row at rows 2. A list room has no area sensors: it shows figures only when you choose `temperature_entity` or `humidity_entity`, and without one its second row stays empty, without text.
- Tapping the tile goes to `navigation_path`, see [Navigation path](#room-navigation-path). The tile is named `<room>, open room`.
- The tile is `custom:liquid-home-room` like the full card: `source`, `area`, `entities`, `domains`, `exclude` and `power_entity` mean the same. Only lights count in the tile, whatever `domains` says.

### Temperature, humidity and alerts {#room-sensors}

With `source: area` the card reads the sensors of the area (the entity or its device is in the area, hidden and disabled ones left out):

- Under the title it shows the temperature and then the humidity, each with its icon. When the area has several sensors of one kind, it shows the average of the sensors that share the most common unit, the others are ignored. Temperature has one decimal, humidity none. An area without such a sensor has no line.
- Each binary sensor of the area that is on and in a danger class (battery, carbon monoxide, gas, glass break, heat, lock, moisture, problem, safety, smoke, sound, tamper) gets a chip under the header, with its name and state word and the icon in the `alert` colour. A tap opens the [sensor card](/cards/sensor) as a sheet. No alert, no chips.
- Area rooms also show a chip for an alarm panel that is triggered (`alert`), a lock that is jammed (`alert`) and a lock that is unlocked (`warn`), with its name and state word. A tap opens the [lock card](/cards/lock) or [alarm card](/cards/alarm) as a sheet. Locks, alarm panels and the switch family are never room tiles.
- Sensors are not room tiles and do not count in `3 of 5 active`. A room made from a list of entities (`source: list`) has no area sensors and takes no sensor in `entities`; it gets a sensor line only when you choose the sensors yourself, see [Choose the sensors](#room-sensor-entities).
- With a list of areas (see [Several areas](#room-areas)) the average spans the sensors of all of them, with the same most-common-unit rule, and the alert chips cover all of them.
- Turn the temperature and humidity line and the binary-sensor alert chips off with `show_sensors: false`. The lock and alarm chips stay: area rooms always show those.

## Options {#room-options}

| Option | Default | Description |
|--------|---------|-------------|
| `title` | area name | Title in the header |
| `domains` | `[light]` | What the room shows: any of `light`, `cover`, `fan`, `media_player`, `climate`, `water_heater` and `humidifier`. Lights only when missing |
| `source` | inferred | `area` or `list`. When missing: a list of entities gives `list`, otherwise `area`. The editor always writes it |
| `area` | | With `source: area`, the area id, or a list of area ids for one open space, see [Several areas](#room-areas) |
| `entities` | | With `source: list`, the entities in order. Each must be of a domain in `domains`. Each item is an entity id, or `entity` plus an optional `name` |
| `show_sensors` | `true` | The temperature and humidity line under the title (both sources) and, in area rooms only, a chip for each binary-sensor alert. `false` hides them, but not the lock and alarm chips |
| `temperature_entity` | | A temperature sensor whose value the line shows instead of the area average. Both sources, see [Choose the sensors](#room-sensor-entities) |
| `humidity_entity` | | A humidity sensor whose value the line shows instead of the area average. Both sources |
| `exclude` | `[]` | Entities left out, for both sources. The editor sets it with the per-light switches of an area card |
| `layout` | `full` | `full` or `compact`. Compact is one tile for a home overview, see [Compact layout](#room-compact) |
| `navigation_path` | | Compact only: the path a tap on the tile goes to, for example `/lovelace/living-room`. Without it the tap opens the first device in the sheet |
| `power_entity` | | A light entity, normally a light group. It must exist. Lights only: ignored in a room without lights |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

```yaml
type: custom:liquid-home-room
title: Living Room
source: list
power_entity: light.living_room_lights
entities:
  - light.ceiling_lights
  - entity: light.living_room_rgbww_lights
    name: Sofa
```

A room with lights, covers, fans and media players from one area:

```yaml
type: custom:liquid-home-room
area: living_room
domains: [light, cover, fan, media_player]
```

### Several areas {#room-areas}

An open space can span more than one area: list them under `area`. The room then holds the entities of all of them, in the same domain order and sorted as for one area, and an entity that sits in two of the areas is counted once. `exclude`, the temperature and humidity average, the alert chips and the lock and alarm chips all cover every listed area. Without `title` the header shows the name of the first area in the list, and the compact tile uses the first area's icon. A plain string is still one area, and the editor writes a list of one area as a string.

```yaml
type: custom:liquid-home-room
area: [living_room, kitchen, dining_room]
domains: [light, cover]
```

### Choose the sensors {#room-sensor-entities}

`temperature_entity` and `humidity_entity` name the sensor whose value the line shows instead of the area average, with the sensor's own unit. Temperature has one decimal and humidity none, unless the sensor has its own display precision (the entity setting "Display precision"), which then wins. A sensor that is unavailable, unknown or not a number leaves that item out of the line. They work for both sources, so a room made from a list of entities can have a sensor line as well. They are not room tiles. The alert and lock chips stay area only. `show_sensors: false` hides the line.

```yaml
type: custom:liquid-home-room
source: list
entities:
  - light.ceiling_lights
  - light.sofa
temperature_entity: sensor.living_room_temperature
humidity_entity: sensor.living_room_humidity
```

## Editor groups {#room-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The power entity and the entity you add to a list show Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field. The area is a plain list.

### Layout {#room-layout}

Full (the default) or Compact: one tile for a home overview, see [Compact layout](#room-compact). Choosing Full removes `layout` again. Option: `layout`.

### Navigation path {#room-navigation-path}

Shown with Compact only. A tap on the tile goes to this Home Assistant path, for example `/lovelace/living-room` or `/dashboard-home/living-room`, without reloading the page. It works with a path on your own Home Assistant only, an address on another site is refused with a message. Empty: the tap opens the card of the first member in the sheet, as the name in the strip of the full card does, and nothing happens in a room without members. The editor trims the path and removes `navigation_path` when it is empty or when you switch back to Full. Option: `navigation_path`.

### Domains {#room-domains}

Lights, Covers, Fans and Media players: what the room shows. Lights only by default. At least one stays picked. With `source: list`, switching a domain off removes the listed entities of that domain, since the card would refuse them. Option: `domains`.

### Source {#room-source}

`area` takes every light in an area, `list` takes the lights you name, in the order you give. Option: `source`. Switching to `list` starts from the lights the area has now, and switching back returns to the area you had.

### Area and lights {#room-lights}

With `source: area` the editor shows an area select, a select with a Remove button for each further area, and a select to add another area (see [Several areas](#room-areas)), then one switch per entity of the chosen domains in that area. Switching one off adds it to `exclude`. Options: `area`, `exclude`.

With `source: list` each entity is a row with a name field (option `name` of the entry, empty uses the light name), Up and Down buttons to change the order, and Remove. Add an entity in the text field below the rows: it suggests entities of the chosen domains and accepts only existing ones that are not already listed. Options: `entities`.

### Temperature, humidity and alerts {#room-show-sensors}

A switch for the sensor line ("Show temperature and humidity" in a list room) and, in an area room, the binary-sensor alert chips too ("Show temperature, humidity and alerts"). The lock and alarm chips are always shown. Above it, the temperature and humidity sensor pickers replace the area average, see [Choose the sensors](#room-sensor-entities). The temperature picker offers the sensors with device class temperature, and sensors without a device class whose unit is °C, °F or K. The humidity picker offers the sensors with device class humidity, and sensors without a device class whose unit is %. YAML accepts any sensor. Shown for both sources. Options: `show_sensors`, `temperature_entity`, `humidity_entity`.

### Power entity {#room-power-entity}

Optional light group for the header button. It applies to lights only, so it is ignored in a room without lights and the editor hides it then. With it the button sends one `light.turn_on` or `light.turn_off` to that group. Without it, one call goes to all available lights of the card. A power entity is left out of the tiles of an area card, since the button already stands for it. Option: `power_entity`.

### Cards the room opens {#room-opens}

The editor ends with a hint. A tile in this room opens its card with the tile's name and this look only. Modes, effects, presets, sources and write hold are not passed on: set them on a [tile](/cards/tile#tile-card-controls) card of the same entity instead.

### Look {#room-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
