// behavior_pack/scripts/terrain/overworld_features.js
// v2.1.0 — Overworld-tier Abyss terrain dressing:
// - Giant bioluminescent Gloom Trees & Spore Mushrooms
// - Frozen crystal spires, basalt hex-column clusters, ruined necropolis ribcages/arches
// - Underground Amethyst Geodes, Lush Moss Cave Pockets & Dripstone Grottoes
// - Collapsed Overworld-lore Mineshafts (rails, timber frames, chains, lanterns, chests)
// - Surface Overworld-relic micro-structures (campfires, watchtowers, bone yards, stone bridges, crystal shrines)
// Every decorative setBlock is safely guarded so missing variants never abort chunk generation.

import { ItemStack, BlockPermutation } from "@minecraft/server";

function getDripstonePerm(hanging) {
  try {
    const base = BlockPermutation.resolve("minecraft:pointed_dripstone");
    const states = base.getAllStates();
    const wanted = {};
    for (const key of Object.keys(states)) {
      if (key === "dripstone_thickness" || key.endsWith("dripstone_thickness")) wanted[key] = "tip";
      else if (key === "hanging" || key.endsWith(":hanging") || key.endsWith("hanging")) wanted[key] = hanging;
      else if (key === "vertical_direction" || key.endsWith("vertical_direction")) wanted[key] = hanging ? "down" : "up";
    }
    return BlockPermutation.resolve("minecraft:pointed_dripstone", Object.assign({}, states, wanted));
  } catch (e) {
    return undefined;
  }
}

function safeSetPerm(dim, x, y, z, perm, fallbackId) {
  try {
    const b = dim.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
    if (!b || !b.isAir) return;
    if (perm) b.setPermutation(perm);
    else if (fallbackId) b.setType(fallbackId);
  } catch (e) {}
}

function safeSet(dim, x, y, z, id) {
  try {
    const b = dim.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
    if (b) b.setType(id);
  } catch (e) {}
}

function safeSetIfAir(dim, x, y, z, id) {
  try {
    const b = dim.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
    if (b?.isAir) b.setType(id);
  } catch (e) {}
}

function safeChest(dim, x, y, z, items) {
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

// ---------------- 1. Giant Custom Trees & Flora ----------------

export function* placeGiantGloomTree(dim, cx, baseY, cz, roofY, ox, oz, ctx) {
  const { put, hash01 } = ctx;
  const maxH = Math.min(12, roofY - baseY - 5);
  if (maxH < 6) return;
  const h = 6 + Math.floor(hash01(cx, cz, 501) * Math.max(1, maxH - 5));
  const leanX = hash01(cx, cz, 502) > 0.5 ? 1 : -1;
  const leanZ = hash01(cx, cz, 503) > 0.5 ? 1 : -1;

  // Root buttresses hugging the terrain
  for (const [rx, rz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const lx = cx + rx;
    const lz = cz + rz;
    if (lx >= ox && lx <= ox + 15 && lz >= oz && lz <= oz + 15) {
      safeSet(dim, lx, baseY + 1, lz, "meridian:petrified_gloom_roots");
      if (hash01(lx, lz, 504) < 0.5) safeSet(dim, lx, baseY + 2, lz, "meridian:petrified_gloom_roots");
    }
  }

  // Slightly curving trunk
  let tx = cx;
  let tz = cz;
  for (let i = 1; i <= h; i++) {
    if (i === Math.floor(h * 0.55) && tx + leanX >= ox + 2 && tx + leanX <= ox + 13) tx += leanX;
    if (i === Math.floor(h * 0.8) && tz + leanZ >= oz + 2 && tz + leanZ <= oz + 13) tz += leanZ;
    safeSet(dim, tx, baseY + i, tz, "meridian:petrified_gloom_roots");
  }
  yield;

  // Layered glowing fungal + flowering azalea canopy!
  const canopyY = baseY + h;
  const radius = Math.min(4, 2 + Math.floor(hash01(cx, cz, 505) * 2));
  const capMat = hash01(cx, cz, 506) < 0.55 ? "minecraft:warped_wart_block" : "minecraft:azalea_leaves_flowered";
  for (let dy = -1; dy <= 2; dy++) {
    const r = dy === 2 ? Math.max(1, radius - 2) : (dy === 1 ? Math.max(1, radius - 1) : radius);
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (dx * dx + dz * dz > r * r + 1) continue;
        const px = tx + dx;
        const pz = tz + dz;
        if (px < ox + 1 || px > ox + 14 || pz < oz + 1 || pz > oz + 14) continue;
        const pick = hash01(px, pz, 507 + dy) < 0.22 ? "minecraft:moss_block" : capMat;
        safeSetIfAir(dim, px, canopyY + dy, pz, pick);
        // Hang cave_vines ONLY directly under solid blocks (never under leaves or mid-air glow_polyps!)
        if (dy === 0 && pick !== "minecraft:azalea_leaves_flowered" && dx * dx + dz * dz >= (r - 1) * (r - 1) && hash01(px, pz, 509) < 0.28) {
          const vineLen = 1 + Math.floor(hash01(px, pz, 510) * 3);
          for (let v = 1; v <= vineLen; v++) {
            try {
              const target = dim.getBlock({ x: px, y: canopyY - v, z: pz });
              if (!target?.isAir) break;
              target.setType("minecraft:cave_vines");
            } catch (e) {
              break;
            }
          }
        }
      }
    }
    yield;
  }
  // Lantern-like heart glow under the canopy center
  put(dim, tx, canopyY - 1, tz, tx, canopyY - 1, tz, "meridian:gloomstone");
}

