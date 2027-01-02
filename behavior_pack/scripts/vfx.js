// behavior_pack/scripts/vfx.js
// Central VFX service for Ancient Abyss v3.0.0 "Sovereign Eclipse".
// Patterned after the phase-spread scheduler / Molang-tinted emission approach studied
// in the reference packs (VFXCore, Project Luna) but authored fresh for the meridian namespace.
//
// Responsibilities:
// - one throttled heartbeat task scheduler with per-task phase offsets and auto-retirement;
// - safe particle emission clamped to dimension.heightRange;
// - a persisted quality setting (Low / Normal / High) stored in world dynamic property;
// - MolangVariableMap tint/scale emission helpers so one particle definition can serve many schools.

import {
  world,
  system,
  MolangVariableMap,
  CommandPermissionLevel,
  CustomCommandParamType,
  CustomCommandStatus,
} from "@minecraft/server";

const QUALITY_PROP = "meridian:vfx_quality";
const MAX_TASK_FAILURES = 12;
const TICK_INTERVAL = 1;

const tasks = [];
let nextPhase = 0;
let schedulerStarted = false;
let cachedQuality = 1;

export const VFX_QUALITY = Object.freeze({ LOW: 0, NORMAL: 1, HIGH: 2 });

function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function getHeightRange(dimension) {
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

export function clampLocation(dimension, location) {
  const { min, max } = getHeightRange(dimension);
  return {
    x: Number.isFinite(location?.x) ? location.x : 0,
    y: clampNumber(Number.isFinite(location?.y) ? location.y : min + 1, min + 1, max - 2),
    z: Number.isFinite(location?.z) ? location.z : 0,
  };
}

export function getVfxQuality() {
  try {
    const stored = world.getDynamicProperty(QUALITY_PROP);
    if (typeof stored === "number" && Number.isFinite(stored)) {
      cachedQuality = clampNumber(Math.round(stored), 0, 2);
    }
  } catch (e) {}
  return cachedQuality;
}

export function setVfxQuality(level) {
  const next = clampNumber(Math.round(Number(level) || 0), 0, 2);
  cachedQuality = next;
  try {
    world.setDynamicProperty(QUALITY_PROP, next);
  } catch (e) {}
  return next;
}

export function qualityScale(quality = getVfxQuality()) {
  if (quality >= 2) return 1.35;
  if (quality <= 0) return 0.55;
  return 1.0;
}

export function hasPlayerNearby(dimension, location, radius = 64) {
  try {
    const list = dimension.getPlayers({ location, maxDistance: radius });
    return list.length > 0;
  } catch (e) {
    return false;
  }
}

export function emit(dimension, particleId, location, molangVars) {
  try {
    if (!dimension || !particleId) return false;
    const pos = clampLocation(dimension, location);
    if (molangVars) dimension.spawnParticle(particleId, pos, molangVars);
    else dimension.spawnParticle(particleId, pos);
    return true;
  } catch (e) {
    return false;
  }
}

export function molangOf(values) {
  const map = new MolangVariableMap();
  for (const key of Object.keys(values ?? {})) {
    try {
      map.setFloat(key, Number(values[key]) || 0);
    } catch (e) {}
  }
  return map;
}

export function tintMap({ r = 1, g = 1, b = 1, a = 1, scale = 1, lifetime = 2, yaw = 0 } = {}) {
  const map = new MolangVariableMap();
  try {
    map.setFloat("variable.tint_r", clampNumber(r, 0, 1));
    map.setFloat("variable.tint_g", clampNumber(g, 0, 1));
    map.setFloat("variable.tint_b", clampNumber(b, 0, 1));
    map.setFloat("variable.alpha", clampNumber(a, 0, 1));
    map.setFloat("variable.scale", scale);
    map.setFloat("variable.fx_lifetime", lifetime);
    map.setFloat("variable.yaw", yaw);
  } catch (e) {}
  return map;
}

export function emitTinted(dimension, particleId, location, tint = {}) {
  return emit(dimension, particleId, location, tintMap(tint));
}

// Phase-spread scheduler: tasks do not all fire on the same tick.
export function every(period, fn, options = {}) {
  const p = Math.max(1, Math.floor(period));
  const phase = options.phase !== undefined ? options.phase : (nextPhase = (nextPhase + 7) % p);
  tasks.push({
    period: p,
    phase: ((Math.floor(phase) % p) + p) % p,
    fn,
    name: options.name || fn.name || "vfx-task",
    failures: 0,
    retired: false,
  });
}

export function initVfx() {
  if (schedulerStarted) return;
  schedulerStarted = true;
  getVfxQuality();
  system.runInterval(() => {
    const tick = system.currentTick;
    for (const task of tasks) {
      if (task.retired) continue;
      if (((tick - task.phase) % task.period + task.period) % task.period !== 0) continue;
      try {
        task.fn(tick);
        task.failures = 0;
      } catch (error) {
        task.failures += 1;
        if (task.failures >= MAX_TASK_FAILURES) {
          task.retired = true;
          try {
            console.warn(`[meridian:vfx] task "${task.name}" retired after ${MAX_TASK_FAILURES} errors: ${error}`);
          } catch (e) {}
        }
      }
    }
  }, TICK_INTERVAL);
}

export function registerVfxCommands(customCommandRegistry) {
  try {
    customCommandRegistry.registerCommand(
      {
        name: "meridian:vfx_quality",
        description: "Set Ancient Abyss particle density: 0 low, 1 normal, 2 high.",
        permissionLevel: CommandPermissionLevel.Any,
        cheatsRequired: false,
        mandatoryParameters: [{ name: "level", type: CustomCommandParamType.Integer }],
      },
      (origin, level) => {
        const value = setVfxQuality(level);
        const label = ["Low", "Normal", "High"][value];
        try {
          const src = origin.sourceEntity;
          if (src?.typeId === "minecraft:player") src.sendMessage(`§7Particle quality: §b${label}§7.`);
        } catch (e) {}
        return { status: CustomCommandStatus.Success, message: `VFX quality: ${label}` };
      }
    );
  } catch (e) {
    console.warn("[meridian:vfx] Could not register quality command: " + e);
  }
}
