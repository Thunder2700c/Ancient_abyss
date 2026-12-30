// behavior_pack/scripts/ritual.js
// v2.3.0 — Standalone Buildable Abyssal Conduit Gate (100% independent of Ancient Cities / The Sift!).
//
// PLAYER-BUILDABLE LAYOUT (X or Z axis — facing any direction):
//   y+4: [O] [O] [O] [O] [O]    O = minecraft:crying_obsidian
//   y+3: [O]  .   .   .  [O]    A = meridian:sculk_altar
//   y+2: [O]  .   .   .  [O]    . = 3x3 meridian:abyssal_portal interior
//   y+1: [O]  .   .   .  [O]
//   y+0: [O] [O] [A] [O] [O]    (2 Crying Obsidian left + Sculk Altar + 2 Crying Obsidian right!)
//
// Plus 4 minecraft:chiseled_deepslate pedestals within 12 blocks (e.g. beside/around the gate),
// each slotted with 1 meridian:null_core (glows as meridian:null_core_block).
//
// ONE-TIME DRAGON EGG ATTUNEMENT:
// - The FIRST ignition in the world requires placing minecraft:dragon_egg on top of the Sculk Altar.
//   The Egg is NEVER consumed — on ignition it safely returns to the player's inventory (or drops
//   beside the altar if full), and meridian:abyss_egg_attuned becomes true.
// - After that, ANY built Conduit Gate can be activated/re-lit WITHOUT the Dragon Egg (just tap the
//   Sculk Altar with 4 slotted Null Core pedestals nearby, or right-click with an Echo Shard to re-light
//   an attuned gate!).

import {
  world,
  system,
  BlockVolume,
  ItemStack,
  CommandPermissionLevel,
  CustomCommandStatus,
  EntityComponentTypes,
  GameMode,
} from "@minecraft/server";
import { portalPermutation } from "./transit.js";

const ALTAR_ID = "meridian:sculk_altar";
const PEDESTAL_ID = "minecraft:chiseled_deepslate";
const CORE_ITEM = "meridian:null_core";
const CORE_MARKER = "meridian:null_core_block";
const EGG_ID = "minecraft:dragon_egg";
const FRAME_ID = "minecraft:crying_obsidian";
const ECHO_SHARD_ID = "minecraft:echo_shard";
const PORTAL_ID = "meridian:abyssal_portal";

const PEDESTALS_REQUIRED = 4;
const PEDESTAL_RADIUS = 12;
const PEDESTAL_VERTICAL = 6;
const EFFECT_RADIUS = 32;
const BEAM_TICKS = 50;
const DARKNESS_TICKS = 80;
const FILL_DELAY_TICKS = 16;

const CORES_PROPERTY = "meridian:ritual_cores";
const ALTARS_PROPERTY = "meridian:ritual_altars";
const EGG_ATTUNED_PROP = "meridian:abyss_egg_attuned";

const coreKeys = new Set();
const ignitedAltars = new Set();
const busyAltars = new Set();

function loadSet(property, target) {
  const raw = world.getDynamicProperty(property);
  if (typeof raw !== "string") return;
  try {
    for (const key of JSON.parse(raw)) target.add(key);
  } catch (error) {
    console.warn("[meridian] Ritual registry " + property + " was unreadable and has been reset.");
  }
}

function saveSet(property, source) {
  world.setDynamicProperty(property, JSON.stringify(Array.from(source)));
}

function keyOf(dimensionId, x, y, z) {
  return dimensionId + "|" + x + "|" + y + "|" + z;
}

function parseKey(key) {
  const parts = key.split("|");
  return { dimensionId: parts[0], x: Number(parts[1]), y: Number(parts[2]), z: Number(parts[3]) };
}

function safeBlock(dimension, location) {
  try { return dimension.getBlock(location); } catch (e) { return undefined; }
}

function tell(player, message) {
  try { player?.sendMessage(message); } catch (e) {}
}

function isEggAttuned() {
  return world.getDynamicProperty(EGG_ATTUNED_PROP) === true;
}

function consumeHeldItem(player, expectedId) {
  if (!player || player.matches({ gameMode: GameMode.Creative })) return true;
  const container = player.getComponent(EntityComponentTypes.Inventory)?.container;
  if (!container) return false;
  const slot = player.selectedSlotIndex;
  const item = container.getItem(slot);
  if (!item || item.typeId !== expectedId || item.amount < 1) return false;
  if (item.amount > 1) {
    item.amount -= 1;
    container.setItem(slot, item);
  } else {
    container.setItem(slot, undefined);
  }
  return true;
}

