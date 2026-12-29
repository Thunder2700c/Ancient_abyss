# The Ancient Abyss — Install & Test Checklist (`v1.4.2`)

## Installation (Minecraft Bedrock)
1. **Remove any older version** of `Ancient Abyss BP` / `Ancient Abyss RP` from your world and Storage → Behavior/Resource Packs if reinstalling cleanly.
2. Open **`ancient_abyss_v1.4.2.mcaddon`** with Minecraft Bedrock to import both packs (`1.4.2`).
3. Create a **new disposable test world** (recommended for the V2 terrain + structures generator) and enable:
   - **Behavior Pack:** `Ancient Abyss BP` (`1.4.2`)
   - **Resource Pack:** `Ancient Abyss RP` (`1.4.2`)
   - **Experiments → Beta APIs: ON** (required for `@minecraft/server` `beta` and custom dimension script systems).
   - **Video → Graphics Mode → Vibrant Visuals** (recommended — activates `64×64` PBR normal/MERS maps, ACES tone mapping, soft shadows, water caustics, and colored local lights).

### OG-Warden-Scale 3D Models & Dark-Fantasy Mages (`v1.4.2`)
- [ ] **All 4 Wardens rebuilt to OG vanilla-Warden scale (~3 blocks tall)**: massive `18×21×11` barrel torso, recessed glowing heart core, wide `16×16×10` hunched skull, sweeping 3-segment curved antler horns (`±20` px), colossal `8×28×8` drooping gorilla arms with glowing claws, dorsal spine ridges, wrapped in real `2000×2000` Gemini materials at `256×256` zero-overlap UVs (hostile-mob HP kept unchanged).
- [ ] **All 3 Mages rebuilt as hooded dark-fantasy sorcerers**: swept pointed overhanging cowl hood, deep shadow mask with glowing slit eyes, wide bell sleeves, flared layered robe skirt, billowing back cape, and slender pronged staff cradling a floating rotated crystal orb (`256×256` Gemini robe materials).
- [ ] **Echo Dweller rebuilt as hooded Villager monk**: overhanging monk hood framing glowing amber eyes above the classic Villager nose, crossed arms, flared hemmed robe (`128×128` stitched charcoal cloth).

### Boss Balance & Combat Overhaul (`v1.4.1`)
- [ ] **Herobrine (`1,200 HP` / 600 hearts)**: native Ender-Dragon/Wither-style top boss bar (`minecraft:boss`, darkens sky), knockback immunity, strict **`20` dmg per-hit cap** (Abyssalite) / **95% Glitch Barrier** (non-Abyssalite), stutter-blink dodge every 3 hits, periodic **Void Seal** (100% immune + knockback push), **3 escalating phases** (Phase 1 grounded; Phase 2 `<66%` unlocks dynamic 3D flight toggling `has_gravity: false`/`true` with landing shockwaves & double lightning; Phase 3 `<33%` spawns 4 floating clones + Wither II + one-time `+120 HP` second-wind seal at `12%` HP!).
- [ ] **Broken Survivor (`100 HP` × 4 lives = 400 effective HP)**: native top boss bar (`minecraft:boss`), `0.65` knockback resistance, **`16` dmg per-hit cap**, aggressive **85% Shield Seal** (`[SEALED]`) + immediate post-Totem seal, and Ender Pearl dodge behind player every 3 hits.

