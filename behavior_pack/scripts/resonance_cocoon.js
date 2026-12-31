// NOT POSSIBLE IN BEDROCK: Block JSON cannot natively alter bed explosion physics across custom dimensions or decrement custom respawn point charges.
// Closest workaround: Server script intercepts bed/anchor usage in Ancient Abyss to execute explosions, handles Cocoon charging with Echo Shards, auto-binds spawn on charge, teleports players back into the Abyss across unloaded chunks on death respawn, and cleanses players setting spawn.

import { world, system, EquipmentSlot, GameMode } from "@minecraft/server";

const ABYSS_ID = "meridian:ancient_abyss";
const COCOON_BLOCK_ID = "meridian:resonance_cocoon";
const ACTIVE_KEY_PROP = "active_cocoon_key";
const ACTIVE_ANCHOR_PROP = "meridian:active_cocoon";
const LEGACY_KEY_RE = /^cocoon_charges_([a-z0-9_]+:[a-z0-9_]+)_(-?\d+)_(-?\d+)_(-?\d+)$/;

function getCocoonKey(dimId, loc) {
  return `cocoon_charges_${dimId}_${Math.floor(loc.x)}_${Math.floor(loc.y)}_${Math.floor(loc.z)}`;
}

function savePlayerCocoonAnchor(player, dim, loc, chargeKey) {
  const bx = Math.floor(loc.x);
  const by = Math.floor(loc.y);
  const bz = Math.floor(loc.z);
  try {
    player.setDynamicProperty(ACTIVE_KEY_PROP, chargeKey);
    player.setDynamicProperty(
      ACTIVE_ANCHOR_PROP,
      JSON.stringify({ d: dim.id, x: bx, y: by, z: bz, k: chargeKey })
    );
  } catch (e) {}
  // Best-effort native spawn point (Bedrock still sends custom-dim deaths to Overworld first,
  // which playerSpawn intercepts cleanly below using ACTIVE_ANCHOR_PROP).
  try {
    player.setSpawnPoint({ dimension: dim, x: bx, y: by + 1, z: bz });
  } catch (e) {}
}

function clearPlayerCocoonAnchor(player, clearWorldKey = undefined) {
  if (clearWorldKey) {
    try { world.setDynamicProperty(clearWorldKey, undefined); } catch (e) {}
  }
  try { player.setDynamicProperty(ACTIVE_KEY_PROP, undefined); } catch (e) {}
  try { player.setDynamicProperty(ACTIVE_ANCHOR_PROP, undefined); } catch (e) {}
  try {
    const sp = player.getSpawnPoint();
    if (!sp || sp.dimension?.id === ABYSS_ID) {
      player.setSpawnPoint(undefined);
    }
  } catch (e) {}
}

function readPlayerCocoonAnchor(player) {
  try {
    const raw = player.getDynamicProperty(ACTIVE_ANCHOR_PROP);
    if (typeof raw === "string") {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.d === "string" &&
        typeof parsed.x === "number" &&
        typeof parsed.y === "number" &&
        typeof parsed.z === "number" &&
        typeof parsed.k === "string"
      ) {
        return parsed;
      }
    }
  } catch (e) {}
  // Legacy fallback for players who bound a Cocoon before structured anchors existed.
  try {
    const key = player.getDynamicProperty(ACTIVE_KEY_PROP);
    if (typeof key === "string") {
      const m = key.match(LEGACY_KEY_RE);
      if (m) {
        return {
          d: m[1],
          x: Number(m[2]),
          y: Number(m[3]),
          z: Number(m[4]),
          k: key,
        };
      }
    }
  } catch (e) {}
  return undefined;
}

function applyCocoonBlessing(player) {
  try { player.removeEffect("darkness"); } catch (e) {}
  try { player.removeEffect("blindness"); } catch (e) {}
  try { player.removeEffect("slowness"); } catch (e) {}
  try { player.removeEffect("wither"); } catch (e) {}
  try { player.addEffect("regeneration", 600, { amplifier: 1, showParticles: true }); } catch (e) {}
  try { player.addEffect("absorption", 600, { amplifier: 0, showParticles: true }); } catch (e) {}
}

function chargeMeter(charges) {
  const safe = Math.max(0, Math.min(4, charges));
  return "§b" + "■".repeat(safe) + "§8" + "□".repeat(4 - safe);
}

