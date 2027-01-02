# Third-party animation attribution

## Bedrock-OSS/bedrock-examples
- Project: https://github.com/Bedrock-OSS/bedrock-examples
- Adapted sources: `resources/guide/rp/animations/ghost.animations.json` and `resources/guide/rp/animation_controllers/ghost.ac.json`
- License: MIT
- Copyright: Copyright (c) 2020 SirLich

Ancient Abyss adapts the upstream ghost example's idle/movement keyframe patterns and idle/movement state-controller structure to its own geometry and bone names. The upstream ghost model, texture, and entity files are not included.

MIT License notice:

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


---

## v3.0.0-dev "Sovereign Eclipse" authored assets

All new v3.0.0-dev assets were authored fresh for this repository; no third-party bytes were copied:

- `resource_pack/textures/particle/abyss_spore.png`, `abyss_ember.png`, `abyss_frost.png`,
  `necropolis_dust.png`, `abyss_spark.png`, `abyss_ring.png`, `abyss_slash.png` — procedurally generated
  (white alpha masks tinted by Molang) with a small Python zlib/struct PNG writer; no source images used.
- `resource_pack/particles/abyss_burst.particle.json`, `abyss_ring_nova.particle.json`,
  `abyss_slash.particle.json`, `abyss_spore.particle.json`, `abyss_frost.particle.json`,
  `caldera_ember.particle.json`, `necropolis_dust.particle.json` — authored fresh for `meridian:*`.
- `resource_pack/animations/meridian_actions.animation.json`,
  `resource_pack/animation_controllers/meridian_aura.animation_controllers.json`,
  locator additions in editable `resource_pack/models/entity/*.geo.json`, and timeline effect cues in
  `broken_survivor.animation.json` — authored fresh. Reference packs were read for schema/technique study only.
- `behavior_pack/scripts/vfx.js` and `tools/validate_packs.mjs` — authored fresh (technique inspired by the
  phase-spread scheduler pattern observed in VFXCore; no code copied).

### Final pass addition (v3.0.0-dev)
- `resource_pack/textures/particle/abyss_eclipse.png` (96x96) — authored fresh via a procedural Python
  generator in this session (dark occulting moon disc + rayed white corona alpha mask + dashed orbit ring
  with 8 nodes). No source image, texture, or third-party bytes were used or copied.
- `resource_pack/particles/sovereign_eclipse_nova.particle.json` — authored fresh for
  `meridian:sovereign_eclipse_nova` (blend-material eclipse billboard tintable via `variable.tint_*`).
- Wiring in `heaven_lighting_controller.js`, `structures/abyss_structures.js`, `broken_survivor.js` and
  the `meridian_aura.animation_controllers.json` rewrite were written fresh for this repository. Reference
  packs were only read to verify Molang/controller syntax; no code or asset bytes were copied from them.

---

## Sky, cloud, and water visual assets copied for v3.1.0 "Sovereign Sky"

The user supplied the reference packs and explicitly authorized copying/extracting their sky, cloud, and visual assets for integration into this pack. The following files were copied **unmodified** (same bytes and MD5 hashes):

### Prizma Visuals 1.3.10 pack (`PrizmaVisuals_1.3.10.mcpack`, author: Al3xis5)
- `resource_pack/textures/environment/clouds.png` — from `subpacks/1/textures/environment/clouds.png` (MD5 `e70025f778f4fa2e28daa0f9620180dd`, 256×256 RGBA)
- `resource_pack/textures/environment/sun.png` — from `subpacks/1/textures/environment/sun.png` (MD5 `58189014627180b55e89d3839bffcbff`, 32×32 RGBA)
- `resource_pack/textures/caustic/caustics.png` — from `textures/caustic/caustics.png` (MD5 `111ca5138e8fcec74493f132982be8b9`, 256×16384 RGB)

