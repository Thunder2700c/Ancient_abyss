// behavior_pack/scripts/terrain/biome_selector.js
// v2.1.0 — Domain-warped Voronoi biome selector with smooth distance-based blending.
// Eliminates harsh sheer cliff seams between adjacent Abyss biome regions!

export const BIOME_IDS = [
  "abyssal_garden",
  "shattered_shelf",
  "sulfuric_caldera",
  "petrified_necropolis",
];

const REGION_SIZE = 384;

function warpCoord(x, z) {
  // Purely continuous multi-frequency sinusoidal domain warp — zero discrete grid seams!
  const wx = Math.sin(z * 0.011) * 34 + Math.cos((x + z) * 0.0055) * 26 + Math.sin(x * 0.019 - z * 0.013) * 14;
  const wz = Math.cos(x * 0.011) * 34 + Math.sin((x - z) * 0.0055) * 26 + Math.cos(z * 0.017 + x * 0.014) * 14;
  return [x + wx, z + wz];
}

function getNearbySites(x, z, hash01) {
  const [wx, wz] = warpCoord(x, z);
  const cellX = Math.floor(wx / REGION_SIZE);
  const cellZ = Math.floor(wz / REGION_SIZE);
  const sites = [];

  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const gx = cellX + dx;
      const gz = cellZ + dz;
      const siteX = (gx + 0.5 + (hash01(gx, gz, 202) - 0.5) * 0.68) * REGION_SIZE;
      const siteZ = (gz + 0.5 + (hash01(gx, gz, 203) - 0.5) * 0.68) * REGION_SIZE;
      const dist = Math.hypot(wx - siteX, wz - siteZ);
      const index = Math.min(3, Math.floor(hash01(gx, gz, 204) * 4));
      sites.push({ biome: BIOME_IDS[index], dist });
    }
  }
  sites.sort((a, b) => a.dist - b.dist);
  return sites;
}

export function biomeForChunk(chunkX, chunkZ, hash01) {
  const x = chunkX * 16 + 8;
  const z = chunkZ * 16 + 8;
  const sites = getNearbySites(x, z, hash01);
  return sites[0].biome;
}

// Smooth inverse-distance falloff weights across nearby Voronoi cells for seamless height & surface blending.
export function sampleBiomeBlend(x, z, hash01) {
  const sites = getNearbySites(x, z, hash01);
  const d0 = sites[0].dist;
  const primary = sites[0].biome;
  const blendWidth = 68;

  const weights = {
    abyssal_garden: 0,
    shattered_shelf: 0,
    sulfuric_caldera: 0,
    petrified_necropolis: 0,
  };

  let sum = 0;
  for (let i = 0; i < Math.min(4, sites.length); i++) {
    const gap = sites[i].dist - d0;
    if (gap > blendWidth) continue;
    const t = 1 - gap / blendWidth;
    const w = t * t * (3 - 2 * t); // smoothstep
    weights[sites[i].biome] += w;
    sum += w;
  }

  if (sum <= 0.0001) {
    weights[primary] = 1;
  } else {
    for (const id of BIOME_IDS) weights[id] /= sum;
  }
  return { primary, weights };
}
