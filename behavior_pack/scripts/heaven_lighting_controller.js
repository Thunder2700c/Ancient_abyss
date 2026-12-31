// behavior_pack/scripts/heaven_lighting_controller.js
// "Made in Heaven" celestial time-acceleration, dynamic fog, starlight speed-line streaks,
// and safe non-griefing divine lightning controller for Herobrine's Sovereign Sanctum
// (meridian:sovereign_realm).
//
// Phase Progression (driven automatically by Herobrine's presence/phase/HP, or test tags):
//   Phase 0 (Calm Sanctum):     Gentle ambient presence, baseline meridian:sovereign_fog.
//   Phase 1 (Ominous Drift):    Slow celestial sky drift, occasional distant lightning & streaks.
//   Phase 2 (Accelerating Sky): Rapid sun/moon arcs, pushes meridian:heaven_herobrine_fog,
//                               dense sky speed-lines, rhythmic divine lightning & light camerashake.
//   Phase 3 (Made in Heaven):   Extreme singularity acceleration, blinding lightning salvos,
//                               layered thunder + chime audio, sweeping starlight streaks.
//
// SAFETY GUARANTEES:
// - ZERO ray tracing required (Vibrant Visuals PBR pipeline only).
// - ZERO unintended terrain griefing or fire spread (pure emissive particle VFX + audio + shake).
// - Safe world-height clamping via dimension.heightRange + dead/death-screen Y=32767 player skip.
// - Global clock protection: world.setTimeOfDay() is world-scoped in Bedrock, so we ONLY mutate it
//   when all online players are inside meridian:sovereign_realm (or hold meridian:heaven_clock_override),
//   saving & restoring the original Overworld time once acceleration ends.
// - Mobile GPU friendly: 4-tick throttled loop, capped bursts, zero persistent loop emitters.

import { world, system, EntityComponentTypes } from "@minecraft/server";
import { SOVEREIGN_ID } from "./sovereign_realm.js";

export const HEAVEN_FOG_ID = "meridian:heaven_herobrine_fog";
export const HEAVEN_FOG_KEY = "meridian_heaven_fog";

const HEROBRINE_ID = "meridian:herobrine";
const CLONE_TAG = "meridian:herobrine_clone";

const PARTICLE_BOLT = "meridian:divine_lightning_bolt";
const PARTICLE_IMPACT = "meridian:divine_lightning_impact";
const PARTICLE_STREAKS = "meridian:heaven_time_streaks";

// Optional manual testing tags (e.g., /tag @s add meridian:heaven_phase_3)
const TAG_TEST = "meridian:heaven_test";
const TAG_PHASE_1 = "meridian:heaven_phase_1";
const TAG_PHASE_2 = "meridian:heaven_phase_2";
const TAG_PHASE_3 = "meridian:heaven_phase_3";
const TAG_CLOCK_OVERRIDE = "meridian:heaven_clock_override";

const TICK_INTERVAL = 4; // 5 Hz heartbeat — mobile-GPU safe
const TIME_MOD = 24000;
const ALLOW_GLOBAL_CLOCK_WITH_OVERWORLD_PLAYERS = false;

const PHASE_TIME_STEP = [0, 18, 110, 280]; // ticks added per 4-tick cycle
const PHASE_STREAK_EVERY = [40, 16, 8, 4]; // cycles (×4 ticks)
const PHASE_STRIKE_EVERY = [0, 48, 22, 11]; // cycles (×4 ticks)

let heartbeatCount = 0;
let savedTimeOfDay = null;
let clockActive = false;
const activeHeavenFogPlayers = new Set();
const lastPlayerPhase = new Map();

function isValidScannablePlayer(player) {
  if (!player?.isValid) return false;
  try {
    const hp = player.getComponent(EntityComponentTypes.Health);
    if (hp && hp.currentValue <= 0) return false;
  } catch (e) {}
  const loc = player.location;
  if (!loc || !Number.isFinite(loc.x) || !Number.isFinite(loc.y) || !Number.isFinite(loc.z)) {
    return false;
  }
  const { min, max } = getSafeHeightRange(player.dimension);
  return loc.y >= min && loc.y < max - 1;
}

function getSafeHeightRange(dimension) {
  let min = -64;
  let max = 320;
  try {
    const hr = dimension?.heightRange;
    if (hr && Number.isFinite(hr.min) && Number.isFinite(hr.max)) {
      min = hr.min;
      max = hr.max;
    }
  } catch (e) {}
  return { min, max };
}

function clampY(dimension, y) {
  const { min, max } = getSafeHeightRange(dimension);
  return Math.max(min + 1, Math.min(max - 2, y));
}

function resolveManualPhase(player) {
  try {
    if (player.hasTag(TAG_PHASE_3)) return 3;
    if (player.hasTag(TAG_PHASE_2)) return 2;
    if (player.hasTag(TAG_PHASE_1) || player.hasTag(TAG_TEST)) return 1;
  } catch (e) {}
  return 0;
}

