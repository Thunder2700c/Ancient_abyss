// behavior_pack/scripts/heaven_lighting_controller.js
// "Made in Heaven" celestial time-acceleration, dynamic volumetric fog, starlight speed-lines,
// celestial astronomical clock halo, singularity pulses, Dais light pillars, white-gold camera
// flashes, clockwork audio, and safe non-griefing divine lightning for Herobrine's Sovereign
// Sanctum (meridian:sovereign_realm).
//
// Phase Progression (driven automatically by Herobrine's presence/phase/HP, or test tags):
//   Phase 0 (Calm Sanctum):     Subtle Dais light pillars, baseline meridian:sovereign_fog.
//   Phase 1 (Ominous Drift):    Slow non-linear sky drift, distant lightning, soft clock tick, streaks.
//   Phase 2 (Accelerating Sky): Rapid surging sun/moon arcs, pushes meridian:heaven_herobrine_fog,
//                               clock halo under Herobrine, dense speed-lines, lightning & light shake.
//   Phase 3 (Made in Heaven):   Extreme singularity acceleration, blinding pearlescent camera flash
//                               pulses, dual divine lightning salvos, clockwork chime crescendo & trails.
//
// SAFETY GUARANTEES:
// - ZERO ray tracing required (Vibrant Visuals PBR pipeline only).
// - ZERO unintended terrain griefing or fire spread (pure additive emissive particle VFX + audio).
// - Safe world-height clamping via dimension.heightRange + dead/death-screen Y=32767 player skip.
// - Global clock protection: world.setTimeOfDay() is world-scoped in Bedrock, so we ONLY mutate it
//   when all online players are inside meridian:sovereign_realm (or hold meridian:heaven_clock_override),
//   saving & restoring the original Overworld time once acceleration ends.
// - Mobile GPU friendly: 4-tick throttled heartbeat, capped bursts, zero persistent loop emitters.

import { world, system, EntityComponentTypes } from "@minecraft/server";
import { SOVEREIGN_ID } from "./sovereign_realm.js";

export const HEAVEN_FOG_ID = "meridian:heaven_herobrine_fog";
export const HEAVEN_FOG_KEY = "meridian_heaven_fog";

const HEROBRINE_ID = "meridian:herobrine";
const CLONE_TAG = "meridian:herobrine_clone";

const PARTICLE_BOLT = "meridian:divine_lightning_bolt";
const PARTICLE_IMPACT = "meridian:divine_lightning_impact";
const PARTICLE_STREAKS = "meridian:heaven_time_streaks";
const PARTICLE_CLOCK = "meridian:heaven_clock_ring";
const PARTICLE_PULSE = "meridian:heaven_singularity_pulse";
const PARTICLE_PILLAR = "meridian:heaven_pillar_beam";
const PARTICLE_TRAIL = "meridian:herobrine_ascension_trail";
const PARTICLE_NEBULA = "meridian:heaven_nebula_ring";
const PARTICLE_BABYLON = "meridian:babylon_ripple";

// Corner beacon coordinates matching ensureSovereignOriginBuilt() in sovereign_realm.js
const DAIS_PILLARS = [
  [-4.5, 7.5, -4.5],
  [5.5, 7.5, -4.5],
  [-4.5, 7.5, 5.5],
  [5.5, 7.5, 5.5],
];

// Optional manual testing tags (e.g., /tag @s add meridian:heaven_phase_3)
const TAG_TEST = "meridian:heaven_test";
const TAG_PHASE_1 = "meridian:heaven_phase_1";
const TAG_PHASE_2 = "meridian:heaven_phase_2";
const TAG_PHASE_3 = "meridian:heaven_phase_3";
const TAG_CLOCK_OVERRIDE = "meridian:heaven_clock_override";

const TICK_INTERVAL = 4; // 5 Hz heartbeat — mobile-GPU safe
const TIME_MOD = 24000;
const ALLOW_GLOBAL_CLOCK_WITH_OVERWORLD_PLAYERS = false;

