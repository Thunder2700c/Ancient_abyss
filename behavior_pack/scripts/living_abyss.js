// behavior_pack/scripts/living_abyss.js
// Makes The Ancient Abyss feel genuinely alive (friendly mobs, patrols & ambience)!
// - Ambient Echo Dwellers (4 villager-style professions) & occasional Resonant Warden
//   escorts spawn naturally near players across ALL 4 Abyss biomes.
// - Rare biome-matched Mage + Warden patrols spawn organically so players easily find
//   all 3 Mages (for their 3 Sigil Pearls) and witness live faction wars!
// - Hard entity caps per player keep mobile FPS smooth.

import { world, system } from "@minecraft/server";
import { ABYSS_ID, getAbyss, isInAbyss } from "./dimension.js";
import { getSurfaceInfo, getTerrainBiomeAt } from "./strata.js";
import { assignRandomProfession } from "./echo_dweller.js";

const SPAWN_INTERVAL_TICKS = 160; // every 8s
const AMBIENT_INTERVAL_TICKS = 120; // every 6s
const DWELLER_CAP = 8;
const DWELLER_RADIUS = 56;
const PATROL_CAP = 1;
const PATROL_RADIUS = 84;

const PATROL_BY_BIOME = {
  sulfuric_caldera: {
    mage: "meridian:tectonic_weft_mage",
    warden: "meridian:tectonic_colossus_warden",
    label: "§6Tectonic patrol",
  },
  shattered_shelf: {
    mage: "meridian:frost_siphon_mage",
    warden: "meridian:frostbitten_warden",
    label: "§bFrost patrol",
  },
  petrified_necropolis: {
    mage: "meridian:rift_arcanist_mage",
    warden: "meridian:singularity_warden",
    label: "§5Void patrol",
  },
  abyssal_garden: {
    mage: "meridian:rift_arcanist_mage",
    warden: "meridian:singularity_warden",
    label: "§5Void patrol",
  },
};

function safeSpotNear(dim, px, pz, minR, maxR) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = minR + Math.random() * (maxR - minR);
    const x = Math.floor(px + Math.cos(angle) * dist);
    const z = Math.floor(pz + Math.sin(angle) * dist);
    const info = getSurfaceInfo(x, z);
    const y = info.floorY + 1;
    try {
      const floor = dim.getBlock({ x, y: y - 1, z });
      const feet = dim.getBlock({ x, y, z });
      const head = dim.getBlock({ x, y: y + 1, z });
      if (floor && !floor.isAir && floor.typeId !== "minecraft:water" && floor.typeId !== "minecraft:lava" && feet?.isAir && head?.isAir) {
        return { x: x + 0.5, y, z: z + 0.5, biome: info.biome };
      }
    } catch (e) {}
  }
  return undefined;
}

function populateNearPlayers() {
  const abyss = getAbyss();
  if (!abyss) return;

  for (const player of world.getAllPlayers()) {
    try {
      if (!isInAbyss(player)) continue;
      const loc = player.location;

      // 1. Friendly Echo Dweller groups (almost everywhere so the Abyss feels inhabited!)
      let dwellerCount = 0;
      try {
        dwellerCount = abyss.getEntities({ type: "meridian:echo_dweller", location: loc, maxDistance: DWELLER_RADIUS }).length;
      } catch (e) {}

      if (dwellerCount < DWELLER_CAP) {
        const spot = safeSpotNear(abyss, loc.x, loc.z, 18, 42);
        if (spot) {
          const groupSize = Math.random() < 0.5 ? 2 : 1;
          for (let i = 0; i < groupSize; i++) {
            try {
              const d = abyss.spawnEntity("meridian:echo_dweller", {
                x: spot.x + i * 1.4,
                y: spot.y,
                z: spot.z,
              });
              assignRandomProfession(d);
            } catch (e) {}
          }
          // Occasional friendly Resonant Warden bodyguard walking with Dwellers!
          try {
            const guards = abyss.getEntities({ type: "meridian:resonant_warden", location: loc, maxDistance: 64 }).length;
            if (guards < 2 && Math.random() < 0.25) {
              abyss.spawnEntity("meridian:resonant_warden", { x: spot.x - 1.5, y: spot.y, z: spot.z + 1.2 });
            }
          } catch (e) {}
        }
      }

      // 2. Biome-matched hostile Mage + Warden patrols (easier hunting for the 3 Sigil Pearls!)
      const biome = getTerrainBiomeAt(loc.x, loc.z);
      const patrol = PATROL_BY_BIOME[biome] ?? PATROL_BY_BIOME.petrified_necropolis;
      let existingHostiles = 0;
      try {
        existingHostiles =
          abyss.getEntities({ type: "meridian:tectonic_weft_mage", location: loc, maxDistance: PATROL_RADIUS }).length +
          abyss.getEntities({ type: "meridian:frost_siphon_mage", location: loc, maxDistance: PATROL_RADIUS }).length +
          abyss.getEntities({ type: "meridian:rift_arcanist_mage", location: loc, maxDistance: PATROL_RADIUS }).length;
      } catch (e) {}

      if (existingHostiles < PATROL_CAP && Math.random() < 0.42) {
        const spot = safeSpotNear(abyss, loc.x, loc.z, 26, 48);
        if (spot) {
          const bPatrol = PATROL_BY_BIOME[spot.biome] ?? patrol;
          try {
            abyss.spawnEntity(bPatrol.mage, spot);
            abyss.spawnEntity(bPatrol.warden, { x: spot.x + 2.2, y: spot.y, z: spot.z + 1.0 });
            player.onScreenDisplay.setActionBar(`${bPatrol.label} §7echoes nearby...`);
          } catch (e) {}
        }
      }
    } catch (e) {}
  }
}

function ambientAtmosphere() {
  for (const player of world.getAllPlayers()) {
    try {
      if (!isInAbyss(player)) continue;
      const loc = player.location;
      const dim = player.dimension;
      // Subtle ambient spores/embers floating nearby
      const biome = getTerrainBiomeAt(loc.x, loc.z);
      const particle = biome === "sulfuric_caldera" ? "minecraft:lava_particle"
        : biome === "shattered_shelf" ? "minecraft:snowflake_particle"
        : "minecraft:portal";
      for (let i = 0; i < 4; i++) {
        dim.spawnParticle(particle, {
          x: loc.x + (Math.random() - 0.5) * 18,
          y: loc.y + 0.5 + Math.random() * 5,
          z: loc.z + (Math.random() - 0.5) * 18,
        });
      }
      // Occasional distant atmospheric echo
      if (Math.random() < 0.14) {
        player.playSound(Math.random() < 0.5 ? "ambient.cave" : "mob.warden.heartbeat", {
          volume: 0.35,
          pitch: 0.65 + Math.random() * 0.35,
        });
      }
    } catch (e) {}
  }
}

export function initLivingAbyss() {
  world.afterEvents.worldLoad.subscribe(() => {
    system.runInterval(populateNearPlayers, SPAWN_INTERVAL_TICKS);
    system.runInterval(ambientAtmosphere, AMBIENT_INTERVAL_TICKS);
  });
}
