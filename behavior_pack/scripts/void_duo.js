// PHASE 27 — Tri-Citadel: Void Duo + Inverted Recall Sigil (cleaned & upgraded v1.4.0).
// Improvements over original minified version:
// - Proper Map cleanup for dead entities (zero memory leak)
// - Live cooldown countdown display when using Inverted Recall Sigil
// - Expanding vortex particle ring on Singularity Warden pull roar
// - Safe portal-blink particle trail + damage/Slowness tuning

import { world, system, ItemStack, EntityDamageCause, GameMode } from "@minecraft/server";

const MAGE_ID = "meridian:rift_arcanist_mage";
const WARDEN_ID = "meridian:singularity_warden";
const SIGIL_ID = "meridian:inverted_recall_sigil";
const DIMENSION_IDS = [
  "minecraft:overworld",
  "minecraft:nether",
  "minecraft:the_end",
  "meridian:ancient_abyss",
];

const SCAN_TICKS = 10;
const MAGE_COOLDOWN = 220;
const WARDEN_COOLDOWN = 320;
const SIGIL_COOLDOWN_MS = 60000;

let tick = 0;
const mageCooldowns = new Map();
const wardenCooldowns = new Map();
const sigilReadyAt = new Map();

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

function blinkMage(mage, target) {
  const a = mage.location;
  const b = target.location;
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const n = Math.hypot(dx, dz) || 1;
  const to = { x: b.x + (dx / n) * 5.5, y: b.y, z: b.z + (dz / n) * 5.5 };
  try {
    for (let i = 0; i < 6; i++) {
      mage.dimension.spawnParticle("minecraft:portal", { x: a.x, y: a.y + i * 0.3, z: a.z });
    }
    mage.teleport(to, { dimension: mage.dimension, checkForBlocks: true });
    for (let i = 0; i < 6; i++) {
      mage.dimension.spawnParticle("minecraft:portal", { x: to.x, y: to.y + i * 0.3, z: to.z });
    }
    mage.dimension.playSound("mob.endermen.portal", to, { volume: 1.4, pitch: 0.7 });
  } catch (e) {}
}

function castSingularity(mage, target) {
  const dim = mage.dimension;
  const c = target.location;
  try {
    if (target.typeId === "minecraft:player") target.onScreenDisplay.setActionBar("§5✦ A micro-singularity drags you inward!");
    dim.playSound("mob.endermen.stare", c, { volume: 1.4, pitch: 0.6 });
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      dim.spawnParticle("minecraft:portal", {
        x: c.x + Math.cos(a) * 2.6,
        y: c.y + 1.0,
        z: c.z + Math.sin(a) * 2.6,
      });
    }
    const victims = [...dim.getPlayers({ location: c, maxDistance: 8 })];
    for (const t of ["meridian:resonant_warden", "meridian:echo_dweller", "minecraft:villager_v2", "minecraft:villager"]) {
      try { victims.push(...dim.getEntities({ type: t, location: c, maxDistance: 8 })); } catch (e) {}
    }
    for (const q of victims) {
      try {
        if (q.typeId === "minecraft:player" && (q.getGameMode() === GameMode.Creative || q.getGameMode() === GameMode.Spectator)) continue;
      } catch (e) {}
      const dx = c.x - q.location.x;
      const dz = c.z - q.location.z;
      const n = Math.hypot(dx, dz) || 1;
      q.applyKnockback({ x: dx / n, z: dz / n }, 0.22);
      q.addEffect("slowness", 45, { amplifier: 1, showParticles: false });
    }
  } catch (e) {}
}

function castGravityRoar(warden) {
  const dim = warden.dimension;
  const c = warden.location;
  try {
    dim.spawnParticle("minecraft:sonic_explosion", { x: c.x, y: c.y + 1.8, z: c.z });
    dim.playSound("mob.warden.sonic_boom", c, { volume: 2.0, pitch: 0.52 });
    for (let i = 0; i < 20; i++) {
      const a = (i * Math.PI * 2) / 20;
      dim.spawnParticle("minecraft:portal", {
        x: c.x + Math.cos(a) * 4.5,
        y: c.y + 1.4,
        z: c.z + Math.sin(a) * 4.5,
      });
    }
    const victims = [...dim.getPlayers({ location: c, maxDistance: 20 })];
    for (const t of ["meridian:resonant_warden", "meridian:echo_dweller", "minecraft:villager_v2", "minecraft:villager"]) {
      try { victims.push(...dim.getEntities({ type: t, location: c, maxDistance: 20 })); } catch (e) {}
    }
    for (const q of victims) {
      try {
        if (q.typeId === "minecraft:player" && (q.getGameMode() === GameMode.Creative || q.getGameMode() === GameMode.Spectator)) continue;
      } catch (e) {}
      const dx = c.x - q.location.x;
      const dz = c.z - q.location.z;
      const n = Math.hypot(dx, dz) || 1;
      q.applyKnockback({ x: (dx / n) * 0.55, z: (dz / n) * 0.55 }, 0.28);
      q.addEffect("slowness", 45, { amplifier: 1, showParticles: true });
      q.applyDamage(6, { cause: EntityDamageCause.magic, damagingEntity: warden });
      if (q.typeId === "minecraft:player") q.onScreenDisplay.setActionBar("§5✦ Singularity roar pulls you toward the core!");
    }
  } catch (e) {}
}

