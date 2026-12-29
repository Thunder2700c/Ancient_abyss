// behavior_pack/scripts/structures/abyss_structures.js
// Complete custom structure & boss base generator for The Ancient Abyss:
// - Echo Dweller Villages (central bell sanctuary + cottages + Resonant Warden plinth + loot)
// - Earth Citadel (Tectonic Crag: Tectonic Weft Mage + Tectonic Colossus Warden)
// - Cryo Citadel (Glacial Trench: Frost Siphon Mage + Frostbitten Warden)
// - Void Citadel (Gravity Singularity Spire: Rift Arcanist Mage + Singularity Warden)
// - The Shattered Threshold (First Player's camp + Void Tear archway: Broken Survivor)
// - The Hollow Throne (Herobrine's sanctum + Hollow Receptacle dais: Herobrine)
//
// Also adds /meridian:locate_structures so players/testers can navigate directly to every base.

import {
  world,
  system,
  BlockVolume,
  ItemStack,
  CommandPermissionLevel,
  CustomCommandStatus,
} from "@minecraft/server";
import { ABYSS_ID, getAbyss, isInAbyss } from "../dimension.js";
import { getSurfaceInfo, getWorldSeedHash, registerProtectedCenter, ensureTerrainAround } from "../strata.js";
import { registerVoidLantern } from "../void_lantern.js";
import { setDwellerRole } from "../echo_dweller.js";

const BUILT_PROP = "meridian:built_structures_v2";
const ANCHOR_PROP = "meridian:abyss_spawn_anchor";
const SCAN_INTERVAL_TICKS = 20;
const TRIGGER_DISTANCE = 48;
const VILLAGE_REGION = 320;

const builtIds = new Set();
const buildingIds = new Set();
let builtLoaded = false;
let areaSeq = 0;

function seeded01(a, b, salt) {
  const seed = getWorldSeedHash();
  let v = Math.imul((Math.floor(a) | 0) ^ seed, 374761393);
  v = Math.imul(v + Math.imul((Math.floor(b) | 0) ^ salt, 668265263), 1274126177);
  v ^= v >>> 15;
  v = Math.imul(v, 2246822519);
  v ^= v >>> 13;
  return (v >>> 0) / 4294967296;
}

function loadBuilt() {
  if (builtLoaded) return;
  builtLoaded = true;
  const raw = world.getDynamicProperty(BUILT_PROP);
  if (typeof raw !== "string") return;
  try {
    for (const id of JSON.parse(raw)) builtIds.add(id);
  } catch (e) {}
}

function markBuilt(id) {
  builtIds.add(id);
  try {
    world.setDynamicProperty(BUILT_PROP, JSON.stringify(Array.from(builtIds)));
  } catch (e) {}
}

export function setAbyssSpawnAnchor(x, z) {
  try {
    world.setDynamicProperty(ANCHOR_PROP, JSON.stringify({ x: Math.floor(x), z: Math.floor(z) }));
    registerAllLandmarkProtections();
  } catch (e) {}
}

export function getAbyssSpawnAnchor() {
  const raw = world.getDynamicProperty(ANCHOR_PROP);
  if (typeof raw === "string") {
    try {
      const p = JSON.parse(raw);
      if (Number.isFinite(p?.x) && Number.isFinite(p?.z)) return p;
    } catch (e) {}
  }
  const ox = Math.floor((seeded01(0, 0, 901) - 0.5) * 160);
  const oz = Math.floor((seeded01(0, 0, 902) - 0.5) * 160);
  return { x: ox, z: oz };
}

// Progression ring around the Abyss spawn anchor — every boss & first village guaranteed!
export function getCoreLandmarks() {
  const anchor = getAbyssSpawnAnchor();
  const baseAngle = seeded01(anchor.x, anchor.z, 700) * Math.PI * 2;
  const make = (id, label, kind, radius, angleOffset, titleColor) => {
    const a = baseAngle + angleOffset;
    const x = Math.round(anchor.x + Math.cos(a) * radius);
    const z = Math.round(anchor.z + Math.sin(a) * radius);
    return { id, label, kind, x, z, titleColor };
  };
  return [
    make("village_spawn", "Echo Dweller Village", "village", 98, 0.2, "§b"),
    make("citadel_earth", "Earth Citadel — Tectonic Crag", "earth", 158, 1.15, "§6"),
    make("citadel_cryo", "Cryo Citadel — Glacial Trench", "cryo", 206, 2.35, "§b"),
    make("citadel_void", "Void Citadel — Singularity Spire", "void", 248, 3.65, "§5"),
    make("shattered_threshold", "The Shattered Threshold", "survivor", 296, 4.95, "§c"),
    make("hollow_throne", "The Hollow Throne", "herobrine", 352, 4.95, "§4"),
  ];
}