export function* placeGiantSporeMushroom(dim, cx, baseY, cz, roofY, ox, oz, ctx) {
  const { hash01 } = ctx;
  const maxH = Math.min(8, roofY - baseY - 4);
  if (maxH < 4) return;
  const h = 4 + Math.floor(hash01(cx, cz, 520) * (maxH - 3));
  for (let i = 1; i <= h; i++) {
    safeSet(dim, cx, baseY + i, cz, "minecraft:mushroom_stem");
  }
  const cap = hash01(cx, cz, 521) < 0.5 ? "minecraft:brown_mushroom_block" : "minecraft:red_mushroom_block";
  const r = 2;
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r) continue;
      const px = cx + dx;
      const pz = cz + dz;
      if (px < ox + 1 || px > ox + 14 || pz < oz + 1 || pz > oz + 14) continue;
      safeSetIfAir(dim, px, baseY + h, pz, cap);
      if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) safeSetIfAir(dim, px, baseY + h + 1, pz, cap);
    }
  }
  safeSetIfAir(dim, cx, baseY + h - 1, cz + 1, "minecraft:cave_vines");
  yield;
}

export function* placeFallenMossyLog(dim, ox, oz, chunkX, chunkZ, ctx) {
  const { floorTopAtForBiome, hash01, isProtected } = ctx;
  const axisX = hash01(chunkX, chunkZ, 530) < 0.5;
  const sx = ox + 4 + Math.floor(hash01(chunkX, chunkZ, 531) * 5);
  const sz = oz + 4 + Math.floor(hash01(chunkX, chunkZ, 532) * 5);
  if (isProtected(sx, sz)) return;
  const len = 4 + Math.floor(hash01(chunkX, chunkZ, 533) * 3);
  for (let i = 0; i < len; i++) {
    const px = axisX ? sx + i : sx;
    const pz = axisX ? sz : sz + i;
    if (px < ox + 1 || px > ox + 14 || pz < oz + 1 || pz > oz + 14) continue;
    const fy = floorTopAtForBiome(px, pz, "abyssal_garden");
    safeSet(dim, px, fy + 1, pz, "minecraft:dark_oak_log");
    if (hash01(px, pz, 534) < 0.55) {
      safeSetIfAir(dim, px, fy + 2, pz, hash01(px, pz, 535) < 0.35 ? "meridian:glow_polyps" : "minecraft:moss_carpet");
    }
  }
  yield;
}

// ---------------- 2. Subterranean Geology (Geodes, Lush Caves, Dripstone, Mineshafts) ----------------

