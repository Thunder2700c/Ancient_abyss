// behavior_pack/scripts/ritual.js
// v2.6.0 — The Spiral Abyss: True Buildable 7x7 Octagonal Celestial Conduit Gate
// (100% independent of vanilla Ancient Cities / The Sift 2027!).
//
// EXACT BUILDABLE 7x7 OCTAGONAL LAYOUT (X or Z axis — facing any direction):
//   y+6:        [O] [C] [O]          O = minecraft:crying_obsidian (16 blocks)
//   y+5:     [O] .   .   . [O]       C = minecraft:chiseled_deepslate (3 frame accents; Crying Obs also accepted)
//   y+4:  [O] .  .   .   .  . [O]    A = meridian:sculk_altar (bottom center, craftable!)
//   y+3:  [O] .  .   .   .  . [O]    . = 21-block rounded octagonal meridian:abyssal_portal!
//   y+2:  [O] .  .   .   .  . [O]
//   y+1:     [O] .   .   . [O]
//   y+0:  [C][O][O] [A] [O][O][C]    (2 Crying Obsidian left + Sculk Altar + 2 right!)
//
// Plus 4 minecraft:chiseled_deepslate pedestals within 12 blocks slotted with meridian:null_core.
// On ignition:
//  - Double-helix starlight vortex particles + ascending amethyst/beacon/warden harmonic chime chord.
//  - The 4 Null Core pedestals float 1 block into midair (once!) with orbiting starlight beams.
//  - First ignition requires minecraft:dragon_egg on the Sculk Altar; it returns safely to the
//    player's pack/ground and sets meridian:abyss_egg_attuned = true so future gates need NO Egg!

import {
  world,
  system,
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
const EFFECT_RADIUS = 36;
const BEAM_TICKS = 64;
const DARKNESS_TICKS = 80;
const FILL_DELAY_TICKS = 16;
const VORTEX_INTERVAL_TICKS = 8;

const CORES_PROPERTY = "meridian:ritual_cores";
const ALTARS_PROPERTY = "meridian:ritual_altars";
const EGG_ATTUNED_PROP = "meridian:abyss_egg_attuned";

const coreKeys = new Set();
const ignitedAltars = new Set();
const busyAltars = new Set();
let vortexTick = 0;

// 7x7 Spiral Octagon frame offsets relative to Sculk Altar (0, 0)
const FRAME_CRYING_REQUIRED = [
  [-2, 0], [-1, 0], [1, 0], [2, 0],
  [-2, 1], [2, 1],
  [-3, 2], [3, 2],
  [-3, 3], [3, 3],
  [-3, 4], [3, 4],
  [-2, 5], [2, 5],
  [-1, 6], [1, 6],
];
const FRAME_ACCENT_SLOTS = [[-3, 0], [3, 0], [0, 6]]; // Chiseled Deepslate OR Crying Obsidian

// 21-block rounded octagonal portal opening
const PORTAL_INTERIOR = [
  [-1, 1], [0, 1], [1, 1],
  [-2, 2], [-1, 2], [0, 2], [1, 2], [2, 2],
  [-2, 3], [-1, 3], [0, 3], [1, 3], [2, 3],
  [-2, 4], [-1, 4], [0, 4], [1, 4], [2, 4],
  [-1, 5], [0, 5], [1, 5],
];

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
  try {
    const raw = JSON.stringify(Array.from(source));
    if (raw.length <= 28000) world.setDynamicProperty(property, raw);
  } catch (e) {}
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
  const eggBlock = safeBlock(dimension, { x: altar.x, y: altar.y + 1, z: altar.z });
  if (eggBlock?.typeId !== EGG_ID) return;
  try { eggBlock.setType("minecraft:air"); } catch (e) {}
  try {
    const stack = new ItemStack(EGG_ID, 1);
    const inv = player?.getComponent(EntityComponentTypes.Inventory)?.container;
    if (inv) {
      const leftover = inv.addItem(stack);
      if (!leftover) {
        tell(player, "§3[Spiral Abyss]§r §dThe Dragon Egg returns safely to your pack — future rings need NO Egg!");
        return;
      }
    }
    dimension.spawnItem(stack, { x: altar.x + 0.5, y: altar.y + 1.2, z: altar.z + 1.5 });
    tell(player, "§3[Spiral Abyss]§r §dThe Dragon Egg drops safely beside the ring — future rings need NO Egg!");
  } catch (e) {}
}

