# Lock card {#lock}

A glass card for one lock: its state in big type, a Lock or Unlock button, an Open door button for locks that can open, and a code field for locks that need a code. Type: `custom:liquid-home-lock-card`. In the card picker it is called "Liquid Home lock card".

<img class="light-only" src="/media/lock-light.png" alt="Three lock cards in light glass: a lock with Open door, a lock with a code field and a jammed lock" loading="lazy">
<img class="dark-only" src="/media/lock-dark.png" alt="Three lock cards in dark glass: a lock with Open door, a lock with a code field and a jammed lock" loading="lazy">

```yaml
type: custom:liquid-home-lock-card
entity: lock.front_door
```

## Behavior {#lock-behavior}

- The header shows the lock icon, the name, when the state last changed (`Updated 14:02`, with the date when it is not today) and a History button. The icon is tinted `warn` while the lock is unlocked or open, `alert` while it is jammed, and the neutral otherwise. The state word follows Home Assistant's wording and language.
- A locked or locking lock shows Unlock. An unlocked, unlocking, open or opening lock shows Lock. A jammed or unknown lock shows both. A button is disabled while the lock is working (locking, unlocking, opening) and while it is unavailable.
- While a call is out, every button is disabled and keeps its label until Home Assistant answers, so a double tap sends one call.
- A call that fails shows "Command failed". The text of the error is never shown.

### Open door {#lock-open}

Locks that support Open show an Open door button. It asks twice, as the Home Assistant tile does:

1. The first tap changes the label to "Really open?" for 5 seconds.
2. A second tap in that time calls `lock.open` once. The label then reads "Done" for 2 seconds.
3. Without a second tap the label goes back to Open door by itself. A tap elsewhere or a scroll changes nothing. A failed call shows the strip and no "Done".

Open door is disabled while the lock is open, opening, locking, unlocking or unavailable.

### Code entry {#lock-code}

A lock that reports a `code_format` shows a Code field, unless a default code is set for it in Home Assistant (then no code is asked).

- Lock, Unlock and Open door stay disabled until what you typed fits the code format of the lock.
- Enter in the field sends the main action (Lock, or Unlock when both are shown).
- The field is a password field: the digits are hidden, and password managers are told not to save it.
- The code is read once when you send, and the field is emptied at once, before the call goes out. It is emptied again when the call fails, after 30 seconds without typing, when the state of the lock changes and when the card leaves the page.
- A wrong code makes the call fail: the field is empty, the strip says "Command failed" and you type again.
- The card never stores the code. It is not in the configuration, in an attribute or in a log, and the page shows no digit after you send.

### Sheet and tile {#lock-sheet}

The [tile](/cards/tile#tile-locks) and the [badge](/cards/badge) of a lock, and the room chip of an unlocked or jammed lock, open this card as a sheet. A back swipe or the browser back button closes the sheet.

## Options {#lock-options}

| Option | Default | Description |
|--------|---------|-------------|
| `entity` | | The lock |
| `name` | entity name | Name shown on the card |
| `look` | | `glass`, `blur` and `motion`, see [Theming](/theming) |
| `config_version` | `1` | Written by the editor |

There is no option for a code, and a `code` key in the configuration is dropped. See [Code entry](#lock-code).

In a sections view the card is 12 columns wide, as high as its content, and not narrower than 6 columns.

## Editor groups {#lock-editor}

Every option of this card has a field in the visual editor, and each group below names its YAML option. The entity field shows Home Assistant's own picker when Home Assistant has loaded it, otherwise Liquid's own search field.

### Entity {#lock-entity}

Pick the lock. Option: `entity`. The name field below it is optional and uses the entity name when empty. Option: `name`.

### Look {#lock-look}

Glass, blur and motion. Options: `look.glass`, `look.blur`, `look.motion`. See [Theming](/theming).
