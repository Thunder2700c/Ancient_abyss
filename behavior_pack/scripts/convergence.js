// behavior_pack/scripts/convergence.js
// 3-Mage Sigil Pearls -> 1-time Convergence Pearl -> Locked Shattered Threshold!
// Works on ALL inputs: right-click air (itemUse), right-click block / Android "Place" button
// (playerInteractWithBlock), AND hold-use (itemCompleteUse), with a debounce guard.

import { world, system, EquipmentSlot, GameMode, ItemStack } from "@minecraft/server";
import { ABYSS_ID, getAbyss } from "./dimension.js";
import {
  getCoreLandmarks,
  ensureThresholdBuilt,
  getShatteredThresholdLocation,
} from "./structures/abyss_structures.js";
import { playSurvivorArenaCutscene } from "./cutscenes.js";

const SINGLE_PEARLS = new Map([
  ["meridian:tectonic_pearl", { kind: "earth", mob: "meridian:tectonic_weft_mage", label: "§6Tectonic Citadel", color: "§6" }],
  ["meridian:frost_pearl", { kind: "cryo", mob: "meridian:frost_siphon_mage", label: "§bCryo Citadel", color: "§b" }],
  ["meridian:void_pearl", { kind: "void", mob: "meridian:rift_arcanist_mage", label: "§5Void Citadel", color: "§5" }],
]);

const CONVERGENCE_ID = "meridian:convergence_pearl";
const compassCooldown = new Map();
const useDebounce = new Map();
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

function consumeConvergencePearl(player) {
  if (player.getGameMode() === GameMode.Creative) return false;
  try {
    const eq = player.getComponent("minecraft:equippable");
    const held = eq?.getEquipment(EquipmentSlot.Mainhand);
    if (held?.typeId === CONVERGENCE_ID) {
      if (held.amount > 1) {
        const updated = held.clone();
        updated.amount -= 1;
        eq.setEquipment(EquipmentSlot.Mainhand, updated);
      } else {
        eq.setEquipment(EquipmentSlot.Mainhand, undefined);
      }
      return true;
    }
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (inv) {
      for (let i = 0; i < inv.size; i++) {
        const it = inv.getItem(i);
        if (it?.typeId === CONVERGENCE_ID) {
          if (it.amount > 1) {
            const updated = it.clone();
            updated.amount -= 1;
            inv.setItem(i, updated);
          } else {
            inv.setItem(i, undefined);
          }
          return true;
        }
      }
    }
  } catch (e) {}
  return false;
}

function refundConvergencePearl(player) {
  try {
    const inv = player.getComponent("minecraft:inventory")?.container;
    inv?.addItem(new ItemStack(CONVERGENCE_ID, 1));
  } catch (e) {}
}

async function useConvergencePearl(player) {
  if (teleportBusy.has(player.id)) return;
  teleportBusy.add(player.id);
  let consumed = false;
  try {
    const abyss = getAbyss();
    if (!abyss) {
      player.sendMessage("§c[Convergence Pearl]§r §7The Ancient Abyss dimension is unavailable.");
      return;
    }

    // Consume immediately so the pearl vanishes snappily on tap (refunded if anything fails!)
    consumed = consumeConvergencePearl(player);
    let isCreative = false;
    try { isCreative = player.getGameMode() === GameMode.Creative; } catch (e) {}
    if (!consumed && !isCreative) {
      try { player.sendMessage("§c[Convergence Pearl]§r §7Could not find the Convergence Pearl in your pack."); } catch (e) {}
      return;
    }
    try {
      player.dimension.spawnParticle("minecraft:sonic_explosion", {
        x: player.location.x,
        y: player.location.y + 1,
        z: player.location.z,
      });
      player.dimension.playSound("mob.endermen.portal", player.location, { volume: 1.6, pitch: 0.5 });
      player.onScreenDisplay.setActionBar("§d✦ Shattering the seal — warping to The Shattered Threshold...");
    } catch (e) {}

    await ensureThresholdBuilt(abyss);
    if (!player.isValid) return;
    const camp = getShatteredThresholdLocation();

    player.addEffect("darkness", 45, { amplifier: 0, showParticles: false });
    player.teleport(
      { x: camp.x, y: camp.y, z: camp.z + 18 },
      { dimension: abyss, facingLocation: { x: camp.x, y: camp.y + 1, z: camp.z } }
    );

    system.runTimeout(() => {
      if (!player.isValid) return;
      try {
        playSurvivorArenaCutscene(player, camp);
        player.sendMessage("§b[Checkpoint]§r §7A §bResonance Cocoon (4/4)§7 glows right beside you in the §f60×60 Iron Arena§7. Tap it to anchor your respawn before speaking to §cThe Broken Survivor§7!");
        player.sendMessage("§6[Sealed Gate]§r §7Defeat or yield him to ignite the §f7×6 Golden Gate§7 leading to §4His Sanctum§7.");
      } catch (e) {}
    }, 15);
  } catch (e) {
    if (consumed) refundConvergencePearl(player);
    console.warn("[meridian] Convergence Pearl failed: " + e);
    try {
      player.sendMessage("§c[Convergence Pearl]§r §7Could not tear open the Threshold. Your Pearl was restored.");
    } catch (err) {}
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
  return false;
}

export function initConvergence() {
  world.afterEvents.worldLoad.subscribe(() => {
    // Path 1: Tap / right-click in air
    world.beforeEvents.itemUse.subscribe((event) => {
      const id = event.itemStack?.typeId;
      if (id === CONVERGENCE_ID || SINGLE_PEARLS.has(id ?? "")) {
        event.cancel = true;
        handlePearlTrigger(event.source, id);
      }
    });

    // Path 2: Tap / right-click directly on a block (Android "Place" button!)
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      const id = event.itemStack?.typeId;
      if (id === CONVERGENCE_ID || SINGLE_PEARLS.has(id ?? "")) {
        event.cancel = true;
        if (event.isFirstEvent) handlePearlTrigger(event.player, id);
      }
    });

    // Path 3: Safety net when finishing a short hold-use gesture
    world.afterEvents.itemCompleteUse.subscribe((event) => {
      handlePearlTrigger(event.source, event.itemStack?.typeId);
    });

    world.afterEvents.playerLeave.subscribe((event) => {
      compassCooldown.delete(event.playerId);
      useDebounce.delete(event.playerId);
      teleportBusy.delete(event.playerId);
    });
  });
}
