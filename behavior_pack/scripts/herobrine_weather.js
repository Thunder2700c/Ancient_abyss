// behavior_pack/scripts/herobrine_weather.js
// Herobrine weather aura: rain, blizzard, and sandstorm VFX emitted around the real
// Herobrine during encounter phases, plus the blizzard/sandstorm ambient loops.
//
// Weather particle definitions (meridian:hb_*), textures, and ambient sound clips are
// adapted from VFXCore v1.8.3 by XiaoCraft (user-supplied reference add-on) and re-keyed
// for the meridian namespace. See THIRD_PARTY_NOTICES.md.

import { world, system } from "@minecraft/server";
import { emit, qualityScale, getHeightRange, hasPlayerNearby } from "./vfx.js";

const HEROBRINE_ID = "meridian:herobrine";
const CLONE_TAG = "meridian:herobrine_clone";

const SOUND_BLIZZARD = "meridian:hb_blizzard";
const SOUND_SANDSTORM = "meridian:hb_sandstorm";
const SOUND_RETRIGGER_TICKS = 280;
const SOUND_RANGE = 44;

const FX_RAIN_SHEET = "meridian:hb_rain_sheet";
const FX_WIND_WISP = "meridian:hb_wind_wisp";
const FX_RAIN_SURFACE_2 = "meridian:hb_rain_surface_2";
const FX_RAIN_SURFACE_3 = "meridian:hb_rain_surface_3";
const FX_RAIN_SURFACE_4 = "meridian:hb_rain_surface_4";
const FX_BLIZZARD_1 = "meridian:hb_blizzard_1";
const FX_BLIZZARD_2 = "meridian:hb_blizzard_2";
const FX_BLIZZARD_3 = "meridian:hb_blizzard_3";
const FX_BLIZZARD_4 = "meridian:hb_blizzard_4";
const FX_BLIZZARD_5 = "meridian:hb_blizzard_5";
const FX_SANDSTORM_1 = "meridian:hb_sandstorm_1";
const FX_SANDSTORM_2 = "meridian:hb_sandstorm_2";
const FX_SANDSTORM_3 = "meridian:hb_sandstorm_3";
const FX_SANDSTORM_4 = "meridian:hb_sandstorm_4";

const soundState = new Map();
let initialized = false;

const chance = (probability) => Math.random() < probability;
const scaledChance = (base, q) => Math.random() < Math.min(1, base * q);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function groundY(dim, x, y, z) {
  const { min, max } = getHeightRange(dim);
  const start = Math.min(max - 2, Math.max(min + 2, Math.floor(y + 3)));
  const stop = Math.max(min + 1, Math.floor(y - 10));
  const bx = Math.floor(x);
  const bz = Math.floor(z);
  for (let sy = start; sy >= stop; sy--) {
    try {
      const block = dim.getBlock({ x: bx, y: sy, z: bz });
      if (!block) return null;
      if (block.isAir || block.isLiquid) continue;
      return sy + 1;
    } catch (e) {
      return null;
    }
  }
  return null;
}

function emitGroundFx(dim, center, radius, fx) {
  const angle = Math.random() * Math.PI * 2;
  const dist = 2 + Math.random() * radius;
  const x = center.x + Math.cos(angle) * dist;
  const z = center.z + Math.sin(angle) * dist;
  const gy = groundY(dim, x, center.y, z);
  if (gy === null) return;
  emit(dim, fx, { x, y: gy + 0.03, z });
}

function emitRainBurst(dim, loc, q, center, intensity = 0.75) {
  for (let i = 0; i < 2; i++) {
    if (!scaledChance(intensity, q)) continue;
    const fx = pick([FX_RAIN_SURFACE_2, FX_RAIN_SURFACE_3, FX_RAIN_SURFACE_4]);
    emitGroundFx(dim, center, 14, fx);
  }
}

function emitBlizzardBeat(dim, loc, q) {
  if (chance(Math.min(1, 0.85 * q))) {
    emit(dim, FX_BLIZZARD_1, loc);
    emit(dim, FX_BLIZZARD_2, loc);
  }
  if (scaledChance(0.6, q)) emitGroundFx(dim, loc, 14, FX_BLIZZARD_3);
  if (scaledChance(0.35, q)) emit(dim, FX_BLIZZARD_4, loc);
  if (scaledChance(0.35, q)) emit(dim, FX_BLIZZARD_5, loc);
  if (q >= 1.3 && scaledChance(0.5, q)) emitGroundFx(dim, loc, 18, FX_BLIZZARD_3);
}

function emitSandstormBeat(dim, loc, q) {
  if (chance(Math.min(1, 0.85 * q))) {
    emit(dim, FX_SANDSTORM_1, loc);
    emit(dim, FX_SANDSTORM_2, loc);
  }
  if (scaledChance(0.5, q)) emit(dim, FX_SANDSTORM_4, loc);
  if (scaledChance(0.55, q)) emitGroundFx(dim, loc, 12, FX_SANDSTORM_3);
  if (q >= 1.3 && scaledChance(0.45, q)) emitGroundFx(dim, loc, 18, FX_SANDSTORM_3);
}

/**
 * Called by herobrine.js updateBoss() every 8 ticks for the real (non-clone) boss.
 * state fields used: inCombat, phase (1..3), sealedUntil.
 */
