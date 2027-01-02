// behavior_pack/scripts/structures/abyss_structures.js
// v2.0.0 — The Sovereign Sanctum Structures & Isolated Boss Domains:
// - Full YouTuber-style Medieval Echo Dweller Villages (49x49 walled towns made from
//   weathered Overworld masonry + Abyss slate, Inn, 2 cozy Dweller Houses with beds,
//   Blacksmith Forge, Farm, 4 wool stalls, Bell Sanctuary, 2 friendly Resonant Wardens!)
// - Separated Citadel Duos (1 Warden + 1 Mage spaced ~24m apart on opposite arena ends)
// - Isolated 60x60 IRON-BLOCK Broken Survivor Arena at (6000, 10, 6000) — zero wooden planks,
//   zero wandering mobs, pre-charged Resonance Cocoon (4/4), wide 7x6 sealed Blast Gate
//   framed in indestructible Sovereign Sealstone opening a Golden Sovereign Portal!
// - Herobrine's resting sanctum now lives in the hidden infinite flat fold (sovereign_realm.js)
//   — truly unreachable by any mortal coordinate without breaking The Broken Survivor's Gate!

import {
  world,
  system,
  BlockVolume,
  BlockPermutation,
  ItemStack,
  CommandPermissionLevel,
  CustomCommandStatus,
} from "@minecraft/server";
import { getAbyss, isInAbyss } from "../dimension.js";
import { emit, tintMap } from "../vfx.js";
import {
  getSurfaceInfo,
  getWorldSeedHash,
  registerProtectedCenter,
  registerBuiltStructureBounds,
  markAreaChunksKnown,
  ensureTerrainAround,
} from "../strata.js";
import { registerVoidLantern } from "../void_lantern.js";
import { setDwellerRole } from "../echo_dweller.js";
import {
  SOVEREIGN_FRAME_ID,
  sovereignPortalPerm,
  getSovereignRealm,
  ensureSovereignOriginBuilt,
} from "../sovereign_realm.js";

export const SURVIVOR_ARENA_CENTER = { x: 6000, y: 10, z: 6000 };
export const RETURN_PEDESTAL_POS = { x: 6000, y: 11, z: 6025 };

const BUILT_PROP = "meridian:built_structures_v3";
const VILLAGE_LIST_PROP = "meridian:village_centers_v3";
const ANCHOR_PROP = "meridian:abyss_spawn_anchor";
const SCAN_INTERVAL_TICKS = 20;
const TRIGGER_DISTANCE = 52;
const VILLAGE_REGION = 320;

const builtIds = new Set();
const buildingIds = new Set();
const builtVillages = [];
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
  try {
    const raw = world.getDynamicProperty(BUILT_PROP);
    if (typeof raw === "string") {
      for (const id of JSON.parse(raw)) builtIds.add(id);
    }
  } catch (e) {}
  try {
    const rawV = world.getDynamicProperty(VILLAGE_LIST_PROP);
    if (typeof rawV === "string") {
      const arr = JSON.parse(rawV);
      if (Array.isArray(arr)) {
        for (const vc of arr) {
          if (Number.isFinite(vc?.x) && Number.isFinite(vc?.z)) builtVillages.push(vc);
        }
      }
    }
  } catch (e) {}
}

function markBuilt(id, villageCoord) {
  builtIds.add(id);
  try {
    const rawIds = JSON.stringify(Array.from(builtIds));
    if (rawIds.length <= 28000) world.setDynamicProperty(BUILT_PROP, rawIds);
  } catch (e) {}
  if (villageCoord) {
    if (!builtVillages.some((v) => v.x === villageCoord.x && v.z === villageCoord.z)) {
      builtVillages.push(villageCoord);
      try {
        const rawV = JSON.stringify(builtVillages);
        if (rawV.length <= 28000) world.setDynamicProperty(VILLAGE_LIST_PROP, rawV);
      } catch (e) {}
    }
  }
}

export function getBuiltVillageCenters() {
  loadBuilt();
  return builtVillages;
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

export function getCoreLandmarks() {
  const anchor = getAbyssSpawnAnchor();
  const baseAngle = seeded01(anchor.x, anchor.z, 700) * Math.PI * 2;
  const make = (id, label, kind, radius, angleOffset, titleColor) => {
    const a = baseAngle + angleOffset;
    return {
      id,
      label,
      kind,
      x: Math.round(anchor.x + Math.cos(a) * radius),
      z: Math.round(anchor.z + Math.sin(a) * radius),
      titleColor,
    };
  };
  return [
    make("village_spawn", "Echo Dweller Town", "village", 98, 0.2, "§b"),
    make("citadel_earth", "Earth Citadel — Tectonic Crag", "earth", 168, 1.35, "§6"),
    make("citadel_cryo", "Cryo Citadel — Glacial Trench", "cryo", 216, 2.75, "§b"),
    make("citadel_void", "Void Citadel — Singularity Spire", "void", 252, 4.15, "§5"),
    {
      id: "shattered_threshold",
      label: "The Iron Threshold",
      kind: "survivor",
      x: SURVIVOR_ARENA_CENTER.x,
      z: SURVIVOR_ARENA_CENTER.z,
      titleColor: "§c",
    },
    {
      id: "hollow_throne",
      label: "The Sovereign Sanctum",
      kind: "herobrine",
      x: SURVIVOR_ARENA_CENTER.x,
      z: SURVIVOR_ARENA_CENTER.z - 29,
      titleColor: "§6",
    },
  ];
}

function getNearestVillageSite(x, z) {
  if (Math.hypot(x - SURVIVOR_ARENA_CENTER.x, z - SURVIVOR_ARENA_CENTER.z) < 300) return undefined;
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
      if (getCoreLandmarks().some((lm) => Math.hypot(lm.x - vx, lm.z - vz) < 88)) continue;
      const d = Math.hypot(vx - x, vz - z);
      if (d < bestD) {
        bestD = d;
        best = { id: `village_${rx}_${rz}`, label: "Echo Dweller Town", kind: "village", x: vx, z: vz, titleColor: "§b" };
      }
    }
  }
  return best;
}

