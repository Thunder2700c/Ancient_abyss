# Phase 32 — v3.0.0 "Sovereign Eclipse" Dev Overhaul (local `v3.0.0-dev` branch)

Status: **work-in-progress on local branch `v3.0.0-dev`**. Not released, not tagged, `main` untouched.
Manifest versions intentionally remain at 2.10.2 until the release candidate is approved.

## Presentation / overlays cleanup
- Deleted `behavior_pack/scripts/boss_hud.js` (custom HP action-bar boss overlays) and removed its wiring from
  `startup.js`. Native `minecraft:boss` bars and titles remain the only boss UI.
- Removed every `.onScreenDisplay.setActionBar(...)` gameplay call across the scripts: broken survivor (18),
  abyssal anchor, convergence, echo dweller, harmonic pylon, resonance cocoon, resonant warden, sovereign realm,
  herobrine, cryo/tectonic/void duos, abyssalite, trophy auras, structures, living abyss, heaven controller.
  Important gameplay feedback remains as chat lines, titles, particles, and sounds.
- Rewrote `story_director.js`: no `ACT / PART / FINAL ACT` banners, no multi-line `[Story]` dumps. Material
  milestones and landmark discoveries now show a clean title card (optional) plus at most one concise hint line.
  Landmark cards: Echo Sanctuary, Tectonic Crag, Glacial Trench, Singularity Spire, Sovereign Sanctum.
  Added `meridian:story_replay`; first join is silent (no cold-open spam).
- Rewrote `cutscenes.js`: clean title cards and camera framing for Abyss arrival, Iron Threshold, Gate unseal,
  Sanctum, and the two Herobrine phase shifts; removed all "60×60 …" technical captions. Guaranteed camera clear
  timers preserved.
- `transit.js`: removed the `[The Ancient Abyss v2.10.2] Biome: …` chat line; arrival is the camera vignette only.
- `herobrine.js`: cleaned `[HEROBRINE]`, `[Godbreaker Lock]`, `[Firewall]`, `[Void Seal]`, `[Glitch Barrier]`,
  `[True Sight]`, `[VICTORY]` chat/action-bar noise into short prose; phase shifts use clean titles
  (`THE RIFT ASCENDS`, `THE FRACTURED GOD`); Reality Break title simplified.

## Broken Survivor UI & story
- Nametag cleaned to `§c§lThe Broken Survivor` (dropped `§kKaelen` glitch tag); native boss bar name updated in
  `behavior_pack/entities/broken_survivor.entity.json`; `guidebook.js` no longer uses `[Kaelen]`; `splashes.json`
  glitch splash replaced with "Beneath the world, silence remembers.".
- Redesigned ActionFormData/MessageFormData flow: `openPreFightMenu` (Who are you? / What waits behind the gate? /
  The Resonance Cocoon / Challenge him → confirm duel), `showLorePage` with three lore pages (The First Player,
  The Sovereign Sanctum, The Resonance Cocoon), `openSurrenderMenu` (lore, Walk away, Enter the Golden Gate),
  clean 3-beat pre-fight monologue with title card. Preserved dynamic properties/events:
  `meridian:survivor_mode`, `meridian:survivor_lives`, `survivor_waiting`, `survivor_amnesiac_seen`,
  `meridian:set_combat / set_yield / set_parry` and all reward logic.
- Survivor attacks now emit tinted `abyss_burst` / `abyss_slash` / `abyss_ring_nova` particles via `vfx.js`
  (amber axe, cyan sword, gold totem/yield, green golden apple, violet splash) alongside existing sounds.

## Abyss dimension & regional ambience
- `living_abyss.js`: removed spawn alert action bars; replaced with distance sounds (warden heartbeat, amethyst
  resonate). Ambient atmosphere now biome-specific:
  - abyssal_garden → `meridian:abyss_spore`
  - shattered_shelf → `meridian:abyss_frost`
  - sulfuric_caldera → `meridian:caldera_ember` + `meridian:sulfuric_steam`
  - petrified_necropolis → `meridian:necropolis_dust`
  with per-biome sound palette, VFX quality scaling, and `emit()` clamping.
- `fog.js`: marine snow now goes through `vfx.js` `emit()` with quality scaling (no raw spawnParticle).

## WS1 — VFX foundation
- New `behavior_pack/scripts/vfx.js`: phase-spread scheduler (`every`), `emit` / `emitTinted` with heightRange
  clamping, `MolangVariableMap` tint helper (`tintMap`), persisted quality (`meridian:vfx_quality` world dynamic
  property, values 0/1/2), auto-retiring tasks after repeated failures, `/meridian:vfx_quality <0|1|2>`.
- New authored particles + PNG masks: see `THIRD_PARTY_NOTICES.md`. Tintable particles use `?? default` Molang so
  they also work from animation keyframes without a script variable map.
- `heaven_lighting_controller.js`: all particle emits routed through `emit()`; sky streak count reduced at Low
  quality; phase announcements changed from action bars to title cards.
- `broken_survivor.js` combat VFX wired through `emit` / `tintMap`.

## WS2 — Mob locators, effect maps, aura controllers, gesture animations
- Added `meridian_loc_feet / _chest / _head / _hand_right / _hand_left` (+ `meridian_loc_staff` for mages) to the
  9 editable geometries. `echo_dweller.geo.json` untouched (protected); its aura uses entity root (no locator).
- New `meridian_actions.animation.json`: `warden.chest_pulse`, `mage.channel`, `echo.chime` — subtle one-shots with
  keyframed particle/sound cues at the gesture apex.
- New `meridian_aura.animation_controllers.json`: aura pulse controller per family (warden 0.6s, mage 0.5s,
  survivor 0.75s, herobrine 0.4s, echo 0.8s) and gesture schedulers (warden 8s, mage 7s, echo 9s).
