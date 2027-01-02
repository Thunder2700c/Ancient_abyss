// The Ancient Abyss — v2.5.0 Calculated Overworld-style world generation.
//
// IMPORTANT ENGINE LIMITATION:
// A Bedrock custom dimension currently has a void generator and one default biome.
// This module creates deterministic, player-proximal 1x1 terrain using multi-noise
// climate & tectonic splines (Temperature, Humidity, Continentalness, Erosion,
// Peaks & Valleys / Weirdness), smooth biome blending, giant custom trees,
// lush/dripstone caves, amethyst geodes, collapsed mineshafts, Overworld-relic
// micro-structures, and valley-locked sealed stone-basin rivers.

import { world, system, BlockVolume, BlockPermutation, ItemStack } from "@minecraft/server";
import { getAbyss, isInAbyss } from "./dimension.js";
import { sanctuarySteps } from "./sanctuary.js";
import { biomeForChunk, sampleBiomeBlend, sampleWorldClimate, sampleWorldFields } from "./terrain/biome_selector.js";
import { generateAbyssalGardenFloor } from "./terrain/generators/abyssal_garden.js";
import { generateShatteredShelfFloor } from "./terrain/generators/shattered_shelf.js";
import { generateSulfuricCalderaFloor } from "./terrain/generators/sulfuric_caldera.js";
import { generatePetrifiedNecropolisFloor } from "./terrain/generators/petrified_necropolis.js";
import {
  generateAmethystGeode,
  dressLushOrDripstoneCave,
  generateMineshaftCorridor,
  generateOverworldRelics,
} from "./terrain/overworld_features.js";

const WORLD_MIN_Y = -64;
const WORLD_MAX_Y = 319;
const HADAL_MIN_Y = -63;
const HADAL_MAX_Y = 24;
const CAVE_MIN_Y = -59;
const CAVE_SURFACE_MARGIN = 5;
const CEILING_MIN_CLEARANCE = 22;
const CEILING_MAX_CLEARANCE = 32;
const CEILING_ROOF_Y = 58;
const PROTECT_RADIUS = 36;
const PROTECTED_PROPERTY = "meridian:protected_centers";
const RIVER_WATER_LEVEL_OFFSET = -2;
const RIVER_CHANNEL_THRESHOLD = 0.042;
const WORLD_SEED_PROP = "meridian:world_seed_hash";

const TILE_SIZE = 2;
const TILES_PER_CHUNK = 16 / TILE_SIZE;
const SCAN_RADIUS_CHUNKS = 1;
const SCAN_INTERVAL_TICKS = 10;
const MAX_PENDING_CHUNKS = 64;
const MAX_CONCURRENT_CHUNK_WORKERS = 2;
const PREFETCH_MIN_DISTANCE = 16;
const PREFETCH_MAX_DISTANCE = 32;
const MAX_KNOWN_CHUNKS = 2048;
const MAX_FAILURES_BEFORE_BACKOFF = 5;
const LEGACY_MARKER = "minecraft:bedrock";
const V2_MARKER = "minecraft:barrier";
const LEGACY_MARKER_OFFSET = { x: 0, y: -64, z: 0 };
const V2_MARKER_OFFSET = { x: 15, y: -64, z: 15 };

const BLOCK_FALLBACKS = {};

const protectedCenters = [];
const builtStructureBounds = [];
const knownChunks = new Set();
const pending = new Map();
const queue = [];
const failures = new Map();
const retryAt = new Map();
let protectedLoaded = false;
let queueWorkersRunning = 0;
let tickingAreaCounter = 0;
let worldSeed = 0;
let worldSeedLoaded = false;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function mixSeed(value) {
  const text = String(value ?? "0");
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function loadWorldSeed() {
  if (worldSeedLoaded) return;
  worldSeedLoaded = true;
  try {
    if (world.seed !== undefined && world.seed !== null) {
      worldSeed = mixSeed(world.seed);
      return;
    }
  } catch (error) {
    // Bedrock Script API does not always expose world.seed; fall through to persistent per-world hash.
  }
  try {
    const saved = world.getDynamicProperty(WORLD_SEED_PROP);
    if (typeof saved === "number" && Number.isFinite(saved)) {
      worldSeed = saved >>> 0;
      return;
    }
    const generated = (((Math.random() * 0x100000000) >>> 0) ^ (Date.now() >>> 0)) >>> 0;
    worldSeed = generated === 0 ? 0x51a7beef : generated;
    world.setDynamicProperty(WORLD_SEED_PROP, worldSeed);
  } catch (error) {
    worldSeed = 0x51a7beef;
    console.warn("[meridian] Could not persist world seed hash; using deterministic fallback: " + error);
  }
}

function hash01(x, z, salt = 0) {
  let value = Math.imul((Math.floor(x) | 0) ^ worldSeed, 374761393);
  value = Math.imul(value + Math.imul((Math.floor(z) | 0) ^ salt, 668265263), 1274126177);
  value ^= value >>> 15;
  value = Math.imul(value, 2246822519);
  value ^= value >>> 13;
  return (value >>> 0) / 4294967296;
}

// Shared region lookup for atmosphere and other biome-aware systems.
export function getTerrainBiomeAt(x, z) {
  if (!worldSeedLoaded) loadWorldSeed();
  return biomeForChunk(Math.floor(x / 16), Math.floor(z / 16), hash01);
}

export function getWorldSeedHash() {
  if (!worldSeedLoaded) loadWorldSeed();
  return worldSeed;
}

// Deterministic per-seed Abyss height, ceiling & climate lookup for structures and grounded spawn.
export function getSurfaceInfo(x, z) {
  if (!worldSeedLoaded) loadWorldSeed();
  const { fields, primary, weights } = sampleWorldClimate(x, z, hash01);
  const floorY = computeCalculatedHeight(x, z, fields, weights);
  const ceilingY = ceilingBottomAt(x, z, primary);
  return { biome: primary, floorY, ceilingY, climate: fields };
}

// Deterministic per-seed offset so each new world spawns at a fresh Abyss location.
export function getAbyssSpawnPoint(origin) {
  if (!worldSeedLoaded) loadWorldSeed();
  const baseX = Math.floor(origin.x / 16);
  const baseZ = Math.floor(origin.z / 16);
  const offsetX = Math.floor((hash01(0, 0, 901) - 0.5) * 160);
  const offsetZ = Math.floor((hash01(0, 0, 902) - 0.5) * 160);
  const x = baseX + offsetX;
  const z = baseZ + offsetZ;
  const info = getSurfaceInfo(x, z);
  return { x, y: info.floorY + 1, z, biome: info.biome, ceilingY: info.ceilingY };
}

function fade(value) {
  return value * value * value * (value * (value * 6 - 15) + 10);
}

function valueNoise(x, z, scale, salt) {
  const gx = Math.floor(x / scale);
  const gz = Math.floor(z / scale);
  const tx = fade(x / scale - gx);
  const tz = fade(z / scale - gz);
  const a = hash01(gx, gz, salt);
  const b = hash01(gx + 1, gz, salt);
  const c = hash01(gx, gz + 1, salt);
  const d = hash01(gx + 1, gz + 1, salt);
  const north = a + (b - a) * tx;
  const south = c + (d - c) * tx;
  return north + (south - north) * tz;
}

function fractalNoise(x, z, baseScale, salt, octaves = 4) {
  let total = 0;
  let amplitude = 1;
  let amplitudeSum = 0;
  for (let octave = 0; octave < octaves; octave++) {
    total += valueNoise(x, z, baseScale / (2 ** octave), salt + octave * 101) * amplitude;
    amplitudeSum += amplitude;
    amplitude *= 0.5;
  }
  return total / amplitudeSum;
}

function ridgeNoise(x, z, scale, salt) {
  const value = fractalNoise(x, z, scale, salt, 3);
  return 1 - Math.abs(value * 2 - 1);
}

// Piecewise-linear Overworld-style spline evaluator.
function evalSpline(t, points) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (t <= x1) {
      const [x0, y0] = points[i - 1];
      const u = (t - x0) / Math.max(0.0001, x1 - x0);
      const s = u * u * (3 - 2 * u); // smooth cubic transition between spline knots
      return y0 + (y1 - y0) * s;
    }
  }
  return points[points.length - 1][1];
}

// Continentalness spline: deep hadal basins -> broad rolling plains -> elevated plateaus.
const CONTINENTAL_SPLINE = [
  [0.00, -48],
  [0.24, -40],
  [0.44, -31],
  [0.64, -24],
  [0.82, -16],
  [1.00, -10],
];

// Erosion flattens relief into wide buildable valleys/plains when high, dramatic ridges when low.
const EROSION_AMP_SPLINE = [
  [0.00, 1.05],
  [0.30, 0.80],
  [0.58, 0.45],
  [0.82, 0.24],
  [1.00, 0.16],
];

const BIOME_HEIGHT_BIAS = {
  abyssal_garden: 0.5,
  shattered_shelf: 5.0,
  sulfuric_caldera: -4.5,
  petrified_necropolis: 1.5,
};

function floorTopAt(x, z) {
  const { fields, weights } = sampleWorldClimate(x, z, hash01);
  return computeCalculatedHeight(x, z, fields, weights);
}