function detectSpiralGate(dimension, altar) {
  const ax = altar.x;
  const ay = altar.y;
  const az = altar.z;
  for (const axis of ["x", "z"]) {
    const at = (off, dy) => (axis === "x"
      ? { x: ax + off, y: ay + dy, z: az }
      : { x: ax, y: ay + dy, z: az + off });

    let valid = true;
    for (const [off, dy] of FRAME_CRYING_REQUIRED) {
      if (safeBlock(dimension, at(off, dy))?.typeId !== FRAME_ID) { valid = false; break; }
    }
    for (const [off, dy] of FRAME_ACCENT_SLOTS) {
      if (!valid) break;
      const id = safeBlock(dimension, at(off, dy))?.typeId;
      if (id !== PEDESTAL_ID && id !== FRAME_ID) valid = false;
    }
    if (!valid) continue;

    let clear = true;
    const cells = [];
    for (const [off, dy] of PORTAL_INTERIOR) {
      const pos = at(off, dy);
      const b = safeBlock(dimension, pos);
      if (!b) { clear = false; break; }
      const isEggCenter = off === 0 && dy === 1 && b.typeId === EGG_ID;
      if (!b.isAir && b.typeId !== PORTAL_ID && b.typeId !== "minecraft:sculk_vein" && !isEggCenter) {
        clear = false;
        break;
      }
      cells.push(pos);
    }
    if (!clear) continue;

    return { cells, axis };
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

function isFrameAccentOfSpiralRing(dimension, pos) {
  // Exact check for the 3 frame accents [-3,0], [+3,0], and [0,+6] relative to meridian:sculk_altar
  // (avoids blocking pedestals placed 3 blocks directly in front of the gate!)
  const sideChecks = [
    [3, 0, 1, 0, 2, 0],
    [-3, 0, -1, 0, -2, 0],
    [0, 3, 0, 1, 0, 2],
    [0, -3, 0, -1, 0, -2],
  ];
  for (const [ax, az, c1x, c1z, c2x, c2z] of sideChecks) {
    if (
      safeBlock(dimension, { x: pos.x + ax, y: pos.y, z: pos.z + az })?.typeId === ALTAR_ID &&
      safeBlock(dimension, { x: pos.x + c1x, y: pos.y, z: pos.z + c1z })?.typeId === FRAME_ID &&
      safeBlock(dimension, { x: pos.x + c2x, y: pos.y, z: pos.z + c2z })?.typeId === FRAME_ID
    ) {
      return true;
    }
  }
  if (
    safeBlock(dimension, { x: pos.x, y: pos.y - 6, z: pos.z })?.typeId === ALTAR_ID &&
    (
      (safeBlock(dimension, { x: pos.x - 1, y: pos.y, z: pos.z })?.typeId === FRAME_ID &&
        safeBlock(dimension, { x: pos.x + 1, y: pos.y, z: pos.z })?.typeId === FRAME_ID) ||
      (safeBlock(dimension, { x: pos.x, y: pos.y, z: pos.z - 1 })?.typeId === FRAME_ID &&
        safeBlock(dimension, { x: pos.x, y: pos.y, z: pos.z + 1 })?.typeId === FRAME_ID)
    )
  ) {
    return true;
  }
  return false;
}

function slotCore(player, pedestal, heldItemId = CORE_ITEM) {
  const dimension = pedestal.dimension;
  if (isFrameAccentOfSpiralRing(dimension, pedestal.location)) {
    tell(player, "§3[Spiral Abyss]§r §7Place §f4 separate Chiseled Deepslate§7 pedestals within 12 blocks — not on the ring frame itself!");
    return;
  }
  const above = pedestal.above();
  if (!above?.isAir) {
    tell(player, "§3[Spiral Abyss]§r §7Something blocks the pedestal.");
    return;
  }
  const key = keyOf(dimension.id, pedestal.location.x, pedestal.location.y, pedestal.location.z);
  if (coreKeys.has(key)) return;

  // Consume BEFORE placing so switching slots mid-tick can never dupe Null Cores!
  if (!consumeHeldItem(player, heldItemId)) {
    tell(player, "§c[Spiral Abyss]§r §7Hold a Null Core to slot onto the pedestal.");
    return;
  }
  above.setType(CORE_MARKER);
  coreKeys.add(key);
  saveSet(CORES_PROPERTY, coreKeys);
  try {
    dimension.spawnParticle("meridian:marine_snow", {
      x: above.location.x + 0.5,
      y: above.location.y + 0.6,
      z: above.location.z + 0.5,
    });
    dimension.playSound("block.amethyst_block.chime", above.location, { volume: 1.2, pitch: 1.15 });
  } catch (e) {}
  tell(player, "§3[Spiral Abyss]§r §bA starlight Null Core locks onto the pedestal.");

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

// Elevate grounded Null Core pedestals 1 block into midair (once!) with starlight bursts
function floatConstellationPedestals(dimension, pedestals) {
  let updated = false;
  const result = [];
  for (const p of pedestals) {
    const below = safeBlock(dimension, { x: p.x, y: p.y - 1, z: p.z });
    const destCore = safeBlock(dimension, { x: p.x, y: p.y + 2, z: p.z });
    const alreadyFloating = below?.isAir;
    if (!alreadyFloating && destCore?.isAir && !isFrameAccentOfSpiralRing(dimension, p)) {
      try {
        dimension.getBlock({ x: p.x, y: p.y + 1, z: p.z })?.setType(PEDESTAL_ID);
        destCore.setType(CORE_MARKER);
        dimension.getBlock({ x: p.x, y: p.y, z: p.z })?.setType("minecraft:air");
        coreKeys.delete(keyOf(dimension.id, p.x, p.y, p.z));
        coreKeys.add(keyOf(dimension.id, p.x, p.y + 1, p.z));
        updated = true;
        result.push({ x: p.x, y: p.y + 1, z: p.z });
        dimension.spawnParticle("meridian:marine_snow", { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 });
        dimension.spawnParticle("minecraft:dragon_breath_trail", { x: p.x + 0.5, y: p.y + 0.9, z: p.z + 0.5 });
        continue;
      } catch (e) {}
    }
    result.push(p);
  }
  if (updated) saveSet(CORES_PROPERTY, coreKeys);
  return result;
}

function drawConstellationBeams(dimension, pedestals, altar, phase) {
  const cx = altar.x + 0.5;
  const cy = altar.y + 3.5;
  const cz = altar.z + 0.5;
  for (const p of pedestals) {
    const sx = p.x + 0.5;
    const sy = p.y + 1.5;
    const sz = p.z + 0.5;
    const dist = Math.hypot(cx - sx, cy - sy, cz - sz);
    const steps = Math.max(2, Math.ceil(dist));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      try {
        dimension.spawnParticle(
          s % 2 === 0 ? "minecraft:dragon_breath_trail" : "meridian:marine_snow",
          { x: sx + (cx - sx) * t, y: sy + (cy - sy) * t + Math.sin(t * Math.PI) * 0.6, z: sz + (cz - sz) * t }
        );
      } catch (e) { return; }
    }
  }
  // Double-helix starlight spiral ascending across the 7x7 octagonal mirror!
  for (let i = 0; i < 6; i++) {
    const a = phase * 0.45 + (i * Math.PI) / 3;
    const r = 1.9 + Math.sin(phase * 0.25 + i) * 0.45;
    try {
      dimension.spawnParticle("meridian:marine_snow", {
        x: cx + Math.cos(a) * r,
        y: cy + Math.sin(a * 0.9) * 1.8,
        z: cz + Math.sin(a) * r,
      });
    } catch (e) {}
  }
}

function playHarmonicChord(dimension, center) {
  const notes = [
    [0, "block.amethyst_block.chime", 1.2, 0.72],
    [10, "block.amethyst_block.chime", 1.3, 0.95],
    [20, "block.amethyst_block.chime", 1.4, 1.20],
    [32, "beacon.activate", 1.5, 1.0],
    [48, "block.amethyst_block.chime", 1.6, 1.50],
  ];
  for (const [delay, sound, vol, pitch] of notes) {
    system.runTimeout(() => {
      try { dimension.playSound(sound, center, { volume: vol, pitch }); } catch (e) {}
    }, delay);
  }
}

async function tryIgnite(dimension, altar, player, viaEchoShard = false) {
  const altarKey = keyOf(dimension.id, altar.x, altar.y, altar.z);
  if (busyAltars.has(altarKey)) return;

  const frame = detectSpiralGate(dimension, altar);
  if (!frame) {
    tell(
      player,
      "§3[Spiral Abyss]§r §7Build the §f7×7 Octagonal Ring§7 of Crying Obsidian centered on §bSculk Altar§7 (2 left + 2 right, beveled corners, Chiseled Deepslate cap & base corners). See §f/meridian:guide§7."
    );
    return;
  }

  const midPortal = safeBlock(dimension, { x: altar.x, y: altar.y + 3, z: altar.z });
  if (midPortal?.typeId === PORTAL_ID) {
    tell(player, "§3[Spiral Abyss]§r §7This Spiral Ring is already open.");
    return;
  }

  const attuned = isEggAttuned();
  const hasEgg = safeBlock(dimension, { x: altar.x, y: altar.y + 1, z: altar.z })?.typeId === EGG_ID;

  if (!attuned && !hasEgg) {
    tell(player, "§3[Spiral Abyss]§r §7First awakening requires the §5Dragon Egg§7 atop the Sculk Altar (returned safely after opening!).");
    return;
  }

  let pedestals = collectPedestals(dimension, altar);
  if (!attuned && pedestals.length < PEDESTALS_REQUIRED) {
    tell(player, "§3[Spiral Abyss]§r §7Null Cores slotted: §f" + pedestals.length + "/" + PEDESTALS_REQUIRED + "§7 (4 Chiseled Deepslate pedestals within 12 blocks).");
    return;
  }
  if (attuned && !viaEchoShard && !hasEgg && pedestals.length < PEDESTALS_REQUIRED) {
    tell(player, "§3[Spiral Abyss]§r §7Egg already attuned! Slot §f4 Null Cores§7 nearby OR tap the Altar with §b1 Echo Shard§7 to re-open without the Egg.");
    return;
  }

  if (viaEchoShard && attuned && !consumeHeldItem(player, ECHO_SHARD_ID)) {
    tell(player, "§c[Spiral Abyss]§r §7Hold an Echo Shard to re-open.");
    return;
  }

  busyAltars.add(altarKey);
  const center = { x: altar.x + 0.5, y: altar.y + 3.5, z: altar.z + 0.5 };
  playHarmonicChord(dimension, center);

  // Elevate grounded pedestals into floating constellation stars!
  if (pedestals.length > 0) {
    pedestals = floatConstellationPedestals(dimension, pedestals);
  }

  let phase = 0;
  const beamTimer = system.runInterval(() => {
    phase += 1;
    drawConstellationBeams(dimension, pedestals, altar, phase);
  }, 4);

  system.runTimeout(() => {
    system.clearRun(beamTimer);
    for (const nearby of dimension.getPlayers({ location: center, maxDistance: EFFECT_RADIUS })) {
      nearby.addEffect("darkness", DARKNESS_TICKS, { amplifier: 0, showParticles: false });
    }
    try {
      dimension.spawnParticle("minecraft:sonic_explosion", center);
      dimension.playSound("mob.warden.roar", center, { volume: 3.2, pitch: 0.48 });
      dimension.playSound("block.amethyst_block.chime", center, { volume: 1.8, pitch: 1.6 });
    } catch (e) {}

    system.runTimeout(() => {
      try {
        if (hasEgg) returnDragonEggSafely(dimension, altar, player);
        const perm = portalPermutation(frame.axis);
        for (const pos of frame.cells) {
          const b = safeBlock(dimension, pos);
          if (b) {
            if (typeof perm === "string") b.setType(perm);
            else b.setPermutation(perm);
          }
        }
        if (!attuned) {
          world.setDynamicProperty(EGG_ATTUNED_PROP, true);
          world.sendMessage("§3§l[SPIRAL RING ATTUNED]§r §dThe Dragon Egg's echo is bound — future Spiral Gates need NO Egg!");
        }
        ignitedAltars.add(altarKey);
        saveSet(ALTARS_PROPERTY, ignitedAltars);
        dimension.playSound("mob.warden.sonic_boom", center, { volume: 3.2, pitch: 0.85 });
      } catch (error) {
        console.warn("[meridian] Could not fill Spiral Ring with " + PORTAL_ID + ": " + error);
      } finally {
        busyAltars.delete(altarKey);
      }
    }, FILL_DELAY_TICKS);
  }, BEAM_TICKS);
}

// Clear only meridian:abyssal_portal interior cells belonging to an altar position
function clearPortalInteriorAt(dimension, altar) {
  let cleared = 0;
  for (const axis of ["x", "z"]) {
    for (const [off, dy] of PORTAL_INTERIOR) {
      const pos = axis === "x"
        ? { x: altar.x + off, y: altar.y + dy, z: altar.z }
        : { x: altar.x, y: altar.y + dy, z: altar.z + off };
      const b = safeBlock(dimension, pos);
      if (b?.typeId === PORTAL_ID) {
        try { b.setType("minecraft:air"); cleared += 1; } catch (e) {}
      }
    }
  }
  return cleared;
}

// Persistent gentle double-helix starlight vortex around active Spiral Gates near players!
function pulseActiveVortices() {
  vortexTick += 1;
  if (ignitedAltars.size === 0) return;
  const players = world.getAllPlayers();
  if (players.length === 0) return;
  let dirty = false;
  for (const key of Array.from(ignitedAltars)) {
    const a = parseKey(key);
    const near = players.some((p) => p.dimension.id === a.dimensionId && Math.hypot(p.location.x - a.x, p.location.z - a.z) < 28);
    if (!near) continue;
    let dim;
    try { dim = world.getDimension(a.dimensionId); } catch (e) { continue; }
    const altarBlock = safeBlock(dim, { x: a.x, y: a.y, z: a.z });
    if (!altarBlock) continue; // Chunk not loaded
    if (altarBlock.typeId !== ALTAR_ID) {
      clearPortalInteriorAt(dim, a);
      ignitedAltars.delete(key);
      dirty = true;
      continue;
    }
    if (safeBlock(dim, { x: a.x, y: a.y + 3, z: a.z })?.typeId !== PORTAL_ID) continue;
    const isXAxis = safeBlock(dim, { x: a.x + 1, y: a.y + 3, z: a.z })?.typeId === PORTAL_ID;
    const cx = a.x + 0.5;
    const cy = a.y + 3.5;
    const cz = a.z + 0.5;
    const ang = vortexTick * 0.35;
    for (const s of [0, Math.PI]) {
      const r = 2.15;
      const u = Math.cos(ang + s) * r;
      const v = Math.sin(ang + s) * r;
      const w = Math.sin(ang * 0.5 + s) * 0.35;
      try {
        dim.spawnParticle("meridian:marine_snow", {
          x: cx + (isXAxis ? u : w),
          y: cy + v,
          z: cz + (isXAxis ? w : u),
        });
      } catch (e) {}
    }
  }
  if (dirty) saveSet(ALTARS_PROPERTY, ignitedAltars);
}

async function refreshPortal(player) {
  const dimension = player.dimension;
  const altar = findAltarNear(dimension, {
    x: Math.floor(player.location.x),
    y: Math.floor(player.location.y),
    z: Math.floor(player.location.z),
  });
  if (!altar) {
    tell(player, "§3[Spiral Abyss]§r §7No Sculk Altar found within " + PEDESTAL_RADIUS + " blocks.");
    return;
  }
  const frame = detectSpiralGate(dimension, altar);
  if (!frame) {
    tell(player, "§3[Spiral Abyss]§r §7Sculk Altar found, but the 7×7 Octagonal Ring is incomplete.");
    return;
  }
  try {
    const perm = portalPermutation(frame.axis);
    for (const pos of frame.cells) {
      const b = safeBlock(dimension, pos);
      if (b) {
        if (typeof perm === "string") b.setType(perm);
        else b.setPermutation(perm);
      }
    }
    tell(player, "§3[Spiral Abyss]§r §7Octagonal portal re-aligned (axis " + frame.axis + ").");
  } catch (error) {
    tell(player, "§3[Spiral Abyss]§r §7Could not refill the ring: " + error);
  }
}

export function registerRitualCommands(customCommandRegistry) {
  customCommandRegistry.registerCommand(
    {
      name: "meridian:portal_refresh",
      description: "Re-fill the nearest 7x7 Spiral Abyss Ring with properly aligned portal blocks.",
      permissionLevel: CommandPermissionLevel.GameDirectors,
      cheatsRequired: true,
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (!player || player.typeId !== "minecraft:player") {
        return { status: CustomCommandStatus.Failure, message: "This command must be run by a player." };
      }
      system.run(() => refreshPortal(player));
      return { status: CustomCommandStatus.Success, message: "Aligning the Spiral Ring..." };
    }
  );
}

export function initRitual() {
  world.afterEvents.worldLoad.subscribe(() => {
    loadSet(CORES_PROPERTY, coreKeys);
    loadSet(ALTARS_PROPERTY, ignitedAltars);

    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      const { block, player, itemStack } = event;
      const heldId = itemStack?.typeId;
      if (block.typeId === PEDESTAL_ID && (heldId === CORE_ITEM || heldId === CORE_MARKER)) {
        event.cancel = true;
        if (event.isFirstEvent) system.run(() => slotCore(player, block, heldId));
        return;
      }
      if (block.typeId === ALTAR_ID && event.isFirstEvent) {
        const useEcho = heldId === ECHO_SHARD_ID;
        if (!itemStack || useEcho) {
          event.cancel = true;
          const dim = block.dimension;
          const loc = block.location;
          system.run(() => { void tryIgnite(dim, loc, player, useEcho); });
        } else if (heldId !== EGG_ID && !player.isSneaking) {
          event.cancel = true;
          system.run(() => tell(player, "§3[Spiral Abyss]§r §7Tap with an §fempty hand§7 (or §bEcho Shard§7 once attuned) to awaken — or place the §5Dragon Egg§7 on top."));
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

    world.afterEvents.playerBreakBlock.subscribe((event) => {
      const brokenId = event.brokenBlockPermutation.type.id;
      const dim = event.dimension;
      const loc = event.block.location;

      if (brokenId === CORE_MARKER) {
        const k = keyOf(dim.id, loc.x, loc.y - 1, loc.z);
        if (coreKeys.delete(k)) saveSet(CORES_PROPERTY, coreKeys);
        return;
      }
      if (brokenId === PEDESTAL_ID) {
        const k = keyOf(dim.id, loc.x, loc.y, loc.z);
        if (coreKeys.delete(k)) saveSet(CORES_PROPERTY, coreKeys);
      }
      if (brokenId === ALTAR_ID) {
        const k = keyOf(dim.id, loc.x, loc.y, loc.z);
        clearPortalInteriorAt(dim, loc);
        if (ignitedAltars.delete(k)) saveSet(ALTARS_PROPERTY, ignitedAltars);
        return;
      }
      if (brokenId === FRAME_ID || brokenId === PEDESTAL_ID) {
        let dirty = false;
        for (const key of Array.from(ignitedAltars)) {
          const a = parseKey(key);
          if (a.dimensionId !== dim.id) continue;
          if (Math.abs(a.x - loc.x) > 4 || Math.abs(a.z - loc.z) > 4 || loc.y < a.y || loc.y > a.y + 6) continue;
          if (!detectSpiralGate(dim, a)) {
            clearPortalInteriorAt(dim, a);
            ignitedAltars.delete(key);
            dirty = true;
          }
        }
        if (dirty) saveSet(ALTARS_PROPERTY, ignitedAltars);
      }
    });

    system.runInterval(pulseActiveVortices, VORTEX_INTERVAL_TICKS);
  });
}
