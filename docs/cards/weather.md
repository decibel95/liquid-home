# Weather card {#weather}

Glass card for one weather entity: a clock with the date, the condition and temperature now, the rain, an hourly strip and the daily forecast. Every part has its own switch, and the card draws what fits its width. Type: `custom:liquid-home-weather-card`. In the card picker it is called "Liquid Home weather card".

<img class="light-only" src="/media/weather-light.png" alt="The weather card in light glass at the width of a section: the clock, the conditions, rain in the next hour, the hourly strip and the daily forecast, next to the card without a clock and a night card without a clock, with a scrolling hourly strip and two daily rows" loading="lazy">
<img class="dark-only" src="/media/weather-dark.png" alt="The weather card in dark glass at the width of a section: the clock, the conditions, rain in the next hour, the hourly strip and the daily forecast, next to the card without a clock and a night card without a clock, with a scrolling hourly strip and two daily rows" loading="lazy">

<img class="light-only" src="/media/weather-sizes-light.png" alt="The weather card at 119, 246, 373 and 500 px wide with automatic height: at 119 px the icon above the temperature with the condition and the high and low, from 246 px the clock, the rain, the hourly strip and the daily rows. Below, fixed heights: at 3 rows the 246 and 373 px cards keep the clock and the conditions and drop the rain, the hourly strip and the days that do not fit; at 4 rows the 500 px card keeps the rain block and drops the strip and the days. Last, 500 px with a 12 hour strip: at 4 rows the days and the hours are dropped, at 6 rows only the days, and the strip scrolls" loading="lazy">
<img class="dark-only" src="/media/weather-sizes-dark.png" alt="The weather card at 119, 246, 373 and 500 px wide with automatic height: at 119 px the icon above the temperature with the condition and the high and low, from 246 px the clock, the rain, the hourly strip and the daily rows. Below, fixed heights: at 3 rows the 246 and 373 px cards keep the clock and the conditions and drop the rain, the hourly strip and the days that do not fit; at 4 rows the 500 px card keeps the rain block and drops the strip and the days. Last, 500 px with a 12 hour strip: at 4 rows the days and the hours are dropped, at 6 rows only the days, and the strip scrolls" loading="lazy">

```yaml
type: custom:liquid-home-weather-card
entity: weather.forecast_home
```

## Behavior {#weather-behavior}

