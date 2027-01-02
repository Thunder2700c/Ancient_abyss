// behavior_pack/scripts/living_abyss.js
// v2.0.0 Living Abyss Ecology & Strict Safe-Zone Enforcement:
// - Echo Dwellers live EXCLUSIVELY inside safe, monster-free medieval villages (no wild spawns!).
// - Strict monster-free sanctuary aura evicts ANY hostile Warden/Mage/monster that wanders
//   inside an Echo Dweller Village (44m) or the 60x60 Iron Survivor Arena (64m).
//   (Herobrine's folded Sanctum is isolated & swept by sovereign_realm.js.)
// - STRICT Anti-Swarm Rule: MAX 1 hostile Warden + MAX 1 hostile Mage within 120m of any player,
//   spawned SEPARATELY (28–42 blocks apart — NEVER stacked in the same spot!).
// - Ambient spores & distant echoes keep exploration alive without flooding FPS or mobs.

import { world, system } from "@minecraft/server";
import { getAbyss, isInAbyss } from "./dimension.js";
import { getSurfaceInfo, getTerrainBiomeAt } from "./strata.js";
import { emit, getVfxQuality, qualityScale } from "./vfx.js";
import {
  getCoreLandmarks,
  getBuiltVillageCenters,
  SURVIVOR_ARENA_CENTER,
} from "./structures/abyss_structures.js";

const SPAWN_INTERVAL_TICKS = 180;
const SANCTUARY_SWEEP_TICKS = 30;
const AMBIENT_INTERVAL_TICKS = 120;

const HOSTILE_WARDENS = [
  "meridian:tectonic_colossus_warden",
  "meridian:frostbitten_warden",
  "meridian:singularity_warden",
];
const HOSTILE_MAGES = [
  "meridian:tectonic_weft_mage",
  "meridian:frost_siphon_mage",
  "meridian:rift_arcanist_mage",
];
const HOSTILE_RADIUS = 120;

const MOB_BY_BIOME = {
  sulfuric_caldera: { mage: "meridian:tectonic_weft_mage", warden: "meridian:tectonic_colossus_warden", label: "§6Tectonic" },
  shattered_shelf: { mage: "meridian:frost_siphon_mage", warden: "meridian:frostbitten_warden", label: "§bCryo" },
  petrified_necropolis: { mage: "meridian:rift_arcanist_mage", warden: "meridian:singularity_warden", label: "§5Void" },
  abyssal_garden: { mage: "meridian:rift_arcanist_mage", warden: "meridian:singularity_warden", label: "§5Void" },
};

function isInsideNoHostileZone(x, z, extraBuffer = 0) {
  // 1. 60x60 Iron Survivor Arena
  if (Math.hypot(x - SURVIVOR_ARENA_CENTER.x, z - SURVIVOR_ARENA_CENTER.z) < 64 + extraBuffer) return true;
  // 2. Spawn Shrine safe zone (first village/arrival comfort)
  const core = getCoreLandmarks();
  for (const lm of core) {
    if (lm.kind === "village" && Math.hypot(x - lm.x, z - lm.z) < 46 + extraBuffer) return true;
  }
  // 4. All built procedural Echo Dweller Villages
  for (const vc of getBuiltVillageCenters()) {
    if (Math.hypot(x - vc.x, z - vc.z) < 46 + extraBuffer) return true;
  }
  return false;
}

function safeSpotAwayFromZones(dim, px, pz, minR, maxR, awayFrom) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = minR + Math.random() * (maxR - minR);
    const x = Math.floor(px + Math.cos(angle) * dist);
    const z = Math.floor(pz + Math.sin(angle) * dist);
    if (isInsideNoHostileZone(x, z, 42)) continue;
    if (awayFrom && Math.hypot(x - awayFrom.x, z - awayFrom.z) < 28) continue;
    const info = getSurfaceInfo(x, z);
    const y = info.floorY + 1;
    try {
      const floor = dim.getBlock({ x, y: y - 1, z });
      const feet = dim.getBlock({ x, y, z });
      const head = dim.getBlock({ x, y: y + 1, z });
      if (floor && !floor.isAir && floor.typeId !== "minecraft:water" && floor.typeId !== "minecraft:lava" && floor.typeId !== "minecraft:magma" && feet?.isAir && head?.isAir) {
        return { x: x + 0.5, y, z: z + 0.5, biome: info.biome };
      }
    } catch (e) {}
  }
  return undefined;
}

function countTypes(dim, types, loc, radius) {
  let total = 0;
  let firstLoc;
  for (const t of types) {
    try {
      const list = dim.getEntities({ type: t, location: loc, maxDistance: radius });
      total += list.length;
      if (!firstLoc && list.length > 0) firstLoc = list[0].location;
    } catch (e) {}
  }
  return { total, firstLoc };
}

function enforceSanctuaryZones() {
  const abyss = getAbyss();
  if (!abyss) return;

  const zones = [
    { x: SURVIVOR_ARENA_CENTER.x, y: SURVIVOR_ARENA_CENTER.y, z: SURVIVOR_ARENA_CENTER.z, r: 62 },
  ];
  for (const vc of getBuiltVillageCenters()) {
    const info = getSurfaceInfo(vc.x, vc.z);
    zones.push({ x: vc.x, y: info.floorY + 2, z: vc.z, r: 44 });
  }
  for (const lm of getCoreLandmarks()) {
    if (lm.kind === "village") {
      const info = getSurfaceInfo(lm.x, lm.z);
      zones.push({ x: lm.x, y: info.floorY + 2, z: lm.z, r: 44 });
    }
  }

  for (const z of zones) {
    let invaders = [];
    try {
      invaders = abyss.getEntities({
        location: { x: z.x, y: z.y, z: z.z },
        maxDistance: z.r,
        families: ["monster"],
      });
    } catch (e) {
      continue;
    }
    for (const mob of invaders) {
      try {
        // Never remove quest bosses or friendly Echo Dwellers / Resonant Wardens!
        if (
          mob.typeId === "meridian:herobrine" ||
          mob.typeId === "meridian:broken_survivor" ||
          mob.typeId === "meridian:echo_dweller" ||
          mob.typeId === "meridian:resonant_warden"
        ) continue;
        mob.remove();
      } catch (e) {}
    }
  }
}

