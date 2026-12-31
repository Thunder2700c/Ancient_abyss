// behavior_pack/scripts/sovereign_realm.js
// v2.0.0 — The Sovereign Sanctum (hidden folded space inside The Ancient Abyss).
// Technically powered by a second custom JSON dimension (meridian:sovereign_realm)
// so it is truly unreachable without breaking The Broken Survivor's Golden Portal,
// generates an infinite clean flat obsidian-and-slate battleground lazily around players,
// keeps Herobrine isolated with zero stray mobs, and sets respawns right back to the
// Broken Survivor's Iron Arena in the Abyss!

import { world, system, BlockVolume, BlockPermutation } from "@minecraft/server";
import { ABYSS_ID, getAbyss } from "./dimension.js";
import { SURVIVOR_ARENA_CENTER } from "./structures/abyss_structures.js";
import { playHerobrineDomainCutscene } from "./cutscenes.js";

export const SOVEREIGN_ID = "meridian:sovereign_realm";
export const SOVEREIGN_PORTAL_ID = "meridian:sovereign_portal";
export const SOVEREIGN_FRAME_ID = "meridian:sovereign_frame";

const FOG_KEY = "meridian_sovereign";
const GENERATED_PROP = "meridian:sovereign_gen_v1";
const RETURN_GATE_Z = 28;
const SCAN_TICKS = 10;
const PORTAL_POLL_TICKS = 5;

const generatedChunks = new Set();
const busyPlayers = new Set();
const needsExit = new Set();
let genLoaded = false;
let daisReady = false;
let areaSeq = 0;

export function getSovereignRealm() {
  try { return world.getDimension(SOVEREIGN_ID); } catch (e) { return undefined; }
}

export function isInSovereignRealm(entity) {
  try { return entity?.dimension?.id === SOVEREIGN_ID; } catch (e) { return false; }
}

export function sovereignPortalPerm(axis = "x") {
  try {
    return BlockPermutation.resolve(SOVEREIGN_PORTAL_ID, { "meridian:axis": axis });
  } catch (e) {
    return SOVEREIGN_PORTAL_ID;
  }
}

function loadGen() {
  if (genLoaded) return;
  genLoaded = true;
  try {
    const raw = world.getDynamicProperty(GENERATED_PROP);
    if (typeof raw === "string") {
      for (const k of JSON.parse(raw)) generatedChunks.add(k);
    }
  } catch (e) {}
}

function saveGen() {
  try {
    const raw = JSON.stringify(Array.from(generatedChunks));
    if (raw.length <= 28000) {
      world.setDynamicProperty(GENERATED_PROP, raw);
    }
  } catch (e) {}
}

function fillFlatChunk(dim, cx, cz) {
  const key = `${cx},${cz}`;
  if (generatedChunks.has(key)) return;
  const x0 = cx * 16;
  const z0 = cz * 16;
  try {
    // Fast skip if this chunk was already generated past the 28 KB dynamic-property cap
    if (dim.getBlock({ x: x0, y: -1, z: z0 })?.typeId === SOVEREIGN_FRAME_ID) {
      generatedChunks.add(key);
      return;
    }
    // Unbreakable bedrock-style sovereign base beneath the infinite flat arena floor!
    dim.fillBlocks(new BlockVolume({ x: x0, y: -3, z: z0 }, { x: x0 + 15, y: -1, z: z0 + 15 }), SOVEREIGN_FRAME_ID);
    // Clean obsidian & slate infinite checkerboard battleground at Y=0
    const tileMat = (cx + cz) % 2 === 0 ? "minecraft:obsidian" : "meridian:polished_slate";
    dim.fillBlocks(new BlockVolume({ x: x0, y: 0, z: z0 }, { x: x0 + 15, y: 0, z: z0 + 15 }), tileMat);
    // Subtle embedded golden light beacons every 16 blocks for crisp visibility with zero torches
    dim.getBlock({ x: x0 + 8, y: 0, z: z0 + 8 })?.setType("minecraft:ochre_froglight");
    dim.getBlock({ x: x0, y: 0, z: z0 })?.setType(SOVEREIGN_FRAME_ID);
    generatedChunks.add(key);
  } catch (e) {}
}

