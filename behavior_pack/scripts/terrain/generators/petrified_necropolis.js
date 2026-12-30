// behavior_pack/scripts/terrain/generators/petrified_necropolis.js
// v2.1.0 — Sunken Fallen Metropolis:
// Smooth 1x1 deepslate-brick / polished-slate / chiseled-brick / mossy-stone terrain +
// broken colonnade boulevards, vault arches & hanging obsidian-chain lanterns!

export function* generatePetrifiedNecropolisFloor(dimension, chunkX, chunkZ, ctx) {
  const { hash01, fractalNoise, isProtected, buildBlendedBaseChunk, surfaceYAt, ceilingBottomAt, put } = ctx;
  const ox = chunkX * 16;
  const oz = chunkZ * 16;

  yield* buildBlendedBaseChunk(dimension, chunkX, chunkZ, "petrified_necropolis", (sx, sz) => {
    const ruin = fractalNoise(sx, sz, 20, 240, 3);
    const patch = fractalNoise(sx, sz, 14, 241, 2);
    if (ruin > 0.66) return patch < 0.48 ? "minecraft:deepslate_bricks" : "meridian:chiseled_abyssal_bricks";
    if (ruin > 0.54) return patch < 0.45 ? "minecraft:cracked_deepslate_bricks" : "minecraft:mossy_stone_bricks";
    if (patch < 0.24) return "minecraft:cobblestone";
    return "meridian:polished_slate";
  });

  // Grand Broken Colonnade Street with hanging Obsidian Chain + Void Lanterns!
  const cx = ox + 8;
  const cz = oz + 8;
  if (!isProtected(cx, cz)) {
    const r = hash01(chunkX, chunkZ, 242);
    const baseY = surfaceYAt(8, 8);
    const roof = ceilingBottomAt(cx, cz, "petrified_necropolis");

    if (r < 0.28 && roof - baseY > 12) {
      const h = Math.min(11, 6 + Math.floor(hash01(chunkX, chunkZ, 243) * 6));
      for (const [dx, dz, scale] of [[-5, -5, 0], [-5, 5, 2], [5, -5, 1], [5, 5, 0]]) {
        const px = cx + dx;
        const pz = cz + dz;
        const topY = baseY + Math.max(4, h - scale * 2);
        put(dimension, px, baseY, pz, px + 1, topY, pz + 1, "meridian:chiseled_abyssal_bricks");
        put(dimension, px - 1, topY, pz - 1, px + 2, topY + 1, pz + 2, "meridian:polished_slate");
      }
      // Broken upper beam & dangling lantern!
      put(dimSafe(dimension), cx - 4, baseY + h, cz - 5, cx + 4, baseY + h, cz - 4, "minecraft:deepslate_bricks");
      put(dimension, cx, baseY + h - 3, cz - 5, cx, baseY + h - 1, cz - 5, "meridian:obsidian_chain");
      try { dimension.getBlock({ x: cx, y: baseY + h - 4, z: cz - 5 })?.setType("meridian:void_lantern"); } catch (e) {}
      yield;
    } else if (r < 0.44) {
      // Weathered Overworld cobblestone plaza fragment with lamps
      put(dimension, cx - 3, baseY, cz - 3, cx + 3, baseY, cz + 3, "minecraft:mossy_stone_bricks");
      put(dimension, cx - 2, baseY, cz - 2, cx + 2, baseY, cz + 2, "meridian:chiseled_abyssal_bricks");
      for (const [dx, dz] of [[-3, -3], [3, 3]]) {
        put(dimension, cx + dx, baseY + 1, cz + dz, cx + dx, baseY + 3, cz + dz, "minecraft:cobblestone");
        try { dimension.getBlock({ x: cx + dx, y: baseY + 4, z: cz + dz })?.setType("minecraft:soul_lantern"); } catch (e) {}
      }
      yield;
    }
  }
}

function dimSafe(d) { return d; }
