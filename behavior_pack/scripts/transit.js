// behavior_pack/scripts/transit.js
// PHASE 4 - Transit, safe landing platform, portal contact detection.
// PHASE 9 - Echo Shard fallback transit (bottom of this file).
// BUG FIX REVISION - return transit rewritten, portal block orientation helper added.
//
// Verified against the Bedrock Wiki connector: Entity.teleport(location, {dimension, facingLocation}),
// Dimension.fillBlocks, TickingAreaManager, CustomCommandRegistry.registerCommand (callback runs read-only, so world
// changes go through system.run).
//
// LIMITATIONS / ENGINEERING DECISIONS
// - Portal contact: a no-collision custom block has no reliable "entity inside" event in the Script API, so contact is
//   detected by polling the feet and head block of every player every 5 ticks (APPROXIMATION of a touch trigger).
// - 16:1 scaling: NOT POSSIBLE IN BEDROCK as walking physics. Applied at ENTRY only: Abyss X/Z = Overworld X/Z / 16.
// - Return rule: leaving the Abyss prefers a safe air pocket at Y=-50 in the Overworld near the saved X/Z entry point;
//   if none exists, it returns to the exact saved entry point. With no stored point it uses the Overworld default spawn.
//   The teleport runs inside system.run
//   with a ticking area holding the destination chunk loaded, and logs before/after/20-ticks-later to the content log.
// - Duplicate-contact guard: after any transit the player must be outside portal blocks once before the polling scan
//   can trigger another transit. This prevents a single continuous overlap from repeatedly switching dimensions.
// - Portal block orientation (bug 1): a custom block that defines an axis / cardinal direction state renders skewed when
//   placed with default states. portalPermutation(axis) sets any such state it finds. It can only fix what the block
//   defines: if the skew comes from the geometry or transformation in blocks/abyssal_portal.json, that file must change.
// - PHASE 9 fallback: right-click a block on a complete 30x30 Reinforced Deepslate frame while holding an Echo Shard. Sonic boom effect, a
//   1.5 second frame charge, then the player enters the Abyss (Y=32, 16:1 mapping) or, when already in the Abyss,
//   returns to the stored return point. One Echo Shard is consumed only after transit succeeds (outside Creative).
// - The return gate on the platform (3x4 portal inside a Reinforced Deepslate frame) is an engineering decision. Its
//   portal blocks need meridian:abyssal_portal to be registered (Gemini Phase 6); if the block is missing the gate is
//   left as an open frame and a warning is logged.

import {
  world,
  system,
  BlockVolume,
  BlockPermutation,
  CommandPermissionLevel,
  CustomCommandStatus,
  EntityComponentTypes,
  GameMode,
  ItemStack,
} from "@minecraft/server";
import {
  ABYSS_ENTRY_Y,
  OVERWORLD_ID,
  getAbyss,
  isInAbyss,
  requestSkySeal,
} from "./dimension.js";
import { ensureTerrainAround, registerProtectedCenter, getAbyssSpawnPoint, getSurfaceInfo } from "./strata.js";
import { setAbyssSpawnAnchor, getAbyssSpawnAnchor, SURVIVOR_ARENA_CENTER, getHollowThroneLocation, ensureHollowThroneBuilt } from "./structures/abyss_structures.js";
import { playAbyssArrivalCutscene, playHerobrineDomainCutscene } from "./cutscenes.js";

export const PORTAL_BLOCK_ID = "meridian:abyssal_portal";

const PLATFORM_FLOOR_Y = ABYSS_ENTRY_Y - 1;
const PLATFORM_RADIUS = 6;
const PLATFORM_HEADROOM_Y = ABYSS_ENTRY_Y + 4;
const PLATFORM_BLOCK = "minecraft:polished_deepslate";
const GATE_FRAME_BLOCK = "minecraft:reinforced_deepslate";
const LANTERN_BLOCK = "minecraft:soul_lantern";
const GATE_OFFSET_Z = -4;
const LOAD_HALF_SIZE = 8;
const PORTAL_SCAN_INTERVAL_TICKS = 5;
const TRANSIT_LOCK_TICKS = 60;
const PLATFORMS_PROPERTY = "meridian:platforms";
const RETURN_PROPERTY = "meridian:return_point";

