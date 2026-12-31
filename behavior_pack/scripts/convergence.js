// behavior_pack/scripts/convergence.js
// v2.7.1 — Multi-Wave Raid Loop:
// - 3-Mage Sigil Pearls pulse toward the nearest matching Mage/Citadel.
// - meridian:convergence_pearl is now REUSABLE (NOT consumed on tap!).
//   Saves your exact pre-warp { dimensionId, x, y, z } in a world-level dynamic property
//   (never on mobs/morphs!), warps you to the 60x60 unbreakable-shelled Iron Threshold,
//   and grants you a reusable meridian:threshold_return_seal (if you don't have one).
// - meridian:threshold_return_seal (and the south-wall lodestone Return Pedestal!) warps
//   you straight back to your exact saved position (or Overworld spawn if unset).
// - Both seals are normal items: they drop on death when keepInventory is off, and are
//   wiped across all players when the Heart of Herobrine (or Nether Star) resets the Abyss!

import { world, system, EntityComponentTypes, EquipmentSlot, ItemStack } from "@minecraft/server";
import { ABYSS_ID, getAbyss } from "./dimension.js";
import { SOVEREIGN_ID, isInSovereignRealm } from "./sovereign_realm.js";
import { isPlayerInHerobrineCombat } from "./herobrine.js";
import {
  getCoreLandmarks,
  ensureThresholdBuilt,
  getShatteredThresholdLocation,
  SURVIVOR_ARENA_CENTER,
  RETURN_PEDESTAL_POS,
} from "./structures/abyss_structures.js";
import { playSurvivorArenaCutscene } from "./cutscenes.js";

const SINGLE_PEARLS = new Map([
  ["meridian:tectonic_pearl", { kind: "earth", mob: "meridian:tectonic_weft_mage", label: "§6Tectonic Citadel", color: "§6" }],
  ["meridian:frost_pearl", { kind: "cryo", mob: "meridian:frost_siphon_mage", label: "§bCryo Citadel", color: "§b" }],
  ["meridian:void_pearl", { kind: "void", mob: "meridian:rift_arcanist_mage", label: "§5Void Citadel", color: "§5" }],
]);

export const CONVERGENCE_ID = "meridian:convergence_pearl";
export const RETURN_SEAL_ID = "meridian:threshold_return_seal";
const RETURN_PROP_PREFIX = "meridian:threshold_return_";
const CLEAR_GEN_PROP = "meridian:cleared_loop_gen";
const WARP_COOLDOWN_MS = 5000;

const compassCooldown = new Map();
const useDebounce = new Map();
const warpCooldown = new Map();
const teleportBusy = new Set();

function compassDir(dx, dz) {
  const angle = (Math.atan2(dz, dx) * 180) / Math.PI;
  if (angle >= -22.5 && angle < 22.5) return "E";
  if (angle >= 22.5 && angle < 67.5) return "SE";
  if (angle >= 67.5 && angle < 112.5) return "S";
  if (angle >= 112.5 && angle < 157.5) return "SW";
  if (angle >= 157.5 || angle < -157.5) return "W";
  if (angle >= -157.5 && angle < -112.5) return "NW";
  if (angle >= -112.5 && angle < -67.5) return "N";
  return "NE";
}

function shouldDebounce(playerId, ms = 600) {
  const now = Date.now();
  if ((useDebounce.get(playerId) ?? 0) > now) return true;
  useDebounce.set(playerId, now + ms);
  return false;
}

function isNearArena(player) {
  if (!player?.isValid || player.dimension.id !== ABYSS_ID) return false;
  return Math.hypot(player.location.x - SURVIVOR_ARENA_CENTER.x, player.location.z - SURVIVOR_ARENA_CENTER.z) <= 85;
}

function saveReturnPos(player) {
  try {
    if (!player?.isValid) return;
    if (isInSovereignRealm(player) || isNearArena(player)) return;
    const data = {
      d: player.dimension.id,
      x: Math.round(player.location.x * 10) / 10,
      y: Math.round(player.location.y * 10) / 10,
      z: Math.round(player.location.z * 10) / 10,
    };
    // Stored in world-level dynamic property (persistent across reloads, never tied to entities/morphs!)
    world.setDynamicProperty(RETURN_PROP_PREFIX + player.id, JSON.stringify(data));
  } catch (e) {}
}

function readReturnPos(player) {
  try {
    const raw = world.getDynamicProperty(RETURN_PROP_PREFIX + player.id);
    if (typeof raw !== "string") return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.d === "string" &&
      parsed.d !== SOVEREIGN_ID &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y) &&
      Number.isFinite(parsed.z)
    ) {
      return parsed;
    }
  } catch (e) {}
  return null;
}