function computeCalculatedHeight(x, z, fields, weights) {
  const base = evalSpline(fields.continentalness, CONTINENTAL_SPLINE);
  const reliefAmp = evalSpline(fields.erosion, EROSION_AMP_SPLINE);
  const detail = (fractalNoise(x, z, 28, 13, 3) - 0.5) * 4.5;
  const micro = (fractalNoise(x, z, 64, 14, 2) - 0.5) * 7.0 * reliefAmp;

  // Peaks & Valleys: carves gentle river basins at pv < 0, raises hills/ridges at pv > 0.
  const pvShape = fields.pv < 0
    ? fields.pv * 8.0 * (0.45 + 0.55 * reliefAmp)
    : fields.pv * 13.0 * reliefAmp;

  // Blend subtle biome elevation offsets seamlessly using the climate partition of unity.
  let biomeBias = 0;
  for (const b of ["abyssal_garden", "shattered_shelf", "sulfuric_caldera", "petrified_necropolis"]) {
    biomeBias += (BIOME_HEIGHT_BIAS[b] ?? 0) * weights[b];
  }

  // Caldera bowls settle subtly in hot, eroded basins; glacial ridges crisp up in low erosion.
  const calderaDip = weights.sulfuric_caldera > 0.1
    ? -Math.max(0, fractalNoise(x, z, 112, 214, 3) - 0.62) * 18 * weights.sulfuric_caldera
    : 0;
  const shelfRidge = weights.shattered_shelf > 0.1
    ? (ridgeNoise(x, z, 86, 213) - 0.48) * 9 * reliefAmp * weights.shattered_shelf
    : 0;

  // Necropolis gently levels local micro-noise for grand buildable ruined boulevards.
  const flatScale = 1 - weights.petrified_necropolis * 0.42;

  const height = base + biomeBias + pvShape + (micro + detail) * flatScale + calderaDip + shelfRidge;
  return Math.floor(clamp(height, -58, 16));
}

function floorTopAtBlended(x, z) {
  const { fields, weights } = sampleWorldClimate(x, z, hash01);
  return computeCalculatedHeight(x, z, fields, weights);
}

function floorTopAtForBiome(x, z) {
  return floorTopAtBlended(x, z);
}

function ceilingBottomAt(x, z, biome) {
  // Vaulted Nether-like cavern roofline with 22–32 block vertical clearance (zero sky leaks).
  const broad = fractalNoise(x, z, 176, 31, 4);
  const detail = fractalNoise(x, z, 58, 32, 3);
  const blend = clamp(broad * 0.65 + detail * 0.35, 0, 0.999999);
  const clearance = CEILING_MIN_CLEARANCE
    + Math.floor(blend * (CEILING_MAX_CLEARANCE - CEILING_MIN_CLEARANCE + 1));
  return floorTopAtBlended(x, z) + clearance;
}

function block(id) {
  return BLOCK_FALLBACKS[id] ?? id;
}

function loadProtected() {
  if (protectedLoaded) return;
  protectedLoaded = true;
  const raw = world.getDynamicProperty(PROTECTED_PROPERTY);
  if (typeof raw !== "string") return;
  try {
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries)) return;
    for (const entry of entries) {
      if (Number.isFinite(entry?.x) && Number.isFinite(entry?.z)) {
        protectedCenters.push({ x: Math.floor(entry.x), z: Math.floor(entry.z) });
      }
    }
  } catch (error) {
    console.warn("[meridian] Protected-center registry was unreadable: " + error);
  }
}

export function registerProtectedCenter(x, z) {
  loadProtected();
  const center = { x: Math.floor(x), z: Math.floor(z) };
  if (protectedCenters.some((entry) => entry.x === center.x && entry.z === center.z)) return;
  protectedCenters.push(center);
  try {
    const raw = JSON.stringify(protectedCenters);
    if (raw.length <= 28000) world.setDynamicProperty(PROTECTED_PROPERTY, raw);
  } catch (error) {
    console.warn("[meridian] Could not save a protected terrain center: " + error);
  }
}

function isProtected(x, z) {
  loadProtected();
  const radiusSquared = PROTECT_RADIUS * PROTECT_RADIUS;
  return protectedCenters.some((center) => {
    const dx = center.x - x;
    const dz = center.z - z;
    return dx * dx + dz * dz < radiusSquared;
  });
}

export function registerBuiltStructureBounds(cx, cz, half) {
  const bx = Math.floor(cx);
  const bz = Math.floor(cz);
  const bh = Math.max(1, Math.floor(half));
  if (builtStructureBounds.some((b) => b.x === bx && b.z === bz)) return;
  builtStructureBounds.push({ x: bx, z: bz, half: bh });
}

export function markAreaChunksKnown(cx, cz, half) {
  const minCx = Math.floor((cx - half) / 16);
  const maxCx = Math.floor((cx + half) / 16);
  const minCz = Math.floor((cz - half) / 16);
  const maxCz = Math.floor((cz + half) / 16);
  for (let gx = minCx; gx <= maxCx; gx++) {
    for (let gz = minCz; gz <= maxCz; gz++) {
      rememberChunk(getChunkKey(gx, gz));
    }
  }
}

function isInBuiltStructure(x, z) {
  for (const b of builtStructureBounds) {
    if (Math.abs(x - b.x) <= b.half && Math.abs(z - b.z) <= b.half) return true;
  }
  return false;
}

function put(dimension, x1, y1, z1, x2, y2, z2, id, ox, oz) {
  if (!id) return;
  let fx = Math.min(x1, x2);
  let tx = Math.max(x1, x2);
  let fz = Math.min(z1, z2);
  let tz = Math.max(z1, z2);
  if (ox !== undefined && oz !== undefined) {
    fx = Math.max(ox, fx);
    tx = Math.min(ox + 15, tx);
    fz = Math.max(oz, fz);
    tz = Math.min(oz + 15, tz);
    if (tx < fx || tz < fz) return;
  }
  const from = {
    x: fx,
    y: Math.max(WORLD_MIN_Y, Math.min(y1, y2)),
    z: fz,
  };
  const to = {
    x: tx,
    y: Math.min(WORLD_MAX_Y, Math.max(y1, y2)),
    z: tz,
  };
  if (to.y < from.y) return;
  dimension.fillBlocks(new BlockVolume(from, to), block(id));
}

function getHangingDripstonePerm() {
  try {
    const base = BlockPermutation.resolve("minecraft:pointed_dripstone");
    const states = base.getAllStates();
    const wanted = {};
    for (const key of Object.keys(states)) {
      if (key === "dripstone_thickness" || key.endsWith("dripstone_thickness")) wanted[key] = "tip";
      else if (key === "hanging" || key.endsWith(":hanging") || key.endsWith("hanging")) wanted[key] = true;
      else if (key === "vertical_direction" || key.endsWith("vertical_direction")) wanted[key] = "down";
    }
    return BlockPermutation.resolve("minecraft:pointed_dripstone", Object.assign({}, states, wanted));
  } catch (e) {
    return undefined;
  }
}


function* beginFloorChunk(dimension, chunkX, chunkZ) {
  const originX = chunkX * 16;
  const originZ = chunkZ * 16;
  // Retain the legacy marker protocol; the completion marker is committed last.
  put(dimension, originX + 1, WORLD_MIN_Y, originZ, originX + 15, WORLD_MIN_Y, originZ + 15, "minecraft:bedrock");
  yield;
  put(dimension, originX, WORLD_MIN_Y, originZ + 1, originX, WORLD_MIN_Y, originZ + 15, "minecraft:bedrock");
  yield;
}

const BIOME_BORDER_MAT = {
  abyssal_garden: "minecraft:moss_block",
  shattered_shelf: "minecraft:packed_ice",
  sulfuric_caldera: "meridian:sulfuric_basalt",
  petrified_necropolis: "meridian:polished_slate",
};