function resolveBossPhase(player) {
  if (!player?.isValid || player.dimension.id !== SOVEREIGN_ID) return 0;
  try {
    const bosses = player.dimension.getEntities({
      type: HEROBRINE_ID,
      location: player.location,
      maxDistance: 120,
    });
    const realBoss = bosses.find((b) => {
      try { return !b.hasTag(CLONE_TAG); } catch (e) { return false; }
    });
    if (!realBoss) return 0;
    const inCombat = realBoss.getDynamicProperty("meridian:hb_in_combat") === true;
    const storedPhase = realBoss.getDynamicProperty("meridian:hb_phase");
    const hp = realBoss.getComponent(EntityComponentTypes.Health);
    const ratio = hp && hp.effectiveMax > 0 ? hp.currentValue / hp.effectiveMax : 1;

    if (!inCombat) return 0;
    if (storedPhase === 3 || ratio <= 0.33) return 3;
    if (storedPhase === 2 || ratio <= 0.66) return 2;
    return 1;
  } catch (e) {
    return 0;
  }
}

export function clearHeavenFogForPlayer(player) {
  if (!player) return;
  activeHeavenFogPlayers.delete(player.id);
  lastPlayerPhase.delete(player.id);
  if (!player.isValid) return;
  try {
    player.runCommand("fog @s remove " + HEAVEN_FOG_KEY);
  } catch (e) {}
}

function syncHeavenFog(player, phase) {
  const shouldPush = phase >= 2;
  const hasFog = activeHeavenFogPlayers.has(player.id);
  if (shouldPush && !hasFog) {
    try {
      player.runCommand("fog @s remove " + HEAVEN_FOG_KEY);
      player.runCommand("fog @s push " + HEAVEN_FOG_ID + " " + HEAVEN_FOG_KEY);
      activeHeavenFogPlayers.add(player.id);
    } catch (e) {}
  } else if (!shouldPush && hasFog) {
    try {
      player.runCommand("fog @s remove " + HEAVEN_FOG_KEY);
      activeHeavenFogPlayers.delete(player.id);
    } catch (e) {}
  }
}

function announcePhaseShift(player, prevPhase, phase) {
  if (phase <= prevPhase || phase === 0) return;
  try {
    if (phase === 1) {
      player.playSound("block.amethyst_block.chime", { volume: 0.7, pitch: 0.75 });
      player.onScreenDisplay.setActionBar("§e✦ The sky begins to drift faster...");
    } else if (phase === 2) {
      player.playSound("ambient.weather.thunder", { volume: 0.9, pitch: 1.25 });
      player.playSound("block.amethyst_block.chime", { volume: 0.85, pitch: 1.15 });
      player.runCommand("camerashake add @s 0.16 0.45 rotational");
      player.onScreenDisplay.setActionBar("§6§l✦ HEAVEN ACCELERATES §r§7— Sun and twilight collide!");
    } else if (phase === 3) {
      player.playSound("ambient.weather.thunder", { volume: 1.1, pitch: 1.4 });
      player.playSound("mob.warden.sonic_boom", { volume: 0.75, pitch: 1.6 });
      player.runCommand("camerashake add @s 0.28 0.7 rotational");
      player.onScreenDisplay.setActionBar("§f§l✦ MADE IN HEAVEN §r§d— Time reaches the singularity!");
    }
  } catch (e) {}
}

function spawnSkyStreaks(player, phase) {
  try {
    const dim = player.dimension;
    const base = player.location;
    const burstCount = phase >= 3 ? 2 : 1;
    for (let i = 0; i < burstCount; i++) {
      const y = clampY(dim, base.y + (i === 0 ? 0.5 : 6.0));
      dim.spawnParticle(PARTICLE_STREAKS, {
        x: base.x + (Math.random() - 0.5) * 6,
        y,
        z: base.z + (Math.random() - 0.5) * 6,
      });
    }
  } catch (e) {}
}

function spawnDivineLightningNear(player, phase) {
  try {
    const dim = player.dimension;
    const strikes = phase >= 3 ? 2 : 1;
    const minRadius = phase >= 3 ? 9 : 14;
    const maxRadius = phase >= 3 ? 24 : 30;
    const base = player.location;
    for (let i = 0; i < strikes; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = minRadius + Math.random() * (maxRadius - minRadius);
      const sx = base.x + Math.cos(angle) * dist;
      const sz = base.z + Math.sin(angle) * dist;
      const groundY = dim.id === SOVEREIGN_ID ? 0.1 : base.y;
      const sy = clampY(dim, groundY);
      const loc = { x: sx, y: sy, z: sz };
      dim.spawnParticle(PARTICLE_BOLT, loc);
      dim.spawnParticle(PARTICLE_IMPACT, loc);
      dim.playSound("ambient.weather.thunder", loc, {
        volume: phase >= 3 ? 1.15 : 0.75,
        pitch: phase >= 3 ? 1.25 + Math.random() * 0.25 : 0.95 + Math.random() * 0.2,
      });
      if (phase >= 2) {
        dim.playSound("block.amethyst_block.chime", loc, {
          volume: phase >= 3 ? 0.85 : 0.55,
          pitch: 1.45 + Math.random() * 0.3,
        });
      }
    }
    if (phase >= 2) {
      player.runCommand(
        phase >= 3
          ? "camerashake add @s 0.18 0.38 positional"
          : "camerashake add @s 0.1 0.28 positional"
      );
    }
  } catch (e) {}
}

