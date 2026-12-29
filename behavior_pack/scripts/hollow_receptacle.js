// NOT POSSIBLE IN BEDROCK: Native Trial Vault components cannot be configured via custom block JSON to filter arbitrary custom key items or trigger scripted multi-entity dimensional ejections.
// Closest workaround: Server script intercepts item interaction on meridian:hollow_receptacle with meridian:heart_of_herobrine, initiates reality-tearing lightning, resurrects Herobrine, triggers the Survivor's amnesiac loop, and ejects all players back to their spawn point.

import { world, system, EquipmentSlot, GameMode, BlockVolume } from "@minecraft/server";
import { SOVEREIGN_ID } from "./sovereign_realm.js";
import { getAbyss } from "./dimension.js";
import { SURVIVOR_ARENA_CENTER } from "./structures/abyss_structures.js";

function getDefaultOverworldSpawn(overworld) {
  const spawn = world.getDefaultSpawnLocation();
  if (spawn.y < 32767) {
    return spawn;
  }

  try {
    const surface = overworld.getTopmostBlock({ x: spawn.x, z: spawn.z });
    if (surface) {
      return { x: spawn.x, y: surface.location.y + 1, z: spawn.z };
    }
  } catch (error) {
    console.warn("[meridian] Could not resolve the default spawn surface: " + error);
  }

  // The world spawn's configured X/Z are still preserved if its chunk is unavailable.
  return { x: spawn.x, y: 72, z: spawn.z };
}

world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
  const { block, player, itemStack } = event;

  if (block.typeId !== "meridian:hollow_receptacle") return;

  event.cancel = true;
  // The replacement interaction event can repeat while the button is held.
  if (!event.isFirstEvent) return;

  if (!itemStack || itemStack.typeId !== "meridian:heart_of_herobrine") {
    system.run(() => {
      player.sendMessage("§5[The Hollow Receptacle]§r §7The receptacle remains sealed. It demands the Heart of Herobrine.");
      player.playSound("respawn_anchor.deplete", { volume: 0.8, pitch: 0.5 });
    });
    return;
  }

  system.run(() => {
    const dim = player.dimension;
    const center = {
      x: block.location.x + 0.5,
      y: block.location.y + 0.5,
      z: block.location.z + 0.5
    };

    // Consume the Heart of Herobrine
    const equippable = player.getComponent("minecraft:equippable");
    if (equippable && player.getGameMode() !== GameMode.Creative) {
      equippable.setEquipment(EquipmentSlot.Mainhand, undefined);
    }

    // Audio-visual reality tear
    dim.spawnParticle("meridian:hollow_receptacle_tear", center);
    dim.playSound("ambient.cave", center, { volume: 2.0, pitch: 0.1 });
    dim.playSound("mob.warden.sonic_boom", center, { volume: 2.0, pitch: 0.4 });

    try {
      dim.spawnEntity("minecraft:lightning_bolt", center);
    } catch (e) {
      // Lightning spawn protection
    }

    world.sendMessage("§4§l[REALITY TEAR]§r §cThe Heart snaps shut inside the receptacle. The eternal loop resets!");

    // Resurrect Herobrine
    world.setDynamicProperty("herobrine_alive", true);
    world.setDynamicProperty("herobrine_in_combat", false);

    try {
      // Clear any leftover Herobrine clones before respawning the real boss on the dais
      for (const old of dim.getEntities({ type: "meridian:herobrine" })) {
        try { if (old.hasTag("meridian:herobrine_clone")) old.remove(); } catch (err) {}
      }
      const spawnPos = dim.id === SOVEREIGN_ID
        ? { x: 0.5, y: 1, z: 0.5 }
        : { x: center.x, y: center.y + 1.0, z: center.z };
      const hb = dim.spawnEntity("meridian:herobrine", spawnPos);
      try { hb.triggerEvent("meridian:set_real_boss"); } catch (err) {}
      try { hb.triggerEvent("meridian:set_neutral"); } catch (err) {}
    } catch (e) {
      // Entity spawn safety fallback
    }

    // Reset Survivor Amnesiac Loop & re-seal Herobrine's Golden Fold Gate
    world.setDynamicProperty("survivor_defeated", false);
    world.setDynamicProperty("survivor_yielded", false);
    world.setDynamicProperty("meridian:survivor_waiting", true);
    world.setDynamicProperty("meridian:herobrine_gate_sealed", true);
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

    // Eject all players in the Ancient Abyss back to their spawn point after 30 ticks
    system.runTimeout(() => {
      const abyssPlayers = dim.getPlayers();
      for (const p of abyssPlayers) {
        p.addEffect("blindness", 60, { amplifier: 0, showParticles: false });
        p.addEffect("darkness", 100, { amplifier: 0, showParticles: false });
        p.playSound("respawn_anchor.deplete", { volume: 2.0, pitch: 0.6 });

        const spawn = p.getSpawnPoint();
        if (spawn) {
          p.teleport(
            { x: spawn.x, y: spawn.y, z: spawn.z },
            { dimension: spawn.dimension, checkForBlocks: false }
          );
        } else {
          const overworld = world.getDimension("minecraft:overworld");
          const fallbackSpawn = getDefaultOverworldSpawn(overworld);
          p.teleport(
            fallbackSpawn,
            { dimension: overworld, checkForBlocks: false }
          );
        }
        p.sendMessage("§4[Temporal Ejection]§r §7Reality violently snaps shut, casting you out of the abyss!");
      }
    }, 30);
  });
});