const transitLocks = new Map();
const transitBusy = new Set();
const needsPortalExit = new Set();
const portalParticleTicks = new Map();
const builtPlatforms = new Set();
let platformsLoaded = false;
let areaCounter = 0;

function fmt(position) {
  return Math.round(position.x * 10) / 10 + ", " + Math.round(position.y * 10) / 10 + ", " + Math.round(position.z * 10) / 10;
}

// Returns the portal block permutation with any axis / cardinal direction state set for a frame that spans the given
// horizontal axis ("x" = frame runs along X, "z" = frame runs along Z). Falls back to the plain block id string.
export function portalPermutation(axis) {
  try {
    const base = BlockPermutation.resolve(PORTAL_BLOCK_ID);
    const states = base.getAllStates();
    const wanted = {};
    for (const name of Object.keys(states)) {
      const lower = name.toLowerCase();
      if (lower.endsWith("axis")) {
        wanted[name] = axis;
      } else if (lower.endsWith("cardinal_direction")) {
        wanted[name] = axis === "x" ? "north" : "east";
      }
    }
    if (Object.keys(wanted).length === 0) {
      return base;
    }
    try {
      return BlockPermutation.resolve(PORTAL_BLOCK_ID, Object.assign({}, states, wanted));
    } catch (stateError) {
      console.warn("[meridian] Portal orientation state rejected, using default states: " + stateError);
      return base;
    }
  } catch (error) {
    return PORTAL_BLOCK_ID;
  }
}

function loadPlatforms() {
  if (platformsLoaded) {
    return;
  }
  platformsLoaded = true;
  const raw = world.getDynamicProperty(PLATFORMS_PROPERTY);
  if (typeof raw !== "string") {
    return;
  }
  try {
    for (const key of JSON.parse(raw)) {
      builtPlatforms.add(key);
    }
  } catch (error) {
    console.warn("[meridian] Platform registry was unreadable and has been reset.");
  }
}

function persistPlatforms() {
  world.setDynamicProperty(PLATFORMS_PROPERTY, JSON.stringify(Array.from(builtPlatforms)));
}

async function withLoadedArea(dimension, x, z, task) {
  areaCounter += 1;
  const areaId = "meridian_transit_" + areaCounter;
  const from = { x: Math.floor(x) - LOAD_HALF_SIZE, y: 0, z: Math.floor(z) - LOAD_HALF_SIZE };
  const to = { x: Math.floor(x) + LOAD_HALF_SIZE, y: 0, z: Math.floor(z) + LOAD_HALF_SIZE };
  let created = false;
  try {
    await world.tickingAreaManager.createTickingArea(areaId, { dimension: dimension, from: from, to: to });
    created = true;
    return await task();
  } finally {
    if (created) {
      try {
        world.tickingAreaManager.removeTickingArea(areaId);
      } catch (error) {
        console.warn("[meridian] Could not remove ticking area " + areaId + ": " + error);
      }
    }
  }
}

function fill(dimension, a, b, block) {
  dimension.fillBlocks(new BlockVolume(a, b), block);
}