function getNearestVillageSite(x, z) {
  const gx = Math.floor(x / VILLAGE_REGION);
  const gz = Math.floor(z / VILLAGE_REGION);
  let best;
  let bestD = Infinity;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const rx = gx + dx;
      const rz = gz + dz;
      const vx = Math.floor((rx + 0.25 + seeded01(rx, rz, 801) * 0.5) * VILLAGE_REGION);
      const vz = Math.floor((rz + 0.25 + seeded01(rx, rz, 802) * 0.5) * VILLAGE_REGION);
      // Keep procedural villages cleanly clear of core boss citadels & spawn village
      if (getCoreLandmarks().some((lm) => Math.hypot(lm.x - vx, lm.z - vz) < 64)) continue;
      const d = Math.hypot(vx - x, vz - z);
      if (d < bestD) {
        bestD = d;
        best = { id: `village_${rx}_${rz}`, label: "Echo Dweller Village", kind: "village", x: vx, z: vz, titleColor: "§b" };
      }
    }
  }
  return best;
}

export function getHollowThroneLocation() {
  const lm = getCoreLandmarks().find((l) => l.kind === "herobrine");
  const info = getSurfaceInfo(lm.x, lm.z);
  return { x: lm.x + 0.5, y: info.floorY + 1, z: lm.z + 0.5 };
}

export function getShatteredThresholdLocation() {
  const lm = getCoreLandmarks().find((l) => l.kind === "survivor");
  const info = getSurfaceInfo(lm.x, lm.z);
  return { x: lm.x + 0.5, y: info.floorY + 1, z: lm.z + 0.5 };
}

export async function ensureThresholdBuilt(dim) {
  loadBuilt();
  const lm = getCoreLandmarks().find((l) => l.kind === "survivor");
  if (lm && !builtIds.has(lm.id)) {
    await generateLandmark(dim, lm);
  }
}

export function unsealHerobrineGate(dim) {
  if (world.getDynamicProperty("meridian:herobrine_gate_sealed") === false) return;
  world.setDynamicProperty("meridian:herobrine_gate_sealed", false);
  try {
    const lm = getCoreLandmarks().find((l) => l.kind === "survivor");
    if (lm) {
      const info = getSurfaceInfo(lm.x, lm.z);
      const y = info.floorY;
      // Shatter the iron-bar seal blocking the archway behind the Survivor
      fillSafe(dim, lm.x - 1, y + 1, lm.z - 7, lm.x + 1, y + 5, lm.z - 7, "minecraft:air");
      dim.spawnParticle("minecraft:sonic_explosion", { x: lm.x + 0.5, y: y + 3, z: lm.z - 6.5 });
      dim.playSound("mob.warden.sonic_boom", { x: lm.x + 0.5, y: y + 3, z: lm.z - 6.5 }, { volume: 1.8, pitch: 0.65 });
      dim.playSound("random.anvil_break", { x: lm.x + 0.5, y: y + 3, z: lm.z - 6.5 }, { volume: 1.5, pitch: 0.55 });
    }
    world.sendMessage("§5[The Sealed Gate]§r §dThe iron seal shatters! The archway to §4Herobrine§d stands open.");
  } catch (e) {}
}

export async function ensureHollowThroneBuilt(dim) {
  loadBuilt();
  const lm = getCoreLandmarks().find((l) => l.kind === "herobrine");
  if (lm && !builtIds.has(lm.id)) {
    await generateLandmark(dim, lm);
  }
}

function registerAllLandmarkProtections() {
  for (const lm of getCoreLandmarks()) {
    registerProtectedCenter(lm.x, lm.z);
  }
}

function fillSafe(dim, x1, y1, z1, x2, y2, z2, id) {
  const from = { x: Math.min(x1, x2), y: Math.max(-63, Math.min(y1, y2)), z: Math.min(z1, z2) };
  const to = { x: Math.max(x1, x2), y: Math.min(140, Math.max(y1, y2)), z: Math.max(z1, z2) };
  if (to.y < from.y) return;
  dim.fillBlocks(new BlockVolume(from, to), id);
}

function setSingle(dim, x, y, z, id) {
  try {
    dim.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) })?.setType(id);
  } catch (e) {}
}

function placeChest(dim, x, y, z, items) {
  try {
    const b = dim.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
    if (!b) return;
    b.setType("minecraft:chest");
    const c = b.getComponent("minecraft:inventory")?.container;
    if (!c) return;
    items.forEach(([id, count], idx) => {
      try {
        c.setItem(idx, new ItemStack(id, count));
      } catch (e) {}
    });
  } catch (e) {}
}