- **Parts.** The clock (`show_clock`), the date under it (`show_date`), the current weather (`show_current`), the rain (`show_rain`, only with a `rain_entity`), the hourly strip (`show_hourly`) and the daily rows (`show_daily`). Each is on by default and has its own switch. The card's width decides how each part is drawn and which parts fit, see [Width](#weather-width).
- **Head.** The clock (hours and minutes) with the date under it, in your Home Assistant profile's language, time format and time zone (the server's zone or the browser's, as your profile says). On the right: the condition icon, the temperature, the condition word with the feels-like temperature (`Cloudy, feels like 4°`) and today's high and low (`H 8° L 3°`). The condition line is never cut: on a narrow card it wraps over more lines. The condition word is Home Assistant's own, in your language. The clock moves on at the start of every minute.
- **Without the clock** (`show_clock: false`) the head is the card header: the condition icon, the name, the condition line and the temperature.
- **Without the clock and the current weather** the name is the card heading; the other parts stay. When every part is off in YAML (clock, current weather, rain, hours and days), the card turns the current weather back on. There is no error.
- **Rain.** With `rain_entity`: a block with a headline and either twelve bars of 5 minutes or the total over the window with a thin meter, or one line on a narrow card. The card picks the drawing from the sensor. See [Rain](#weather-rain).
- **Hourly strip.** One column per hour: the time (`15:00`, or the hour alone such as `3 PM` in a 12 hour format; the hour that holds now reads `Now`), the icon, the temperature and the chance of precipitation when above 0. Six columns by default, as many as fit up to that count on a narrow card; more than six scroll sideways.
- **Daily rows.** One row per day from today: the day (`Today`, then the short weekday), the icon, the chance of precipitation, the low, a bar from low to high and the high. All bars share one scale, so the days compare at a glance. Today's bar carries a dot at the temperature now. On a narrow card the chance goes first, then the bar.
- **Time zone.** The clock, the hourly times and the days all use the zone your profile picks (the server's zone, or the browser's with `Local`). The daily rows start at today in that same zone, as Home Assistant's own cards do: a browser in another zone than the server can show another `Today` near midnight.
- **Night.** The condition icons follow the sun entity (`sun_entity`, by default `sun.sun`): partly cloudy draws a cloud with the moon after sunset. An hour of the hourly forecast that says whether it is day (`is_daytime`) follows that instead.
- **Colour.** The card is monochrome: icons in the text colour, rain bars, the rain meter and range bars in the neutral, today's dot bright.
- **Unavailable.** An unavailable weather entity dims the conditions, shows `Unavailable` and one row `Weather unavailable`; the clock keeps running. A forecast that Home Assistant does not send shows one row `Forecast unavailable`, for a section the card draws at its size (a narrow card without the hourly strip says nothing about the hourly forecast).
- **Tap and hold.** A tap on the conditions opens the weather entity's more-info dialog, or runs `tap_action`; a hold runs `hold_action` (nothing by default). Without the clock the header is the target.

### Width {#weather-width}

The card follows its own width (not the screen's). Every number below is the card width in px; a wider card never hides a part that a narrower one shows. In a sections view 3 columns are 119 px on a desktop and 84 on a phone, 6 columns 246 and 175, 9 columns 373 and 267, 12 columns 500 and 358.

| Card width | What changes |
|------------|--------------|
| below 100 | Only the condition icon and the temperature. The condition line is in the screen reader label, with what a tap opens; a tap does what it does at any width |
| 100 to 129 | No clock: the icon and temperature, the condition line and the high and low, one under the other |
| from 130 | The clock, about 28 % of the content width (40 to 60 px), with the conditions next to it |
| below 200 | A smaller padding (14 instead of 22 px) and corner |
| from 170 | The daily rows: day, icon, low and high. Today reads short (`Vand.` in Dutch), screen readers hear the full word |
| from 172 | The hourly strip: columns of at least 48 px, as many as fit up to `forecast_hours`, at least 3. More than 6 hours scroll sideways at the full count |
| from 230 | The rain as one line, with the short window (`Rain 2 h 3.4 mm`) |
| from 234 | The daily rows gain the range bar, and today reads in full |
| from 244 | The date under the clock |
| from 294 | The daily rows gain the chance column; the rain line uses the long window (`Rain next 2 hours 3.4 mm`) |
| from 300 | The temperature now at 28 px (24 below) |
| from 302 | The rain block |

At 12 columns and wider the card stays one column of parts, as in 1.0. In a sections view the card asks for 6 columns when only the current weather is on (3 at the least), and for 12 with the days or the rain (6 at the least); its height is the content's own (`rows: auto`, at least 3 rows).

### Fixed height {#weather-fixed-height}

When you set the card's rows to a number in the layout editor and the content does not fit, the card drops parts in this order until it fits: the days, then the hours, then the rain block becomes its one line, then the rain line, and last the date. The head and the current weather always stay. A new size, new data or another option starts again from everything shown.

### Where the forecast comes from {#weather-forecast}

The card subscribes to Home Assistant's forecast (`weather/subscribe_forecast`) for the types it draws and redraws when the provider sends a new one. It never polls and never reads a `forecast` attribute of the weather entity.

- The hourly strip uses the `hourly` forecast.
- The daily rows use the `daily` forecast. A weather entity that only offers `twice_daily` gets one row per day: the day part gives the high and the icon, the night part the low.
- A forecast type the entity does not offer is left out. When the entity offers none of the types the card draws at its size, the card shows `Forecast unavailable`.
- The subscriptions end when the card leaves the page, when the entity changes and when an option changes what the card draws.

### Rain {#weather-rain}

The rain needs a sensor and no recipe. Set `rain_entity` and the card picks the drawing itself.

| Option | What it is |
|--------|------------|
| `rain_entity` | A sensor with the total rain in mm (or in) over the window, or a sensor with a `forecast` attribute in 5 minute steps |
| `rain_rate_entity` | Optional. A sensor with the average rain in mm/h (or in/h) |
| `rain_window` | The period the total covers, in whole minutes from 5 to 120. Default 60 |

#### How the card chooses {#weather-rain-choice}

| `rain_entity` has | The card draws | Window |
|-------------------|----------------|--------|
| a `forecast` attribute in 5 minute steps, 12 or more ([format](#weather-legacy)) | bars, as in 1.0 | fixed: the next hour |
| only a state in mm or in | a headline with the total | `rain_window` |
| the same, plus `rain_rate_entity` | the same, with the average on the right | `rain_window` |
| another unit, or nothing usable | nothing (the rain is hidden) | |

From 302 px card width the rain is a block. Narrower, down to 230 px, it is one line: a drop, the text and (for a total) the amount. Below 230 px the rain is hidden. For bars the one line is the headline (`Rain from 14:50, moderate`) without a total.

#### Words and meter {#weather-rain-words}

The rate is `rain_rate_entity` when it is set and has a number above 0, else the total divided by `rain_window` in hours (3.4 mm over 2 hours is 1.7 mm/h). The two sensors update apart: a rate of 0 next to a total above 0 is not read as dry, and the average figure is left out then.

- Word: light below 2.5 mm/h, moderate from 2.5, heavy from 10.
- Meter: a thin bar that fills with `log10(1 + rate) / log10(11)`, full at 10 mm/h and above, the same scale as the height of the bars. The meter is decoration; the words and the figures say the same.
- Dry: a total of 0 reads `Dry next 2 hours` with 0, `no rain expected` and an empty meter. The block stays. Dry comes from the total alone.
- Without `rain_rate_entity` the word and the meter stay, only the average figure on the right goes.

#### Units {#weather-rain-units}

The total is in mm or in, the rate in mm/h or in/h. The card works in mm inside (inches times 25.4, for the words) and shows each figure in the sensor's own unit. Any other unit hides the rain.

#### The window text {#weather-rain-window}

The card writes the window itself, in your language: 60 is `next hour` (short `1 h`), 120 is `next 2 hours` (`2 h`), 45 is `next 45 minutes` (`45 min`). The line uses the long text from 294 px card width, the short one below; the block always uses the long text.

### Buienradar (Netherlands and Belgium) {#weather-buienradar}

The Buienradar integration gives a total in mm and an average in mm/h for a time frame you set in the integration. Point the card at them and set the same window:

```yaml
type: custom:liquid-home-weather-card
entity: weather.home
rain_entity: sensor.precipitation_forecast_total
rain_rate_entity: sensor.precipitation_forecast_average
rain_window: 120
```

`rain_window` must equal the time frame of the Buienradar integration: the card cannot read it from the sensors. Leave out `rain_rate_entity` and the card divides the total by the window.

### Legacy: the rain recipe {#weather-legacy}

Before 1.1 the card needed a template sensor fed by a `rest_command` to the Buienradar rain text service. That sensor still works: `precipitation_entity` in an old config moves to `rain_entity` on its own, and because the sensor has a `forecast` attribute the card draws bars exactly as before. New setups do not need the recipe.

A `rain_entity` draws bars when it is in exactly this format:

| Part | Format |
|------|--------|
| state | The intensity now in mm/h: a number of 0 or more |
| `unit_of_measurement` | `mm/h`, or `in/h` |
| attribute `forecast` | A list of `{datetime, precipitation}` entries |
| `datetime` | An ISO 8601 date and time with a time zone, for example `2026-12-15T13:05:00+01:00` |
| `precipitation` | The intensity in mm/h: a number of 0 or more |
| steps | Exactly 5 minutes from one entry to the next |
| length | 12 or more entries from the entry that holds now; the first entry starts no more than 5 minutes after now |

On a US customary unit system Home Assistant may show a precipitation intensity sensor's state in `in/h`; the card accepts that unit for the state (25.4 mm to the inch), but the `forecast` attribute must stay in mm/h, as Home Assistant does not convert attributes.

The card draws the 12 entries from the one that holds now (one hour). Entries that ended before now are skipped, so a list that is not refreshed hides the block once fewer than 12 entries are left. Anything else (another unit, a text state, an entry without a time zone, a step of 15 minutes, fewer than 12 entries) hides the block.

The bars grow on a logarithmic scale up to 10 mm/h (a full bar); a dry step is a thin tick. The headline names the heaviest step: light below 2.5 mm/h, moderate from 2.5 mm/h, heavy from 10 mm/h.

No integration in Home Assistant core gives this list. The recipe below builds it from Buienradar.

Buienradar's rain text service answers 24 lines of `value|HH:MM` at 5 minute steps for a location in the Netherlands or Belgium. The recipe calls it every 5 minutes and at start with a `rest_command`, then a trigger-based template sensor turns the answer into the format above, with the intensity in mm/h as `10 ^ ((value - 109) / 32)` (the formula of the library Home Assistant's Buienradar integration uses). It uses the latitude and longitude of your home zone.

Put it in a [package](https://www.home-assistant.io/docs/configuration/packages/) (`homeassistant: packages: !include_dir_named packages`) or merge it into `configuration.yaml`, then restart Home Assistant.

```yaml
rest_command:
  lh_buienradar_raintext:
    method: GET
    url: >-
      https://gpsgadget.buienradar.nl/data/raintext?lat={{ state_attr('zone.home','latitude') }}&lon={{ state_attr('zone.home','longitude') }}

template:
  - triggers:
      - trigger: time_pattern
        minutes: "/5"
      - trigger: homeassistant
        event: start
    actions:
      - action: rest_command.lh_buienradar_raintext
        response_variable: rain
    sensor:
      - name: Rain forecast
        unique_id: lh_rain_forecast
        unit_of_measurement: mm/h
        device_class: precipitation_intensity
        state_class: measurement
        state: >-
          {% set v = rain.content.split()[0].split('|')[0] | int(0) %}
          {{ ((10 ** ((v - 109) / 32)) | round(2)) if v > 0 else 0 }}
        attributes:
          forecast: >-
            {% set first = rain.content.split()[0].split('|')[1] %}
            {% set ns = namespace(out=[], prev=-1, d=(-1 if (today_at(first) - now()).total_seconds() > 7200 else 0)) %}
            {% for l in rain.content.split() if '|' in l %}
              {% set v = l.split('|')[0] | int(0) %}
              {% set hm = l.split('|')[1] %}
              {% set m = hm.split(':')[0] | int(0) * 60 + hm.split(':')[1] | int(0) %}
              {% if m < ns.prev %}{% set ns.d = ns.d + 1 %}{% endif %}
              {% set ns.prev = m %}
              {% set t = today_at(hm) + timedelta(days=ns.d) %}
              {% set ns.out = ns.out + [{'datetime': t.isoformat(),
                 'precipitation': ((10 ** ((v - 109) / 32)) | round(2)) if v > 0 else 0}] %}
            {% endfor %}
            {{ ns.out }}
```

Then set the option:

```yaml
type: custom:liquid-home-weather-card
entity: weather.forecast_home
rain_entity: sensor.rain_forecast
```

- **Midnight.** The service gives times without a date. The recipe rolls to the next day when the time of a line is earlier than the line before it, and when the first line is more than 2 hours after now the list started yesterday, so it starts from yesterday's date.
- **Tested on Home Assistant 2026.11** with a live answer from the service. The feed was dry at the time (every value 0), so the sensor read `0` mm/h with 24 entries; rain values and the midnight roll-over were checked with made-up answers.
- The state is a number, so the 255 character limit of a state does not apply; the list is an attribute.
- Outside the Netherlands and Belgium the service has no data, and no other source is known to give this format.

## Options {#weather-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | The weather entity (`weather.*`) |
| `name` | entity name | Name shown in the header when the clock is off |
| `show_clock` | `true` | The clock and the date in the head. `false`: the card header with the name |
| `show_date` | `true` | The date under the clock (from 244 px card width) |
| `show_current` | `true` | The current weather: icon, temperature, condition line, high and low |
| `show_rain` | `true` | The rain; it shows only with a `rain_entity` |
| `show_hourly` | `true` | The hourly strip |
| `show_daily` | `true` | The daily rows |
| `forecast_hours` | `6` | Columns of the hourly strip, 1 to 12; more than 6 scroll |
| `forecast_days` | `7` | Rows of the daily forecast, 1 to 10 |
| `rain_entity` | | A sensor with the total in mm over the window, or with a 5 minute `forecast` attribute (bars). See [Rain](#weather-rain) |
| `rain_rate_entity` | | A sensor with the average in mm/h over the window (optional) |
| `rain_window` | `60` | The window of a total in whole minutes, 5 to 120; set it to the Buienradar integration's time frame |
| `sun_entity` | `sun.sun` | The sun entity the night icons follow. It cannot be removed: clearing it falls back to `sun.sun` |
| `temperature_entity` | | A sensor whose number replaces the weather entity's temperature (the weather's own temperature shows while the sensor has no number) |
| `tap_action` | `more-info` | What a tap on the conditions does: `more-info`, `navigate`, `url`, `perform-action` or `none`, as Home Assistant's actions. See [Tap](#weather-tap-action) |
| `hold_action` | `none` | What holding the conditions does. See [Hold](#weather-hold-action) |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `2` | Written by the editor |

A count that is not a whole number is rounded; a count below 1 or a value that is not a number uses the default, a count above the maximum the maximum. A `rain_window` outside 5 to 120 is kept within it.

### From 1.0 {#weather-migration}

Liquid Home 1.1 moves a 1.0 config (`config_version: 1`) to `config_version: 2` when the card loads it. The move never reads an entity, so nothing breaks:

| 1.0 | 1.1 |
|-----|-----|
| `precipitation_entity` | becomes `rain_entity` (when `rain_entity` is already set, that one stays and the old option goes) |
| `view: hourly` | `show_daily: false` |
| `view: daily` | `show_hourly: false` |
| `view: both` | nothing |
| `forecast_hours: 0` | `show_hourly: false`, the count back to its default |
| `forecast_days: 0` | `show_daily: false`, the count back to its default |

The `view` option is gone. The visual editor saves the new options the next time you change something.

YAML without `config_version` counts as 1.0 too, so `forecast_hours: 0` or `forecast_days: 0` there still hides the strip or the rows. In a `config_version: 2` config a count below 1 is the default instead; use `show_hourly: false` or `show_daily: false`. A `view` pasted into a version 2 config is ignored, and a pasted `precipitation_entity` is read as `rain_entity` when `rain_entity` is not set.

## Editor groups {#weather-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity fields show Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#weather-entity}

The Setup tab. Pick the weather entity. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`. Then the rain: the rain sensor (option `rain_entity`), its average (option `rain_rate_entity`) and the window in minutes (option `rain_window`), see [Rain](#weather-rain). The average and the window are active only for a sensor with a total: without a rain sensor, or for one with a 5 minute forecast (bars, always one hour), they are greyed out. The window field takes a whole number from 5 to 120 and refuses other text (it says so and keeps the saved window); in YAML a value outside that range is kept within it and a fraction is rounded. Last the temperature sensor (option `temperature_entity`) and the sun entity (option `sun_entity`; clearing it falls back to `sun.sun`).

### Display {#weather-display}

The Display tab. A switch per part: Clock (option `show_clock`), Date (option `show_date`, off while the clock is off), Current weather (option `show_current`), Rain (option `show_rain`, only with a rain sensor), Hourly forecast (option `show_hourly`) with 3, 6 and 12 hours (option `forecast_hours`) and Daily forecast (option `show_daily`) with 3, 5 and 7 days (option `forecast_days`). Any other count can be set in YAML.

### Actions {#weather-actions}

The Actions tab. What a tap and a hold on the conditions (or on the header, without the clock) do. Options: `tap_action`, `hold_action`.

### Tap {#weather-tap-action}

Option: `tap_action`. The default is `more-info`, which opens the more-info dialog of the weather entity. The other actions are `navigate`, `url`, `perform-action` and `none`, written as in Home Assistant.

```yaml
tap_action:
  action: navigate
  navigation_path: /lovelace/weather
```

### Hold {#weather-hold-action}

Option: `hold_action`. The default is `none`. The actions are the same as for the tap.

### Look {#weather-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
