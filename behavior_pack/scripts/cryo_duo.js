// PHASE 26 — Tri-Citadel: Cryo Duo (cleaned & upgraded v1.4.0).
// Improvements over original minified version:
// - Works both paired AND when Frostbitten Warden is spawned solo
// - Proper Map cleanup for dead/unloaded entities (zero memory leak)
// - Multi-step icy sonic beam particle trail + clear frost telegraphing
// - Preserves pre-existing snow blocks on blizzard ring cleanup

import { world, system, EntityDamageCause, GameMode } from "@minecraft/server";

const MAGE_ID = "meridian:frost_siphon_mage";
const WARDEN_ID = "meridian:frostbitten_warden";
const PAIR_PREFIX = "meridian:cryo_pair:";
const DIMENSION_IDS = [
  "minecraft:overworld",
  "minecraft:nether",
  "minecraft:the_end",
  "meridian:ancient_abyss",
];

const SCAN_TICKS = 10;
const RANGE = 26;
const MAGE_COOLDOWN = 200;
const WARDEN_COOLDOWN = 280;

let tick = 0;
const mageCooldowns = new Map();
const wardenCooldowns = new Map();

function distSq(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

function nearestEnemy(entity, radius) {
  let best;
  let bestD = radius * radius;
  const dim = entity.dimension;
  const candidates = [];
  try {
    for (const p of dim.getPlayers({ location: entity.location, maxDistance: radius })) {
      try {
        const gm = p.getGameMode();
        if (gm === GameMode.Creative || gm === GameMode.Spectator) continue;
      } catch (e) {}
      candidates.push(p);
    }
    for (const t of ["meridian:resonant_warden", "meridian:echo_dweller", "minecraft:villager_v2", "minecraft:villager"]) {
      try {
        for (const e of dim.getEntities({ type: t, location: entity.location, maxDistance: radius })) {
          candidates.push(e);
        }
      } catch (e) {}
    }
  } catch (e) {
    return undefined;
  }
  for (const e of candidates) {
    const d = distSq(e.location, entity.location);
    if (d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

function tryPair(mage, wardens) {
  try {
    if (mage.getTags().some((t) => t.startsWith(PAIR_PREFIX))) return;
    let best;
    let bestD = 1024;
    for (const w of wardens) {
      if (w.getTags().some((t) => t.startsWith(PAIR_PREFIX))) continue;
      const d = distSq(mage.location, w.location);
      if (d < bestD) {
        best = w;
        bestD = d;
      }
    }
    if (!best) return;
    const tag = PAIR_PREFIX + mage.id;
    mage.addTag(tag);
    best.addTag(tag);
    mage.dimension.playSound("block.glass.break", mage.location, { volume: 1.0, pitch: 1.6 });
  } catch (e) {}
}

function castBlizzard(mage, target) {
  const dim = mage.dimension;
  const c = target.location;
  const placed = [];

  try {
    dim.playSound("weather.rain", c, { volume: 1.4, pitch: 0.55 });
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      dim.spawnParticle("minecraft:snowflake_particle", {
        x: c.x + Math.cos(a) * 2.2,
        y: c.y + 1.2 + (i % 3) * 0.4,
        z: c.z + Math.sin(a) * 2.2,
      });
    }
    target.addEffect("blindness", 45, { amplifier: 0, showParticles: true });
    target.addEffect("slowness", 65, { amplifier: 3, showParticles: true });
    if (target.typeId === "minecraft:player") target.onScreenDisplay.setActionBar("§b❄ A blinding blizzard locks your breath!");
  } catch (e) {}

  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const loc = {
      x: Math.floor(c.x + Math.cos(a) * 2),
      y: Math.floor(c.y),
      z: Math.floor(c.z + Math.sin(a) * 2),
    };
    try {
      const b = dim.getBlock(loc);
      if (b?.isAir) {
        b.setType("minecraft:snow_layer");
        placed.push(loc);
      }
    } catch (e) {}
  }

  system.runTimeout(() => {
    for (const loc of placed) {
      try {
        const b = dim.getBlock(loc);
        if (b?.typeId === "minecraft:snow_layer") b.setType("minecraft:air");
      } catch (e) {}
    }
  }, 100);
}

function castFreezingBeam(warden, target) {
  const dim = warden.dimension;
  const a = warden.location;
  const b = target.location;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;

  try {
    for (let i = 1; i <= 16; i++) {
      const f = i / 16;
      dim.spawnParticle("minecraft:snowflake_particle", {
        x: a.x + dx * f,
        y: a.y + 1.6 + dy * f,
        z: a.z + dz * f,
      });
    }
    dim.playSound("mob.warden.sonic_boom", a, { volume: 1.5, pitch: 1.65 });
    target.addEffect("slowness", 55, { amplifier: 2, showParticles: true });
    target.addEffect("mining_fatigue", 40, { amplifier: 0, showParticles: true });
    if (distSq(a, b) < 400) {
      target.applyDamage(6, { cause: EntityDamageCause.magic, damagingEntity: warden });
    }
    if (target.typeId === "minecraft:player") target.onScreenDisplay.setActionBar("§b❄ A freezing sonic beam shatters your heat!");
  } catch (e) {}
}

function updateCryoDuo() {
  tick += SCAN_TICKS;
  const activeMages = new Set();
  const activeWardens = new Set();

  for (const dimId of DIMENSION_IDS) {
    let dim;
    try { dim = world.getDimension(dimId); } catch (e) { continue; }
    let mages = [];
    let wardens = [];
    try {
      mages = dim.getEntities({ type: MAGE_ID });
      wardens = dim.getEntities({ type: WARDEN_ID });
    } catch (e) { continue; }

    for (const m of mages) {
      activeMages.add(m.id);
      tryPair(m, wardens);
      if (tick >= (mageCooldowns.get(m.id) ?? 40)) {
        const target = nearestEnemy(m, RANGE);
        if (target) {
          castBlizzard(m, target);
          mageCooldowns.set(m.id, tick + MAGE_COOLDOWN);
        }
      }
    }

    for (const w of wardens) {
      activeWardens.add(w.id);
      if (tick >= (wardenCooldowns.get(w.id) ?? 70)) {
        const target = nearestEnemy(w, RANGE);
        if (target) {
          castFreezingBeam(w, target);
          wardenCooldowns.set(w.id, tick + WARDEN_COOLDOWN);
        }
      }
    }
  }

  for (const id of mageCooldowns.keys()) if (!activeMages.has(id)) mageCooldowns.delete(id);
  for (const id of wardenCooldowns.keys()) if (!activeWardens.has(id)) wardenCooldowns.delete(id);
}

export function initCryoDuo() {
  world.afterEvents.worldLoad.subscribe(() => {
    system.runInterval(updateCryoDuo, SCAN_TICKS);
    world.afterEvents.entityDie.subscribe((event) => {
      const dead = event.deadEntity;
      if (!dead || (dead.typeId !== MAGE_ID && dead.typeId !== WARDEN_ID)) return;
      let pairTag;
      try { pairTag = dead.getTags().find((t) => t.startsWith(PAIR_PREFIX)); } catch (e) {}
      if (!pairTag) return;
      try {
        for (const t of [MAGE_ID, WARDEN_ID]) {
          for (const e of dead.dimension.getEntities({ type: t })) {
            if (e.hasTag(pairTag)) {
              try { e.removeTag(pairTag); } catch (err) {}
            }
          }
        }
      } catch (err) {}
    });
  });
}