function populateSeparatedHostiles() {
  const abyss = getAbyss();
  if (!abyss) return;

  for (const player of world.getAllPlayers()) {
    try {
      if (!isInAbyss(player)) continue;
      const loc = player.location;
      if (isInsideNoHostileZone(loc.x, loc.z, 32)) continue;

      const wardens = countTypes(abyss, HOSTILE_WARDENS, loc, HOSTILE_RADIUS);
      const mages = countTypes(abyss, HOSTILE_MAGES, loc, HOSTILE_RADIUS);
      const biome = getTerrainBiomeAt(loc.x, loc.z);
      const spec = MOB_BY_BIOME[biome] ?? MOB_BY_BIOME.petrified_necropolis;

      // Spawn AT MOST 1 Warden (strictly kept >= 28m away from any Mage!)
      if (wardens.total < 1 && Math.random() < 0.45) {
        const spot = safeSpotAwayFromZones(abyss, loc.x, loc.z, 34, 62, mages.firstLoc);
        if (spot) {
          const bSpec = MOB_BY_BIOME[spot.biome] ?? spec;
          try {
            abyss.spawnEntity(bSpec.warden, spot);
            if (Math.random() < 0.45) {
              abyss.playSound("mob.warden.heartbeat", spot, { volume: 0.35, pitch: 0.62 + Math.random() * 0.15 });
            }
          } catch (e) {}
          continue; // Never spawn both a Warden and a Mage in the same tick!
        }
      }

      // Spawn AT MOST 1 Mage (strictly kept >= 28m away from any Warden!)
      if (mages.total < 1 && Math.random() < 0.5) {
        const spot = safeSpotAwayFromZones(abyss, loc.x, loc.z, 28, 56, wardens.firstLoc);
        if (spot) {
          const bSpec = MOB_BY_BIOME[spot.biome] ?? spec;
          try {
            abyss.spawnEntity(bSpec.mage, spot);
            if (Math.random() < 0.35) {
              abyss.playSound("block.amethyst_block.resonate", spot, { volume: 0.4, pitch: 0.7 + Math.random() * 0.25 });
            }
          } catch (e) {}
        }
      }
    } catch (e) {}
  }
}

// Regional ambience: each biome has its own drifting particle identity and sound palette.
const AMBIENT_BY_BIOME = {
  abyssal_garden: {
    particle: "meridian:abyss_spore",
    count: 3,
    sounds: ["block.amethyst_block.chime", "ambient.cave", "mob.warden.ambient"],
    volume: 0.32,
  },
  shattered_shelf: {
    particle: "meridian:abyss_frost",
    count: 3,
    sounds: ["ambient.cave", "block.amethyst_block.chime", "mob.stray.ambient"],
    volume: 0.28,
  },
  sulfuric_caldera: {
    particle: "meridian:caldera_ember",
    count: 3,
    sounds: ["random.fizz", "ambient.cave", "mob.ravager.ambient"],
    volume: 0.3,
  },
  petrified_necropolis: {
    particle: "meridian:necropolis_dust",
    count: 3,
    sounds: ["mob.endermen.idle", "ambient.cave", "mob.warden.heartbeat"],
    volume: 0.26,
  },
};

function ambientAtmosphere() {
  const quality = getVfxQuality();
  const scale = qualityScale(quality);
  for (const player of world.getAllPlayers()) {
    try {
      if (!isInAbyss(player)) continue;
      const loc = player.location;
      const dim = player.dimension;
      const biome = getTerrainBiomeAt(loc.x, loc.z);
      const profile = AMBIENT_BY_BIOME[biome] ?? AMBIENT_BY_BIOME.petrified_necropolis;
      const total = Math.max(1, Math.round(profile.count * scale));
      for (let i = 0; i < total; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 2 + Math.random() * 14;
        emit(dim, profile.particle, {
          x: loc.x + Math.cos(angle) * radius,
          y: loc.y + 0.6 + Math.random() * 5.5,
          z: loc.z + Math.sin(angle) * radius,
        });
      }
      // Occasional drifting steam in the caldera adds low-altitude volume.
      if (biome === "sulfuric_caldera" && !(quality <= 0 && Math.random() < 0.5)) {
        emit(dim, "meridian:sulfuric_steam", {
          x: loc.x + (Math.random() - 0.5) * 18,
          y: Math.max(loc.y - 1.5, loc.y - 2 + Math.random() * 2.5),
          z: loc.z + (Math.random() - 0.5) * 18,
        });
      }
      if (Math.random() < 0.16) {
        const sound = profile.sounds[Math.floor(Math.random() * profile.sounds.length)];
        player.playSound(sound, {
          volume: profile.volume * (0.8 + Math.random() * 0.4),
          pitch: 0.62 + Math.random() * 0.32,
        });
      }
    } catch (e) {}
  }
}

export function initLivingAbyss() {
  world.afterEvents.worldLoad.subscribe(() => {
    system.runInterval(enforceSanctuaryZones, SANCTUARY_SWEEP_TICKS);
    system.runInterval(populateSeparatedHostiles, SPAWN_INTERVAL_TICKS);
    system.runInterval(ambientAtmosphere, AMBIENT_INTERVAL_TICKS);
  });
}