function finishCocoonRespawn(player, anchor, attempt) {
  if (!player?.isValid) return;
  let abyssDim;
  try {
    abyssDim = world.getDimension(anchor.d);
  } catch (e) {
    return;
  }

  let block;
  try {
    block = abyssDim.getBlock({ x: anchor.x, y: anchor.y, z: anchor.z });
  } catch (e) {
    // Chunk still streaming in — retry once more before giving up.
    if (attempt < 2) {
      system.runTimeout(() => finishCocoonRespawn(player, anchor, attempt + 1), 10);
    }
    return;
  }

  if (!block) {
    if (attempt < 2) {
      system.runTimeout(() => finishCocoonRespawn(player, anchor, attempt + 1), 10);
    }
    return;
  }

  if (block.typeId !== COCOON_BLOCK_ID) {
    clearPlayerCocoonAnchor(player, anchor.k);
    player.sendMessage("§c[Resonance Cocoon]§r §7Your saved Cocoon was destroyed. Spawn anchor cleared.");
    return;
  }

  let charges = Number(world.getDynamicProperty(anchor.k)) || 0;
  if (charges <= 0) {
    clearPlayerCocoonAnchor(player, anchor.k);
    player.sendMessage("§c[Resonance Cocoon]§r §7Your Cocoon is depleted. Next death returns you to the Overworld.");
    return;
  }

  charges -= 1;
  world.setDynamicProperty(anchor.k, charges);
  applyCocoonBlessing(player);
  try { player.playSound("beacon.activate", block.location, { volume: 1.0, pitch: 0.85 }); } catch (e) {}
  player.onScreenDisplay.setActionBar(`§b[Bio-Sanctuary] Returned ${chargeMeter(charges)} §e${charges}/4`);
  player.sendMessage(`§b[Resonance Cocoon]§r §7Returned to your Abyss anchor. Remaining charges: §e${charges}/4§7.`);

  if (charges === 0) {
    clearPlayerCocoonAnchor(player, anchor.k);
    player.sendMessage("§c[Resonance Cocoon]§r §7Your anchor has exhausted all charges. Your next death will return you to the Overworld spawn.");
  }
}

world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
  const { block, player, itemStack } = event;
  const dim = player.dimension;
  const isHandledBlock =
    (dim.id === ABYSS_ID && (block.typeId.includes("bed") || block.typeId === "minecraft:respawn_anchor")) ||
    block.typeId === COCOON_BLOCK_ID;

  // playerInteractWithBlock can repeat while the interaction button is held.
  // Cancel repeats for handled blocks, but run their gameplay logic only once.
  if (!event.isFirstEvent) {
    if (isHandledBlock) event.cancel = true;
    return;
  }

  // Cross-Dimensional Rejection: Beds in Ancient Abyss
  if (dim.id === ABYSS_ID && block.typeId.includes("bed")) {
    event.cancel = true;
    system.run(() => {
      if (!player?.isValid) return;
      block.setType("minecraft:air");
      dim.createExplosion(block.location, 5, { causesFire: false, breaksBlocks: true });
      player.sendMessage("§1[Dimensional Rejection]§r §7The crushing silence shatters the wood.");
    });
    return;
  }

  // Cross-Dimensional Rejection: Nether Respawn Anchor in Ancient Abyss
  if (dim.id === ABYSS_ID && block.typeId === "minecraft:respawn_anchor") {
    event.cancel = true;
    system.run(() => {
      if (!player?.isValid) return;
      block.setType("minecraft:air");
      dim.createExplosion(block.location, 6, { causesFire: true, breaksBlocks: true });
      player.sendMessage("§1[Dimensional Rejection]§r §7The cryogenic chill violently rejects the Nether's core.");
    });
    return;
  }

  // Resonance Cocoon Activation Logic
  if (block.typeId === COCOON_BLOCK_ID) {
    event.cancel = true;

    // Cross-Dimensional Explosion Matrix: Implosion outside Abyss
    if (dim.id !== ABYSS_ID) {
      system.run(() => {
        const center = {
          x: block.location.x + 0.5,
          y: block.location.y + 0.5,
          z: block.location.z + 0.5
        };

        dim.spawnParticle("meridian:cocoon_implosion", center);
        dim.playSound("mob.warden.sonic_boom", center, { volume: 2.0, pitch: 0.3 });
        dim.playSound("respawn_anchor.deplete", center, { volume: 2.0, pitch: 0.5 });

        const nearbyEntities = dim.getEntities({
          location: center,
          maxDistance: 12
        });

        for (const entity of nearbyEntities) {
          const loc = entity.location;
          const diffX = center.x - loc.x;
          const diffZ = center.z - loc.z;
          const dist = Math.hypot(diffX, diffZ) || 1;

          entity.applyKnockback({
            x: (diffX / dist) * 1.8,
            z: (diffZ / dist) * 1.8
          }, -0.5);

          if (entity.typeId === "minecraft:player") {
            entity.addEffect("darkness", 300, { amplifier: 0, showParticles: false });
            entity.addEffect("nausea", 300, { amplifier: 0, showParticles: false });
            entity.sendMessage("§5[Implosion]§r §7Atmospheric decompression triggers a devastating vacuum rupture!");
          }
        }

        system.runTimeout(() => {
          try {
            const cur = dim.getBlock(block.location);
            if (!cur || cur.typeId !== COCOON_BLOCK_ID) return;
            world.setDynamicProperty(getCocoonKey(dim.id, cur.location), undefined);
            cur.setType("minecraft:air");
            dim.createExplosion(center, 4, { causesFire: false, breaksBlocks: true });
          } catch (e) {}
        }, 20);
      });
      return;
    }

    // Inside Ancient Abyss: Charge (auto-binds!) or Spawn Set
    system.run(() => {
      if (!player?.isValid) return;
      const chargeKey = getCocoonKey(dim.id, block.location);
      let charges = Number(world.getDynamicProperty(chargeKey)) || 0;

      // Charge with Echo Shard (re-read live mainhand item so beforeEvent snapshots are never mutated)
      if (itemStack && itemStack.typeId === "minecraft:echo_shard") {
        if (charges < 4) {
          const equippable = player.getComponent("minecraft:equippable");
          if (player.getGameMode() !== GameMode.Creative) {
            const live = equippable?.getEquipment(EquipmentSlot.Mainhand);
            if (!live || live.typeId !== "minecraft:echo_shard" || live.amount < 1) {
              player.sendMessage("§c[Resonance Cocoon]§r §7Hold an Echo Shard to charge the Cocoon.");
              return;
            }
            if (live.amount > 1) {
              const updated = live.clone();
              updated.amount -= 1;
              equippable.setEquipment(EquipmentSlot.Mainhand, updated);
            } else {
              equippable.setEquipment(EquipmentSlot.Mainhand, undefined);
            }
          }

          charges += 1;
          world.setDynamicProperty(chargeKey, charges);
          // Auto-bind spawn immediately on charge (no extra empty-hand click required!).
          savePlayerCocoonAnchor(player, dim, block.location, chargeKey);

          dim.playSound("respawn_anchor.charge", block.location, { volume: 1.0, pitch: 1.2 });
          player.onScreenDisplay.setActionBar(`§b[Resonance Cocoon] ${chargeMeter(charges)} §e${charges}/4 · Spawn Anchored`);
          if (charges === 4) {
            player.sendMessage("§b[Bio-Sanctuary]§r §7Fully pressurized (4/4) and soul anchored!");
          }
          return;
        } else {
          // Already 4/4 — ensure spawn is anchored anyway!
          savePlayerCocoonAnchor(player, dim, block.location, chargeKey);
          player.onScreenDisplay.setActionBar(`§b[Resonance Cocoon] ${chargeMeter(4)} §e4/4 · Spawn Anchored`);
          player.sendMessage("§b[Resonance Cocoon]§r §7The Cocoon is fully pressurized (4/4) and anchored to you.");
          return;
        }
      }

      // Non-shard interaction: bind spawn & cleanse
      if (charges > 0) {
        savePlayerCocoonAnchor(player, dim, block.location, chargeKey);
        applyCocoonBlessing(player);

        player.playSound("beacon.activate", block.location, { volume: 1.0, pitch: 0.8 });
        player.onScreenDisplay.setActionBar(`§b[Bio-Sanctuary] Spawn Anchored ${chargeMeter(charges)} §e${charges}/4`);
        player.sendMessage("§b[Bio-Sanctuary]§r §7Pressurized resonance cleanses your afflictions and anchors your soul.");
      } else {
        player.sendMessage("§c[Resonance Cocoon]§r §7The Cocoon is depleted. Insert Echo Shards to establish a spawn anchor.");
      }
    });
  }
});

