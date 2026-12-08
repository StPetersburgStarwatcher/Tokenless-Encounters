# Tokenless Encounters

Theater-of-mind combat for Foundry VTT. Run a fight from the Combat Tracker alone: no scene, no tokens,
no map. Works with any game system.

- **Add Characters**: a button at the top of the Combat Tracker (GM only). Pick who's in the fight from
  the Actors directory, grouped by folder, with a search box. If there is no encounter yet, one is
  created without a scene.
- **Easy extras**: set a count next to any non-player character ("3 x Thug") and the module makes
  numbered copies (Thug 2, Thug 3) in an "Encounter Extras" folder. Each copy is its own actor, so
  each tracks its own health and conditions. Copies keep numbering on if you add more later.
- **Cleanup**: when the encounter is deleted, the module offers to delete the extras made for it.
  It can also always delete them or always keep them (module setting).
- **Initiative**: optionally roll initiative for every combatant without a player when adding.
- **Targets without tokens**: each combatant's owner gets a crosshairs button in the tracker to pick a
  target among the other combatants. The pick shows under the combatant's name and is forgotten when
  the encounter ends.

## For system and macro authors
The picked target is stored on the combatant. Read it through the API, available after `ready`:

```js
const api = game.modules.get('tokenless-encounters')?.api;
api.getTarget(actor);        // Actor picked as this actor's target in the current encounter, or null
api.targetsFor(actor);       // the user's targeted tokens' actors if any, else [picked target]
await api.setTarget(actor, targetActor);   // or null to clear
api.isExtra(actor);          // true for copies made by Add Characters
api.openSetup();             // open the Add Characters dialog
```

Hooks: `tokenlessEncountersReady(api)` once the API is ready, and
`tokenlessEncountersTarget(combatant, targetActor)` whenever a target changes.

## Settings
- **Extras folder**: Actors folder for the copies (default "Encounter Extras").
- **When an encounter ends**: ask before deleting extras, always delete, or keep them.
- **Show targets in the Combat Tracker**.

## Notes
- If the game system already adds its own Add Characters button to the tracker (Mage: The Ascension
  M20 does), this module doesn't add a second one.
- Docked or replacement combat trackers (e.g. Combat Tracker Dock) don't get the target controls; the
  standard sidebar tracker does.

## Install
In Foundry: **Add-on Modules → Install Module**, paste the manifest URL:

```
https://github.com/OWNER/tokenless-encounters/releases/latest/download/module.json
```

Compatible with Foundry VTT v13 and v14. Languages: English, Russian.

## Releasing (maintainers)
1. Bump `version` in `module.json`.
2. Create a GitHub release with the tag `v<version>` (for example `v1.0.1`).
3. The workflow in `.github/workflows/release.yml` fills in the manifest and download URLs, zips the
   module and attaches `module.json` and `module.zip` to the release.

## License
MIT, see [LICENSE](LICENSE).