const PHASE_TIME_STEP = [0, 20, 118, 290]; // base ticks added per 4-tick cycle
const PHASE_STREAK_EVERY = [20, 14, 8, 4]; // cycles (×4 ticks)
const PHASE_STRIKE_EVERY = [72, 48, 22, 11]; // cycles (×4 ticks)
const PHASE_CLOCK_TICK_EVERY = [0, 12, 6, 3]; // cycles (×4 ticks)
const PHASE_HALO_EVERY = [10, 10, 10, 8]; // cycles (×4 ticks)
const PHASE_PILLAR_EVERY = [12, 10, 7, 5]; // cycles (×4 ticks)
const PHASE_BABYLON_EVERY = [14, 10, 7, 5]; // cycles (×4 ticks)

let heartbeatCount = 0;
let savedTimeOfDay = null;
let clockActive = false;
const activeHeavenFogPlayers = new Set();
const lastPlayerPhase = new Map();
const lastFlashAt = new Map();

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

function findRealHerobrineNear(player) {
  if (!player?.isValid || player.dimension.id !== SOVEREIGN_ID) return undefined;
  try {
    const bosses = player.dimension.getEntities({
      type: HEROBRINE_ID,
      location: player.location,
      maxDistance: 120,
    });
    return bosses.find((b) => {
      try { return !b.hasTag(CLONE_TAG); } catch (e) { return false; }
    });
  } catch (e) {
    return undefined;
  }
}

