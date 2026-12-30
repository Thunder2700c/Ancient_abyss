// behavior_pack/scripts/terrain/generators/abyssal_garden.js
// v2.1.0 — Bioluminescent Canopy Wilds:
// Smooth 1x1 moss/silt/rooted-dirt/sculk floor + giant bioluminescent Gloom Trees,
// spore mushrooms, fallen mossy logs & rich glowing undergrowth!
import { placeGiantGloomTree, placeGiantSporeMushroom, placeFallenMossyLog } from "../overworld_features.js";

export function* generateAbyssalGardenFloor(dimension, chunkX, chunkZ, ctx) {
  const { hash01, fractalNoise, isProtected, buildBlendedBaseChunk, surfaceYAt, ceilingBottomAt } = ctx;
  const ox = chunkX * 16;
  const oz = chunkZ * 16;

  // Smooth 1x1 heightmapped terrain + multi-layer Overworld-style stone strata
  yield* buildBlendedBaseChunk(dimension, chunkX, chunkZ, "abyssal_garden", (sx, sz) => {
    const patch = fractalNoise(sx, sz, 22, 40, 3);
    const n = hash01(sx, sz, 41);
    if (patch > 0.68) return "minecraft:moss_block";
    if (patch > 0.56 && n < 0.45) return "minecraft:rooted_dirt";
    if (patch < 0.28 && n < 0.55) return "minecraft:mud";
    if (patch < 0.22 && n > 0.72) return "minecraft:sculk";
    return n > 0.86 ? "meridian:fractured_slate" : "meridian:abyssal_silt";
  });

  // Rich ground flora & undergrowth (1x1 organic scatter!)
  for (let lx = 1; lx < 15; lx++) {
    for (let lz = 1; lz < 15; lz++) {
      const sx = ox + lx;
      const sz = oz + lz;
      if (isProtected(sx, sz)) continue;
      const r = hash01(sx, sz, 43);
      if (r > 0.14) continue;
      const sy = surfaceYAt(lx, lz);
      const ecology = fractalNoise(sx, sz, 36, 44, 3);
      // Ground flora with strict vanilla-valid support checks (no popping azaleas/carpets!)
      let groundId;
      try { groundId = dimension.getBlock({ x: sx, y: sy, z: sz })?.typeId; } catch (e) {}
      if (!groundId || groundId === "minecraft:water" || groundId === "minecraft:lava") continue;
      const canHoldAzalea = groundId === "minecraft:moss_block" || groundId === "minecraft:rooted_dirt" || groundId === "minecraft:mud" || groundId === "meridian:abyssal_silt";
      let flora;
      if (ecology > 0.54) {
        flora = r < 0.03 ? (canHoldAzalea ? "minecraft:flowering_azalea" : "meridian:glow_polyps")
          : (r < 0.07 ? "meridian:glow_polyps" : (groundId !== "meridian:fractured_slate" ? "minecraft:moss_carpet" : undefined));
      } else if (ecology > 0.40) {
        flora = r < 0.04 ? (canHoldAzalea ? "minecraft:azalea" : "meridian:tendril_coral") : "meridian:tendril_coral";
      } else {
        flora = r < 0.03 ? "meridian:glow_polyps" : undefined;
      }
      if (!flora) continue;
      try {
        const b = dimension.getBlock({ x: sx, y: sy + 1, z: sz });
        if (b?.isAir) b.setType(flora);
      } catch (e) {}
    }
    if (lx % 4 === 0) yield;
  }

  // Giant Bioluminescent Gloom Trees & Spore Mushrooms!
  const cx = ox + 4 + Math.floor(hash01(chunkX, chunkZ, 45) * 8);
  const cz = oz + 4 + Math.floor(hash01(chunkX, chunkZ, 46) * 8);
  if (!isProtected(cx, cz)) {
    const sy = surfaceYAt(cx - ox, cz - oz);
    let baseId;
    try { baseId = dimension.getBlock({ x: cx, y: sy, z: cz })?.typeId; } catch (e) {}
    if (baseId !== "minecraft:water" && baseId !== "minecraft:lava") {
      const roof = ceilingBottomAt(cx, cz, "abyssal_garden");
      const tr = hash01(chunkX, chunkZ, 47);
      if (tr < 0.44) {
        yield* placeGiantGloomTree(dimension, cx, sy, cz, roof, ox, oz, ctx);
      } else if (tr < 0.68) {
        yield* placeGiantSporeMushroom(dimension, cx, sy, cz, roof, ox, oz, ctx);
      }
    }
  }
  if (hash01(chunkX, chunkZ, 48) < 0.28) {
    yield* placeFallenMossyLog(dimension, ox, oz, chunkX, chunkZ, ctx);
  }
}