export function* generateAmethystGeode(dim, chunkX, chunkZ, biome, ctx) {
  const { hash01, isProtected, floorTopAtForBiome } = ctx;
  if (hash01(chunkX, chunkZ, 801) > 0.11) return;
  const ox = chunkX * 16;
  const oz = chunkZ * 16;
  const cx = ox + 8;
  const cz = oz + 8;
  if (isProtected(cx, cz)) return;
  const surf = floorTopAtForBiome(cx, cz, biome);
  if (surf < -46) return;
  const cy = Math.max(-54, surf - 13 - Math.floor(hash01(chunkX, chunkZ, 802) * 8));
  const r = 4;

  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const d = Math.hypot(dx, dy, dz);
        if (d > r + 0.35) continue;
        const px = cx + dx;
        const py = cy + dy;
        const pz = cz + dz;
        if (py < -62 || py >= surf - 3) continue;
        if (d > r - 0.85) {
          safeSet(dim, px, py, pz, "minecraft:smooth_basalt");
        } else if (d > r - 1.75) {
          safeSet(dim, px, py, pz, "minecraft:calcite");
        } else if (d > r - 2.65) {
          const isBud = hash01(px + py, pz, 803) < 0.16;
          safeSet(dim, px, py, pz, isBud ? "minecraft:budding_amethyst" : "minecraft:amethyst_block");
        } else {
          safeSet(dim, px, py, pz, "minecraft:air");
        }
      }
    }
    yield;
  }
  // Sparkling inner crystal cluster + soft glowstone heart
  safeSet(dim, cx, cy - 1, cz, "minecraft:amethyst_cluster");
  safeSet(dim, cx + 1, cy - 1, cz, "meridian:glow_polyps");
}

export function* dressLushOrDripstoneCave(dim, cx, upperY, cz, ox, oz, biome, ctx) {
  const { hash01 } = ctx;
  const roll = hash01(cx, cz, 820);

  if (roll < 0.22 && biome !== "sulfuric_caldera") {
    // Lush moss cave pocket!
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        const px = cx + dx;
        const pz = cz + dz;
        if (px < ox + 1 || px > ox + 14 || pz < oz + 1 || pz > oz + 14) continue;
        if (dx * dx + dz * dz > 10) continue;
        try {
          const f = dim.getBlock({ x: px, y: upperY - 2, z: pz });
          const a = dim.getBlock({ x: px, y: upperY - 1, z: pz });
          if (f && !f.isAir && a?.isAir) {
            f.setType("minecraft:moss_block");
            const r2 = hash01(px, pz, 821);
            if (r2 < 0.22) a.setType("minecraft:flowering_azalea");
            else if (r2 < 0.45) a.setType("minecraft:moss_carpet");
            else if (r2 < 0.56) a.setType("meridian:glow_polyps");
          }
          const c = dim.getBlock({ x: px, y: upperY + 2, z: pz });
          const h = dim.getBlock({ x: px, y: upperY + 1, z: pz });
          if (c && !c.isAir && h?.isAir && hash01(px, pz, 822) < 0.28) {
            c.setType("minecraft:moss_block");
            h.setType(hash01(px, pz, 823) < 0.22 ? "minecraft:spore_blossom" : "minecraft:cave_vines");
          }
        } catch (e) {}
      }
    }
    yield;
  } else if (roll < 0.40) {
    // Dripstone grotto with proper hanging/standing states so spikes never pop off!
    const hangPerm = getDripstonePerm(true);
    const standPerm = getDripstonePerm(false);
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        const px = cx + dx;
        const pz = cz + dz;
        if (px < ox + 1 || px > ox + 14 || pz < oz + 1 || pz > oz + 14) continue;
        if (dx * dx + dz * dz > 9) continue;
        try {
          const f = dim.getBlock({ x: px, y: upperY - 2, z: pz });
          const a = dim.getBlock({ x: px, y: upperY - 1, z: pz });
          if (f && !f.isAir && a?.isAir && hash01(px, pz, 824) < 0.4) {
            f.setType("minecraft:dripstone_block");
            if (hash01(px, pz, 825) < 0.45 && standPerm) a.setPermutation(standPerm);
          }
          const c = dim.getBlock({ x: px, y: upperY + 2, z: pz });
          const h = dim.getBlock({ x: px, y: upperY + 1, z: pz });
          if (c && !c.isAir && h?.isAir && hash01(px, pz, 826) < 0.45 && hangPerm) {
            c.setType("minecraft:dripstone_block");
            h.setPermutation(hangPerm);
          }
        } catch (e) {}
      }
    }
    yield;
  }
}

