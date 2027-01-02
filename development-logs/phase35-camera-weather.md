# Phase 35 — v3.2.0 "Tempest Lens": third-person camera + Herobrine weather VFX

## Scope

1. Evaluate the four third-person camera add-ons supplied in the `3d camera` folder and build our own camera system from the best reusable base.
2. Copy the VFXCore weather VFX onto Herobrine (rain / blizzard / sandstorm per encounter phase + ambient sound).
3. Preserve all protected assets and all existing GitHub releases. Bump both packs to v3.2.0.

## Camera evaluation

- **LordJJ Dynamic Third Person (`dtp:dynamic_third_person`)** — most cinematic (2,716-line script), but `LICENSE.txt` ("LORDJJ04 PROPRIETARY LICENSE v1.0") forbids modifying, repackaging, or reusing its code/UI/textures/animations/camera files without written permission. Rejected.
- **J's Better Camera 2.0 (Jerry)** — chosen base. Over-the-shoulder `follow_orbit` presets, Camera Remote item, settings hub, 3D reticle, bow camera switching, mount camera. No license file found in the supplied pack; adapted with user authorization and attributed in `THIRD_PARTY_NOTICES.md`.
- **Camera Master v3.0.0** (36-mode cinematic/tripod free camera) — not a third-person shoulder base; not used.
- **Advanced Player Cameras RP v1.0.3** — 10-file RP stub depending on a missing external behavior pack; not used.

## Camera implementation

- `behavior_pack/cameras/presets/meridian_shoulder_cam_2..7.json` — `meridian:shoulder_cam_2..7`, `inherit_from: minecraft:follow_orbit`, radius 2.5/3/4/5/6/7, `view_offset: [1.0, 0.3]`; `_2` keeps J's `format_version: "1.21.70"` + `player_effects: true`, `_3.._7` use `format_version: "1.21.90"`.
- `behavior_pack/scripts/camera_system.js` — fresh `meridian:` reimplementation of the camera remote:
  - Modes: Clear, Third Person, Shoulder View, Shoulder View (Mount).
  - `meridian:camera_view` use cycles modes; sneak + use opens the settings hub (ActionFormData → ModalFormData menus for Camera & Offset, 3D Reticle, Automation, Reset).
  - Persists all settings in `meridian:cam_*` dynamic properties; response `formValues` filtered for `undefined` inserted by `header()`/`divider()`.
  - Shoulder mode runs `camera @s set meridian:shoulder_cam_N ease ... in_out_quad view_offset x y`, with command/script fallbacks down to the standard `minecraft:third_person` camera; the standard fallback is attempted only if the custom preset is rejected, so the remote still works if presets/commands are unavailable.
  - 3D reticle: block/entity raycast from the head, surface-normal offset for blocks, pulls markers slightly toward the estimated camera, scales size by camera distance via `MolangVariableMap` (`variable.size`), spawns `meridian:camera_reticle` throttled every 2 ticks only in shoulder modes.
  - Bow/crossbow automation: Off / First Person / Aim Zoom (Shoulder), restores previous mode when the bow is lowered.
  - Auto mount camera: detects riding via `EntityComponentTypes.Riding` (`entityRidingOn`) instead of brittle tags, stores the previous mode, restores on dismount; manual mode cycling while riding suppresses auto-mount for that mount.
  - Respawn return option adds a Camera Remote to the inventory if missing.
  - Aim assist from J's pack was deliberately omitted rather than referencing its undefined `bv:aim_preset` / large `bv:`/`jbc:` category files.
