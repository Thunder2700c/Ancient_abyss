# Phase 29 — Herobrine Part 1

## Implemented
- Added `meridian:herobrine` behavior entity (`behavior_pack/entities/herobrine.entity.json`), client entity, custom `64×64` Steve-proportioned model & RGBA texture (classic dusty teal tunic, stark glowing pure-white eyes), animation controller, and animations (`idle`, rigid zero-leg-swing `glide`, `look` with sudden head-snap glitch).
- Added `behavior_pack/scripts/herobrine.js` wired into `startup.js`:
  - Neutral Specter until struck directly by a player.
  - Blast/fire/lava/falling-block/environmental damage immunity (never aggros).
  - Spectator/Adventure wall-tracking head lock + **The Specter's Clarity** buff after 10s quiet observation (Night Vision 30m, True Sight ore compass ping 30m, `meridian:vibration_immunity` tag 15m).
  - Survival kit: high-speed rigid glide, particle-free stutter-frame teleports, 80% Glitch Barrier bypassed ONLY by Abyssalite tools (`attackerPierces()` from `abyssalite.js`), redstone-torch-ring lightning strikes, temporary 3×3 cobblestone trap cages, and 3 one-hit phantom clones below 30% HP.

## Honest Bedrock API Limitations
- True Sight uses a periodic action-bar ore compass ping rather than a native wallhack outline shader (not exposed in Script API).
- In-combat firewall cannot cancel built-in C++ slash commands directly; see Phase 30 notes.