world.afterEvents.playerSpawn.subscribe((event) => {
  const { player, initialSpawn } = event;
  if (initialSpawn || !player?.isValid) return;

  const anchor = readPlayerCocoonAnchor(player);
  if (!anchor) return;

  const charges = Number(world.getDynamicProperty(anchor.k)) || 0;
  if (charges <= 0) {
    clearPlayerCocoonAnchor(player, anchor.k);
    return;
  }

  // NEVER call abyssDim.getBlock(...) while the player is still in the Overworld (chunk is unloaded).
  // Teleport into meridian:ancient_abyss FIRST with brief protection, then verify & consume charge once loaded!
  system.runTimeout(() => {
    if (!player?.isValid) return;
    let abyssDim;
    try {
      abyssDim = world.getDimension(anchor.d);
    } catch (e) {
      return;
    }
    try { player.addEffect("resistance", 100, { amplifier: 4, showParticles: false }); } catch (e) {}
    try { player.addEffect("slow_falling", 100, { amplifier: 0, showParticles: false }); } catch (e) {}
    try { player.addEffect("fire_resistance", 100, { amplifier: 0, showParticles: false }); } catch (e) {}
    try {
      player.teleport(
        { x: anchor.x + 0.5, y: anchor.y + 1.0, z: anchor.z + 0.5 },
        { dimension: abyssDim }
      );
    } catch (e) {
      console.warn("[meridian] Cocoon respawn teleport failed: " + e);
      return;
    }
    system.runTimeout(() => finishCocoonRespawn(player, anchor, 0), 10);
  }, 2);
});

world.afterEvents.playerBreakBlock.subscribe((event) => {
  if (event.brokenBlockPermutation.type.id === COCOON_BLOCK_ID) {
    const loc = event.block.location;
    const key = getCocoonKey(event.dimension.id, loc);
    world.setDynamicProperty(key, undefined);
    // If the breaker had this exact Cocoon anchored, clear their anchor too.
    if (event.player?.isValid && event.player.getDynamicProperty(ACTIVE_KEY_PROP) === key) {
      clearPlayerCocoonAnchor(event.player);
    }
  }
});