export function emitHerobrineWeather(boss, state, tick) {
  try {
    if (!boss?.isValid || !state) return;
    const dim = boss.dimension;
    const center = boss.location;
    if (!dim || !center) return;
    if (!hasPlayerNearby(dim, center, 80)) return;

    const q = qualityScale();
    const call = Math.floor(tick / 8);

    if (state.inCombat !== true) {
      // Neutral Sovereign: only a subtle restless breeze.
      if (call % 8 === 0 && chance(0.5 * q)) {
        emit(dim, FX_WIND_WISP, { x: center.x, y: center.y + 1.4, z: center.z });
      }
      return;
    }

    const phase = state.phase >= 3 ? 3 : state.phase === 2 ? 2 : 1;
    const sealed = typeof state.sealedUntil === "number" && state.sealedUntil > tick;

    if (phase === 1) {
      // Phase 1 — Abyssal Downpour: localised rain sheets, splashes, and wind wisps.
      emit(dim, FX_RAIN_SHEET, center);
      if (scaledChance(0.65, q)) {
        emit(dim, FX_WIND_WISP, { x: center.x, y: center.y + 1.5, z: center.z });
      }
      emitRainBurst(dim, center, q, center, sealed ? 0.95 : 0.75);
      return;
    }

    if (phase === 2) {
      // Phase 2 — Rift Tempest: blizzard fronts alternating with rain sheets.
      if (call % 3 === 0) {
        emitBlizzardBeat(dim, center, q);
      } else if (call % 3 === 1) {
        emit(dim, FX_RAIN_SHEET, center);
        if (scaledChance(0.5, q)) emit(dim, FX_WIND_WISP, { x: center.x, y: center.y + 1.5, z: center.z });
        emitRainBurst(dim, center, q, center, 0.55);
      } else {
        if (scaledChance(0.7, q)) emit(dim, FX_BLIZZARD_4, center);
        if (scaledChance(0.6, q)) emit(dim, FX_BLIZZARD_2, center);
        if (scaledChance(0.55, q)) emitGroundFx(dim, center, 14, FX_BLIZZARD_3);
      }
      if (sealed && scaledChance(0.5, q)) {
        emit(dim, FX_WIND_WISP, { x: center.x, y: center.y + 1.2, z: center.z });
      }
      return;
    }

    // Phase 3 — Fractured Maelstrom: alternating blizzard and sandstorm fronts + rain.
    if (call % 2 === 0) {
      emitBlizzardBeat(dim, center, q);
      if (scaledChance(0.55, q)) emit(dim, FX_RAIN_SHEET, center);
    } else {
      emitSandstormBeat(dim, center, q);
      if (scaledChance(0.45, q)) {
        emit(dim, FX_BLIZZARD_2, center);
      }
    }
    if (scaledChance(0.45, q)) {
      emit(dim, FX_RAIN_SHEET, center);
      emitRainBurst(dim, center, q, center, 0.5);
    }
    if (sealed && scaledChance(0.6, q)) {
      emit(dim, FX_WIND_WISP, { x: center.x, y: center.y + 1.2, z: center.z });
    }
  } catch (e) {}
}

function nearestCombatPhase(player) {
  try {
    const bosses = player.dimension.getEntities({
      type: HEROBRINE_ID,
      location: player.location,
      maxDistance: SOUND_RANGE,
    });
    for (const boss of bosses) {
      if (!boss?.isValid || boss.hasTag(CLONE_TAG)) continue;
      let inCombat = false;
      let phase = 1;
      try {
        inCombat = boss.getDynamicProperty("meridian:hb_in_combat") === true;
        const p = boss.getDynamicProperty("meridian:hb_phase");
        if (p === 1 || p === 2 || p === 3) phase = p;
      } catch (e) {}
      if (inCombat) return phase;
    }
  } catch (e) {}
  return 0;
}

function stopWeatherSound(player, soundId) {
  if (!soundId) return;
  try {
    player.stopSound(soundId);
    return;
  } catch (e) {}
  try { player.runCommand(`stopsound @s ${soundId}`); } catch (e) {}
}

export function initHerobrineWeather() {
  if (initialized) return;
  initialized = true;

  system.runInterval(() => {
    const now = system.currentTick;
    for (const player of world.getPlayers()) {
      try {
        if (!player.isValid) continue;
        const phase = nearestCombatPhase(player);
        const desired = phase === 3 ? SOUND_SANDSTORM : phase === 2 ? SOUND_BLIZZARD : "";
        let st = soundState.get(player.id);
        if (!st) {
          st = { sound: "", last: -99999 };
          soundState.set(player.id, st);
        }
        if (st.sound !== desired) {
          if (st.sound) stopWeatherSound(player, st.sound);
          st.sound = desired;
          st.last = -99999;
        }
        if (desired && now - st.last >= SOUND_RETRIGGER_TICKS) {
          st.last = now;
          try { player.playSound(desired, { volume: 1.0, pitch: 1.0 }); } catch (e) {}
        }
      } catch (e) {}
    }
  }, 10);

  world.afterEvents.playerLeave.subscribe((event) => {
    soundState.delete(event.playerId);
  });
}