function makeChunkContext(heights, chunkOx, chunkOz) {
  const putLocal = (dim, x1, y1, z1, x2, y2, z2, id) => put(dim, x1, y1, z1, x2, y2, z2, id, chunkOx, chunkOz);
  return {
    beginFloorChunk,
    TILE_SIZE,
    TILES_PER_CHUNK,
    floorTopAtForBiome,
    ceilingBottomAt,
    ridgeNoise,
    fractalNoise,
    hash01,
    put: putLocal,
    HADAL_MIN_Y,
    isProtected,
    surfaceYAt: (lx, lz) => heights[clamp(Math.floor(lx), 0, 15) * 16 + clamp(Math.floor(lz), 0, 15)],
    buildBlendedBaseChunk: function* (dimension, chunkX, chunkZ, primaryBiome, surfaceMatFn) {
      yield* beginFloorChunk(dimension, chunkX, chunkZ);
      const ox = chunkX * 16;
      const oz = chunkZ * 16;

      // Compute crisp 1x1 blended heightmap once for the whole chunk
      let minH = 999;
      for (let lx = 0; lx < 16; lx++) {
        for (let lz = 0; lz < 16; lz++) {
          const h = floorTopAtBlended(ox + lx, oz + lz);
          heights[lx * 16 + lz] = h;
          if (h < minH) minH = h;
        }
      }

      // Fast batched geological stone strata underneath the entire chunk (Overworld-style layering!)
      const solidTop = Math.max(HADAL_MIN_Y, minH - 3);
      const deepTop = Math.min(solidTop, -48);
      if (deepTop >= HADAL_MIN_Y) {
        put(dimension, ox, HADAL_MIN_Y, oz, ox + 15, deepTop, oz + 15, "minecraft:deepslate");
        yield;
      }
      const tuffBot = deepTop + 1;
      const tuffTop = Math.min(solidTop, -35);
      if (tuffTop >= tuffBot) {
        put(dimension, ox, tuffBot, oz, ox + 15, tuffTop, oz + 15, "minecraft:tuff");
        yield;
      }
      const slateBot = Math.max(HADAL_MIN_Y, tuffTop + 1);
      if (solidTop >= slateBot) {
        put(dimension, ox, slateBot, oz, ox + 15, solidTop, oz + 15, "meridian:fractured_slate");
        yield;
      }

      // Emit crisp 1x1 terrain surface with Z run-length span batching + smooth biome-border patches!
      // Skip columns inside already-built villages/citadels so terrain can NEVER overwrite their floors.
      const underBase = Math.max(HADAL_MIN_Y, minH - 2);
      for (let lx = 0; lx < 16; lx++) {
        const wx = ox + lx;
        let lz = 0;
        while (lz < 16) {
          const wz = oz + lz;
          if (isInBuiltStructure(wx, wz)) {
            lz += 1;
            continue;
          }
          const sy = heights[lx * 16 + lz];
          let mat = surfaceMatFn(wx, wz, sy);

          // Organic low-frequency biome-border blending (zero single-block confetti speckles!)
          const blend = sampleBiomeBlend(wx, wz, hash01);
          if (blend.weights[primaryBiome] < 0.85) {
            const pick = fractalNoise(wx, wz, 14, 290, 2);
            let acc = 0;
            for (const bId of ["abyssal_garden", "shattered_shelf", "sulfuric_caldera", "petrified_necropolis"]) {
              acc += blend.weights[bId];
              if (pick <= acc) {
                if (bId !== primaryBiome) mat = BIOME_BORDER_MAT[bId];
                break;
              }
            }
          }

          let endZ = lz;
          while (endZ + 1 < 16) {
            const nextWz = oz + endZ + 1;
            if (isInBuiltStructure(wx, nextWz)) break;
            const ny = heights[lx * 16 + endZ + 1];
            if (ny !== sy) break;
            const nBlend = sampleBiomeBlend(wx, nextWz, hash01);
            if (nBlend.weights[primaryBiome] < 0.85) break;
            if (surfaceMatFn(wx, nextWz, ny) !== mat) break;
            endZ += 1;
          }

          const zStart = oz + lz;
          const zEnd = oz + endZ;
          if (sy - 3 >= underBase) {
            put(dimension, wx, underBase, zStart, wx, sy - 3, zEnd, "meridian:fractured_slate");
          }
          put(dimension, wx, Math.max(HADAL_MIN_Y, sy - 2), zStart, wx, sy, zEnd, mat);
          lz = endZ + 1;
        }
        if (lx % 2 === 1) yield;
      }
    },
  };
}

const GENERATOR_CONTEXT = {
  beginFloorChunk,
  TILE_SIZE,
  TILES_PER_CHUNK,
  floorTopAtForBiome,
  ceilingBottomAt,
  ridgeNoise,
  fractalNoise,
  hash01,
  put,
  HADAL_MIN_Y,
  isProtected,
};

function* generateFissureWalls(dimension, chunkX, chunkZ, biome) {
  const originX = chunkX * 16;
  const originZ = chunkZ * 16;
  for (let cellX = 0; cellX < 4; cellX++) {
    for (let cellZ = 0; cellZ < 4; cellZ++) {
      const x = originX + cellX * 4;
      const z = originZ + cellZ * 4;
      const sx = x + 2;
      const sz = z + 2;
      if (isProtected(sx, sz)) {
        yield;
        continue;
      }
      const ridge = ridgeNoise(sx, sz, 44, 61);
      if (ridge > 0.94) {
        const floorY = floorTopAtForBiome(sx, sz, biome);
        const roofY = ceilingBottomAt(sx, sz, biome);
        const baseY = floorY + 2 + Math.floor(fractalNoise(sx, sz, 88, 62, 2) * 3);
        const desiredHeight = 16 + Math.floor(fractalNoise(sx, sz, 38, 63, 3) * 28);
        const topY = Math.min(roofY - 5, baseY + desiredHeight);
        if (topY <= baseY + 17) {
          yield;
          continue;
        }
        put(dimension, x, baseY, z, x + 3, baseY + 5, z + 3, "meridian:sulfuric_basalt");
        yield;
        put(dimension, x + 1, baseY + 6, z + 1, x + 2, topY - 4, z + 2, "meridian:sulfuric_basalt");
        put(dimension, x + 1, baseY + 10, z + 1, x + 2, topY - 5, z + 2, "meridian:gloomstone");
        yield;
        put(dimension, x + 1, topY - 3, z + 1, x + 2, topY, z + 2, "meridian:sulfuric_basalt");
        yield;
        if (hash01(sx, sz, 64) > 0.62) {
          put(dimension, x + 1, baseY + 7, z + 1, x + 1, baseY + 9, z + 1, "meridian:raw_abyssal_silt_ore");
        }
      }
      yield;
    }
  }
}

function* generateBlackSmoker(dimension, chunkX, chunkZ, biome) {
  const roll = hash01(chunkX, chunkZ, 71);
  if (roll > 0.46) return;
  const originX = chunkX * 16;
  const originZ = chunkZ * 16;
  const centerX = originX + 4 + Math.floor(hash01(chunkX, chunkZ, 72) * 8);
  const centerZ = originZ + 4 + Math.floor(hash01(chunkX, chunkZ, 73) * 8);
  if (isProtected(centerX, centerZ)) return;

  const floorY = floorTopAtForBiome(centerX, centerZ, biome);
  const roofY = ceilingBottomAt(centerX, centerZ, biome);
  const baseY = floorY + 2 + Math.floor(hash01(chunkX, chunkZ, 74) * 4);
  const topLimit = roofY - 5;
  if (topLimit - baseY < 14) return;
  const desiredTop = baseY + 24 + Math.floor(hash01(chunkX, chunkZ, 75) * 24);
  const topY = Math.min(topLimit, desiredTop);
  const height = topY - baseY;

  put(dimension, centerX - 4, baseY, centerZ - 4, centerX + 4, baseY + 3, centerZ + 4, "meridian:sulfuric_basalt");
  yield;
  put(dimension, centerX - 3, baseY + 4, centerZ - 3, centerX + 3, baseY + 10, centerZ + 3, "meridian:sulfuric_basalt");
  yield;
  if (height > 18) {
    put(dimension, centerX - 2, baseY + 11, centerZ - 2, centerX + 2, topY - 5, centerZ + 2, "meridian:sulfuric_basalt");
    put(dimension, centerX - 1, baseY + 13, centerZ - 1, centerX + 1, topY - 7, centerZ + 1, "meridian:gloomstone");
    yield;
  }
  put(dimension, centerX - 3, topY - 4, centerZ - 3, centerX + 3, topY, centerZ + 3, "meridian:sulfuric_basalt");
  put(dimension, centerX - 1, topY - 3, centerZ - 1, centerX + 1, topY - 1, centerZ + 1, "minecraft:air");
  put(dimension, centerX, topY, centerZ, centerX, topY, centerZ, "meridian:gloomstone");
  yield;
}

function carveCaveBox(dimension, originX, originZ, biome, x, y, z, radiusX, radiusY, radiusZ) {
  const cx = clamp(Math.round(x), originX, originX + 15);
  const cz = clamp(Math.round(z), originZ, originZ + 15);
  if (isProtected(cx, cz)) return false;
  const surfaceY = floorTopAtForBiome(cx, cz, biome);
  const maxCaveY = surfaceY - CAVE_SURFACE_MARGIN;
  if (maxCaveY <= CAVE_MIN_Y + 1) return false;

  const cy = clamp(Math.round(y), CAVE_MIN_Y + 1, maxCaveY);
  const fromX = Math.max(originX, Math.floor(cx - radiusX));
  const toX = Math.min(originX + 15, Math.ceil(cx + radiusX));
  const fromZ = Math.max(originZ, Math.floor(cz - radiusZ));
  const toZ = Math.min(originZ + 15, Math.ceil(cz + radiusZ));
  const fromY = Math.max(CAVE_MIN_Y, cy - Math.max(0, Math.floor(radiusY)));
  const toY = Math.min(maxCaveY, cy + Math.max(0, Math.floor(radiusY)));
  if (toX < fromX || toZ < fromZ || toY < fromY) return false;

  put(dimension, fromX, fromY, fromZ, toX, toY, toZ, "minecraft:air");
  return true;
}

function* carveCaveChamber(dimension, originX, originZ, biome, centerX, centerY, centerZ, radiusX, radiusY, radiusZ) {
  for (let dy = -radiusY; dy <= radiusY; dy++) {
    const shape = Math.sqrt(Math.max(0, 1 - (dy * dy) / ((radiusY + 0.5) * (radiusY + 0.5))));
    const sliceX = Math.max(1, Math.floor(radiusX * shape));
    const sliceZ = Math.max(1, Math.floor(radiusZ * shape));
    carveCaveBox(
      dimension, originX, originZ, biome,
      centerX, centerY + dy, centerZ,
      sliceX, 0, sliceZ,
    );
    yield;
  }
}