function resolveBossPhase(realBoss) {
  if (!realBoss?.isValid) return 0;
  try {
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

function flashWhiteGold(player, fadeIn = 0.04, hold = 0.04, fadeOut = 0.12, minGapMs = 2200) {
  if (!player?.isValid) return;
  const now = Date.now();
  const prev = lastFlashAt.get(player.id) ?? 0;
  if (now - prev < minGapMs) return;
  lastFlashAt.set(player.id, now);
  // Hard-capped to punchy 2-4 tick lightning flash so the viewport never stays whitened
  const fi = Math.min(0.05, Math.max(0.02, fadeIn));
  const hd = Math.min(0.05, Math.max(0.02, hold));
  const fo = Math.min(0.12, Math.max(0.06, fadeOut));
  try {
    player.runCommand(`camera @s fade time ${fi} ${hd} ${fo} color 255 228 181`);
  } catch (e) {}
}

export function clearHeavenFogForPlayer(player) {
  if (!player) return;
  activeHeavenFogPlayers.delete(player.id);
  lastPlayerPhase.delete(player.id);
  lastFlashAt.delete(player.id);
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

function announcePhaseShift(player, prevPhase, phase, realBoss) {
  if (phase <= prevPhase || phase === 0) return;
  try {
    const pulseAnchor = realBoss?.isValid ? realBoss.location : player.location;
    const pulseLoc = { x: pulseAnchor.x, y: clampY(player.dimension, pulseAnchor.y), z: pulseAnchor.z };
    if (phase === 1) {
      player.playSound("block.amethyst_block.chime", { volume: 0.7, pitch: 0.75 });
      player.onScreenDisplay.setActionBar("§e✦ The sky begins to drift faster...");
    } else if (phase === 2) {
      player.playSound("ambient.weather.thunder", { volume: 0.9, pitch: 1.25 });
      player.playSound("block.amethyst_block.chime", { volume: 0.85, pitch: 1.15 });
      player.dimension.spawnParticle(PARTICLE_PULSE, pulseLoc);
      player.dimension.spawnParticle(PARTICLE_CLOCK, pulseLoc);
      flashWhiteGold(player, 0.04, 0.03, 0.1, 1500);
      player.runCommand("camerashake add @s 0.16 0.45 rotational");
      player.onScreenDisplay.setActionBar("§6§l✦ HEAVEN ACCELERATES §r§7— Sun and twilight collide!");
    } else if (phase === 3) {
      player.playSound("ambient.weather.thunder", { volume: 1.15, pitch: 1.4 });
      player.playSound("mob.warden.sonic_boom", { volume: 0.8, pitch: 1.6 });
      player.dimension.spawnParticle(PARTICLE_PULSE, pulseLoc);
      player.dimension.spawnParticle(PARTICLE_CLOCK, pulseLoc);
      flashWhiteGold(player, 0.04, 0.04, 0.12, 1200);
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

function spawnClockworkTick(player, phase) {
  try {
    const odd = (heartbeatCount % 2) === 0;
    const basePitch = phase === 3 ? 1.65 : phase === 2 ? 1.25 : 0.9;
    player.playSound("block.amethyst_block.resonate", {
      volume: phase === 3 ? 0.34 : 0.22,
      pitch: odd ? basePitch : basePitch + 0.18,
    });
  } catch (e) {}
}

function spawnBossHaloAndTrail(dim, anchor, phase) {
  try {
    const trailLoc = { x: anchor.x, y: clampY(dim, anchor.y), z: anchor.z };
    dim.spawnParticle(PARTICLE_TRAIL, trailLoc);
    const haloEvery = PHASE_HALO_EVERY[phase] ?? 0;
    if (haloEvery > 0 && heartbeatCount % haloEvery === 0) {
      dim.spawnParticle(PARTICLE_CLOCK, {
        x: anchor.x,
        y: clampY(dim, dim.id === SOVEREIGN_ID ? 0.15 : anchor.y),
        z: anchor.z,
      });
    }
  } catch (e) {}
}

function spawnDaisPillars(dim) {
  try {
    for (const [px, py, pz] of DAIS_PILLARS) {
      dim.spawnParticle(PARTICLE_PILLAR, { x: px, y: clampY(dim, py), z: pz });
    }
  } catch (e) {}
}

function spawnOverheadClock(dim, phase) {
  try {
    // Rotating cosmic nebula vortex framing the ornate golden astronomical clock high above the Dais
    dim.spawnParticle(PARTICLE_NEBULA, { x: 0.5, y: clampY(dim, 22.0), z: 0.5 });
    dim.spawnParticle(PARTICLE_CLOCK, { x: 0.5, y: clampY(dim, 20.5), z: 0.5 });
    if (phase >= 2) {
      dim.spawnParticle(PARTICLE_CLOCK, { x: 0.5, y: clampY(dim, 24.0), z: 0.5 });
    }
  } catch (e) {}
}

function spawnBabylonPortals(dim, bossLoc, phase) {
  try {
    // Floating golden Gate of Babylon summoning portals flanking Herobrine!
    const count = phase >= 3 ? 4 : phase >= 2 ? 3 : 2;
    const radius = phase >= 2 ? 4.2 : 3.4;
    for (let i = 0; i < count; i++) {
      const angle = (i * Math.PI * 2) / count + heartbeatCount * 0.17;
      const px = bossLoc.x + Math.cos(angle) * radius;
      const pz = bossLoc.z + Math.sin(angle) * radius;
      const py = clampY(dim, bossLoc.y + 2.4 + (i % 2) * 1.1);
      dim.spawnParticle(PARTICLE_BABYLON, { x: px, y: py, z: pz });
    }
  } catch (e) {}
}

function spawnDivineLightningNear(player, phase) {
  try {
    const dim = player.dimension;
    const strikes = phase >= 3 ? 2 : 1;
    const minRadius = phase >= 3 ? 9 : phase === 0 ? 18 : 14;
    const maxRadius = phase >= 3 ? 24 : phase === 0 ? 34 : 30;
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
      if (phase >= 3 && i === 0) {
        dim.spawnParticle(PARTICLE_PULSE, loc);
      }
      dim.playSound("ambient.weather.thunder", loc, {
        volume: phase >= 3 ? 1.1 : phase === 0 ? 0.4 : 0.75,
        pitch: phase >= 3 ? 1.25 + Math.random() * 0.25 : 0.95 + Math.random() * 0.2,
      });
      if (phase >= 2) {
        dim.playSound("block.amethyst_block.chime", loc, {
          volume: phase >= 3 ? 0.8 : 0.5,
          pitch: 1.45 + Math.random() * 0.3,
        });
      }
    }
    if (phase >= 2) {
      player.runCommand(
        phase >= 3
          ? "camerashake add @s 0.16 0.32 positional"
          : "camerashake add @s 0.1 0.24 positional"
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

function computeNonLinearStep(baseStep, currentTime) {
  // Subtle surge wave so twilight whips rapidly while white-gold zenith blooms hang slightly longer
  const norm = (currentTime % TIME_MOD) / TIME_MOD; // 0.0..1.0
  const pulse = 0.72 + 0.58 * Math.pow(Math.sin(norm * Math.PI), 1.4);
  return Math.max(1, Math.round(baseStep * pulse));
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
  let daisPillarDim;
  let daisHighestPhase = 0;
  const seenBossIds = new Set();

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

    const realBoss = inSov ? findRealHerobrineNear(player) : undefined;
    const phase = Math.max(manualPhase, resolveBossPhase(realBoss));
    if (phase > highestPhase) highestPhase = phase;
    if (phase > 0) anyAcceleratedTarget = true;

    const prevPhase = lastPlayerPhase.get(player.id) ?? 0;
    if (prevPhase !== phase) {
      syncHeavenFog(player, phase);
      announcePhaseShift(player, prevPhase, phase, realBoss);
      lastPlayerPhase.set(player.id, phase);
    }

    if (inSov && Math.hypot(player.location.x, player.location.z) <= 96) {
      daisPillarDim = player.dimension;
      if (phase > daisHighestPhase) daisHighestPhase = phase;
    }

    // Ascension trail, Gate of Babylon portals & astronomical clock halo on real Herobrine
    if (realBoss?.isValid && !seenBossIds.has(realBoss.id)) {
      seenBossIds.add(realBoss.id);
      if (heartbeatCount % (PHASE_BABYLON_EVERY[phase] ?? 14) === 0) {
        spawnBabylonPortals(realBoss.dimension, realBoss.location, phase);
      }
      if (phase >= 1) {
        spawnBossHaloAndTrail(realBoss.dimension, realBoss.location, phase);
      }
    } else if (!realBoss && manualPhase >= 2) {
      spawnBossHaloAndTrail(player.dimension, player.location, phase);
      if (heartbeatCount % (PHASE_BABYLON_EVERY[phase] ?? 7) === 0) {
        spawnBabylonPortals(player.dimension, player.location, phase);
      }
    }

    const streakEvery = PHASE_STREAK_EVERY[phase] ?? 40;
    if (heartbeatCount % streakEvery === 0) {
      spawnSkyStreaks(player, phase);
    }

    const tickEvery = PHASE_CLOCK_TICK_EVERY[phase] ?? 0;
    if (tickEvery > 0 && heartbeatCount % tickEvery === 0) {
      spawnClockworkTick(player, phase);
    }

    const strikeEvery = PHASE_STRIKE_EVERY[phase] ?? 0;
    if (strikeEvery > 0 && heartbeatCount % strikeEvery === 0) {
      spawnDivineLightningNear(player, phase);
    }
  }

  if (daisPillarDim) {
    if (heartbeatCount % (PHASE_PILLAR_EVERY[daisHighestPhase] ?? 12) === 0) {
      spawnDaisPillars(daisPillarDim);
    }
    if (heartbeatCount % (PHASE_HALO_EVERY[daisHighestPhase] ?? 8) === 0) {
      spawnOverheadClock(daisPillarDim, daisHighestPhase);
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
      const baseStep = PHASE_TIME_STEP[highestPhase] ?? 0;
      if (baseStep > 0) {
        const step = computeNonLinearStep(baseStep, current);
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
      lastFlashAt.delete(event.playerId);
    });
    world.afterEvents.entityDie.subscribe((event) => {
      const dead = event.deadEntity;
      if (!dead || dead.typeId !== HEROBRINE_ID) return;
      try {
        if (dead.hasTag(CLONE_TAG)) return;
      } catch (e) {}
      if (dead.dimension.id !== SOVEREIGN_ID) return;
      // Singularity collapse burst + snap time peacefully back on victory!
      restoreClockIfNeeded();
      try {
        const loc = { x: dead.location.x, y: clampY(dead.dimension, dead.location.y), z: dead.location.z };
        dead.dimension.spawnParticle(PARTICLE_PULSE, loc);
        dead.dimension.spawnParticle(PARTICLE_CLOCK, loc);
      } catch (e) {}
      for (const p of dead.dimension.getPlayers({ location: dead.location, maxDistance: 256 })) {
        clearHeavenFogForPlayer(p);
        flashWhiteGold(p, 0.04, 0.04, 0.12, 0);
        try {
          p.playSound("block.amethyst_block.chime", { volume: 1.0, pitch: 0.9 });
        } catch (e) {}
      }
    });
    system.runInterval(updateHeavenLighting, TICK_INTERVAL);
  });
}
