# The Ancient Abyss — Verification Sources & Rules

Persistent project source register. Update it whenever a phase relies on new APIs, schemas, or modder patterns.

## Runtime target and experiments
- Target the regular retail Minecraft Bedrock release chosen by the project owner. Do not require Minecraft Preview/Beta as the game client.
- The literal manifest dependency version "beta" for @minecraft/server means the Beta Script API track. It does not mean the Minecraft Preview game build.
- Enable the Beta APIs experiment in the retail world's Game Settings > Experiments when beta-track Script API features are used.
- Keep stable module dependencies stable where possible. Check peer dependencies and the target retail game's supported API versions before changing them.
- Minecraft product versions and Script API module versions are separate version tracks.

## Primary official sources
1. Microsoft Learn — Script Module Versioning
   https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/versioning?view=minecraft-bedrock-stable
2. Microsoft Learn — Experimental Features Toggle
   https://learn.microsoft.com/en-us/minecraft/creator/documents/experimentalfeaturestoggle?view=minecraft-bedrock-stable
3. Microsoft Learn — Script API reference
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/minecraft-server?view=minecraft-bedrock-stable
4. Microsoft Learn — ActionFormData
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server-ui/actionformdata?view=minecraft-bedrock-stable
5. Microsoft Learn — Working With Events
   https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/events?view=minecraft-bedrock-stable
6. Mojang — Bedrock Schemas
   https://github.com/Mojang/bedrock-schemas
7. Mojang — Bedrock Samples
   https://github.com/Mojang/bedrock-samples

## Established community/modder sources
1. Bedrock-OSS Bedrock Wiki — Scripting introduction and API versioning
   https://wiki.bedrock.dev/scripting/scripting-intro
   Cross-check API calls against Microsoft Learn.
2. Bedrock-OSS Bedrock Wiki — Trading behavior
   https://wiki.bedrock.dev/loot/trading-behavior
3. Rob-Keys — MC_Enchant_Mod
   https://github.com/Rob-Keys/MC_Enchant_Mod
   Demonstrates a scripted custom-enchantment framework; it is not a native engine enchantment registration API.
4. Justash01 — Item Editor
   https://github.com/Justash01/item-editor
   Demonstrates script-driven item abilities; use as a pattern only.
5. NetEase Chinese Edition references
   https://mc.163.com/dev/
   NetEase-only formats/APIs must not be copied into global Bedrock unless Mojang also supports the exact feature.

## Verification procedure for every phase
1. Read the exact PRD requirement and inspect all related repository files before editing.
2. Verify JSON against Mojang schemas and vanilla samples.
3. Verify API names, event payloads, method signatures, version tracks and execution restrictions against Microsoft Learn and target type definitions.
4. Compare patterns with established add-ons or open-source modder projects. Third-party code is supporting evidence, not an API contract.
5. Label claims as Officially verified, Modder reference, Inference, or Runtime untested.
6. Fetch every changed file after commit and validate the committed content.
7. Never claim in-game testing unless it was actually performed.
8. Preserve original BP/RP UUIDs, existing commands and unrelated phase behavior.
9. Never invent APIs, components, enchantment identifiers or JSON fields. If Bedrock lacks a native capability, use a clearly labelled script-based equivalent only when it has a real testable effect; otherwise document the limitation.

## Phase 23 source checks
- Action forms: Microsoft ActionFormData reference.
- Pylon interaction: Microsoft PlayerInteractWithBlockBeforeEvent reference.
- Inventory and equipment: Microsoft Container, EntityEquippableComponent, EquipmentSlot and ItemStack references.
- Custom item/block definitions: Mojang Bedrock Schemas and vanilla samples.
- Scripted enchantment pattern: Rob-Keys MC_Enchant_Mod and Justash01 Item Editor. These support script-driven effects, not native custom enchantment registration.

## Phase 21 — custom-dimension world generation references

### Official Microsoft / Mojang references
1. Microsoft Learn — Dimension components
   https://learn.microsoft.com/en-us/minecraft/creator/reference/content/dimensionreference/examples/dimensioncomponents/components?view=minecraft-bedrock-stable
   Confirms custom dimensions currently allow only the `void` generator and configure one `minecraft:default_biome` for the dimension.
2. Microsoft Learn — Dimension API
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/dimension?view=minecraft-bedrock-stable
   Reference for `Dimension.getBlock` and `Dimension.fillBlocks`, including unloaded-chunk/error behavior.
3. Microsoft Learn — World API
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/world?view=minecraft-bedrock-stable
   Confirms `World.seed` is a read-only string and exposes `tickingAreaManager`.
4. Microsoft Learn — TickingAreaManager API
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/tickingareamanager?view=minecraft-bedrock-stable
   Reference for temporary ticking areas, capacity checks, and cleanup.
5. Microsoft Learn — Game loops and timed callbacks
   https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/system-run-guide
   Explains `system.runJob` and generator-based time slicing for long-running tasks.
6. Microsoft Learn — Scripting performance
   https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/script-performance?view=minecraft-bedrock-stable
   Recommends granular work units and device-specific performance testing.
7. Microsoft Learn — Vanilla block listings
   https://learn.microsoft.com/en-us/minecraft/creator/reference/content/vanillalistingsreference/blocks?view=minecraft-bedrock-stable
   Confirms the vanilla `minecraft:barrier` block identifier used as a hidden completion marker.

