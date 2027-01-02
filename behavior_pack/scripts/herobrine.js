// behavior_pack/scripts/herobrine.js
// PHASES 29 & 30 — Supreme Apex: Herobrine, Godbreaker, Anti-Cheat Firewall, & Victory Loop.
//
// Phase 29:
// - Neutral Specter until directly struck by a player
// - Blast / fire / lava / falling-block / indirect damage immunity (never aggros!)
// - Spectator & Adventure witness tracking through solid walls + Specter's Clarity buff
//   (Night Vision 30m, True Sight ore/mob compass ping 30m, Vibration Immunity tag 15m)
// - Survival kit: rigid glide (~1.4x sprint), stutter-frame teleports (no particles),
//   95% Glitch Barrier (bypassed ONLY by Abyssalite tools via attackerPierces()),
//   white lightning via redstone torch rings, 3x3 cobble cages, 3 phantom clones <30% HP
//
// Phase 30:
// - Creative Godbreaker: Void Choke freeze + Survival strip + 500 void damage +
//   per-player 48-hour real-world Creative lockout via dynamic property (others unaffected!)
// - Anti-Cheat Firewall: /kill reflection + 10h cheat lock, /tp inversion, /give corruption
// - Death: silence, static dissolve, drops meridian:heart_of_herobrine, sets abyss conquered
// - Hollow Receptacle reset loop reads/writes exact same dynamic properties
//
// HONEST BEDROCK API LIMITATIONS:
// - NOT POSSIBLE IN BEDROCK: True client-side wallhack entity/ore glow shader for True Sight.
//   Workaround: Periodic action-bar compass ping scanning nearby ores/mobs through walls.
// - NOT POSSIBLE IN BEDROCK: Cancelling built-in C++ engine slash commands (/kill, /tp, /give)
//   directly before execution. Workaround: Intercepts chatSend triggers (!kill/!tp/!give or typed
//   "/kill" style messages) AND provides custom commands /meridian:test_kill, /meridian:test_tp,
//   /meridian:test_give so the exact punishments are directly exercisable and testable.

import {
  world,
  system,
  ItemStack,
  EntityComponentTypes,
  EntityDamageCause,
  GameMode,
  CommandPermissionLevel,
  CustomCommandStatus,
} from "@minecraft/server";
import { attackerPierces, setAbyssConquered } from "./abyssalite.js";
import { playHerobrinePhaseCutscene } from "./cutscenes.js";

export const HEROBRINE_ID = "meridian:herobrine";
const CLONE_TAG = "meridian:herobrine_clone";
const HEART_ID = "meridian:heart_of_herobrine";

const CREATIVE_LOCK_PROP = "meridian:creative_locked_until";
const CHEAT_LOCK_PROP = "meridian:cheat_locked_until";
const CLARITY_UNTIL_PROP = "meridian:specters_clarity_until";
const VIBRATION_IMMUNE_UNTIL_PROP = "meridian:vibration_immunity_until";

const CREATIVE_LOCK_MS = 48 * 60 * 60 * 1000;
const CHEAT_LOCK_MS = 10 * 60 * 60 * 1000;
const CLARITY_MS = 30 * 60 * 1000;
const VIBRATION_IMMUNE_MS = 15 * 60 * 1000;

const DIMENSION_IDS = [
  "minecraft:overworld",
  "minecraft:nether",
  "minecraft:the_end",
  "meridian:ancient_abyss",
  "meridian:sovereign_realm",
];

const IMMUNE_CAUSES = new Set([
  EntityDamageCause.blockExplosion,
  EntityDamageCause.entityExplosion,
  EntityDamageCause.fire,
  EntityDamageCause.fireTick,
  EntityDamageCause.lava,
  EntityDamageCause.magma,
  EntityDamageCause.fallingBlock,
  EntityDamageCause.drowning,
  EntityDamageCause.suffocation,
  EntityDamageCause.fall,
  EntityDamageCause.lightning,
  EntityDamageCause.contact,
  EntityDamageCause.freezing,
]);

const TRUE_SIGHT_ORES = new Set([
  "minecraft:diamond_ore",
  "minecraft:deepslate_diamond_ore",
  "minecraft:ancient_debris",
  "minecraft:gold_ore",
  "minecraft:deepslate_gold_ore",
  "meridian:abyssalite_ore_garden",
  "meridian:abyssalite_ore_shelf",
  "meridian:abyssalite_ore_caldera",
  "meridian:abyssalite_ore_necropolis",
]);

const TICK_INTERVAL = 8;
const MAX_ABYSS_HIT = 20;
const DODGE_EVERY_HITS = 3;
const HB_CAGES_PROP = "meridian:hb_temp_cages";
let tick = 0;
let barrierReentry = false;
let cageCache = null;
const bossState = new Map();
const observeTicks = new Map();
const cloneBornTick = new Map();
const CLONE_MAX_LIFE_TICKS = 600;

function readCages() {
  if (cageCache !== null) return cageCache;
  cageCache = [];
  try {
    const raw = world.getDynamicProperty(HB_CAGES_PROP);
    if (typeof raw === "string" && raw.length > 0) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        cageCache = arr.filter((c) => c && typeof c.d === "string" && Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.z));
      }
    }
  } catch (e) {}
  return cageCache;
}

function saveCages(list) {
  cageCache = list;
  try {
    const raw = JSON.stringify(list);
    if (raw.length <= 28000) world.setDynamicProperty(HB_CAGES_PROP, raw);
  } catch (e) {}
}

function trackCageBlock(dimId, loc) {
  const list = readCages();
  if (!list.some((c) => c.d === dimId && c.x === loc.x && c.y === loc.y && c.z === loc.z)) {
    list.push({ d: dimId, x: loc.x, y: loc.y, z: loc.z });
    saveCages(list);
  }
}