async function buildPlatform(abyss, cx, cz, floorY) {
  loadPlatforms();
  const key = cx + "," + cz;
  if (builtPlatforms.has(key)) {
    return;
  }

  const py = floorY;
  const entryY = py + 1;

  await withLoadedArea(abyss, cx, cz, async () => {
    const r = PLATFORM_RADIUS;

    // Grounded Entry Shrine seated right on the Abyss terrain (no floating slab!)
    fill(abyss, { x: cx - r, y: py - 8, z: cz - r }, { x: cx + r, y: py, z: cz + r }, PLATFORM_BLOCK);
    fill(abyss, { x: cx - r, y: entryY, z: cz - r }, { x: cx + r, y: entryY + 8, z: cz + r }, "minecraft:air");
    // Decorative inner ring
    fill(abyss, { x: cx - 3, y: py, z: cz - 3 }, { x: cx + 3, y: py, z: cz + 3 }, "meridian:chiseled_abyssal_bricks");

    // 4 slate shrine pillars topped with Void Lanterns
    const corner = r - 1;
    for (const sx of [-corner, corner]) {
      for (const sz of [-corner, corner]) {
        fill(abyss, { x: cx + sx, y: entryY, z: cz + sz }, { x: cx + sx, y: entryY + 3, z: cz + sz }, "meridian:chiseled_abyssal_bricks");
        fill(abyss, { x: cx + sx, y: entryY + 4, z: cz + sz }, { x: cx + sx, y: entryY + 4, z: cz + sz }, "meridian:void_lantern");
      }
    }

    const gateZ = cz + GATE_OFFSET_Z;
    fill(abyss, { x: cx - 2, y: py, z: gateZ }, { x: cx + 2, y: py + 5, z: gateZ }, GATE_FRAME_BLOCK);
    try {
      fill(abyss, { x: cx - 1, y: entryY, z: gateZ }, { x: cx + 1, y: entryY + 3, z: gateZ }, portalPermutation("x"));
    } catch (error) {
      console.warn("[meridian] " + PORTAL_BLOCK_ID + " is not registered yet; return gate left as an open frame: " + error);
      fill(abyss, { x: cx - 1, y: entryY, z: gateZ }, { x: cx + 1, y: entryY + 3, z: gateZ }, "minecraft:air");
    }

    // Starter Abyss supply chest on the entry shrine
    try {
      const chestBlock = abyss.getBlock({ x: cx + 3, y: entryY, z: cz + 2 });
      if (chestBlock) {
        chestBlock.setType("minecraft:chest");
        const c = chestBlock.getComponent("minecraft:inventory")?.container;
        if (c) {
          c.setItem(0, new ItemStack("meridian:void_lantern", 2));
          c.setItem(1, new ItemStack("minecraft:echo_shard", 2));
          c.setItem(2, new ItemStack("minecraft:amethyst_shard", 4));
          c.setItem(3, new ItemStack("minecraft:torch", 16));
        }
      }
    } catch (e) {}
  });

  // Immediately cap the spawn shrine with a wide, solid low cavern roof BEFORE teleporting
  // so players NEVER see open sky or the sun on frame 1 (even before background chunk gen finishes).
  await buildSpawnCanopy(abyss, cx, cz, py);

  requestSkySeal(cx, cz);
  builtPlatforms.add(key);
  persistPlatforms();
}

async function buildSpawnCanopy(abyss, cx, cz, floorY) {
  const roofY = floorY + 23;
  const radii = [28, 16];
  for (const r of radii) {
    const areaId = "meridian_canopy_" + (++areaCounter);
    const from = { x: Math.floor(cx) - r, y: 0, z: Math.floor(cz) - r };
    const to = { x: Math.floor(cx) + r, y: 0, z: Math.floor(cz) + r };
    let created = false;
    try {
      await world.tickingAreaManager.createTickingArea(areaId, { dimension: abyss, from, to });
      created = true;
      // Underside petrified roots + thick fractured slate mass overhead (blocks sun & skylight completely)
      fill(abyss, { x: cx - r, y: roofY, z: cz - r }, { x: cx + r, y: roofY, z: cz + r }, "meridian:petrified_gloom_roots");
      fill(abyss, { x: cx - r, y: roofY + 1, z: cz - r }, { x: cx + r, y: roofY + 4, z: cz + r }, "meridian:fractured_slate");
      // Atmospheric hanging root stalactites + glowing bioluminescent ceiling nodes
      for (const [ox, oz, len] of [
        [-10, -8, 5], [10, -8, 4], [-11, 6, 6], [11, 7, 5],
        [-5, -13, 4], [6, -12, 6], [-6, 12, 5], [5, 13, 4],
      ]) {
        fill(abyss, { x: cx + ox, y: roofY - len, z: cz + oz }, { x: cx + ox, y: roofY - 1, z: cz + oz }, "meridian:petrified_gloom_roots");
      }
      for (const [gx, gz] of [
        [-8, -4], [8, -4], [-8, 8], [8, 8], [0, -10], [0, 10], [-14, 0], [14, 0], [0, 0],
      ]) {
        fill(abyss, { x: cx + gx, y: roofY, z: cz + gz }, { x: cx + gx, y: roofY, z: cz + gz }, "meridian:gloomstone");
      }
      return;
    } catch (error) {
      console.warn("[meridian] Spawn canopy radius " + r + " deferred: " + error);
    } finally {
      if (created) {
        try {
          world.tickingAreaManager.removeTickingArea(areaId);
        } catch (e) {}
      }
    }
  }
}