function spawnSafe(dim, typeId, x, y, z, eventName) {
  try {
    const e = dim.spawnEntity(typeId, { x: x + 0.5, y: y, z: z + 0.5 });
    if (eventName) {
      try { e.triggerEvent(eventName); } catch (err) {}
    }
    return e;
  } catch (e) {
    console.warn("[meridian] Structure spawn skipped " + typeId + ": " + e);
    return undefined;
  }
}

async function withArea(dim, cx, cz, half, fn) {
  areaSeq += 1;
  const id = "meridian_struct_" + areaSeq;
  const opts = {
    dimension: dim,
    from: { x: cx - half, y: 0, z: cz - half },
    to: { x: cx + half, y: 0, z: cz + half },
  };
  let created = false;
  try {
    await world.tickingAreaManager.createTickingArea(id, opts);
    created = true;
    await fn();
  } finally {
    if (created) {
      try { world.tickingAreaManager.removeTickingArea(id); } catch (e) {}
    }
  }
}

// ---------------- Structure Builders ----------------

function buildEchoVillage(dim, cx, cz, floorY, ceilY) {
  const y = floorY;
  // LORE: Built with weathered Overworld masonry & timber hauled down before the portal sealed,
  // patched with Abyss slate, gloom planks & Void Lanterns by evolved Echo Dwellers!
  fillSafe(dim, cx - 16, y - 6, cz - 16, cx + 16, y, cz + 16, "minecraft:cobblestone");
  fillSafe(dim, cx - 16, y + 1, cz - 16, cx + 16, y + 18, cz + 16, "minecraft:air");
  // Town square stone-brick / mossy-brick / slate mosaic
  fillSafe(dim, cx - 14, y, cz - 14, cx + 14, y, cz + 14, "minecraft:stone_bricks");
  fillSafe(dim, cx - 6, y, cz - 6, cx + 6, y, cz + 6, "minecraft:mossy_stone_bricks");
  fillSafe(dim, cx - 14, y, cz - 2, cx + 14, y, cz + 2, "meridian:polished_slate");
  fillSafe(dim, cx - 2, y, cz - 14, cx + 2, y, cz + 14, "meridian:polished_slate");

  // Low weathered perimeter village wall with corner lantern posts & open gate roads
  for (const dz of [-15, 15]) {
    fillSafe(dim, cx - 15, y + 1, cz + dz, cx - 4, y + 2, cz + dz, "minecraft:cobblestone");
    fillSafe(dim, cx + 4, y + 1, cz + dz, cx + 15, y + 2, cz + dz, "minecraft:cobblestone");
  }
  for (const dx of [-15, 15]) {
    fillSafe(dim, cx + dx, y + 1, cz - 15, cx + dx, y + 2, cz - 4, "minecraft:cobblestone");
    fillSafe(dim, cx + dx, y + 1, cz + 4, cx + dx, y + 2, cz + 15, "minecraft:cobblestone");
  }
  for (const [gx, gz] of [[-15, -15], [15, -15], [-15, 15], [15, 15], [-3, 15], [3, 15], [-3, -15], [3, -15]]) {
    fillSafe(dim, cx + gx, y + 1, cz + gz, cx + gx, y + 4, cz + gz, "minecraft:stripped_spruce_log");
    setSingle(dim, cx + gx, y + 5, cz + gz, "minecraft:lantern");
  }

  // Central Harmonic Pylon Well & lantern square
  fillSafe(dim, cx - 2, y, cz - 2, cx + 2, y, cz + 2, "meridian:chiseled_abyssal_bricks");
  setSingle(dim, cx, y + 1, cz, "meridian:harmonic_pylon");
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
    setSingle(dim, cx + dx, y + 1, cz + dz, "minecraft:oak_fence");
    setSingle(dim, cx + dx, y + 2, cz + dz, "meridian:void_lantern");
    registerVoidLantern(dim.id, { x: cx + dx, y: y + 2, z: cz + dz });
  }
  setSingle(dim, cx + 3, y + 1, cz + 3, "minecraft:campfire");
  setSingle(dim, cx - 3, y + 1, cz + 3, "minecraft:hay_block");

  // 4 Market Vendor Stalls around the plaza — one per Echo Dweller profession!
  const stalls = [
    { x: cx - 6, z: cz + 5, wool: "minecraft:orange_wool", accent: "minecraft:crafting_table", role: "mason" },
    { x: cx + 6, z: cz + 5, wool: "minecraft:cyan_wool", accent: "minecraft:smithing_table", role: "gearsmith" },
    { x: cx - 6, z: cz - 5, wool: "minecraft:magenta_wool", accent: "minecraft:brewing_stand", role: "apothecary" },
    { x: cx + 6, z: cz - 5, wool: "minecraft:purple_wool", accent: "minecraft:enchanting_table", role: "relic" },
  ];
  for (const s of stalls) {
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      fillSafe(dim, s.x + ox, y + 1, s.z + oz, s.x + ox, y + 3, s.z + oz, "minecraft:oak_fence");
    }
    fillSafe(dim, s.x - 1, y + 4, s.z - 1, s.x + 1, y + 4, s.z + 1, s.wool);
    setSingle(dim, s.x, y + 4, s.z, "minecraft:white_wool");
    setSingle(dim, s.x - 1, y + 1, s.z, s.accent);
    setSingle(dim, s.x + 1, y + 1, s.z, "minecraft:barrel");
    setSingle(dim, s.x, y + 3, s.z, "minecraft:lantern");
    const dw = spawnSafe(dim, "meridian:echo_dweller", s.x, y + 1, s.z);
    if (dw) setDwellerRole(dw, s.role);
  }

  // Two-Story Overworld Timber & Stone-Brick Inn (west wing)
  const ix = cx - 10;
  const iz = cz;
  fillSafe(dim, ix - 3, y + 1, iz - 4, ix + 3, y + 9, iz + 4, "minecraft:stone_bricks");
  fillSafe(dim, ix - 3, y + 5, iz - 4, ix + 3, y + 8, iz + 4, "minecraft:spruce_planks");
  // Hollow both floors
  fillSafe(dim, ix - 2, y + 1, iz - 3, ix + 2, y + 3, iz + 3, "minecraft:air");
  fillSafe(dim, ix - 2, y + 5, iz - 3, ix + 2, y + 7, iz + 3, "minecraft:air");
  fillSafe(dim, ix - 2, y + 4, iz - 3, ix + 2, y + 4, iz + 3, "minecraft:dark_oak_planks");
  // Pitched Gloom-Plank & Spruce roof (patched with Abyss wood!)
  fillSafe(dim, ix - 4, y + 9, iz - 5, ix + 4, y + 9, iz + 5, "meridian:gloom_planks");
  fillSafe(dim, ix - 3, y + 10, iz - 4, ix + 3, y + 10, iz + 4, "minecraft:spruce_planks");
  // Doorway facing plaza + glass windows
  fillSafe(dim, ix + 3, y + 1, iz, ix + 3, y + 2, iz, "minecraft:air");
  setSingle(dim, ix + 3, y + 6, iz - 2, "minecraft:glass_pane");
  setSingle(dim, ix + 3, y + 6, iz + 2, "minecraft:glass_pane");
  setSingle(dim, ix, y + 3, iz, "meridian:void_lantern");
  setSingle(dim, ix, y + 7, iz, "minecraft:lantern");
  registerVoidLantern(dim.id, { x: ix, y: y + 3, z: iz });
  setSingle(dim, ix - 2, y + 1, iz - 2, "minecraft:bookshelf");
  setSingle(dim, ix - 2, y + 1, iz - 1, "minecraft:crafting_table");
  setSingle(dim, ix - 2, y + 1, iz + 2, "minecraft:barrel");
  placeChest(dim, ix - 1, y + 1, iz + 3, [
    ["minecraft:bread", 8],
    ["meridian:gloom_door", 2],
    ["minecraft:amethyst_shard", 6],
    ["minecraft:echo_shard", 3],
    ["minecraft:spruce_planks", 16],
  ]);

  // Overworld-style Blacksmith Forge (east wing)
  const fx = cx + 10;
  const fz = cz;
  fillSafe(dim, fx - 3, y + 1, fz - 4, fx + 3, y + 5, fz + 4, "minecraft:cracked_stone_bricks");
  fillSafe(dim, fx - 2, y + 1, fz - 3, fx + 2, y + 4, fz + 3, "minecraft:air");
  fillSafe(dim, fx - 3, y + 6, fz - 4, fx + 3, y + 6, fz + 4, "meridian:polished_slate");
  // Chimney rising up
  fillSafe(dim, fx + 2, y + 1, fz - 3, fx + 3, y + 11, fz - 2, "minecraft:cobblestone");
  fillSafe(dim, fx - 3, y + 1, fz, fx - 3, y + 2, fz, "minecraft:air");
  setSingle(dim, fx + 1, y + 1, fz - 2, "minecraft:blast_furnace");
  setSingle(dim, fx + 1, y + 1, fz - 1, "minecraft:furnace");
  setSingle(dim, fx + 1, y + 1, fz + 1, "minecraft:anvil");
  setSingle(dim, fx, y + 4, fz, "minecraft:lantern");
  setSingle(dim, fx + 2, y + 1, fz + 2, "minecraft:grindstone");
  placeChest(dim, fx - 1, y + 1, fz + 2, [
    ["minecraft:iron_ingot", 8],
    ["minecraft:gold_ingot", 4],
    ["meridian:abyssal_slag", 2],
    ["minecraft:stone_bricks", 24],
    ["minecraft:oak_planks", 16],
  ]);

  // Hanging sanctuary bell above the north-south axis
  const bellY = Math.min(ceilY - 4, y + 14);
  if (bellY >= y + 9) {
    fillSafe(dim, cx, bellY + 1, cz, cx, Math.min(ceilY - 1, bellY + 6), cz, "minecraft:dark_prismarine");
    fillSafe(dim, cx - 2, bellY - 2, cz - 2, cx + 2, bellY, cz + 2, "minecraft:dark_prismarine");
    fillSafe(dim, cx - 1, bellY - 2, cz - 1, cx + 1, bellY - 1, cz + 1, "minecraft:air");
    setSingle(dim, cx, bellY - 1, cz, "meridian:void_lantern");
  }

  // Resonant Warden Guardian Shrine (north side) + live friendly guardian protecting the town!
  const sz = cz - 11;
  fillSafe(dim, cx - 2, y + 1, sz - 2, cx + 2, y + 1, sz + 2, "meridian:chiseled_abyssal_bricks");
  setSingle(dim, cx, y + 2, sz, "minecraft:sculk");
  setSingle(dim, cx, y + 3, sz, "minecraft:sculk_catalyst");
  setSingle(dim, cx - 1, y + 3, sz, "minecraft:sculk_sensor");
  setSingle(dim, cx + 1, y + 3, sz, "minecraft:sculk_sensor");
  placeChest(dim, cx + 2, y + 2, sz, [
    ["minecraft:echo_shard", 3],
    ["minecraft:sculk_vein", 4],
    ["minecraft:amethyst_shard", 6],
  ]);
  spawnSafe(dim, "meridian:resonant_warden", cx, y + 1, cz + 9);

  // Two extra wandering Echo Dwellers around the plaza & forge
  const w1 = spawnSafe(dim, "meridian:echo_dweller", ix + 4, y + 1, iz + 2);
  if (w1) setDwellerRole(w1, "mason");
  const w2 = spawnSafe(dim, "meridian:echo_dweller", fx - 4, y + 1, fz - 2);
  if (w2) setDwellerRole(w2, "gearsmith");
}