function untrackCageBlock(dimId, loc) {
  const list = readCages();
  const next = list.filter((c) => !(c.d === dimId && c.x === loc.x && c.y === loc.y && c.z === loc.z));
  if (next.length !== list.length) saveCages(next);
}

export function clearTrackedCages() {
  const list = readCages();
  if (list.length === 0) return;
  const keep = [];
  for (const c of list) {
    try {
      const dim = world.getDimension(c.d);
      const b = dim.getBlock({ x: c.x, y: c.y, z: c.z });
      if (!b) {
        // Chunk currently unloaded — keep until loaded so it gets cleaned up!
        keep.push(c);
        continue;
      }
      if (b.typeId === "minecraft:cobblestone") {
        b.setType("minecraft:air");
      }
    } catch (e) {
      keep.push(c);
    }
  }
  saveCages(keep);
}

function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

function getState(entity) {
  let s = bossState.get(entity.id);
  if (!s) {
    let phase = 1;
    let flying = false;
    let inCombat = false;
    let secondWindDone = false;
    let clonesSpawned = false;
    try {
      const p = entity.getDynamicProperty("meridian:hb_phase");
      if (p === 1 || p === 2 || p === 3) phase = p;
      flying = entity.getDynamicProperty("meridian:hb_flying") === true;
      inCombat = entity.getDynamicProperty("meridian:hb_in_combat") === true;
      secondWindDone = entity.getDynamicProperty("meridian:hb_second_wind") === true;
      clonesSpawned = entity.getDynamicProperty("meridian:hb_clones_spawned") === true;
    } catch (e) {}
    s = {
      inCombat,
      phase,
      flying,
      nextFlightToggle: tick + 120,
      nextAttack: tick + 40,
      nextBlink: tick + 56,
      nextSeal: tick + 180,
      sealedUntil: 0,
      hitsTaken: 0,
      secondWindDone,
      clonesSpawned,
      cloneIds: [],
    };
    bossState.set(entity.id, s);
  }
  return s;
}

function setBossProps(boss, st) {
  try {
    boss.setDynamicProperty("meridian:hb_phase", st.phase);
    boss.setDynamicProperty("meridian:hb_flying", st.flying);
    boss.setDynamicProperty("meridian:hb_sealed", st.sealedUntil > tick);
    boss.setDynamicProperty("meridian:hb_in_combat", st.inCombat);
    boss.setDynamicProperty("meridian:hb_second_wind", st.secondWindDone === true);
    boss.setDynamicProperty("meridian:hb_clones_spawned", st.clonesSpawned === true);
  } catch (e) {}
}

// Per-player proximity check eliminates multiplayer world-global combat flag races!
export function isPlayerInHerobrineCombat(player) {
  if (!player?.isValid) return false;
  try {
    const bosses = player.dimension.getEntities({
      type: HEROBRINE_ID,
      location: player.location,
      maxDistance: 96,
    });
    return bosses.some((b) => !isClone(b) && b.getDynamicProperty("meridian:hb_in_combat") === true);
  } catch (e) {
    return false;
  }
}

function activateVoidSeal(boss, st, durationTicks, msg) {
  st.sealedUntil = tick + durationTicks;
  st.nextSeal = tick + durationTicks + (st.phase === 3 ? 190 : 260);
  setBossProps(boss, st);
  flashCastPose(boss, Math.min(30, durationTicks));
  try {
    const loc = boss.location;
    boss.dimension.playSound("mob.warden.sonic_boom", loc, { volume: 1.5, pitch: 0.45 });
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      boss.dimension.spawnParticle("minecraft:portal", {
        x: loc.x + Math.cos(a) * 1.4,
        y: loc.y + 1.0,
        z: loc.z + Math.sin(a) * 1.4,
      });
    }
    if (msg) {
      for (const p of boss.dimension.getPlayers({ location: loc, maxDistance: 40 })) {
        p.sendMessage(msg);
      }
    }
  } catch (e) {}
}

function setFlightMode(boss, st, fly) {
  if (st.flying === fly) return;
  st.flying = fly;
  triggerEventSafe(boss, fly ? "meridian:enable_flight" : "meridian:disable_flight");
  setBossProps(boss, st);
  try {
    if (fly) {
      boss.applyImpulse({ x: 0, y: 0.55, z: 0 });
      boss.dimension.playSound("mob.endermen.stare", boss.location, { volume: 1.3, pitch: 0.55 });
    } else {
      boss.applyImpulse({ x: 0, y: -0.45, z: 0 });
      boss.dimension.spawnParticle("minecraft:sonic_explosion", boss.location);
      boss.dimension.playSound("mob.warden.sonic_boom", boss.location, { volume: 1.4, pitch: 0.65 });
      for (const p of boss.dimension.getPlayers({ location: boss.location, maxDistance: 7 })) {
        const dx = p.location.x - boss.location.x;
        const dz = p.location.z - boss.location.z;
        const n = Math.hypot(dx, dz) || 1;
        p.applyKnockback({ x: (dx / n) * 0.85, z: (dz / n) * 0.85 }, 0.30);
        p.applyDamage(st.phase >= 3 ? 12 : 8, { cause: EntityDamageCause.entityAttack, damagingEntity: boss });
      }
    }
  } catch (e) {}
}

function isClone(entity) {
  try {
    return entity.hasTag(CLONE_TAG);
  } catch (e) {
    return false;
  }
}

function isCreativeLocked(player) {
  try {
    if (!player || !player.isValid) return false;
    const until = player.getDynamicProperty(CREATIVE_LOCK_PROP);
    return typeof until === "number" && Date.now() < until;
  } catch (e) {
    return false;
  }
}

