# Heading {#heading}

A heading for a dashboard section, set on the dashboard background, with an optional link and a text, figures or badges on the right. Type: `custom:liquid-home-heading`. In the card picker it is called "Liquid Home heading".

<img class="light-only" src="/media/heading-light.png" alt="Four headings on the light ground: a title with an icon, a chevron and an x of y on text, a subtitle with two figures, a subtitle with a badge, and a plain title" loading="lazy">
<img class="dark-only" src="/media/heading-dark.png" alt="Four headings on the dark ground: a title with an icon, a chevron and an x of y on text, a subtitle with two figures, a subtitle with a badge, and a plain title" loading="lazy">

```yaml
type: custom:liquid-home-heading
title: Living room
icon: sofa
navigation_path: /lovelace/living-room
right: text
text_entity: light.living_room_lights
```

There is no glass: the title is type on the dashboard. `look.glass` picks the light or dark text; `look.blur` and `look.motion` have no effect here.

## Options {#heading-options}

| Option | Default | Description |
|--------|---------|-------------|
| `title` | | The text of the heading |
| `style` | `title` | `title` (22, weight 600) or `subtitle` (15, weight 600) |
| `icon` | | A Liquid icon key or a mapped `mdi:` name, drawn before the title (18, stroke 2) |
| `navigation_path` | | A path in Home Assistant. The whole title becomes the link, with a chevron and a 44 px target. Same-origin paths only |
| `right` | `none` | `none`, `text`, `figures` or `badges` |
| `text_entity` | | With `right: text`: the entity whose state is the text. A group or light group reads "3 of 12 on". Any entity with an `entity_id` list (a scene too) reads that way |
| `figures` | | With `right: figures`: sensors, each shown as its glyph and value |
| `badges` | | With `right: badges`: entity ids or badge configs, as in [Chips](/cards/chips) |
| `look` | | `glass`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

## Editor groups {#heading-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Title {#heading-entity}

Type the text of the heading, pick the style and the icon. Options: `title`, `style`, `icon`.

### Tap {#heading-tap}

The path the title opens. Option: `navigation_path`.

### Right side {#heading-right}

None, a text from an entity, the figures of sensors, or badges. Options: `right`, `text_entity`, `figures`, `badges`.

### Look {#heading-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).