- All 10 client entities gained `particle_effects` + `sound_effects` alias maps and wire the aura/gesture
  controllers in `scripts.animate`; `axe_slam` / `sword_slash` gained timeline impact/slash FX cues.
- `mark_variant` meanings unchanged (no new variant values); no new gameplay mechanics.

## WS3 — Vibrant Visuals polish (safe subset)
- `resource_pack/shadows/global.json`: added `"texel_size": 1024` on `soft_shadows` (same 1.21.80 schema as
  Realism Enhanced Visuals / Actions & Stuff).
- Added `resource_pack/pbr/global.json` PBR fallback (format 1.21.40, MARS arrays; same layout as Realism EV /
  Prizma; `capabilities: ["pbr"]` already declared).
- Lighting/fog/atmosphere/color-grading/water schemas and tuning were intentionally left at v2.10.2 to avoid
  reintroducing the v2.10.0 `Expected keyframes` lighting error without in-game validation.

## WS6 — Validator, docs
- Added `tools/validate_packs.mjs`: JSON parse of all 347 files, particle texture existence, particle alias /
  sound alias / locator / animation / controller / geometry / render-controller cross-references, custom particle
  ids used in scripts, protected asset SHA-256 checks, manifest version consistency.
- Updated `docs/VERIFICATION_SOURCES.md` and `THIRD_PARTY_NOTICES.md`.

## Static validation (no in-game claim)
- `node tools/validate_packs.mjs` → 0 errors, 0 warnings (347 JSON, 46 scripts, 27 particles, 27 animations,
  13 controllers).
- `node --check` on all 45 behavior scripts + validator → clean.
- Protected files verified byte-identical to `main` (SHA-256 in validator).

## Pending before release
- User acceptance + explicit approval before version bump to 3.0.0, tag, push, or `.mcaddon` build.
- In-game checklist: title card timing/readability, survivor menus on phone UI, aura cadence & locator positions,
  particle density on low-end devices, Vibrant Visuals look, clean content log.
- Two reference add-ons from `/sdcard/Download/abyss_ref/` remain unidentified; nothing in this phase depends on them.

## Final bug-fix pass + "Sovereign Eclipse" nova

### Bug fixes
1. **Animation controllers (`resource_pack/animation_controllers/meridian_aura.animation_controllers.json`)**
   - Removed every `query.life_time % <period>` modulo expression (unverified Molang operator, no reference-pack
     precedent). Aura pulses and gesture schedulers now use the verified `on_entry` variable timer pattern:
     `variable.next_aura = query.life_time + <period>;` with `query.life_time >= variable.next_aura`.
   - Aura `pulse` state emits one-shot `particle_effects` and transitions straight back to `cool`; gesture
     one-shots are non-looping and exit on `query.all_animations_finished || query.state_time >= N`.
2. **Cutscene camera cleanup (`behavior_pack/scripts/cutscenes.js`)**
   - `safeClearCamera`, `playSequence` re-entry and `playerLeave` now cancel all pending `system.runTimeout`
     handles through a shared `cancelSequence(playerId)` helper (`system.clearRun`), so stale shot timers can no
     longer re-apply a camera after death, skip, leave or a newer sequence.
   - Safety-release timeout now only clears the camera if its own timer list is still the active sequence.
3. **Presentation leftovers**
   - Removed bracketed chat tags still present after the overlay cleanup: `hollow_receptacle.js` (`[REALITY
     REFORGED]` / `[REALITY TEAR]`), `ritual.js` (`[SPIRAL RING ATTUNED]`), `sovereign_realm.js`
     (`[THE SOVEREIGN SANCTUM]`).
   - `trade_handler.js` `showTradeResult` prefix was stripped to empty strings by the earlier regex; restored to
     clean `§a✦ ` / `§c✦ ` glyph prefixes.
   - `echo_dweller.js` `/meridian:dweller_trust` + trust message unified to the same clean `§7... §f... §8(...)`
     style; `vfx.js` header typo `Responsibilites` fixed.

### Fresh cool addition — "Sovereign Eclipse" nova
- New authored sprite `resource_pack/textures/particle/abyss_eclipse.png` (96x96 procedural: opaque dark moon
  disc, white rayed corona mask tintable to gold, dashed orbit ring with 8 nodes).
- New authored particle `resource_pack/particles/sovereign_eclipse_nova.particle.json`
  (`meridian:sovereign_eclipse_nova`, `particles_blend`, grows 0.55x -> 1.1x over lifetime, alpha fades out,
  tinted via `vfx.js` `tintMap`, quality-scaled).
- Hooks:
  - `heaven_lighting_controller.js`: phase 1 (pale 2.1x), phase 2 (gold 3.6x), phase 3 (gold 4.8x + pale 9x
    sky eclipse at y=26), recurring overhead eclipse (gold 10x at y=30) during phase 3, and a pale 6x finale
    eclipse on Herobrine's death.
  - `structures/abyss_structures.js` `unsealHerobrineGate`: gold 4.4x eclipse on the golden gate when it unseals.
  - `broken_survivor.js`: amber 2.4x eclipse when the duel begins; gold 3.0x eclipse when he yields.
- All bytes fresh-authored; documented in `THIRD_PARTY_NOTICES.md` and `docs/VERIFICATION_SOURCES.md`.

### Validation
- `node tools/validate_packs.mjs` -> 0 error(s), 0 warning(s) (348 JSON files, 46 scripts, 28 particles).
- `node --check` on all behavior scripts -> clean.
- Still static-only: in-game check (Vibrant Visuals ON, Beta APIs ON) remains pending.