export function* generateMineshaftCorridor(dim, chunkX, chunkZ, biome, ctx) {
  const { hash01, isProtected, floorTopAtForBiome, put } = ctx;
  if (hash01(chunkX, chunkZ, 840) > 0.085) return;
  const ox = chunkX * 16;
  const oz = chunkZ * 16;
  const cx = ox + 8;
  const cz = oz + 8;
  if (isProtected(cx, cz)) return;
  const surf = floorTopAtForBiome(cx, cz, biome);
  if (surf < -44) return;
  const y = Math.max(-55, surf - 12 - Math.floor(hash01(chunkX, chunkZ, 841) * 8));
  const alongX = hash01(chunkX, chunkZ, 842) < 0.5;

  // Carve compact mine tunnel + timber supports + rails + lantern + loot chest!
  if (alongX) {
    put(dim, ox + 1, y, cz - 1, ox + 14, y + 3, cz + 1, "minecraft:air");
    put(dim, ox + 1, y - 1, cz - 1, ox + 14, y - 1, cz + 1, "minecraft:dark_oak_planks");
    for (const dx of [3, 8, 13]) {
      put(dim, ox + dx, y, cz - 1, ox + dx, y + 2, cz - 1, "minecraft:oak_fence");
      put(dim, ox + dx, y, cz + 1, ox + dx, y + 2, cz + 1, "minecraft:oak_fence");
      put(dim, ox + dx, y + 3, cz - 1, ox + dx, y + 3, cz + 1, "minecraft:dark_oak_planks");
      if (dx === 8) safeSet(dim, ox + dx, y + 2, cz, "minecraft:lantern");
    }
    for (let x = ox + 2; x <= ox + 13; x++) {
      if (hash01(x, cz, 843) < 0.72) safeSet(dim, x, y, cz, "minecraft:rail");
    }
  } else {
    put(dim, cx - 1, y, oz + 1, cx + 1, y + 3, oz + 14, "minecraft:air");
    put(dim, cx - 1, y - 1, oz + 1, cx + 1, y - 1, oz + 14, "minecraft:dark_oak_planks");
    for (const dz of [3, 8, 13]) {
      put(dim, cx - 1, y, oz + dz, cx - 1, y + 2, oz + dz, "minecraft:oak_fence");
      put(dim, cx + 1, y, oz + dz, cx + 1, y + 2, oz + dz, "minecraft:oak_fence");
      put(dim, cx - 1, y + 3, oz + dz, cx + 1, y + 3, oz + dz, "minecraft:dark_oak_planks");
      if (dz === 8) safeSet(dim, cx, y + 2, oz + dz, "minecraft:lantern");
    }
    for (let z = oz + 2; z <= oz + 13; z++) {
      if (hash01(cx, z, 843) < 0.72) safeSet(dim, cx, y, z, "minecraft:rail");
    }
  }
  yield;

  // Mineshaft explorer loot chest!
  const lootRoll = hash01(chunkX, chunkZ, 845);
  const items = [
    ["minecraft:torch", 8],
    ["minecraft:iron_ingot", 4 + Math.floor(lootRoll * 5)],
    ["minecraft:bread", 4],
    ["minecraft:rail", 8],
    ["minecraft:echo_shard", 1 + (lootRoll > 0.5 ? 1 : 0)],
  ];
  if (lootRoll > 0.72) items.push(["meridian:abyssal_slag", 1]);
  if (lootRoll > 0.90) items.push(["meridian:abyss_upgrade_smithing_template", 1]);
  // Offset chest 3 blocks away from the support fence posts (at offset 3, 8, 13) so it never overwrites a post!
  safeChest(dim, alongX ? ox + 5 : cx + 1, y, alongX ? cz + 1 : oz + 5, items);
  yield;
}

// ---------------- 3. Surface Overworld-Relic & Biome Micro-Structures ----------------