function readReturnPoint(player) {
  const raw = player.getDynamicProperty(RETURN_PROPERTY);
  if (typeof raw !== "string") {
    return undefined;
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    return undefined;
  }
}

function findAncientCityReturnSpot(dimension, x, z) {
  // The PRD targets Y=-50 in the Overworld. Never teleport into solid blocks:
  // search a small radius for a two-block air pocket with a solid floor.
  for (let radius = 0; radius <= 2; radius++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) {
          continue;
        }
        const bx = Math.floor(x) + dx;
        const bz = Math.floor(z) + dz;
        try {
          const feet = dimension.getBlock({ x: bx, y: -50, z: bz });
          const head = dimension.getBlock({ x: bx, y: -49, z: bz });
          const floor = dimension.getBlock({ x: bx, y: -51, z: bz });
          if (feet?.isAir && head?.isAir && floor && !floor.isAir &&
              floor.typeId !== "minecraft:water" && floor.typeId !== "minecraft:lava") {
            return { x: bx + 0.5, y: -50, z: bz + 0.5 };
          }
        } catch (error) {
          // An unloaded or out-of-bounds candidate is skipped.
        }
      }
    }
  }
  return undefined;
}

function lockTransit(player) {
  transitLocks.set(player.id, system.currentTick + TRANSIT_LOCK_TICKS);
  needsPortalExit.add(player.id);
}

// Runs the teleport with content-log evidence before, right after, and 20 ticks later.
function performTeleport(player, destination, dimension, label) {
  console.warn("[meridian] " + label + ": teleporting " + player.name + " to " + dimension.id + " (" + fmt(destination) + ") BEFORE");
  player.teleport(destination, { dimension: dimension });
  console.warn("[meridian] " + label + ": teleport call returned. Player reports " + player.dimension.id + " (" + fmt(player.location) + ") AFTER");
  lockTransit(player);
  const arrivedImmediately = player.dimension.id === dimension.id;
  system.runTimeout(() => {
    try {
      const arrived = player.dimension.id === dimension.id;
      console.warn(
        "[meridian] " + label + ": 20 ticks later player is in " + player.dimension.id + " (" + fmt(player.location) + "). " +
          (arrived ? "Teleport succeeded." : "Teleport DID NOT take effect.")
      );
    } catch (error) {
      console.warn("[meridian] " + label + ": post-check skipped: " + error);
    }
  }, 20);
  return arrivedImmediately;
}

