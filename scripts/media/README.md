# Media pipeline

Renders the stills, animations and demo video for the README and docs into `docs/public/media/`.
Everything is generated from the real cards on a staging page (`dev/media.html`), nothing is drawn by hand.
Copied from Liquid Climate and pointed at the Liquid Home harness. Scenes: `light`, `cover`, `fan`, `media`, `sensor`, `device`, `tile`, `tile-compact`, `lock`, `alarm`, `badge`, `badge-header` (people, vacuums, a number, a select and a generic entity as badges, and the show_* variants), `tile-number-select` (number and select tiles, default and compact), `tile-number` (the number tile: steps, slider, the thin bar of a compact tile), `tile-select` (the select tile, default and compact), `room` (a -light and a -dark still each; the tile, badge and room scenes include media players and sensors),
and the 1.0 scenes `person`, `chips`, `heading`, `entity` (the five tile kinds: toggle, press, value, timer, counter), `vacuum` and `mower` (cleaning or mowing and docked, default and compact), `valve` (open with a position, closed, a compact gas valve), `update` (available, installing with progress, up to date), `weather`, `camera`, `picture`, `todo`, `room-compact` (the room card with `layout: compact`) and `climate-fan-modes` (the cluster and the tile with `show_fan_modes`)
and the animations `light-drag`, `cover-drag` (the pill dragged up and back), `media-seek` (the position bar dragged forward and let go) and `sensor-scrub` (the pointer glides over the sensor card line).
The sensor scenes use the gate 1 fixture series (`test/cards/sensor/fixtures.ts`) over a fake history connection, the device scene the Multisensor fixtures (`dev/media-device.ts`). The demo video is not made.
The badge-header and tile-number-select scenes use neutral `lh_fixture_*` entities and a generated grey avatar (`dev/media.ts`, `test/cards/tile/numsel.ts`). The lock, alarm and compact tile scenes use fake states only (`test/cards/lock/fixtures.ts`, `test/cards/alarm/fixtures.ts`, `test/cards/tile/board06.ts`): no code is entered or exists, the alarm keypad is shown open with no digit. Times in the stills follow the time zone of the machine that renders them.
The 1.0 scenes use the fixtures of `dev/media-10.ts`: neutral names (Living Room, Front Garden, Garden Mower), the generated grey avatar for people, two generated SVG scenes for the camera and picture cards (`dev/covers/scene-door.svg`, `scene-garden.svg`, no real footage), the vacuum, valve, update, camera, picture and to-do fixtures of `test/cards/*/fixtures.ts`, a fake `weather/subscribe_forecast` and `todo/item/subscribe` connection (forecast data from `dev/slots/weather.ts`) and the English climate demo fixtures for the fan row. These scenes freeze the clock at 14:32 on 15 December 2026 (local time), so the weather clock and the times are the same in every run. The README scenes `hero`, `modes`, `sheet`, `new-cards` (a board of the 1.0 cards) and `weather` (the weather card alone, `readme=1`) render into `docs/public/media/readme/`.
The media scenes use the six synthetic covers in `dev/covers/` (never real artwork). The stills freeze the clock so the position and time labels are the same in every run; the clip runs it (`live=1`).

## Run

```
npm install
npm run media              # everything
npm run media -- stills    # only the PNG stills
npm run media -- stills <scene> ...      # only the stills of the named scenes
npm run media -- animations [name ...]   # only the animations
npm run media -- demo      # only demo.mp4
```

An unknown step, scene or animation name stops with a message and exit code 1.

A full run empties `docs/public/media/` first, starts Vite on a free port, renders, and shuts everything down again.

## Prerequisites

- Node 20 or newer and `npm install` (installs `playwright` and `ffmpeg-static`; with `--ignore-scripts` the ffmpeg binary is missing, so set `FFMPEG`).
- A Chromium: `npx playwright install chromium`. If that browser is missing, the script falls back to an installed Google Chrome or Microsoft Edge.
- ffmpeg comes from `ffmpeg-static`. Set `FFMPEG=/path/to/ffmpeg` to use another build (it needs libx264 and libwebp_anim).

## Staging page

`dev/media.html` and `dev/media.ts`. No harness chrome, English names, fixed states from the derived light fixtures (`test/fixtures/lights.ts`), HA's default light and dark theme variables.

Query parameters: `scene`, `live=1` (do not freeze the clock), `theme` (`light`, `dark`), `lang` (`en`, `nl`, `de`, `fr`, `es`, `it`), `cursor=1` (a pointer for recordings: hidden until `__media.pointer(true)`). The page sets `window.__mediaReady` once fonts and all cards have rendered. Open it with `npm run dev` at `/dev/media.html?scene=<name>`.

## Files

- `run.mjs`: entry point, argument handling, server and browser lifecycle.
- `server.mjs`, `browser.mjs`: Vite server and Playwright browser.
- `stills.mjs`, `animations.mjs`, `demo.mjs`: the three kinds of output.
- `capture.mjs`, `encode.mjs`, `input.mjs`: frame capture, ffmpeg encoding and human-paced pointer input.