function buildEarthCitadel(dim, cx, cz, floorY) {
  const y = floorY;
  fillSafe(dim, cx - 11, y - 6, cz - 11, cx + 11, y, cz + 11, "meridian:fractured_slate");
  fillSafe(dim, cx - 11, y + 1, cz - 11, cx + 11, y + 18, cz + 11, "minecraft:air");
  // Inner arena & lava moat ring
  fillSafe(dim, cx - 9, y, cz - 9, cx + 9, y, cz + 9, "meridian:sulfuric_basalt");
  fillSafe(dim, cx - 7, y, cz - 7, cx + 7, y, cz + 7, "minecraft:polished_deepslate");
  fillSafe(dim, cx - 2, y, cz - 2, cx + 2, y, cz + 2, "meridian:gloomstone");
  // 4 towering basalt & bronze buttresses
  for (const [dx, dz] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) {
    fillSafe(dim, cx + dx - 1, y + 1, cz + dz - 1, cx + dx + 1, y + 11, cz + dz + 1, "meridian:chiseled_abyssal_bricks");
    fillSafe(dim, cx + dx, y + 12, cz + dz, cx + dx, y + 14, cz + dz, "meridian:sulfuric_basalt");
    setSingle(dim, cx + dx, y + 15, cz + dz, "meridian:void_lantern");
  }
  // Low defensive crag walls (patched Overworld masonry + deepslate)
  fillSafe(dim, cx - 6, y + 1, cz - 10, cx + 6, y + 3, cz - 10, "minecraft:cracked_stone_bricks");
  fillSafe(dim, cx - 6, y + 1, cz + 10, cx + 6, y + 3, cz + 10, "minecraft:cobblestone");
  setSingle(dim, cx - 6, y + 4, cz + 10, "minecraft:lantern");
  setSingle(dim, cx + 6, y + 4, cz + 10, "minecraft:lantern");
  // Back obsidian chain pillars
  fillSafe(dim, cx - 3, y + 1, cz - 8, cx + 3, y + 1, cz - 8, "meridian:obsidian_chain");
  placeChest(dim, cx, y + 1, cz - 7, [
    ["meridian:abyssal_slag", 3],
    ["minecraft:gold_ingot", 6],
    ["minecraft:crying_obsidian", 4],
    ["minecraft:golden_apple", 2],
  ]);
  spawnSafe(dim, "meridian:tectonic_weft_mage", cx, y + 1, cz - 4);
  spawnSafe(dim, "meridian:tectonic_colossus_warden", cx, y + 1, cz + 3);
}

