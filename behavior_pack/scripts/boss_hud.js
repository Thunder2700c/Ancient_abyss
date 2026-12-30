// behavior_pack/scripts/boss_hud.js
// Live tactical status readout on the action bar complementing native Ender-Dragon/Wither
// style top boss bars (minecraft:boss on Herobrine & Broken Survivor).

import { world, system, EntityComponentTypes } from "@minecraft/server";

const BOSS_META = new Map([
  ["meridian:tectonic_colossus_warden", { label: "§6§lTECTONIC COLOSSUS", color: "§6" }],
  ["meridian:tectonic_weft_mage", { label: "§6§lTECTONIC WEFT MAGE", color: "§6" }],
  ["meridian:frostbitten_warden", { label: "§b§lFROSTBITTEN WARDEN", color: "§b" }],
  ["meridian:frost_siphon_mage", { label: "§b§lFROST SIPHON MAGE", color: "§b" }],
  ["meridian:singularity_warden", { label: "§5§lSINGULARITY WARDEN", color: "§5" }],
  ["meridian:rift_arcanist_mage", { label: "§5§lRIFT ARCANIST MAGE", color: "§5" }],
  ["meridian:broken_survivor", { label: "§c§lTHE BROKEN SURVIVOR §4[§kKaelen§r§4]", color: "§c" }],
  ["meridian:herobrine", { label: "§4§lHEROBRINE", color: "§4" }],
]);

const BOSS_TYPES = Array.from(BOSS_META.keys());
const HUD_RANGE = 32;
const SCAN_TICKS = 10;

function makeBar(ratio, color, width = 10) {
  const filled = Math.max(0, Math.min(width, Math.round(ratio * width)));
  return color + "█".repeat(filled) + "§8" + "░".repeat(width - filled);
}

function updateBossHud() {
  for (const player of world.getAllPlayers()) {
    try {
      if (!player.isValid) continue;
      const loc = player.location;
      const dim = player.dimension;

      let closest;
      let closestDist = HUD_RANGE * HUD_RANGE;
      for (const typeId of BOSS_TYPES) {
        let list;
        try {
          list = dim.getEntities({ type: typeId, location: loc, maxDistance: HUD_RANGE });
        } catch (e) { continue; }
        for (const entity of list) {
          if (typeId === "meridian:herobrine") {
            try { if (entity.hasTag("meridian:herobrine_clone")) continue; } catch (e) {}
          }
          const dx = entity.location.x - loc.x;
          const dy = entity.location.y - loc.y;
          const dz = entity.location.z - loc.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < closestDist) {
            closestDist = d2;
            closest = entity;
          }
        }
      }

      if (!closest) continue;
      const meta = BOSS_META.get(closest.typeId);
      const hp = closest.getComponent(EntityComponentTypes.Health);
      if (!meta || !hp) continue;

      const cur = Math.max(0, Math.ceil(hp.currentValue));
      const max = Math.max(1, Math.ceil(hp.effectiveMax));
      const bar = makeBar(cur / max, meta.color);

      let suffix = "";
      if (closest.typeId === "meridian:broken_survivor") {
        const lives = closest.getDynamicProperty("meridian:survivor_lives");
        const totems = typeof lives === "number" ? lives : 3;
        const weapon = closest.getDynamicProperty("meridian:survivor_weapon") === "sword" ? " §b[Sword]" : " §6[Axe]";
        const sealed = closest.getDynamicProperty("meridian:survivor_sealed") === true ? " §e[SEALED]" : "";
        suffix = (totems > 0 ? ` §e(${totems} Totem${totems === 1 ? "" : "s"})` : " §7(Final Life)") + weapon + sealed;
      } else if (closest.typeId === "meridian:herobrine") {
        const inCombat = closest.getDynamicProperty("meridian:hb_in_combat") === true;
        if (!inCombat) {
          suffix = " §7[Watching]";
        } else {
          const ph = closest.getDynamicProperty("meridian:hb_phase") ?? 1;
          const fly = closest.getDynamicProperty("meridian:hb_flying") === true ? " §b[AIR]" : " §7[GROUND]";
          const seal = closest.getDynamicProperty("meridian:hb_sealed") === true ? " §d[VOID SEALED]" : " §8[Glitch Barrier]";
          suffix = ` §c[P${ph}]${fly}${seal}`;
        }
      }

      player.onScreenDisplay.setActionBar(`${meta.label}  ${bar} §f${cur}/${max}${suffix}`);
    } catch (e) {}
  }
}

export function initBossHud() {
  world.afterEvents.worldLoad.subscribe(() => {
    system.runInterval(updateBossHud, SCAN_TICKS);
  });
}