### Community references (algorithmic guidance only)
1. Bedrock-OSS Bedrock Wiki — Dimensions
   https://wiki.bedrock.dev/world-generation/dimensions.html
   Cross-check for void-only custom dimensions and the role of the default biome.
2. Bedrock-OSS — World Generation Engine
   https://github.com/theaddonn/WGE
   Example of 16×16 chunk heightmaps, layered noise maps, biome selection, staged generation, and time-sliced jobs. This is an experimental community project; its README still lists biome implementation and performance work as TODO. It is not treated as a production-ready drop-in.
3. FonnyFofo — Minecraft Bedrock Custom Dimensions
   https://github.com/FonnyFofo/MinecraftBECustomDimensions
   Community example of scripted, deterministic terrain inside custom dimensions; use as design reference only and cross-check every API against Microsoft Learn.

### Phase 21 implementation rule
- The Ancient Abyss custom dimension remains a void-generator dimension with one default biome.
- Hadal Trenches, Hydrothermal Fissures, and Inverted Necropolis are scripted vertical strata, not three native engine biome IDs.
- Generate deterministically from the world seed, in small chunk-sized jobs, and keep a persistent completion marker that is written only after generation succeeds.
- Do not overwrite legacy generated chunks automatically; existing builds must be preserved. Evaluate the improved generator in a fresh test world.
- Static code/JSON verification is not a substitute for in-game testing on the supported retail Bedrock client with Beta APIs enabled.

## Phases 4–12 source checks

### Official Microsoft / Mojang references
- Block placement direction trait (cardinal state): https://learn.microsoft.com/en-us/minecraft/creator/reference/content/blockreference/examples/traits/placement_direction?view=minecraft-bedrock-stable
- Block placement position trait (vertical_half): https://learn.microsoft.com/en-us/minecraft/creator/reference/content/blockreference/examples/traits/placement_position?view=minecraft-bedrock-stable
- Custom stair support shape: https://learn.microsoft.com/en-us/minecraft/creator/reference/content/blockreference/examples/blockcomponents/minecraftblock_support?view=minecraft-bedrock-stable
- Multi-box collision shapes: https://learn.microsoft.com/en-us/minecraft/creator/reference/content/blockreference/examples/blockcomponents/minecraftblock_collision_box?view=minecraft-bedrock-stable
- Block transformation (rotation/translation): https://learn.microsoft.com/en-us/minecraft/creator/reference/content/blockreference/examples/blockcomponents/minecraftblock_transformation?view=minecraft-bedrock-stable
- Player gliding state: https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/player?view=minecraft-bedrock-stable
- Mojang Bedrock sample firework entity identifier: https://github.com/Mojang/bedrock-samples/blob/main/behavior_pack/entities/fireworks_rocket.json
- Container API (first empty slot and setItem): https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/container?view=minecraft-bedrock-stable

### Implementation decisions and known limits
- Phase 4 portal contact remains a five-tick feet/head polling approximation because the portal block has no collision and there is no matching player-inside-block event. Return prefers a safe Overworld air pocket at Y=-50 near the saved X/Z; if none exists, it falls back to the exact saved entry point to avoid suffocation or solid-block teleporting.
- Phase 5 uses minecraft:firework_rocket for the item-use event and minecraft:fireworks_rocket for spawned entities. The Elytra is drained to one durability and never broken; this is a workaround, not a native Elytra-disable switch.
- Phase 7 scans a small loaded area around End players for Bedrock minecraft:frame blocks, reads the documented minecraft:item_frame BlockItemFrameComponent, and requires the displayed item to be minecraft:elytra before injecting Null Cores into an adjacent chest. Missing Shulker guardians are retried independently. The vanilla end_city_treasure loot-table override was removed to preserve vanilla loot. Block item-frame component reference: https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/blockitemframecomponent?view=minecraft-bedrock-stable
- Phase 8 requires a complete 30×30 Reinforced Deepslate ring and now checks all four sides. The reverse Warden roar remains an approximation: vanilla sound playback has no reverse-playback parameter; pitch 0.5 is not actual reversed audio.
- Phase 9 only accepts an Echo Shard interaction on a block belonging to a complete 30×30 Reinforced Deepslate frame. The shard is consumed only after the transit routine reports success.
- Phase 10 vibration suppression is NOT POSSIBLE through the supported custom-block Script API: vanilla vibration propagation cannot be cancelled from this script. Slowness III is the closest built-in movement penalty (approximately 45%, not exactly 40%); Depth Strider/Abyssalite boots remain exempt.
- Phase 11 uses minecraft:placement_direction, minecraft:placement_position, multi-box collision, minecraft:support shape stair, and block transformations for directional/top-bottom stair states. Slabs now support top and bottom placement. These JSON changes still require in-game collision/placement testing.
- Phase 12 exact local block-light subtraction is NOT POSSIBLE through the supported custom-block controls. minecraft:light_dampening affects light passing through the block, not a radius around it. The script applies Darkness to players within a three-block sphere as a visual approximation only.

Static verification does not establish successful retail-client runtime behavior. Test these phases in a disposable world on the project's stated Bedrock target with Beta APIs enabled before treating them as gameplay-verified.