export function getShatteredThresholdLocation() {
  return { x: SURVIVOR_ARENA_CENTER.x + 0.5, y: SURVIVOR_ARENA_CENTER.y + 1, z: SURVIVOR_ARENA_CENTER.z + 0.5 };
}

export function getHollowThroneLocation() {
  return { x: 0.5, y: 1, z: 0.5 };
}

function fillSafe(dim, x1, y1, z1, x2, y2, z2, id) {
  const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
  const minY = Math.max(-63, Math.min(y1, y2)), maxY = Math.min(180, Math.max(y1, y2));
  const minZ = Math.min(z1, z2), maxZ = Math.max(z1, z2);
  if (maxY < minY) return;
  // Auto-slice volumes > 28,000 blocks so Bedrock's 32,768 limit is NEVER exceeded!
  const stepX = 16;
  const stepZ = 16;
  for (let x = minX; x <= maxX; x += stepX) {
    for (let z = minZ; z <= maxZ; z += stepZ) {
      const tx = Math.min(maxX, x + stepX - 1);
      const tz = Math.min(maxZ, z + stepZ - 1);
      const vol = (tx - x + 1) * (tz - z + 1) * (maxY - minY + 1);
      if (vol <= 28000) {
        dim.fillBlocks(new BlockVolume({ x, y: minY, z }, { x: tx, y: maxY, z: tz }), id);
      } else {
        const yStep = Math.max(1, Math.floor(28000 / ((tx - x + 1) * (tz - z + 1))));
        for (let y = minY; y <= maxY; y += yStep) {
          dim.fillBlocks(
            new BlockVolume({ x, y, z }, { x: tx, y: Math.min(maxY, y + yStep - 1), z: tz }),
            id
          );
        }
      }
    }
  }
}

function setSingle(dim, x, y, z, id) {
  try {
    dim.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) })?.setType(id);
  } catch (e) {}
}

function placeBed(dim, x, y, z, dir = 0) {
  // Places both foot and head halves of a vanilla bed (fallback to single setType if state keys differ).
  // dir: 0=south (+z), 1=west (-x), 2=north (-z), 3=east (+x)
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const hx = fx + (dir === 3 ? 1 : dir === 1 ? -1 : 0);
  const hz = fz + (dir === 0 ? 1 : dir === 2 ? -1 : 0);
  try {
    const base = BlockPermutation.resolve("minecraft:bed");
    const states = base.getAllStates();
    const headKey = Object.keys(states).find((k) => k === "head_piece_bit" || k.endsWith("head_piece_bit"));
    const dirKey = Object.keys(states).find((k) => k === "direction" || k.endsWith("direction"));
    if (headKey && dirKey) {
      const footPerm = BlockPermutation.resolve("minecraft:bed", Object.assign({}, states, { [headKey]: false, [dirKey]: dir }));
      const headPerm = BlockPermutation.resolve("minecraft:bed", Object.assign({}, states, { [headKey]: true, [dirKey]: dir }));
      dim.getBlock({ x: fx, y: fy, z: fz })?.setPermutation(footPerm);
      dim.getBlock({ x: hx, y: fy, z: hz })?.setPermutation(headPerm);
      return;
    }
  } catch (e) {}
  setSingle(dim, fx, fy, fz, "minecraft:bed");
}

function placeChest(dim, x, y, z, items) {
  try {
    const b = dim.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
    if (!b) return;
    b.setType("minecraft:chest");
    const c = b.getComponent("minecraft:inventory")?.container;
    if (!c) return;
    items.forEach(([id, count], idx) => {
      try { c.setItem(idx, new ItemStack(id, count)); } catch (e) {}
    });
  } catch (e) {}
}

