// behavior_pack/scripts/convergence.js
// 3-Mage Sigil Pearls -> 1-time Convergence Pearl -> Locked Shattered Threshold!
// - Using a single Sigil Pearl (tectonic/frost/void) pulses a directional bearing
//   toward that Mage's Citadel or nearest loaded Mage (never consumed!).
// - Using the crafted Convergence Pearl (1-time-use) teleports the player directly to
//   The Shattered Threshold camp beside the pre-charged Resonance Cocoon (4/4) and
//   the passive-first Broken Survivor guarding Herobrine's locked gate.

import { world, system, EquipmentSlot, GameMode } from "@minecraft/server";
import { ABYSS_ID, getAbyss } from "./dimension.js";
import {
  getCoreLandmarks,
  ensureThresholdBuilt,
  getShatteredThresholdLocation,
} from "./structures/abyss_structures.js";

const SINGLE_PEARLS = new Map([
  ["meridian:tectonic_pearl", { kind: "earth", mob: "meridian:tectonic_weft_mage", label: "§6Tectonic Citadel", color: "§6" }],
  ["meridian:frost_pearl", { kind: "cryo", mob: "meridian:frost_siphon_mage", label: "§bCryo Citadel", color: "§b" }],
  ["meridian:void_pearl", { kind: "void", mob: "meridian:rift_arcanist_mage", label: "§5Void Citadel", color: "§5" }],
]);

const CONVERGENCE_ID = "meridian:convergence_pearl";
const compassCooldown = new Map();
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

function pulseSinglePearl(player, pearlId) {
  const meta = SINGLE_PEARLS.get(pearlId);
  if (!meta) return;
  const now = Date.now();
  if ((compassCooldown.get(player.id) ?? 0) > now) return;
  compassCooldown.set(player.id, now + 1500);

  if (player.dimension.id !== ABYSS_ID) {
    player.onScreenDisplay.setActionBar(`${meta.color}✦ Enter The Ancient Abyss to follow this Sigil Pearl.`);
    try { player.playSound("block.amethyst_block.chime", { volume: 0.7, pitch: 0.7 }); } catch (e) {}
    return;
  }

  let target;
  // Prefer nearest loaded matching Mage if within 160m, otherwise point to the Citadel landmark
  try {
    const mages = player.dimension.getEntities({ type: meta.mob, location: player.location, maxDistance: 160 });
    if (mages.length > 0) target = { x: mages[0].location.x, z: mages[0].location.z, label: meta.label };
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

async function useConvergencePearl(player) {
  if (teleportBusy.has(player.id)) return;
  teleportBusy.add(player.id);
  try {
    const abyss = getAbyss();
    if (!abyss) {
      player.sendMessage("§c[Convergence Pearl]§r §7The Ancient Abyss dimension is unavailable.");
      return;
    }

    // Consume 1-time-use Convergence Pearl in Survival/Adventure only after setup starts safely
    await ensureThresholdBuilt(abyss);
    const camp = getShatteredThresholdLocation();

    if (player.getGameMode() !== GameMode.Creative) {
      try {
        const eq = player.getComponent("minecraft:equippable");
        const held = eq?.getEquipment(EquipmentSlot.Mainhand);
        if (held?.typeId === CONVERGENCE_ID) {
          if (held.amount > 1) {
            held.amount -= 1;
            eq.setEquipment(EquipmentSlot.Mainhand, held);
          } else {
            eq.setEquipment(EquipmentSlot.Mainhand, undefined);
          }
        }
      } catch (e) {}
    }

    try {
      player.dimension.spawnParticle("minecraft:sonic_explosion", {
        x: player.location.x,
        y: player.location.y + 1,
        z: player.location.z,
      });
      player.dimension.playSound("mob.endermen.portal", player.location, { volume: 1.6, pitch: 0.5 });
    } catch (e) {}

    player.addEffect("darkness", 60, { amplifier: 0, showParticles: false });
    player.teleport(
      { x: camp.x, y: camp.y, z: camp.z + 6 },
      { dimension: abyss, facingLocation: { x: camp.x, y: camp.y + 1, z: camp.z } }
    );

    system.runTimeout(() => {
      if (!player.isValid) return;
      try {
        player.playSound("mob.warden.heartbeat", { volume: 1.2, pitch: 0.7 });
        player.onScreenDisplay.setTitle("§c§lTHE SHATTERED THRESHOLD", {
          subtitle: "§7Save your spawn at the Resonance Cocoon before speaking to him.",
          fadeInDuration: 12,
          stayDuration: 75,
          fadeOutDuration: 18,
        });
        player.sendMessage("§b[Checkpoint]§r §7A §bResonance Cocoon (4/4)§7 glows beside the campfire. Tap it to anchor your respawn before challenging §cThe Broken Survivor§7!");
        player.sendMessage("§4[Locked Gate]§r §7The path to §4Herobrine§7 is sealed until the Survivor yields or falls.");
      } catch (e) {}
    }, 20);
  } catch (e) {
    console.warn("[meridian] Convergence Pearl failed: " + e);
    try {
      player.sendMessage("§c[Convergence Pearl]§r §7Could not tear open the Threshold. Your Pearl was not lost.");
    } catch (err) {}
  } finally {
    teleportBusy.delete(player.id);
  }
}

export function initConvergence() {
  world.afterEvents.worldLoad.subscribe(() => {
    world.afterEvents.itemUse.subscribe((event) => {
      const id = event.itemStack?.typeId;
      if (!id || event.source?.typeId !== "minecraft:player") return;
      if (SINGLE_PEARLS.has(id)) {
        pulseSinglePearl(event.source, id);
      } else if (id === CONVERGENCE_ID) {
        const player = event.source;
        system.run(() => { void useConvergencePearl(player); });
      }
    });
    world.afterEvents.playerLeave.subscribe((event) => {
      compassCooldown.delete(event.playerId);
      teleportBusy.delete(event.playerId);
    });
  });
}