## v2.10.0 — Made in Heaven visual rework source checks (Sovereign Realm)

### Official Microsoft / Mojang references (verified before editing)
1. Microsoft Learn — Color Grading and Tone Mapping customization (Vibrant Visuals)
   https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/colorgradingtonemappingcustomization?view=minecraft-bedrock-stable
   Documents `shadows.shadowsMax` range 0.1–1.0, `highlights.highlightsMin` range 1–20, contrast/gain/gamma/offset/saturation ranges, and `tone_mapping.operator` values including `aces`.
2. Microsoft Learn — Lighting customization (Vibrant Visuals)
   https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/lightingcustomization?view=minecraft-bedrock-stable
   Documents lighting format version 1.26.0, `directional_lights.orbital.sun/moon.illuminance` (0–110000 lx) and `color` keyframes, `ambient.illuminance` (0–5), `sky.intensity` (0.1–1.0), and `emissive.desaturation`.
3. Microsoft Learn — Atmospherics customization (Vibrant Visuals)
   https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/atmosphericscustomization?view=minecraft-bedrock-stable
   Documents atmosphere format 1.21.40, `horizon_blend_stops`, `rayleigh_strength` (≤11), `sun_mie_strength` (≤60), `moon_mie_strength` (≤20), `sun_glare_shape` (≤50), `sky_zenith_color`, `sky_horizon_color`.
4. Mojang Bedrock Schemas — color grading
   https://github.com/Mojang/bedrock-schemas/blob/main/schemas/rp/deferred_rendering/color_grading.schema.json
   https://github.com/Mojang/bedrock-schemas/blob/main/schemas/rp/deferred_rendering/highlights.schema.json
   https://github.com/Mojang/bedrock-schemas/blob/main/schemas/rp/deferred_rendering/shadows.schema.json
   Confirms shadows/highlights configuration types and `highlightsMin` minimum 1 / maximum 20.
5. Mojang Bedrock Schemas — particles
   https://github.com/Mojang/bedrock-schemas/blob/main/schemas/rp/particles/index.schema.json
   https://github.com/Mojang/bedrock-schemas/blob/main/schemas/rp/particles/client_particles_particle_appearance_billboard.schema.json
   https://github.com/Mojang/bedrock-schemas/blob/main/schemas/rp/particles/client_particles_particle_initial_spin.schema.json
   https://github.com/Mojang/bedrock-schemas/blob/main/schemas/rp/particles/client_particles_particle_effect.schema.json
   Confirms particle format 1.10.0 components, billboard facing modes (`lookat_xyz`, `lookat_y`, `rotate_xyz`, `emitter_transform_xz`, `direction_y`), and `particle_initial_spin` fields.

### Implementation decisions and known limits
- Sovereign lighting now uses balanced sun illuminance (3200 lx peak golden daylight, golden-hour around 1500 lx, falling to 4 lx at midnight) instead of the previous 18 lx or 109500 lx extremes, so surfaces stay readable without clipping to white.
- Color grading keeps ACES tone mapping with highlights gain reduced (0.72/0.70/0.66) and `highlightsMin: 1.15`, so emissive VFX and sunlit textures roll off instead of blowing out.
- Atmosphere uses a dawn-glow zenith/horizon palette with moderate Rayleigh (≤4.6) and Mie (≤5.2) strengths, keeping the sky luminous without white haze.
- New particle effect JSONs (`heaven_grand_sigil`, `heaven_shockwave`, `heaven_flare`, `heaven_aurora_ribbon`, `heaven_motes`) use format 1.10.0 and reference generated PNG sprites under `resource_pack/textures/particle/`; `heaven_lighting_controller.js` schedules them per boss phase with mobile-friendly intervals.
- Static JSON/PNG validation only. In-game visual appearance (exposure, sky palette, VFX scale) is runtime untested on the target Android Bedrock client and should be tuned in a disposable world with Vibrant Visuals enabled.

## v2.10.1 — Sovereign Realm exposure calibration fix (anti-whiteout)

### Additional official / vanilla reference checked
1. Mojang Bedrock Samples — default lighting `resource_pack/lighting/global.json`
   https://github.com/Mojang/bedrock-samples/blob/main/resource_pack/lighting/global.json
   Vanilla daylight calibration: `sun.illuminance` = `100.0` at noon (keyframes `0.0`/`1.0` = noon, `0.5` = midnight), `moon.illuminance` = `0.4`, `ambient.illuminance` = `0.02`, `sky.intensity` = `1.0`.
2. Mojang Bedrock Samples — default atmosphere `resource_pack/atmospherics/atmospherics.json`
   https://github.com/Mojang/bedrock-samples/blob/main/resource_pack/atmospherics/atmospherics.json
   Vanilla scattering calibration: `sun_mie_strength` ≤ 0.75, `moon_mie_strength` = 0.0, `sun_glare_shape` ≤ 0.074, `rayleigh_strength` 5–10.

