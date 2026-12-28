# Phase 28 — The Broken Survivor

## Implemented
- Added `meridian:broken_survivor` behavior entity (`behavior_pack/entities/broken_survivor.entity.json`), client entity, custom `128×128` model & RGBA texture (scarred dark-steel armor, tattered crimson cloak, battleaxe, battered shield), animation controller, and animations (`idle`, `walk`, `parry`, `yield`, `look`).
- Added `behavior_pack/scripts/broken_survivor.js` wired into `startup.js`:
  - 3-life Totem system (`meridian:survivor_lives`, 2 totems = 3 full HP bars).
  - Elite PvP AI kit: shield parry (`mark_variant=1`, absorbs 75% frontal melee damage), axe crit leap, Ender Pearl flank, splash Harming/Slowness burst, temporary cobweb traps, temporary lava drop (air-only + auto-cleanup).
  - Surrenders at `<10%` HP on final life (`mark_variant=2` kneel pose) and opens an `ActionFormData` ultimatum: **Walk Away Alive** vs **Enter the Archway** (crosses void tear to face Herobrine).
  - Hooks into `survivor_defeated` / `survivor_yielded` reset by `hollow_receptacle.js` (Amnesiac Curse loop).

## Verification
- JSON validity, `0` OOB UVs, `0` UV overlaps, 3D turnaround/parry/yield render check, and Node syntax check.
- In-game testing on target retail Bedrock client still pending.
