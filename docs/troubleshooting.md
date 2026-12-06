# Troubleshooting {#troubleshooting}

## The card does not show {#troubleshooting-not-showing}

Symptoms: "Custom element doesn't exist: liquid-home-light-card", or an empty box where the card should be.

1. Check the resource. Settings, Dashboards, three dots, Resources. There must be an entry for `/local/liquid-home/liquid-home.js` (the Marketplace adds `/local/community/liquid-home/liquid-home.js`, and HACS adds its own path) of type JavaScript module.
2. Check the card type. The eleven types are `custom:liquid-home-light-card`, `custom:liquid-home-cover-card`, `custom:liquid-home-fan-card`, `custom:liquid-home-media-card`, `custom:liquid-home-sensor-card`, `custom:liquid-home-device-card`, `custom:liquid-home-lock-card`, `custom:liquid-home-alarm-card`, `custom:liquid-home-tile`, `custom:liquid-home-badge` and `custom:liquid-home-room`.
3. Hard refresh the browser (Ctrl+F5, or Cmd+Shift+R). Home Assistant caches `/local/` files for a long time: after you replace the file, add a version to the URL, for example `/local/liquid-home/liquid-home.js?v=0.7.0`. The font file picks up the same version.
4. Open the browser console. A load error there names the cause.
5. Check the Home Assistant version. Liquid Home needs 2025.1.0 or newer.
6. After an update that changes the shared style library (the changelog says so), reload the browser, or fully close and reopen the Home Assistant app.

## "Configuration error" in the Android Companion app {#troubleshooting-companion}

After an update, the Home Assistant Companion app on Android can keep the old file in its cache and show "Configuration error" where a card should be, while a browser shows the card fine. The app uses its cache even when the file changed.

1. Close the app completely (swipe it away from the recent apps).
2. Open it again and clear the app's frontend cache in its settings (menu names differ per app version).
3. If the card is still wrong, hard refresh any wall tablet or browser as well, see [The card does not show](#troubleshooting-not-showing).

## The page feels slow {#troubleshooting-slow}

Each card draws one blurred glass surface. A dashboard with many cards on a slow device, such as an old tablet, can feel heavy while you scroll or drag. Set `look.blur: 0` to turn the blur off on the cards that matter, or `--lc-blur: 0px` in your theme for all of them. See [Theming](/theming#theming-variables).

## The value jumps back after a change {#troubleshooting-jump}

A slow light can take seconds to report its new value. The card shows the value you sent for `write_hold` seconds (default 10). Raise `write_hold` to 30 or 60, see [show sent value for](/cards/light#light-write-hold).

## A cover or fan shows a different value than I set {#troubleshooting-snap}

A cover that only stops at certain positions (for example every 10 %) rounds your request, so the pill settles a few points at arrival, see [cover card](/cards/cover#cover-hold). A fan has a fixed number of speeds: the card snaps to them, so on a 3-speed fan 40 % becomes 33 %, see [speed steps](/cards/fan#fan-steps). Both are what the device really does.

## The room card is empty, or shows no covers, fans or media players {#troubleshooting-room}

With `source: area` the card lists entities whose own area, or whose device area, is the one you chose. A room shows lights only unless you set `domains`: add `cover`, `fan` and `media_player`, see [Domains](/cards/room#room-domains). Hidden and disabled entities are left out, and so is the `power_entity`. A media player without an area does not show in a room: many media players, such as the demo ones, have no area. Check the area of the entity in Home Assistant, or switch to `source: list` and name the entities.

## The media card shows no artwork {#troubleshooting-artwork}

The card shows the cover only while the player is playing, paused or buffering, and only when the player reports a picture (`entity_picture`). A player without one, and an idle, standby or off player, shows plain glass. The picture also comes from your network: a remote image host that is slow (more than 3 s) or fails leaves plain glass, and the card does not try that address again until the picture changes or the card is shown again (for example after the dashboard reconnects). Open the picture address in the browser to check that it loads. On light glass the artwork is a faint tint by design, see [Theming](/theming#theming-artwork).

## A sensor shows no line {#troubleshooting-sparkline}

The line comes from the history of Home Assistant, so it needs history to draw.

- A sensor that has no history has an empty space where the line goes. Check that the sensor is not excluded from the recorder (`recorder: exclude:` in your configuration) and that the sensor is a number: text, enum, timestamp and binary sensors never draw a line.
- Home Assistant keeps the raw history for 10 days by default, but the card reads it only for the last 48 hours. With `hours_to_show` above 48 the card reads long-term statistics instead. A sensor without a state class (`measurement`, `total` or `total_increasing`) has none and shows at most 48 hours.
- After Home Assistant restarts, the line may be empty for a moment until the history is loaded again. It fills by itself. If it stays empty, reload the browser.
- A sensor that was only added a short while ago has a short line.

## A device card has no panel for a child device {#troubleshooting-device-children}

Child devices are drawn on Home Assistant 2026.9 and newer. Older versions do not say which device belongs to which, so the card shows the device you picked only.

## A device row shows the device name in front of the name {#troubleshooting-device-names}

Newer Home Assistant (2026.4 and newer) sends the name of an entity without the device name. On older versions the card removes the device name when the entity name starts with it, and some names it cannot clean. Rename the entity in Home Assistant to fix one row.

## A long badge name is cut off {#troubleshooting-badge-name}

In the badge row of Home Assistant a name that does not fit is cut short with an ellipsis. Set a shorter `name` on the badge.

## Report a problem {#troubleshooting-report}

Open an issue at [GitHub](https://github.com/decibel95/liquid-home/issues) and include the card version and your card config.

## Development {#development}

Translations are welcome, see [Languages](/languages). To work on the cards:

```
npm ci
npm run dev        # dev harness with fake lights at http://localhost:5198/dev/
npm run typecheck
npm test
npm run build      # dist/liquid-home.js, plus liquid-inter.woff2 and liquid-inter-OFL.txt from liquid-core
npm run size       # raw and gzip size against the budget
npm run docs:dev
```
