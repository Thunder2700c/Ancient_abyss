// behavior_pack/scripts/terrain/generators/shattered_shelf.js
// v2.1.0 — Frozen Glacial Highlands:
// Smooth 1x1 slate/calcite/snow/packed-ice contours + tapered glacial spires,
// amethyst crystal outcrops & frosted dead-spruce trees!

export function* generateShatteredShelfFloor(dimension, chunkX, chunkZ, ctx) {
  const { hash01, fractalNoise, ridgeNoise, isProtected, buildBlendedBaseChunk, surfaceYAt, ceilingBottomAt, put } = ctx;
  const ox = chunkX * 16;
  const oz = chunkZ * 16;

  yield* buildBlendedBaseChunk(dimension, chunkX, chunkZ, "shattered_shelf", (sx, sz) => {
    const frost = fractalNoise(sx, sz, 28, 220, 3);
    const n = hash01(sx, sz, 221);
    if (frost > 0.67) return n < 0.45 ? "minecraft:blue_ice" : "minecraft:packed_ice";
    if (frost > 0.56) return n < 0.5 ? "minecraft:snow" : "minecraft:calcite";
    if (n > 0.68) return "meridian:polished_slate";
    if (n < 0.16) return "minecraft:tuff";
    return "meridian:fractured_slate";
  });

  // Tapered Glacial Spires & Amethyst Crystal Outcrops!
  const cx = ox + 4 + Math.floor(hash01(chunkX, chunkZ, 222) * 8);
  const cz = oz + 4 + Math.floor(hash01(chunkX, chunkZ, 223) * 8);
  if (!isProtected(cx, cz)) {
    const sy = surfaceYAt(cx - ox, cz - oz);
    const roof = ceilingBottomAt(cx, cz, "shattered_shelf");
    const r = hash01(chunkX, chunkZ, 224);
    const ridge = ridgeNoise(cx, cz, 34, 225);

    if (r < 0.40 && roof - sy > 12) {
      // Sculpted glacial ice spire
      const h = Math.min(13, 6 + Math.floor(hash01(chunkX, chunkZ, 226) * 8));
      put(dimension, cx - 1, sy, cz - 1, cx + 1, sy + 2, cz + 1, "minecraft:packed_ice");
      put(dimension, cx, sy + 3, cz, cx, sy + h, cz, "minecraft:blue_ice");
      put(dimension, cx + 1, sy + 3, cz, cx + 1, sy + Math.floor(h * 0.6), cz, "minecraft:packed_ice");
      put(dimension, cx, sy + h + 1, cz, cx, sy + h + 1, cz, "meridian:glow_polyps");
      yield;
    } else if (r < 0.62 && ridge > 0.35) {
      // Crystalline amethyst outcrop
      put(dimension, cx - 1, sy, cz - 1, cx + 1, sy + 1, cz + 1, "minecraft:calcite");
      put(dimension, cx, sy + 1, cz, cx, sy + 4, cz, "minecraft:amethyst_block");
      try { dimension.getBlock({ x: cx, y: sy + 5, z: cz })?.setType("minecraft:amethyst_cluster"); } catch (e) {}
      try { dimension.getBlock({ x: cx + 1, y: sy + 2, z: cz })?.setType("minecraft:amethyst_cluster"); } catch (e) {}
      yield;
    } else if (r < 0.80 && roof - sy > 10) {
      // Frosted dead spruce tree with snow/ice glint
      const h = 5 + Math.floor(hash01(chunkX, chunkZ, 227) * 4);
      put(dimension, cx, sy + 1, cz, cx, sy + h, cz, "minecraft:stripped_spruce_log");
      put(dimension, cx - 1, sy + h - 2, cz, cx + 1, sy + h - 2, cz, "minecraft:spruce_leaves");
      put(dimension, cx, sy + h - 2, cz - 1, cx, sy + h - 2, cz + 1, "minecraft:spruce_leaves");
      try { dimension.getBlock({ x: cx, y: sy + h + 1, z: cz })?.setType("minecraft:snow"); } catch (e) {}
      yield;
    }
  }
}
