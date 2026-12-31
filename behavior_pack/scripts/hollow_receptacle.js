// behavior_pack/scripts/hollow_receptacle.js
// v2.2.3 — Safe Multiplayer Hollow Receptacle & Heart Soft-Lock Recovery:
// - Per-entity combat guard blocks resetting while another player is actively fighting Herobrine.
// - Scoped ejection only returns players inside meridian:sovereign_realm (or within 48m of the
//   receptacle elsewhere), so teammates exploring other regions are never disrupted.
// - Stack-safe consumption happens ONLY after boss respawn succeeds.
// - Recovery key: if Herobrine is dead and the sole Heart of Herobrine was lost to lava/void/despawn,
//   offering a minecraft:nether_star resets the loop with zero soft-lock!
// - Increments meridian:loop_generation & clears meridian:survivor_reward_given so Broken Survivor
//   entities resync cleanly without world-scoped flag races.

import { world, system, EquipmentSlot, GameMode, BlockVolume } from "@minecraft/server";
import { SOVEREIGN_ID } from "./sovereign_realm.js";
import { clearTrackedCages } from "./herobrine.js";
import { clearPlayerRaidKeysAndSpawn } from "./convergence.js";
import { getAbyss } from "./dimension.js";
import { SURVIVOR_ARENA_CENTER } from "./structures/abyss_structures.js";

const HEART_ID = "meridian:heart_of_herobrine";
const RECOVERY_KEY_ID = "minecraft:nether_star";
const RESET_COOLDOWN_MS = 10000;
const SCOPED_EJECT_RADIUS = 48;

let resetBusy = false;
let lastResetMs = 0;

function getDefaultOverworldSpawn(overworld) {
  const spawn = world.getDefaultSpawnLocation();
  if (spawn.y < 32767) return spawn;
  try {
    const surface = overworld.getTopmostBlock({ x: spawn.x, z: spawn.z });
    if (surface) return { x: spawn.x, y: surface.location.y + 1, z: spawn.z };
  } catch (error) {
    console.warn("[meridian] Could not resolve the default spawn surface: " + error);
  }
  return { x: spawn.x, y: 72, z: spawn.z };
}

function consumeOneFromMainhand(player, expectedId) {
  if (player.getGameMode() === GameMode.Creative) return true;
  const equippable = player.getComponent("minecraft:equippable");
  if (!equippable) return false;
  const cur = equippable.getEquipment(EquipmentSlot.Mainhand);
  if (!cur || cur.typeId !== expectedId || cur.amount < 1) return false;
  if (cur.amount > 1) {
    const updated = cur.clone();
    updated.amount -= 1;
    equippable.setEquipment(EquipmentSlot.Mainhand, updated);
  } else {
    equippable.setEquipment(EquipmentSlot.Mainhand, undefined);
  }
  return true;
}

function findActiveRealHerobrine(dim) {
  try {
    const list = dim.getEntities({ type: "meridian:herobrine" });
    return list.find((e) => !e.hasTag("meridian:herobrine_clone"));
  } catch (e) {
    return undefined;
  }
}