function* carveWindingCave(dimension, chunkX, chunkZ, biome, startX, startY, startZ, steps, radius, verticalRadius, salt) {
  const originX = chunkX * 16;
  const originZ = chunkZ * 16;
  let x = startX;
  let y = startY;
  let z = startZ;
  let angle = hash01(Math.floor(startX), Math.floor(startZ), salt) * Math.PI * 2;

  for (let step = 0; step < steps; step++) {
    const widen = hash01(chunkX * 16 + step, chunkZ * 16 + salt, salt + 1) > 0.88 ? 1 : 0;
    carveCaveBox(
      dimension, originX, originZ, biome,
      x, y, z,
      radius + widen, verticalRadius, radius + widen,
    );
    yield;

    angle += (hash01(chunkX * 16 + step, chunkZ * 16 + salt, salt + 2) - 0.5) * 1.18;
    x = clamp(x + Math.cos(angle) * 1.35, originX + 1, originX + 14);
    z = clamp(z + Math.sin(angle) * 1.35, originZ + 1, originZ + 14);
    y += (hash01(chunkX * 16 + step, chunkZ * 16 + salt, salt + 3) - 0.5) * 1.55;
  }
}

function* connectCaveToChunkEdge(dimension, chunkX, chunkZ, biome, side, centerX, centerY, centerZ) {
  const originX = chunkX * 16;
  const originZ = chunkZ * 16;
  const horizontalEdge = side === "east" || side === "west";
  const edgeChunkX = side === "east" ? chunkX : side === "west" ? chunkX - 1 : chunkX;
  const edgeChunkZ = side === "south" ? chunkZ : side === "north" ? chunkZ - 1 : chunkZ;
  const axis = horizontalEdge ? 0 : 1;
  const edgeSalt = 730 + axis;

  // Adjacent chunks calculate the same edge key, portal roll, position, and height.
  if (hash01(edgeChunkX, edgeChunkZ, edgeSalt) > 0.30) return;
  const along = 3 + Math.floor(hash01(edgeChunkX, edgeChunkZ, edgeSalt + 1) * 10);
  const phase = hash01(edgeChunkX, edgeChunkZ, edgeSalt + 2) * Math.PI * 2;

  let edgeY = CAVE_MIN_Y + 2;
  if (horizontalEdge) {
    const leftBiome = biomeForChunk(edgeChunkX, edgeChunkZ, hash01);
    const rightBiome = biomeForChunk(edgeChunkX + 1, edgeChunkZ, hash01);
    const worldZ = originZ + along;
    const leftSurface = floorTopAtForBiome(edgeChunkX * 16 + 15, worldZ, leftBiome);
    const rightSurface = floorTopAtForBiome((edgeChunkX + 1) * 16, worldZ, rightBiome);
    const top = Math.min(leftSurface, rightSurface) - CAVE_SURFACE_MARGIN;
    if (top <= edgeY + 1) return;
    const level = Math.sqrt(hash01(edgeChunkX, edgeChunkZ, edgeSalt + 3));
    edgeY += Math.floor(level * (top - edgeY));
  } else {
    const northBiome = biomeForChunk(edgeChunkX, edgeChunkZ, hash01);
    const southBiome = biomeForChunk(edgeChunkX, edgeChunkZ + 1, hash01);
    const worldX = originX + along;
    const northSurface = floorTopAtForBiome(worldX, edgeChunkZ * 16 + 15, northBiome);
    const southSurface = floorTopAtForBiome(worldX, (edgeChunkZ + 1) * 16, southBiome);
    const top = Math.min(northSurface, southSurface) - CAVE_SURFACE_MARGIN;
    if (top <= edgeY + 1) return;
    const level = Math.sqrt(hash01(edgeChunkX, edgeChunkZ, edgeSalt + 3));
    edgeY += Math.floor(level * (top - edgeY));
  }

  let targetX = originX + 8;
  let targetZ = originZ + 8;
  if (side === "east") { targetX = originX + 15; targetZ = originZ + along; }
  else if (side === "west") { targetX = originX; targetZ = originZ + along; }
  else if (side === "south") { targetX = originX + along; targetZ = originZ + 15; }
  else { targetX = originX + along; targetZ = originZ; }

  const steps = 8;
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    const curve = Math.sin(t * Math.PI) * Math.sin(t * Math.PI * 2 + phase) * 1.15;
    const x = centerX + (targetX - centerX) * t + (horizontalEdge ? 0 : curve);
    const z = centerZ + (targetZ - centerZ) * t + (horizontalEdge ? curve : 0);
    const y = centerY + (edgeY - centerY) * t
      + Math.sin(t * Math.PI * 2 + phase) * 0.75;
    carveCaveBox(dimension, originX, originZ, biome, x, y, z, 2, 1, 2);
    yield;
  }
}

function* generateSurfaceCaveMouth(dimension, chunkX, chunkZ, biome, centerX, centerZ, surfaceY, caveY, salt) {
  const originX = chunkX * 16;
  const originZ = chunkZ * 16;
  const depth = surfaceY - caveY;
  if (depth < 4 || isProtected(centerX, centerZ)) return;

  const phase = hash01(chunkX, chunkZ, salt) * Math.PI * 2;
  const maxRadius = 2 + Math.floor(hash01(chunkX, chunkZ, salt + 1) * 2);
  for (let step = 0; step <= depth; step++) {
    const t = step / Math.max(1, depth);
    const driftX = Math.sin(t * Math.PI * 1.35 + phase) * 0.85;
    const driftZ = Math.cos(t * Math.PI * 1.15 + phase) * 0.85;
    const radius = 2 + Math.floor(t * (maxRadius - 2));
    const x = clamp(Math.round(centerX + driftX), originX + 2, originX + 13);
    const z = clamp(Math.round(centerZ + driftZ), originZ + 2, originZ + 13);
    if (isProtected(x, z)) continue;
    const localSurfaceY = floorTopAtForBiome(x, z, biome);
    const localDepth = localSurfaceY - caveY;
    if (localDepth < 4) continue;
    const y = Math.floor(localSurfaceY - localDepth * t);
    // Circular/oval opening instead of harsh square box cuts!
    const r2 = radius * radius + 0.5;
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        if (dx * dx + dz * dz > r2) continue;
        const px = x + dx;
        const pz = z + dz;
        if (px < originX || px > originX + 15 || pz < originZ || pz > originZ + 15) continue;
        if (isProtected(px, pz) || isInBuiltStructure(px, pz)) continue;
        put(dimension, px, y, pz, px, y, pz, "minecraft:air", originX, originZ);
      }
    }
    yield;
  }
}