function restoreClockIfNeeded() {
  if (!clockActive) return;
  clockActive = false;
  if (savedTimeOfDay !== null) {
    try {
      world.setTimeOfDay(savedTimeOfDay);
    } catch (e) {}
    savedTimeOfDay = null;
  }
}

function updateHeavenLighting() {
  heartbeatCount += 1;
  const players = world.getAllPlayers();
  if (players.length === 0) {
    restoreClockIfNeeded();
    return;
  }

  let highestPhase = 0;
  let allInSovereign = true;
  let hasClockOverride = false;
  let anyAcceleratedTarget = false;

  for (const player of players) {
    if (!player?.isValid) continue;
    const inSov = player.dimension.id === SOVEREIGN_ID;
    const manualPhase = resolveManualPhase(player);
    if (!inSov) allInSovereign = false;
    try {
      if (player.hasTag(TAG_CLOCK_OVERRIDE)) hasClockOverride = true;
    } catch (e) {}

    if (!inSov && manualPhase === 0) {
      if (activeHeavenFogPlayers.has(player.id)) clearHeavenFogForPlayer(player);
      continue;
    }
    if (!isValidScannablePlayer(player)) continue;

    const phase = Math.max(manualPhase, resolveBossPhase(player));
    if (phase > highestPhase) highestPhase = phase;
    if (phase > 0) anyAcceleratedTarget = true;

    const prevPhase = lastPlayerPhase.get(player.id) ?? 0;
    if (prevPhase !== phase) {
      syncHeavenFog(player, phase);
      announcePhaseShift(player, prevPhase, phase);
      lastPlayerPhase.set(player.id, phase);
    }

    const streakEvery = PHASE_STREAK_EVERY[phase] ?? 40;
    if (heartbeatCount % streakEvery === 0) {
      spawnSkyStreaks(player, phase);
    }

    const strikeEvery = PHASE_STRIKE_EVERY[phase] ?? 0;
    if (strikeEvery > 0 && heartbeatCount % strikeEvery === 0) {
      spawnDivineLightningNear(player, phase);
    }
  }

  const canAccelerateClock =
    anyAcceleratedTarget &&
    highestPhase > 0 &&
    (ALLOW_GLOBAL_CLOCK_WITH_OVERWORLD_PLAYERS || allInSovereign || hasClockOverride);

  if (canAccelerateClock) {
    try {
      const current = world.getTimeOfDay();
      if (!clockActive) {
        savedTimeOfDay = current;
        clockActive = true;
      }
      const step = PHASE_TIME_STEP[highestPhase] ?? 0;
      if (step > 0) {
        // Wrap smoothly across 0..23999 for rapid white-gold <-> cosmic violet cycles
        world.setTimeOfDay((current + step) % TIME_MOD);
      }
    } catch (e) {}
  } else {
    restoreClockIfNeeded();
  }
}

export function initHeavenLightingController() {
  world.afterEvents.worldLoad.subscribe(() => {
    world.afterEvents.playerDimensionChange.subscribe((event) => {
      if (event.fromDimension.id === SOVEREIGN_ID) {
        clearHeavenFogForPlayer(event.player);
      }
    });
    world.afterEvents.playerLeave.subscribe((event) => {
      activeHeavenFogPlayers.delete(event.playerId);
      lastPlayerPhase.delete(event.playerId);
    });
    world.afterEvents.entityDie.subscribe((event) => {
      const dead = event.deadEntity;
      if (!dead || dead.typeId !== HEROBRINE_ID) return;
      try {
        if (dead.hasTag(CLONE_TAG)) return;
      } catch (e) {}
      if (dead.dimension.id !== SOVEREIGN_ID) return;
      // Snap time peacefully back and clear combat overdrive fog on victory!
      restoreClockIfNeeded();
      for (const p of dead.dimension.getPlayers({ location: dead.location, maxDistance: 256 })) {
        clearHeavenFogForPlayer(p);
        try {
          p.playSound("block.amethyst_block.chime", { volume: 1.0, pitch: 0.9 });
        } catch (e) {}
      }
    });
    system.runInterval(updateHeavenLighting, TICK_INTERVAL);
  });
}