### Implementation decisions and known limits
- The v2.10.0 values (`sun.illuminance: 3200 lx`, `moon.illuminance: 32 lx`, `sun_mie_strength` up to 5.2, `sun_glare_shape` up to 16) were ~32× vanilla daylight and produced pink/white sky wash-out and cream-white blocks in device screenshots.
- v2.10.1 recalibrates to vanilla-relative values: sun peak `72 lx` (golden hours 22–46 lx, midnight 0.12 lx), moon `0.35–1.1 lx`, ambient `0.024–0.032 lx`, sky intensity `0.38–0.52`, `sun_mie_strength` 0.1–1.5, `moon_mie_strength` 0.08–0.28, `sun_glare_shape` 0.1–0.16. Sky palette/scattering keeps the golden morning-glow horizon over indigo zenith while obsidian, polished slate, sovereign frame and Herobrine keep their real colors.
- Static JSON validation only; final visual exposure must still be confirmed on the target Android Bedrock client with Vibrant Visuals enabled.

## v2.10.2 — Sky richness, content-log error fixes & 1.26.50 schema alignment

### Official / vanilla references checked
1. Mojang Bedrock Samples tag `v1.26.50.4` (exact target runtime) — `resource_pack/lighting/global.json`
   https://github.com/Mojang/bedrock-samples/blob/v1.26.50.4/resource_pack/lighting/global.json
   Uses `format_version: "1.21.80"` with `directional_lights.orbital` + scalar `orbital_offset_degrees`, keyframed sun/moon illuminance and RGB-array colors, scalar `ambient.illuminance`/`ambient.color`, and scalar `sky.intensity`.
2. Mojang Bedrock Samples tag `v1.26.50.4` — `resource_pack/atmospherics/atmospherics.json`
   https://github.com/Mojang/bedrock-samples/blob/v1.26.50.4/resource_pack/atmospherics/atmospherics.json
   Uses RGB arrays (`[r, g, b]`) for keyframed `sky_zenith_color`/`sky_horizon_color` and keyframed floats for scattering/blend stops at `format_version: "1.21.40"`.
3. Mojang Bedrock Samples tag `v1.26.50.4` — `resource_pack/color_grading/color_grading.json`, `resource_pack/water/water.json`
   Current vanilla color grading schema is `format_version: "1.21.90"`; water uses `1.21.120`.
4. Microsoft Learn — Lighting customisation / Atmospherics customisation / Key Frame JSON Syntax
   https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/lightingcustomization?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/atmosphericscustomization?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/keyframejsonsyntax?view=minecraft-bedrock-stable
   Confirms `ambient`/`sky.intensity` keyframing is a 1.26.0 lighting-schema feature while sun/moon keyframes are supported since 1.21.40/1.21.80; keyframed color values accept RGB arrays or hex strings.
5. Microsoft Learn — Creating Custom Dimensions (default biome fallback behaviour)
   https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/custom-dimension-api-tutorial?view=minecraft-bedrock-stable
   Confirms `minecraft:default_biome` names a biome available in the world (custom biomes allowed) and logs a warning + falls back to `minecraft:ocean` only if the biome cannot be found.
6. Mojira MCPE-243818 — Rejoining inside a custom dimension logs a false "default biome not found, falling back to ocean"
   https://bugs.mojang.com/browse/MCPE-243818
   Reproduced by Mojang as a false warning on world join/rejoin into any custom dimension whose `minecraft:default_biome` is a custom biome; `Dimension.getBiome` and rendering still use the declared biome. No pack-side identifier change can silence this engine bug.
7. `@minecraft/server` Entity.isValid / Entity.getDynamicProperty guards
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/entity?view=minecraft-bedrock-stable
   `isValid` must be checked before reading dynamic properties on entity/player handles inside events and deferred `system.run` callbacks.

### Implementation decisions and known limits
- Content-log `[Lighting][error]-Expected keyframes.`: all lighting files moved to the vanilla-proven `1.21.80` schema with scalar `ambient`/`sky.intensity`/`orbital_offset_degrees`, and all keyframed colors in lighting and atmospherics converted to RGB arrays, eliminating untested combinations (1.26.0 ambient/sky keyframes and hex strings inside keyframes) on the 1.26.50 runtime.
- Content-log `InvalidEntityError` in `herobrine.js`: `isCreativeLocked`/`isCheatLocked` now guard `player?.isValid` inside `try/catch`, and `beforeEvents.playerGameModeChange` validates the player handle, wraps the dynamic-property read, and guards the deferred `sendMessage`.
- Content-log `[Blocks][warning]-Default biome 'meridian:sovereign_biome' ... was not found`: the biome is correctly declared in both packs (`behavior_pack/biomes/sovereign_biome.biome.json` and `resource_pack/biomes/sovereign_biome.client_biome.json`) and referenced by `behavior_pack/dimensions/sovereign_realm.json`; the warning matches Mojira MCPE-243818 (false warning when rejoining inside a custom dimension with a custom default biome) and is not caused by a missing or misnamed pack file. Biome IDs were intentionally not changed.
- Sky "too bland" fix keeps exposure anti-whiteout while increasing color richness: richer royal azure/indigo zenith (`[46, 62, 168]` noon) with vivid violet/magenta dusk transitions, saturated amber/coral/rose horizon (`[255, 198, 104]` → `[255, 132, 70]` → `[255, 96, 118]`), widened horizon blend band (`start` 0.20–0.26, `max` 0.44–0.58), Rayleigh raised to 3.6–5.6 (still below vanilla 5–10), sun Mie held at 0.55–1.15 (was up to 1.5), sun glare kept ≤0.12. Sky intensity raised 0.52 → 0.78, ambient 0.032 → 0.038 lux, sun peak 72 → 78 lx (still below vanilla 100 lx). Color grading bumped to `1.21.90` with stronger saturation (midtones ~1.13–1.16) and protective highlight roll-off (gain 0.82/0.80/0.76, `highlightsMin` 1.10).
- Static JSON/schema validation only; the visual balance on the target Samsung Android client with Vibrant Visuals enabled remains to be confirmed in-game.


