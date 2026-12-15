# Dutch review notes: valve and update cards (g3)

- Valve is "klep" (the card name stays "Klepkaart" from the skeleton, matching Home Assistant's "Klep"); the prototype said "kraan". States: Open, Gesloten, Opent, Sluit come from HA's own words; ours (previews only): Open, Gesloten.
- Chips: "Sluiten" and "Open" (prototype), editor option "Sluiten / Open".
- Icon choices: "Druppel" (drop) and "Meter" (gauge).
- Update: "Release-opmerkingen" (prototype), "Overslaan", "Installeren", "Eerst een back-up maken".
- Sub lines: "Update {version} beschikbaar", "{version} wordt geïnstalleerd", "Bijgewerkt, {version}", "{version} overgeslagen".
- Dialog: "{version} installeren?", "{name}, nu {version}", Annuleren, Sluiten, "Deze update overslaan".

## Decisions

- The Install dialog puts the initial focus on Cancel (the core confirm pattern: a destructive-ish action is not the default), not on Install as the prototype did.
- The Release notes chevron is the core `chevronDown` rotated by CSS (turned the other way in RTL), because the core icon set has no right chevron and no new icon may be added.
- The valve gets the prototype's Actions tab (`tap_action` default more-info, `hold_action` default none), as the vacuum card.
- The Skip button hides below 384 px in every state (P7-TOK-8); it stays in the Release notes dialog.
