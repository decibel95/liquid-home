# Camera card {#camera}

Glass card for one camera: a live stream when the camera supports it, otherwise a snapshot that refreshes, and full screen. Type: `custom:liquid-home-camera-card`. In the card picker it is called "Liquid Home camera card".

<img class="light-only" src="/media/camera-light.png" alt="Three camera cards in light glass: a front door snapshot, a garden snapshot and an idle camera without a picture" loading="lazy">
<img class="dark-only" src="/media/camera-dark.png" alt="Three camera cards in dark glass: a front door snapshot, a garden snapshot and an idle camera without a picture" loading="lazy">

The image sits inside the glass with a large radius and the edge and shine of the glass on top. Under it are the name, a state line and a full screen button. The state line says **Live** (a word with a bright dot, never red) while the stream plays, "Snapshot" with the time of the last refresh while a snapshot shows, and the state of the camera otherwise. A camera that is unavailable, or idle without a picture, shows a camera glyph instead of an image.

```yaml
type: custom:liquid-home-camera-card
entity: camera.front_door
view: live
show_name: true
name: Front door
```

## Options {#camera-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | The camera entity |
| `name` | entity name | Name shown on the card |
| `view` | `live` | `live` uses Home Assistant's own stream player when it is loaded and the camera supports streaming, otherwise a snapshot. `snapshot` always shows a snapshot |
| `show_name` | `true` | Show the name and state line under the image. The full screen button stays |
| `tap_action` | `more-info` | What a tap on the image does: `more-info`, `navigate`, `url`, `perform-action` or `none`, as an action object or a bare name. See [Actions](#camera-actions) |
| `hold_action` | `none` | What a hold on the image does, the same choices. See [Actions](#camera-actions) |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

The tap area covers the whole image, so the stream shows no native video controls. A snapshot is the picture of the camera entity (Home Assistant's camera proxy URL with its access token). It is loaded again every 10 seconds with a cache buster, and not while the browser tab is hidden. The full screen button opens the more-info dialog of the camera, which shows the stream or the picture large.

## Editor groups {#camera-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#camera-entity}

Pick the camera entity. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

The same tab has the view, **Live** or **Snapshot** (option: `view`; live falls back to a snapshot every 10 seconds when the camera has no stream), and a switch for the name row. Option: `show_name`.

### Actions {#camera-actions}

What a tap and a hold on the image do. Options: `tap_action`, `hold_action`. A bare name or Home Assistant's action object:

```yaml
tap_action:
  action: navigate
  navigation_path: /lovelace/cameras
hold_action: more-info
```

#### Tap action {#camera-tap-action}

Option: `tap_action`. Default: `more-info`, which opens the camera dialog.

#### Hold action {#camera-hold-action}

Option: `hold_action`. Default: none.

### Look {#camera-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