export async function enterAbyss(player) {
  if (transitBusy.has(player.id)) {
    return false;
  }
  transitBusy.add(player.id);
  try {
    const abyss = getAbyss();
    if (!abyss) {
      player.sendMessage("§c[Abyss] The Ancient Abyss dimension is not registered. Enable the Beta APIs experiment.");
      return false;
    }

    const origin = player.location;
    // Reuse the world's seeded Abyss spawn anchor (random per world seed!) or create it on first entry.
    const storedAnchor = world.getDynamicProperty("meridian:abyss_spawn_anchor");
    let cx, cz;
    if (typeof storedAnchor === "string") {
      const a = getAbyssSpawnAnchor();
      cx = Math.floor(a.x);
      cz = Math.floor(a.z);
    } else {
      const spawnPt = getAbyssSpawnPoint(origin);
      cx = Math.floor(spawnPt.x);
      cz = Math.floor(spawnPt.z);
      setAbyssSpawnAnchor(cx, cz);
    }
    const info = getSurfaceInfo(cx, cz);
    const floorY = info.floorY;
    const entryY = floorY + 1;

    registerProtectedCenter(cx, cz);
    await buildPlatform(abyss, cx, cz, floorY);
    // If re-entering an older saved world whose spawn shrine pre-dated the low canopy, stamp it once.
    const canopyKey = "meridian:canopy_v3_" + cx + "_" + cz;
    if (world.getDynamicProperty(canopyKey) !== true) {
      await buildSpawnCanopy(abyss, cx, cz, floorY);
      world.setDynamicProperty(canopyKey, true);
    }

    player.setDynamicProperty(
      RETURN_PROPERTY,
      JSON.stringify({ d: player.dimension.id, x: origin.x, y: origin.y, z: origin.z, ax: cx + 0.5, az: cz + 0.5 })
    );
    console.warn("[meridian] enterAbyss: return point saved as " + player.dimension.id + " (" + fmt(origin) + ")");
    player.teleport(
      { x: cx + 0.5, y: entryY, z: cz + 0.5 },
      { dimension: abyss, facingLocation: { x: cx + 0.5, y: entryY + 1, z: cz + GATE_OFFSET_Z } }
    );
    if (player.dimension.id !== abyss.id) {
      console.warn("[meridian] enterAbyss: teleport call did not move the player into the Abyss.");
      return false;
    }
    lockTransit(player);
    player.sendMessage("§3[The Ancient Abyss v1.6.0]§r §7Biome: §f" + info.biome.replace(/_/g, " ") + " §7· Use §f/meridian:locate_structures §7to find villages & boss citadels.");
    system.runTimeout(() => {
      if (player.isValid) playAbyssArrivalCutscene(player, { x: cx + 0.5, y: entryY, z: cz + 0.5 });
    }, 15);
    void ensureTerrainAround(abyss, cx, cz, 1).catch((terrainError) => {
      console.warn("[meridian] Initial surrounding terrain generation deferred: " + terrainError);
    });
    return true;
  } catch (error) {
    console.warn("[meridian] enterAbyss failed: " + error);
    return false;
  } finally {
    transitBusy.delete(player.id);
  }
}

export async function leaveAbyss(player) {
  if (transitBusy.has(player.id)) {
    return false;
  }
  transitBusy.add(player.id);

  let destination;
  let destinationDimension;
  try {
    const stored = readReturnPoint(player);
    if (stored) {
      destinationDimension = world.getDimension(stored.d);
      destination = { x: stored.x, y: stored.y, z: stored.z };
      if (stored.d === OVERWORLD_ID) {
        try {
          const ancientCitySpot = await withLoadedArea(destinationDimension, stored.x, stored.z, async () =>
            findAncientCityReturnSpot(destinationDimension, stored.x, stored.z)
          );
          if (ancientCitySpot) {
            destination = ancientCitySpot;
            console.warn("[meridian] leaveAbyss: safe Y=-50 Overworld return spot found near the saved entry coordinates (" + fmt(destination) + ").");
          } else {
            console.warn("[meridian] leaveAbyss: no safe Y=-50 air pocket nearby; preserving the exact saved entry point instead.");
          }
        } catch (searchError) {
          console.warn("[meridian] leaveAbyss: Y=-50 return search failed; preserving the exact saved entry point: " + searchError);
        }
      }
      console.warn("[meridian] leaveAbyss: stored return point found: " + stored.d + " (" + fmt(destination) + ")");
    }
  } catch (error) {
    console.warn("[meridian] leaveAbyss: stored return point unusable: " + error);
    destination = undefined;
  }

  if (!destination) {
    destinationDimension = world.getDimension(OVERWORLD_ID);
    destination = world.getDefaultSpawnLocation();
    console.warn("[meridian] leaveAbyss: no return point, using Overworld default spawn (" + fmt(destination) + ")");
  }

  const teleportInNextTick = () =>
    new Promise((resolve) => {
      system.run(() => {
        try {
          resolve(performTeleport(player, destination, destinationDimension, "leaveAbyss"));
        } catch (error) {
          console.warn("[meridian] leaveAbyss: teleport threw: " + error);
          resolve(false);
        }
      });
    });

  try {
    let arrived = false;
    try {
      arrived = await withLoadedArea(destinationDimension, destination.x, destination.z, teleportInNextTick);
    } catch (areaError) {
      console.warn("[meridian] leaveAbyss: could not hold the destination chunk loaded, teleporting anyway: " + areaError);
      arrived = await teleportInNextTick();
    }
    return arrived;
  } finally {
    transitBusy.delete(player.id);
  }
}

