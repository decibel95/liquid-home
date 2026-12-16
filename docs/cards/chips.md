# Chips {#chips}

A row of Liquid badges without a card behind them, one for each entity you choose. Type: `custom:liquid-home-chips`. In the card picker it is called "Liquid Home chips".

<img class="light-only" src="/media/chips-light.png" alt="A row of chips in light glass: a temperature, lights, a person, an alarm, a low phone battery and an outside temperature, then the same row wrapping in a narrow column" loading="lazy">
<img class="dark-only" src="/media/chips-dark.png" alt="A row of chips in dark glass: a temperature, lights, a person, an alarm, a low phone battery and an outside temperature, then the same row wrapping in a narrow column" loading="lazy">

```yaml
type: custom:liquid-home-chips
entities:
  - person.anna
  - sensor.outdoor_temperature
  - entity: light.living_room
    name: Lamps
    show_state: true
```

Every chip is a [badge](/cards/badge), so it keeps its own look and actions. The row has no glass of its own, the gap is 8 and the chips wrap to the next line.

## Options {#chips-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entities` | | A list. Each item is an entity id, or a badge config with `entity` and any option of the badge card (`name`, `icon`, `show_state`, `tap_action`, `color`, `look` and so on) |
| `look` | | `glass`, `blur` and `motion` for every badge that has no `look` of its own, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

## Editor groups {#chips-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entities {#chips-entity}

Add the entities, move them up or down and remove them. Option: `entities`. A chip written as a badge config keeps its options when you move it; set those options in YAML.

### Look {#chips-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).