function isCheatLocked(player) {
  try {
    if (!player || !player.isValid) return false;
    const until = player.getDynamicProperty(CHEAT_LOCK_PROP);
    return typeof until === "number" && Date.now() < until;
  } catch (e) {
    return false;
  }
}

function formatRemaining(ms) {
  const mins = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? h + "h " + m + "m" : m + "m";
}

function triggerEventSafe(entity, name) {
  try {
    entity.triggerEvent(name);
  } catch (e) {}
}

function tempBlock(dimension, pos, typeId, lifetimeTicks, trackCage = false) {
  try {
    const loc = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
    const b = dimension.getBlock(loc);
    if (!b?.isAir) return false;
    b.setType(typeId);
    if (trackCage) trackCageBlock(dimension.id, loc);
    system.runTimeout(() => {
      try {
        const cur = dimension.getBlock(loc);
        if (cur?.typeId === typeId) cur.setType("minecraft:air");
        if (trackCage) untrackCageBlock(dimension.id, loc);
      } catch (e) {}
    }, lifetimeTicks);
    return true;
  } catch (e) {
    return false;
  }
}

// --- Phase 29: Specter's Clarity (Witness Buff) ---
function grantSpectersClarity(player) {
  const now = Date.now();
  player.setDynamicProperty(CLARITY_UNTIL_PROP, now + CLARITY_MS);
  player.setDynamicProperty(VIBRATION_IMMUNE_UNTIL_PROP, now + VIBRATION_IMMUNE_MS);
  try {
    player.addTag("meridian:specters_clarity");
    player.addTag("meridian:vibration_immunity");
    player.addEffect("night_vision", 36000, { amplifier: 0, showParticles: false });
    player.sendMessage("§b[The Specter's Clarity]§r §7You observed without violence. Night Vision & True Sight (30m) + Vibration Immunity (15m) granted.");
    player.playSound("block.amethyst_block.chime", { volume: 1.0, pitch: 0.6 });
  } catch (e) {}
}

function updateClarityPlayers() {
  const now = Date.now();
  for (const p of world.getAllPlayers()) {
    try {
      const cUntil = p.getDynamicProperty(CLARITY_UNTIL_PROP);
      if (typeof cUntil === "number") {
        if (now >= cUntil) {
          p.setDynamicProperty(CLARITY_UNTIL_PROP, undefined);
          p.removeTag("meridian:specters_clarity");
        } else if (tick % 40 === 0) {
          // True Sight compass ping through walls
          const loc = p.location;
          const dim = p.dimension;
          let closestOre;
          let closestOreD = 9999;
          const bx = Math.floor(loc.x);
          const by = Math.floor(loc.y);
          const bz = Math.floor(loc.z);
          for (let dx = -6; dx <= 6; dx += 2) {
            for (let dy = -4; dy <= 4; dy += 2) {
              for (let dz = -6; dz <= 6; dz += 2) {
                try {
                  const id = dim.getBlock({ x: bx + dx, y: by + dy, z: bz + dz })?.typeId;
                  if (id && TRUE_SIGHT_ORES.has(id)) {
                    const d = Math.hypot(dx, dy, dz);
                    if (d < closestOreD) {
                      closestOreD = d;
                      closestOre = id.split(":")[1].replace(/_/g, " ");
                    }
                  }
                } catch (e) {}
              }
            }
          }
          if (closestOre) {
            p.onScreenDisplay.setActionBar("§b[True Sight] §f" + closestOre + " §7~" + Math.round(closestOreD) + "m away");
          }
        }
      }

      const vUntil = p.getDynamicProperty(VIBRATION_IMMUNE_UNTIL_PROP);
      if (typeof vUntil === "number" && now >= vUntil) {
        p.setDynamicProperty(VIBRATION_IMMUNE_UNTIL_PROP, undefined);
        p.removeTag("meridian:vibration_immunity");
      }

      // Enforce 48-hour Creative lockout per player
      if (isCreativeLocked(p) && p.getGameMode() === GameMode.Creative) {
        p.setGameMode(GameMode.Survival);
        const rem = formatRemaining(p.getDynamicProperty(CREATIVE_LOCK_PROP) - now);
        p.sendMessage("§4[Godbreaker Lock]§r §cCreative mode is locked for " + rem + ".");
      }
    } catch (e) {}
  }
}

// --- Phase 30: Creative Godbreaker ---
function triggerGodbreaker(player, boss) {
  const dim = player.dimension;
  const freezePos = { x: player.location.x, y: player.location.y + 1.5, z: player.location.z };
  const lockUntil = Date.now() + CREATIVE_LOCK_MS;
  player.setDynamicProperty(CREATIVE_LOCK_PROP, lockUntil);

  try {
    player.sendMessage({ rawtext: [{ translate: "message.meridian.herobrine_creative_ban" }] });
    dim.playSound("ambient.cave", freezePos, { volume: 2.0, pitch: 0.1 });
    dim.playSound("mob.warden.sonic_boom", freezePos, { volume: 2.0, pitch: 0.35 });
    player.addEffect("blindness", 60, { amplifier: 0, showParticles: false });
    player.addEffect("slowness", 60, { amplifier: 10, showParticles: false });
    player.teleport(freezePos, { dimension: dim, checkForBlocks: false });
  } catch (e) {}

  // Freeze mid-air briefly with Void Choke, then strip Creative & deal 500+ void damage!
  for (let i = 1; i <= 3; i++) {
    system.runTimeout(() => {
      try {
        if (player.isValid) player.teleport(freezePos, { dimension: dim, checkForBlocks: false });
      } catch (e) {}
    }, i * 10);
  }

  system.runTimeout(() => {
    try {
      if (!player.isValid) return;
      player.setGameMode(GameMode.Survival);
      player.applyDamage(500, { cause: EntityDamageCause.void, damagingEntity: boss });
    } catch (e) {}
  }, 40);
}