function hasItem(player, typeId) {
  try {
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if (inv) {
      for (let i = 0; i < inv.size; i++) {
        if (inv.getItem(i)?.typeId === typeId) return true;
      }
    }
    const eq = player.getComponent("minecraft:equippable");
    if (eq?.getEquipment(EquipmentSlot.Offhand)?.typeId === typeId) return true;
  } catch (e) {}
  return false;
}

function giveReturnSealIfMissing(player) {
  try {
    if (!player?.isValid || hasItem(player, RETURN_SEAL_ID)) return;
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    const seal = new ItemStack(RETURN_SEAL_ID, 1);
    const leftover = inv ? inv.addItem(seal) : seal;
    if (leftover) {
      try { player.dimension.spawnItem(leftover, player.location); } catch (e) {}
    }
  } catch (e) {}
}

function getDefaultOverworldSpawn(overworld) {
  const spawn = world.getDefaultSpawnLocation();
  if (spawn.y < 32767) return spawn;
  try {
    const surface = overworld.getTopmostBlock({ x: spawn.x, z: spawn.z });
    if (surface) return { x: spawn.x, y: surface.location.y + 1, z: spawn.z };
  } catch (e) {}
  return { x: spawn.x, y: 72, z: spawn.z };
}

export function clearPlayerRaidKeysAndSpawn(player) {
  if (!player?.isValid) return;
  const targets = new Set([CONVERGENCE_ID, RETURN_SEAL_ID]);
  try {
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if (inv) {
      for (let i = 0; i < inv.size; i++) {
        const it = inv.getItem(i);
        if (it && targets.has(it.typeId)) {
          inv.setItem(i, undefined);
        }
      }
    }
    const eq = player.getComponent("minecraft:equippable");
    const off = eq?.getEquipment(EquipmentSlot.Offhand);
    if (off && targets.has(off.typeId)) {
      eq.setEquipment(EquipmentSlot.Offhand, undefined);
    }
  } catch (e) {}
  try { player.setDynamicProperty("active_cocoon_key", undefined); } catch (e) {}
  try { player.setDynamicProperty("meridian:active_cocoon", undefined); } catch (e) {}
  try { world.setDynamicProperty(RETURN_PROP_PREFIX + player.id, undefined); } catch (e) {}
  try {
    const sp = player.getSpawnPoint();
    if (!sp || sp.dimension?.id === ABYSS_ID || sp.dimension?.id === SOVEREIGN_ID) {
      player.setSpawnPoint(undefined);
    }
  } catch (e) {}
}

function syncPlayerLoopReset(player) {
  try {
    const loopGen = Number(world.getDynamicProperty("meridian:loop_generation")) || 0;
    const seenGen = Number(player.getDynamicProperty(CLEAR_GEN_PROP)) || 0;
    if (seenGen === loopGen) return;
    player.setDynamicProperty(CLEAR_GEN_PROP, loopGen);
    if (loopGen > 0) {
      clearPlayerRaidKeysAndSpawn(player);
      player.sendMessage("§5[Abyss Reset]§r §7Your old Convergence Pearl, Return Seal & Abyss spawn anchors vanished when the Heart reset the loop.");
    }
  } catch (e) {}
}

function pulseSinglePearl(player, pearlId) {
  const meta = SINGLE_PEARLS.get(pearlId);
  if (!meta) return;
  const now = Date.now();
  if ((compassCooldown.get(player.id) ?? 0) > now) return;
  compassCooldown.set(player.id, now + 1200);

  if (player.dimension.id !== ABYSS_ID) {
    player.onScreenDisplay.setActionBar(`${meta.color}✦ Enter The Ancient Abyss to follow this Sigil Pearl.`);
    try { player.playSound("block.amethyst_block.chime", { volume: 0.7, pitch: 0.7 }); } catch (e) {}
    return;
  }

  let target;
  try {
    const mages = player.dimension.getEntities({ type: meta.mob, location: player.location, maxDistance: 160 });
    if (mages.length > 0) {
      let best = mages[0];
      let bestD = Math.hypot(best.location.x - player.location.x, best.location.z - player.location.z);
      for (let i = 1; i < mages.length; i++) {
        const d = Math.hypot(mages[i].location.x - player.location.x, mages[i].location.z - player.location.z);
        if (d < bestD) { best = mages[i]; bestD = d; }
      }
      target = { x: best.location.x, z: best.location.z, label: meta.label };
    }
  } catch (e) {}

  if (!target) {
    const lm = getCoreLandmarks().find((l) => l.kind === meta.kind);
    if (lm) target = { x: lm.x, z: lm.z, label: lm.label };
  }
  if (!target) return;

  const dx = target.x - player.location.x;
  const dz = target.z - player.location.z;
  const dist = Math.round(Math.hypot(dx, dz));
  const dir = compassDir(dx, dz);
  player.onScreenDisplay.setActionBar(`${meta.color}✦ ${target.label} §f— ~${dist}m ${dir} §8(Combine all 3 Pearls!)`);
  try {
    player.playSound("block.amethyst_block.chime", { volume: 0.9, pitch: 1.25 });
    const n = Math.hypot(dx, dz) || 1;
    for (let i = 1; i <= 5; i++) {
      player.dimension.spawnParticle("minecraft:portal", {
        x: player.location.x + (dx / n) * i * 1.2,
        y: player.location.y + 1.2,
        z: player.location.z + (dz / n) * i * 1.2,
      });
    }
  } catch (e) {}
}

