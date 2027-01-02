# Ancient Abyss v3.0.0 — Reference Add-On Study

Status: study complete for the 10 reference files present in `/sdcard/Download/abyss_ref/` (the user expected 12; 2 were not present at study time).
Working copies were extracted read-only to a temp folder outside the repo; no reference file was modified and no reference content has been added to the project yet.

Target runtime for this study: Bedrock `1.26.50+`, `min_engine_version [1, 26, 50]`, Vibrant Visuals ON, Beta APIs ON, Upcoming Creator Features OFF, no ray tracing (`capabilities: ["pbr"]`).

---

## 1. Inventory

| # | File | Side(s) | Declared version / min engine | Standout contents |
|---|------|---------|-------------------------------|-------------------|
| 1 | `Actions__Stuff_113.mcpack` | RP | 1.1.68 / 1.26.40 | 20,574 files — 116 vanilla entity overrides, 3,492 animations in 17 files, 948 animation controllers in 11 files, 495 particles, 84 render controllers, 1,642 attachables, 693 models, 4,440 textures, 959 sounds, 3 UI files |
| 2 | `Better-on-Bedrock-Legacy.mcaddon` | BP + RP | 1.2.2 / 1.26.20 · `@minecraft/server 2.7.0`, `server-ui 2.0.0` | BP: 142 entities, 264 blocks, 276 items, 105 scripts, 353 features, 408 loot tables. RP: 89 animations, 40 controllers, 77 particles, 120 entity files, 7 UI JSONs, 5 biomes, 8 fogs |
| 3 | `PrizmaVisuals 1.3.10.mcpack` | RP | 1.3.0 / 1.16.200 · `capabilities: ["pbr"]`, 3 subpacks | Vibrant Visuals reference: 7 lighting, 7 atmospherics, 7 color gradings, 11 fogs, 3 water, 87 biome profiles, 1 point-lights map, 1 shadow setting, 1 PBR fallback |
| 4 | `Projectluna-2.0.0.mcaddon` | BP + RP | RP 1.10.0 / BP min 1.26.50 · `@minecraft/server 2.10.0`, `server-ui 2.2.0` | Closest runtime match. 168 particles (80 `particles_add`), 57 animations, 17 controllers, 3 lighting (1.26.0), 3 atmospherics, 3 color gradings, 5 fogs, 3 water, 18 UI JSONs, 66 scripts (obfuscated) |
| 5 | `Realism-Enhanced-Visuals-v1.1.0.mcpack` | RP | 1.1.0 / 1.26.10 | 8 lighting profiles (7 at 1.26.0), 6 atmospherics, 7 color gradings, 17 fogs at 1.21.90 (volumetric + water transition fog), 99 particles, 14 animations, 13 controllers, 90 biome files, local lighting, shadows, PBR, water |
| 6 | `Realism_VFX_Add-On.mcaddon` | BP + RP | 1.0.5 / 1.20.0 · `@minecraft/server 1.16.0` | 165 particles, 23 readable scripts (ambient effects, sun, weather, splash, noise/curves/vector utils), 8 entities, 5 fogs, 4 animations, 2 controllers |
| 7 | `RelicplayeranimationsV3.mcaddon` | BP + RP | 3.0.0 / 1.26.0 · `@minecraft/server 2.7.0` | 21 animation files (custom player rig: walk/sprint/jump/fall/eat/bow/trident/swim/fly/shield/first-person), 3 controllers, 1,856 attachables, 9 particle files, player entity override, camera perspective menu script |
| 8 | `VFXCore-v1.8.3.mcaddon` | BP + RP | 1.8.3 / 1.21.80 · `@minecraft/server 1.11.0` | 157 particles, 15 readable script modules (phase-spread scheduler, settings toggles, footprints, sun/moon flare, weather, lighting, drifts), 999 generated biome/time fog variants, local lighting 1.21.120, 111 sounds |
| 9 | `Zombie-Apocalypse.mcaddon` | BP + RP | 1.0.0 / 1.21.0 · `@minecraft/server 2.5.0` | 52 animations, 28 controllers (including 5 dedicated particle-only controllers), 11 particles, 44 custom entities, 37 scripts |
| 10 | `adventurecraft v0.6.0.mcaddon` | BP + RP | 0.6.0 / 1.26.0 | Small RP: 1 entity override, 2 models, 1 render controller, 1 UI JSON, 23 textures; BP assets + licence files. Low relevance |