### Realism Enhanced Visuals v1.1.0 pack (`Realism-Enhanced-Visuals-v1.1.0.mcpack`)
- `resource_pack/textures/environment/sun_vv.png` — from `textures/environment/sun_vv.png` (MD5 `f899179c48c676da1e73429232afe4fe`, 1024×1024)
- `resource_pack/textures/environment/moon_phases.png` — from `textures/environment/moon_phases.png` (MD5 `461be99446a186237416669fc9204060`, 1774×887 RGB)
- `resource_pack/textures/environment/weather.png` — from `textures/environment/weather.png` (MD5 `33bb7ecdb5f730da494b979536bb7433`, 32×32 RGBA)

All JSON configuration in `lighting/`, `atmospherics/`, `color_grading/`, `fogs/`, and `water/` was authored fresh for `meridian:*` / `minecraft:default_*` identifiers in this repository, using Prizma Visuals, Realism Enhanced Visuals, and Project Luna only as schema/parameter references (no JSON files copied verbatim).

---

## Third-person camera system — J's Better Camera 2.0 (author: Jerry)

The user supplied J's Better Camera 2.0 (`J's Better Camera BP` / `J's Better Camera RP`) and authorized adapting it into the `meridian:` namespace. No `LICENSE`/`LICENSE.txt` file was present in the supplied add-on archive.

- **Adapted behavior/scripts:** `behavior_pack/scripts/camera_system.js` is a clean reimplementation of the third-person camera remote concepts, mode cycling, shoulder-offset settings form, 3D reticle raycast, bow camera switching, and automatic mount-camera logic from J's `scripts/bvfunctions/view_settings.js`. All identifiers, dynamic-property keys, tags, form copy, and folder locations were rewritten for `meridian:`; the broken `bv:aim_preset` aim-assist call was not carried over.
- **Adapted camera presets:** `behavior_pack/cameras/presets/meridian_shoulder_cam_2..7.json` reproduce the shoulder `follow_orbit` preset values (radius 2.5 / 3 / 4 / 5 / 6 / 7 and view offset `[1.0, 0.3]`) re-keyed from `bv:shoulder_cam_2..7` to `meridian:shoulder_cam_2..7`. The format versions (`1.21.70` for `_2`, `1.21.90` for `_3.._7`) and `player_effects` placement follow J's working files.
- **Adapted particle:** `resource_pack/particles/camera_reticle.particle.json` adapts J's `crosshair_particle.json` instant billboard reticle schema to `meridian:camera_reticle` with the newly drawn `textures/ui/camera_reticle` texture and a size Molang variable.
- **Authored fresh (no bytes copied from J):** `behavior_pack/items/camera_view.json`, `behavior_pack/recipes/camera_view.json`, `resource_pack/textures/items/camera_remote.png`, `resource_pack/textures/ui/camera_reticle.png`, and the `item.meridian:camera_view.name` lang entry. J's recipe contained an invalid ingredient and was not copied; J's leftover/unused RP files (`biomes_client.json`, `blocks.json`, `splashes.json`, flipbook file, empty HUD override) were not copied.

## Herobrine weather VFX — VFXCore v1.8.3 (author: XiaoCraft)

The user supplied `VFXCore-v1.8.3.mcaddon` and authorized copying its weather VFX onto Herobrine. No `LICENSE`/`LICENSE.txt` file was present in the supplied add-on archive.

### Copied unmodified (same bytes, MD5-listed)