function returnDragonEggSafely(dimension, altar, player) {
  const eggPos = { x: altar.x, y: altar.y + 1, z: altar.z };
  const eggBlock = safeBlock(dimension, eggPos);
  if (eggBlock?.typeId !== EGG_ID) return;
  try { eggBlock.setType("minecraft:air"); } catch (e) {}
  try {
    const stack = new ItemStack(EGG_ID, 1);
    const inv = player?.getComponent(EntityComponentTypes.Inventory)?.container;
    if (inv) {
      const leftover = inv.addItem(stack);
      if (!leftover) {
        tell(player, "§5[Ritual]§r §dThe Dragon Egg returns safely to your pack — the Conduit remembers it forever!");
        return;
      }
    }
    dimension.spawnItem(stack, { x: altar.x + 0.5, y: altar.y + 1.2, z: altar.z + 1.5 });
    tell(player, "§5[Ritual]§r §dThe Dragon Egg drops safely beside the gate — future gates need NO Egg!");
  } catch (e) {}
}

// Detect our exact player-buildable 5x5 Conduit Gate centered on meridian:sculk_altar:
// Base: [O][O][A][O][O] (2 crying obsidian left + 2 right), sides & top: crying obsidian,
// Interior: 3x3 opening (allows air, existing portal, sculk_vein, or the center Dragon Egg!).
function detectConduitGate(dimension, altar) {
  const ax = altar.x;
  const ay = altar.y;
  const az = altar.z;
  for (const axis of ["x", "z"]) {
    let valid = true;
    const at = (off, dy) => (axis === "x"
      ? { x: ax + off, y: ay + dy, z: az }
      : { x: ax, y: ay + dy, z: az + off });

    // Base row: 2 crying obsidian on each side of the central Sculk Altar
    for (const off of [-2, -1, 1, 2]) {
      if (safeBlock(dimension, at(off, 0))?.typeId !== FRAME_ID) { valid = false; break; }
    }
    // Side walls (y+1..y+3)
    for (let dy = 1; dy <= 3 && valid; dy++) {
      for (const off of [-2, 2]) {
        if (safeBlock(dimension, at(off, dy))?.typeId !== FRAME_ID) { valid = false; break; }
      }
    }
    // Top bar (y+4, -2..+2)
    for (let off = -2; off <= 2 && valid; off++) {
      if (safeBlock(dimension, at(off, 4))?.typeId !== FRAME_ID) { valid = false; break; }
    }
    if (!valid) continue;

    // 3x3 clear interior (offset -1..+1, y+1..+3)
    let clear = true;
    for (let off = -1; off <= 1 && clear; off++) {
      for (let dy = 1; dy <= 3; dy++) {
        const b = safeBlock(dimension, at(off, dy));
        if (!b) { clear = false; break; }
        const isEggCenter = off === 0 && dy === 1 && b.typeId === EGG_ID;
        if (!b.isAir && b.typeId !== PORTAL_ID && b.typeId !== "minecraft:sculk_vein" && !isEggCenter) {
          clear = false;
          break;
        }
      }
    }
    if (!clear) continue;

    const from = axis === "x" ? { x: ax - 1, y: ay + 1, z: az } : { x: ax, y: ay + 1, z: az - 1 };
    const to = axis === "x" ? { x: ax + 1, y: ay + 3, z: az } : { x: ax, y: ay + 3, z: az + 1 };
    return { from, to, axis };
  }
  return undefined;
}

function findAltarNear(dimension, origin) {
  for (let dy = -PEDESTAL_VERTICAL; dy <= PEDESTAL_VERTICAL; dy++) {
    for (let dx = -PEDESTAL_RADIUS; dx <= PEDESTAL_RADIUS; dx++) {
      for (let dz = -PEDESTAL_RADIUS; dz <= PEDESTAL_RADIUS; dz++) {
        const block = safeBlock(dimension, { x: origin.x + dx, y: origin.y + dy, z: origin.z + dz });
        if (block?.typeId === ALTAR_ID) return block.location;
      }
    }
  }
  return undefined;
}

function slotCore(player, pedestal) {
  const above = pedestal.above();
  if (!above?.isAir) {
    tell(player, "§5[Ritual]§r §7Something blocks the pedestal.");
    return;
  }
  const dimension = pedestal.dimension;
  const key = keyOf(dimension.id, pedestal.location.x, pedestal.location.y, pedestal.location.z);
  if (coreKeys.has(key)) return;

  above.setType(CORE_MARKER);
  consumeHeldItem(player, CORE_ITEM);
  coreKeys.add(key);
  saveSet(CORES_PROPERTY, coreKeys);
  try {
    dimension.spawnParticle("minecraft:dragon_breath_trail", {
      x: above.location.x + 0.5,
      y: above.location.y + 0.5,
      z: above.location.z + 0.5,
    });
    dimension.playSound("beacon.activate", above.location);
  } catch (e) {}
  tell(player, "§5[Ritual]§r §7The Null Core locks into the Chiseled Deepslate pedestal.");

  const altar = findAltarNear(dimension, pedestal.location);
  if (altar) void tryIgnite(dimension, altar, player, false);
}