---

## v3.0.0-dev "Sovereign Eclipse" additions (static verification)

### APIs and schemas checked
1. `@minecraft/server` `MolangVariableMap.setFloat` — variable names are set with the `variable.` prefix
   (matches VFXCore working pattern `m.setFloat("variable.wind_dx", dx)` and particle `v.wind_dx`).
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/molangvariablemap?view=minecraft-bedrock-stable
   Our new tintable particles (`meridian:abyss_burst`, `meridian:abyss_ring_nova`, `meridian:abyss_slash`) read
   `variable.tint_*`, `variable.alpha`, `variable.scale`, `variable.fx_lifetime`, `variable.yaw`, each with a
   `?? default` so client-side animation-triggered particles (which carry no script Molang map) still render.
2. Custom command registration with `mandatoryParameters` + `CustomCommandParamType.Integer` and
   `CustomCommandStatus` return — same pattern already used by `meridian:locate_structures` etc.; used by
   `meridian:vfx_quality <0|1|2>`.
3. Geometry locators: Bedrock geometry `bones[].locators` map names to model-space `[x, y, z]` coordinates
   (verified against Mojang/bedrock-samples `resource_pack/models/entity/camel.geo.json`, e.g. body locator
   `driver_seat: [0, 30, -11]` on a body bone pivoted at `[0.5, 20, 9.5]`).
   https://github.com/Mojang/bedrock-samples/blob/main/resource_pack/models/entity/camel.geo.json
4. Client entity effect maps and animation keyframes: `description.particle_effects` /
   `description.sound_effects` alias map and animation `particle_effects` / `sound_effects` keyed by seconds
   with `{ "effect": "<alias>", "locator": "<locator>" }` — verified against Mojang/bedrock-samples
   `resource_pack/entity/blaze.entity.json` (`particle_effects`) and Better on Bedrock reference animations.
5. Animation controllers: state-level `particle_effects` (`[{ "effect": "...", "locator": "..." }]`) and
   scheduled one-shot gesture states using `query.life_time`, `query.is_alive`, `query.all_animations_finished`
   — query usage confirmed in reference packs (Actions & Stuff controllers, BoB). No sampled `blend_transition`
   curves were introduced (kept scalar blends to avoid an unverified 1.26.50 schema risk).
6. Shadows `texel_size` on `minecraft:shadow_settings` `format_version: "1.21.80"` — matches Realism Enhanced
   Visuals and Actions & Stuff `shadows/global.json`, so the value stays inside the already-proven 1.21.80 schema.
7. PBR fallback `resource_pack/pbr/global.json` at `format_version: "1.21.40"` with
   `minecraft:pbr_fallback_settings.*.global_metalness_emissive_roughness_subsurface` — same file layout and
   format version as Realism Enhanced Visuals and Prizma Visuals; manifest already declares `capabilities: ["pbr"]`.

### Deliberately not changed (unverified / regression risk)
- Lighting files stay on the proven `1.21.80` schema (v2.10.2 fix). No 1.26.0 ambient/sky keyframing or lighting field
  changes were made without in-game testing, so the v2.10.0 `Expected keyframes` regression cannot return.
- Fog files stay at `1.16.100` without adding `transition_fog` (seen in Actions & Stuff only at `1.21.90`).
- Atmosphere / color grading / water / local lighting parameter values were left at v2.10.2 calibration.
- Animated gesture one-shots are subtle and only trigger on idle schedules; they have not been visually tuned in-game.

### Known static limits
- `node tools/validate_packs.mjs` + `node --check` only. No Minecraft runtime test was performed; visual balance,
  particle culling, aura pulse cadence, locator placement on skeletons, and mobile FPS still need in-game review.

### Final bug-fix pass + "Sovereign Eclipse" nova (v3.0.0-dev)

1. Animation-controller timers no longer use the `%` operator. Earlier controller drafts used
   `query.life_time % <period>`, which had no precedent in any of the reference packs; the rewritten
   `meridian_aura.animation_controllers.json` uses the verified `on_entry` variable assignment +
   `query.life_time >= variable.<timer>` / `q.life_time - v.<timer>` pattern seen in
   - Actions & Stuff controllers (`on_entry: ["v.epervz=Math.random(3,6);"]`, transition `q.state_time>=v.epervz`),
   - Project Luna `luna_attack.animation_controllers.json` (`q.life_time - v.luna_atk_t0 > v.luna_atk_len`),
   - Realism Enhanced Visuals (state-time timeouts `q.state_time > 3.0`).
   State-level `particle_effects` are one-shot on state entry (state transitions straight back to `cool`),
   same pattern as Project Luna `blood_moon.animation_controllers.json` and the BoB particle controllers.
   Gesture one-shots are non-looping (`loop: false`) and fall back to `query.state_time >= N` in case
   `query.all_animations_finished` is late, so they can never latch.