**Missing files:** the user stated 12 add-ons were pasted, but only the 10 above were present. Two reference packs are still unidentified/missing.

---

## 2. Per-pack findings and reusable techniques

### 2.1 Prizma Visuals 1.3.10 — Vibrant Visuals colour/atmosphere (primary VV reference)

- **Lighting profiles are complete 24-hour curves**, not single values: sun illuminance peaks at noon (~90 lx in Prizma, vs our 78 lx), colour warms/cools through the day, moon illuminance is a 13-key curve with blue moon colour `[55,155,215]`, and `orbital_offset_degrees` shifts the sun arc across a 304°–330° range over the day.
- **Per-biome identity is done with ambient colour + illuminance + sky intensity + emissive desaturation**, not just sky colour: deep dark `ambient 0.1 [60,90,130] sky 0.22`, end `ambient 0.25 [70,50,100] sky 0.25` with magenta `flash` `{illuminance: 0.4, color: "#e21dc4"}`, soul/hell `ambient 0.6` in warm/cool colours, overworld `ambient 0.04 [150,130,130]`.
- **Atmospherics** are keyframed palettes (zenith/horizon + scattering strength) per profile; **color grading** is per-biome, using shadow/midtone/highlight bands and tone mapping.
- **Volumetric fog** uses `volumetric.density.air.max_density` (e.g. 0.0185 general, 0.2 deep dark) plus `media_coefficients` scattering/absorption (`scattering [0.09,0.09,0.09]`, `absorption [0.018,0.052,0.004]` for general air; deep dark `scattering [0.007,0.016,0.05]`, `absorption [0.2,0.07,0.01]`).
- **Water** (1.21.40 in Prizma, 1.26.0 in our pack): caustics (`enabled`, `frame_length`, `power`, `scale`) and wave fields (depth, frequency, speed, octaves, pull, mix, shape, direction increment).
- **Shadows:** `"shadow_style": "soft_shadows", "texel_size": 1024`.
- **PBR fallback:** `pbr/global.json` sets global `metalness/emissive/roughness/subsurface` arrays for blocks `[0,0,255,0]`, actors `[10,0,255,0]`, particles `[0,0,255,0]`, items `[10,0,255,0]`.
- **Point lights:** block-id → hex colour map (torches, candles, copper bulbs, soul fire etc.).
- **Biome profiles:** 87 client biomes each reference lighting/atmosphere/colour-grading/fog/water identifiers.
- **Takeaway:** our two biomes (`ancient_abyss_biome`, `sovereign_biome`) already use the same identifier plumbing. v3 can adopt Prizma's *technique* of driving identity through ambient colour + sky intensity + emissive + volumetric fog + water settings, and explore per-biome dynamic profiles (e.g. deeper areas / Sovereign Realm vs Abyss) without copying the biome matrix.

### 2.2 Project Luna 2.0.0 — modern 1.26.50 particle/VFX language

- **Particles:** 168 total; 80 use `particles_add`, 44 `particles_blend`, 39 `particles_alpha`. Heavy use of `particle_appearance_tinting` (154), `emitter_lifetime_once` (150), `emitter_rate_instant` (117), `particle_initial_spin` (73), and `particle_motion_parametric` (23). Texture sheets such as `eidolon_fx`, `duskreaper_soft`, `rune_orb`, `starfall_fx` give many shapes from one sheet.
- **Named effect families:** `eidolon_*` (charge, beam, blast, blast_shards, burst, trail, shield, hooks, warnings), `boss_intro_aura/ring`, `rune_*` (charge/core/orb/trail/spark/burst/shock/telegraph), `golem_*` (core beam/charge/flash/shards, slam variants, shock ring, dust), `duskreaper_blackhole_*` (core, embers, explode, flash, ring, shockwave), `*_telegraph` warning effects.
- **Hit-impact pattern (script):** on `entityHurt` from a player with an attack cause, resolve the hit point between entity location and head, offset forward 0.35, then `spawnParticle("zm:hit_impact", loc, molangVars)` with `setFloat("variable.impact_rot", …)` and `setColorRGB("variable.impact_color", …)` driven per weapon tier/type. This is a clean, cheap way to tint one particle per damage source.
- **Dynamic light pattern:** tracks held/equipped glow items and writes a temporary `minecraft:light_block` with `BlockPermutation` state `block_light_level` into air/liquid positions, cleaning up the exact previous block; listens to `playerInventoryItemChange` (with slot filter) and `playerHotbarSelectedSlotChange`, and tracks dropped glowing items on `entitySpawn`/`entityRemove`.
- **Lighting schema (1.26.0):** `directional_lights.orbital` wraps sun/moon/`orbital_offset_degrees`, and there is a `flash` block (`illuminance` + `color`), object-form `ambient {color, illuminance}`, and keyframed `sky.intensity`. Min engine matches ours (1.26.50), so this is the best format reference for a lighting schema upgrade.
- **Color grading:** compact midtone-only grade plus `temperature` block (`enabled`, `temperature` in K, `type: "color_temperature"`).
- **Caveat:** BP scripts are obfuscated; only their observable API usage/patterns can be studied, not copied. RP JSON is readable.