function collectPedestals(dimension, altar) {
  const found = [];
  let dirty = false;
  for (const key of Array.from(coreKeys)) {
    const p = parseKey(key);
    if (p.dimensionId !== dimension.id) continue;
    if (Math.abs(p.x - altar.x) > PEDESTAL_RADIUS || Math.abs(p.z - altar.z) > PEDESTAL_RADIUS || Math.abs(p.y - altar.y) > PEDESTAL_VERTICAL) {
      continue;
    }
    const base = safeBlock(dimension, { x: p.x, y: p.y, z: p.z });
    const top = safeBlock(dimension, { x: p.x, y: p.y + 1, z: p.z });
    if (!base || !top) continue;
    if (base.typeId === PEDESTAL_ID && top.typeId === CORE_MARKER) {
      found.push({ x: p.x, y: p.y, z: p.z });
    } else {
      coreKeys.delete(key);
      dirty = true;
    }
  }
  if (dirty) saveSet(CORES_PROPERTY, coreKeys);
  return found;
}

function drawBeams(dimension, from, to) {
  const start = { x: from.x + 0.5, y: from.y + 1.5, z: from.z + 0.5 };
  const end = { x: to.x + 0.5, y: to.y + 1.5, z: to.z + 0.5 };
  const length = Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z);
  const steps = Math.max(1, Math.ceil(length));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    try {
      dimension.spawnParticle("minecraft:dragon_breath_trail", {
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
        z: start.z + (end.z - start.z) * t,
      });
    } catch (e) {
      return;
    }
  }
}

async function tryIgnite(dimension, altar, player, viaEchoShard = false) {
  const altarKey = keyOf(dimension.id, altar.x, altar.y, altar.z);
  if (busyAltars.has(altarKey)) return;

  const frame = detectConduitGate(dimension, altar);
  if (!frame) {
    tell(
      player,
      "§5[Conduit Gate]§r §7Build a §f5×5 Crying Obsidian§7 frame with §bSculk Altar§7 at the bottom center (2 Crying Obsidian left & right, empty 3×3 opening)."
    );
    return;
  }

  // Check if portal is already lit in this exact frame
  const midPortal = safeBlock(dimension, {
    x: Math.floor((frame.from.x + frame.to.x) * 0.5),
    y: altar.y + 2,
    z: Math.floor((frame.from.z + frame.to.z) * 0.5),
  });
  if (midPortal?.typeId === PORTAL_ID) {
    tell(player, "§5[Conduit Gate]§r §7This Abyssal Conduit is already open.");
    return;
  }

  const attuned = isEggAttuned();
  const hasEgg = safeBlock(dimension, { x: altar.x, y: altar.y + 1, z: altar.z })?.typeId === EGG_ID;

  // FIRST ignition in the world requires the Dragon Egg once!
  if (!attuned && !hasEgg) {
    tell(player, "§5[Conduit Gate]§r §7First ignition requires placing the §5Dragon Egg§7 on top of the Sculk Altar (returned safely after lighting!).");
    return;
  }

  const pedestals = collectPedestals(dimension, altar);
  // Require 4 Null Cores for first attunement (or when not using an Echo Shard on an already-attuned world!)
  if (!attuned && pedestals.length < PEDESTALS_REQUIRED) {
    tell(player, "§5[Conduit Gate]§r §7Null Cores slotted: §f" + pedestals.length + "/" + PEDESTALS_REQUIRED + "§7 (place 4 Chiseled Deepslate within 12 blocks and tap each with a Null Core).");
    return;
  }
  if (attuned && !viaEchoShard && !hasEgg && pedestals.length < PEDESTALS_REQUIRED) {
    tell(player, "§5[Conduit Gate]§r §7Egg already attuned! Slot §f4 Null Cores§7 nearby OR tap the Altar with §b1 Echo Shard§7 to re-ignite without the Egg.");
    return;
  }

  if (viaEchoShard && attuned && !consumeHeldItem(player, ECHO_SHARD_ID)) {
    tell(player, "§c[Conduit Gate]§r §7Hold an Echo Shard to re-ignite.");
    return;
  }

  busyAltars.add(altarKey);
  const center = { x: altar.x + 0.5, y: altar.y + 1.5, z: altar.z + 0.5 };
  const beamTimer = system.runInterval(() => {
    for (const pedestal of pedestals) drawBeams(dimension, pedestal, altar);
  }, 4);

  system.runTimeout(() => {
    system.clearRun(beamTimer);
    for (const nearby of dimension.getPlayers({ location: center, maxDistance: EFFECT_RADIUS })) {
      nearby.addEffect("darkness", DARKNESS_TICKS, { amplifier: 0, showParticles: false });
    }
    try {
      dimension.spawnParticle("minecraft:sonic_explosion", center);
      dimension.playSound("mob.warden.roar", center, { volume: 3.5, pitch: 0.5 });
    } catch (e) {}

    system.runTimeout(() => {
      try {
        // Safely return the Dragon Egg before filling the 3x3 opening!
        if (hasEgg) returnDragonEggSafely(dimension, altar, player);
        dimension.fillBlocks(new BlockVolume(frame.from, frame.to), portalPermutation(frame.axis));
        if (!attuned) {
          world.setDynamicProperty(EGG_ATTUNED_PROP, true);
          world.sendMessage("§3§l[CONDUIT ATTUNED]§r §dThe Dragon Egg's echo is bound — future Abyssal Gates no longer need the Egg!");
        }
        ignitedAltars.add(altarKey);
        saveSet(ALTARS_PROPERTY, ignitedAltars);
        dimension.playSound("mob.warden.sonic_boom", center, { volume: 3.5 });
      } catch (error) {
        console.warn("[meridian] Could not fill the Conduit Gate with " + PORTAL_ID + ": " + error);
      } finally {
        busyAltars.delete(altarKey);
      }
    }, FILL_DELAY_TICKS);
  }, BEAM_TICKS);
}