export async function ensureSovereignOriginBuilt(dim) {
  loadGen();
  if (daisReady && generatedChunks.has("0,0")) return;
  areaSeq += 1;
  const areaId = "meridian_sov_init_" + areaSeq;
  let created = false;
  try {
    await world.tickingAreaManager.createTickingArea(areaId, {
      dimension: dim,
      from: { x: -32, y: 0, z: -32 },
      to: { x: 32, y: 0, z: 48 },
    });
    created = true;
    for (let cx = -2; cx <= 2; cx++) {
      for (let cz = -2; cz <= 3; cz++) {
        fillFlatChunk(dim, cx, cz);
      }
    }
    saveGen();

    // Central Sovereign Rest Dais (golden-framed obsidian altar + Hollow Receptacle!)
    dim.fillBlocks(new BlockVolume({ x: -8, y: 0, z: -8 }, { x: 8, y: 0, z: 8 }), SOVEREIGN_FRAME_ID);
    dim.fillBlocks(new BlockVolume({ x: -6, y: 0, z: -6 }, { x: 6, y: 0, z: 6 }), "minecraft:obsidian");
    dim.fillBlocks(new BlockVolume({ x: -4, y: 1, z: -10 }, { x: 4, y: 2, z: -6 }), SOVEREIGN_FRAME_ID);
    dim.fillBlocks(new BlockVolume({ x: -2, y: 3, z: -10 }, { x: 2, y: 8, z: -9 }), "minecraft:obsidian");
    // Grounded sovereign pedestal supporting the Hollow Receptacle
    dim.fillBlocks(new BlockVolume({ x: 0, y: 3, z: -8 }, { x: 0, y: 4, z: -8 }), SOVEREIGN_FRAME_ID);
    dim.getBlock({ x: 0, y: 5, z: -8 })?.setType("meridian:hollow_receptacle");
    for (const [tx, tz] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) {
      dim.fillBlocks(new BlockVolume({ x: tx, y: 1, z: tz }, { x: tx, y: 6, z: tz }), SOVEREIGN_FRAME_ID);
      dim.getBlock({ x: tx, y: 7, z: tz })?.setType("minecraft:ochre_froglight");
    }

    // Golden Return Gate back to the Broken Survivor's Iron Arena in the Abyss (at Z = 28)
    dim.fillBlocks(new BlockVolume({ x: -4, y: 0, z: RETURN_GATE_Z }, { x: 4, y: 7, z: RETURN_GATE_Z }), SOVEREIGN_FRAME_ID);
    dim.fillBlocks(new BlockVolume({ x: -3, y: 1, z: RETURN_GATE_Z }, { x: 3, y: 6, z: RETURN_GATE_Z }), sovereignPortalPerm("x"));

    // Spawn Herobrine once (resting peacefully on the throne dais!)
    const existing = dim.getEntities({ type: "meridian:herobrine", location: { x: 0, y: 1, z: 0 }, maxDistance: 96 });
    if (existing.length === 0) {
      world.setDynamicProperty("herobrine_alive", true);
      world.setDynamicProperty("herobrine_in_combat", false);
      const hb = dim.spawnEntity("meridian:herobrine", { x: 0.5, y: 1, z: 0.5 });
      try { hb.triggerEvent("meridian:set_real_boss"); } catch (e) {}
      try { hb.triggerEvent("meridian:set_neutral"); } catch (e) {}
      try { hb.setDynamicProperty("meridian:hb_in_combat", false); } catch (e) {}
    }
    daisReady = true;
  } finally {
    if (created) {
      try { world.tickingAreaManager.removeTickingArea(areaId); } catch (e) {}
    }
  }
}

export async function enterSovereignRealm(player) {
  if (busyPlayers.has(player.id)) return;
  busyPlayers.add(player.id);
  try {
    const dim = getSovereignRealm();
    if (!dim) {
      player.sendMessage("§c[Abyss] The golden gate could not open. Confirm Beta APIs are ON.");
      return;
    }

    // Respawns are controlled ONLY by the 4/4 Resonance Cocoon (never permanently hijack Overworld spawn!).
    await ensureSovereignOriginBuilt(dim);
    needsExit.add(player.id);
    player.teleport(
      { x: 0.5, y: 1, z: 22.5 },
      { dimension: dim, facingLocation: { x: 0.5, y: 2.5, z: 0.5 } }
    );
    try {
      player.runCommand("fog @s remove meridian_abyss");
      player.runCommand("fog @s push meridian:sovereign_fog " + FOG_KEY);
    } catch (e) {}
    system.runTimeout(() => {
      if (!player.isValid) return;
      playHerobrineDomainCutscene(player, { x: 0.5, y: 1, z: 0.5 });
      player.sendMessage("§6§l[THE SOVEREIGN SANCTUM]§r §7Gold gleams over endless slate. Ahead, the Conqueror waits.");
      player.sendMessage("§8\"He conquered the Abyss and severed its gates to keep the rot down here. Now He rests ahead.\"");
    }, 15);
  } catch (e) {
    console.warn("[meridian] enterSovereignRealm failed: " + e);
  } finally {
    busyPlayers.delete(player.id);
  }
}

export async function leaveSovereignRealm(player) {
  if (busyPlayers.has(player.id)) return;
  busyPlayers.add(player.id);
  try {
    const abyss = getAbyss();
    if (!abyss) return;
    needsExit.add(player.id);
    try {
      player.runCommand("fog @s remove " + FOG_KEY);
      player.runCommand("fog @s remove meridian_heaven_fog");
    } catch (e) {}
    player.teleport(
      { x: SURVIVOR_ARENA_CENTER.x + 0.5, y: SURVIVOR_ARENA_CENTER.y + 1, z: SURVIVOR_ARENA_CENTER.z - 22 },
      { dimension: abyss, facingLocation: { x: SURVIVOR_ARENA_CENTER.x + 0.5, y: SURVIVOR_ARENA_CENTER.y + 2, z: SURVIVOR_ARENA_CENTER.z } }
    );
  } catch (e) {} finally {
    busyPlayers.delete(player.id);
  }
}

