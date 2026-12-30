// behavior_pack/scripts/terrain/biome_selector.js
// v2.5.0 — Overworld-style calculated multi-noise climate & tectonic field selector.
//
// Five continuous deterministic fields (all seeded from hash01, zero chunk seams):
//   - temperature (T ∈ [0,1])     : Cold → Temperate → Hot climate belt
//   - humidity (H ∈ [0,1])        : Dry → Humid moisture belt
//   - continentalness (C ∈ [0,1]) : Deep hadal basin → rolling plains → highland plateau
//   - erosion (E ∈ [0,1])         : Rugged low-erosion peaks → broad flat meadows
//   - weirdness (W ∈ [-1,1])      : Drives Peaks & Valleys (PV) and valley-locked rivers!
//
// Climate matrix guarantees Shattered Shelf (Cold) and Sulfuric Caldera (Hot+Dry)
// NEVER border directly — they are always buffered by Abyssal Garden or Petrified Necropolis!

export const BIOME_IDS = [
  "abyssal_garden",
  "shattered_shelf",
  "sulfuric_caldera",
  "petrified_necropolis",
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function smoothstep(edge0, edge1, x) {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function valueNoise(x, z, scale, salt, hash01) {
  const sx = x / scale;
  const sz = z / scale;
  const gx = Math.floor(sx);
  const gz = Math.floor(sz);
  const tx = fade(sx - gx);
  const tz = fade(sz - gz);
  const a = hash01(gx, gz, salt);
  const b = hash01(gx + 1, gz, salt);
  const c = hash01(gx, gz + 1, salt);
  const d = hash01(gx + 1, gz + 1, salt);
  const north = a + (b - a) * tx;
  const south = c + (d - c) * tx;
  return north + (south - north) * tz;
}

function fbm(x, z, baseScale, salt, octaves, hash01) {
  let total = 0;
  let amp = 1;
  let ampSum = 0;
  for (let i = 0; i < octaves; i++) {
    total += valueNoise(x, z, baseScale / (2 ** i), salt + i * 101, hash01) * amp;
    ampSum += amp;
    amp *= 0.5;
  }
  return total / ampSum;
}

// Stretch bell-shaped fBM (~std 0.14) smoothly onto [0,1] without hard clipping spikes.
function spread01(raw, gain = 2.65) {
  const centered = (raw - 0.5) * gain;
  return 0.5 + 0.5 * Math.tanh(centered * 1.15);
}

// Smooth multi-frequency domain warp so climate zones & rivers curve organically.
function warpCoords(x, z, hash01) {
  const wx = (fbm(x, z, 280, 1201, 2, hash01) - 0.5) * 92
    + Math.sin(z * 0.0085) * 20;
  const wz = (fbm(x + 113, z - 71, 280, 1207, 2, hash01) - 0.5) * 92
    + Math.cos(x * 0.0085) * 20;
  return [x + wx, z + wz];
}

// Pure deterministic world field sampler shared by heightmaps, rivers, fog, and biome blending.
export function sampleWorldFields(x, z, hash01) {
  const [wx, wz] = warpCoords(x, z, hash01);

  // Climate axes (Overworld-proportioned macro belts so players explore coherent regions)
  const tempRaw = fbm(wx, wz, 460, 1301, 4, hash01);
  const humidRaw = fbm(wx - 211, wz + 149, 440, 1401, 4, hash01);

  // Tectonic height axes
  const contRaw = fbm(wx + 73, wz - 137, 380, 1501, 4, hash01);
  const erosionRaw = fbm(wx - 97, wz - 53, 340, 1601, 3, hash01);

  // Domain-warped ridge/valley axis: zero-crossing W = 0 carves continuous winding rivers!
  const rwX = (fbm(x, z, 150, 1701, 2, hash01) - 0.5) * 58;
  const rwZ = (fbm(x + 41, z - 29, 150, 1709, 2, hash01) - 0.5) * 58;
  const weird01 = spread01(fbm(x + rwX, z + rwZ, 300, 1801, 3, hash01), 2.75);
  const weirdness = weird01 * 2 - 1; // [-1, 1]

  // Standard Overworld Peaks & Valleys transform: W=0 -> -1 (valley), |W|=2/3 -> +1 (peak)
  const pv = clamp(1 - Math.abs(3 * Math.abs(weirdness) - 2), -1, 1);

  return {
    temperature: clamp(spread01(tempRaw, 3.25), 0, 1),
    humidity: clamp(spread01(humidRaw, 3.25), 0, 1),
    continentalness: clamp(spread01(contRaw, 2.75), 0, 1),
    erosion: clamp(spread01(erosionRaw, 2.55), 0, 1),
    weirdness,
    pv,
  };
}

// Partition-of-unity climate blend (balanced ~25% each across seeds):
//   - Cold (T < 0.35)               -> shattered_shelf
//   - Temperate Wet (H >= 0.52)     -> abyssal_garden
//   - Temperate Dry (H < 0.52)      -> petrified_necropolis
//   - Hot Humid (T > 0.61, H >= .78)-> abyssal_garden (steaming bioluminescent wilds)
//   - Hot Dry/Normal (T > 0.61)     -> sulfuric_caldera
// Guarantee: wShelf > 0 only when T < 0.40; wCaldera > 0 only when T > 0.56.
// Therefore shattered_shelf and sulfuric_caldera NEVER touch anywhere in the dimension!
function weightsFromClimate(T, H) {
  const wShelf = smoothstep(0.40, 0.30, T);
  const wHot = smoothstep(0.56, 0.66, T);
  const wMid = clamp(1 - wShelf - wHot, 0, 1);

  const wetMid = smoothstep(0.44, 0.60, H);
  const wetHot = smoothstep(0.72, 0.84, H);

  const weights = {
    shattered_shelf: wShelf,
    abyssal_garden: wMid * wetMid + wHot * wetHot,
    petrified_necropolis: wMid * (1 - wetMid),
    sulfuric_caldera: wHot * (1 - wetHot),
  };

  let primary = BIOME_IDS[0];
  let best = -1;
  for (const id of BIOME_IDS) {
    if (weights[id] > best) {
      best = weights[id];
      primary = id;
    }
  }
  return { primary, weights };
}

export function sampleWorldClimate(x, z, hash01) {
  const fields = sampleWorldFields(x, z, hash01);
  const { primary, weights } = weightsFromClimate(fields.temperature, fields.humidity);
  return { fields, primary, weights };
}

export function sampleBiomeBlend(x, z, hash01) {
  const fields = sampleWorldFields(x, z, hash01);
  return weightsFromClimate(fields.temperature, fields.humidity);
}

export function biomeForChunk(chunkX, chunkZ, hash01) {
  const x = chunkX * 16 + 8;
  const z = chunkZ * 16 + 8;
  return sampleBiomeBlend(x, z, hash01).primary;
}