2. `meridian:sovereign_eclipse_nova` particle uses `particles_blend` (dark disc must occlude, additive
   cannot darken) with `Math.clamp(...)` inside particle expressions — `Math.clamp` in particle JSON is used
   in Better on Bedrock `ambient_lights.particle.json` etc.; alpha fade `Math.pow(1 - t, ...)` style is a
   plain Molang expression built from the same `variable.particle_age / variable.particle_lifetime` ratio
   already used by the project's v3 particles.
3. `cutscenes.js`: `safeClearCamera` / `playerLeave` now cancel every pending `system.runTimeout` handle via
   `system.clearRun` (Script API `system.clearRun(runId)`), and the safety-release timeout only clears the
   camera if its own timer array is still the active sequence for that player.

### Static checks after this pass
- `node tools/validate_packs.mjs` -> 0 errors, 0 warnings (348 JSON, 46 scripts, 28 particles).
- `node --check` on every behavior script -> clean.
- No in-game runtime test was performed for this pass either.

### v3.1.0 "Sovereign Sky" — Overworld desert whiteout + Prizma/Realism sky integration

**Whiteout diagnosis (static, verified against vanilla 1.26.50.4 and reference packs):**
- Vanilla `resource_pack/lighting/global.json` at tag `v1.26.50.4` uses sun illuminance 100 lux (`minecraft:default_lighting`), moon 0.4 lux, ambient 0.02 lux. Prizma Visuals 1.3.10 peaks at 90 lux; Realism Enhanced Visuals 1.1.0 peaks at 108 lux. Our previous global override peaked at 109,880 lux, and paired it with ACES plus an un-enabled highlights block whose gain reached 1.16.
- Vanilla `plains.client_biome.json` binds `minecraft:default_lighting`, `minecraft:default_color_grading`, `minecraft:default_atmospherics`; `desert.client_biome.json` binds `minecraft:desert_lighting`, `minecraft:desert_color_grading` (`generic` tone mapping, 4400 K), `minecraft:desert_atmospherics`. Since 1.21.90 vanilla per-biome files take precedence over global defaults, so a 109,880-lux global default mixed across biome boundaries with 100-lux vanilla per-biome settings and mismatched tone mapping, causing the sandy/desert whiteout.
- Our old `resource_pack/atmospherics/global.json` declared `minecraft:default_atmosphere` (singular) instead of vanilla's `minecraft:default_atmospherics`, so it never applied; it was removed.

**Changes verified against:**
- Microsoft Learn Light Sources: `https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/lightingcustomization?view=minecraft-bedrock-stable` — schema for `orbital`, `flash`, `ambient` (0.0–5.0 lux, keyframed since 1.26.0), `sky.intensity` (0.1–1.0, keyframed since 1.26.0), `emissive.desaturation`.
- Microsoft Learn Color Grading and Tone Mapping: `https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/colorgradingtonemappingcustomization?view=minecraft-bedrock-stable` — `shadows`/`highlights` require `enabled: true`; `shadowsMax` 0.1–1.0; `highlightsMin` 1.0–4.0; gain/contrast/gamma/offset/saturation ranges; `temperature` (`white_balance`/`color_temperature`, 1000–15000 K); tone mapping operators including `aces` and `generic`.
- Microsoft Learn Biome Customization: `https://learn.microsoft.com/en-us/minecraft/creator/documents/vibrantvisuals/biomecustomization?view=minecraft-bedrock-stable` — per-biome JSON bindings and 1.21.90 precedence rule.
- `Mojang/bedrock-samples` `v1.26.50.4`: `resource_pack/lighting/global.json`, `lighting/desert_lighting.json`, `atmospherics/atmospherics.json`, `atmospherics/desert_atmospherics.json`, `color_grading/color_grading.json`, `color_grading/desert_color_grading.json`, `biomes/desert.client_biome.json`, `biomes/plains.client_biome.json`, `water/water.json`; JSON schema directories confirmed `client/biome/1.21.130`, `server/biome/1.21.110`, and `client_server/dimension/1.26.50` exist in 1.26.50 (our existing biome/dimension format versions remain valid).
- Reference packs (user-authorized): Prizma Visuals 1.3.10 (`lighting/`, `fogs/General.json` 1.21.90 cloud medium + `henyey_greenstein_g`, `water/water.json` caustics texture + waves), Realism Enhanced Visuals 1.1.0 (`lighting/global.json` 1.26.0 keyframed orbital offset/sky intensity/flash, `fogs/general_fog.json` 1.21.90 transition fog + cloud medium, `water/water.json`), Project Luna 2.0.0 (`water/*.json` 1.26.0 `sampleWidth`/`shape`/`speed_scaling`; `fogs/*.json` 1.21.90 HG).

**Copied binary assets (unmodified; see `THIRD_PARTY_NOTICES.md`):** Prizma `clouds.png`, `sun.png`, `caustic/caustics.png`; Realism `sun_vv.png`, `moon_phases.png`, `weather.png`.