export function* generateOverworldRelics(dim, chunkX, chunkZ, biome, ctx) {
  const { hash01, isProtected, floorTopAtForBiome, ceilingBottomAt, put } = ctx;
  const ox = chunkX * 16;
  const oz = chunkZ * 16;
  const cx = ox + 8;
  const cz = oz + 8;
  if (isProtected(cx, cz)) return;

  const roll = hash01(chunkX, chunkZ, 860);
  const fy = floorTopAtForBiome(cx, cz, biome);
  const roof = ceilingBottomAt(cx, cz, biome);
  if (fy < -56 || roof - fy < 12) return;
  try {
    const centerGround = dim.getBlock({ x: cx, y: fy, z: cz });
    if (centerGround?.typeId === "minecraft:water" || centerGround?.typeId === "minecraft:lava") return;
    const above = dim.getBlock({ x: cx, y: fy + 2, z: cz });
    if (above && !above.isAir) return; // Don't overwrite a river or mini-landmark spire!
  } catch (e) {}

  // A. Ruined Overworld Campfire (settled explorers before the seal closed!)
  if (roll < 0.032) {
    put(dim, cx - 2, fy, cz - 2, cx + 2, fy, cz + 2, "minecraft:coarse_dirt");
    safeSet(dim, cx, fy + 1, cz, "minecraft:campfire");
    safeSet(dim, cx - 2, fy + 1, cz, "minecraft:spruce_log");
    safeSet(dim, cx + 2, fy + 1, cz, "minecraft:spruce_log");
    safeSet(dim, cx, fy + 1, cz - 2, "minecraft:barrel");
    safeSet(dim, cx - 1, fy + 1, cz + 2, "minecraft:lantern");
    safeChest(dim, cx + 1, fy + 1, cz + 2, [
      ["minecraft:bread", 5],
      ["minecraft:spruce_planks", 12],
      ["minecraft:torch", 10],
      ["minecraft:amethyst_shard", 3],
      ["minecraft:echo_shard", 1],
    ]);
    yield;
    return;
  }

  // B. Sunken Stone Watchtower (mossy weathered Overworld masonry!)
  if (roll >= 0.032 && roll < 0.056) {
    const h = Math.min(10, roof - fy - 4);
    put(dim, cx - 2, fy - 2, cz - 2, cx + 2, fy, cz + 2, "minecraft:mossy_cobblestone");
    put(dim, cx - 2, fy + 1, cz - 2, cx + 2, fy + h, cz + 2, "minecraft:cracked_stone_bricks");
    put(dim, cx - 1, fy + 1, cz - 1, cx + 1, fy + h - 1, cz + 1, "minecraft:air");
    // Crumbling doorway & crenellated top
    put(dim, cx, fy + 1, cz + 2, cx, fy + 2, cz + 2, "minecraft:air");
    safeSet(dim, cx - 2, fy + h + 1, cz - 2, "minecraft:cobblestone");
    safeSet(dim, cx + 2, fy + h + 1, cz - 2, "minecraft:cobblestone");
    safeSet(dim, cx - 2, fy + h + 1, cz + 2, "minecraft:cobblestone");
    safeSet(dim, cx + 2, fy + h + 1, cz + 2, "minecraft:cobblestone");
    safeSet(dim, cx, fy + h, cz, "minecraft:spruce_planks");
    safeSet(dim, cx, fy + h + 1, cz, "minecraft:lantern");
    safeChest(dim, cx, fy + 1, cz - 1, [
      ["minecraft:iron_ingot", 6],
      ["minecraft:gold_ingot", 3],
      ["minecraft:stone_bricks", 16],
      ["minecraft:echo_shard", 2],
      ["meridian:abyssal_slag", 1],
    ]);
    yield;
    return;
  }

  // C. Ancient Leviathan Ribcage / Bone Yard (dramatic Abyss storytelling!)
  if (roll >= 0.056 && roll < 0.082) {
    put(dim, cx - 3, fy, cz - 4, cx + 3, fy, cz + 4, biome === "sulfuric_caldera" ? "minecraft:blackstone" : "minecraft:sculk");
    for (const dz of [-3, 0, 3]) {
      for (const side of [-1, 1]) {
        safeSet(dim, cx + side * 3, fy + 1, cz + dz, "minecraft:bone_block");
        safeSet(dim, cx + side * 3, fy + 2, cz + dz, "minecraft:bone_block");
        safeSet(dim, cx + side * 2, fy + 3, cz + dz, "minecraft:bone_block");
        safeSet(dim, cx + side * 1, fy + 4, cz + dz, "minecraft:bone_block");
      }
      safeSet(dim, cx, fy + 5, cz + dz, "minecraft:bone_block");
    }
    safeSet(dim, cx, fy + 1, cz, "meridian:void_lantern");
    safeChest(dim, cx + 1, fy + 1, cz + 1, [
      ["minecraft:bone", 8],
      ["minecraft:echo_shard", 2],
      ["minecraft:amethyst_shard", 4],
      ["minecraft:golden_apple", 1],
    ]);
    yield;
    return;
  }

  // D. Crystal Shrine Pool (calm sealed shallow pool with prismarine rim & amethyst!)
  if (roll >= 0.082 && roll < 0.106 && biome !== "sulfuric_caldera") {
    put(dim, cx - 3, fy - 2, cz - 3, cx + 3, fy - 1, cz + 3, "minecraft:prismarine_bricks");
    // Seal perimeter walls at water level so water can never spill sideways on slopes!
    put(dim, cx - 3, fy, cz - 3, cx + 3, fy, cz - 3, "minecraft:prismarine_bricks");
    put(dim, cx - 3, fy, cz + 3, cx + 3, fy, cz + 3, "minecraft:prismarine_bricks");
    put(dim, cx - 3, fy, cz - 3, cx - 3, fy, cz + 3, "minecraft:prismarine_bricks");
    put(dim, cx + 3, fy, cz - 3, cx + 3, fy, cz + 3, "minecraft:prismarine_bricks");
    put(dim, cx - 2, fy, cz - 2, cx + 2, fy, cz + 2, "minecraft:water");
    for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
      put(dim, cx + dx, fy + 1, cz + dz, cx + dx, fy + 3, cz + dz, "minecraft:calcite");
      safeSet(dim, cx + dx, fy + 4, cz + dz, "minecraft:amethyst_block");
    }
    safeSet(dim, cx, fy, cz, "minecraft:prismarine_bricks");
    safeSet(dim, cx, fy + 1, cz, "meridian:void_lantern");
    yield;
    return;
  }

  // E. Collapsed Overworld Outpost (timber + cobble shelter with weathered loot)
  if (roll >= 0.106 && roll < 0.128) {
    put(dim, cx - 2, fy, cz - 2, cx + 2, fy, cz + 2, "minecraft:cobblestone");
    put(dim, cx - 2, fy + 1, cz - 2, cx + 2, fy + 3, cz + 2, "minecraft:spruce_planks");
    put(dim, cx - 1, fy + 1, cz - 1, cx + 1, fy + 3, cz + 1, "minecraft:air");
    put(dim, cx, fy + 1, cz + 2, cx, fy + 2, cz + 2, "minecraft:air");
    put(dim, cx - 2, fy + 4, cz - 2, cx + 2, fy + 4, cz + 2, "minecraft:dark_oak_planks");
    safeSet(dim, cx, fy + 3, cz, "minecraft:lantern");
    safeChest(dim, cx - 1, fy + 1, cz - 1, [
      ["minecraft:bread", 6],
      ["minecraft:torch", 16],
      ["minecraft:iron_pickaxe", 1],
      ["minecraft:echo_shard", 1],
      ["meridian:gloom_door", 1],
    ]);
    yield;
    return;
  }

  // F. Giant Sculpted Valley Arch (weathered stone or basalt landmark visible across the fog!)
  if (roll > 0.945 && roof - fy >= 15) {
    const mat = biome === "sulfuric_caldera" ? "meridian:sulfuric_basalt"
      : biome === "shattered_shelf" ? "minecraft:packed_ice"
      : biome === "petrified_necropolis" ? "meridian:chiseled_abyssal_bricks"
      : "meridian:fractured_slate";
    for (let i = -4; i <= 4; i++) {
      const archY = fy + Math.round(9 - (i * i) * 0.42);
      safeSet(dim, cx + i, archY, cz, mat);
      safeSet(dim, cx + i, archY + 1, cz, mat);
      if (Math.abs(i) >= 3) {
        put(dim, cx + i, fy, cz, cx + i, archY, cz, mat);
      }
    }
    safeSet(dim, cx, fy + 8, cz, "meridian:void_lantern");
    yield;
  }
}