world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
  const { block, player, itemStack } = event;
  if (block.typeId !== "meridian:hollow_receptacle") return;

  event.cancel = true;
  if (!event.isFirstEvent) return;

  const heldId = itemStack?.typeId;
  const isHeart = heldId === HEART_ID;
  const isRecoveryStar = heldId === RECOVERY_KEY_ID;
  const herobrineAlive = world.getDynamicProperty("herobrine_alive") === true;

  if (!isHeart && !isRecoveryStar) {
    system.run(() => {
      if (!herobrineAlive) {
        player.sendMessage("§5[The Hollow Receptacle]§r §7Insert the §4Heart of Herobrine§7 — or if it was lost, offer a §eNether Star§7 to reforge the loop.");
      } else {
        player.sendMessage("§5[The Hollow Receptacle]§r §7The receptacle remains sealed. It demands the Heart of Herobrine.");
      }
      player.playSound("respawn_anchor.deplete", { volume: 0.8, pitch: 0.5 });
    });
    return;
  }

  system.run(() => {
    const now = Date.now();
    if (resetBusy || now - lastResetMs < RESET_COOLDOWN_MS) {
      player.sendMessage("§5[The Hollow Receptacle]§r §7The seal is still stabilizing. Wait a moment.");
      return;
    }

    const dim = player.dimension;
    const liveBoss = findActiveRealHerobrine(dim);
    if (liveBoss && liveBoss.getDynamicProperty("meridian:hb_in_combat") === true) {
      player.sendMessage("§c[The Hollow Receptacle]§r §7Someone is currently facing Him! Wait for the battle to end before resetting.");
      return;
    }

    if (isRecoveryStar && (herobrineAlive || liveBoss)) {
      player.sendMessage("§5[The Hollow Receptacle]§r §7A Nether Star only reforges the loop if Herobrine is dead and the Heart was lost.");
      return;
    }

    if (!player.isValid) return;
    resetBusy = true;
    try {
      const center = {
        x: block.location.x + 0.5,
        y: block.location.y + 0.5,
        z: block.location.z + 0.5,
      };

      // Clear leftover clones & remove any duplicate idle boss before spawning fresh
      clearTrackedCages();
      try {
        for (const old of dim.getEntities({ type: "meridian:herobrine" })) {
          try { old.remove(); } catch (err) {}
        }
      } catch (e) {}

      // Spawn Herobrine FIRST so a failed spawn NEVER eats the Heart or Nether Star!
      let hb;
      try {
        const spawnPos = dim.id === SOVEREIGN_ID
          ? { x: 0.5, y: 1, z: 0.5 }
          : { x: center.x, y: center.y + 1.0, z: center.z };
        hb = dim.spawnEntity("meridian:herobrine", spawnPos);
        try { hb.triggerEvent("meridian:set_real_boss"); } catch (err) {}
        try { hb.triggerEvent("meridian:set_neutral"); } catch (err) {}
        try { hb.setDynamicProperty("meridian:hb_in_combat", false); } catch (err) {}
      } catch (e) {
        player.sendMessage("§c[The Hollow Receptacle]§r §7Could not manifest Herobrine here. Your item was NOT consumed.");
        return;
      }

      if (!consumeOneFromMainhand(player, heldId)) {
        try { hb.remove(); } catch (err) {}
        player.sendMessage("§c[The Hollow Receptacle]§r §7Your held item changed before activation. Reset cancelled.");
        return;
      }

      lastResetMs = now;
      dim.spawnParticle("meridian:hollow_receptacle_tear", center);
      dim.playSound("ambient.cave", center, { volume: 2.0, pitch: 0.1 });
      dim.playSound("mob.warden.sonic_boom", center, { volume: 2.0, pitch: 0.4 });
      try { dim.spawnEntity("minecraft:lightning_bolt", center); } catch (e) {}

      world.sendMessage(
        isRecoveryStar
          ? "§4§l[REALITY REFORGED]§r §eThe Nether Star sparks a new Heart inside the receptacle. The loop resets!"
          : "§4§l[REALITY TEAR]§r §cThe Heart snaps shut inside the receptacle. The eternal loop resets!"
      );

      world.setDynamicProperty("herobrine_alive", true);
      world.setDynamicProperty("survivor_defeated", false);
      world.setDynamicProperty("survivor_yielded", false);
      world.setDynamicProperty("meridian:survivor_waiting", true);
      world.setDynamicProperty("meridian:survivor_reward_given", false);
      world.setDynamicProperty("meridian:herobrine_gate_sealed", true);
      const nextGen = (Number(world.getDynamicProperty("meridian:loop_generation")) || 0) + 1;
      world.setDynamicProperty("meridian:loop_generation", nextGen);

      // Clear ALL Abyss Resonance Cocoon anchors/charges (re-seed only the fresh Iron Arena starter cocoon!)
      try {
        for (const propId of world.getDynamicPropertyIds()) {
          if (propId.startsWith("cocoon_charges_meridian:ancient_abyss_") || propId.startsWith("meridian:threshold_return_")) {
            world.setDynamicProperty(propId, undefined);
          }
        }
        const arenaCocoonKey = `cocoon_charges_meridian:ancient_abyss_${SURVIVOR_ARENA_CENTER.x - 5}_${SURVIVOR_ARENA_CENTER.y + 1}_${SURVIVOR_ARENA_CENTER.z + 18}`;
        world.setDynamicProperty(arenaCocoonKey, 4);
      } catch (e) {}

      // Remove Convergence Pearl & Return Seal + clear Abyss spawn anchors for all online players!
      // (Offline players auto-sync via meridian:loop_generation on next join!)
      try {
        for (const pl of world.getAllPlayers()) {
          clearPlayerRaidKeysAndSpawn(pl);
          try { pl.setDynamicProperty("meridian:cleared_loop_gen", nextGen); } catch (e) {}
        }
      } catch (e) {}

      try {
        const abyss = getAbyss();
        if (abyss) {
          const { x: cx, y, z: cz } = SURVIVOR_ARENA_CENTER;
          abyss.fillBlocks(
            new BlockVolume({ x: cx - 3, y: y + 1, z: cz - 29 }, { x: cx + 3, y: y + 6, z: cz - 29 }),
            "minecraft:iron_bars"
          );
        }
      } catch (e) {}

      // Return ALL players inside Sovereign Sanctum OR the Iron Arena straight to Overworld spawn!
      system.runTimeout(() => {
        const overworld = world.getDimension("minecraft:overworld");
        const owSpawn = getDefaultOverworldSpawn(overworld);
        let targets = [];
        try {
          if (dim.id === SOVEREIGN_ID) {
            targets = [...dim.getPlayers()];
          } else {
            targets = [...dim.getPlayers({ location: center, maxDistance: SCOPED_EJECT_RADIUS })];
          }
          const abyss = getAbyss();
          if (abyss) {
            for (const ap of abyss.getPlayers({ location: SURVIVOR_ARENA_CENTER, maxDistance: 96 })) {
              if (!targets.some((t) => t.id === ap.id)) targets.push(ap);
            }
          }
        } catch (e) {}

        for (const p of targets) {
          try {
            p.addEffect("blindness", 60, { amplifier: 0, showParticles: false });
            p.addEffect("darkness", 100, { amplifier: 0, showParticles: false });
            p.playSound("respawn_anchor.deplete", { volume: 2.0, pitch: 0.6 });
            try { p.runCommand("fog @s remove meridian_sovereign"); } catch (e) {}
            try { p.runCommand("fog @s remove meridian_heaven_fog"); } catch (e) {}
            try { p.runCommand("fog @s remove meridian_abyss"); } catch (e) {}
            p.teleport(owSpawn, { dimension: overworld, checkForBlocks: false });
            p.sendMessage("§4[Loop Reset]§r §7All Abyss anchors, Convergence Pearls & Return Seals dissolved. Returned to the Overworld!");
          } catch (e) {}
        }
      }, 30);
    } finally {
      resetBusy = false;
    }
  });
});