function spawnSafe(dim, typeId, x, y, z, eventName) {
  try {
    const e = dim.spawnEntity(typeId, { x: x + 0.5, y, z: z + 0.5 });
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

function registerAllLandmarkProtections() {
  for (const lm of getCoreLandmarks()) {
    if (lm.kind === "village" || lm.kind === "earth" || lm.kind === "cryo" || lm.kind === "void") {
      registerProtectedCenter(lm.x, lm.z);
      if (builtIds.has(lm.id)) {
        const half = lm.kind === "village" ? 26 : 16;
        registerBuiltStructureBounds(lm.x, lm.z, half);
        markAreaChunksKnown(lm.x, lm.z, half);
      }
    }
  }
  for (const vc of builtVillages) {
    registerProtectedCenter(vc.x, vc.z);
    registerBuiltStructureBounds(vc.x, vc.z, 26);
    markAreaChunksKnown(vc.x, vc.z, 26);
  }
}

// ---------------- 1. YouTuber-Style Medieval Echo Dweller Town (49x49) ----------------

function buildDwellerHouse(dim, hx, hz, y, doorDir) {
  // Cobble stone foundation + spruce & stripped log timber frame + pitched gloom-plank roof + beds!
  fillSafe(dim, hx - 3, y, hz - 3, hx + 3, y, hz + 3, "minecraft:cobblestone");
  fillSafe(dim, hx - 3, y + 1, hz - 3, hx + 3, y + 1, hz + 3, "minecraft:stone_bricks");
  fillSafe(dim, hx - 3, y + 2, hz - 3, hx + 3, y + 4, hz + 3, "minecraft:spruce_planks");
  // Corner timber beams
  for (const [cx, cz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
    fillSafe(dim, hx + cx, y + 1, hz + cz, hx + cx, y + 4, hz + cz, "minecraft:stripped_spruce_log");
  }
  // Hollow cozy interior
  fillSafe(dim, hx - 2, y + 1, hz - 2, hx + 2, y + 4, hz + 2, "minecraft:air");
  // Pitched dark-oak & gloom-plank roof
  fillSafe(dim, hx - 4, y + 5, hz - 4, hx + 4, y + 5, hz + 4, "meridian:gloom_planks");
  fillSafe(dim, hx - 3, y + 6, hz - 3, hx + 3, y + 6, hz + 3, "minecraft:dark_oak_planks");
  fillSafe(dim, hx - 1, y + 7, hz - 2, hx + 1, y + 7, hz + 2, "meridian:polished_slate");
  // Doorway + glass windows + lighting
  if (doorDir === "east") fillSafe(dim, hx + 3, y + 1, hz, hx + 3, y + 2, hz, "minecraft:air");
  else if (doorDir === "west") fillSafe(dim, hx - 3, y + 1, hz, hx - 3, y + 2, hz, "minecraft:air");
  else if (doorDir === "south") fillSafe(dim, hx, y + 1, hz + 3, hx, y + 2, hz + 3, "minecraft:air");
  else fillSafe(dim, hx, y + 1, hz - 3, hx, y + 2, hz - 3, "minecraft:air");
  setSingle(dim, hx - 3, y + 3, hz, "minecraft:glass_pane");
  setSingle(dim, hx + 3, y + 3, hz, "minecraft:glass_pane");
  setSingle(dim, hx, y + 4, hz, "minecraft:lantern");
  // Real full 2-block beds inside for Echo Dwellers (lore: they adapted to sleep in the Abyss; players cannot!)
  placeBed(dim, hx - 1, y + 1, hz - 1, 0);
  placeBed(dim, hx + 1, y + 1, hz - 1, 0);
  setSingle(dim, hx - 2, y + 1, hz + 2, "minecraft:bookshelf");
  setSingle(dim, hx + 2, y + 1, hz + 2, "minecraft:barrel");
  placeChest(dim, hx, y + 1, hz + 2, [
    ["minecraft:bread", 6],
    ["minecraft:amethyst_shard", 4],
    ["meridian:gloom_door", 1],
  ]);
}

function buildEchoVillage(dim, cx, cz, floorY, ceilY) {
  const y = floorY;
  // Walled 49x49 medieval sanctuary brought from the Overworld before the seal closed!
  fillSafe(dim, cx - 24, y - 6, cz - 24, cx + 24, y, cz + 24, "minecraft:cobblestone");
  fillSafe(dim, cx - 24, y + 1, cz - 24, cx + 24, y + 19, cz + 24, "minecraft:air");
  // Lush moss/stone-brick/path plaza
  fillSafe(dim, cx - 22, y, cz - 22, cx + 22, y, cz + 22, "minecraft:moss_block");
  fillSafe(dim, cx - 18, y, cz - 18, cx + 18, y, cz + 18, "minecraft:stone_bricks");
  fillSafe(dim, cx - 8, y, cz - 8, cx + 8, y, cz + 8, "minecraft:mossy_stone_bricks");
  // Main stone/slate boulevards
  fillSafe(dim, cx - 22, y, cz - 2, cx + 22, y, cz + 2, "meridian:polished_slate");
  fillSafe(dim, cx - 2, y, cz - 22, cx + 2, y, cz + 22, "meridian:polished_slate");

  // Perimeter stone-brick & fence battlements with lantern gatehouses (4 safe gates)
  for (const dz of [-23, 23]) {
    fillSafe(dim, cx - 23, y + 1, cz + dz, cx - 4, y + 3, cz + dz, "minecraft:stone_bricks");
    fillSafe(dim, cx + 4, y + 1, cz + dz, cx + 23, y + 3, cz + dz, "minecraft:stone_bricks");
    fillSafe(dim, cx - 23, y + 4, cz + dz, cx - 4, y + 4, cz + dz, "minecraft:oak_fence");
    fillSafe(dim, cx + 4, y + 4, cz + dz, cx + 23, y + 4, cz + dz, "minecraft:oak_fence");
  }
  for (const dx of [-23, 23]) {
    fillSafe(dim, cx + dx, y + 1, cz - 23, cx + dx, y + 3, cz - 4, "minecraft:stone_bricks");
    fillSafe(dim, cx + dx, y + 1, cz + 4, cx + dx, y + 3, cz + 23, "minecraft:stone_bricks");
    fillSafe(dim, cx + dx, y + 4, cz - 23, cx + dx, y + 4, cz - 4, "minecraft:oak_fence");
    fillSafe(dim, cx + dx, y + 4, cz + 4, cx + dx, y + 4, cz + 23, "minecraft:oak_fence");
  }
  for (const [tx, tz] of [[-23, -23], [23, -23], [-23, 23], [23, 23], [-3, 23], [3, 23], [-3, -23], [3, -23]]) {
    fillSafe(dim, cx + tx, y + 1, cz + tz, cx + tx, y + 6, cz + tz, "minecraft:stripped_spruce_log");
    setSingle(dim, cx + tx, y + 7, cz + tz, "minecraft:lantern");
  }

  // Central Harmonic Pylon Town Fountain & Street Lamps
  fillSafe(dim, cx - 3, y, cz - 3, cx + 3, y, cz + 3, "meridian:chiseled_abyssal_bricks");
  setSingle(dim, cx, y + 1, cz, "meridian:harmonic_pylon");
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3], [-10, 0], [10, 0], [0, -10], [0, 10]]) {
    setSingle(dim, cx + dx, y + 1, cz + dz, "minecraft:oak_fence");
    setSingle(dim, cx + dx, y + 2, cz + dz, "minecraft:oak_fence");
    setSingle(dim, cx + dx, y + 3, cz + dz, "meridian:void_lantern");
    registerVoidLantern(dim.id, { x: cx + dx, y: y + 3, z: cz + dz });
  }
  setSingle(dim, cx + 4, y + 1, cz + 4, "minecraft:campfire");
  setSingle(dim, cx - 4, y + 1, cz + 4, "minecraft:hay_block");

  // 4 Wool-Awning Market Stalls (1 per Echo Dweller Profession)
  const stalls = [
    { x: cx - 7, z: cz + 6, wool: "minecraft:orange_wool", accent: "minecraft:crafting_table", role: "mason" },
    { x: cx + 7, z: cz + 6, wool: "minecraft:cyan_wool", accent: "minecraft:smithing_table", role: "gearsmith" },
    { x: cx - 7, z: cz - 6, wool: "minecraft:magenta_wool", accent: "minecraft:brewing_stand", role: "apothecary" },
    { x: cx + 7, z: cz - 6, wool: "minecraft:purple_wool", accent: "minecraft:enchanting_table", role: "relic" },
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

  // Two-Story Manor / Inn (west)
  const ix = cx - 16, iz = cz;
  fillSafe(dim, ix - 4, y + 1, iz - 5, ix + 4, y + 9, iz + 5, "minecraft:stone_bricks");
  fillSafe(dim, ix - 4, y + 5, iz - 5, ix + 4, y + 8, iz + 5, "minecraft:spruce_planks");
  fillSafe(dim, ix - 3, y + 1, iz - 4, ix + 3, y + 3, iz + 4, "minecraft:air");
  fillSafe(dim, ix - 3, y + 5, iz - 4, ix + 3, y + 7, iz + 4, "minecraft:air");
  fillSafe(dim, ix - 3, y + 4, iz - 4, ix + 3, y + 4, iz + 4, "minecraft:dark_oak_planks");
  fillSafe(dim, ix - 5, y + 9, iz - 6, ix + 5, y + 9, iz + 6, "meridian:gloom_planks");
  fillSafe(dim, ix - 3, y + 10, iz - 4, ix + 3, y + 10, iz + 4, "minecraft:spruce_planks");
  fillSafe(dim, ix + 4, y + 1, iz, ix + 4, y + 2, iz, "minecraft:air");
  setSingle(dim, ix + 4, y + 6, iz - 2, "minecraft:glass_pane");
  setSingle(dim, ix + 4, y + 6, iz + 2, "minecraft:glass_pane");
  setSingle(dim, ix, y + 3, iz, "minecraft:lantern");
  setSingle(dim, ix, y + 8, iz, "minecraft:lantern");
  // Ladder connecting ground floor to the 2nd floor of the Inn
  setSingle(dim, ix - 3, y + 4, iz, "minecraft:air");
  fillSafe(dim, ix - 3, y + 1, iz, ix - 3, y + 4, iz, "minecraft:ladder");
  placeBed(dim, ix - 2, y + 1, iz - 3, 0);
  placeBed(dim, ix - 2, y + 1, iz + 3, 2);
  setSingle(dim, ix - 2, y + 1, iz, "minecraft:bookshelf");
  placeChest(dim, ix, y + 1, iz + 3, [
    ["minecraft:bread", 10],
    ["meridian:gloom_door", 2],
    ["minecraft:amethyst_shard", 6],
    ["minecraft:echo_shard", 3],
    ["minecraft:spruce_planks", 16],
  ]);

  // Blacksmith Forge (east)
  const fx = cx + 16, fz = cz;
  fillSafe(dim, fx - 4, y + 1, fz - 4, fx + 4, y + 5, fz + 4, "minecraft:cracked_stone_bricks");
  fillSafe(dim, fx - 3, y + 1, fz - 3, fx + 3, y + 4, fz + 3, "minecraft:air");
  fillSafe(dim, fx - 4, y + 6, fz - 4, fx + 4, y + 6, fz + 4, "meridian:polished_slate");
  fillSafe(dim, fx + 2, y + 1, fz - 3, fx + 3, y + 12, fz - 2, "minecraft:cobblestone");
  fillSafe(dim, fx - 4, y + 1, fz, fx - 4, y + 2, fz, "minecraft:air");
  setSingle(dim, fx + 2, y + 1, fz - 1, "minecraft:blast_furnace");
  setSingle(dim, fx + 2, y + 1, fz, "minecraft:furnace");
  setSingle(dim, fx + 2, y + 1, fz + 2, "minecraft:anvil");
  setSingle(dim, fx, y + 5, fz, "minecraft:lantern");
  setSingle(dim, fx - 1, y + 1, fz + 2, "minecraft:grindstone");
  placeChest(dim, fx - 2, y + 1, fz - 2, [
    ["minecraft:iron_ingot", 12],
    ["minecraft:gold_ingot", 6],
    ["meridian:abyssal_slag", 2],
    ["minecraft:stone_bricks", 24],
  ]);

  // Two Cozy Echo Dweller Houses with beds (southwest & southeast!)
  buildDwellerHouse(dim, cx - 14, cz + 14, y, "north");
  buildDwellerHouse(dim, cx + 14, cz + 14, y, "north");

  // Lush Underground Garden Farm Plot (northwest)
  fillSafe(dim, cx - 19, y, cz - 19, cx - 11, y, cz - 11, "minecraft:farmland");
  fillSafe(dim, cx - 15, y, cz - 19, cx - 15, y, cz - 11, "minecraft:water");
  for (let gx = cx - 19; gx <= cx - 11; gx++) {
    for (let gz = cz - 19; gz <= cz - 11; gz++) {
      if (gx === cx - 15) continue;
      setSingle(dim, gx, y + 1, gz, (gx + gz) % 2 === 0 ? "minecraft:wheat" : "minecraft:carrots");
    }
  }
  setSingle(dim, cx - 15, y + 1, cz - 15, "minecraft:oak_fence");
  setSingle(dim, cx - 15, y + 2, cz - 15, "minecraft:lantern");

  // Town Hall / Resonant Warden Shrine (northeast)
  const sx = cx + 14, sz = cz - 14;
  fillSafe(dim, sx - 4, y + 1, sz - 4, sx + 4, y + 6, sz + 4, "minecraft:stone_bricks");
  fillSafe(dim, sx - 3, y + 1, sz - 3, sx + 3, y + 5, sz + 3, "minecraft:air");
  fillSafe(dim, sx - 5, y + 7, sz - 5, sx + 5, y + 7, sz + 5, "meridian:chiseled_abyssal_bricks");
  fillSafe(dim, sx, y + 1, sz + 4, sx, y + 2, sz + 4, "minecraft:air");
  setSingle(dim, sx, y + 1, sz, "minecraft:sculk");
  setSingle(dim, sx, y + 2, sz, "minecraft:sculk_catalyst");
  setSingle(dim, sx - 1, y + 2, sz, "minecraft:sculk_sensor");
  setSingle(dim, sx + 1, y + 2, sz, "minecraft:sculk_sensor");
  setSingle(dim, sx, y + 6, sz, "meridian:obsidian_chain");
  setSingle(dim, sx, y + 5, sz, "meridian:void_lantern");
  placeChest(dim, sx + 2, y + 1, sz + 2, [
    ["minecraft:echo_shard", 4],
    ["minecraft:sculk_vein", 6],
    ["minecraft:amethyst_shard", 6],
  ]);

  // 2 Friendly Resonant Wardens patrolling the safe walled village!
  spawnSafe(dim, "meridian:resonant_warden", cx - 4, y + 1, cz + 14);
  spawnSafe(dim, "meridian:resonant_warden", cx + 4, y + 1, cz - 14);

  // Residents living near their houses & forge
  const r1 = spawnSafe(dim, "meridian:echo_dweller", cx - 14, y + 1, cz + 14);
  if (r1) setDwellerRole(r1, "mason");
  const r2 = spawnSafe(dim, "meridian:echo_dweller", cx + 14, y + 1, cz + 14);
  if (r2) setDwellerRole(r2, "apothecary");
  const r3 = spawnSafe(dim, "meridian:echo_dweller", fx - 4, y + 1, fz);
  if (r3) setDwellerRole(r3, "gearsmith");
}

// ---------------- 2. Tri-Citadels (Separated 1 Warden + 1 Mage!) ----------------

function buildEarthCitadel(dim, cx, cz, floorY) {
  const y = floorY;
  fillSafe(dim, cx - 14, y - 6, cz - 14, cx + 14, y, cz + 14, "meridian:fractured_slate");
  fillSafe(dim, cx - 14, y + 1, cz - 14, cx + 14, y + 18, cz + 14, "minecraft:air");
  fillSafe(dim, cx - 11, y, cz - 11, cx + 11, y, cz + 11, "meridian:sulfuric_basalt");
  fillSafe(dim, cx - 8, y, cz - 8, cx + 8, y, cz + 8, "minecraft:polished_deepslate");
  for (const [dx, dz] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) {
    fillSafe(dim, cx + dx - 1, y + 1, cz + dz - 1, cx + dx + 1, y + 11, cz + dz + 1, "meridian:chiseled_abyssal_bricks");
    setSingle(dim, cx + dx, y + 12, cz + dz, "meridian:void_lantern");
  }
  fillSafe(dim, cx - 7, y + 1, cz - 12, cx + 7, y + 3, cz - 12, "minecraft:cracked_stone_bricks");
  fillSafe(dim, cx - 7, y + 1, cz + 12, cx + 7, y + 3, cz + 12, "minecraft:cobblestone");
  setSingle(dim, cx - 7, y + 4, cz + 12, "minecraft:lantern");
  setSingle(dim, cx + 7, y + 4, cz + 12, "minecraft:lantern");
  placeChest(dim, cx, y + 1, cz - 9, [
    ["meridian:abyssal_slag", 3],
    ["minecraft:gold_ingot", 6],
    ["minecraft:crying_obsidian", 4],
    ["minecraft:golden_apple", 2],
  ]);
  // Separated across opposite ends (~24m apart — never stacked!)
  spawnSafe(dim, "meridian:tectonic_weft_mage", cx - 10, y + 1, cz - 8);
  spawnSafe(dim, "meridian:tectonic_colossus_warden", cx + 10, y + 1, cz + 8);
}

function buildCryoCitadel(dim, cx, cz, floorY) {
  const y = floorY;
  fillSafe(dim, cx - 14, y - 6, cz - 14, cx + 14, y, cz + 14, "minecraft:packed_ice");
  fillSafe(dim, cx - 14, y + 1, cz - 14, cx + 14, y + 18, cz + 14, "minecraft:air");
  fillSafe(dim, cx - 10, y, cz - 10, cx + 10, y, cz + 10, "minecraft:blue_ice");
  fillSafe(dim, cx - 6, y, cz - 6, cx + 6, y, cz + 6, "meridian:polished_slate");
  for (const [dx, dz, h] of [[-11, -11, 13], [11, -11, 14], [-11, 11, 13], [11, 11, 12]]) {
    fillSafe(dim, cx + dx - 1, y + 1, cz + dz - 1, cx + dx + 1, y + 5, cz + dz + 1, "minecraft:packed_ice");
    fillSafe(dim, cx + dx, y + 6, cz + dz, cx + dx, y + h, cz + dz, "minecraft:blue_ice");
    setSingle(dim, cx + dx, y + h + 1, cz + dz, "meridian:void_lantern");
  }
  fillSafe(dim, cx - 6, y + 1, cz + 11, cx + 6, y + 2, cz + 11, "minecraft:mossy_stone_bricks");
  setSingle(dim, cx - 6, y + 3, cz + 11, "minecraft:soul_lantern");
  setSingle(dim, cx + 6, y + 3, cz + 11, "minecraft:soul_lantern");
  placeChest(dim, cx, y + 1, cz - 9, [
    ["minecraft:echo_shard", 4],
    ["minecraft:amethyst_shard", 8],
    ["minecraft:diamond", 4],
    ["minecraft:packed_ice", 16],
  ]);
  spawnSafe(dim, "meridian:frost_siphon_mage", cx - 10, y + 1, cz - 8);
  spawnSafe(dim, "meridian:frostbitten_warden", cx + 10, y + 1, cz + 8);
}

function buildVoidCitadel(dim, cx, cz, floorY) {
  const y = floorY;
  fillSafe(dim, cx - 14, y - 6, cz - 14, cx + 14, y, cz + 14, "minecraft:obsidian");
  fillSafe(dim, cx - 14, y + 1, cz - 14, cx + 14, y + 19, cz + 14, "minecraft:air");
  fillSafe(dim, cx - 10, y, cz - 10, cx + 10, y, cz + 10, "meridian:chiseled_abyssal_bricks");
  fillSafe(dim, cx - 4, y, cz - 4, cx + 4, y, cz + 4, "minecraft:crying_obsidian");
  setSingle(dim, cx, y, cz, "minecraft:amethyst_block");
  for (const [dx, dz] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) {
    fillSafe(dim, cx + dx, y + 1, cz + dz, cx + dx, y + 14, cz + dz, "minecraft:obsidian");
    setSingle(dim, cx + dx, y + 12, cz + dz, "minecraft:crying_obsidian");
    setSingle(dim, cx + dx, y + 15, cz + dz, "meridian:void_lantern");
  }
  placeChest(dim, cx, y + 1, cz - 9, [
    ["meridian:resonant_core", 1],
    ["minecraft:crying_obsidian", 8],
    ["minecraft:echo_shard", 4],
    ["minecraft:ender_pearl", 6],
  ]);
  spawnSafe(dim, "meridian:rift_arcanist_mage", cx - 10, y + 1, cz - 8);
  spawnSafe(dim, "meridian:singularity_warden", cx + 10, y + 1, cz + 8);
}

// ---------------- 3. Isolated 60x60 IRON-BLOCK Survivor Arena ----------------

export async function ensureThresholdBuilt(dim) {
  loadBuilt();
  const id = "shattered_threshold";
  const { x: cx, y, z: cz } = SURVIVOR_ARENA_CENTER;
  if (builtIds.has(id)) {
    // Upgrade legacy v2.x already-built Iron Arenas with unbreakable Sealstone outer shell + Return Pedestal!
    if (!buildingIds.has(id)) {
      buildingIds.add(id);
      try {
        await withArea(dim, cx, cz, 33, async () => {
          fillSafe(dim, cx - 31, y - 3, cz - 31, cx + 31, y - 1, cz + 31, SOVEREIGN_FRAME_ID);
          for (const dz of [-31, 31]) {
            fillSafe(dim, cx - 31, y, cz + dz, cx + 31, y + 15, cz + dz, SOVEREIGN_FRAME_ID);
          }
          for (const dx of [-31, 31]) {
            fillSafe(dim, cx + dx, y, cz - 31, cx + dx, y + 15, cz + 31, SOVEREIGN_FRAME_ID);
          }
          fillSafe(dim, cx - 31, y + 15, cz - 31, cx + 31, y + 15, cz + 31, SOVEREIGN_FRAME_ID);
          setSingle(dim, RETURN_PEDESTAL_POS.x, RETURN_PEDESTAL_POS.y, RETURN_PEDESTAL_POS.z, "minecraft:lodestone");
          setSingle(dim, RETURN_PEDESTAL_POS.x, RETURN_PEDESTAL_POS.y + 1, RETURN_PEDESTAL_POS.z, "minecraft:soul_lantern");
        });
      } catch (e) {} finally {
        buildingIds.delete(id);
      }
    }
    return;
  }
  if (buildingIds.has(id)) return;
  buildingIds.add(id);
  try {
    await withArea(dim, cx, cz, 33, async () => {
      // Unbreakable Sovereign Sealstone OUTER shell around the 60x60 Iron Arena so nobody can mine into void!
      fillSafe(dim, cx - 31, y - 3, cz - 31, cx + 31, y - 1, cz + 31, SOVEREIGN_FRAME_ID);
      for (const dz of [-31, 31]) {
        fillSafe(dim, cx - 31, y, cz + dz, cx + 31, y + 15, cz + dz, SOVEREIGN_FRAME_ID);
      }
      for (const dx of [-31, 31]) {
        fillSafe(dim, cx + dx, y, cz - 31, cx + dx, y + 15, cz + 31, SOVEREIGN_FRAME_ID);
      }
      fillSafe(dim, cx - 31, y + 15, cz - 31, cx + 31, y + 15, cz + 31, SOVEREIGN_FRAME_ID);
      // Solid 60x60 IRON BLOCK interior fortress (NO wooden planks, NO external mobs!)
      fillSafe(dim, cx - 30, y, cz - 30, cx + 30, y, cz + 30, "minecraft:iron_block");
      fillSafe(dim, cx - 30, y + 1, cz - 30, cx + 30, y + 18, cz + 30, "minecraft:air");
      // Accent ring & steel dueling circle
      fillSafe(dim, cx - 22, y, cz - 22, cx + 22, y, cz + 22, "minecraft:polished_deepslate");
      fillSafe(dim, cx - 20, y, cz - 20, cx + 20, y, cz + 20, "minecraft:iron_block");
      fillSafe(dim, cx - 2, y, cz - 2, cx + 2, y, cz + 2, "minecraft:crying_obsidian");
      // Fortified 60x60 Iron perimeter walls & iron-bar viewing gallery
      for (const dz of [-30, 30]) {
        fillSafe(dim, cx - 30, y + 1, cz + dz, cx + 30, y + 12, cz + dz, "minecraft:iron_block");
        fillSafe(dim, cx - 26, y + 4, cz + dz, cx + 26, y + 8, cz + dz, "minecraft:iron_bars");
      }
      for (const dx of [-30, 30]) {
        fillSafe(dim, cx + dx, y + 1, cz - 30, cx + dx, y + 12, cz + 30, "minecraft:iron_block");
        fillSafe(dim, cx + dx, y + 4, cz - 26, cx + dx, y + 8, cz + 26, "minecraft:iron_bars");
      }
      // Solid enclosed iron/slate ceiling so zero sky/sun ever enters!
      fillSafe(dim, cx - 30, y + 13, cz - 30, cx + 30, y + 14, cz + 30, "minecraft:iron_block");
      // Bright beacon corner towers & overhead sea-lantern ribs so combat is crystal clear!
      for (const [dx, dz] of [[-26, -26], [26, -26], [-26, 26], [26, 26], [-12, -12], [12, -12], [-12, 12], [12, 12]]) {
        fillSafe(dim, cx + dx, y + 1, cz + dz, cx + dx, y + 12, cz + dz, "minecraft:iron_block");
        const bx = cx + dx - Math.sign(dx);
        setSingle(dim, bx, y + 2, cz + dz, "minecraft:iron_block");
        setSingle(dim, bx, y + 3, cz + dz, "minecraft:soul_lantern");
        setSingle(dim, cx + dx, y + 12, cz + dz, "minecraft:sea_lantern");
      }
      for (let rx = -20; rx <= 20; rx += 10) {
        for (let rz = -20; rz <= 20; rz += 10) {
          setSingle(dim, cx + rx, y + 13, cz + rz, "minecraft:sea_lantern");
        }
      }

      // Charged Resonance Cocoon (4/4 Echo Shards!) at south arrival pad
      const cocoon = { x: cx - 5, y: y + 1, z: cz + 18 };
      setSingle(dim, cocoon.x, cocoon.y, cocoon.z, "meridian:resonance_cocoon");
      try {
        world.setDynamicProperty(`cocoon_charges_${dim.id}_${cocoon.x}_${cocoon.y}_${cocoon.z}`, 4);
      } catch (e) {}
      setSingle(dim, cx + 5, y + 1, cz + 18, "minecraft:smithing_table");
      // Glowing south-wall Lodestone Return Pedestal (returns you to your saved position even without the item!)
      setSingle(dim, RETURN_PEDESTAL_POS.x, RETURN_PEDESTAL_POS.y, RETURN_PEDESTAL_POS.z, "minecraft:lodestone");
      setSingle(dim, RETURN_PEDESTAL_POS.x, RETURN_PEDESTAL_POS.y + 1, RETURN_PEDESTAL_POS.z, "minecraft:soul_lantern");
      setSingle(dim, RETURN_PEDESTAL_POS.x - 1, RETURN_PEDESTAL_POS.y, RETURN_PEDESTAL_POS.z, SOVEREIGN_FRAME_ID);
      setSingle(dim, RETURN_PEDESTAL_POS.x + 1, RETURN_PEDESTAL_POS.y, RETURN_PEDESTAL_POS.z, SOVEREIGN_FRAME_ID);
      placeChest(dim, cx + 7, y + 1, cz + 18, [
        ["minecraft:golden_apple", 6],
        ["minecraft:shield", 1],
        ["minecraft:ender_pearl", 8],
        ["minecraft:echo_shard", 4],
      ]);

      // Wide 7x6 SEALED Blast Gate at the north wall (cz - 29) framed in unbreakable Sovereign Sealstone!
      fillSafe(dim, cx - 5, y, cz - 29, cx + 5, y + 8, cz - 29, SOVEREIGN_FRAME_ID);
      const isSealed = world.getDynamicProperty("meridian:herobrine_gate_sealed") !== false;
      fillSafe(
        dim,
        cx - 3,
        y + 1,
        cz - 29,
        cx + 3,
        y + 6,
        cz - 29,
        isSealed ? "minecraft:iron_bars" : sovereignPortalPerm("x")
      );
      setSingle(dim, cx - 4, y + 3, cz - 28, "minecraft:redstone_torch");
      setSingle(dim, cx + 4, y + 3, cz - 28, "minecraft:redstone_torch");

      if (world.getDynamicProperty("meridian:herobrine_gate_sealed") === undefined) {
        world.setDynamicProperty("meridian:herobrine_gate_sealed", true);
      }
      world.setDynamicProperty("meridian:survivor_waiting", true);
      spawnSafe(dim, "meridian:broken_survivor", cx, y + 1, cz - 4, "meridian:set_yield");
    });
    markBuilt(id);
  } finally {
    buildingIds.delete(id);
  }
}

export function unsealHerobrineGate(dim) {
  if (world.getDynamicProperty("meridian:herobrine_gate_sealed") === false) return;
  world.setDynamicProperty("meridian:herobrine_gate_sealed", false);
  try {
    const { x: cx, y, z: cz } = SURVIVOR_ARENA_CENTER;
    // Keep the outer arch unbreakable Sealstone & ignite the WIDE 7x6 Golden Sovereign Portal!
    fillSafe(dim, cx - 5, y, cz - 29, cx + 5, y + 8, cz - 29, SOVEREIGN_FRAME_ID);
    fillSafe(dim, cx - 3, y + 1, cz - 29, cx + 3, y + 6, cz - 29, "minecraft:air");
    try {
      fillSafe(dim, cx - 3, y + 1, cz - 29, cx + 3, y + 6, cz - 29, sovereignPortalPerm("x"));
    } catch (e) {}
    dim.spawnParticle("minecraft:sonic_explosion", { x: cx + 0.5, y: y + 4, z: cz - 28.5 });
    dim.playSound("mob.warden.sonic_boom", { x: cx + 0.5, y: y + 4, z: cz - 28.5 }, { volume: 1.8, pitch: 0.6 });
    dim.playSound("random.anvil_break", { x: cx + 0.5, y: y + 4, z: cz - 28.5 }, { volume: 1.5, pitch: 0.5 });
    emit(
      dim,
      "meridian:sovereign_eclipse_nova",
      { x: cx + 0.5, y: y + 4, z: cz - 28.5 },
      tintMap({ r: 1.0, g: 0.86, b: 0.42, a: 0.95, scale: 4.4, lifetime: 1.5 })
    );
    world.sendMessage("§eThe 7×6 Sealstone Gate ignites in gold! Step through to enter §4Herobrine's Sanctum§e.");
  } catch (e) {}
}

// ---------------- 4. Folded Sovereign Sanctum (delegated to sovereign_realm.js) ----------------

export async function ensureHollowThroneBuilt() {
  const sov = getSovereignRealm();
  if (sov) {
    await ensureSovereignOriginBuilt(sov);
  }
}

async function generateLandmark(dim, lm) {
  if (builtIds.has(lm.id) || buildingIds.has(lm.id)) return;
  if (lm.kind === "survivor") return ensureThresholdBuilt(dim);
  if (lm.kind === "herobrine") return ensureHollowThroneBuilt(dim);

  buildingIds.add(lm.id);
  const half = lm.kind === "village" ? 26 : 16;
  registerProtectedCenter(lm.x, lm.z);
  try {
    await ensureTerrainAround(dim, lm.x, lm.z, 2);
    await withArea(dim, lm.x, lm.z, half, async () => {
      const info = getSurfaceInfo(lm.x, lm.z);
      if (lm.kind === "village") buildEchoVillage(dim, lm.x, lm.z, info.floorY, info.ceilingY);
      else if (lm.kind === "earth") buildEarthCitadel(dim, lm.x, lm.z, info.floorY);
      else if (lm.kind === "cryo") buildCryoCitadel(dim, lm.x, lm.z, info.floorY);
      else if (lm.kind === "void") buildVoidCitadel(dim, lm.x, lm.z, info.floorY);
    });
    registerBuiltStructureBounds(lm.x, lm.z, half);
    markAreaChunksKnown(lm.x, lm.z, half);
    markBuilt(lm.id, lm.kind === "village" ? { x: lm.x, z: lm.z } : undefined);
    for (const p of dim.getPlayers({ location: { x: lm.x, y: 0, z: lm.z }, maxDistance: 72 })) {
    }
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
  const core = getCoreLandmarks().filter((l) => l.kind !== "survivor" && l.kind !== "herobrine");

  for (const player of world.getAllPlayers()) {
    try {
      if (!isInAbyss(player)) continue;
      const loc = player.location;

      const nearestV = getNearestVillageSite(loc.x, loc.z);
      const candidates = nearestV ? [...core, nearestV] : core;
      for (const lm of candidates) {
        if (builtIds.has(lm.id) || buildingIds.has(lm.id)) continue;
        const dist = Math.hypot(lm.x - loc.x, lm.z - loc.z);
        if (dist <= TRIGGER_DISTANCE + 48) {
          registerProtectedCenter(lm.x, lm.z);
        }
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
      description: "Show coordinates & distances to Abyss towns, citadels, and gate status.",
      permissionLevel: CommandPermissionLevel.GameDirectors,
      cheatsRequired: true,
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (!player || player.typeId !== "minecraft:player") {
        return { status: CustomCommandStatus.Failure, message: "Must be run by a player." };
      }
      system.run(() => {
        loadBuilt();
        const px = player.location.x;
        const pz = player.location.z;
        const anchor = getAbyssSpawnAnchor();
        player.sendMessage("§3Ancient Abyss Landmarks §8· Spawn: " + anchor.x + ", " + anchor.z);
        const nearestV = getNearestVillageSite(px, pz);
        const list = nearestV ? [...getCoreLandmarks(), nearestV] : getCoreLandmarks();
        for (const lm of list) {
          if (lm.kind === "survivor") {
            player.sendMessage(`${lm.titleColor}${lm.label}§r §8— use a Convergence Pearl to enter.`);
            continue;
          }
          if (lm.kind === "herobrine") {
            const sealed = world.getDynamicProperty("meridian:herobrine_gate_sealed") !== false;
            player.sendMessage(`${lm.titleColor}${lm.label}§r ${sealed ? "§cSealed — defeat the Broken Survivor." : "§6Beyond the golden gate."}`);
            continue;
          }
          const info = getSurfaceInfo(lm.x, lm.z);
          const dist = Math.round(Math.hypot(lm.x - px, lm.z - pz));
          const mark = builtIds.has(lm.id) ? "§a· discovered" : "§7· undiscovered";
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