function buildCryoCitadel(dim, cx, cz, floorY) {
  const y = floorY;
  fillSafe(dim, cx - 11, y - 6, cz - 11, cx + 11, y, cz + 11, "minecraft:packed_ice");
  fillSafe(dim, cx - 11, y + 1, cz - 11, cx + 11, y + 19, cz + 11, "minecraft:air");
  fillSafe(dim, cx - 8, y, cz - 8, cx + 8, y, cz + 8, "minecraft:blue_ice");
  fillSafe(dim, cx - 5, y, cz - 5, cx + 5, y, cz + 5, "meridian:polished_slate");
  // Glacial crystal spires around perimeter
  for (const [dx, dz, h] of [[-9, -9, 13], [9, -9, 15], [-9, 9, 14], [9, 9, 12], [0, -10, 16], [0, 10, 10]]) {
    fillSafe(dim, cx + dx - 1, y + 1, cz + dz - 1, cx + dx + 1, y + 5, cz + dz + 1, "minecraft:packed_ice");
    fillSafe(dim, cx + dx, y + 6, cz + dz, cx + dx, y + h, cz + dz, "minecraft:blue_ice");
    setSingle(dim, cx + dx, y + h + 1, cz + dz, "meridian:void_lantern");
  }
  // Low weathered stone-brick & ice parapet
  fillSafe(dim, cx - 7, y + 1, cz - 9, cx + 7, y + 2, cz - 9, "minecraft:packed_ice");
  fillSafe(dim, cx - 5, y + 1, cz + 9, cx + 5, y + 2, cz + 9, "minecraft:mossy_stone_bricks");
  setSingle(dim, cx - 5, y + 3, cz + 9, "minecraft:soul_lantern");
  setSingle(dim, cx + 5, y + 3, cz + 9, "minecraft:soul_lantern");
  placeChest(dim, cx, y + 1, cz - 7, [
    ["minecraft:echo_shard", 4],
    ["minecraft:amethyst_shard", 8],
    ["minecraft:diamond", 4],
    ["minecraft:packed_ice", 16],
  ]);
  spawnSafe(dim, "meridian:frost_siphon_mage", cx, y + 1, cz - 4);
  spawnSafe(dim, "meridian:frostbitten_warden", cx, y + 1, cz + 3);
}