function scanPortalContact() {
  const tick = system.currentTick;
  for (const player of world.getAllPlayers()) {
    try {
      if (transitBusy.has(player.id)) {
        continue;
      }
      const p = player.location;
      const bx = Math.floor(p.x);
      const by = Math.floor(p.y);
      const bz = Math.floor(p.z);
      const feet = player.dimension.getBlock({ x: bx, y: by, z: bz });
      const head = player.dimension.getBlock({ x: bx, y: by + 1, z: bz });
      const inside = feet?.typeId === PORTAL_BLOCK_ID || head?.typeId === PORTAL_BLOCK_ID;

      // The portal is a no-collision block, so its visual emitter is triggered by
      // the same contact poll used for transit. Throttle per player to avoid
      // spawning particles on every 5-tick scan.
      if (inside && tick - (portalParticleTicks.get(player.id) ?? -20) >= 20) {
        try {
          player.dimension.spawnParticle("meridian:abyssal_portal_particle", {
            x: p.x,
            y: p.y + 0.8,
            z: p.z
          });
          portalParticleTicks.set(player.id, tick);
        } catch (particleError) {
          console.warn("[meridian] Portal particle could not be spawned: " + particleError);
        }
      }

      if (needsPortalExit.has(player.id)) {
        if (!inside) {
          needsPortalExit.delete(player.id);
        }
        continue;
      }
      if ((transitLocks.get(player.id) ?? 0) > tick || !inside) {
        continue;
      }
      if (isInAbyss(player)) {
        // Check if stepping through the UNSEALED 7x6 Blast Gate inside the 60x60 Iron Survivor Arena!
        const distArenaGate = Math.hypot(p.x - SURVIVOR_ARENA_CENTER.x, p.z - (SURVIVOR_ARENA_CENTER.z - 29));
        if (distArenaGate < 12 && world.getDynamicProperty("meridian:herobrine_gate_sealed") === false) {
          transitBusy.add(player.id);
          lockTransit(player);
          void (async () => {
            try {
              const abyss = getAbyss();
              await ensureHollowThroneBuilt(abyss);
              const throne = getHollowThroneLocation();
              player.teleport(
                { x: throne.x, y: throne.y, z: throne.z + 56 },
                { dimension: abyss, facingLocation: { x: throne.x, y: throne.y + 3, z: throne.z - 2 } }
              );
              system.runTimeout(() => {
                if (player.isValid) playHerobrineDomainCutscene(player, throne);
              }, 12);
            } catch (e) {} finally {
              transitBusy.delete(player.id);
            }
          })();
          continue;
        }
        leaveAbyss(player);
      } else {
        enterAbyss(player);
      }
    } catch (error) {
      console.warn("[meridian] Portal scan skipped a player: " + error);
    }
  }
}