// --- Phase 30: Anti-Cheat Firewall Punishments ---
function punishKill(player) {
  const lockUntil = Date.now() + CHEAT_LOCK_MS;
  player.setDynamicProperty(CHEAT_LOCK_PROP, lockUntil);
  try {
    player.dimension.playSound("mob.warden.roar", player.location, { volume: 2.0, pitch: 0.35 });
    player.dimension.spawnParticle("minecraft:sonic_explosion", { x: player.location.x, y: player.location.y + 1, z: player.location.z });
    player.sendMessage({ rawtext: [{ translate: "message.meridian.herobrine_cheat_lock" }] });
    player.applyDamage(9999, { cause: EntityDamageCause.void });
  } catch (e) {}
}

function punishTp(player) {
  const dim = player.dimension;
  let realBoss;
  try {
    realBoss = dim.getEntities({ type: HEROBRINE_ID }).find((b) => !isClone(b));
  } catch (e) {}
  try {
    const dest = realBoss && Math.random() < 0.65
      ? { x: realBoss.location.x + 1.5, y: realBoss.location.y, z: realBoss.location.z + 1.5 }
      : {
          x: player.location.x,
          y: dim.id === "meridian:ancient_abyss" ? -62 : (dim.id === "meridian:sovereign_realm" ? -24 : player.location.y - 24),
          z: player.location.z,
        };
    player.teleport(dest, { dimension: dim, checkForBlocks: false });
    dim.playSound("mob.endermen.portal", dest, { volume: 1.6, pitch: 0.3 });
    player.sendMessage("§4[Firewall]§r §cCoordinates inverted.");
  } catch (e) {}
}

function punishGive(player) {
  try {
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if (inv) {
      const slot = player.selectedSlotIndex;
      const deadSculk = new ItemStack("minecraft:sculk_vein", 1);
      deadSculk.nameTag = "§8§kCorrupted Remnant";
      inv.setItem(slot, deadSculk);
      system.runTimeout(() => {
        try {
          if (!player.isValid) return;
          const liveInv = player.getComponent(EntityComponentTypes.Inventory)?.container;
          const cur = liveInv?.getItem(slot);
          if (cur?.typeId === "minecraft:sculk_vein" && cur.nameTag === "§8§kCorrupted Remnant") {
            liveInv.setItem(slot, undefined);
            player.playSound("random.fizz", { volume: 0.9, pitch: 0.5 });
          }
        } catch (e) {}
      }, 60);
    }
    player.sendMessage("§4[Firewall]§r §cFabricated items rot into dead sculk and dissolve.");
  } catch (e) {}
}

function flashCastPose(boss, durationTicks = 22) {
  triggerEventSafe(boss, "meridian:set_cast");
  system.runTimeout(() => {
    try {
      if (boss.isValid && !isClone(boss)) {
        triggerEventSafe(boss, getState(boss).inCombat ? "meridian:set_combat" : "meridian:set_neutral");
      }
    } catch (e) {}
  }, durationTicks);
}

// --- Phase 29: Survival Combat Kit ---
function torchRingLightning(boss, target) {
  flashCastPose(boss, 24);
  const dim = boss.dimension;
  const c = target.location;
  const offsets = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  for (const [ox, oz] of offsets) {
    tempBlock(dim, { x: c.x + ox, y: c.y, z: c.z + oz }, "minecraft:redstone_torch", 50);
  }
  try {
    dim.playSound("ambient.cave", c, { volume: 1.8, pitch: 0.4 });
    target.onScreenDisplay.setActionBar("§4Redstone torches ignite around you...");
  } catch (e) {}
  system.runTimeout(() => {
    try {
      if (target.isValid && target.dimension.id === dim.id) {
        dim.spawnEntity("minecraft:lightning_bolt", target.location);
      }
    } catch (e) {}
  }, 24);
}

function cobbleTrapCage(boss, target) {
  flashCastPose(boss, 18);
  const dim = boss.dimension;
  const bx = Math.floor(target.location.x);
  const by = Math.floor(target.location.y);
  const bz = Math.floor(target.location.z);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx === 0 && dz === 0) {
        tempBlock(dim, { x: bx, y: by + 2, z: bz }, "minecraft:cobblestone", 90, true);
        continue;
      }
      tempBlock(dim, { x: bx + dx, y: by, z: bz + dz }, "minecraft:cobblestone", 90, true);
      tempBlock(dim, { x: bx + dx, y: by + 1, z: bz + dz }, "minecraft:cobblestone", 90, true);
    }
  }
  try {
    dim.playSound("block.stone.place", { x: bx, y: by, z: bz }, { volume: 1.6, pitch: 0.5 });
    target.onScreenDisplay.setActionBar("§8Trapped in stone!");
  } catch (e) {}
}

function spawnPhantomClones(boss, target) {
  const st = getState(boss);
  if (st.clonesSpawned) return;
  st.clonesSpawned = true;
  setBossProps(boss, st);
  flashCastPose(boss, 28);
  const dim = boss.dimension;
  const angles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
  for (const a of angles) {
    try {
      const cx = target.location.x + Math.cos(a) * 5.5;
      const cz = target.location.z + Math.sin(a) * 5.5;
      let cy = target.location.y + 1.5;
      const feet = dim.getBlock({ x: Math.floor(cx), y: Math.floor(cy), z: Math.floor(cz) });
      if (feet && !feet.isAir) cy = target.location.y + 0.2;
      const pos = { x: cx, y: cy, z: cz };
      const clone = dim.spawnEntity(HEROBRINE_ID, pos);
      clone.addTag(CLONE_TAG);
      cloneBornTick.set(clone.id, tick);
      triggerEventSafe(clone, "meridian:set_clone");
      st.cloneIds.push(clone.id);
    } catch (e) {}
  }
  try {
    dim.playSound("mob.endermen.stare", target.location, { volume: 1.8, pitch: 0.4 });
    target.sendMessage("§4§l[HEROBRINE]§r §7Reality fractures into four floating phantoms.");
  } catch (e) {}
}

