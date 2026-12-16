# Changelog

All notable changes to Liquid Home. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

<!-- #region entries -->
## 1.1.0

### Added
- **Room card, several areas in one room** ([room card](https://decibel95.github.io/liquid-home/cards/room#room-areas)): `area` also takes a list, for an open space such as a living room, kitchen and dining room. The entities, the mean temperature and humidity, and the alerts then cover every listed area. Without `title` the room is named after the first area. A single area works as before.
- **Room card, your own temperature and humidity sensor** ([room card](https://decibel95.github.io/liquid-home/cards/room#room-sensor-entities)): `temperature_entity` and `humidity_entity` show that sensor instead of the mean of the area. They also work in a room with an entity list, which now gets a temperature and humidity line too.
- **Vacuum card, readable fan speeds** ([vacuum card](https://decibel95.github.io/liquid-home/cards/vacuum#vacuum-fan-labels)): fan speeds such as `extra_quiet` show as "Extra quiet", and common ones (quiet, standard, turbo, max and more) are translated. `fan_labels` sets your own name per speed, also in the visual editor.
- **Weather card, scalable** ([width](https://decibel95.github.io/liquid-home/cards/weather#weather-width), [fixed height](https://decibel95.github.io/liquid-home/cards/weather#weather-fixed-height)): the card adapts to its width and never cuts off the condition line. `show_current`, `show_rain`, `show_hourly` and `show_daily` switch the parts on and off, `forecast_hours` takes 1 to 12 hours and `forecast_days` 1 to 10 days. In a card with a fixed height the days drop first, then the hours, then the rain.
- **Weather card, rain without a recipe** ([rain](https://decibel95.github.io/liquid-home/cards/weather#weather-rain), [Buienradar](https://decibel95.github.io/liquid-home/cards/weather#weather-buienradar)): `rain_entity` is a sensor with the total over the window or with a 5 minute `forecast` attribute, `rain_rate_entity` adds the rate and `rain_window` (5 to 120 minutes) sets the window. The card says light, moderate or heavy, or dry, draws a thin meter, and draws bars when the sensor has a forecast attribute. The old rain recipe still works ([legacy](https://decibel95.github.io/liquid-home/cards/weather#weather-legacy)).
- **Room card, compact tile fills its grid cell** ([compact layout](https://decibel95.github.io/liquid-home/cards/room#room-compact)): on a sections dashboard the compact room grows with the grid cell it is in and shows an alert in its first row. Inside a stack card it keeps its natural height.

### Fixed
- **Weather card**: the condition next to the clock was cut off.

### Changed
- **Update card**: the Install chip only shows for update entities that can install. Without it, and without release notes or skip, the second row is left out.
- **Percent and units**: every card now puts the space between a value and its unit the way Home Assistant does in your language ("18%" in English and Dutch, "18 %" in German and French), so chips, headings and the other cards match.

### Docs
- **Theming**: the Liquid Mist section explains where the Liquid Inter font comes from and which font a dashboard without a Liquid card bundle gets.
- **Vacuum card**: Pause shows while cleaning when the robot supports pausing, otherwise Stop.

### Upgrade notes
- On a sections dashboard, compact room tiles without figures grow from 56 to 120 px high. Set the rows to 1 in the layout settings to keep 56 px. A saved `rows` of 3 or more now counts as 2.
- The weather card config moves to version 2 on its own ([from 1.0](https://decibel95.github.io/liquid-home/cards/weather#weather-migration)): `view` is replaced by the `show_*` switches and `precipitation_entity` becomes `rain_entity`.
- On a sections dashboard, a weather card that showed only the hourly strip or only the current weather now starts at 6 columns wide, not 12 (it can go down to 3 columns when the clock, rain, hours and days are all off). Resize it in the layout settings if you want it wider.
- A weather card in YAML without `config_version` counts as a 1.0 config, so `forecast_hours: 0` or `forecast_days: 0` still hides that part.

## 1.0.0

### Added
- **Twelve new cards**, each with a visual editor:
  - **[Person card](https://decibel95.github.io/liquid-home/cards/person)**: the picture of a person with home, a zone name or away, and since when.
  - **[Chips](https://decibel95.github.io/liquid-home/cards/chips)**: a row of badges without a card behind them.
  - **[Heading](https://decibel95.github.io/liquid-home/cards/heading)**: a heading for a dashboard section, with an optional link and badges on the right.
  - **[Entity card](https://decibel95.github.io/liquid-home/cards/entity)**: one tile for every entity that has no Liquid card of its own.
  - **[Vacuum card](https://decibel95.github.io/liquid-home/cards/vacuum)**: start, pause, return to dock and fan speed.
  - **[Lawn mower card](https://decibel95.github.io/liquid-home/cards/mower)**: start, pause and return to dock.
  - **[Valve card](https://decibel95.github.io/liquid-home/cards/valve)**: open and close, and a position slider for valves that report a position.
  - **[Update card](https://decibel95.github.io/liquid-home/cards/update)**: versions, install with progress, skip and release notes.
  - **[Weather card](https://decibel95.github.io/liquid-home/cards/weather)**: the weather now, rain in the next hour, an hourly strip and the daily forecast.
  - **[Camera card](https://decibel95.github.io/liquid-home/cards/camera)**: a live stream or a refreshing snapshot, and full screen.
  - **[Picture card](https://decibel95.github.io/liquid-home/cards/picture)**: a picture from an image, a camera or a URL, with an optional state badge.
  - **[To-do card](https://decibel95.github.io/liquid-home/cards/todo)**: check items off, add new ones and remove them, with due dates.
- **Room card, compact layout** ([room card](https://decibel95.github.io/liquid-home/cards/room)): `layout: compact` makes the room card a small tile. `navigation_path` sets the page a tap on it goes to.
- **Fan modes on the climate cluster and tile** ([cluster](https://decibel95.github.io/liquid-home/cards/climate-cluster), [tile](https://decibel95.github.io/liquid-home/cards/climate-tile)): a row of fan mode buttons for climate entities that offer fan modes. It is off by default: switch on `show_fan_modes`.
- **Liquid Mist**: a separate, optional theme for Home Assistant, in its own [repository](https://github.com/decibel95/liquid-mist). See [Theming](https://decibel95.github.io/liquid-home/theming#theming-mist).
- Translations of every new text in English, Dutch, German, French, Spanish and Italian.

## 0.8.0

### Added
- **The climate cards, now in Liquid Home**: the dial, tile, badge and cluster of Liquid Climate, for climate, water heater and humidifier entities. The card types are unchanged, so the same YAML works. They find the humidity, outdoor temperature, energy and radiator valve sensors of a unit by themselves, and every card has a visual editor with help links to the docs.
- The Liquid Home tile, badge and room card open climate, water heater and humidifier entities.
- Polish for the climate cards. The other cards show English when your profile is Polish.

### Changed
- Liquid Home uses a new version of its shared style library (liquid-core 0.10.0). After updating, reload the browser, or fully close and reopen the Home Assistant app (or clear its frontend cache).
- In Polish, the editors of every card use the shared Polish words for common fields.
- **Coming from Liquid Climate**: install Liquid Home, then remove Liquid Climate and its dashboard resource (`liquid-climate.js`). Your dashboards keep working. If both are loaded, the one that loads first wins and nothing shows an error.

## 0.7.0

### Added
- **Badges for more entities**: people, vacuums, number helpers, select helpers, and any other entity. A person shows its picture and zone, a vacuum its state, a number its value and a select its chosen option. Every other entity shows its state.
- Badge options to hide the name, the state or the icon, to show the entity picture, to pick an icon and to pick a colour.
- **Number tile**: plus and minus buttons, or a slider. With `size: compact` it is a thin bar: drag it sideways to change the value, and a swipe up or down scrolls the page without writing.
- **Select tile**: tap it to open a list of choices. The list opens above the tile when there is no room below. Number and select also work as badges, and a select badge opens the same list.
- **Badges in the header**: a person badge, state-only badges and a name-only navigation badge sit in a header row that scrolls sideways on a phone. A swipe scrolls it and a tap still runs the action.
- Every option of every card is now in the visual editor, with searchable pickers for entities, areas, devices, labels and icons. They use Home Assistant's own pickers when Home Assistant has loaded them, and Liquid's own search field otherwise.
- Write hold and blur take any value in the editor, not only the presets.
- Translations of every new text in English, Dutch, German, French, Spanish and Italian.

### Changed
- Liquid Home uses a new version of its shared style library (liquid-core 0.9.0). After updating, reload the browser, or fully close and reopen the Home Assistant app (or clear its frontend cache).
- The editor now writes a tile's options to `card_controls` when you edit the tile. Existing `controls` maps keep working until then. The tile editor's Controls setting is now called Row control and sits on the new Display tab.
- The `icon_only` badge option still works, but the editor now writes separate switches for the name, state and icon.

### Fixed
- A confirmation before "Show more" or a history link no longer drops you on the dashboard. A history link opened from a Liquid panel opens the history page and stays there.
- After a failed write, a cover shows the position Home Assistant really has, even after several quick changes.
- Text you are typing in the editor is no longer reset when Home Assistant sends an update.
- Choosing a control on the tile no longer wipes the card options.
- The hint in the room card editor now says which options a tile in the room does not pass on.
- Error logs no longer contain raw error data.

## 0.6.0

### Added
- **Lock card**: a glass card for one lock with lock, unlock and open buttons. Locks that need a code show a code field. The code is never stored and is cleared after every send.
- **Alarm card**: a glass card for one alarm panel with the arm modes you pick (home, away, night, vacation, custom) and a keypad for the code. The code is never stored and is cleared after every send.
- Locks and alarm panels in the tile and the badge, and in the sheet. A room shows a chip when a lock is unlocked or an alarm is triggered.
- **Compact tile**: `size: compact` makes a tile one grid row (56 px) high. With `controls: slider`, a compact light, cover or media tile has a slider in the tile itself: a thin bar under the text shows the level and you drag it to change it.
- **Actions** on the tile and the badge: tap, hold and double tap (`tap_action`, `hold_action`, `double_tap_action`), plus `icon_tap_action` for the icon on a tile (`icon_hold_action` and `icon_double_tap_action` work in YAML). Each action can open the sheet or more info, toggle, go to a path, open a URL, call a service or do nothing. Add a confirmation to any of them.
- Tiles and badges for switches, input booleans, automations, scripts, buttons, input buttons and scenes.
- A tile can show more: `controls`, `icon` (a Liquid icon name or an `mdi:` icon), `icon_type`, `show_sparkline`, and `primary_info` and `secondary_info`.
- Editor options for all of this, and a lock card and an alarm card in the card picker.
- The browser back button closes an open sheet.
- New documentation pages for the lock card and the alarm card, and a section on moving from `card_mod` overrides to the new tile options.
- Translations of every new text in English, Dutch, German, French, Spanish and Italian.

### Changed
- The tile of a light, cover, fan, media player or sensor is now 120 px high (it was 96 px): two grid rows, with its controls on a second row. Add `size: compact` for a tile one grid row (56 px) high.
- `tap_action`, `hold_action` and `double_tap_action` on a tile or a badge now run any action you set. Before, only `sheet`, `more-info` and `none` worked and every other value was ignored. A 0.5 dashboard that has other values in these keys will start to run them.
- Liquid Home uses a new version of its shared style library (liquid-core 0.8.0). After updating, reload the browser, or fully close and reopen the Home Assistant app (or clear its frontend cache).
- A touch tap on a tile that has a hold or double tap action no longer sends a click to the cards around it, as in Home Assistant.
- A tap on a tile or badge that opens a confirmation, and Back after it, return you to the button you pressed.

### Fixed
- Empty Source and Sound mode chips on a media player are hidden.
- A failed command shows the fixed text "Command failed" on the card, never the raw error text.
- A tile or badge works again after it is removed from the page and added back.
- Touch taps and long presses no longer fire a stray click into the sheet that opened.
- Escape closes a menu in a media sheet without closing the sheet.
- The line of the sensor and device cards now reads its unit to a screen reader, and the room card and the editors have small fixes (for example, the editors no longer break on a malformed `confirmation`).

## 0.5.0

### Added
- **Sensor card**: the value of a sensor, a line of the last 24 hours (change it with `hours_to_show`) that you can scrub to read a value from the past, and colours for `thresholds`.
- **Device card**: every entity of one device in sections, with the battery in the header.
- Sensors and binary sensors in the tile and the badge. Tiles and badges show times like "in 5 hours".
- Room card: the temperature and humidity of the room under its name, and a chip for each alert. Turn this off with `show_sensors`.

### Changed
- Liquid Home uses a new version of its shared style library (liquid-core 0.7.0). After updating, reload the browser, or fully close and reopen the Home Assistant app (or clear its frontend cache).

## 0.4.1

### Fixed
- Light groups: tap a light's chip to switch that light on or off. Long press the chip to open that light. In a sheet, the sheet then shows that light.
- No blue box flashes over a button when you tap it on Android.
- A scroll that starts on an on/off switch no longer flips it.
- The close, history and other header buttons of a sheet now press in when you tap them, like the power button.
- The hover shade on a name in a room card and on the rows of the Source and Sound mode lists no longer stays after a tap.
- Dragging the mouse out of a sheet no longer closes it.
- Media card in a sheet: with the Source or Sound mode list open, a tap on another button now reaches that button. A tap anywhere else now closes the list.
- A long badge value is cut short with an ellipsis inside the badge.
- A very large `write_hold` no longer ends the hold at once. It is capped at 3600 seconds (one hour).

## 0.4.0

### Added
- **Media card** for media players: the artwork blurred behind the glass, play and pause, previous and next, a volume pill with mute, a position bar you can drag, and lists for Source and Sound mode.
- Media players in the tile, the badge and the room card. A room shows them when you add `media_player` to `domains`.
- Shuffle and repeat in the sheet of a media player, next to the history button.

### Fixed
- A tile whose entity changes to another kind of device while its sheet is open now shows the right card.
- The value on a tile no longer touches the step buttons at 100%.

## 0.3.0

### Added
- **Cover card**: a glass card for one cover with a position pill and Open, Stop and Close buttons. It also handles tilt, covers that only toggle (a garage door) and covers that report no position.
- **Fan card**: a glass card for one fan with a speed pill that snaps to the speeds of the fan, power, oscillate and direction buttons, and a preset chip (hide it with `controls.presets`).
- Covers and fans in the tile, the badge and the room card. A room shows lights only unless you pick more with `domains`.
- A history button in the sheet of covers and fans, as for lights.
- An "Open in Home Assistant" button in the README, to add Liquid Home to your Home Assistant in one click.

### Changed
- The light card header shows a small device icon next to the name.
- The room card header reads "3 of 5 active" when the room has covers or fans. Rooms with only lights still read "3 of 5 on".

### Fixed
- A long badge name no longer makes the page wider than the screen on a narrow phone. It is cut short with an ellipsis, and `name` shortens it.

## 0.2.2

### Changed
- A shorter README: screenshots, how to install, and a link to the documentation. All card options now live on the documentation site. The cards themselves are unchanged.

## 0.2.1

### Changed
- A full README with screenshots of every card, installation steps for the Home Assistant Marketplace, HACS and a manual install, and every card option. The cards themselves are unchanged.

## 0.2.0

### Added
- The light sheet has a history button next to the close button. It closes the sheet and opens the Home Assistant history for that light.
- Liquid Home now ships the Inter font with the card, so cards look the same on every device. No internet connection needed.
- Manual installs: copy the new files `liquid-inter.woff2` and `liquid-inter-OFL.txt` from the release into the same folder as `liquid-home.js`. With HACS this happens on its own.

## 0.1.1

This is the first release of Liquid Home. Version 0.1.0 was tagged but never released because of a build setup problem.

The first version of Liquid Home: glass cards for your Home Assistant lights.

### Added
- **Light card**: a glass card for one light. It shows only what your light supports.
- Brightness, white (colour temperature) and colour modes, with buttons to switch between them. Pick the modes you want with `controls.modes`.
- Effects: a chip to choose a light effect, when the light has any (hide it with `controls.effects`).
- Values you send stay on screen while Home Assistant catches up, so the control does not jump back. Set how long with `write_hold`.
- **Tile**: a compact glass row for one light, with a power button, the status and brightness steppers. Tap the name to open the light card, the standard Home Assistant dialog, or nothing (`tap_action`).
- **Badge**: a small pill with the light's icon, name and value, or only a round icon with `icon_only`. Tap opens the standard Home Assistant dialog by default (`tap_action`).
- **Room card**: all the lights of a room in one card, with a power button for the whole room, a tile per light and quick controls for the selected light. Fill it from a Home Assistant area or from your own list of lights, and leave lights out with `exclude`.
- A visual editor for every card, so you never have to write YAML.
- Available in English, Dutch, German, French, Spanish and Italian. The cards follow your Home Assistant language.
- Light and dark glass that follows your Home Assistant theme, with options for the glass, the blur and the motion (`look`).
- Install with HACS as a custom repository, or by hand. Requires Home Assistant 2025.1.0 or newer.
<!-- #endregion entries -->