export function registerTransitCommands(customCommandRegistry) {
  const definitions = [
    {
      name: "meridian:abyss_enter",
      description: "Test transit: enter the Ancient Abyss using the 16:1 mapping.",
      run: (player) => {
        if (isInAbyss(player)) {
          return { status: CustomCommandStatus.Failure, message: "You are already in the Ancient Abyss." };
        }
        system.run(() => enterAbyss(player));
        return { status: CustomCommandStatus.Success, message: "Descending into the Ancient Abyss..." };
      },
    },
    {
      name: "meridian:abyss_leave",
      description: "Test transit: leave the Ancient Abyss.",
      run: (player) => {
        if (!isInAbyss(player)) {
          return { status: CustomCommandStatus.Failure, message: "You are not in the Ancient Abyss." };
        }
        system.run(() => leaveAbyss(player));
        return { status: CustomCommandStatus.Success, message: "Returning to the surface..." };
      },
    },
  ];

  for (const definition of definitions) {
    customCommandRegistry.registerCommand(
      {
        name: definition.name,
        description: definition.description,
        permissionLevel: CommandPermissionLevel.GameDirectors,
        cheatsRequired: true,
      },
      (origin) => {
        const player = origin.sourceEntity;
        if (!player || player.typeId !== "minecraft:player") {
          return { status: CustomCommandStatus.Failure, message: "This command must be run by a player." };
        }
        return definition.run(player);
      }
    );
  }
}

const ECHO_SHARD_ID = "minecraft:echo_shard";
const FRAME_BLOCK_ID = "minecraft:reinforced_deepslate";
const ECHO_CHARGE_TICKS = 30;
const ECHO_SHARD_COST = 1;
const echoCharging = new Set();

function heldItemAvailable(player, typeId, amount) {
  if (amount <= 0 || player.matches({ gameMode: GameMode.Creative })) {
    return true;
  }
  const container = player.getComponent(EntityComponentTypes.Inventory)?.container;
  if (!container) {
    return false;
  }
  const item = container.getItem(player.selectedSlotIndex);
  return !!item && item.typeId === typeId && item.amount >= amount;
}

function consumeHeldItem(player, typeId, amount, slotIndex) {
  if (amount <= 0 || player.matches({ gameMode: GameMode.Creative })) {
    return true;
  }
  const container = player.getComponent(EntityComponentTypes.Inventory)?.container;
  if (!container) {
    return false;
  }
  const slot = Number.isInteger(slotIndex) ? slotIndex : player.selectedSlotIndex;
  const item = container.getItem(slot);
  if (!item || item.typeId !== typeId || item.amount < amount) {
    return false;
  }
  if (item.amount > amount) {
    item.amount -= amount;
    container.setItem(slot, item);
  } else {
    container.setItem(slot, undefined);
  }
  return true;
}

function isOnCompleteRitualFrame(dimension, location) {
  // Check exact vanilla Ancient City frame (22x8) AND legacy 30x30 square frame.
  const SIZES = [[22, 8], [30, 30]];
  for (const [FW, FH] of SIZES) {
    for (const axis of ["x", "z"]) {
      const a = Math.floor(axis === "x" ? location.x : location.z);
      const fixed = Math.floor(axis === "x" ? location.z : location.x);
      const y = Math.floor(location.y);
      for (let a0 = a - FW + 1; a0 <= a; a0++) {
        for (let y0 = y - FH + 1; y0 <= y; y0++) {
          const onPerimeter = a === a0 || a === a0 + FW - 1 || y === y0 || y === y0 + FH - 1;
          if (!onPerimeter) continue;
          let complete = true;
          for (let i = 0; i < FW && complete; i++) {
            const low = axis === "x" ? { x: a0 + i, y: y0, z: fixed } : { x: fixed, y: y0, z: a0 + i };
            const high = axis === "x" ? { x: a0 + i, y: y0 + FH - 1, z: fixed } : { x: fixed, y: y0 + FH - 1, z: a0 + i };
            try {
              if (dimension.getBlock(low)?.typeId !== FRAME_BLOCK_ID ||
                  dimension.getBlock(high)?.typeId !== FRAME_BLOCK_ID) complete = false;
            } catch (error) { complete = false; }
          }
          for (let j = 0; j < FH && complete; j++) {
            const left = axis === "x" ? { x: a0, y: y0 + j, z: fixed } : { x: fixed, y: y0 + j, z: a0 };
            const right = axis === "x" ? { x: a0 + FW - 1, y: y0 + j, z: fixed } : { x: fixed, y: y0 + j, z: a0 + FW - 1 };
            try {
              if (dimension.getBlock(left)?.typeId !== FRAME_BLOCK_ID ||
                  dimension.getBlock(right)?.typeId !== FRAME_BLOCK_ID) complete = false;
            } catch (error) { complete = false; }
          }
          if (complete) {
            let interiorClear = true;
            for (let innerA = 1; innerA < FW - 1 && interiorClear; innerA++) {
              for (let innerY = 1; innerY < FH - 1; innerY++) {
                const interior = axis === "x"
                  ? { x: a0 + innerA, y: y0 + innerY, z: fixed }
                  : { x: fixed, y: y0 + innerY, z: a0 + innerA };
                try {
                  const block = dimension.getBlock(interior);
                  if (!block || (!block.isAir && block.typeId !== PORTAL_BLOCK_ID &&
                      block.typeId !== "minecraft:sculk_vein")) {
                    interiorClear = false;
                    break;
                  }
                } catch (error) {
                  interiorClear = false;
                  break;
                }
              }
            }
            if (interiorClear) return true;
          }
        }
      }
    }
  }
  return false;
}