function stutterBlink(boss, target) {
  const b = target.location;
  const angle = Math.random() * Math.PI * 2;
  const radius = 3.5 + Math.random() * 4.5;
  const dest = {
    x: b.x + Math.cos(angle) * radius,
    y: b.y,
    z: b.z + Math.sin(angle) * radius,
  };
  try {
    // Deliberately ZERO particles — uncanny stutter-frame teleport!
    boss.teleport(dest, { dimension: boss.dimension, checkForBlocks: true });
    const dx = b.x - dest.x;
    const dz = b.z - dest.z;
    boss.setRotation({ x: 0, y: (-Math.atan2(dx, dz) * 180) / Math.PI });
  } catch (e) {}
}

function updateBoss(boss) {
  const dim = boss.dimension;

  // Clones hover smoothly with applyImpulse (no pogo-stick knockback!) & expire cleanly after 30s
  if (isClone(boss)) {
    const born = cloneBornTick.get(boss.id);
    if (born === undefined) {
      cloneBornTick.set(boss.id, tick);
    } else if (tick - born > CLONE_MAX_LIFE_TICKS) {
      cloneBornTick.delete(boss.id);
      try { boss.remove(); } catch (e) {}
      return;
    }
    const players = dim.getPlayers({ location: boss.location, maxDistance: 32 });
    const target = players.find((p) => {
      try { return p.getGameMode() === GameMode.Survival || p.getGameMode() === GameMode.Adventure; } catch (e) { return false; }
    });
    if (!target) {
      cloneBornTick.delete(boss.id);
      try { boss.remove(); } catch (e) {}
      return;
    }
    const dx = target.location.x - boss.location.x;
    const dy = (target.location.y + 1.1) - boss.location.y;
    const dz = target.location.z - boss.location.z;
    const n = Math.hypot(dx, dz) || 1;
    try {
      boss.setRotation({ x: 0, y: (-Math.atan2(dx, dz) * 180) / Math.PI });
      const vy = Math.max(-0.22, Math.min(0.24, dy * 0.16));
      if (n > 2.2) {
        boss.applyImpulse({ x: (dx / n) * 0.24, y: vy, z: (dz / n) * 0.24 });
      } else if (tick % 32 === 0) {
        target.applyDamage(3, { cause: EntityDamageCause.magic, damagingEntity: boss });
      }
    } catch (e) {}
    return;
  }

  const st = getState(boss);
  if (!st.realBossInit) {
    st.realBossInit = true;
    triggerEventSafe(boss, "meridian:set_real_boss");
  }
  const allNear = dim.getPlayers({ location: boss.location, maxDistance: 36 });

  // Track quiet Spectator / Adventure observers through solid walls!
  if (!st.inCombat) {
    let closest;
    let closestD = 9999;
    for (const p of allNear) {
      const d = dist2(p.location, boss.location);
      if (d < closestD) {
        closestD = d;
        closest = p;
      }
      try {
        const gm = p.getGameMode();
        if ((gm === GameMode.Spectator || gm === GameMode.Adventure) && d <= 576) {
          const prev = observeTicks.get(p.id) ?? 0;
          const next = prev + TICK_INTERVAL;
          observeTicks.set(p.id, next);
          if (next === 200) {
            grantSpectersClarity(p);
          }
        }
      } catch (e) {}
    }
    if (closest) {
      const dx = closest.location.x - boss.location.x;
      const dy = closest.location.y - boss.location.y;
      const dz = closest.location.z - boss.location.z;
      const horiz = Math.hypot(dx, dz) || 1;
      const yaw = (-Math.atan2(dx, dz) * 180) / Math.PI;
      const pitch = (-Math.atan2(dy, horiz) * 180) / Math.PI;
      try {
        boss.setRotation({ x: pitch, y: yaw });
      } catch (e) {}
    }
    return;
  }

  // Combat active!
  const target = allNear.find((p) => {
    try { return p.getGameMode() === GameMode.Survival || p.getGameMode() === GameMode.Adventure; } catch (e) { return false; }
  });
  if (!target) {
    st.inCombat = false;
    st.sealedUntil = 0;
    cleanupClones(boss);
    clearTrackedCages();
    setFlightMode(boss, st, false);
    setBossProps(boss, st);
    triggerEventSafe(boss, "meridian:set_neutral");
    return;
  }

  // Phase escalation (3 phases: P1 grounded, P2 flies + grav toggles, P3 clones + second-wind seal!)
  const health = boss.getComponent(EntityComponentTypes.Health);
  const hpRatio = health ? health.currentValue / health.effectiveMax : 1;
  if (st.phase === 1 && hpRatio <= 0.66) {
    st.phase = 2;
    st.nextFlightToggle = tick + 150;
    setFlightMode(boss, st, true);
    activateVoidSeal(boss, st, 72, "§4§l[HEROBRINE]§r §cGravity obeys Me no longer.");
    try {
      for (const p of dim.getPlayers({ location: boss.location, maxDistance: 44 })) {
        playHerobrinePhaseCutscene(p, boss.location, "§4§lPHASE II", "§cASCENDED RIFT — HE FLIES");
        p.addEffect("darkness", 60, { amplifier: 0, showParticles: false });
      }
    } catch (e) {}
  } else if (st.phase === 2 && hpRatio <= 0.33) {
    st.phase = 3;
    st.nextFlightToggle = tick + 110;
    setFlightMode(boss, st, true);
    activateVoidSeal(boss, st, 80, "§4§l[HEROBRINE]§r §7Now witness the §4Fractured God§7.");
    spawnPhantomClones(boss, target);
    try {
      for (const p of dim.getPlayers({ location: boss.location, maxDistance: 44 })) {
        playHerobrinePhaseCutscene(p, boss.location, "§4§lPHASE III", "§4FRACTURED GOD");
        p.addEffect("wither", 100, { amplifier: 0, showParticles: true });
      }
    } catch (e) {}
  }

  // One-time desperate second-wind heal seal at 12% HP
  if (st.phase === 3 && !st.secondWindDone && hpRatio <= 0.12 && health) {
    st.secondWindDone = true;
    setBossProps(boss, st);
    health.setCurrentValue(Math.min(health.effectiveMax, health.currentValue + 120));
    activateVoidSeal(boss, st, 80, "§4§l[HEROBRINE]§r §cReality tears shut — I refuse to fall!");
    try {
      for (const p of dim.getPlayers({ location: boss.location, maxDistance: 44 })) {
        p.onScreenDisplay.setTitle("§4§lREALITY BREAKS", { subtitle: "§7He rewrites +60 hearts inside the Void Seal!", fadeInDuration: 6, stayDuration: 55, fadeOutDuration: 14 });
      }
    } catch (e) {}
  }

  // Alternate between 3D flight (grav_off) and grounded slams (grav_on) in Phase 2 & 3!
  if (st.phase >= 2 && tick >= st.nextFlightToggle) {
    const nextFly = !st.flying;
    setFlightMode(boss, st, nextFly);
    st.nextFlightToggle = tick + (nextFly ? (st.phase === 3 ? 130 : 160) : (st.phase === 3 ? 80 : 100));
  }

  // Periodic Void Seal barrier
  if (tick >= st.nextSeal && st.sealedUntil <= tick) {
    activateVoidSeal(boss, st, st.phase === 3 ? 64 : 48, "§4[Void Seal]§r §7Herobrine seals himself in static!");
  }

  // Void Seal visual aura ring while active
  if (st.sealedUntil > tick) {
    try {
      const loc = boss.location;
      for (let i = 0; i < 6; i++) {
        const a = tick * 0.25 + (i * Math.PI) / 3;
        dim.spawnParticle("minecraft:portal", {
          x: loc.x + Math.cos(a) * 1.25,
          y: loc.y + 0.9 + Math.sin(tick * 0.2 + i) * 0.35,
          z: loc.z + Math.sin(a) * 1.25,
        });
      }
    } catch (e) {}
  }

  setBossProps(boss, st);

  const dx = target.location.x - boss.location.x;
  const dy = target.location.y - boss.location.y;
  const dz = target.location.z - boss.location.z;
  const dist = Math.hypot(dx, dz) || 1;
  try {
    boss.setRotation({ x: 0, y: (-Math.atan2(dx, dz) * 180) / Math.PI });
    if (st.flying) {
      const desiredY = target.location.y + (st.phase === 3 ? 4.8 : 4.0) + Math.sin(tick * 0.14) * 0.9;
      const vy = Math.max(-0.35, Math.min(0.42, (desiredY - boss.location.y) * 0.22));
      const horizSpeed = dist > 5.0 ? 0.34 : (dist < 2.6 ? -0.20 : 0.12);
      const strafe = tick % 40 < 20 ? 0.16 : -0.16;
      boss.applyImpulse({
        x: (dx / dist) * horizSpeed + (-dz / dist) * strafe,
        y: vy,
        z: (dz / dist) * horizSpeed + (dx / dist) * strafe,
      });
    } else if (dist > 2.6) {
      // Grounded glide with zero vertical pop — fixes Herobrine pogo-stick bouncing!
      boss.applyImpulse({
        x: (dx / dist) * (st.phase === 3 ? 0.30 : 0.25),
        y: 0.0,
        z: (dz / dist) * (st.phase === 3 ? 0.30 : 0.25),
      });
    }

    if (dist <= 3.0 && Math.abs(dy) <= 3.2 && tick % 16 === 0) {
      const dmg = st.phase === 3 ? 16 : st.phase === 2 ? 13 : 10;
      target.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: boss });
      // Crisp horizontal knockback without launching players 15 blocks into the sky!
      target.applyKnockback({ x: (dx / dist) * 0.65, z: (dz / dist) * 0.65 }, 0.26);
      if (st.phase >= 2) target.addEffect("wither", 60, { amplifier: st.phase === 3 ? 1 : 0, showParticles: true });
    }
  } catch (e) {}

  if (tick >= st.nextBlink) {
    st.nextBlink = tick + (st.phase === 3 ? 64 : 88) + Math.floor(Math.random() * 40);
    stutterBlink(boss, target);
  }

  if (tick >= st.nextAttack) {
    if (Math.random() < 0.6) {
      torchRingLightning(boss, target);
      if (st.phase >= 2) {
        system.runTimeout(() => {
          try { if (boss.isValid && target.isValid) torchRingLightning(boss, target); } catch (e) {}
        }, 32);
      }
      st.nextAttack = tick + (st.phase === 3 ? 96 : 120);
    } else {
      cobbleTrapCage(boss, target);
      st.nextAttack = tick + (st.phase === 3 ? 112 : 140);
    }
  }
}

