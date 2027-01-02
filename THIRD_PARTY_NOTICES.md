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