function* generateUndergroundCaves(dimension, chunkX, chunkZ, biome) {
  const ox = chunkX * 16;
  const oz = chunkZ * 16;
  const centerX = ox + 5 + Math.floor(hash01(chunkX, chunkZ, 310) * 6);
  const centerZ = oz + 5 + Math.floor(hash01(chunkX, chunkZ, 311) * 6);
  const surface = floorTopAtForBiome(centerX, centerZ, biome);

  // Leave protected sanctuaries and their approach terrain untouched.
  if (isProtected(centerX, centerZ)) return;

  // Deep ocean trenches do not have enough stone thickness for safe multi-level caves.
  if (surface < -50) return;

  // The upper system deliberately sits close to the local surface, rather than
  // concentrating every passage at the bottom of the terrain column.
  const upperDepth = 6 + Math.floor(hash01(chunkX, chunkZ, 312) * 8);
  const upperY = clamp(surface - upperDepth, CAVE_MIN_Y + 3, surface - CAVE_SURFACE_MARGIN - 1);

  // Cheese-style chamber: broad, irregular rooms with a rounded ceiling and floor.
  if (hash01(chunkX, chunkZ, 313) < 0.62) {
    const roomX = 4 + Math.floor(hash01(chunkX, chunkZ, 314) * 4);
    const roomZ = 4 + Math.floor(hash01(chunkX, chunkZ, 315) * 4);
    const roomY = 3 + Math.floor(hash01(chunkX, chunkZ, 316) * 3);
    yield* carveCaveChamber(dimension, ox, oz, biome, centerX, upperY, centerZ, roomX, roomY, roomZ);
  }

  // Some upper caves collapse through the surface, forming walk-in sinkholes (never under rivers!).
  if (hash01(chunkX, chunkZ, 331) < 0.18 && riverFieldAt(centerX, centerZ) > RIVER_CHANNEL_THRESHOLD * 3.0) {
    yield* generateSurfaceCaveMouth(
      dimension, chunkX, chunkZ, biome,
      centerX, centerZ, surface, upperY, 332,
    );
  }

  // Spaghetti-style main tunnel and a narrower branch form a local cave network.
  const mainSteps = 20 + Math.floor(hash01(chunkX, chunkZ, 317) * 8);
  yield* carveWindingCave(dimension, chunkX, chunkZ, biome, centerX, upperY, centerZ, mainSteps, 2, 1, 318);
  const branchStartX = clamp(centerX + (hash01(chunkX, chunkZ, 319) > 0.5 ? 3 : -3), ox + 1, ox + 14);
  const branchStartZ = clamp(centerZ + (hash01(chunkX, chunkZ, 320) > 0.5 ? 3 : -3), oz + 1, oz + 14);
  const branchY = clamp(upperY - 3, CAVE_MIN_Y + 2, surface - CAVE_SURFACE_MARGIN - 1);
  yield* carveWindingCave(
    dimension, chunkX, chunkZ, biome,
    branchStartX, branchY, branchStartZ,
    11 + Math.floor(hash01(chunkX, chunkZ, 321) * 7), 1, 1, 322,
  );

  // A lower noodle passage and occasional lower chamber add depth variety.
  const lowerY = clamp(upperY - (8 + Math.floor(hash01(chunkX, chunkZ, 323) * 15)), CAVE_MIN_Y + 2, upperY - 4);
  if (lowerY < upperY - 5) {
    if (hash01(chunkX, chunkZ, 324) < 0.28) {
      yield* carveCaveChamber(
        dimension, ox, oz, biome,
        centerX + 1, lowerY, centerZ - 1,
        3 + Math.floor(hash01(chunkX, chunkZ, 325) * 3),
        2 + Math.floor(hash01(chunkX, chunkZ, 326) * 2),
        3 + Math.floor(hash01(chunkX, chunkZ, 327) * 3),
      );
    }
    yield* carveWindingCave(
      dimension, chunkX, chunkZ, biome,
      centerX + 1, lowerY, centerZ - 1,
      14 + Math.floor(hash01(chunkX, chunkZ, 328) * 7), 1, 1, 329,
    );

    // Occasional narrow vertical shafts connect the upper and lower cave levels.
    if (hash01(chunkX, chunkZ, 330) < 0.24) {
      const distance = upperY - lowerY;
      const shaftSteps = Math.max(4, Math.ceil(distance / 2));
      for (let step = 0; step <= shaftSteps; step++) {
        const t = step / shaftSteps;
        const driftX = Math.sin(t * Math.PI * 2) * 1.2;
        const driftZ = Math.cos(t * Math.PI * 2) * 1.2;
        carveCaveBox(dimension, ox, oz, biome, centerX + driftX, lowerY + distance * t, centerZ + driftZ, 1, 0, 1);
        yield;
      }
    }
  }

  // Overworld-style cave pockets: Lush Moss Caves & Dripstone Grottoes!
  yield* dressLushOrDripstoneCave(dimension, centerX, upperY, centerZ, ox, oz, biome, GENERATOR_CONTEXT);

  // Cave dressing: glowing polyps, stalactite teeth, and deep water/lava pools.
  if (hash01(chunkX, chunkZ, 340) < 0.68) {
    try {
      const floorBlock = dimension.getBlock({ x: centerX, y: upperY - 2, z: centerZ });
      const airBlock = dimension.getBlock({ x: centerX, y: upperY - 1, z: centerZ });
      if (floorBlock && !floorBlock.isAir && airBlock?.isAir) {
        airBlock.setType(biome === "sulfuric_caldera" ? "meridian:gloomstone" : "meridian:glow_polyps");
      }
      if (hash01(chunkX, chunkZ, 341) < 0.45) {
        const sx = clamp(centerX + 2, ox + 1, ox + 14);
        const sz = clamp(centerZ - 1, oz + 1, oz + 14);
        const ceilB = dimension.getBlock({ x: sx, y: upperY + 2, z: sz });
        const hangB = dimension.getBlock({ x: sx, y: upperY + 1, z: sz });
        if (ceilB && !ceilB.isAir && hangB?.isAir) {
          hangB.setType("meridian:fractured_slate");
        }
      }
      if (hash01(chunkX, chunkZ, 342) < 0.35 && lowerY <= CAVE_MIN_Y + 14) {
        const poolMat = biome === "sulfuric_caldera" || lowerY < -54 ? "minecraft:lava" : "minecraft:water";
        put(dimension, centerX - 1, lowerY - 1, centerZ - 1, centerX + 1, lowerY - 1, centerZ + 1, poolMat);
      }
    } catch (e) {}
    yield;
  }

  // Mark walk-in surface cave mouths with glowing rim polyps so players spot them easily.
  if (hash01(chunkX, chunkZ, 331) < 0.18 && riverFieldAt(centerX, centerZ) > RIVER_CHANNEL_THRESHOLD * 3.0) {
    for (const [dx, dz] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
      try {
        const lx = clamp(centerX + dx, ox + 1, ox + 14);
        const lz = clamp(centerZ + dz, oz + 1, oz + 14);
        const ly = floorTopAtForBiome(lx, lz, biome) + 1;
        const b = dimension.getBlock({ x: lx, y: ly, z: lz });
        if (b?.isAir) b.setType(biome === "sulfuric_caldera" ? "meridian:void_lantern" : "meridian:glow_polyps");
      } catch (e) {}
    }
    yield;
  }

  // Deterministic portals line up across chunk borders without editing adjacent chunks.
  for (const side of ["north", "south", "west", "east"]) {
    yield* connectCaveToChunkEdge(dimension, chunkX, chunkZ, biome, side, centerX, upperY, centerZ);
  }
}

// Valley-locked continuous river distance field reusing the exact weirdness zero-crossing
// that carves Peaks & Valleys (so rivers always flow along natural valley floors!).
function riverFieldAt(x, z) {
  const fields = sampleWorldFields(x, z, hash01);
  // Rivers naturally fade out across deep basins or sheer low-erosion mountain ridges.
  if (fields.continentalness < 0.20 || fields.erosion < 0.22) return 1.0;
  return Math.abs(fields.weirdness);
}

const CARVABLE_RIVER_TERRAIN = new Set([
  "minecraft:air",
  "minecraft:water",
  "minecraft:lava",
  "minecraft:deepslate",
  "minecraft:tuff",
  "minecraft:calcite",
  "minecraft:snow",
  "minecraft:packed_ice",
  "minecraft:blue_ice",
  "minecraft:moss_block",
  "minecraft:moss_carpet",
  "minecraft:dirt_with_roots",
  "minecraft:mud",
  "minecraft:sculk",
  "minecraft:blackstone",
  "minecraft:basalt",
  "minecraft:magma",
  "minecraft:mossy_stone_bricks",
  "meridian:fractured_slate",
  "meridian:polished_slate",
  "meridian:abyssal_silt",
  "meridian:sulfuric_basalt",
]);

