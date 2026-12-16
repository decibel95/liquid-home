# Weather card {#weather}

Glass card for one weather entity: a clock with the date, the condition and temperature now, rain in the next hour, an hourly strip and the daily forecast. Type: `custom:liquid-home-weather-card`. In the card picker it is called "Liquid Home weather card".

<img class="light-only" src="/media/weather-light.png" alt="The weather card in light glass at the width of a section: the clock, the conditions, rain in the next hour, the hourly strip and the daily forecast, next to the card without a clock and a night card without a clock, with a scrolling hourly strip and two daily rows" loading="lazy">
<img class="dark-only" src="/media/weather-dark.png" alt="The weather card in dark glass at the width of a section: the clock, the conditions, rain in the next hour, the hourly strip and the daily forecast, next to the card without a clock and a night card without a clock, with a scrolling hourly strip and two daily rows" loading="lazy">

```yaml
type: custom:liquid-home-weather-card
entity: weather.forecast_home
```

## Behavior {#weather-behavior}

- **Width.** The card always takes the full width of its section (12 columns; it cannot be made narrower in the sections view). On a narrow phone the conditions move under the clock and the rain axis shows only `Now` and the end of the hour.
- **Head.** The clock (hours and minutes) with the date under it, in your Home Assistant profile's language, time format and time zone (the server's zone or the browser's, as your profile says). On the right: the condition icon, the temperature, the condition word with the feels-like temperature (`Cloudy, feels like 4°`) and today's high and low (`H 8° L 3°`). The condition word is Home Assistant's own, in your language. The clock moves on at the start of every minute.
- **Without the clock** (`show_clock: false`) the head is the card header: the condition icon, the name, the condition line and the temperature.
- **Rain in the next hour.** Only with `precipitation_entity` in the format below: twelve bars of 5 minutes in one block, a headline (`Rain from 14:50, light`, `Rain until 15:20, moderate`, `Rain for the next hour, heavy` or `No rain in the next hour`) and a time axis. Anything else hides the block: the card never guesses rain from the hourly forecast. See [Rain in the next hour](#weather-rain).
- **Hourly strip.** One column per hour: the time (`15:00`, or the hour alone such as `3 PM` in a 12 hour format; the hour that holds now reads `Now`), the icon, the temperature and the chance of precipitation when above 0. Six columns by default; more than six scroll sideways.
- **Daily rows.** One row per day from today: the day (`Today`, then the short weekday), the icon, the chance of precipitation, the low, a bar from low to high and the high. All bars share one scale, so the days compare at a glance. Today's bar carries a dot at the temperature now.
- **Time zone.** The clock, the hourly times and the days all use the zone your profile picks (the server's zone, or the browser's with `Local`). The daily rows start at today in that same zone, as Home Assistant's own cards do: a browser in another zone than the server can show another `Today` near midnight.
- **Night.** The condition icons follow the sun entity (`sun_entity`, by default `sun.sun`): partly cloudy draws a cloud with the moon after sunset. An hour of the hourly forecast that says whether it is day (`is_daytime`) follows that instead.
- **Colour.** The card is monochrome: icons in the text colour, rain bars and range bars in the neutral, today's dot bright.
- **Unavailable.** An unavailable weather entity dims the conditions, shows `Unavailable` and one row `Weather unavailable`; the clock keeps running. A forecast that Home Assistant does not send shows one row `Forecast unavailable`.
- **Tap and hold.** A tap on the conditions opens the weather entity's more-info dialog, or runs `tap_action`; a hold runs `hold_action` (nothing by default). Without the clock the header is the target.

### Where the forecast comes from {#weather-forecast}

The card subscribes to Home Assistant's forecast (`weather/subscribe_forecast`) for the types it draws and redraws when the provider sends a new one. It never polls and never reads a `forecast` attribute of the weather entity.

- The hourly strip uses the `hourly` forecast.
- The daily rows use the `daily` forecast. A weather entity that only offers `twice_daily` gets one row per day: the day part gives the high and the icon, the night part the low.
- A forecast type the entity does not offer is left out. When the entity offers none of the types the card draws, the card shows `Forecast unavailable`.
- The subscriptions end when the card leaves the page, when the entity changes and when an option changes what the card draws.

### Rain in the next hour {#weather-rain}

The rain block needs one sensor, set as `precipitation_entity`, in exactly this format:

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

### Buienradar recipe (Netherlands and Belgium) {#weather-buienradar}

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
precipitation_entity: sensor.rain_forecast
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
| `show_date` | `true` | The date under the clock |
| `view` | `both` | The forecast shown: `both`, `hourly` (the strip only) or `daily` (the rows only) |
| `forecast_hours` | `6` | Columns of the hourly strip, 0 to 12; `0` hides the strip, more than 6 scroll |
| `forecast_days` | `7` | Rows of the daily forecast, 0 to 10; `0` hides the rows |
| `sun_entity` | `sun.sun` | The sun entity the night icons follow. It cannot be removed: clearing it falls back to `sun.sun` |
| `temperature_entity` | | A sensor whose number replaces the weather entity's temperature (the weather's own temperature shows while the sensor has no number) |
| `precipitation_entity` | | A sensor in the [rain format](#weather-rain); without it, or in another format, there is no rain block |
| `tap_action` | `more-info` | What a tap on the conditions does: `more-info`, `navigate`, `url`, `perform-action` or `none`, as Home Assistant's actions. See [Tap](#weather-tap-action) |
| `hold_action` | `none` | What holding the conditions does. See [Hold](#weather-hold-action) |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

A count that is not a whole number is rounded; a negative count or a value that is not a number uses the default.

In a sections view the card is always 12 columns wide (the full section) and as high as its content.

## Editor groups {#weather-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity fields show Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#weather-entity}

The Setup tab. Pick the weather entity. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`. Then the rain sensor (option `precipitation_entity`, see [Rain in the next hour](#weather-rain)), the temperature sensor (option `temperature_entity`) and the sun entity (option `sun_entity`; clearing it falls back to `sun.sun`).

### Display {#weather-display}

The Display tab. Clock (option `show_clock`), Date (option `show_date`, off while the clock is off), Forecast shown (option `view`), Hourly forecast with Off, 6 h and 12 h (option `forecast_hours`) and Days with 3, 5 and 7 (option `forecast_days`). Other counts can be set in YAML.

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
