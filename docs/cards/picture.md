# Picture card {#picture}

A picture as the card, from an image, a camera or a URL, with an optional state badge on top. Type: `custom:liquid-home-picture-card`. In the card picker it is called "Liquid Home picture card".

<img class="light-only" src="/media/picture-light.png" alt="Three picture cards in light glass: a garden image with a temperature badge, an image entity at 16:9 with its state, and a 4:3 picture without a badge" loading="lazy">
<img class="dark-only" src="/media/picture-dark.png" alt="Three picture cards in dark glass: a garden image with a temperature badge, an image entity at 16:9 with its state, and a 4:3 picture without a badge" loading="lazy">

There is no glass frame: the image is the card, with a rounded edge and the edge and shine of the glass on top. An optional entity draws a badge 12 px from the bottom left corner that shows its state only (no name). Tapping the picture opens the more-info dialog of the entity. The picture has no colour of its own.

```yaml
type: custom:liquid-home-picture-card
entity: camera.front_door
aspect_ratio: "16:9"
show_state: true
tap_action: more-info
hold_action: none
name: Front door
```

```yaml
type: custom:liquid-home-picture-card
image: /local/garden.jpg
entity: sensor.garden_temperature
```

## Options {#picture-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | An image, camera or person entity (its picture is shown), or any entity for the state badge. Optional |
| `image` | | An image URL or a `/local/...` path. Media-source ids (`media-source://...`) do not work here. It wins over the picture of the entity |
| `name` | entity name | Names the picture for screen readers |
| `aspect_ratio` | `auto` | `auto` keeps the shape of the image, or `4:3`, `16:9` or `1:1` crop it to that shape |
| `show_state` | `true` | The state badge of the entity, bottom left. Needs an entity |
| `tap_action` | `more-info` | What a tap does: `more-info` (of the entity; `none` without an entity), `navigate`, `url`, `perform-action` or `none`, as an action object or a bare name. See [Actions](#picture-actions) |
| `hold_action` | `none` | What a hold does, the same choices. See [Actions](#picture-actions) |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

The picture comes from `image` when it is set, otherwise from the `entity_picture` of the entity: an image entity, a camera snapshot or the photo of a person. When there is no picture, or it fails to load, the card shows a quiet placeholder with a word.

## Editor groups {#picture-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#picture-entity}

Pick an image or camera entity, or set an image URL. Options: `entity`, `image`. The name field is optional. Option: `name`.

The same tab has the aspect ratio (option: `aspect_ratio`) and a switch for the state badge (option: `show_state`).

### Actions {#picture-actions}

What a tap and a hold on the picture do. Options: `tap_action`, `hold_action`.

```yaml
tap_action:
  action: url
  url_path: https://example.com
```

#### Tap action {#picture-tap-action}

Option: `tap_action`. Default: `more-info` of the entity, or nothing when there is no entity.

#### Hold action {#picture-hold-action}

Option: `hold_action`. Default: none.

### Look {#picture-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