function* generateRiversAndWaterfalls(dimension, chunkX, chunkZ, biome) {
  const originX = chunkX * 16;
  const originZ = chunkZ * 16;
  const basinWall = biome === "sulfuric_caldera" ? "meridian:sulfuric_basalt" : "meridian:fractured_slate";
  const bankMat = biome === "sulfuric_caldera" ? "minecraft:blackstone"
    : biome === "shattered_shelf" ? "minecraft:packed_ice"
    : biome === "petrified_necropolis" ? "minecraft:mossy_stone_bricks"
    : "minecraft:moss_block";

  // Smooth 1x1 sealed stone-basin rivers spanning edge-to-edge (0..15) so channels connect
  // seamlessly across chunk boundaries without dry 4-block seams!
  for (let lx = 0; lx <= 15; lx++) {
    for (let lz = 0; lz <= 15; lz++) {
      const sx = originX + lx;
      const sz = originZ + lz;
      if (isProtected(sx, sz)) continue;
      const field = riverFieldAt(sx, sz);
      if (field < RIVER_CHANNEL_THRESHOLD) {
        const hC = floorTopAtBlended(sx, sz);
        if (hC < WORLD_MIN_Y + 8) continue;
        // Skip carving if a giant tree / structure already sits here
        try {
          const cur = dimension.getBlock({ x: sx, y: hC, z: sz });
          if (cur && !CARVABLE_RIVER_TERRAIN.has(cur.typeId)) continue;
        } catch (e) {}

        const lowestRim = Math.min(
          hC,
          floorTopAtBlended(sx - 1, sz),
          floorTopAtBlended(sx + 1, sz),
          floorTopAtBlended(sx, sz - 1),
          floorTopAtBlended(sx, sz + 1)
        );
        const waterY = lowestRim + RIVER_WATER_LEVEL_OFFSET;
        const bedY = Math.max(WORLD_MIN_Y + 5, waterY - 1);
        const liquid = biome === "sulfuric_caldera" ? "minecraft:lava" : "minecraft:water";
        // Terraced river cross-section: outer rim slopes gently down instead of sheer vertical box walls!
        const innerThreshold = RIVER_CHANNEL_THRESHOLD * 0.72;
        if (field >= innerThreshold) {
          const bankY = Math.min(hC, waterY + 1);
          if (hC > bankY) {
            put(dimension, sx, bankY + 1, sz, sx, hC + 2, sz, "minecraft:air", originX, originZ);
            put(dimension, sx, bankY, sz, sx, bankY, sz, bankMat, originX, originZ);
          }
          continue;
        }
        // Seal floor directly underneath & retaining walls only on non-river bank edges!
        put(dimension, sx - 1, bedY - 1, sz - 1, sx + 1, bedY - 1, sz + 1, basinWall, originX, originZ);
        for (const [nx, nz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const rx = sx + nx;
          const rz = sz + nz;
          if (rx < originX || rx > originX + 15 || rz < originZ || rz > originZ + 15) continue;
          if (riverFieldAt(rx, rz) < innerThreshold) continue;
          try {
            const nb = dimension.getBlock({ x: rx, y: waterY, z: rz });
            if (nb && nb.typeId !== liquid && nb.isAir) nb.setType(basinWall);
          } catch (e) {}
        }
        put(dimension, sx, bedY, sz, sx, waterY, sz, liquid, originX, originZ);
        put(dimension, sx, waterY + 1, sz, sx, Math.max(waterY + 1, hC + 2), sz, "minecraft:air", originX, originZ);
        if (hash01(sx, sz, 615) < 0.08) {
          put(dimension, sx, bedY - 1, sz, sx, bedY - 1, sz, "meridian:gloomstone", originX, originZ);
        }
      } else if (field < RIVER_CHANNEL_THRESHOLD * 2.2) {
        const sy = floorTopAtBlended(sx, sz);
        try {
          const cur = dimension.getBlock({ x: sx, y: sy, z: sz });
          if (cur && CARVABLE_RIVER_TERRAIN.has(cur.typeId) && cur.typeId !== "minecraft:water" && cur.typeId !== "minecraft:lava") {
            if (hash01(sx, sz, 610) < 0.36) {
              put(dimension, sx, sy, sz, sx, sy, sz, bankMat, originX, originZ);
            }
            if (hash01(sx, sz, 611) < 0.14) {
              const prop = biome === "petrified_necropolis" ? "meridian:void_lantern"
                : biome === "sulfuric_caldera" ? "meridian:gloomstone"
                : hash01(sx, sz, 612) < 0.45 ? "meridian:glow_polyps"
                : hash01(sx, sz, 613) < 0.72 ? "meridian:tendril_coral" : "minecraft:big_dripleaf";
              const base = dimension.getBlock({ x: sx, y: sy, z: sz });
              const above = dimension.getBlock({ x: sx, y: sy + 1, z: sz });
              if (base && !base.isAir && base.typeId !== "minecraft:water" && base.typeId !== "minecraft:lava" && above?.isAir) {
                // Guarantee valid vanilla soil beneath big_dripleaf so it NEVER breaks or refuses re-placement!
                if (prop === "minecraft:big_dripleaf") base.setType("minecraft:moss_block");
                above.setType(prop);
              }
            }
          }
        } catch (e) {}
      }
    }
    if (lx % 2 === 0) yield;
  }
}

function* generateMiniLandmarks(dimension, chunkX, chunkZ, biome) {
  const ox = chunkX * 16;
  const oz = chunkZ * 16;
  const cx = ox + 8;
  const cz = oz + 8;
  if (isProtected(cx, cz)) return;
  const roll = hash01(chunkX, chunkZ, 650);
  const floorY = floorTopAtForBiome(cx, cz, biome);

  // 1. Giant Glow-Coral Spire (Abyssal Garden)
  if (biome === "abyssal_garden" && roll < 0.09) {
    const h = 6 + Math.floor(hash01(chunkX, chunkZ, 651) * 7);
    put(dimension, cx - 1, floorY, cz - 1, cx + 1, floorY + 1, cz + 1, "minecraft:dark_prismarine");
    put(dimension, cx, floorY + 2, cz, cx, floorY + h, cz, "meridian:petrified_gloom_roots");
    put(dimension, cx - 2, floorY + h - 2, cz, cx + 2, floorY + h - 2, cz, "meridian:glow_polyps");
    put(dimension, cx, floorY + h - 2, cz - 2, cx, floorY + h - 2, cz + 2, "meridian:tendril_coral");
    put(dimension, cx, floorY + h + 1, cz, cx, floorY + h + 1, cz, "meridian:void_lantern");
    yield;
    return;
  }

  // 2. Void Obelisk (Shattered Shelf / Necropolis)
  if ((biome === "shattered_shelf" || biome === "petrified_necropolis") && roll < 0.045) {
    const h = 9 + Math.floor(hash01(chunkX, chunkZ, 652) * 8);
    put(dimension, cx - 2, floorY - 2, cz - 2, cx + 2, floorY, cz + 2, "meridian:polished_slate");
    put(dimension, cx - 1, floorY + 1, cz - 1, cx + 1, floorY + 3, cz + 1, "meridian:chiseled_abyssal_bricks");
    put(dimension, cx, floorY + 4, cz, cx, floorY + h, cz, "minecraft:crying_obsidian");
    put(dimension, cx, floorY + h + 1, cz, cx, floorY + h + 1, cz, "minecraft:amethyst_block");
    put(dimension, cx + 2, floorY + 1, cz, cx + 2, floorY + 1, cz, "meridian:void_lantern");
    yield;
    return;
  }

  // 4. Dynamic biome signatures (ice spires, magma vents, moss groves, obsidian arches!)
  if (biome === "shattered_shelf" && roll > 0.72 && roll < 0.88) {
    const h = 5 + Math.floor(hash01(chunkX, chunkZ, 654) * 7);
    put(dimension, cx - 1, floorY, cz - 1, cx + 1, floorY + 2, cz + 1, "minecraft:packed_ice");
    put(dimension, cx, floorY + 3, cz, cx, floorY + h, cz, "minecraft:blue_ice");
    put(dimension, cx, floorY + h + 1, cz, cx, floorY + h + 1, cz, "meridian:glow_polyps");
    yield;
    return;
  }
  if (biome === "sulfuric_caldera" && roll > 0.72 && roll < 0.88) {
    put(dimension, cx - 2, floorY, cz - 2, cx + 2, floorY + 1, cz + 2, "meridian:sulfuric_basalt");
    put(dimension, cx - 1, floorY + 1, cz - 1, cx + 1, floorY + 1, cz + 1, "minecraft:magma");
    put(dimension, cx, floorY + 2, cz, cx, floorY + 2, cz, "meridian:gloomstone");
    yield;
    return;
  }
  if (biome === "abyssal_garden" && roll > 0.70 && roll < 0.88) {
    put(dimension, cx - 2, floorY, cz - 2, cx + 2, floorY, cz + 2, "minecraft:moss_block");
    put(dimension, cx - 1, floorY + 1, cz - 1, cx + 1, floorY + 1, cz + 1, "meridian:glow_polyps");
    put(dimension, cx, floorY + 1, cz, cx, floorY + 4, cz, "minecraft:amethyst_block");
    yield;
    return;
  }

  // 3. Abandoned Wayshrine / Ruined Arch
  if (roll > 0.965) {
    put(dimension, cx - 3, floorY - 2, cz - 3, cx + 3, floorY, cz + 3, "meridian:polished_slate");
    put(dimension, cx - 3, floorY + 1, cz - 3, cx + 3, floorY + 5, cz + 3, "minecraft:air");
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      put(dimension, cx + dx, floorY + 1, cz + dz, cx + dx, floorY + 4, cz + dz, "meridian:chiseled_abyssal_bricks");
    }
    put(dimension, cx - 2, floorY + 5, cz - 2, cx + 2, floorY + 5, cz + 2, "meridian:fractured_slate");
    put(dimension, cx, floorY + 4, cz, cx, floorY + 4, cz, "meridian:void_lantern");
    put(dimension, cx, floorY + 1, cz, cx, floorY + 1, cz, "meridian:gloomstone");
    yield;
  }
}

const ORE_HOSTS = {
  abyssal_garden: ["meridian:fractured_slate", "meridian:abyssal_silt"],
  shattered_shelf: ["meridian:fractured_slate", "meridian:polished_slate"],
  sulfuric_caldera: ["meridian:fractured_slate", "meridian:sulfuric_basalt"],
  petrified_necropolis: ["meridian:fractured_slate", "meridian:polished_slate", "meridian:chiseled_abyssal_bricks"],
};
const IRON_ORE_BY_BIOME = {
  abyssal_garden: "meridian:abyssal_iron_garden",
  shattered_shelf: "meridian:abyssal_iron_shelf",
  sulfuric_caldera: "meridian:abyssal_iron_caldera",
  petrified_necropolis: "meridian:abyssal_iron_necropolis",
};
const GOLD_ORE_BY_BIOME = {
  abyssal_garden: "meridian:abyssal_gold_garden",
  shattered_shelf: "meridian:abyssal_gold_shelf",
  sulfuric_caldera: "meridian:abyssal_gold_caldera",
  petrified_necropolis: "meridian:abyssal_gold_necropolis",
};
const ABYSSALITE_ORE_BY_BIOME = {
  abyssal_garden: "meridian:abyssalite_ore_garden",
  shattered_shelf: "meridian:abyssalite_ore_shelf",
  sulfuric_caldera: "meridian:abyssalite_ore_caldera",
  petrified_necropolis: "meridian:abyssalite_ore_necropolis",
};

function* generateOreVeins(dimension, chunkX, chunkZ, biome) {
  const ox = chunkX * 16, oz = chunkZ * 16;
  const hosts = [...(ORE_HOSTS[biome] ?? ORE_HOSTS.abyssal_garden), "minecraft:deepslate", "minecraft:tuff"];
  for (let vein = 0; vein < 8; vein++) {
    const x = ox + 2 + Math.floor(hash01(chunkX, chunkZ, 400 + vein) * 12);
    const z = oz + 2 + Math.floor(hash01(chunkX, chunkZ, 410 + vein) * 12);
    if (isProtected(x, z)) { yield; continue; }
    const surface = floorTopAtBlended(x, z);
    if (surface < -52) { yield; continue; }
    const y = clamp(-58 + Math.floor(hash01(chunkX, chunkZ, 420 + vein) * Math.max(2, surface + 54)), -59, surface - 4);
    const roll = hash01(chunkX, chunkZ, 430 + vein);
    const ore = roll < 0.34 ? IRON_ORE_BY_BIOME[biome]
      : roll < 0.58 ? GOLD_ORE_BY_BIOME[biome]
      : roll < 0.80 ? ABYSSALITE_ORE_BY_BIOME[biome]
      : roll < 0.88 ? "minecraft:deepslate_diamond_ore"
      : roll < 0.94 ? "minecraft:deepslate_lapis_ore"
      : "minecraft:deepslate_redstone_ore";
    const count = 3 + Math.floor(hash01(chunkX, chunkZ, 440 + vein) * 4);
    for (let i = 0; i < count; i++) {
      const bx = clamp(x + (i % 3) - 1, ox + 1, ox + 14);
      const bz = clamp(z + Math.floor(i / 3), oz + 1, oz + 14);
      const by = clamp(y + (i % 2), -59, surface - 4);
      try {
        const target = dimension.getBlock({ x: bx, y: by, z: bz });
        if (target && hosts.includes(target.typeId)) target.setType(ore);
      } catch (error) { /* a missing/out-of-bounds candidate is skipped */ }
      yield;
    }
  }
}