### Core Release Highlights (`v1.4.0`)
- [ ] **`64×64` AI PBR Block Overhaul + True-PNG Pack Icon**: 41 AI-sourced `64×64` block textures (`40` terrain/shrine/door/lantern/coral/ore blocks + new custom **`meridian:null_core_block`**) + untouched `16×512` `abyssal_portal.png` flipbook, all with `*.texture_set.json`, Sobel `_normal.png`, and 4-channel `_mers.png`. Crisp `64×64` `null_core.png` item icon and `256×256` true-PNG `pack_icon.png`.
- [ ] **Vibrant Visuals (Prizma Visuals 2.0–inspired Shading)**: `"capabilities": ["pbr"]`, global + Abyss `lighting/`, `atmospherics/`, `color_grading/` (ACES), `shadows/global.json` (`soft_shadows`), `water/` (caustics), and `local_lighting/local_lighting.json` colored point lights wired via `ancient_abyss_biome.client_biome.json`.
- [ ] **Ready-Made Ancient City Ritual Shrine & `Ancient Abyss Codex` Guidebook**: approaching an untouched Overworld `22×8` Ancient City gate automatically generates `1× meridian:sculk_altar` + `4× minecraft:chiseled_deepslate` pedestals (`±4, ±4`) in front of it; slotting a `meridian:null_core` now places the glowing **`meridian:null_core_block`** (replacing the amethyst cluster placeholder). New players receive the interactive **`Ancient Abyss Codex`** book (or run `/meridian:guide` anytime).
- [ ] **Custom Abyss Loading Screen**: custom widescreen chasm artwork, `THE ANCIENT ABYSS` header, glowing cyan→violet progress bar (`progress_screen.json`), custom loading tips (`loading_messages.json`), and 28 custom main menu splashes (`splashes.json`).
- [ ] **Live Boss HUD Bar**: approaching any custom boss displays a color-coded live HP bar on the action bar (with Totem count + `[Axe]`/`[Sword]` on Broken Survivor & `[Glitch Barrier]` status on Herobrine).
- [ ] **Harmonic Barter UI**: trust gauge bar, tier badges, item icons on every button, "How to Earn Trust" sub-screen, and particle bursts on Pylon donations.
- [ ] **Echo Shard Portal Fix**: Echo Shard fallback transit works on the real **vanilla `22×8` Ancient City gate** (as well as `30×30`).
- [ ] **Cryo & Void Duo Rewrite**: clean solo Frostbitten Warden beam fallback, proper Map cleanup, multi-particle beams/vortex ring, and live Sigil cooldown timer.
- [ ] **Resonance Cocoon & Hollow Receptacle**: fixed `mob.warden.sonic_boom` sound ID + visual charge meter `[■■■□]`.

### World Generation & Custom Bases (`v1.2.0`)
- [ ] **Grounded Random Spawn Shrine**: entering the Abyss lands directly on the real terrain floor (no floating slab at `Y=32`), seeded uniquely per world, with 4 slate/Void-Lantern pillars, return gate, and starter chest.
- [ ] **Rivers & Waterfalls**: meandering water rivers (`abyssal_garden`/`shattered_shelf`), lava rivers (`sulfuric_caldera`), dark brick canals (`petrified_necropolis`), occasional ceiling waterfalls & stone bridges.
- [ ] **Enriched Caves & Mini-Structures**: glowing cave mouths, stalactite teeth, deep water/lava pools, coral spires, void obelisks, and abandoned wayshrines.
- [ ] **Echo Dweller Villages**: multi-building plaza with hanging wool-lined sanctuary bell, `meridian:harmonic_pylon`, 2 cottages with chests & Dwellers, and an incomplete Resonant Warden plinth (guaranteed near spawn + repeating across the world).
- [ ] **Boss Bases**: Earth Citadel (`meridian:tectonic_weft_mage` + `tectonic_colossus_warden`), Cryo Citadel (`frost_siphon_mage` + `frostbitten_warden`), Void Citadel (`rift_arcanist_mage` + `singularity_warden`), Shattered Threshold (`broken_survivor` + Void Tear arch), and Hollow Throne (`herobrine` + `meridian:hollow_receptacle`).
- [ ] Run **`/meridian:locate_structures`** to get coordinates and distances to every landmark.

## Quick Verification Checklist

### Core Dimension & Progression (Phases 1–21)
- [ ] Pack imports cleanly with zero manifest or JSON warnings in Content Log.
- [ ] Portal ritual (4 Null Cores slotted into `meridian:null_core_block` on the 4 Chiseled Deepslate pedestals + Dragon Egg on Sculk Altar inside the vanilla `22×8` Ancient City Reinforced Deepslate frame) opens `meridian:abyssal_portal` — or right-click Reinforced Deepslate with an Echo Shard to test fallback transit.
- [ ] Landing platform generates at `Y=32` in `meridian:ancient_abyss`; ceiling stays enclosed with fractured slate/gloom roots and strata transition smoothly.
- [ ] Abyssal Silt slows walking without Depth Strider / Abyssalite boots; Sulfuric Basalt damages players not sneaking.
- [ ] Resonance Cocoon sets spawn in the Abyss with Echo Shard charges and implodes outside the Abyss.
- [ ] Abyssalite tools & armor craft via Smithing Table; full armor triggers Void Tether below `Y=-70`.