export async function useThresholdReturnSeal(player) {
  if (!player?.isValid || teleportBusy.has(player.id)) return;
  const now = Date.now();
  if ((warpCooldown.get(player.id) ?? 0) > now) {
    const s = Math.ceil((warpCooldown.get(player.id) - now) / 1000);
    player.onScreenDisplay.setActionBar(`§7✦ Return Seal recharging... §b${s}s`);
    return;
  }
  if (isInSovereignRealm(player) && isPlayerInHerobrineCombat(player)) {
    // Allow regroup retreat safely — clear velocity, warn, and exit to saved position!
    player.sendMessage("§6[Regroup]§r §7Pulling back from the Sanctum to re-gear. Herobrine's HP & phase remain saved!");
  }
  teleportBusy.add(player.id);
  try {
    const saved = readReturnPos(player);
    let destDim;
    let destPos;
    let destLabel = "Overworld spawn";
    if (saved) {
      try { destDim = world.getDimension(saved.d); } catch (e) {}
      if (destDim) {
        destPos = { x: saved.x, y: saved.y + 0.15, z: saved.z };
        destLabel = saved.d === ABYSS_ID
          ? `Abyss (${Math.floor(saved.x)}, ${Math.floor(saved.y)}, ${Math.floor(saved.z)})`
          : `Saved spot (${Math.floor(saved.x)}, ${Math.floor(saved.y)}, ${Math.floor(saved.z)})`;
      }
    }
    if (!destDim || !destPos) {
      destDim = world.getDimension("minecraft:overworld");
      destPos = getDefaultOverworldSpawn(destDim);
    }

    warpCooldown.set(player.id, Date.now() + WARP_COOLDOWN_MS);
    player.addEffect("resistance", 80, { amplifier: 4, showParticles: false });
    player.clearVelocity();
    try { player.runCommand("fog @s remove meridian_sovereign"); } catch (e) {}
    try { player.runCommand("fog @s remove meridian_heaven_fog"); } catch (e) {}
    player.teleport(destPos, { dimension: destDim, checkForBlocks: false });
    player.playSound("mob.endermen.portal", { volume: 1.0, pitch: 1.1 });
    player.playSound("block.amethyst_block.chime", { volume: 0.9, pitch: 1.3 });
    player.onScreenDisplay.setActionBar(`§b✦ Returned to §f${destLabel}`);
  } catch (e) {
    console.warn("[meridian] Return Seal failed: " + e);
  } finally {
    teleportBusy.delete(player.id);
  }
}