### 2.3 VFXCore v1.8.3 — scripted VFX orchestration (primary orchestration reference)

- **Scheduler:** one `system.runInterval(..., 1)` drives a task list; each task has `period`, a phase offset (`(nextPhase += 7) % p`) so heavy jobs do not all fire on the same tick, and auto-retires after 20 errors with one warning. Clean pattern for our per-tick VFX coordinate work on mobile.
- **Settings/toggles:** persisted through world dynamic properties (`vfxcore:allow_*`, `vfxcore:level_*`), cached with a 5 s TTL; `flushCache()` on change. Good model for a player/server VFX intensity toggle (Low/Normal/High).
- **Particle parameters via `MolangVariableMap`:** `emit(dim, id, loc, molangOf({ "variable.tint_r": …, "variable.alpha": …, "variable.lifetime": …, "variable.foot_scale": …, "variable.foot_yaw": … }))`; wind is exported as Molang variables too. One particle definition serves many surface/tint variants.
- **Surface-aware footsteps:** large `SURFACE_MAP` keyed by block id with colour/alpha/lifetime, footprint stride tracking from player velocity, left/right foot offset, skipping plants/liquids.
- **Sun/moon flare:** computes sun direction from time-of-day, spawns an invisible tagged flare entity ~60 blocks ahead, uses `getBlockFromRay` occlusion check; disables itself when Vibrant Visuals is on (`vibrantVisuals` default off).
- **Fog matrix:** 999 generated fog JSONs across biome × time × density level — shows that fog identity can be generated rather than hand-written (we should keep our own set small and curated).
- **Local lighting 1.21.120:** `minecraft:local_light_settings` with per-block `{light_color, light_type: "point_light" | "static_light"}`.
- **Readable scripts** (MIT-style attribution absent in manifest; check before any copying). Useful as architecture reference for v3's VFX service.

### 2.4 Realism Enhanced Visuals v1.1.0 — fog & lighting craft

- Fog format `1.21.90` with **height-based volumetric fog** (`uniform: false`, `max_density`, `max_density_height`, `zero_density_height`) and per-medium scattering/absorption for air/water/cloud.
- **Water-entry transition fog** block inside `distance.water.transition_fog` (`init_fog`, `min_percent`, `mid_seconds`, `mid_percent`, `max_seconds`) — directly usable for Abyss water.
- Eight lighting profiles at `format_version 1.26.0` (per-biome), one legacy `1.21.80` End profile. Confirms 1.26.0 lighting is in active use at 1.26.x.
- 14 environmental animations + 13 controllers (aurora, birds, butterflies, cherry drift, end meteors, ground fog, lantern blink, sand/snow dust, shooting stars, wind) — ambient VFX driven by attached entities and animation controllers rather than scripts.

### 2.5 Realism VFX Add-On — procedural VFX scripts