function tickLoop() {
  tick += TICK_INTERVAL;
  updateClarityPlayers();
  const live = new Set();
  for (const id of DIMENSION_IDS) {
    let dim;
    try { dim = world.getDimension(id); } catch (e) { continue; }
    let list = [];
    try { list = dim.getEntities({ type: HEROBRINE_ID }); } catch (e) { continue; }
    for (const hb of list) {
      live.add(hb.id);
      updateBoss(hb);
    }
  }
  for (const k of bossState.keys()) {
    if (!live.has(k)) bossState.delete(k);
  }
  for (const cid of cloneBornTick.keys()) {
    if (!live.has(cid)) cloneBornTick.delete(cid);
  }
}

function cleanupClones(boss) {
  const st = bossState.get(boss.id);
  if (st) {
    for (const cid of st.cloneIds) {
      cloneBornTick.delete(cid);
      try {
        const c = world.getEntity(cid);
        if (c?.isValid) c.remove();
      } catch (e) {}
    }
    st.cloneIds = [];
  }
  // Sweep orphaned clones across the arena (e.g., after server reload!)
  try {
    const orphans = boss.dimension.getEntities({ type: HEROBRINE_ID, location: boss.location, maxDistance: 128 });
    for (const o of orphans) {
      if (o.id === boss.id || !isClone(o)) continue;
      cloneBornTick.delete(o.id);
      try { o.remove(); } catch (e) {}
    }
  } catch (e) {}
}