async function useConvergencePearl(player) {
  if (!player?.isValid || teleportBusy.has(player.id)) return;
  const now = Date.now();
  if ((warpCooldown.get(player.id) ?? 0) > now) {
    const s = Math.ceil((warpCooldown.get(player.id) - now) / 1000);
    player.onScreenDisplay.setActionBar(`§7✦ Convergence Seal recharging... §b${s}s`);
    return;
  }
  teleportBusy.add(player.id);
  try {
    const abyss = getAbyss();
    if (!abyss) {
      player.sendMessage("§c[Convergence Pearl]§r §7The Ancient Abyss dimension is unavailable.");
      return;
    }

    // Save exact pre-warp position in world dynamic property BEFORE leaving (never consumed!)
    saveReturnPos(player);
    warpCooldown.set(player.id, Date.now() + WARP_COOLDOWN_MS);

    try {
      player.dimension.spawnParticle("minecraft:sonic_explosion", {
        x: player.location.x,
        y: player.location.y + 1,
        z: player.location.z,
      });
      player.dimension.playSound("mob.endermen.portal", player.location, { volume: 1.6, pitch: 0.5 });
      player.onScreenDisplay.setActionBar("§d✦ Warping to The Iron Threshold... (Return position saved!)");
    } catch (e) {}

    await ensureThresholdBuilt(abyss);
    if (!player.isValid) return;
    const camp = getShatteredThresholdLocation();

    player.addEffect("darkness", 45, { amplifier: 0, showParticles: false });
    player.clearVelocity();
    player.teleport(
      { x: camp.x, y: camp.y, z: camp.z + 18 },
      { dimension: abyss, facingLocation: { x: camp.x, y: camp.y + 1, z: camp.z } }
    );
    giveReturnSealIfMissing(player);

    system.runTimeout(() => {
      if (!player.isValid) return;
      try {
        playSurvivorArenaCutscene(player, camp);
        player.sendMessage("§b[Raid Keys]§r §7Your §dConvergence Pearl§7 stays in your pack (reusable for multi-wave raids until the Abyss resets or you die without keepInventory).");
        player.sendMessage("§b[Return]§r §7Use your §bThreshold Return Seal§7 — or tap the glowing §eLodestone Return Pedestal§7 on the south wall — to return to your saved position anytime!");
      } catch (e) {}
    }, 15);
  } catch (e) {
    console.warn("[meridian] Convergence Pearl failed: " + e);
    try { player.sendMessage("§c[Convergence Pearl]§r §7Could not tear open the Threshold."); } catch (err) {}
  } finally {
    teleportBusy.delete(player.id);
  }
}

function handlePearlTrigger(player, itemId) {
  if (!itemId || !player || player.typeId !== "minecraft:player") return false;
  if (SINGLE_PEARLS.has(itemId)) {
    if (shouldDebounce(player.id, 450)) return true;
    system.run(() => pulseSinglePearl(player, itemId));
    return true;
  }
  if (itemId === CONVERGENCE_ID) {
    if (shouldDebounce(player.id, 900)) return true;
    system.run(() => { void useConvergencePearl(player); });
    return true;
  }
  if (itemId === RETURN_SEAL_ID) {
    if (shouldDebounce(player.id, 900)) return true;
    system.run(() => { void useThresholdReturnSeal(player); });
    return true;
  }
  return false;
}

export function initConvergence() {
  world.afterEvents.worldLoad.subscribe(() => {
    // Path 1: Tap / right-click in air
    world.beforeEvents.itemUse.subscribe((event) => {
      const id = event.itemStack?.typeId;
      if (id === CONVERGENCE_ID || id === RETURN_SEAL_ID || SINGLE_PEARLS.has(id ?? "")) {
        event.cancel = true;
        handlePearlTrigger(event.source, id);
      }
    });

    // Path 2: Tap / right-click directly on a block (Android "Place" button + South-Wall Return Pedestal!)
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      const b = event.block;
      if (
        b?.dimension?.id === ABYSS_ID &&
        b.typeId === "minecraft:lodestone" &&
        b.location.x === RETURN_PEDESTAL_POS.x &&
        b.location.y === RETURN_PEDESTAL_POS.y &&
        b.location.z === RETURN_PEDESTAL_POS.z
      ) {
        event.cancel = true;
        if (event.isFirstEvent) {
          const p = event.player;
          system.run(() => { void useThresholdReturnSeal(p); });
        }
        return;
      }

      const id = event.itemStack?.typeId;
      if (id === CONVERGENCE_ID || id === RETURN_SEAL_ID || SINGLE_PEARLS.has(id ?? "")) {
        event.cancel = true;
        if (event.isFirstEvent) handlePearlTrigger(event.player, id);
      }
    });

    // Path 3: Safety net when finishing a short hold-use gesture
    world.afterEvents.itemCompleteUse.subscribe((event) => {
      handlePearlTrigger(event.source, event.itemStack?.typeId);
    });

    // Sync offline players returning after a Heart of Herobrine loop reset!
    world.afterEvents.playerSpawn.subscribe((event) => {
      system.runTimeout(() => {
        if (event.player?.isValid) syncPlayerLoopReset(event.player);
      }, 25);
    });

    world.afterEvents.playerLeave.subscribe((event) => {
      compassCooldown.delete(event.playerId);
      useDebounce.delete(event.playerId);
      warpCooldown.delete(event.playerId);
      teleportBusy.delete(event.playerId);
    });
  });
}
