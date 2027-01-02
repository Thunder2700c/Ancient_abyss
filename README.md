# The Ancient Abyss

**The Ancient Abyss** is a large-scale Minecraft Bedrock add-on built around a new endgame dimension. It is designed to turn the Dragon Egg into the beginning of another adventure, with its own world, progression, equipment, creatures, encounters, and secrets.

## Current release — v3.2.0 "Tempest Lens"

**Requirements:** Minecraft Bedrock `1.26.50+` · Vibrant Visuals ON · Beta APIs ON · Upcoming Creator Features OFF · no ray tracing (`capabilities: ["pbr"]`).

- **Camera Remote (`meridian:camera_view`):** craftable item (iron ingots + amethyst shard + redstone) that cycles four camera modes — Clear, Third Person, Shoulder View, and Shoulder View (Mount). Sneak + use opens a settings hub for shoulder side, horizontal/vertical offsets, camera and mount distances, 3D aim reticle toggle/range, and automation options.
- **Shoulder camera presets:** six `meridian:shoulder_cam_2..7` `follow_orbit` presets (radius 2.5/3/4/5/6/7, view offset `[1.0, 0.3]`) adapted from J's Better Camera 2.0. Includes smooth easing, a 3D aim reticle particle, automatic mount camera via the Riding component, optional bow/crossbow camera switching, respawn item return, and a guarded fallback to the standard third-person camera if presets are unavailable.
- **Herobrine weather VFX:** phase-driven weather around the real Herobrine — wind wisps while neutral, rain sheets/splashes in Phase 1, blizzard fronts in Phase 2, and blizzard/sandstorm/rain in Phase 3 — plus `meridian:hb_blizzard` / `meridian:hb_sandstorm` ambient loops. Emission respects `/meridian:vfx_quality`, chunk height bounds, and skips when no player is within 80 blocks.
- **Adapted VFX assets:** 14 `meridian:hb_*` weather particles, 11 copied weather textures, and 8 copied ambient OGG clips from VFXCore v1.8.3 (XiaoCraft); camera script/preset/reticle concepts adapted from J's Better Camera 2.0 (Jerry). Full attribution and MD5 hashes are in `THIRD_PARTY_NOTICES.md`; verification sources are in `docs/VERIFICATION_SOURCES.md`.
- **Validator hardened:** now also checks camera preset identifiers/fields, sound definitions and referenced audio files, item icons in `item_texture.json`, and known `meridian:shoulder_cam_*` references in scripts.

## Previous release — v3.1.1 "Sovereign Sky" (hotfix)

**Requirements:** Minecraft Bedrock `1.26.50+` · Vibrant Visuals ON · Beta APIs ON · Upcoming Creator Features OFF · no ray tracing (`capabilities: ["pbr"]`).

- **Hotfix (v3.1.1):** Fixed the v3.1.0 startup break. The manifests accidentally replaced the script module dependency versions with the pack version, so the game rejected the script context, which cascaded into the Gloom Door component and custom dimensions failing. `@minecraft/server` and `@minecraft/server-ui` are now both declared as `"beta"` (the 1.21.120+ alias that always resolves to the installed beta module).
- **Hotfix (v3.1.1):** Removed the invalid `weather` medium from `media_coefficients` in `sovereign_fog.json` and `heaven_herobrine_fog.json` so the fog schema validates and `meridian:sovereign_fog` resolves in the Sovereign biome.
- **Hotfix (v3.1.1):** Initialized `variable.next_aura` on entry to the `cool` state in all five aura animation controllers, fixing the "unhandled request for unknown variable 'variable.next_aura'" content-log error.
- Fixed the Overworld whiteout when crossing from dirt/plains into sandy/desert biomes by recalibrating the global Vibrant Visuals lighting to vanilla's 100-lux scale and pairing it with a bounded ACES color grade (highlights no longer gain above 1.0); the dead, mis-identified global atmosphere override was removed.
- Integrated Prizma/Realism-style sky and water visuals: realistic sun (`sun_vv.png`), moon phases, clouds, and weather textures, plus animated caustics and wave settings on water.
- Upgraded Herobrine's Sovereign Realm with calibrated keyframed lighting (104 lux sun, pearlescent gold/violet palette, End flash, keyframed sky intensity), richer multi-stop sky scattering, temperature grading, and volumetric fog with cloud medium and Henyey-Greenstein phase.
- Leaving the Sovereign Realm now also clears any lingering camera fade.

## Earlier release — v3.0.0 "Sovereign Eclipse"

**Requirements:** Minecraft Bedrock `1.26.50+` · Vibrant Visuals ON · Beta APIs ON · Upcoming Creator Features OFF · no ray tracing (`capabilities: ["pbr"]`).

- Clean presentation: native boss bars and cinematic title cards replace action-bar spam, bracketed chat tags, and the custom boss HP overlay.
- Reworked Broken Survivor encounter with clean lore, duel and yield menus, plus fresh combat VFX.
- New VFX service with a persisted particle quality setting (`/meridian:vfx_quality 0|1|2`), tintable combat particles, biome-specific Abyss ambience, and the authored "Sovereign Eclipse" nova.
- Mob aura and gesture animation controllers, timeline attack FX cues, softer Vibrant Visuals shadows, and a PBR fallback.
- Static validator (`tools/validate_packs.mjs`) and documented verification sources (`docs/VERIFICATION_SOURCES.md`).

## What we're building

The Ancient Abyss is intended to feel like a complete dimension rather than a small collection of new blocks and mobs.

- **A new endgame journey:** Discover a hidden portal in an Ancient City and unlock access to the Abyss through a progression path involving the Ender Dragon's Dragon Egg and rare Null Cores found in End Ships.
- **A distinct dimension:** Explore a dark, vast world inspired by the mystery of the deep ocean and the atmosphere of a fantasy abyss. Its identity includes unusual terrain, custom biomes, hanging ruins, underground spaces, caves, and a low enclosed ceiling.
- **New resources and progression:** Mine dimension-specific materials and develop a new equipment tier, including Abyssalite, with its own crafting and upgrade path.
- **Creatures and allies:** Encounter original hostile creatures and powerful enemies, while also discovering the Echo Dwellers and systems for interacting and trading with them. The project also includes a way to create a friendly Resonant Warden.
- **Survival systems:** Build and use dimension-specific mechanics for resting, respawning, protection, and surviving the Abyss.
- **Bosses and encounters:** Work through increasingly dangerous encounters, unique enemy abilities, a citadel, and a final confrontation with Herobrine.
- **A cohesive visual and audio identity:** Develop custom block and item textures, models, animations, sounds, lighting, fog, and effects so the dimension feels like one connected world.

These features are being developed and refined in stages. Some systems are already present in the project, while others remain part of the planned experience.

## Visual direction

The Abyss should have a strong visual identity of its own—not simply look like default Minecraft with darker fog. We want rich colours, striking environments, distinctive materials, and atmosphere. We also intend to explore compatibility with vibrant visual and resource packs, including packs such as Prizma, rather than making the experience depend only on vanilla visuals.

## Our ambition

Our goal is to push Minecraft Bedrock add-on development far beyond what players normally expect. We want **The Ancient Abyss** to rival or surpass at least 80% of Java Edition mods in overall ambition, depth, gameplay, and presentation—and give Java players a reason to be jealous. 💀

That is the standard we're aiming for, not a claim that the project has already reached it.

**The Ancient Abyss is a work in progress.** We are building it phase by phase, connecting its world generation, progression, creatures, combat, and presentation into one substantial Bedrock experience.
