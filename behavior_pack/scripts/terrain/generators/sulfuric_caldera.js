// behavior_pack/scripts/terrain/generators/sulfuric_caldera.js
// v2.1.0 — Volcanic Basalt Wastes:
// Smooth 1x1 sulfuric basalt / blackstone / magma fissure terrain +
// Giant's Causeway stepped basalt columns, obsidian boulders & glowing vents!

export function* generateSulfuricCalderaFloor(dimension, chunkX, chunkZ, ctx) {
  const { hash01, fractalNoise, ridgeNoise, isProtected, buildBlendedBaseChunk, surfaceYAt, put } = ctx;
  const ox = chunkX * 16;
  const oz = chunkZ * 16;

  yield* buildBlendedBaseChunk(dimension, chunkX, chunkZ, "sulfuric_caldera", (sx, sz) => {
    const heat = fractalNoise(sx, sz, 24, 230, 3);
    const fissure = ridgeNoise(sx, sz, 32, 231);
    const patch = fractalNoise(sx, sz, 16, 232, 2);
    if (fissure > 0.88 && heat > 0.45) return patch < 0.35 ? "meridian:gloomstone" : "minecraft:magma";
    if (heat > 0.68) return "minecraft:blackstone";
    if (patch < 0.26) return "minecraft:basalt";
    if (patch > 0.78) return "minecraft:obsidian";
    return "meridian:sulfuric_basalt";
  });

  // Stepped Hex-Column Basalt Clusters (Giant's Causeway silhouette!)
  if (hash01(chunkX, chunkZ, 233) < 0.48) {
    const cx = ox + 4 + Math.floor(hash01(chunkX, chunkZ, 234) * 8);
    const cz = oz + 4 + Math.floor(hash01(chunkX, chunkZ, 235) * 8);
    if (!isProtected(cx, cz)) {
      const sy = surfaceYAt(cx - ox, cz - oz);
      for (const [dx, dz, hAdd] of [[0, 0, 7], [1, 0, 5], [-1, 0, 4], [0, 1, 6], [0, -1, 3], [1, 1, 2]]) {
        const px = cx + dx;
        const pz = cz + dz;
        if (px < ox + 1 || px > ox + 14 || pz < oz + 1 || pz > oz + 14) continue;
        const h = hAdd + Math.floor(hash01(px, pz, 236) * 3);
        put(dimension, px, sy, pz, px, sy + h, pz, (dx + dz) % 2 === 0 ? "minecraft:polished_basalt" : "meridian:sulfuric_basalt");
        if (dx === 0 && dz === 0 && hash01(px, pz, 237) < 0.55) {
          put(dimension, px, sy + h + 1, pz, px, sy + h + 1, pz, "meridian:gloomstone");
        }
      }
      yield;
    }
  }

  // Surface obsidian boulders & raw Abyssal Silt ore outcrops!
  for (let i = 0; i < 3; i++) {
    const bx = ox + 2 + Math.floor(hash01(chunkX, chunkZ, 238 + i) * 12);
    const bz = oz + 2 + Math.floor(hash01(chunkX, chunkZ, 241 + i) * 12);
    if (isProtected(bx, bz)) continue;
    const sy = surfaceYAt(bx - ox, bz - oz);
    if (hash01(bx, bz, 244 + i) < 0.35) {
      put(dimension, bx, sy, bz, bx + 1, sy + 2, bz, "meridian:raw_abyssal_silt_ore");
    } else if (hash01(bx, bz, 247 + i) < 0.45) {
      put(dimension, bx, sy, bz, bx, sy + 2, bz, "minecraft:obsidian");
    }
  }
  yield;
}