**Files changed:** `resource_pack/lighting/global.json`, `resource_pack/color_grading/global.json`, `resource_pack/atmospherics/global.json` (deleted), `resource_pack/water/{global,sovereign_water,abyss_water}.json`, `resource_pack/lighting/sovereign_lighting.json`, `resource_pack/atmospherics/sovereign_atmosphere.json`, `resource_pack/color_grading/sovereign_color_grading.json`, `resource_pack/fogs/{sovereign_fog,heaven_herobrine_fog}.json`, `behavior_pack/scripts/heaven_lighting_controller.js` (`clearHeavenFogForPlayer` now issues guarded `camera @s clear`), pack manifests bumped to 3.1.0, `README.md`, `THIRD_PARTY_NOTICES.md`, `development-logs/phase33-desert-whiteout-prizma-sky.md`.

**Static checks:** `node tools/validate_packs.mjs` -> 0 errors / 0 warnings (347 JSON, 46 scripts); `node --check` on every behavior script -> clean. No in-game runtime test was performed.

### v3.1.1 hotfix — repair v3.1.0 startup regressions (verified against player content log + official docs/samples)

**Evidence from the player's 1.26.70-era content log (`@minecraft/server` available 2.12.0 / 2.13.0-beta; `@minecraft/server-ui` available 2.4.0 / 2.5.0-beta):**
- `requested invalid version [3.1.0] of [@minecraft/server-ui]` and `requested invalid version [3.1.0] of [@minecraft/server]` -> `failed to create context` / `no runtime or context available`. Cause: v3.1.0's version-bump script overwrote the string script-module dependency versions with the pack version array `[3,1,0]`. Cascades: `meridian:gloom_door_interact` custom component not registered, `gloom_door` block parse failure, missing `meridian:gloom_door` references.
- `fogs/sovereign_fog.json` and `fogs/heaven_herobrine_fog.json`: `media_coefficients | weather | child 'weather' not valid here. Failed to validate fog schema` -> `cannot find fog definition 'meridian:sovereign_fog'`. Verified allowed media: vanilla `v1.26.50.4` `resource_pack/fogs/*.json` and Realism Enhanced Visuals 1.1.0 (format `1.21.90`) use `media_coefficients` keys `air`, `water`, `cloud` only, while `density` additionally allows `weather`.
- `unhandled request for unknown variable 'variable.next_aura'` from `resource_pack/animation_controllers/meridian_aura.animation_controllers.json`: fixed by assigning `variable.next_aura` in the `cool` state `on_entry` for all five aura controllers.

**Official verification for the dependency fix:**
- Minecraft Bedrock 1.21.120 changelog ("Optionally set version property to \"beta\" to always choose the latest beta version of the module"): `https://www.minecraft.net/en-us/article/minecraft--bedrock-edition-1-21-120`
- Microsoft Learn `@minecraft/server` and `@minecraft/server-ui` module docs confirm beta module versions (26.70: `@minecraft/server` 2.13.0-beta, `@minecraft/server-ui` 2.5.0-beta) and the peer-dependency match between server `"beta"` and server-ui `"beta"`.

**Files changed in v3.1.1:** `behavior_pack/manifest.json`, `resource_pack/manifest.json`, `resource_pack/fogs/sovereign_fog.json`, `resource_pack/fogs/heaven_herobrine_fog.json`, `resource_pack/animation_controllers/meridian_aura.animation_controllers.json`, `tools/validate_packs.mjs` (new guards for script dependency version strings, fog media keys, and unassigned Molang variables), `README.md`, `development-logs/phase34-v3.1.1-hotfix.md`.

**Static checks:** `node tools/validate_packs.mjs` -> 0 errors / 0 warnings (347 JSON, 46 scripts); `node --check` on all 46 behavior scripts -> clean. No in-game test was available in this environment; device confirmation by the player is still required.

---

## v3.2.0 "Tempest Lens" — Camera Remote + Herobrine weather VFX (static verification)

### Camera system sources checked
1. Microsoft Learn — Third Person Camera Preset Overview
   https://learn.microsoft.com/en-us/minecraft/creator/documents/camerasystem/camerapresetthirdperson?view=minecraft-bedrock-stable
   Defines `minecraft:follow_orbit` / `fixed_boom` parameters (`radius` 0.1–100, `view_offset`, `entity_offset`, `starting_rot_*`) and the JSON sample `{ format_version, minecraft:camera_preset: { identifier, inherit_from: "minecraft:follow_orbit", radius, view_offset } }`. The page still carries an "experimental" banner for the third-person presets.
2. Minecraft Wiki — `/camera` command history
   https://minecraft.wiki/w/Commands/camera
   Version history states the `view_offset` option, the `entity_offset` option, and `minecraft:follow_orbit` became available **without** the "Creator Cameras: New Third-Person Presets" experimental toggle in 1.21.40.22, and `minecraft:fixed_boom` in 1.21.70.24. On the 1.26.50+ target these presets are therefore expected to load with Upcoming Creator Features OFF; `camera_system.js` nevertheless includes a guarded fallback to the stable `minecraft:third_person` camera via both command and `Camera.setCamera` for worlds/commands where a preset is rejected.