function* generateInvertedCeiling(dimension, chunkX, chunkZ, biome) {
  const originX = chunkX * 16;
  const originZ = chunkZ * 16;
  for (let tileX = 0; tileX < TILES_PER_CHUNK; tileX++) {
    for (let tileZ = 0; tileZ < TILES_PER_CHUNK; tileZ++) {
      const x = originX + tileX * TILE_SIZE;
      const z = originZ + tileZ * TILE_SIZE;
      const sx = x + TILE_SIZE / 2;
      const sz = z + TILE_SIZE / 2;
      const undersideY = ceilingBottomAt(sx, sz, biome);
      put(dimension, x, undersideY, z, x + 1, undersideY + 2, z + 1, "meridian:petrified_gloom_roots");
      yield;
      // Continuous thick low cavern roof hides sky & sun completely!
      const roofTopY = Math.max(undersideY + 5, CEILING_ROOF_Y);
      put(dimension, x, undersideY + 3, z, x + 1, roofTopY, z + 1, "meridian:fractured_slate");
      yield;

      // Biome-themed ceiling dressing (valid vanilla support & hanging states — zero popping items!)
      const glowRoll = hash01(sx, sz, 85);
      if (glowRoll < 0.08) {
        put(dimension, sx, undersideY, sz, sx, undersideY, sz, "meridian:gloomstone");
      } else if (glowRoll < 0.11) {
        try {
          if (biome === "abyssal_garden") {
            put(dimension, sx, undersideY, sz, sx, undersideY, sz, "minecraft:moss_block");
            if (hash01(sx, sz, 87) < 0.28) {
              // spore_blossom MUST be a single block directly under solid moss_block!
              const sb = dimension.getBlock({ x: sx, y: undersideY - 1, z: sz });
              if (sb?.isAir) sb.setType("minecraft:spore_blossom");
            } else {
              const len = 1 + Math.floor(hash01(sx, sz, 86) * 3);
              for (let v = 1; v <= len; v++) {
                const vb = dimension.getBlock({ x: sx, y: undersideY - v, z: sz });
                if (!vb?.isAir) break;
                vb.setType("minecraft:cave_vines");
              }
            }
          } else if (biome === "shattered_shelf") {
            const len = 1 + Math.floor(hash01(sx, sz, 86) * 4);
            put(dimension, sx, undersideY - len, sz, sx, undersideY - 1, sz, "minecraft:packed_ice");
            put(dimension, sx, undersideY - len, sz, sx, undersideY - len, sz, "minecraft:blue_ice");
          } else if (biome === "sulfuric_caldera") {
            put(dimension, sx, undersideY, sz, sx, undersideY, sz, "minecraft:dripstone_block");
            const dp = getHangingDripstonePerm();
            const tb = dimension.getBlock({ x: sx, y: undersideY - 1, z: sz });
            if (dp && tb?.isAir) tb.setPermutation(dp);
          } else {
            const len = 1 + Math.floor(hash01(sx, sz, 86) * 3);
            put(dimension, sx, undersideY - len, sz, sx, undersideY - 1, sz, "meridian:obsidian_chain");
            put(dimension, sx, undersideY - len - 1, sz, sx, undersideY - len - 1, sz, "meridian:void_lantern");
          }
        } catch (e) {}
      }

      if (!isProtected(sx, sz) && hash01(sx, sz, 81) < 0.07) {
        const floorY = floorTopAtBlended(sx, sz);
        const gap = Math.floor(hash01(sx, sz, 82) * 3);
        const bottomY = Math.min(undersideY - 4, floorY + 1 + gap);
        const width = hash01(sx, sz, 83) > 0.90 ? 1 : 0;
        put(
          dimension,
          Math.max(originX, sx - width),
          bottomY,
          Math.max(originZ, sz - width),
          Math.min(originX + 15, sx + width),
          undersideY - 1,
          Math.min(originZ + 15, sz + width),
          "meridian:petrified_gloom_roots"
        );
        yield;
      }
      yield;
    }
  }
}

function* buildInvertedCathedral(dimension, chunkX, chunkZ, biome) {
  const structureChance = biome === "petrified_necropolis" ? 0.075 : 0.012;
  if (hash01(chunkX, chunkZ, 91) > structureChance) return;
  const originX = chunkX * 16;
  const originZ = chunkZ * 16;
  const centerX = originX + 8;
  const centerZ = originZ + 8;
  if (isProtected(centerX, centerZ)) return;

  const anchorY = ceilingBottomAt(centerX, centerZ, biome) - 2;
  const floorY = floorTopAtForBiome(centerX, centerZ, biome);
  // The inverted structure is scaled to the actual local terrain height and reaches the ground.
  const lowerY = Math.max(WORLD_MIN_Y + 1, floorY + 1);
  const brick = "meridian:chiseled_abyssal_bricks";
  put(dimension, centerX - 6, anchorY, centerZ - 6, centerX + 6, anchorY + 1, centerZ + 6, brick);
  yield;
  put(dimension, centerX - 5, anchorY - 1, centerZ - 5, centerX + 5, anchorY + 1, centerZ + 5, "minecraft:air");
  yield;

  for (const [dx, dz] of [[-5, -5], [-5, 5], [5, -5], [5, 5]]) {
    put(dimension, centerX + dx - 1, lowerY, centerZ + dz - 1, centerX + dx + 1, anchorY - 1, centerZ + dz + 1, brick);
    yield;
  }
  put(dimension, centerX - 5, anchorY - 8, centerZ - 1, centerX + 5, anchorY - 7, centerZ + 1, brick);
  yield;
  put(dimension, centerX - 1, anchorY - 8, centerZ - 5, centerX + 1, anchorY - 7, centerZ + 5, brick);
  yield;
  put(dimension, centerX - 1, lowerY, centerZ - 1, centerX + 1, anchorY - 9, centerZ + 1, "meridian:polished_slate");
  yield;
  put(dimension, centerX + 3, anchorY - 10, centerZ, centerX + 3, anchorY - 9, centerZ, "meridian:obsidian_chain");
  put(dimension, centerX + 3, anchorY - 11, centerZ, centerX + 3, anchorY - 11, centerZ, "meridian:void_lantern");
  // Ruined Inverted Necropolis vault chest (PRD: rare Abyss Upgrade Templates & Resonant Cores!)
  try {
    const chestPos = { x: centerX, y: lowerY, z: centerZ + 2 };
    const chestBlock = dimension.getBlock(chestPos);
    if (chestBlock) {
      chestBlock.setType("minecraft:chest");
      const c = chestBlock.getComponent("minecraft:inventory")?.container;
      if (c) {
        const lootRoll = hash01(chunkX, chunkZ, 97);
        c.setItem(0, new ItemStack("minecraft:echo_shard", 2));
        c.setItem(1, new ItemStack("minecraft:crying_obsidian", 4));
        if (lootRoll < 0.25) {
          c.setItem(2, new ItemStack("meridian:abyss_upgrade_smithing_template", 1));
        } else if (lootRoll < 0.65) {
          c.setItem(2, new ItemStack("meridian:resonant_core", 1));
        }
      }
    }
  } catch (e) {}
  yield;
}

function* generateChunkJob(dimension, chunkX, chunkZ, complete) {
  const originX = chunkX * 16;
  const originZ = chunkZ * 16;
  try {
    const biome = biomeForChunk(chunkX, chunkZ, hash01);
    const heights = new Int16Array(256);
    const chunkCtx = makeChunkContext(heights, originX, originZ);

    // Build the solid sun-blocking vaulted ceiling FIRST so open sky never flashes overhead!
    yield* generateInvertedCeiling(dimension, chunkX, chunkZ, biome);

    if (biome === "abyssal_garden") {
      yield* generateAbyssalGardenFloor(dimension, chunkX, chunkZ, chunkCtx);
    } else if (biome === "shattered_shelf") {
      yield* generateShatteredShelfFloor(dimension, chunkX, chunkZ, chunkCtx);
    } else if (biome === "sulfuric_caldera") {
      yield* generateSulfuricCalderaFloor(dimension, chunkX, chunkZ, chunkCtx);
      yield* generateBlackSmoker(dimension, chunkX, chunkZ, biome);
      yield* generateFissureWalls(dimension, chunkX, chunkZ, biome);
    } else {
      yield* generatePetrifiedNecropolisFloor(dimension, chunkX, chunkZ, chunkCtx);
    }

    yield* generateUndergroundCaves(dimension, chunkX, chunkZ, biome);
    yield* generateAmethystGeode(dimension, chunkX, chunkZ, biome, chunkCtx);
    yield* generateMineshaftCorridor(dimension, chunkX, chunkZ, biome, chunkCtx);
    yield* generateRiversAndWaterfalls(dimension, chunkX, chunkZ, biome);
    yield* generateOreVeins(dimension, chunkX, chunkZ, biome);
    yield* generateMiniLandmarks(dimension, chunkX, chunkZ, biome);
    yield* generateOverworldRelics(dimension, chunkX, chunkZ, biome, chunkCtx);

    const cathedralChance = biome === "petrified_necropolis" ? 0.075 : 0.012;
    yield* buildInvertedCathedral(dimension, chunkX, chunkZ, biome);
    if (hash01(chunkX, chunkZ, 101) < 0.009 && hash01(chunkX, chunkZ, 91) >= cathedralChance && !isProtected(originX + 8, originZ + 8)) {
      yield* sanctuarySteps(dimension, chunkX, chunkZ, ceilingBottomAt(originX + 8, originZ + 8, biome), {
        put: (ax, ay, az, bx, by, bz, id) => put(dimension, ax, ay, az, bx, by, bz, id, originX, originZ),
        block,
      });
    }

    // This is deliberately written last. The previous script placed its bedrock
    // marker at the start of generation, which could permanently bless a partial chunk.
    put(
      dimension,
      originX + V2_MARKER_OFFSET.x,
      V2_MARKER_OFFSET.y,
      originZ + V2_MARKER_OFFSET.z,
      originX + V2_MARKER_OFFSET.x,
      V2_MARKER_OFFSET.y,
      originZ + V2_MARKER_OFFSET.z,
      V2_MARKER,
    );
    yield;
    // Commit the legacy marker coordinate only after the V2 marker is present.
    put(dimension, originX, WORLD_MIN_Y, originZ, originX, WORLD_MIN_Y, originZ, "minecraft:bedrock");
    complete(true);
  } catch (error) {
    console.warn("[meridian] Terrain generation failed for chunk " + chunkX + "," + chunkZ + ": " + error);
    complete(false);
  }
}