function buildVoidCitadel(dim, cx, cz, floorY) {
  const y = floorY;
  fillSafe(dim, cx - 11, y - 6, cz - 11, cx + 11, y, cz + 11, "minecraft:obsidian");
  fillSafe(dim, cx - 11, y + 1, cz - 11, cx + 11, y + 20, cz + 11, "minecraft:air");
  fillSafe(dim, cx - 9, y, cz - 9, cx + 9, y, cz + 9, "meridian:chiseled_abyssal_bricks");
  fillSafe(dim, cx - 3, y, cz - 3, cx + 3, y, cz + 3, "minecraft:crying_obsidian");
  setSingle(dim, cx, y, cz, "minecraft:amethyst_block");
  // Towering obsidian corner obelisks + floating void ring arches
  for (const [dx, dz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) {
    fillSafe(dim, cx + dx, y + 1, cz + dz, cx + dx, y + 14, cz + dz, "minecraft:obsidian");
    setSingle(dim, cx + dx, y + 12, cz + dz, "minecraft:crying_obsidian");
    setSingle(dim, cx + dx, y + 15, cz + dz, "meridian:void_lantern");
  }
  // Overhead crossed void halo arches
  fillSafe(dim, cx - 8, y + 14, cz, cx + 8, y + 14, cz, "minecraft:crying_obsidian");
  fillSafe(dim, cx, y + 14, cz - 8, cx, y + 14, cz + 8, "minecraft:crying_obsidian");
  setSingle(dim, cx, y + 14, cz, "minecraft:amethyst_block");
  placeChest(dim, cx, y + 1, cz - 7, [
    ["meridian:resonant_core", 1],
    ["minecraft:crying_obsidian", 8],
    ["minecraft:echo_shard", 4],
    ["minecraft:ender_pearl", 6],
  ]);
  spawnSafe(dim, "meridian:rift_arcanist_mage", cx, y + 1, cz - 4);
  spawnSafe(dim, "meridian:singularity_warden", cx, y + 1, cz + 3);
}

function buildShatteredThreshold(dim, cx, cz, floorY) {
  const y = floorY;
  // Pre-connection Overworld expedition camp right in front of Herobrine's LOCKED gate!
  fillSafe(dim, cx - 11, y - 6, cz - 10, cx + 11, y, cz + 10, "minecraft:stone_bricks");
  fillSafe(dim, cx - 11, y + 1, cz - 10, cx + 11, y + 14, cz + 10, "minecraft:air");
  fillSafe(dim, cx - 9, y, cz - 9, cx + 9, y, cz + 9, "minecraft:polished_deepslate");
  fillSafe(dim, cx - 4, y, cz + 1, cx + 4, y, cz + 7, "minecraft:spruce_planks");
  // Crumbling Overworld camp barricade walls + campfire + lanterns
  fillSafe(dim, cx - 7, y + 1, cz + 5, cx - 3, y + 3, cz + 5, "minecraft:mossy_stone_bricks");
  fillSafe(dim, cx + 3, y + 1, cz + 5, cx + 7, y + 2, cz + 5, "minecraft:cobblestone");
  setSingle(dim, cx, y + 1, cz + 4, "minecraft:campfire");
  setSingle(dim, cx - 4, y + 1, cz + 3, "minecraft:lantern");
  setSingle(dim, cx + 4, y + 1, cz + 3, "minecraft:soul_lantern");

  // Pre-placed, FULLY CHARGED Resonance Cocoon checkpoint (4/4 Echo Shards!)
  const cocoonPos = { x: cx - 3, y: y + 1, z: cz + 4 };
  setSingle(dim, cocoonPos.x, cocoonPos.y, cocoonPos.z, "meridian:resonance_cocoon");
  try {
    world.setDynamicProperty(`cocoon_charges_${dim.id}_${cocoonPos.x}_${cocoonPos.y}_${cocoonPos.z}`, 4);
  } catch (e) {}
  setSingle(dim, cx + 3, y + 1, cz + 4, "minecraft:crafting_table");

  // Dramatic framed Void Tear archway behind the Survivor — LOCKED by iron bars until he yields/falls!
  fillSafe(dim, cx - 4, y + 1, cz - 7, cx + 4, y + 8, cz - 7, "minecraft:obsidian");
  fillSafe(dim, cx - 2, y + 1, cz - 7, cx + 2, y + 6, cz - 7, "minecraft:crying_obsidian");
  const isSealed = world.getDynamicProperty("meridian:herobrine_gate_sealed") !== false;
  fillSafe(dim, cx - 1, y + 1, cz - 7, cx + 1, y + 5, cz - 7, isSealed ? "minecraft:iron_bars" : "minecraft:air");
  setSingle(dim, cx, y + 7, cz - 7, "meridian:void_lantern");
  setSingle(dim, cx - 2, y + 1, cz - 6, "minecraft:redstone_torch");
  setSingle(dim, cx + 2, y + 1, cz - 6, "minecraft:redstone_torch");
  // Survivor supply cache
  placeChest(dim, cx - 5, y + 1, cz + 3, [
    ["minecraft:golden_apple", 4],
    ["minecraft:shield", 1],
    ["minecraft:ender_pearl", 6],
    ["minecraft:echo_shard", 4],
  ]);
  // Seal Herobrine's gate & keep Broken Survivor passive until player challenges him or hits him!
  if (world.getDynamicProperty("meridian:herobrine_gate_sealed") === undefined) {
    world.setDynamicProperty("meridian:herobrine_gate_sealed", true);
  }
  world.setDynamicProperty("meridian:survivor_waiting", true);
  spawnSafe(dim, "meridian:broken_survivor", cx, y + 1, cz, "meridian:set_yield");
}

function buildHollowThrone(dim, cx, cz, floorY) {
  const y = floorY;
  // Pitch-black brutalist obsidian & chiseled brick sanctum
  fillSafe(dim, cx - 12, y - 6, cz - 12, cx + 12, y, cz + 12, "minecraft:obsidian");
  fillSafe(dim, cx - 12, y + 1, cz - 12, cx + 12, y + 20, cz + 12, "minecraft:air");
  fillSafe(dim, cx - 10, y, cz - 10, cx + 10, y, cz + 10, "meridian:chiseled_abyssal_bricks");
  // Twin colonnade pillars lined with redstone torches (Herobrine motif!)
  for (const dz of [-8, -3, 2, 7]) {
    for (const dx of [-8, 8]) {
      fillSafe(dim, cx + dx, y + 1, cz + dz, cx + dx, y + 15, cz + dz, "minecraft:obsidian");
      setSingle(dim, cx + (dx < 0 ? dx + 1 : dx - 1), y + 4, cz + dz, "minecraft:redstone_torch");
    }
  }
  // Raised obsidian throne dais at north end
  fillSafe(dim, cx - 4, y + 1, cz - 9, cx + 4, y + 2, cz - 5, "minecraft:obsidian");
  fillSafe(dim, cx - 2, y + 3, cz - 9, cx + 2, y + 7, cz - 8, "minecraft:crying_obsidian");
  // The Hollow Receptacle mounted atop Herobrine's throne!
  setSingle(dim, cx, y + 5, cz - 7, "meridian:hollow_receptacle");
  setSingle(dim, cx - 3, y + 3, cz - 6, "minecraft:redstone_torch");
  setSingle(dim, cx + 3, y + 3, cz - 6, "minecraft:redstone_torch");
  // Overhead dark vaulted beams
  fillSafe(dim, cx - 9, y + 16, cz - 9, cx + 9, y + 16, cz + 9, "minecraft:obsidian");
  fillSafe(dim, cx - 5, y + 16, cz - 5, cx + 5, y + 16, cz + 5, "minecraft:air");
  // Spawn Herobrine completely passive (neutral specter)!
  spawnSafe(dim, "meridian:herobrine", cx, y + 1, cz - 1, "meridian:set_neutral");
}

async function generateLandmark(dim, lm) {
  if (builtIds.has(lm.id) || buildingIds.has(lm.id)) return;
  buildingIds.add(lm.id);
  registerProtectedCenter(lm.x, lm.z);
  try {
    // Ensure underlying terrain generates first so floor passes never overwrite structure plazas.
    try {
      await ensureTerrainAround(dim, lm.x, lm.z, 1);
    } catch (e) {}
    await withArea(dim, lm.x, lm.z, 18, async () => {
      const info = getSurfaceInfo(lm.x, lm.z);
      if (lm.kind === "village") buildEchoVillage(dim, lm.x, lm.z, info.floorY, info.ceilingY);
      else if (lm.kind === "earth") buildEarthCitadel(dim, lm.x, lm.z, info.floorY);
      else if (lm.kind === "cryo") buildCryoCitadel(dim, lm.x, lm.z, info.floorY);
      else if (lm.kind === "void") buildVoidCitadel(dim, lm.x, lm.z, info.floorY);
      else if (lm.kind === "survivor") buildShatteredThreshold(dim, lm.x, lm.z, info.floorY);
      else if (lm.kind === "herobrine") buildHollowThrone(dim, lm.x, lm.z, info.floorY);
    });
    markBuilt(lm.id);
    for (const p of dim.getPlayers({ location: { x: lm.x, y: 0, z: lm.z }, maxDistance: 72 })) {
      try {
        p.onScreenDisplay.setActionBar(`${lm.titleColor}✦ Discovered: ${lm.label}`);
      } catch (e) {}
    }
    console.info("[meridian] Built structure " + lm.id + " at " + lm.x + "," + lm.z);
  } catch (e) {
    console.warn("[meridian] Structure build failed for " + lm.id + ": " + e);
  } finally {
    buildingIds.delete(lm.id);
  }
}

function scanStructures() {
  const abyss = getAbyss();
  if (!abyss) return;
  loadBuilt();
  const core = getCoreLandmarks();

  for (const player of world.getAllPlayers()) {
    try {
      if (!isInAbyss(player)) continue;
      const loc = player.location;
      const nearestV = getNearestVillageSite(loc.x, loc.z);
      const candidates = nearestV ? [...core, nearestV] : core;
      for (const lm of candidates) {
        if (builtIds.has(lm.id) || buildingIds.has(lm.id)) continue;
        const dist = Math.hypot(lm.x - loc.x, lm.z - loc.z);
        if (dist <= TRIGGER_DISTANCE) {
          void generateLandmark(abyss, lm);
        }
      }
    } catch (e) {}
  }
}

export function registerStructureCommands(customCommandRegistry) {
  customCommandRegistry.registerCommand(
    {
      name: "meridian:locate_structures",
      description: "Show coordinates & distances to all Abyss villages, boss citadels, Threshold & Hollow Throne.",
      permissionLevel: CommandPermissionLevel.GameDirectors,
      cheatsRequired: true,
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (!player || player.typeId !== "minecraft:player") {
        return { status: CustomCommandStatus.Failure, message: "Must be run by a player." };
      }
      system.run(() => {
        const px = player.location.x;
        const pz = player.location.z;
        const anchor = getAbyssSpawnAnchor();
        player.sendMessage("§3=== Ancient Abyss Landmarks (Seed Spawn: " + anchor.x + ", " + anchor.z + ") ===");
        const nearestV = getNearestVillageSite(px, pz);
        const list = nearestV ? [...getCoreLandmarks(), nearestV] : getCoreLandmarks();
        for (const lm of list) {
          const info = getSurfaceInfo(lm.x, lm.z);
          const dist = Math.round(Math.hypot(lm.x - px, lm.z - pz));
          const mark = builtIds.has(lm.id) ? "§a[built]" : "§7[undiscovered]";
          player.sendMessage(`${lm.titleColor}${lm.label}§r §f(${lm.x}, ${info.floorY + 1}, ${lm.z}) §7~${dist}m ${mark}`);
        }
      });
      return { status: CustomCommandStatus.Success, message: "Listing Abyss landmarks..." };
    }
  );
}

export function initAbyssStructures() {
  world.afterEvents.worldLoad.subscribe(() => {
    loadBuilt();
    registerAllLandmarkProtections();
    system.runInterval(scanStructures, SCAN_INTERVAL_TICKS);
  });
}
