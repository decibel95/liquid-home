# Update card {#update}

Glass card for one update: its versions, install with progress, skip and release notes. Type: `custom:liquid-home-update-card`. In the card picker it is called "Liquid Home update card".

<img class="light-only" src="/media/update-light.png" alt="Three update cards in light glass: an update available with Release notes and Install, an update installing at 60 percent, and an up to date firmware" loading="lazy">
<img class="dark-only" src="/media/update-dark.png" alt="Three update cards in dark glass: an update available with Release notes and Install, an update installing at 60 percent, and an up to date firmware" loading="lazy">

```yaml
type: custom:liquid-home-update-card
entity: update.home_assistant_core_update
```

A fuller example, a card that installs at once and stays empty when nothing is pending:

```yaml
type: custom:liquid-home-update-card
entity: update.home_assistant_core_update
name: Home Assistant
ask: false
backup: true
skip: false
hide_up_to_date: true
```

## Behavior {#update-behavior}

- The slot shows the rotate icon. It is tinted in the neutral tint while an update is available or installing, and plain when the entity is up to date, skipped or unavailable. An update never uses a warning colour. The name opens the Home Assistant more-info dialog.
- An available update shows `Update 2026.12.2 available` and a second row with three parts: a Release notes chip (only for entities with the release notes feature), a Skip text button (the `skip` option) and an Install chip. The Install chip only appears for entities that support installing; without that support it is left out, and when no chip is left the second row is not drawn at all. The Skip button is dropped on a card narrower than 384 px; the Release notes dialog has Skip this update as well.
- Install asks first (the `ask` option). The dialog reads `Install 2026.12.2?`, with the name and the version now installed. When the entity supports backups it has a Back up first switch, which starts as the `backup` option says. Cancel has focus when the dialog opens. Escape, the backdrop and Cancel close it and focus returns to the Install chip. Install then calls `update.install`, with `backup: true` or `backup: false` only for entities that support backups. With `ask: false` the Install chip installs at once, with the `backup` option as the backup value.
- The Release notes dialog reads the text through the Home Assistant websocket command `update/release_notes`, shown as plain text rows (headings, list items and lines; markup is never interpreted). Without notes it shows the release summary of the entity, or says there are none. It has Close and Skip this update (`update.skip`) for an available update.
- While an update installs, the second row is a progress bar (the same bar as a slider, read only) and the percentage. The percentage is read for entities with the progress feature from `update_percentage`, or from the older numeric `in_progress`. Without it the bar holds an indeterminate segment that moves along the bar; it stands still with reduced motion and with `look.motion: minimal`.
- An update that is up to date, skipped, unavailable or unknown shows the compact one row tile: `Up to date, 2026.12.2`, `2026.12.3 skipped` or Home Assistant's state word.
- A call that fails shows "Command failed" in the version line for a few seconds. The text of the error is never shown.

| Action | Service |
|--------|---------|
| Install | `update.install` with `backup` (only when the entity supports backups) |
| Skip | `update.skip` |

## Options {#update-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | The update entity |
| `name` | entity name | Name shown on the card |
| `ask` | `true` | Ask before installing, in a dialog |
| `backup` | `true` | The Back up first switch of the dialog starts on, and with `ask: false` the backup value of the install. Only for entities that support backups |
| `skip` | `true` | Show the Skip button next to Install |
| `hide_up_to_date` | `false` | Draw nothing while the entity is up to date: the card hides itself the way Home Assistant expects (it sets `hidden` and fires `card-visibility-changed`, only when the state changes). The card stays visible in the editor preview |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

In a sections view an available or installing card is 12 columns wide and 2 rows high (not narrower than 6 columns); an up to date, skipped or unavailable card is 6 columns and 1 row.

## Editor groups {#update-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#update-entity}

Pick the update entity. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

### Controls {#update-controls}

Four switches: Ask before installing (`ask`), Back up first, default (`backup`), Skip button (`skip`) and Hide when up to date (`hide_up_to_date`).

### Look {#update-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