- `behavior_pack/items/camera_view.json` — `meridian:camera_view` (format_version `1.21.60`, `camera_remote` icon, stack 1, glint, hand-equipped, use modifiers, cooldown, creative group `meridian:itemGroup.name.abyss_items`).
- `behavior_pack/recipes/camera_view.json` — shaped recipe (iron ingots + amethyst shard + redstone), authored fresh (J's recipe had an invalid ingredient and was not copied).
- `resource_pack/particles/camera_reticle.particle.json` — `meridian:camera_reticle` billboard reticle using `textures/ui/camera_reticle` and `variable.size??0.15`.
- Newly generated 16×16 RGBA icons: `resource_pack/textures/items/camera_remote.png`, `resource_pack/textures/ui/camera_reticle.png`; added `camera_remote` to `item_texture.json` and `item.meridian:camera_view.name=Camera Remote` to `en_US.lang`.
- Wired `initCameraSystem()` in `startup.js`.

## Herobrine weather VFX

- Source: VFXCore v1.8.3 (XiaoCraft), supplied by user; no license file in the pack. Attribution + MD5s in `THIRD_PARTY_NOTICES.md`.
- Copied unmodified: 11 PNGs into `resource_pack/textures/particle/herobrine_weather/` and 8 OGG clips into `resource_pack/sounds/herobrine_weather/`.
- Adapted 14 particle definitions to `meridian:hb_*`: `hb_rain_sheet`, `hb_wind_wisp`, `hb_rain_surface_2/3/4`, `hb_blizzard_1..5`, `hb_sandstorm_1..4`.
- Added `resource_pack/sounds/sound_definitions.json` (`format_version: "1.14.0"`) with `meridian:hb_blizzard` and `meridian:hb_sandstorm` ambient events (`is3D: false`, `stream: true`).
- `behavior_pack/scripts/herobrine_weather.js`:
  - `emitHerobrineWeather(boss, state, tick)` called from `herobrine.js` `updateBoss` only for the real boss (clones return earlier) every 8 ticks.
  - Skips emission when no player is within 80 blocks (`hasPlayerNearby`), clamps every position via `vfx.emit` / `clampLocation`, uses `groundY` within `dimension.heightRange` for ground-anchored effects.
  - Neutral: subtle wind wisps. Phase 1: rain sheet + wind wisps + ground splashes. Phase 2: blizzard fronts alternating with rain. Phase 3: alternating blizzard/sandstorm fronts + rain. Probabilities scale with `qualityScale()` (Low 0.55 / Normal 1.0 / High 1.35).
  - `initHerobrineWeather()` runs a 10-tick sound loop per player: nearest real boss in combat within 44 blocks selects blizzard (phase 2) or sandstorm (phase 3); retriggers the 15 s clips every 280 ticks; stops sound when leaving/out of combat/boss death; wrappers catch errors and fall back to `stopsound` if `stopSound` is unavailable.
- Wired `initHerobrineWeather()` in `startup.js`.

## Validator changes (`tools/validate_packs.mjs`)

- Added camera preset checks: required `minecraft:camera_preset`, valid namespace identifier + duplicate check, known vanilla `inherit_from`, radius 0.1–100, `view_offset` (2 numbers) / `entity_offset` (3 numbers), boolean `player_effects`; scans scripts for `meridian:shoulder_cam_N` references.
- Added sound checks: `sounds/sound_definitions.json` entries have non-empty `sounds`, each referenced audio file exists (`.ogg`/`.fsb`/`.wav`/`.mp3`), and `SOUND_*` constants in scripts map to defined sound events.
- Added item icon checks: every behavior item's `minecraft:icon` key resolves in `textures/item_texture.json` and the PNG exists.

## Manifest / release

- `behavior_pack/manifest.json` and `resource_pack/manifest.json` bumped to `3.2.0` (headers, modules, BP→RP dependency). `@minecraft/server` and `@minecraft/server-ui` remain `"beta"`; `min_engine_version` remains `[1, 26, 50]`.
- Existing GitHub releases/tags are preserved; only a new `v3.2.0` release/tag is added.

## Verification and limits

- `node tools/validate_packs.mjs` → 0 errors, 0 warnings (371 JSON files, 48 scripts, 43 particles, 27 animations, 13 controllers).
- `node --check` on all 48 behavior scripts → clean.
- Official sources recorded in `docs/VERIFICATION_SOURCES.md`: Microsoft Learn camera preset/command/Script API docs, Minecraft Wiki `/camera` history (follow_orbit + view_offset stable since 1.21.40.22, fixed_boom since 1.21.70.24; Learn page still marks third-person presets experimental, hence the fallback), UI/player/riding/raycast/Molang APIs, and VFXCore weather particle/sound schema.
- **No in-game runtime test was performed here.** Player-side verification still needed: v3.1.1 content-log errors gone, camera crafting/modes/settings/reticle/bow/mount behavior, weather VFX visibility/framerate and sound volume on mobile, and any camera preset content-log messages on 1.26.50+.