function getChunkKey(chunkX, chunkZ) {
  return chunkX + "," + chunkZ;
}

function rememberChunk(key) {
  knownChunks.delete(key);
  knownChunks.add(key);
  if (knownChunks.size > MAX_KNOWN_CHUNKS) {
    const oldest = knownChunks.values().next().value;
    if (oldest !== undefined) knownChunks.delete(oldest);
  }
}

async function processChunk(dimension, job) {
  const originX = job.chunkX * 16;
  const originZ = job.chunkZ * 16;
  const markerV2 = { x: originX + V2_MARKER_OFFSET.x, y: V2_MARKER_OFFSET.y, z: originZ + V2_MARKER_OFFSET.z };
  const markerLegacy = { x: originX + LEGACY_MARKER_OFFSET.x, y: LEGACY_MARKER_OFFSET.y, z: originZ + LEGACY_MARKER_OFFSET.z };
  const areaId = "meridian_gen_" + (++tickingAreaCounter);
  const options = {
    dimension,
    from: { x: originX, y: 0, z: originZ },
    to: { x: originX + 15, y: 0, z: originZ + 15 },
  };
  let areaCreated = false;

  try {
    const manager = world.tickingAreaManager;
    if (!manager.hasCapacity(options)) {
      throw new Error("No ticking-area capacity is available for " + job.key);
    }
    if (manager.hasTickingArea(areaId)) manager.removeTickingArea(areaId);
    await manager.createTickingArea(areaId, options);
    areaCreated = true;

    const completeMarker = dimension.getBlock(markerV2);
    if (completeMarker?.typeId === V2_MARKER) {
      rememberChunk(job.key);
      failures.delete(job.key);
      retryAt.delete(job.key);
      return;
    }

    // Preserve V1 terrain and player builds. Legacy chunks are not destructively migrated.
    const legacyMarker = dimension.getBlock(markerLegacy);
    if (legacyMarker?.typeId === LEGACY_MARKER) {
      rememberChunk(job.key);
      failures.delete(job.key);
      retryAt.delete(job.key);
      return;
    }

    const success = await new Promise((resolve) => {
      system.runJob(generateChunkJob(dimension, job.chunkX, job.chunkZ, resolve));
    });
    if (!success) throw new Error("Generator job did not complete for " + job.key);
    rememberChunk(job.key);
    failures.delete(job.key);
    retryAt.delete(job.key);
  } catch (error) {
    const attempt = (failures.get(job.key) ?? 0) + 1;
    failures.set(job.key, attempt);
    const backoff = Math.min(6000, 100 * (2 ** Math.min(attempt, MAX_FAILURES_BEFORE_BACKOFF)));
    retryAt.set(job.key, system.currentTick + backoff);
    console.warn("[meridian] Could not generate chunk " + job.key + " (attempt " + attempt + "): " + error);
    throw error;
  } finally {
    if (areaCreated) {
      try {
        world.tickingAreaManager.removeTickingArea(areaId);
      } catch (error) {
        console.warn("[meridian] Could not remove terrain ticking area " + areaId + ": " + error);
      }
    }
  }
}

function prioritizeQueue(centerChunkX, centerChunkZ) {
  for (const job of queue) {
    const dx = job.chunkX - centerChunkX;
    const dz = job.chunkZ - centerChunkZ;
    job.priority = dx * dx + dz * dz;
  }
  queue.sort((a, b) => a.priority - b.priority);
}

async function runQueueWorker(dimension) {
  try {
    while (queue.length > 0) {
      const job = queue.shift();
      try {
        await processChunk(dimension, job);
        for (const resolve of job.waiters) resolve();
      } catch (error) {
        for (const reject of job.rejecters) reject(error);
      } finally {
        pending.delete(job.key);
      }
    }
  } finally {
    queueWorkersRunning = Math.max(0, queueWorkersRunning - 1);
    if (queue.length > 0) startQueueWorkers(dimension);
  }
}

function startQueueWorkers(dimension) {
  while (queueWorkersRunning < MAX_CONCURRENT_CHUNK_WORKERS && queue.length > 0) {
    queueWorkersRunning += 1;
    void runQueueWorker(dimension);
  }
}

function enqueue(dimension, chunkX, chunkZ) {
  // Never overwrite the isolated 60x60 Iron Survivor Arena (6000,6000)!
  const cx = chunkX * 16 + 8;
  const cz = chunkZ * 16 + 8;
  if (Math.hypot(cx - 6000, cz - 6000) < 120) {
    return Promise.resolve();
  }
  const key = getChunkKey(chunkX, chunkZ);
  if (knownChunks.has(key)) return Promise.resolve();

  const retryTick = retryAt.get(key) ?? 0;
  if (system.currentTick < retryTick) {
    return Promise.reject(new Error("Terrain chunk " + key + " is waiting for retry backoff"));
  }

  let job = pending.get(key);
  if (!job) {
    if (pending.size >= MAX_PENDING_CHUNKS) {
      return Promise.reject(new Error("Terrain generation queue is full"));
    }
    job = { key, chunkX, chunkZ, priority: Infinity, waiters: [], rejecters: [] };
    pending.set(key, job);
    queue.push(job);
  }
  const done = new Promise((resolve, reject) => {
    job.waiters.push(resolve);
    job.rejecters.push(reject);
  });
  startQueueWorkers(dimension);
  return done;
}

export function ensureTerrainAround(dimension, x, z, radiusChunks = SCAN_RADIUS_CHUNKS) {
  const centerChunkX = Math.floor(x / 16);
  const centerChunkZ = Math.floor(z / 16);
  const radius = clamp(Math.floor(radiusChunks), 0, 2);
  const chunks = [];
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      chunks.push({ chunkX: centerChunkX + dx, chunkZ: centerChunkZ + dz, distance: dx * dx + dz * dz });
    }
  }
  chunks.sort((a, b) => a.distance - b.distance);
  const jobs = chunks.map((entry) => enqueue(dimension, entry.chunkX, entry.chunkZ));
  prioritizeQueue(centerChunkX, centerChunkZ);
  return Promise.all(jobs);
}

function scanPlayers() {
  const abyss = getAbyss();
  if (!abyss) return;
  for (const player of world.getAllPlayers()) {
    try {
      if (!isInAbyss(player)) continue;
      const location = player.location;
      const centerChunkX = Math.floor(location.x / 16);
      const centerChunkZ = Math.floor(location.z / 16);

      // Keep the current 3x3 area ahead of the player. The scan runs twice per second
      // rather than once every five seconds, so a chunk is requested before it is entered.
      void ensureTerrainAround(abyss, location.x, location.z, SCAN_RADIUS_CHUNKS).catch((error) => {
        console.warn("[meridian] Nearby terrain generation deferred: " + error);
      });

      // Predict the walking/flying direction and queue the next 1–2 chunks early.
      const velocity = player.getVelocity();
      const speed = Math.hypot(velocity.x, velocity.z);
      if (speed > 0.03) {
        const lead = clamp(Math.ceil(speed * 120), PREFETCH_MIN_DISTANCE, PREFETCH_MAX_DISTANCE);
        const aheadX = location.x + (velocity.x / speed) * lead;
        const aheadZ = location.z + (velocity.z / speed) * lead;
        void ensureTerrainAround(abyss, aheadX, aheadZ, SCAN_RADIUS_CHUNKS).catch((error) => {
          console.warn("[meridian] Forward terrain prefetch deferred: " + error);
        });
      }

      // Re-rank queued work relative to the player's current chunk so stale requests
      // behind a moving player cannot monopolize the generator queue.
      prioritizeQueue(centerChunkX, centerChunkZ);
    } catch (error) {
      console.warn("[meridian] Skipped a player during terrain scan: " + error);
    }
  }
}

export function initStrata() {
  world.afterEvents.worldLoad.subscribe(() => {
    loadWorldSeed();
    loadProtected();
    system.runInterval(scanPlayers, SCAN_INTERVAL_TICKS);
    console.info("[meridian] Calculated Depths terrain generator ready (v3.0.0-dev). World seed hash: " + worldSeed);
  });
}