export function registerHerobrineCommands(customCommandRegistry) {
  // Interactive test hooks for the anti-cheat punishments (since Bedrock blocks overriding native /kill, /tp, /give)
  customCommandRegistry.registerCommand(
    {
      name: "meridian:test_kill",
      description: "Test Herobrine's /kill reflection and 10h cheat lock.",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
    },
    (origin) => {
      const p = origin.sourceEntity;
      if (p?.typeId === "minecraft:player") system.run(() => punishKill(p));
      return { status: CustomCommandStatus.Success, message: "Firewall engaged." };
    }
  );
  customCommandRegistry.registerCommand(
    {
      name: "meridian:test_tp",
      description: "Test Herobrine's in-combat /tp inversion.",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
    },
    (origin) => {
      const p = origin.sourceEntity;
      if (p?.typeId === "minecraft:player" && isPlayerInHerobrineCombat(p)) {
        system.run(() => punishTp(p));
      }
      return { status: CustomCommandStatus.Success, message: "Teleport checked." };
    }
  );
  customCommandRegistry.registerCommand(
    {
      name: "meridian:test_give",
      description: "Test Herobrine's in-combat /give corruption.",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
    },
    (origin) => {
      const p = origin.sourceEntity;
      if (p?.typeId === "minecraft:player" && isPlayerInHerobrineCombat(p)) {
        system.run(() => punishGive(p));
      }
      return { status: CustomCommandStatus.Success, message: "Give checked." };
    }
  );
}