async function refreshPortal(player) {
  const dimension = player.dimension;
  const altar = findAltarNear(dimension, {
    x: Math.floor(player.location.x),
    y: Math.floor(player.location.y),
    z: Math.floor(player.location.z),
  });
  if (!altar) {
    tell(player, "§5[Conduit Gate]§r §7No Sculk Altar found within " + PEDESTAL_RADIUS + " blocks of you.");
    return;
  }
  const frame = detectConduitGate(dimension, altar);
  if (!frame) {
    tell(player, "§5[Conduit Gate]§r §7Sculk Altar found, but the 5×5 Crying Obsidian frame is incomplete.");
    return;
  }
  try {
    dimension.fillBlocks(new BlockVolume(frame.from, frame.to), portalPermutation(frame.axis));
    tell(player, "§5[Conduit Gate]§r §7Portal re-aligned to the frame (axis " + frame.axis + ").");
  } catch (error) {
    tell(player, "§5[Conduit Gate]§r §7Could not refill the gate: " + error);
  }
}

export function registerRitualCommands(customCommandRegistry) {
  customCommandRegistry.registerCommand(
    {
      name: "meridian:portal_refresh",
      description: "Re-fill the nearest Abyssal Conduit Gate with correctly oriented portal blocks.",
      permissionLevel: CommandPermissionLevel.GameDirectors,
      cheatsRequired: true,
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (!player || player.typeId !== "minecraft:player") {
        return { status: CustomCommandStatus.Failure, message: "This command must be run by a player." };
      }
      system.run(() => refreshPortal(player));
      return { status: CustomCommandStatus.Success, message: "Aligning the Conduit Gate..." };
    }
  );
}

export function initRitual() {
  world.afterEvents.worldLoad.subscribe(() => {
    loadSet(CORES_PROPERTY, coreKeys);
    loadSet(ALTARS_PROPERTY, ignitedAltars);

    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      const { block, player, itemStack } = event;
      if (block.typeId === PEDESTAL_ID && itemStack?.typeId === CORE_ITEM) {
        event.cancel = true;
        if (event.isFirstEvent) system.run(() => slotCore(player, block));
        return;
      }
      if (block.typeId === ALTAR_ID && event.isFirstEvent) {
        const useEcho = itemStack?.typeId === ECHO_SHARD_ID;
        if (!itemStack || useEcho) {
          event.cancel = true;
          const dim = block.dimension;
          const loc = block.location;
          system.run(() => { void tryIgnite(dim, loc, player, useEcho); });
        }
        return;
      }
      if (block.typeId === EGG_ID) {
        const below = block.below();
        if (below?.typeId === ALTAR_ID) {
          event.cancel = true;
          if (event.isFirstEvent) {
            const dim = block.dimension;
            const loc = below.location;
            system.run(() => { void tryIgnite(dim, loc, player, false); });
          }
        }
      }
    });

    world.afterEvents.playerPlaceBlock.subscribe((event) => {
      if (event.block.typeId !== EGG_ID) return;
      const below = event.block.below();
      if (below?.typeId === ALTAR_ID) {
        void tryIgnite(event.block.dimension, below.location, event.player, false);
      }
    });
  });
}