### Custom Mobs & Visual Polish (Phases 22–27 + Model/Texture/Anim Overhaul)
- [ ] **Echo Dweller**: crisp charcoal + ember villager, folded crossed arms, planted feet while walking, chimes on interact, custom barter UI opens (`Tier II` at 10 trust, `Tier III` at 25 trust).
- [ ] **Resonant Warden**: sculpted sculk-teal guardian with glowing aqua core & antlers; builds from Sculk → Catalyst → Calibrated Sensor + 2 Sensors + Echo Shard; follows owner, heals with Echo Shards/Sculk Veins, pulses monsters only (ignores neutral allies).
- [ ] **Earth Duo** (`tectonic_weft_mage` + `tectonic_colossus_warden`): copper-basalt juggernaut + amber-crystal staff mage; barrier, stalactites, obsidian chain tether, battering-ram charge.
- [ ] **Cryo Duo** (`frost_siphon_mage` + `frostbitten_warden`): glacial crown warden + ice prism staff mage; blizzard ring & freezing sonic beam.
- [ ] **Void Duo** (`rift_arcanist_mage` + `singularity_warden`): floating void-shard warden with event-horizon core + rift orb staff mage; blink/pull attacks and `meridian:inverted_recall_sigil` drop.

### Endgame Boss Gauntlet & Loop (Phases 28–30)
- [ ] **Broken Survivor** (`meridian:broken_survivor`): custom `128×64` survivor skin with 3D `hat` hair/bandage wrap, switches live between **`meridian:abyssalite_axe`** (heavy shield-break cleave) and **`meridian:abyssalite_sword`** (rapid 2-hit combo), carries an offhand **`minecraft:shield`**, pops **3 Totems of Undying** (4 lives total), parries, uses pearl flank / splash potion / temp cobweb / temp lava, kneels at `<10%` HP on final life and shows branching lore + ultimatum menu (**Walk Away Alive** vs **Enter the Archway**).
- [ ] **Herobrine** (`meridian:herobrine`): OG transparent `64×32` Steve skin with stark glowing white eyes + Actions & Stuff–inspired fluid `idle`, banked `glide`, combat twitch `look`, and arms-skyward `cast` pose; passive on spawn, immune to TNT/fire/lava/fall, tracks Spectator/Adventure players and grants **Specter's Clarity** after 10s quiet observation.
- [ ] **Survival Fight**: rigid zero-leg-swing glide, stutter teleports, 80% Glitch Barrier (verify Abyssalite sword/tools bypass it!), redstone torch ring lightning, temp 3×3 cobble cages, 3 phantom clones below 30% HP.
- [ ] **Creative Godbreaker**: hitting Herobrine in Creative freezes the attacker mid-air, forces Survival, deals 500 void damage, and locks Creative for **that player only** for 48 real-world hours.
- [ ] **Anti-Cheat Firewall Test Commands**: during combat, test `/meridian:test_kill`, `/meridian:test_tp`, `/meridian:test_give` (and chat `!kill`/`!tp`/`!give`).
- [ ] **Victory & Loop**: killing Herobrine in Survival drops `meridian:heart_of_herobrine`, broadcasts `"You kept the world spinning. For now."`, and unlocks breaking Reinforced Deepslate with an Abyssalite Pickaxe. Inserting the Heart into `meridian:hollow_receptacle` resurrects Herobrine, resets Broken Survivor's memory, and ejects players to spawn.

## Known Bedrock Engine Limits (Documented Honestly)
- Fixed per-dimension time (`18000`), native ambient light floor (`0.08`), native zero skylight, native 16:1 walking scale, and native non-evaporating water are not exposed per-dimension in Bedrock — handled with documented script/roof workarounds.
- Vanilla sculk vibration suppression on custom blocks/boots is not exposed as a cancellable Script API event.
- Native custom enchantment registration is not exposed (`Padded Treads` is a scripted passive).
- Native client-side wallhack outline shader (`True Sight`) is approximated via periodic action-bar ore pings.
- Built-in C++ slash commands (`/kill`, `/tp`, `/give`) execute before `chatSend` in Bedrock; chat-message triggers (`!kill`/`!tp`/`!give`) and custom `/meridian:test_*` commands exercise the exact firewall punishments.