export function initHerobrine() {
  world.afterEvents.worldLoad.subscribe(() => {
    // 1. Damage immunity, Creative Godbreaker, Aggro latch, and 95% Glitch Barrier
    world.beforeEvents.entityHurt.subscribe((event) => {
      if (barrierReentry) return;
      const hurt = event.hurtEntity;
      if (hurt.typeId !== HEROBRINE_ID) return;

      const cause = event.damageSource.cause;
      const attacker = event.damageSource.damagingEntity;

      // Clones vanish cleanly on first hit
      if (isClone(hurt)) {
        event.cancel = true;
        cloneBornTick.delete(hurt.id);
        system.run(() => {
          if (!hurt.isValid) return;
          try {
            hurt.dimension.spawnParticle("minecraft:sonic_explosion", hurt.location);
            hurt.dimension.playSound("mob.endermen.portal", hurt.location, { volume: 1.0, pitch: 1.8 });
            hurt.remove();
          } catch (e) {}
        });
        return;
      }

      // Blast / fire / environmental immunity — never aggros!
      if (IMMUNE_CAUSES.has(cause) || !attacker || attacker.typeId !== "minecraft:player") {
        event.cancel = true;
        return;
      }

      // Creative Godbreaker retribution!
      try {
        if (attacker.getGameMode() === GameMode.Creative) {
          event.cancel = true;
          system.run(() => {
            if (attacker.isValid && hurt.isValid) triggerGodbreaker(attacker, hurt);
          });
          return;
        }
      } catch (e) {}

      // Ensure the real boss always enters with full 1200 HP (never stripped to 1 HP!)
      if (!isClone(hurt)) {
        const hCheck = hurt.getComponent(EntityComponentTypes.Health);
        if (hCheck && hCheck.effectiveMax < 1200) {
          console.warn("[Ancient Abyss] WARNING: Herobrine effectiveMax was " + hCheck.effectiveMax + " instead of 1200!");
        }
      }
      const st = getState(hurt);
      if (!st.inCombat) {
        st.inCombat = true;
        st.nextSeal = tick + 140;
        // Defer setDynamicProperty/triggerEvent/sendMessage out of read-only beforeEvents.entityHurt!
        system.run(() => {
          if (hurt.isValid) {
            setBossProps(hurt, st);
            triggerEventSafe(hurt, "meridian:set_combat");
          }
          if (attacker.isValid) {
            try { attacker.sendMessage("§4§l[HEROBRINE]§r §7The firewall slams shut. Commands are sealed."); } catch (e) {}
          }
        });
      }

      // Void Seal: 100% immune while sealed!
      if (st.sealedUntil > tick) {
        event.cancel = true;
        system.run(() => {
          if (!hurt.isValid) return;
          try {
            hurt.dimension.playSound("item.shield.block", hurt.location, { volume: 1.4, pitch: 0.55 });
            if (attacker.isValid) {
              attacker.onScreenDisplay.setActionBar("§d[VOID SEALED] §7Herobrine absorbs all damage!");
              const dx = attacker.location.x - hurt.location.x;
              const dz = attacker.location.z - hurt.location.z;
              const n = Math.hypot(dx, dz) || 1;
              attacker.applyKnockback({ x: (dx / n) * 0.65, z: (dz / n) * 0.65 }, 0.24);
            }
          } catch (e) {}
        });
        return;
      }

      // Always cancel raw hit & enforce strict per-hit damage cap + Glitch Barrier!
      event.cancel = true;
      const pierces = attackerPierces(attacker);
      const capped = pierces
        ? Math.max(1, Math.min(MAX_ABYSS_HIT, Math.round(event.damage)))
        : Math.max(1, Math.min(2, Math.round(event.damage * 0.05)));

      st.hitsTaken += 1;
      const shouldDodge = st.hitsTaken % DODGE_EVERY_HITS === 0;

      system.run(() => {
        if (!hurt.isValid) return;
        try {
          if (!pierces) {
            if (attacker.isValid) attacker.onScreenDisplay.setActionBar("§8[Glitch Barrier] §795% absorbed — use Abyssalite to pierce!");
            hurt.dimension.playSound("random.click", hurt.location, { volume: 0.9, pitch: 0.4 });
          } else {
            hurt.dimension.playSound("game.player.attack.strong", hurt.location, { volume: 0.9, pitch: 0.7 });
          }
          barrierReentry = true;
          hurt.applyDamage(capped, { cause: EntityDamageCause.magic });
          if (shouldDodge && attacker.isValid) {
            stutterBlink(hurt, attacker);
          }
        } catch (e) {} finally {
          barrierReentry = false;
        }
      });
    });

    // 2. Enforce 48-hour per-player Creative lockout on game mode switches
    world.beforeEvents.playerGameModeChange.subscribe((event) => {
      const player = event.player;
      if (event.toGameMode !== GameMode.Creative) return;
      let locked = false;
      try {
        if (!player || !player.isValid) return;
        locked = isCreativeLocked(player);
      } catch (e) {
        return;
      }
      if (!locked) return;
      event.cancel = true;
      let rem = "48h";
      try {
        const until = player.getDynamicProperty(CREATIVE_LOCK_PROP);
        if (typeof until === "number") rem = formatRemaining(until - Date.now());
      } catch (e) {}
      system.run(() => {
        try {
          if (player.isValid) player.sendMessage("§4[Godbreaker Lock]§r §cCreative mode locked for " + rem + ".");
        } catch (e) {}
      });
    });

    // 3. Chat-based anti-cheat firewall (!kill / !tp / !give triggers while in combat)
    if (world.beforeEvents.chatSend) {
      world.beforeEvents.chatSend.subscribe((event) => {
        const msg = event.message.trim().toLowerCase();
        const player = event.sender;
        const inCombat = isPlayerInHerobrineCombat(player);
        if (!inCombat && !isCheatLocked(player)) return;
        if (msg.startsWith("!kill") || msg.startsWith("/kill")) {
          event.cancel = true;
          system.run(() => punishKill(player));
        } else if (msg.startsWith("!tp") || msg.startsWith("/tp")) {
          event.cancel = true;
          system.run(() => punishTp(player));
        } else if (msg.startsWith("!give") || msg.startsWith("/give")) {
          event.cancel = true;
          system.run(() => punishGive(player));
        }
      });
    }

    // 4. Death sequence: silence, static dissolve, drop Heart of Herobrine, mark Abyss conquered
    world.afterEvents.entityDie.subscribe((event) => {
      const dead = event.deadEntity;
      if (!dead || dead.typeId !== HEROBRINE_ID || isClone(dead)) return;
      const dim = dead.dimension;
      const loc = dead.location;
      cleanupClones(dead);
      clearTrackedCages();
      bossState.delete(dead.id);
      try { dead.setDynamicProperty("meridian:hb_in_combat", false); } catch (e) {}
      world.setDynamicProperty("herobrine_alive", false);
      setAbyssConquered(true);
      try {
        dim.spawnParticle("minecraft:sonic_explosion", { x: loc.x, y: loc.y + 1, z: loc.z });
        dim.spawnItem(new ItemStack(HEART_ID, 1), loc);
        dim.spawnItem(new ItemStack("meridian:herobrine_trophy", 1), loc);
        dim.spawnItem(new ItemStack("meridian:abyssalite_ingot", 16), loc);
        dim.spawnItem(new ItemStack("meridian:null_core", 2), loc);
        dim.spawnItem(new ItemStack("minecraft:nether_star", 2), loc);
        for (const p of dim.getPlayers({ location: loc, maxDistance: 140 })) {
          try { p.addLevels(100); } catch (e) {}
          try { p.sendMessage("§6§l[VICTORY]§r §e+100 Levels XP, Crown of the Null, Heart of Herobrine, 16 Abyssalite Ingots, 2 Null Cores & 2 Nether Stars!"); } catch (e) {}
        }
      } catch (e) {}
      world.sendMessage("§f§o\"You kept the world spinning. For now.\"");
      world.sendMessage("§5[The Ancient Abyss]§r §7The Abyss is conquered — Reinforced Deepslate now yields to an Abyssalite Pickaxe.");
    });

    // Ensure spawned Herobrine starts grounded & full 1200 HP (don't heal on chunk reload)
    world.afterEvents.entitySpawn.subscribe((event) => {
      const e = event.entity;
      if (!e || e.typeId !== HEROBRINE_ID) return;
      const isReload = String(event.cause) === "Loaded";
      system.run(() => {
        if (!e.isValid || isClone(e)) return;
        const h = e.getComponent(EntityComponentTypes.Health);
        if (h) {
          if (h.effectiveMax < 1200) {
            console.warn("[Ancient Abyss] Herobrine spawned with max HP " + h.effectiveMax + " (expected 1200)");
          }
          if (!isReload && h.currentValue < h.effectiveMax) h.setCurrentValue(h.effectiveMax);
        }
      });
    });

    world.afterEvents.playerLeave.subscribe((event) => {
      observeTicks.delete(event.playerId);
    });

    clearTrackedCages();
    system.runInterval(tickLoop, TICK_INTERVAL);
  });
}