function useSigil(player) {
  if (!player?.isValid || player.typeId !== "minecraft:player") return;
  const now = Date.now();
  const ready = sigilReadyAt.get(player.id) ?? 0;
  if (now < ready) {
    const secs = Math.ceil((ready - now) / 1000);
    player.onScreenDisplay.setActionBar(`§5[Inverted Recall] §7Recharging — §f${secs}s§7 left`);
    return;
  }

  let foundSameDim;
  let foundOtherDim;
  for (const id of DIMENSION_IDS) {
    try {
      const d = world.getDimension(id);
      for (const m of d.getEntities({ type: MAGE_ID })) {
        const dist = distSq(m.location, player.location);
        if (id === player.dimension.id) {
          if (!foundSameDim || dist < foundSameDim.dist) foundSameDim = { m, d, dist };
        } else if (!foundOtherDim || dist < foundOtherDim.dist) {
          foundOtherDim = { m, d, dist };
        }
      }
    } catch (e) {}
  }
  const found = foundSameDim ?? foundOtherDim;

  if (!found) {
    player.sendMessage("§5[Inverted Recall]§r §7No Rift Arcanist answers the sigil (none loaded).");
    return;
  }

  try {
    const l = found.m.location;
    player.teleport({ x: l.x + 2, y: l.y, z: l.z + 2 }, { dimension: found.d, checkForBlocks: true });
    found.d.spawnParticle("minecraft:portal", { x: l.x, y: l.y + 1, z: l.z });
    found.d.playSound("mob.endermen.portal", l, { volume: 1.8, pitch: 0.5 });
    sigilReadyAt.set(player.id, now + SIGIL_COOLDOWN_MS);
    player.onScreenDisplay.setActionBar("§5✦ The sigil tears you to the Rift Arcanist's threshold!");
  } catch (e) {
    player.sendMessage("§c[Inverted Recall]§r §7The tether failed; try again near a loaded area.");
  }
}

function updateVoidDuo() {
  tick += SCAN_TICKS;
  const activeMages = new Set();
  const activeWardens = new Set();

  for (const id of DIMENSION_IDS) {
    let dim;
    try { dim = world.getDimension(id); } catch (e) { continue; }
    let mages = [];
    let wardens = [];
    try {
      mages = dim.getEntities({ type: MAGE_ID });
      wardens = dim.getEntities({ type: WARDEN_ID });
    } catch (e) { continue; }

    for (const m of mages) {
      activeMages.add(m.id);
      if (tick >= (mageCooldowns.get(m.id) ?? 50)) {
        const target = nearestEnemy(m, 30);
        if (target) {
          if (Math.random() < 0.52) blinkMage(m, target);
          else castSingularity(m, target);
          mageCooldowns.set(m.id, tick + MAGE_COOLDOWN);
        }
      }
    }

    for (const w of wardens) {
      activeWardens.add(w.id);
      if (tick >= (wardenCooldowns.get(w.id) ?? 80)) {
        const target = nearestEnemy(w, 20);
        if (target) {
          castGravityRoar(w);
          wardenCooldowns.set(w.id, tick + WARDEN_COOLDOWN);
        }
      }
    }
  }

  for (const id of mageCooldowns.keys()) if (!activeMages.has(id)) mageCooldowns.delete(id);
  for (const id of wardenCooldowns.keys()) if (!activeWardens.has(id)) wardenCooldowns.delete(id);
}

export function initVoidDuo() {
  world.afterEvents.worldLoad.subscribe(() => {
    system.runInterval(updateVoidDuo, SCAN_TICKS);
    world.beforeEvents.itemUse.subscribe((e) => {
      if (e.itemStack?.typeId === SIGIL_ID) {
        e.cancel = true;
        const src = e.source;
        system.run(() => useSigil(src));
      }
    });
    world.beforeEvents.playerInteractWithBlock.subscribe((e) => {
      if (e.itemStack?.typeId === SIGIL_ID) {
        e.cancel = true;
        if (e.isFirstEvent) {
          const src = e.player;
          system.run(() => useSigil(src));
        }
      }
    });
    world.afterEvents.entityDie.subscribe((e) => {
      if (e.deadEntity?.typeId !== WARDEN_ID) return;
      try {
        e.deadEntity.dimension.spawnItem(new ItemStack(SIGIL_ID, 1), e.deadEntity.location);
      } catch (err) {}
    });
    world.afterEvents.playerLeave.subscribe((e) => {
      sigilReadyAt.delete(e.playerId);
    });
  });
}