- 23 readable script modules: `ambient_effects`, `biomes`, `sun`, `weather_sound`, `splash`, `offhand_torch`, `horror_sound`, `dynamic_light`, plus a small math toolkit (`linear_curve.js`, `noise.js`, `vector.js`).
- 165 particle JSONs with hashed filenames; effect families show discrete "burst + debris + ember + flash + shockwave + smoke" sets (as also seen in VFXCore's `explosion_*` files: one logical explosion = 6 coordinated particle effects spawned together, each with a different role).
- Older API (`@minecraft/server 1.16.0`); patterns only, not code.

### 2.6 Actions & Stuff — locomotion & state-driven effects (animation reference)

- 116 vanilla client entity overrides using entity format `1.26.30`; names are obfuscated so only structure/technique is studyable.
- **Animation controllers carry effects directly:** 908 state entries across the 11 controller files attach `particle_effects` and/or `sound_effects` to states (e.g. a sleeping state loops a particle at a locator; states start/end with sounds). **235 animation files** embed timed `particle_effects` / `sound_effects` / `timeline` expressions at exact keyframe times.
- **Keyframed `blend_transition` curves** in controllers (a sampled ease curve instead of a scalar) — used at format `1.19.60`.
- **Ease-in blending via Molang:** animations are gated by expressions like `1 - Math.pow(1 - Math.clamp((v.timer - v.start) / 0.5, 0, 1), 3)`, and `on_entry` resets state variables.
- **Loop modes:** `hold_on_last_frame` for poses after one-shot attacks, `loop: true/false` animation flags, `timeline` expressions that set variables used by particles/animations.
- **Takeaway:** we can give each mob state-driven auras and exact-frame impact particles/sounds without adding per-tick script spawning, and use sampled blend curves to make transitions feel less mechanical. Because the pack is obfuscated, nothing will be copied from it.

### 2.7 Relic Player Animations V3 — animation authoring & player presentation

- Full custom player rig layer: 21 animation files covering movement, sprint, jump/fall/land, eat, bow/trident/crossbow, shield, swim, fly, first-person items; `blend_weight`, `override_previous_animation`, `loop: "hold_on_last_frame"` and one-shot action lengths (`0.15 s` pickup, `0.35–0.75 s` recoils).
- **Locator particle trails in animations:** `"particle_effects": {"0.0": {"effect": "trail", "locator": "trail2"}}` inside looping animations (`animation.fireball_trail`, `dragon_trail`, `glow_squid_trail`) — timed particle emission at a bone locator.
- **Scripted camera menu:** `player.camera.setCamera(...)` presets for first-person / third-person orbit radius 4 / 8 with `clear()`; `camera.setCamera("minecraft:follow_orbit", { entityOffset, radius, rotation })`.
- 1,856 attachables for first-person armor layers.
- **Takeaway:** if v3 touches player presentation, the lowest-risk pieces are camera framing for boss phase shifts/cutscenes and locator-based player trails; a full player animation replacement is a separate, riskier workstream (vanilla animation overrides can conflict with other packs and touch every player). Our mob models currently have **no locators at all** — adding named locators to existing geometry bones is a prerequisite for locator-based effects.

### 2.8 Better on Bedrock Legacy — custom UI, bosses, misc

- Custom UI overlays for boss bars (`ui/boss_bar.json`), HUD, toasts, chat, chest using collection bindings and `#clip_ratio` progress fills; `_ui_defs.json` registration pattern.
- 77 particles with named families (`seeker_beam`, `lich_orb_pulse`, `sojourn` staff spells, `inferior_flame_beam`, waystone activate/ambient, `ghost_necklace_poof`, `heal`, `ice_sparkle`, etc.).
- Architecture: script custom components (`custom_components/…`) registered against blocks/items; 105 scripts. Runtime is 1.26.20 with `@minecraft/server 2.7.0` (close to ours).
- 89 animations / 40 controllers for custom mobs with humanoid, boss and projectile rigs.

### 2.9 Zombie Apocalypse — dedicated particle animation controllers

- `RP/animation_controllers/Particles/*.json`: tiny controllers whose only job is to hold `particle_effects` in a state, attached to entities (e.g. `zombie_smoke` loops smoke at three locators while `query.is_alive`; `toxic_drip` always on; `immune_sparkles` when `query.is_sheared`).
- Clean separation: `Particles` controller files are independent of locomotion controllers, so an aura can be toggled by a single query without touching movement states.
- **Takeaway:** directly adopt this for mob auras/ambient VFX (idle glow, frost mist, void motes) using our own namespace and effects, once locators exist.

### 2.10 AdventureCraft v0.6.0

- Minimal RP sample (one UI JSON, one entity, two models). No technique worth adopting beyond a quick look at its UI JSON if needed. Low priority.

---

## 3. Cross-cutting patterns worth adopting in v3.0.0

| Pattern | Learned from | v3.0.0 use |
|---------|--------------|------------|
| Phase-spread, auto-retiring VFX scheduler | VFXCore | `scripts/vfx.js` central emitter used by boss/mob/environment effects |
| `MolangVariableMap` tint/scale/rotation/lifetime variables | VFXCore, Luna | Per-school colour variants (frost, tectonic, cryo, void, arcane, heaven) from shared particle definitions |
| State/controller-driven particle + sound effects with locators | A&S, Zombie Apocalypse | Mob auras, cast loops, timed impact bursts, no per-tick script cost |
| Timed `particle_effects`/`sound_effects` inside animation keyframes | A&S, Relic | Attack anticipation → hit frame → recovery cues on all 10 mobs |
| Multi-effect "charge → burst → residue" sets | Luna, Realism VFX | Boss phases, warden slams, mage casts, Herobrine abilities |
| Sampled/keyframed `blend_transition` + `on_entry` state vars | A&S | Smoother state changes; validate on 1.26.50 before shipping |
| Dynamic light blocks via `BlockPermutation(light_block, {block_light_level})` | Luna | Held `void_lantern` / glowing Abyssalite items (optional, cheap) |
| Lighting 1.26.0 schema (`orbital`, `flash`, object `ambient`, keyframed `sky.intensity`) | Luna, Realism EV | Sovereign/Abyss lighting upgrade with lightning flash tint |
| Volumetric fog media coefficients + height density + water transition fog | Prizma, Realism EV | Abyss/Sovereign fog depth, water-entry transition |
| Water caustics + waves + particle concentrations | Prizma, Luna | Per-biome Abyss/Sovereign water identity |
| Shadow texel size + PBR fallback + point-local light colours | Prizma | Final VV polish |
| Boss-bar / HUD custom UI patterns | BoB | Phase-aware Sovereign boss HUD (optional in v3) |
| Camera framing for key moments | Relic, Luna | Herobrine phase-shift framing (optional, guarded with `camera.clear()`) |

---

## 4. Copy vs. author recommendation

The reference packs are third-party works. The mod is private and not released, and limited copying of genuinely unreproducible assets is permitted by the user. Recommended policy for v3.0.0:

- **Author fresh (do not copy):** all animation JSON, animation controllers, scripts, geometry edits, particles, lighting/atmosphere/fog/color-grading/water configs. Techniques above are re-implemented in our `meridian` namespace. A&S and Luna behaviour scripts are obfuscated anyway; A&S/Relic/Luna/Prizma visual configs should be treated as calibration references, not pasted into our pack.
- **May copy with attribution (only if authoring falls short):** individual particle sprite sheets or sound files that are hard to reproduce procedurally (e.g. `eidolon_fx`-style sprite sheets or specific impact SFX). Every copied file must be listed in `THIRD_PARTY_NOTICES.md` with source pack and author. Vanilla sound identifiers via `sounds.json`/`playSound` remain the preferred route for audio.
- **Never copy:** player rigs/attachables (Relic), the Prizma biome matrix, or any obfuscated script code.

---

## 5. Gap list in the current mod relative to references

- Mob client entities have **no `particle_effects`/`sound_effects` maps**, no locator-based controller effects, and only one locomotion controller per mob with idle/walk (+ herobrine cast/glide). No attack/cast/phase effect or sound cues in animation controllers. `sounds.json` does define `entity_sounds` for all 10 mobs, but event coverage varies (wardens: ambient/hurt/death/step/attack; mages, echo dweller: ambient/hurt/death; broken survivor, herobrine: hurt/death only).
- No locators exist in any mob geometry.
- Only one controller per mob; `mark_variant` is used by Herobrine (0 neutral / 1 combat / 2 clone / 3 cast) but controllers only branch on 3 and movement.
- 20 particle JSONs, 10 of which are `heaven_*`; no shared tintable particle library and no central scripted VFX scheduler beyond `heaven_lighting_controller.js`.
- Lighting uses the conservative 1.21.80 schema (scalar ambient/sky); no `flash`, no keyframed sky intensity, no object-form ambient.
- Fogs already carry volumetric density (including height-based `max_density_height`/`zero_density_height`) and air/water media coefficients at `format_version 1.16.100`; they lack newer `transition_fog` (water entry) support and cloud/weather medium tuning. No PBR fallback (`pbr/global.json`) and no shadow `texel_size`.
- UI is limited to loading bar and codex form overrides; no phase-aware boss HUD or boss intro presentation beyond titles/action bar.

---

## 6. Missing information

- The two reference add-ons that were not present in `/sdcard/Download/abyss_ref/` are unknown; if they contain specific animation/VFX packs the user wants considered, they should be re-copied before Phase B starts.
