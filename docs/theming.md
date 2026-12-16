# Theming {#theming}

All twenty-seven cards, the twenty-three Liquid Home cards and the four climate cards, use the same glass and the same theme variables. One theme setting moves them all together. card-mod is not required.

## Look options {#theming-look}

Set on every card under `look`:

| Option | Default | Description |
|--------|---------|-------------|
| `glass` | `theme` | `theme` picks dark glass when Home Assistant is in dark mode, or when the theme has a dark background colour, and light glass otherwise. `dark` or `light` forces one |
| `blur` | `30` | Backdrop blur in px. `0` turns the blur off (the climate editors offer presets 8, 30 and 60) |
| `motion` | `rich` | `rich`, `subtle` or `minimal` |

```yaml
type: custom:liquid-home-light-card
entity: light.kitchen_lights
look:
  glass: dark
  blur: 40
  motion: subtle
```

The Liquid Home cards have no `look.tint`: they draw no mode tint on the glass, so the option does not exist. The four [climate cards](/cards/climate-dial) have it: `look.tint` is the opacity of the mode tint, 0 to 0.3 (default `0.09`). The climate tile, badge and cluster pass it to the dial sheet they open and draw no tint themselves.

## Light and dark {#theming-glass}

The same card in both glass styles.

<img class="light-only" src="/media/light-light.png" alt="The light card in light glass" loading="lazy">
<img class="dark-only" src="/media/light-dark.png" alt="The light card in dark glass" loading="lazy">

<img src="/media/readme/glass-split.png" alt="The light card in dark glass on a dark background next to the same card in light glass on a light background" loading="lazy">

## Artwork on the media card {#theming-artwork}

The media card, and the media player tile, draw the cover blurred behind the glass. On dark glass it shows as a rich colour wash. On light glass a light scrim sits over the image, so the artwork is only a faint tint and the text stays readable on any cover. This is by design and no option changes it. The artwork blur is fixed at 30 px: `look.blur` sets the blur of the glass only. `look.motion: minimal` makes the cover change instantly instead of a crossfade.

## Colours of sensors {#theming-bands}

The sensor card, the device card, the tile, the badge and the room card draw a sensor in the neutral of the glass. Three more colours exist for a reading that needs attention: `cool`, `warn` and `alert`. They come from `thresholds` (cool, warn, alert), from a battery at or below 30 % (warn) or 10 % (alert), and from a binary sensor that is on in a danger class (alert). The colour is used on the icon of the card, the tint of the tile and the tint of the badge, and fades over 0.8 s. It is never used on the value or on the line. The names are spelled `colour`, the British way, in every Liquid option. `look.motion: minimal` turns the fade off.

## Blur {#theming-blur}

The blur costs rendering time on slow devices. `look.blur: 0` turns it off. See [Troubleshooting](/troubleshooting#troubleshooting-slow).

## Motion {#theming-motion}

`minimal` removes the fill transition of the pill and the sheet animation.

## CSS variables {#theming-variables}

Set these in your Home Assistant theme (or on a card with card-mod). One theme styles every card:

| Variable | Effect |
|----------|--------|
| `--lc-blur` | Backdrop blur, for example `30px`, overrides `look.blur`. Applies to all twenty-seven cards |
| `--lc-radius` | Card corner radius. Defaults: light card `40px`, tile `26px`, room card `36px`. The sensor and device cards use the same radius as the light card. The badge does not use it. The climate dial uses `40px`, the climate tile `26px` and the climate cluster `36px` |
| `--lc-tint` | Mode tint of the climate dial and its sheet, overrides `look.tint`. No effect on the Liquid Home cards |

A theme example:

```yaml
my-glass-theme:
  lc-blur: 24px
  lc-radius: 28px
```

Home Assistant turns each theme key into a CSS variable with the `--` prefix, so `lc-radius` becomes `--lc-radius`.

## Mode colours of the climate cards {#theming-climate-colours}

On the climate cards the mode colours sit only on the setpoint arc, the knob and the active mode (and the tile, badge and cluster icons). They are fixed tokens in the cards, not theme variables:

| Token | Colour | Used for |
|-------|--------|----------|
| `heat` | `#ff9447` | Heat, and a water heater in any mode but off |
| `cool` | `#5ab0ff` | Cool, and a humidifier (also one without a `device_class`) |
| `heat_cool`, `auto` | `#a99cff` | Auto |
| `dry` | `#40d3c8` | Dry, and a humidifier with `device_class: dehumidifier` |
| `fan_only` | `#d5dce6` | Fan |

Both glass bases are opaque enough to keep text above 4.5:1 contrast on any backdrop. `prefers-reduced-motion` always turns the particle and spin animations off, and the tile flame, badge dot and sheet animations with them. `motion: minimal` stops the tile flame and the badge dot, and the cluster fan ring.

## Home Assistant variables the climate cards follow {#theming-climate-ha}

The climate cards read these Home Assistant variables, so a theme changes them too:

| Variable | Used for |
|----------|----------|
| `--primary-text-color`, `--secondary-text-color` | Editor text |
| `--primary-color` | Editor accents and focus rings |
| `--divider-color` | Editor dividers |
| `--card-background-color` | Editor surfaces |
| `--ha-badge-size`, `--ha-badge-border-radius`, `--ha-badge-icon-size`, `--ha-badge-font-size` | Climate badge size |
| `--ha-font-size-xs`, `--ha-font-size-s`, `--ha-font-weight-medium`, `--ha-line-height-condensed`, `--ha-space-2` | Climate badge type and spacing |

The card faces themselves are drawn from the `look` options and the dark or light mode of Home Assistant. Other `--lc-*` variables exist inside the cards. They are internal and can change between releases.

## Liquid Mist theme {#theming-mist}

Liquid Mist is a separate, optional Home Assistant theme that goes with the Liquid cards. It lives in its own repository, [decibel95/liquid-mist](https://github.com/decibel95/liquid-mist) (release v1.0.0). The cards do not need it: they work with any theme.

To install it:

1. Open HACS and search for **Liquid Mist** under Themes, then download it.
2. If it does not show up in the search yet, add `https://github.com/decibel95/liquid-mist` as a custom repository: open the menu (three dots), choose Custom repositories, enter the URL and pick the type Theme. Then download it.
3. Set the theme in your profile (your name at the bottom of the sidebar, Theme).

### The font {#theming-mist-font}

Liquid Mist sets the Home Assistant text to the font stack `'Liquid Inter', 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`. The theme itself does not ship a font file: `Liquid Inter` is the Inter font that the Liquid cards carry, and the browser only knows it once a Liquid card bundle (such as Liquid Home) has loaded on the page. Home Assistant loads that bundle as a dashboard resource, together with a dashboard.

- With Liquid Home installed, every dashboard and the rest of Home Assistant (once a dashboard has been opened in that browser tab) use Liquid Inter.
- With Liquid Mist alone, without a Liquid card bundle, `Liquid Inter` does not exist. The browser then takes the next font in the stack: `Inter` when it is installed on the device, otherwise the system font (San Francisco on Apple devices, Segoe UI on Windows, Roboto on Android). The theme still works; only the letter shapes differ.
- The same fallback applies to pages opened before any dashboard, for example a browser tab that starts on Settings.
