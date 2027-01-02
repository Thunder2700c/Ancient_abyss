# Phase 34 — v3.1.1 hotfix for v3.1.0 startup regressions

## Reported symptoms (from the player's content log)

Installing v3.1.0 broke the whole add-on: no scripts ran, custom dimensions stopped working, and the Gloom Door block failed to parse.

## Root causes confirmed in the log

1. **Script module dependency versions corrupted in `behavior_pack/manifest.json`.**
   - The v3.1.0 bump script rewrote every `version` field in `dependencies`, turning `"@minecraft/server": "beta"` and `"@minecraft/server-ui": "2.2.0"` into `[3, 1, 0]`.
   - Game log: `requested invalid version [3.1.0] of [@minecraft/server-ui]` and `... [@minecraft/server] ... failed to create context ... no runtime or context available`.
   - Without a script context, `registerGloomDoorComponent` never runs, so `meridian:gloom_door_interact` is rejected in `blocks/gloom_door.json`, which cascades into missing `meridian:gloom_door` references in `digger`/`block_placer` and makes the dimensions/old systems appear dead.

2. **Invalid fog schema key in the two rewritten 1.21.90 fog files.**
   - `fogs/sovereign_fog.json` and `fogs/heaven_herobrine_fog.json` declared `volumetric.media_coefficients.weather`.
   - Game log: `child 'weather' not valid here`, `Failed to validate fog schema`, followed by `fog_identifier: cannot find fog definition 'meridian:sovereign_fog'` for the Sovereign client biome.
   - Confirmed valid layout against vanilla `v1.26.50.4` fog files and the Realism Enhanced Visuals 1.1.0 1.21.90 fogs: `density` accepts `air`/`water`/`weather`, while `media_coefficients` accepts only `air`/`water`/`cloud`.

3. **Uninitialized Molang variable in the aura animation controllers.**
   - Game log: `[Molang][error]-Error: unhandled request for unknown variable 'variable.next_aura'`.
   - `controller.animation.meridian.aura.*` used `query.life_time >= variable.next_aura` in the `cool` state before `variable.next_aura` was ever written (it was only assigned in the `pulse` state's `on_entry`).

## Fixes

- `behavior_pack/manifest.json`: restored `"@minecraft/server": "beta"` and set `"@minecraft/server-ui": "beta"` (per the 1.21.120+ manifests, `"beta"` resolves to the latest beta module shipped with the running game — 2.13.0-beta / 2.5.0-beta on 26.70, 2.11.0-beta / 2.3.0-beta on 1.26.50). `min_engine_version` remains `[1, 26, 50]`; Beta APIs remain required.
- `fogs/sovereign_fog.json` and `fogs/heaven_herobrine_fog.json`: removed `media_coefficients.weather`; kept valid `cloud` coefficients, `density.weather`, and `henyey_greenstein_g` for `air`/`water`.
- `animation_controllers/meridian_aura.animation_controllers.json`: each aura controller now sets `variable.next_aura = query.life_time + <interval>` in the `cool` state's `on_entry` (0.6 / 0.5 / 0.75 / 0.4 / 0.8 for warden / mage / survivor / herobrine / echo).
- `tools/validate_packs.mjs`: added guards for
  - script module dependency `version` values that are not strings,
  - fog `media_coefficients` keys outside `air`/`water`/`cloud`, `density` keys outside `air`/`water`/`weather`, and `henyey_greenstein_g` keys outside `air`/`water`,
  - animation controller `variable.*` references that are never assigned anywhere in the file.
- Versions bumped to `3.1.1` in both manifests (header, modules, and BP→RP dependency). The `@minecraft/*` dependency strings were left untouched this time.

## Other logged items reviewed

- `Default biome 'meridian:sovereign_biome' ... Falling back to 'minecraft:ocean'`: unchanged from earlier releases; tracked as the known custom-dimension rejoin warning (Mojira MCPE-243818), not introduced by v3.1.0. The earlier `cannot find fog definition 'meridian:sovereign_fog'` error also present in the log was caused by the invalid fog schema and is fixed by item 2 above.
- `Block  couldn't be found in the registry` / `gloom_door` errors: consequences of the failed script context; expected to clear once `startup.js` loads and registers the custom component again.

## Static validation

- `node tools/validate_packs.mjs`: 347 JSON files, 46 scripts, 28 particles, 27 animations, 13 controllers — 0 errors, 0 warnings.
- `node --check` on all 46 behavior scripts: clean.
- Release archive rebuilt and inspected; no in-game test was available here. Player-side confirmation on the same device is still required.
