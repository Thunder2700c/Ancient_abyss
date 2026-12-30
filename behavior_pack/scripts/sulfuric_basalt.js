// Phase 13 — Sulfuric Basalt hazard.
// The Script API has no dedicated thermal damage source or continuous block-mining
// progress event. This approximation applies magic damage on contact, when mining
// starts (where that pre-release event is available), and on melee block-hit events.
// All sources share a one-hit-per-player-per-second limiter.
//
// Runtime armor interaction still needs in-game verification; this does not claim
// a native thermal damage type.

import { world, system, GameMode } from "@minecraft/server";

const BASALT_ID = "meridian:sulfuric_basalt";
const DAMAGE_PER_SECOND = 4;
const DAMAGE_INTERVAL_TICKS = 20;
const lastDamageTick = new Map();

function applyBasaltHazard(player, block) {
  if (!player?.isValid || player.isSneaking) {
    return;
  }
  try {
    const gm = player.getGameMode();
    if (gm === GameMode.Creative || gm === GameMode.Spectator) return;
  } catch (e) {}

  const now = system.currentTick;
  const last = lastDamageTick.get(player.id) ?? -DAMAGE_INTERVAL_TICKS;
  if (now - last < DAMAGE_INTERVAL_TICKS) {
    return;
  }
  lastDamageTick.set(player.id, now);

  player.applyDamage(DAMAGE_PER_SECOND, { cause: "magic" });
  try {
    player.playSound("random.fizz", { volume: 0.8, pitch: 0.8 });
    block.dimension.spawnParticle("meridian:sulfuric_steam", {
      x: block.location.x + 0.5,
      y: block.location.y + 1.0,
      z: block.location.z + 0.5
    });
  } catch (error) {
    console.warn("[meridian] Sulfuric Basalt contact effects failed: " + error);
  }
}

world.afterEvents.worldLoad.subscribe(() => {
  // Standing contact hazard.
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      try {
        const gm = player.getGameMode();
        if (gm === GameMode.Creative || gm === GameMode.Spectator || player.isSneaking) {
          continue;
        }
        const loc = player.location;
        const blockBelow = player.dimension.getBlock({
          x: Math.floor(loc.x),
          y: Math.floor(loc.y - 0.1),
          z: Math.floor(loc.z)
        });
        if (blockBelow?.typeId !== BASALT_ID) {
          continue;
        }

        try {
          blockBelow.dimension.spawnParticle("meridian:sulfuric_steam", {
            x: blockBelow.location.x + 0.5,
            y: blockBelow.location.y + 1.0,
            z: blockBelow.location.z + 0.5
          });
        } catch (error) {
          // Particle failure must not stop the damage scan.
        }
        applyBasaltHazard(player, blockBelow);
      } catch (error) {
        console.warn("[meridian] Sulfuric Basalt scan skipped " + player.name + ": " + error);
      }
    }
  }, DAMAGE_INTERVAL_TICKS);

  // Mining hazard: punish the player as soon as they begin breaking the chimney.
  const startBreakingSignal = world.afterEvents.playerStartBreakingBlock;
  if (startBreakingSignal?.subscribe) {
    startBreakingSignal.subscribe((event) => {
      try {
        if (event.block?.typeId === BASALT_ID) {
          applyBasaltHazard(event.player, event.block);
        }
      } catch (error) {
        console.warn("[meridian] Sulfuric Basalt mining hazard skipped: " + error);
      }
    });
  }

  // Mining/hitting hazard: deal the same 4 damage at most once per second while the
  // player repeatedly hits a Sulfuric Basalt block without sneaking.
  world.afterEvents.entityHitBlock.subscribe((event) => {
    const player = event.damagingEntity;
    const block = event.hitBlock;
    if (player?.typeId !== "minecraft:player" || block?.typeId !== BASALT_ID) {
      return;
    }
    applyBasaltHazard(player, block);
  });

  world.afterEvents.playerLeave.subscribe((event) => {
    lastDamageTick.delete(event.playerId);
  });
});
