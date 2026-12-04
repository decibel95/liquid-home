# Theming {#theming}

All eleven cards use the same glass and the same theme variables as [Liquid Climate](https://decibel95.github.io/liquid-climate). One theme setting moves both products together. card-mod is not required.

## Look options {#theming-look}

Set on every Liquid Home card under `look`:

| Option | Default | Description |
|--------|---------|-------------|
| `glass` | `theme` | `theme` picks dark glass when Home Assistant is in dark mode, or when the theme has a dark background colour, and light glass otherwise. `dark` or `light` forces one |
| `blur` | `30` | Backdrop blur in px. `0` turns the blur off |
| `motion` | `rich` | `rich`, `subtle` or `minimal` |

```yaml
type: custom:liquid-home-light-card
entity: light.kitchen_lights
look:
  glass: dark
  blur: 40
  motion: subtle
```

There is no `look.tint`. Liquid Home cards draw no mode tint on the glass, so the option does not exist.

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

Set these in your Home Assistant theme (or on a card with card-mod). They are the `--lc-*` names Liquid Climate reads, so one theme styles both products:

| Variable | Effect |
|----------|--------|
| `--lc-blur` | Backdrop blur, for example `30px`, overrides `look.blur` |
| `--lc-radius` | Card corner radius. Defaults: light card `40px`, tile `26px`, room card `36px`. The sensor and device cards use the same radius as the light card. The badge does not use it |
| `--lc-tint` | No effect on Liquid Home cards. It still tints Liquid Climate's dial |

A theme example:

```yaml
my-glass-theme:
  lc-blur: 24px
  lc-radius: 28px
```

Home Assistant turns each theme key into a CSS variable with the `--` prefix, so `lc-radius` becomes `--lc-radius`.
