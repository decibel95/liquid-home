# Languages {#languages}

English, Dutch, German, French, Spanish and Italian. The climate cards (dial, tile, badge and cluster) also speak Polish; in Polish the other cards fall back to English, with Home Assistant's own words where it has them. The card follows the language of your Home Assistant profile and falls back to English. The media card, and the media players in the tile, badge, room card and sheet, are translated into all six languages, including the state words (`Playing`, `Paused`, `Buffering`). The lock card, the alarm card and the lock, alarm and switch tiles use Home Assistant's own words where it has them (`Locked`, `Armed away`, `Disarm`) and ours otherwise, in all six languages. The sensor card, the device card and the sensor tile show the values and state words (`Detected`, `Wet`, `Unavailable`) as Home Assistant words them, in your language and with your number format and time zone. The words the cards add themselves (`Updated`, `Since`, `Today`, the section names and the time of a scrub) are translated.

To fix or add a translation, see [CONTRIBUTING-translations.md](https://github.com/decibel95/liquid-home/blob/main/CONTRIBUTING-translations.md).

## The climate cards {#languages-climate}

The climate dial, tile, badge and cluster and their editors have seven languages: English, Dutch, German, French, Spanish, Italian and Polish. Dutch is reviewed by a native speaker, German, French, Spanish and Italian are machine translated and Polish is community contributed, with corrections welcome. In Polish the other Liquid Home cards show English.

Mode, fan, swing, preset and hvac action names come from Home Assistant's own translations when it has them (`hass.localize`), so they match the rest of your dashboard. When Home Assistant has no name for a value, the card uses its own in your language: for example Heat/Cool for `heat_cool`, Fixed for the `stop` swing mode. The narrow mode buttons on the dial always use short names of the card (`heat_cool` reads Auto there, or Heat/Cool when `auto` is a button too). The rest is the card's own copy: labels, editor fields, messages and the status menu.

Configuration errors (shown when the YAML is invalid) and the names in the card picker stay English on purpose. Home Assistant gives the card no language at that point, and they are meant for the person writing the config.

<LiveCard type="dial" lang="nl" />

The demo runs on fake data. Changes stay in your browser. Use the language control above the card to switch.
