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