function expandInfiniteFloor() {
  const dim = getSovereignRealm();
  if (!dim) return;
  loadGen();
  let changed = false;
  for (const p of world.getAllPlayers()) {
    try {
      if (!isInSovereignRealm(p)) continue;
      const pcx = Math.floor(p.location.x / 16);
      const pcz = Math.floor(p.location.z / 16);
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const k = `${pcx + dx},${pcz + dz}`;
          if (generatedChunks.has(k)) continue;
          fillFlatChunk(dim, pcx + dx, pcz + dz);
          if (generatedChunks.has(k)) changed = true;
        }
      }
      // Safety guard against ever falling under the flat floor
      if (p.location.y < -10) {
        p.teleport({ x: 0.5, y: 1, z: 22.5 }, { dimension: dim, facingLocation: { x: 0.5, y: 2.5, z: 0.5 } });
        continue;
      }
      // Keep the folded sanctum completely free of stray monsters!
      const stray = dim.getEntities({ location: p.location, maxDistance: 96, families: ["monster"] });
      for (const m of stray) {
        if (m.typeId !== "meridian:herobrine") {
          try { m.remove(); } catch (e) {}
        }
      }
    } catch (e) {}
  }
  if (changed) saveGen();
}

function isPlayerScannable(p) {
  if (!p?.isValid) return false;
  try {
    const hp = p.getComponent("minecraft:health");
    if (hp && hp.currentValue <= 0) return false;
  } catch (e) {}
  const loc = p.location;
  if (!loc || !Number.isFinite(loc.x) || !Number.isFinite(loc.y) || !Number.isFinite(loc.z)) return false;
  let minY = -64;
  let maxY = 320;
  try {
    const hr = p.dimension.heightRange;
    if (hr) {
      minY = hr.min;
      maxY = hr.max;
    }
  } catch (e) {}
  return loc.y >= minY && loc.y < maxY - 1;
}

function pollGoldenPortals() {
  for (const p of world.getAllPlayers()) {
    try {
      if (!isPlayerScannable(p) || busyPlayers.has(p.id)) continue;
      const loc = p.location;
      const feet = p.dimension.getBlock({ x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) });
      const head = p.dimension.getBlock({ x: Math.floor(loc.x), y: Math.floor(loc.y) + 1, z: Math.floor(loc.z) });
      const inside = feet?.typeId === SOVEREIGN_PORTAL_ID || head?.typeId === SOVEREIGN_PORTAL_ID;
      if (needsExit.has(p.id)) {
        if (!inside) needsExit.delete(p.id);
        continue;
      }
      if (!inside) continue;

      if (isInSovereignRealm(p)) {
        void leaveSovereignRealm(p);
      } else if (p.dimension.id === ABYSS_ID) {
        void enterSovereignRealm(p);
      }
    } catch (e) {}
  }
  // Void Safety Catch for the isolated 60x60 Iron Arena (6000, 10, 6000) in legacy v2.x worlds!
  for (const p of world.getAllPlayers()) {
    try {
      if (p.dimension.id !== ABYSS_ID) continue;
      if (p.location.y >= -5) continue;
      if (Math.hypot(p.location.x - SURVIVOR_ARENA_CENTER.x, p.location.z - SURVIVOR_ARENA_CENTER.z) <= 130) {
        p.clearVelocity();
        p.addEffect("resistance", 60, { amplifier: 4, showParticles: false });
        p.teleport(
          { x: SURVIVOR_ARENA_CENTER.x + 0.5, y: SURVIVOR_ARENA_CENTER.y + 1, z: SURVIVOR_ARENA_CENTER.z + 18.5 },
          { dimension: p.dimension, facingLocation: { x: SURVIVOR_ARENA_CENTER.x + 0.5, y: SURVIVOR_ARENA_CENTER.y + 2, z: SURVIVOR_ARENA_CENTER.z } }
        );
        p.onScreenDisplay.setActionBar("§3[Arena Ward]§r §7Spatial seal caught you above the void!");
      }
    } catch (e) {}
  }
}

export function initSovereignRealm() {
  world.afterEvents.worldLoad.subscribe(() => {
    loadGen();
    world.afterEvents.playerDimensionChange.subscribe((event) => {
      const p = event.player;
      if (event.toDimension.id === SOVEREIGN_ID) {
        try {
          p.runCommand("fog @s remove meridian_abyss");
          p.runCommand("fog @s remove " + FOG_KEY);
          p.runCommand("fog @s push meridian:sovereign_fog " + FOG_KEY);
        } catch (e) {}
      } else if (event.fromDimension.id === SOVEREIGN_ID) {
        try {
          p.runCommand("fog @s remove " + FOG_KEY);
          p.runCommand("fog @s remove meridian_heaven_fog");
        } catch (e) {}
      }
    });
    world.afterEvents.playerLeave.subscribe((event) => {
      busyPlayers.delete(event.playerId);
      needsExit.delete(event.playerId);
    });
    system.runInterval(expandInfiniteFloor, SCAN_TICKS);
    system.runInterval(pollGoldenPortals, PORTAL_POLL_TICKS);
  });
}