Weather textures — `resource_pack/textures/particle/herobrine_weather/` (copied from `VFXCore [RP]/textures/particle/`):
- `blizzard.png` (MD5 `a4e634874a7b999a57c1cfee22f1127a`)
- `blizzard_2.png` (MD5 `e4fc51407cb40c8092173b47cb46bb61`)
- `blizzard_3.png` (MD5 `6c349c499985447d1985aaf3c394b885`)
- `rain_sheet.png` (MD5 `5896c36181e690a6300e4e272417ab61`)
- `rain_surface.png` (MD5 `bf8c82ec6e5586b8715ad00e0c873f3d`)
- `rain_surface_2.png` (MD5 `c153fc2631aaab3fa31e1cbdd6c4a36d`)
- `rain_surface_3.png` (MD5 `4df02c6dce024e7ab4f6be2d07af4842`)
- `sandstorm.png` (MD5 `ddf5cd4c8fa508d9ea31c84cfec3172c`)
- `sandstorm_2.png` (MD5 `5b53b36e6f3928c646fac58e24cc03d9`)
- `sandstorm_3.png` (MD5 `7e11238a01ebf98769d5f46ad46bd91d`)
- `wind_wisp.png` (MD5 `6d4544657c79f861a223a4c9ac3a15f8`)

Weather ambient audio — `resource_pack/sounds/herobrine_weather/` (copied from `VFXCore [RP]/sounds/vfxcore/`):
- `blizzard.ogg` (MD5 `3a7aa6c88ade2de061d8a54b3bc925c0`, 286,022 bytes)
- `blizzard_2.ogg` (MD5 `dec85000e991c9ac1824cdb6084d9b5c`, 296,133 bytes)
- `blizzard_3.ogg` (MD5 `c5ccdf17768c7f56d60f8334e71f1b03`, 301,896 bytes)
- `blizzard_4.ogg` (MD5 `f7a053d3fe23da84072d6c639b0bea54`, 300,832 bytes)
- `sandstorm.ogg` (MD5 `0776341110a00e523360b165b1b18dfb`, 329,230 bytes)
- `sandstorm_2.ogg` (MD5 `d317ebe6fcd6dab9850538182e7d89ed`, 330,953 bytes)
- `sandstorm_3.ogg` (MD5 `349fb9e6bc5c7c59a614b34231bbf10f`, 334,665 bytes)
- `sandstorm_4.ogg` (MD5 `b50272582aaf05630c15b60369b70d87`, 337,170 bytes)

### Adapted for `meridian:`

- `resource_pack/particles/hb_rain_sheet.particle.json`, `hb_wind_wisp.particle.json`, `hb_rain_surface_2/3/4.particle.json`, `hb_blizzard_1..5.particle.json`, `hb_sandstorm_1..4.particle.json` — 14 weather particle definitions adapted from VFXCore's corresponding weather particles with identifiers changed to `meridian:hb_*` and texture paths changed to `textures/particle/herobrine_weather/...`; `format_version` remains `1.10.0`.
- `behavior_pack/scripts/herobrine_weather.js` — authored fresh phase scheduler that emits the adapted weather layers around the real Herobrine (rain in phase 1, blizzard/rain in phase 2, blizzard/sandstorm/rain in phase 3, neutral wind wisps) following the emission cadence studied in VFXCore's `weatherFx.js`; throttled, clamped to `dimension.heightRange`, skipped when no player is within 80 blocks, and scaled by `/meridian:vfx_quality`.
- `resource_pack/sounds/sound_definitions.json` — authored fresh `meridian:hb_blizzard` and `meridian:hb_sandstorm` sound events referencing the copied OGG clips (category `ambient`, volume 0.22 / 0.20, `stream: true`).
- **Not copied:** VFXCore scripts, fogs, local lighting, entities, animations, or other particles.

## Evaluated but not used — LordJJ Dynamic Third Person camera

The `3d camera` comparison also contained LordJJ's camera add-on (`dtp:dynamic_third_person`). It was **not** copied or adapted: its `LICENSE.txt` ("LORDJJ04 PROPRIETARY LICENSE v1.0") prohibits modifying, repackaging, or reusing its code, UI, textures, animations, and camera files without written permission. Camera Master v3.0.0 and Advanced Player Cameras RP v1.0.3 were also not used as camera bases (the latter is an incomplete RP stub dependent on an external behavior pack).
