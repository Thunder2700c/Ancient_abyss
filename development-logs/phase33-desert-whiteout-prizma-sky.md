# Phase 33 — Overworld desert whiteout fix + Prizma/Realism sky integration (v3.1.0 "Sovereign Sky")

## Issue 1 — Overworld white screen when entering sandy/desert biomes

**Symptom:** Moving from dirt/plains into a sandy/desert biome turned the entire view white (HUD normal); returning to dirt restored normal rendering.

**Root cause (static analysis):**
- `resource_pack/lighting/global.json` overrode `minecraft:default_lighting` with sun illuminance up to **109,880 lux** (roughly 1,000× vanilla's 100 lux and every working reference pack: vanilla `1.26.50.4` = 100, Prizma = 90, Realism = 108).
- `resource_pack/color_grading/global.json` overrode `minecraft:default_color_grading` with ACES tone mapping plus an un-enabled `shadows` block and `highlights` gain up to `1.16`, so the default-ACES pairing only existed in biomes bound to the global defaults (plains/dirt). Biomes using vanilla per-biome bindings (desert: `minecraft:desert_lighting` + `minecraft:desert_color_grading` with `generic` tone mapping and 4400 K temperature) mixed with our out-of-scale global configuration, producing extreme overexposure/whiteout on biome transition.
- `resource_pack/atmospherics/global.json` declared `minecraft:default_atmosphere` (singular) while vanilla `plains.client_biome.json` references `minecraft:default_atmospherics` (plural); the file was dead weight and misnamed compared to vanilla `atmospherics/atmospherics.json`.

**Fix:**
- Rewrote `resource_pack/lighting/global.json` to schema `1.26.0` with the identifier `minecraft:default_lighting`, vanilla-calibrated 100 lux peak sun keyframes, moon 0.32–0.8 lux, ambient 0.045, `flash` 10 lux, keyframed `sky.intensity` 0.62–0.80, and our gold/rose twilight palette retained.
- Rewrote `resource_pack/color_grading/global.json` (`1.21.90`): ACES, shadows enabled with `shadowsMax: 0.35`, highlights enabled with `highlightsMin: 4.0`, highlight gains clamped below 1.0 (`0.94/0.92/0.88`), temperature white balance 6500 K, midtones contrast 1.10 / saturation 1.14.
- Deleted the dead `resource_pack/atmospherics/global.json` so Overworld biomes inherit vanilla `minecraft:default_atmospherics` instead of a stale singular identifier.
- Hardened `clearHeavenFogForPlayer()` in `heaven_lighting_controller.js` to run `camera @s clear` after removing the heaven fog, so a white-gold camera fade can never linger when leaving the Sovereign Realm.

## Issue 2 — Prizma/Realism-style sky, clouds, and water

Copied (unmodified, hashes recorded in `THIRD_PARTY_NOTICES.md`):
- `resource_pack/textures/environment/clouds.png` (Prizma 1.3.10, working cloud map)
- `resource_pack/textures/environment/sun.png` (Prizma 1.3.10)
- `resource_pack/textures/environment/sun_vv.png` (Realism Enhanced Visuals 1.1.0, 1024×1024 VV sun)
- `resource_pack/textures/environment/moon_phases.png` (Realism Enhanced Visuals 1.1.0, photoreal 8-phase moon sheet)
- `resource_pack/textures/environment/weather.png` (Realism Enhanced Visuals 1.1.0)
- `resource_pack/textures/caustic/caustics.png` (Prizma 1.3.10)

Water settings upgraded (format `1.26.0`):
- `resource_pack/water/global.json`, `sovereign_water.json`, `abyss_water.json` now reference `textures/caustic/caustics.png` and use Prizma/Realism/Project Luna-verified `caustics` (`frame_length`, `scale`, `power`) and `waves` fields (`depth`, `frequency`, `frequency_scaling`, `mix`, `octaves`, `pull`, `sampleWidth`, `shape`, `speed`, `speed_scaling`, `direction_increment`).

## Issue 3 — Sovereign Realm sky/lighting overhaul

- `resource_pack/lighting/sovereign_lighting.json`: schema `1.26.0`; sun peak 104 lux (Realism-calibrated scale), pearlescent gold → rose → violet → indigo keyframed colors, moon 0.6–2.2 lux, keyframed `orbital_offset_degrees`, `flash` 70 lux `[186,140,255]`, ambient 0.12 `#9a94e0`, keyframed `sky.intensity` 0.26–0.42, emissive desaturation 0.06.
- `resource_pack/atmospherics/sovereign_atmosphere.json`: expanded 13/15-stop keyframed Rayleigh/Mie/glare curves and richer multi-stop zenith/horizon colors across sunrise/twilight/night.
- `resource_pack/color_grading/sovereign_color_grading.json`: ACES with properly enabled shadows (`shadowsMax 0.35`) and highlights (`highlightsMin 4.0`), clamped highlight gain, and 6400 K white balance.
- `resource_pack/fogs/sovereign_fog.json` and `heaven_herobrine_fog.json`: upgraded from `1.16.100` to `1.21.90`; added water `transition_fog`, `weather` medium, `cloud` media coefficients, denser layered air volumetrics with height falloff, and `henyey_greenstein_g` for air/water (0.55/0.35 and 0.60/0.40).

## Reference sources used (no MCP servers connected)

- Microsoft Learn: Light Sources (`lightingcustomization`), Color Grading and Tone Mapping (`colorgradingtonemappingcustomization`), Biome Customization (`biomecustomization`) — verified JSON field names/ranges (`ambient.illuminance 0..5`, `sky.intensity 0.1..1.0` keyframed since 1.26.0, `shadows`/`highlights` require `enabled: true`, `highlightsMin` valid range, ACES/generic operators, per-biome files take precedence since 1.21.90).
- `Mojang/bedrock-samples` tag `v1.26.50.4`: `resource_pack/lighting/global.json` (100 lux), `lighting/desert_lighting.json`, `atmospherics/atmospherics.json`, `atmospherics/desert_atmospherics.json`, `color_grading/color_grading.json`, `color_grading/desert_color_grading.json`, `biomes/desert.client_biome.json`, `biomes/plains.client_biome.json`, `water/water.json`; schema directories confirmed `client/biome/1.21.130`, `server/biome/1.21.110`, and `client_server/dimension/1.26.50` are valid format versions.
- Local reference packs (user-provided): `PrizmaVisuals_1.3.10.mcpack` (lighting ~90 lux + ACES, fog 1.21.90 cloud medium + Henyey-Greenstein, water waves/caustics), `Realism-Enhanced-Visuals-v1.1.0.mcpack` (lighting 1.26.0 108 lux, keyframed sky intensity, flash, fog 1.21.90 transition fog + cloud medium, water), `Projectluna-2.0.0.mcaddon` (water format 1.26.0 `sampleWidth`/`shape`/`speed_scaling`, fog 1.21.90).

## Static validation

- `node tools/validate_packs.mjs`: 347 JSON files, 46 scripts, 28 particles, 27 animations, 13 controllers — 0 errors, 0 warnings.
- `node --check` on all 46 behavior scripts: clean.
- No in-game test performed; Overworld biome transition, Sovereign sky/cloud appearance, and volumetric fog balance still require device verification.

> **Post-release correction (v3.1.1):** The v3.1.0 manifests accidentally wrote `[3,1,0]` as the `@minecraft/server` and `@minecraft/server-ui` dependency versions, which broke script loading, and both rewritten fog files contained an invalid `media_coefficients.weather` key. See `development-logs/phase34-v3.1.1-hotfix.md` for the repair.