3. Microsoft Learn — `/camera` command reference
   https://learn.microsoft.com/en-us/minecraft/creator/commands/commands/camera?view=minecraft-bedrock-stable
   Confirmed command syntax `camera <players> set <preset> ease <time> <easing> view_offset <x> <y>`, `camera @s clear`, and `view_offset` on `set`.
4. Microsoft Learn — Script API `Camera` class & option types
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/camera?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/camerafixedboomoptions?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/camerasetposoptions?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/camerasetlocationoptions?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/camerasetrotoptions?view=minecraft-bedrock-stable
   Confirmed `setCamera(preset, options)` overloads, `CameraFixedBoomOptions.viewOffset`/`entityOffset`, `EaseOptions.easeTime`/`easeType` (`EasingType.InOutQuad`), and `Camera.clear()`.
5. Microsoft Learn — `EntityComponentTypes` / `EntityRidingComponent`
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/entitycomponenttypes?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/entityridingcomponent?view=minecraft-bedrock-stable
   Confirmed `EntityComponentTypes.Riding` (`minecraft:riding`) and `entityRidingOn` for auto mount detection; `Equippable` + `EquipmentSlot.Mainhand` for bow detection; `Health` and `Inventory` component checks.
6. Microsoft Learn — `Dimension.getBlockFromRay` / `getEntitiesFromRay`, `EntityRaycastHit`, `Direction`
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/dimension?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/entityraycasthit?view=minecraft-bedrock-stable
   Verified block- and entity-raycast usage for the 3D aim reticle (`block`, `face`, `faceLocation`; `entity`, `distance`).
7. Microsoft Learn — `ModalFormData` beta options / UI
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server-ui/modalformdata?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server-ui/modalformdataslideroptions?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server-ui/modalformdatadropdownoptions?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server-ui/modalformdatatoggleoptions?view=minecraft-bedrock-stable
   Confirmed `header`/`divider`/`label`, `slider(label,min,max,{valueStep,defaultValue,tooltip})`, `dropdown(...,{defaultValueIndex,tooltip})`, `toggle(...,{defaultValue})`, and filtering `response.formValues` for `undefined` header/divider slots.
8. Microsoft Learn — `Player` / `Entity` / `MolangVariableMap` / `EasingType`
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/player?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/entity?view=minecraft-bedrock-stable
   https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/molangvariablemap?view=minecraft-bedrock-stable
   Verified `playSound`, `stopSound` (pre-release, wrapped in try/catch with `stopsound` fallback), `isSneaking`, `getHeadLocation`, `getViewDirection`, `getRotation`, `runCommand`, `MolangVariableMap.setFloat("variable.size", ...)`, and `EasingType.InOutQuad`.
9. Item/recipe schema — matched existing working files in this repo
   `behavior_pack/items/abyss_codex.json` and `behavior_pack/recipes/abyss_codex.json` (`format_version: "1.21.60"`, `menu_category: { category: "items", group: "meridian:itemGroup.name.abyss_items" }`, `minecraft:icon`, `minecraft:glint`, `minecraft:hand_equipped`, `minecraft:use_modifiers`, `minecraft:cooldown`; shapeless recipe with unlock list). `resource_pack/textures/item_texture.json` got the `camera_remote` key pointing at `textures/items/camera_remote`.

### Weather VFX sources checked
1. VFXCore v1.8.3 (user-supplied, author XiaoCraft) — `VFXCore [RP]/particles/*.json`, `textures/particle/*.png`, `sounds/vfxcore/*.ogg`, `sounds/sound_definitions.json`, `VFXCore [BP]/scripts/modules/weatherFx.js` and `sounds.js`. Studied particle schema (`format_version: "1.10.0"`, `particles_blend`, `emitter_rate_steady`/instant, `emitter_lifetime_once`), emission cadence (immersive rain every 8 ticks; blizzard every 28 ticks; sandstorm every 24 ticks), and sound definitions (`format_version: "1.14.0"`, category `ambient`, `is3D: false`, `stream: true`). Weather particle JSONs were adapted under `meridian:hb_*`; copied textures and OGGs are listed with MD5 hashes in `THIRD_PARTY_NOTICES.md`.
2. Existing pack particle format & helpers — `behavior_pack/scripts/vfx.js` (`emit`, `qualityScale`, `getHeightRange`, `hasPlayerNearby`, `clampLocation`) and existing `resource_pack/particles/*.particle.json` already use `format_version: "1.10.0"` and `meridian:*` identifiers.
3. Skill-doc guardrails followed: clamped Y against `dimension.heightRange`, skip emission when no player is within 80 blocks, throttled via the existing 8-tick Herobrine `tickLoop`, guarded all entity handles with `isValid`, and stopped ambient loops on player leave / out of combat / boss death.

### Static-only limits (v3.2.0)
- Verification in this environment was limited to `node tools/validate_packs.mjs` (now also checking camera presets, sound definitions/audio files, and item icons) and `node --check` on every behavior script. No Minecraft client was available here.
- Player-side checks still needed: v3.1.1 content-log errors cleared, Camera Remote recipe/crafting and all four modes in-game, shoulder offsets/reticle/bow/mount automation, Herobrine phase weather particles + ambient loop volume/performance on mobile, and whether any custom `camera_preset` content-log warning appears on 1.26.50+.