function startEchoTransit(player, block) {
  if (echoCharging.has(player.id) || transitBusy.has(player.id)) {
    return;
  }
  if (!heldItemAvailable(player, ECHO_SHARD_ID, ECHO_SHARD_COST)) {
    return;
  }
  const shardSlot = player.selectedSlotIndex;
  echoCharging.add(player.id);

  const dimension = block.dimension;
  const center = { x: block.location.x + 0.5, y: block.location.y + 0.5, z: block.location.z + 0.5 };
  try {
    dimension.spawnParticle("minecraft:sonic_explosion", center);
    dimension.playSound("mob.warden.sonic_boom", center);
  } catch (error) {
    console.warn("[meridian] Echo Shard effects failed: " + error);
  }

  const pulse = system.runInterval(() => {
    try {
      dimension.spawnParticle("minecraft:dragon_breath_trail", center);
    } catch (error) {
      system.clearRun(pulse);
    }
  }, 5);

  system.runTimeout(async () => {
    system.clearRun(pulse);
    try {
      const succeeded = isInAbyss(player)
        ? await leaveAbyss(player)
        : await enterAbyss(player);
      if (succeeded) {
        // Consume only after the transit routine reports success, using the slot
        // captured when the charge began so switching the hotbar cannot bypass the cost.
        if (!consumeHeldItem(player, ECHO_SHARD_ID, ECHO_SHARD_COST, shardSlot)) {
          player.sendMessage("§e[Abyss] Transit succeeded, but the Echo Shard was not consumed because it is no longer in its original inventory slot.");
        }
      } else {
        player.sendMessage("§c[Abyss] Transit failed. Your Echo Shard was not consumed.");
      }
    } catch (error) {
      console.warn("[meridian] Echo Shard transit skipped: " + error);
      try {
        player.sendMessage("§c[Abyss] Transit failed. Your Echo Shard was not consumed.");
      } catch (messageError) {}
    } finally {
      echoCharging.delete(player.id);
    }
  }, ECHO_CHARGE_TICKS);
}

export function initTransit() {
  world.afterEvents.worldLoad.subscribe(() => {
    loadPlatforms();
    world.afterEvents.playerLeave.subscribe((event) => {
      transitLocks.delete(event.playerId);
      transitBusy.delete(event.playerId);
      needsPortalExit.delete(event.playerId);
      echoCharging.delete(event.playerId);
      portalParticleTicks.delete(event.playerId);
    });
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      if (event.block.typeId !== FRAME_BLOCK_ID || event.itemStack?.typeId !== ECHO_SHARD_ID) {
        return;
      }
      if (!isOnCompleteRitualFrame(event.block.dimension, event.block.location)) {
        event.player.sendMessage("§c[Abyss] The Echo Shard only responds to a complete Ancient City (22×8) or 30×30 Reinforced Deepslate gate.");
        return;
      }
      event.cancel = true;
      if (event.isFirstEvent) {
        const player = event.player;
        const block = event.block;
        system.run(() => startEchoTransit(player, block));
      }
    });
    system.runInterval(scanPortalContact, PORTAL_SCAN_INTERVAL_TICKS);
  });
}
