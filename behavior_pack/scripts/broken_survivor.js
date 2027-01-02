// behavior_pack/scripts/broken_survivor.js
// PHASE 28 — The Broken Survivor (The Traumatized First Player).
//
// Features:
// - 4 lives rule (3 Totems of Undying) stored per entity via dynamic property meridian:survivor_lives
// - Weapon switching: meridian:abyssalite_axe (heavy shield-break crit) ↔ meridian:abyssalite_sword
//   (fast combo slash), plus offhand minecraft:shield (briefly flashes Totem on pop)
// - Elite PvP AI kit: shield parry (75% frontal block + mark_variant=1), axe crit leap,
//   sword dash slash, Ender Pearl flank, splash Harming/Slowness burst, temp cobwebs & lava drop
// - Yields at < 10% HP on final life (mark_variant=2 kneel pose), opens ActionFormData choice:
//   Walk Away Alive vs Enter the Archway (cross void tear to face Herobrine)
// - Amnesiac Curse loop wired to world dynamic properties survivor_defeated / survivor_yielded
//   (reset by hollow_receptacle.js when Herobrine is resurrected)
//
// LIMITATION: Temporary cobwebs and lava drops are placed air-only and auto-cleared after a
// short timeout so arenas/player builds are never permanently flooded or griefed.

import {
  world,
  system,
  ItemStack,
  EntityComponentTypes,
  EntityDamageCause,
  GameMode,
} from "@minecraft/server";
import { ActionFormData, MessageFormData } from "@minecraft/server-ui";
import {
  unsealHerobrineGate,
  SURVIVOR_ARENA_CENTER,
} from "./structures/abyss_structures.js";
import { playGateUnsealCutscene } from "./cutscenes.js";
import { enterSovereignRealm } from "./sovereign_realm.js";
import { emit, tintMap } from "./vfx.js";

export const SURVIVOR_ID = "meridian:broken_survivor";
const HEROBRINE_ID = "meridian:herobrine";
const LIVES_PROP = "meridian:survivor_lives";
const WEAPON_PROP = "meridian:survivor_weapon";
const AXE_ID = "meridian:abyssalite_axe";
const SWORD_ID = "meridian:abyssalite_sword";
const SHIELD_ID = "minecraft:shield";
const TOTEM_ID = "minecraft:totem_of_undying";
const DIMENSION_IDS = [
  "minecraft:overworld",
  "minecraft:nether",
  "minecraft:the_end",
  "meridian:ancient_abyss",
];

const TICK_INTERVAL = 6;
const SCAN_RADIUS = 28;
const MAX_TOTEMS = 3;
const MAX_GAPS_PER_LIFE = 2;
const MAX_SURVIVOR_HIT = 16;
const BURST_WINDOW_TICKS = 14;
const DODGE_EVERY_HITS = 3;
const YIELD_HP_RATIO = 0.1;

// Clean title above his head (v3.0.0): no glitch-text name tag clutter.
const SURVIVOR_TAG = "§c§lThe Broken Survivor";
const SURVIVOR_NAME = "§cThe Broken Survivor";

let tick = 0;
const stateMap = new Map();
const greetedPlayers = new Set();
const introPlaying = new Set();

function ensureNameTag(entity) {
  try {
    if (entity.nameTag !== SURVIVOR_TAG) {
      entity.nameTag = SURVIVOR_TAG;
    }
  } catch (e) {}
}

function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

// Survivor VFX palette — tinted through the shared abyss_burst / abyss_ring_nova / abyss_slash particles.
const FX_AMBER = { r: 1.0, g: 0.56, b: 0.18, a: 0.95 };
const FX_CYAN = { r: 0.35, g: 0.86, b: 1.0, a: 0.95 };
const FX_GOLD = { r: 1.0, g: 0.85, b: 0.36, a: 0.95 };
const FX_GREEN = { r: 0.45, g: 1.0, b: 0.58, a: 0.9 };

function fxBurst(survivor, yOffset, color, scale = 1.0, lifetime = 0.55) {
  const loc = survivor.location;
  emit(survivor.dimension, "meridian:abyss_burst", { x: loc.x, y: loc.y + yOffset, z: loc.z }, tintMap({ ...color, scale, lifetime }));
}

function fxRing(survivor, yOffset, color, scale = 1.8, lifetime = 0.55) {
  const loc = survivor.location;
  emit(survivor.dimension, "meridian:abyss_ring_nova", { x: loc.x, y: loc.y + yOffset, z: loc.z }, tintMap({ ...color, scale, lifetime }));
}

function fxSlash(survivor, yOffset, color, yaw = 0, scale = 1.35) {
  const loc = survivor.location;
  emit(survivor.dimension, "meridian:abyss_slash", { x: loc.x, y: loc.y + yOffset, z: loc.z }, tintMap({ ...color, scale, lifetime: 0.28, yaw: (yaw * 180) / Math.PI }));
}

function getLives(entity) {
  // Pure read-only: safe to call inside world.beforeEvents.entityHurt!
  const v = entity.getDynamicProperty(LIVES_PROP);
  return typeof v === "number" ? v : MAX_TOTEMS;
}

function setHeldItem(entity, slot, itemId) {
  try {
    entity.runCommand(`replaceitem entity @s ${slot} 0 ${itemId}`);
  } catch (e) {}
}

function equipSurvivorWeapon(survivor, weapon, announcePlayer) {
  const st = getState(survivor);
  if (st.weapon === weapon) return;
  st.weapon = weapon;
  try {
    survivor.setDynamicProperty(WEAPON_PROP, weapon);
  } catch (e) {}
  setHeldItem(survivor, "slot.weapon.mainhand", weapon === "sword" ? SWORD_ID : AXE_ID);
  try {
    survivor.dimension.playSound("armor.equip_diamond", survivor.location, { volume: 0.75, pitch: weapon === "sword" ? 1.25 : 0.85 });
    // v3.0.0: weapon swaps are shown through animation, sound, and a tinted spark burst.
    fxBurst(survivor, 1.1, weapon === "sword" ? FX_CYAN : FX_AMBER, 0.8, 0.4);
  } catch (e) {}
}

function ensureSurvivorLoadout(survivor) {
  const st = getState(survivor);
  if (!st.equippedOnce) {
    st.equippedOnce = true;
    try {
      if (typeof survivor.getDynamicProperty(LIVES_PROP) !== "number") {
        survivor.setDynamicProperty(LIVES_PROP, MAX_TOTEMS);
      }
    } catch (e) {}
    const saved = survivor.getDynamicProperty(WEAPON_PROP);
    st.weapon = saved === "sword" ? "sword" : "axe";
    try { survivor.setDynamicProperty(WEAPON_PROP, st.weapon); } catch (e) {}
    setHeldItem(survivor, "slot.weapon.mainhand", st.weapon === "sword" ? SWORD_ID : AXE_ID);
    setHeldItem(survivor, "slot.weapon.offhand", SHIELD_ID);
  }
}

function isSurvivorYielded(entity) {
  try {
    const mode = entity.getDynamicProperty("meridian:survivor_mode");
    if (mode === "yield") return true;
    if (mode === "waiting" || mode === "combat") return false;
    // Legacy v1.6 / v2.1 fallback when meridian:survivor_mode was never written on the entity.
    return world.getDynamicProperty("survivor_yielded") === true;
  } catch (e) {
    return false;
  }
}

function getState(entity) {
  let s = stateMap.get(entity.id);
  if (!s) {
    let savedWeapon = "axe";
    try {
      if (entity.getDynamicProperty(WEAPON_PROP) === "sword") savedWeapon = "sword";
    } catch (e) {}
    s = {
      nextMove: tick + 24,
      nextParry: tick + 60,
      nextSwitch: tick + 72,
      nextSweep: tick + 54,
      nextGap: tick + 90,
      parryUntil: 0,
      parryHits: 0,
      yielding: isSurvivorYielded(entity),
      weapon: savedWeapon,
      equippedOnce: false,
      hitsTaken: 0,
      gapsLeft: MAX_GAPS_PER_LIFE,
      lastHitTick: -999,
      lastAttackerId: undefined,
      lastRangedAttackerId: undefined,
      lastRangedTick: -999,
      strafeDir: Math.random() < 0.5 ? 1 : -1,
      nextStrafeFlip: tick + 42,
      squadWarned: false,
      threatMap: new Map(),
      menuShownFor: new Set(),
      amnesiacLoopCount: 0,
    };
    stateMap.set(entity.id, s);
  }
  return s;
}

function getArenaTargets(entity, radius) {
  const out = [];
  try {
    for (const p of entity.dimension.getPlayers({ location: entity.location, maxDistance: radius })) {
      try {
        const gm = p.getGameMode();
        if (gm === GameMode.Creative || gm === GameMode.Spectator) continue;
      } catch (e) {}
      out.push(p);
    }
  } catch (e) {}
  return out;
}

function pickSmartTarget(survivor, targets, st) {
  if (targets.length === 0) return undefined;
  if (targets.length === 1) return targets[0];

  let best = targets[0];
  let bestScore = -Infinity;
  for (const p of targets) {
    const d = Math.sqrt(dist2(p.location, survivor.location));
    let score = 20 - d * 0.65;
    // Aggro threat read: punish whoever is dealing the heaviest damage
    score += Math.min(24, (st.threatMap.get(p.id) ?? 0) * 0.6);
    // Kill-confirm read: aggressively finish low-HP targets!
    try {
      const hp = p.getComponent(EntityComponentTypes.Health);
      if (hp && hp.effectiveMax > 0) {
        const ratio = hp.currentValue / hp.effectiveMax;
        if (ratio <= 0.4) score += 22 * (1 - ratio);
        else if (ratio <= 0.65) score += 8;
      }
    } catch (e) {}
    // Sniper punish: hunt ranged attackers poking from afar
    if (st.lastRangedAttackerId === p.id && tick - st.lastRangedTick < 80) {
      score += 20;
    }
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

function clampArenaPos(survivor, pos) {
  // Keep pearl flanks/escapes safely inside the 60x60 Iron Arena when in the Abyss!
  if (survivor.dimension?.id !== "meridian:ancient_abyss") return pos;
  const cx = SURVIVOR_ARENA_CENTER.x;
  const cz = SURVIVOR_ARENA_CENTER.z;
  if (Math.hypot(survivor.location.x - cx, survivor.location.z - cz) > 42) return pos;
  return {
    x: Math.max(cx - 26, Math.min(cx + 26, pos.x)),
    y: Math.max(SURVIVOR_ARENA_CENTER.y + 1, pos.y),
    z: Math.max(cz - 26, Math.min(cz + 26, pos.z)),
  };
}

function pickSafestLanding(survivor, targets, anchorTarget, preferEscape) {
  const dim = survivor.dimension;
  const base = preferEscape ? survivor.location : anchorTarget.location;
  const minR = preferEscape ? 9.5 : 3.4;
  const maxR = preferEscape ? 14.5 : 4.8;
  let bestPos;
  let bestScore = -Infinity;

  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
    const rad = minR + Math.random() * (maxR - minR);
    const cand = clampArenaPos(survivor, {
      x: base.x + Math.cos(angle) * rad,
      y: base.y,
      z: base.z + Math.sin(angle) * rad,
    });
    // Prefer landing spots farthest from ALL other attackers (never blink into a 3-player blender!)
    let minOtherDist = 999;
    let avgDist = 0;
    for (const p of targets) {
      const d = Math.hypot(p.location.x - cand.x, p.location.z - cand.z);
      avgDist += d;
      if (!preferEscape && p.id === anchorTarget.id) continue;
      if (d < minOtherDist) minOtherDist = d;
    }
    avgDist /= Math.max(1, targets.length);
    const score = preferEscape ? minOtherDist * 1.4 + avgDist : minOtherDist;
    if (score > bestScore) {
      bestScore = score;
      bestPos = cand;
    }
  }
  return bestPos ?? clampArenaPos(survivor, base);
}

function setMode(entity, eventName) {
  try {
    entity.triggerEvent(eventName);
  } catch (e) {
    // Entity may be unloading or mid-transition
  }
}

function nearestTarget(entity, radius) {
  let best;
  let bestD = radius * radius;
  try {
    for (const p of entity.dimension.getPlayers({ location: entity.location, maxDistance: radius })) {
      try {
        const gm = p.getGameMode();
        if (gm === GameMode.Creative || gm === GameMode.Spectator) continue;
      } catch (e) {}
      const d = dist2(p.location, entity.location);
      if (d < bestD) {
        best = p;
        bestD = d;
      }
    }
  } catch (e) {
    return undefined;
  }
  return best;
}

function temporaryBlock(dimension, location, blockType, lifetimeTicks) {
  try {
    const loc = { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) };
    const block = dimension.getBlock(loc);
    if (!block?.isAir) return false;
    block.setType(blockType);
    system.runTimeout(() => {
      try {
        const cur = dimension.getBlock(loc);
        if (cur?.typeId === blockType || (blockType === "minecraft:lava" && cur?.typeId === "minecraft:flowing_lava")) {
          cur.setType("minecraft:air");
        }
      } catch (e) {}
    }, lifetimeTicks);
    return true;
  } catch (e) {
    return false;
  }
}

function popTotem(survivor, remaining) {
  const health = survivor.getComponent(EntityComponentTypes.Health);
  if (health) {
    health.setCurrentValue(health.effectiveMax);
  }
  const loc = survivor.location;
  const dim = survivor.dimension;
  try {
    setHeldItem(survivor, "slot.weapon.offhand", TOTEM_ID);
    // Immediately seal himself behind his guard & refill Golden Apples after popping a Totem!
    const st = getState(survivor);
    st.gapsLeft = MAX_GAPS_PER_LIFE;
    st.parryUntil = tick + 42;
    st.parryHits = 0;
    st.nextParry = tick + 90;
    try { survivor.setDynamicProperty("meridian:survivor_sealed", true); } catch (e) {}
    setMode(survivor, "meridian:set_parry");
    system.runTimeout(() => {
      try {
        if (survivor.isValid && !getState(survivor).yielding) {
          setHeldItem(survivor, "slot.weapon.offhand", SHIELD_ID);
        }
      } catch (e) {}
    }, 18);
    dim.spawnParticle("minecraft:totem_particle", { x: loc.x, y: loc.y + 1.0, z: loc.z });
    fxRing(survivor, 0.05, FX_GOLD, 2.6, 0.7);
    fxBurst(survivor, 1.1, FX_GOLD, 1.4, 0.8);
    dim.playSound("random.totem", loc, { volume: 1.6, pitch: 1.0 });
    survivor.addEffect("regeneration", 120, { amplifier: 1, showParticles: true });
    survivor.addEffect("resistance", 80, { amplifier: 1, showParticles: false });
    for (const p of dim.getPlayers({ location: loc, maxDistance: 28 })) {
      p.sendMessage(
        remaining > 0
          ? `§7A Totem shatters. §f${remaining}§7 remain.`
          : "§cThe last Totem shatters."
      );
    }
  } catch (e) {}
}

function grantSurvivorRewards(survivor) {
  if (world.getDynamicProperty("meridian:survivor_reward_given") === true) return;
  world.setDynamicProperty("meridian:survivor_reward_given", true);
  try {
    const dim = survivor.dimension;
    const loc = survivor.location;
    dim.spawnItem(new ItemStack("meridian:broken_aegis_block", 1), loc);
    const axe = new ItemStack("meridian:abyssalite_axe", 1);
    axe.nameTag = "§cKaelen's Cracked Axe";
    dim.spawnItem(axe, loc);
    const shield = new ItemStack("minecraft:shield", 1);
    shield.nameTag = "§7Survivor's Aegis Shield";
    dim.spawnItem(shield, loc);
    for (const p of dim.getPlayers({ location: loc, maxDistance: 64 })) {
      p.sendMessage("§7The Broken Survivor yields: §fBroken Aegis§7, §cKaelen's Cracked Axe§7, and §fAegis Shield§7.");
    }
  } catch (e) {}
}

function enterYieldState(survivor, attacker) {
  const st = getState(survivor);
  if (st.yielding) return;
  st.yielding = true;
  st.parryUntil = 0;
  try { survivor.setDynamicProperty("meridian:survivor_mode", "yield"); } catch (e) {}
  setMode(survivor, "meridian:set_yield");
  world.setDynamicProperty("survivor_yielded", true);
  world.setDynamicProperty("meridian:survivor_waiting", false);
  grantSurvivorRewards(survivor);
  unsealHerobrineGate(survivor.dimension);
  try {
    const gate = { x: SURVIVOR_ARENA_CENTER.x + 0.5, y: SURVIVOR_ARENA_CENTER.y + 1, z: SURVIVOR_ARENA_CENTER.z - 29 };
    for (const p of survivor.dimension.getPlayers({ location: survivor.location, maxDistance: 56 })) {
      playGateUnsealCutscene(p, gate);
    }
  } catch (e) {}
  try {
    const h = survivor.getComponent(EntityComponentTypes.Health);
    if (h) h.setCurrentValue(Math.max(2, Math.ceil(h.effectiveMax * 0.08)));
    survivor.clearVelocity();
    fxRing(survivor, 0.05, FX_GOLD, 2.2, 0.8);
    const yLoc = survivor.location;
    emit(
      survivor.dimension,
      "meridian:sovereign_eclipse_nova",
      { x: yLoc.x, y: yLoc.y + 2.2, z: yLoc.z },
      tintMap({ ...FX_GOLD, scale: 3.0, lifetime: 1.3 })
    );
    survivor.dimension.playSound("item.shield.block", survivor.location, { volume: 1.0, pitch: 0.65 });
  } catch (e) {}

  for (const p of survivor.dimension.getPlayers({ location: survivor.location, maxDistance: 28 })) {
    try {
      p.onScreenDisplay.setTitle("§c§lHE YIELDS", {
        subtitle: "§7The shield falls. The gate opens.",
        fadeInDuration: 12,
        stayDuration: 50,
        fadeOutDuration: 18,
      });
    } catch (e) {}
    p.sendMessage("§cThe Broken Survivor§7: \"Enough. My fight ends here.\"");
    system.runTimeout(() => {
      try {
        if (p.isValid) p.sendMessage("§cThe Broken Survivor§7: \"Four lives spent keeping you quiet... and you still hit like dawn. Come talk to me.\"");
      } catch (e) {}
    }, 50);
  }

  if (attacker && attacker.typeId === "minecraft:player") {
    system.runTimeout(() => {
      if (attacker.isValid && survivor.isValid) openSurrenderMenu(attacker, survivor);
    }, 75);
  }
}

const LORE_PAGES = {
  identity: {
    label: "The First Player",
    body:
      "§7He touches the scar beneath his eye.\n\n" +
      "§f\"I was Kaelen. First through the ring, first to hear the Abyss breathe. When He looked at me, He took my name.\"\n\n" +
      "§7\"Now I am only what broke. Feed the Hollow Receptacle and I wake at this fire with my blade drawn, remembering nothing.\"",
  },
  gate: {
    label: "The Sovereign Sanctum",
    body:
      "§7He lowers his voice.\n\n" +
      "§f\"Behind that golden gate is His Sanctum. He conquered the Abyss and sealed its doors from the Overworld and the Nether, then built a quiet place to rest.\"\n\n" +
      "§7\"Do not strike first. Stand still and He may grant you Specter's Clarity. When you fight, only Abyssalite cuts his Glitch Barrier. Below a third of his strength, expect lightning, stone cages, and four phantoms.\"",
  },
  cocoon: {
    label: "The Resonance Cocoon",
    body:
      "§7He nods toward the Resonance Cocoon beside the fire.\n\n" +
      "§f\"Anchor your soul there before you draw steel. Four charges. Fall inside the fold and it pulls you back to this fire.\"",
  },
};

function openPreFightMenu(player, survivor) {
  try {
    if (!player.isValid) return;
    const form = new ActionFormData()
      .title("§cThe Broken Survivor")
      .body(
        "§7He sits beside a dying fire, shield across his knees, watching the sealed gate behind him.\n\n" +
        "§f\"Stay your blade. I kept this door for a reason.\""
      )
      .button("§fWho are you?\n§8The first player", "textures/items/heart_of_herobrine")
      .button("§fWhat waits behind the gate?\n§8The Sovereign Sanctum", "textures/items/abyssalite_sword")
      .button("§fThe Resonance Cocoon\n§8How to anchor your soul", "textures/items/padded_treads")
      .button("§6Challenge him\n§8Break the seal", "textures/items/convergence_pearl");

    form.show(player).then((res) => {
      if (res.canceled || !player.isValid || !survivor?.isValid) return;
      if (res.selection === 0) showLorePage(player, survivor, "identity", "waiting");
      else if (res.selection === 1) showLorePage(player, survivor, "gate", "waiting");
      else if (res.selection === 2) showLorePage(player, survivor, "cocoon", "waiting");
      else if (res.selection === 3) confirmDuel(player, survivor);
    }).catch(() => {});
  } catch (e) {}
}

function showLorePage(player, survivor, topic, returnTo = "yield") {
  const page = LORE_PAGES[topic];
  if (!page) return;
  const form = new ActionFormData()
    .title(`§c${page.label}`)
    .body(page.body)
    .button("§7Back");
  form.show(player).then(() => {
    if (!player.isValid || !survivor?.isValid) return;
    if (returnTo === "waiting") openPreFightMenu(player, survivor);
    else openSurrenderMenu(player, survivor);
  }).catch(() => {});
}

function confirmDuel(player, survivor) {
  const form = new MessageFormData()
    .title("§cChallenge him?")
    .body("§7He will not strike first. Once steel is drawn, the gate stays sealed until the duel ends.\n\n§8Tip: anchor at the Resonance Cocoon first.")
    .button1("§cDraw your blade")
    .button2("§7Not yet");
  form.show(player).then((res) => {
    if (res.canceled || !player.isValid || !survivor?.isValid) return;
    if (res.selection !== 0) return;
    startDuel(player, survivor);
  }).catch(() => {});
}

function startDuel(player, survivor) {
  world.setDynamicProperty("meridian:survivor_waiting", false);
  try { survivor.setDynamicProperty("meridian:survivor_mode", "combat"); } catch (e) {}
  const st = getState(survivor);
  st.yielding = false;
  setMode(survivor, "meridian:set_combat");
  try {
    const loc = survivor.location;
    emit(
      survivor.dimension,
      "meridian:sovereign_eclipse_nova",
      { x: loc.x, y: loc.y + 2.4, z: loc.z },
      tintMap({ ...FX_AMBER, scale: 2.4, lifetime: 1.0 })
    );
  } catch (e) {}
  player.sendMessage("§cThe Broken Survivor§7: \"Then forgive me. Raise your blade.\"");
  try {
    survivor.dimension.playSound("mob.warden.heartbeat", survivor.location, { volume: 1.2, pitch: 0.7 });
  } catch (e) {}
}

function openSurrenderMenu(player, survivor) {
  try {
    if (!player.isValid) return;
    const isAmnesiac = world.getDynamicProperty("survivor_amnesiac_seen") === true;
    const opening = isAmnesiac
      ? "§f\"Wait... have we met before? My shield broke in this exact place...\""
      : "§f\"Go back while you still remember your own name. Behind that golden gate waits the one who sealed the Abyss away from the surface.\"";
    const form = new ActionFormData()
      .title("§cThe Broken Survivor")
      .body("§7He kneels among the soot, shield lowered, chest heaving.\n\n" + opening)
      .button("§fWho were you before this?\n§8The First Expedition", "textures/items/heart_of_herobrine")
      .button("§fWhat waits behind the gate?\n§8The Sovereign Sanctum", "textures/items/abyssalite_sword")
      .button("§aWalk away\n§8Leave him to his silence", "textures/items/padded_treads")
      .button("§6Enter the Golden Gate\n§8Cross the fold into the Sanctum", "textures/items/inverted_recall_sigil");

    form.show(player).then((res) => {
      if (res.canceled || !player.isValid) return;
      if (res.selection === 0) {
        if (survivor?.isValid) showLorePage(player, survivor, "identity", "yield");
      } else if (res.selection === 1) {
        if (survivor?.isValid) showLorePage(player, survivor, "gate", "yield");
      } else if (res.selection === 2) {
        player.sendMessage("§cThe Broken Survivor§7: \"Wise. Stay quiet, and maybe He forgets your face too.\"");
        try {
          player.addEffect("regeneration", 200, { amplifier: 0, showParticles: false });
          player.addEffect("resistance", 200, { amplifier: 0, showParticles: false });
        } catch (e) {}
      } else if (res.selection === 3) {
        world.setDynamicProperty("survivor_amnesiac_seen", true);
        player.sendMessage("§cThe Broken Survivor§7: \"Then remember what I tried to forget.\"");
        crossArchwayToHerobrine(player, survivor);
      }
    }).catch(() => {});
  } catch (e) {}
}

async function crossArchwayToHerobrine(player, survivor) {
  const dim = player.dimension;
  if (dim.id === "meridian:ancient_abyss") {
    await enterSovereignRealm(player);
    return;
  }
  const base = survivor?.isValid ? survivor.location : player.location;
  const yaw = survivor?.isValid ? (survivor.getRotation().y * Math.PI) / 180 : 0;
  const dest = { x: base.x + Math.sin(-yaw) * 14, y: base.y, z: base.z + Math.cos(-yaw) * 14 };
  const bossPos = { x: dest.x + Math.sin(-yaw) * 10, y: dest.y, z: dest.z + Math.cos(-yaw) * 10 };

  try {
    dim.spawnParticle("minecraft:portal", { x: player.location.x, y: player.location.y + 1, z: player.location.z });
    dim.playSound("mob.endermen.portal", dest, { volume: 1.5, pitch: 0.55 });
    player.addEffect("darkness", 60, { amplifier: 0, showParticles: false });
    player.teleport(dest, { dimension: dim, checkForBlocks: true });
    player.sendMessage("§7Silence swallows the footsteps behind you. He is watching.");
  } catch (e) {}

  try {
    const existing = dim.getEntities({ type: HEROBRINE_ID, location: bossPos, maxDistance: 64 });
    if (existing.length === 0) {
      world.setDynamicProperty("herobrine_alive", true);
      world.setDynamicProperty("herobrine_in_combat", false);
      const hb = dim.spawnEntity(HEROBRINE_ID, bossPos);
      try { hb.triggerEvent("meridian:set_real_boss"); } catch (err) {}
      hb.triggerEvent("meridian:set_neutral");
      try { hb.setDynamicProperty("meridian:hb_in_combat", false); } catch (err) {}
    }
  } catch (e) {
    console.warn("[Ancient Abyss] Could not spawn Herobrine past archway: " + e);
  }
}

// --- Elite PvP Move Kit ---
function flashAnim(survivor, eventName, durationTicks = 10) {
  setMode(survivor, eventName);
  system.runTimeout(() => {
    try {
      const st = getState(survivor);
      if (survivor.isValid && !st.yielding && st.parryUntil === 0) {
        setMode(survivor, "meridian:set_combat");
      }
    } catch (e) {}
  }, durationTicks);
}

function scaleSquadDmg(base, count) {
  if (count >= 3) return Math.round(base * 1.32);
  if (count === 2) return Math.round(base * 1.18);
  return base;
}

function doAxeCrit(survivor, target, squadCount = 1) {
  equipSurvivorWeapon(survivor, "axe", target);
  flashAnim(survivor, "meridian:set_axe_slam", 10);
  const a = survivor.location;
  const b = target.location;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz) || 1;
  const guardBreak = (() => { try { return target.isSneaking; } catch (e) { return false; } })();
  const dmg = scaleSquadDmg(guardBreak ? 12 : 9, squadCount);
  try {
    survivor.applyImpulse({ x: (dx / dist) * 0.9, y: 0.34, z: (dz / dist) * 0.9 });
    survivor.dimension.playSound("game.player.attack.strong", b, { volume: 1.4, pitch: guardBreak ? 0.65 : 0.82 });
    fxSlash(survivor, 1.2, FX_AMBER, Math.atan2(dz, dx), 1.6);
    fxRing(survivor, 0.05, FX_AMBER, 1.7, 0.45);
    if (dist <= 4.6 && Math.abs(b.y - a.y) <= 2.8) {
      fxBurst(survivor, 1.1, FX_AMBER, 1.0, 0.45);
      target.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: survivor });
      target.applyKnockback({ x: (dx / dist) * (guardBreak ? 1.25 : 0.95), z: (dz / dist) * (guardBreak ? 1.25 : 0.95) }, guardBreak ? 0.30 : 0.26);
      if (guardBreak) {
        target.addEffect("slowness", 45, { amplifier: 1, showParticles: false });
      }
    }
  } catch (e) {}
}

function doSwordCombo(survivor, target, squadCount = 1) {
  equipSurvivorWeapon(survivor, "sword", target);
  flashAnim(survivor, "meridian:set_sword_slash", 8);
  const a = survivor.location;
  const b = target.location;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz) || 1;
  const hit1 = scaleSquadDmg(5, squadCount);
  const hit2 = scaleSquadDmg(4, squadCount);
  const hit3 = scaleSquadDmg(6, squadCount);
  try {
    survivor.applyImpulse({ x: (dx / dist) * 0.66, y: 0.14, z: (dz / dist) * 0.66 });
    survivor.dimension.playSound("game.player.attack.strong", b, { volume: 1.15, pitch: 1.32 });
    fxSlash(survivor, 1.25, FX_CYAN, Math.atan2(dz, dx), 1.25);
    if (dist <= 4.2 && Math.abs(b.y - a.y) <= 2.4) {
      target.applyDamage(hit1, { cause: EntityDamageCause.entityAttack, damagingEntity: survivor });
      target.applyKnockback({ x: (dx / dist) * 0.35, z: (dz / dist) * 0.35 }, 0.16);
    }
    // Second slash (re-tracks target position!)
    system.runTimeout(() => {
      try {
        if (!survivor.isValid || !target.isValid || getState(survivor).yielding) return;
        const tdx = target.location.x - survivor.location.x;
        const tdz = target.location.z - survivor.location.z;
        const d2 = Math.hypot(tdx, tdz) || 1;
        if (d2 <= 4.6) {
          flashAnim(survivor, "meridian:set_sword_slash", 8);
          survivor.applyImpulse({ x: (tdx / d2) * 0.42, y: 0.1, z: (tdz / d2) * 0.42 });
          survivor.dimension.playSound("game.player.attack.strong", target.location, { volume: 1.05, pitch: 1.48 });
          fxSlash(survivor, 1.1, FX_CYAN, Math.atan2(tdz, tdx) + 0.5, 1.2);
          target.applyDamage(hit2, { cause: EntityDamageCause.entityAttack, damagingEntity: survivor });
        }
      } catch (e) {}
    }, 8);
    // Third finisher slash if still within reach!
    system.runTimeout(() => {
      try {
        if (!survivor.isValid || !target.isValid || getState(survivor).yielding) return;
        const tdx = target.location.x - survivor.location.x;
        const tdz = target.location.z - survivor.location.z;
        const d3 = Math.hypot(tdx, tdz) || 1;
        if (d3 <= 4.8) {
          flashAnim(survivor, "meridian:set_sword_slash", 8);
          survivor.dimension.playSound("game.player.attack.strong", target.location, { volume: 1.25, pitch: 1.62 });
          target.applyDamage(hit3, { cause: EntityDamageCause.entityAttack, damagingEntity: survivor });
          target.applyKnockback({ x: (tdx / d3) * 0.8, z: (tdz / d3) * 0.8 }, 0.34);
          fxBurst(survivor, 1.2, FX_CYAN, 1.1, 0.5);
        }
      } catch (e) {}
    }, 16);
  } catch (e) {}
}

function doWhirlwindCleave(survivor, targets) {
  equipSurvivorWeapon(survivor, "axe", targets[0]);
  flashAnim(survivor, "meridian:set_axe_slam", 12);
  const dim = survivor.dimension;
  const loc = survivor.location;
  const dmg = scaleSquadDmg(9, targets.length);
  try {
    dim.playSound("mob.ravager.roar", loc, { volume: 1.1, pitch: 1.45 });
    dim.spawnParticle("minecraft:sonic_explosion", { x: loc.x, y: loc.y + 1, z: loc.z });
    fxRing(survivor, 0.05, FX_AMBER, 4.2, 0.6);
    fxBurst(survivor, 1.1, FX_AMBER, 1.6, 0.6);
    for (const p of targets) {
      const dx = p.location.x - loc.x;
      const dz = p.location.z - loc.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (dist <= 5.6 && Math.abs(p.location.y - loc.y) <= 3.0) {
        p.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: survivor });
        p.applyKnockback({ x: (dx / dist) * 1.35, z: (dz / dist) * 1.35 }, 0.28);
      }
    }
  } catch (e) {}
}

function doPearlFlank(survivor, target, targets = [target], preferEscape = false) {
  const dest = pickSafestLanding(survivor, targets, target, preferEscape);
  try {
    survivor.dimension.spawnParticle("minecraft:portal", { x: survivor.location.x, y: survivor.location.y + 1, z: survivor.location.z });
    survivor.teleport(dest, { dimension: survivor.dimension, checkForBlocks: true });
    survivor.dimension.spawnParticle("minecraft:portal", { x: dest.x, y: dest.y + 1, z: dest.z });
    survivor.dimension.playSound("mob.endermen.portal", dest, { volume: 1.35, pitch: preferEscape ? 0.9 : 1.15 });
  } catch (e) {}
}

function doDivideAndConquer(survivor, target, targets) {
  // Cobweb nearby flanking helpers + splash slowness on the cluster, then pearl behind the isolated target!
  const dim = survivor.dimension;
  const helpers = targets.filter((p) => p.id !== target.id && Math.hypot(p.location.x - survivor.location.x, p.location.z - survivor.location.z) <= 8.5);
  let trapped = 0;
  for (const h of helpers) {
    if (trapped >= 2) break;
    if (temporaryBlock(dim, h.location, "minecraft:web", 110)) {
      trapped += 1;
      try { h.addEffect("slowness", 70, { amplifier: 1, showParticles: true }); } catch (e) {}
    }
  }
  doPearlFlank(survivor, target, targets, false);
  equipSurvivorWeapon(survivor, "sword", target);
}

function doEatGoldenApple(survivor, targets) {
  const st = getState(survivor);
  if (st.gapsLeft <= 0) return false;
  st.gapsLeft -= 1;
  st.nextGap = tick + 180;
  // Disengage with safest pearl away from all players + web screen + Golden Apple heal!
  if (targets.length > 0) {
    temporaryBlock(survivor.dimension, survivor.location, "minecraft:web", 90);
    doPearlFlank(survivor, targets[0], targets, true);
  }
  try {
    setHeldItem(survivor, "slot.weapon.offhand", "minecraft:golden_apple");
    st.parryUntil = tick + 34;
    st.parryHits = 0;
    try { survivor.setDynamicProperty("meridian:survivor_sealed", true); } catch (e) {}
    setMode(survivor, "meridian:set_parry");
    survivor.dimension.playSound("random.burp", survivor.location, { volume: 1.0, pitch: 1.05 });
    survivor.dimension.spawnParticle("minecraft:totem_particle", { x: survivor.location.x, y: survivor.location.y + 1.2, z: survivor.location.z });
    fxRing(survivor, 0.05, FX_GREEN, 1.7, 0.6);
    survivor.addEffect("regeneration", 120, { amplifier: 2, showParticles: true });
    survivor.addEffect("absorption", 240, { amplifier: 1, showParticles: true });
    // Golden Apple recovery is conveyed through particles/effects only.
    system.runTimeout(() => {
      try {
        if (survivor.isValid && !getState(survivor).yielding) {
          setHeldItem(survivor, "slot.weapon.offhand", SHIELD_ID);
        }
      } catch (e) {}
    }, 24);
  } catch (e) {}
  return true;
}

function doSplashPotion(survivor, target, targets = [target]) {
  const dim = survivor.dimension;
  const loc = target.location;
  const isSlowness = Math.random() < 0.5;
  const dmg = scaleSquadDmg(5, targets.length);
  try {
    dim.playSound("random.glass", loc, { volume: 1.35, pitch: 0.9 });
    dim.spawnParticle("minecraft:dragon_breath_trail", { x: loc.x, y: loc.y + 1, z: loc.z });
    emit(dim, "meridian:abyss_ring_nova", { x: loc.x, y: loc.y + 0.05, z: loc.z }, tintMap({ r: 0.72, g: 0.45, b: 1.0, a: 0.9, scale: 2.6, lifetime: 0.5 }));
    emit(dim, "meridian:abyss_burst", { x: loc.x, y: loc.y + 1.0, z: loc.z }, tintMap({ r: 0.72, g: 0.45, b: 1.0, a: 0.9, scale: 1.1, lifetime: 0.6 }));
    // True AoE splash hits EVERY player within 4.5m — punishes tight squad dogpiles!
    for (const p of targets) {
      if (Math.hypot(p.location.x - loc.x, p.location.z - loc.z) > 4.5) continue;
      if (isSlowness) {
        p.addEffect("slowness", 85, { amplifier: 1, showParticles: true });
        p.addEffect("weakness", 65, { amplifier: 0, showParticles: false });
      } else {
        p.applyDamage(dmg, { cause: EntityDamageCause.magic, damagingEntity: survivor });
      }
    }
  } catch (e) {}
}

function doCobwebTrap(survivor, target, targets = [target]) {
  let hits = 0;
  for (const p of targets) {
    if (hits >= (targets.length >= 2 ? 2 : 1)) break;
    if (Math.hypot(p.location.x - survivor.location.x, p.location.z - survivor.location.z) > 9.0) continue;
    if (temporaryBlock(survivor.dimension, p.location, "minecraft:web", 120)) {
      hits += 1;
      try {
        survivor.dimension.playSound("dig.cloth", p.location, { volume: 1.0, pitch: 0.6 });
      } catch (e) {}
    }
  }
}

function doLavaDrop(survivor, target) {
  const loc = { x: target.location.x + 1, y: target.location.y, z: target.location.z };
  if (temporaryBlock(survivor.dimension, loc, "minecraft:lava", 50)) {
    try {
      survivor.dimension.playSound("random.fizz", loc, { volume: 1.2, pitch: 1.0 });
    } catch (e) {}
  }
}

function playPreFightMonologue(survivor, target, greetKey) {
  if (introPlaying.has(greetKey)) return;
  introPlaying.add(greetKey);
  const amnesiac = world.getDynamicProperty("survivor_amnesiac_seen") === true;
  const beats = amnesiac
    ? [
        [0, "§cThe Broken Survivor§7: \"Turn back. Please... just turn around.\""],
        [70, "§cThe Broken Survivor§7: \"Why do I feel like I have begged you before?\""],
        [140, "§cThe Broken Survivor§7: \"It does not matter. Your noise will wake Him again.\""],
      ]
    : [
        [0, "§cThe Broken Survivor§7: \"Stop. Do not wake what sleeps behind that gate.\""],
        [75, "§cThe Broken Survivor§7: \"I was the first to descend. Kaelen. He took even my name.\""],
        [155, "§cThe Broken Survivor§7: \"I cannot let you reach the Throne. Forgive me.\""],
      ];

  try {
    if (target.isValid) target.playSound("mob.warden.heartbeat", { volume: 0.8, pitch: 0.7 });
    if (survivor.isValid) {
      target.onScreenDisplay.setTitle("§c§lThe Broken Survivor", {
        subtitle: "§7Gatekeeper of the Golden Gate",
        fadeInDuration: 12,
        stayDuration: 44,
        fadeOutDuration: 16,
      });
    }
  } catch (e) {}

  for (const [delay, line] of beats) {
    system.runTimeout(() => {
      try {
        if (!target.isValid || !survivor.isValid) return;
        target.sendMessage(line);
      } catch (e) {} finally {
        if (delay === beats[beats.length - 1][0]) introPlaying.delete(greetKey);
      }
    }, delay);
  }
}

function updateSurvivor(survivor) {
  ensureNameTag(survivor);
  ensureSurvivorLoadout(survivor);
  const st = getState(survivor);
  const health = survivor.getComponent(EntityComponentTypes.Health);

  // Sync amnesiac loop resets via atomic meridian:loop_generation (prevents multiplayer flag races!)
  const loopGen = Number(world.getDynamicProperty("meridian:loop_generation")) || 0;
  const seenGen = Number(survivor.getDynamicProperty("meridian:survivor_reset_gen")) || 0;
  if (seenGen !== loopGen) {
    try { survivor.setDynamicProperty("meridian:survivor_reset_gen", loopGen); } catch (e) {}
    st.yielding = false;
    st.parryUntil = 0;
    st.parryHits = 0;
    st.nextParry = tick + 60;
    st.nextGap = tick + 90;
    st.gapsLeft = MAX_GAPS_PER_LIFE;
    st.threatMap.clear();
    st.menuShownFor.clear();
    st.squadWarned = false;
    try { survivor.setDynamicProperty("meridian:survivor_sealed", false); } catch (e) {}
    survivor.setDynamicProperty(LIVES_PROP, MAX_TOTEMS);
    try { survivor.setDynamicProperty("meridian:survivor_mode", "waiting"); } catch (e) {}
    if (health) health.setCurrentValue(health.effectiveMax);
    setMode(survivor, "meridian:set_yield");
    greetedPlayers.clear();
  }

  let localMode = survivor.getDynamicProperty("meridian:survivor_mode");
  if (typeof localMode !== "string") {
    localMode = isSurvivorYielded(survivor)
      ? "yield"
      : (world.getDynamicProperty("meridian:survivor_waiting") === true ? "waiting" : (st.yielding ? "yield" : "combat"));
    try { survivor.setDynamicProperty("meridian:survivor_mode", localMode); } catch (e) {}
  }

  // Passive-first camp guard mode: he waits peacefully by the campfire & charged Resonance Cocoon!
  const waitingForChallenge = localMode === "waiting" && !st.yielding;
  if (waitingForChallenge) {
    setMode(survivor, "meridian:set_yield");
    const target = nearestTarget(survivor, SCAN_RADIUS);
    if (target) {
      const dx = target.location.x - survivor.location.x;
      const dz = target.location.z - survivor.location.z;
      try {
        survivor.setRotation({ x: 0, y: (-Math.atan2(dx, dz) * 180) / Math.PI });
      } catch (e) {}
      const greetKey = survivor.id + ":wait:" + target.id;
      if (!greetedPlayers.has(greetKey) && dist2(survivor.location, target.location) <= 225) {
        greetedPlayers.add(greetKey);
        try {
          target.sendMessage("§cThe Broken Survivor§7: \"I will not strike first. Anchor yourself at the §bResonance Cocoon§7 by the fire, then speak to me.\"");
        } catch (e) {}
      }
    }
    return;
  }

  if (st.yielding || localMode === "yield") {
    st.yielding = true;
    setMode(survivor, "meridian:set_yield");
    return;
  }

  // Slowly decay player threat scores so switches react to current aggression
  for (const [pid, val] of st.threatMap.entries()) {
    const nv = val * 0.92;
    if (nv < 0.4) st.threatMap.delete(pid);
    else st.threatMap.set(pid, nv);
  }

  // Handle parry/seal window expiration
  if (st.parryUntil > 0 && tick >= st.parryUntil) {
    st.parryUntil = 0;
    st.parryHits = 0;
    try { survivor.setDynamicProperty("meridian:survivor_sealed", false); } catch (e) {}
    setMode(survivor, "meridian:set_combat");
  }

  const targets = getArenaTargets(survivor, SCAN_RADIUS);
  const target = pickSmartTarget(survivor, targets, st);
  if (!target) return;

  // Squad outnumbered callout!
  if (targets.length >= 2 && !st.squadWarned) {
    st.squadWarned = true;
    for (const p of targets) {
      try {
        p.sendMessage(`${SURVIVOR_NAME}§r: §c"${targets.length} against one? Then I stop holding back."`);
      } catch (e) {}
    }
  } else if (targets.length <= 1) {
    st.squadWarned = false;
  }

  // Full movie-style pre-fight monologue on first approach (replays with déjà-vu after memory wipe!)
  const greetKey = survivor.id + ":" + target.id;
  if (!greetedPlayers.has(greetKey) && dist2(survivor.location, target.location) <= 256) {
    greetedPlayers.add(greetKey);
    playPreFightMonologue(survivor, target, greetKey);
  }

  const dist = Math.sqrt(dist2(survivor.location, target.location));
  const closeCount = targets.filter((p) => Math.hypot(p.location.x - survivor.location.x, p.location.z - survivor.location.z) <= 5.5).length;
  const tempoScale = targets.length >= 3 ? 0.68 : (targets.length === 2 ? 0.80 : 1.0);

  // Turn to face highest-priority target
  const dx = target.location.x - survivor.location.x;
  const dz = target.location.z - survivor.location.z;
  const n = Math.hypot(dx, dz) || 1;
  try {
    const yawDeg = (-Math.atan2(dx, dz) * 180) / Math.PI;
    survivor.setRotation({ x: 0, y: yawDeg });
  } catch (e) {}

  // Flip lateral strafe direction periodically like a real PvP player!
  if (tick >= st.nextStrafeFlip) {
    st.strafeDir = -st.strafeDir;
    st.nextStrafeFlip = tick + 30 + Math.floor(Math.random() * 24);
  }

  // Smart movement: lateral strafe-circling + backstep kiting when surrounded!
  if (st.parryUntil === 0 && dist < 24) {
    const perpX = (-dz / n) * st.strafeDir;
    const perpZ = (dx / n) * st.strafeDir;
    try {
      if (closeCount >= 2 && dist <= 3.6) {
        // Kite sideways & out of the surround!
        survivor.applyKnockback({ x: (-dx / n) * 0.4 + perpX * 0.45, z: (-dz / n) * 0.4 + perpZ * 0.45 }, 0.08);
      } else if (dist > 3.2) {
        survivor.applyKnockback({ x: (dx / n) * 0.5 + perpX * 0.24, z: (dz / n) * 0.5 + perpZ * 0.24 }, 0.08);
      } else {
        // Strafe around target in melee range!
        survivor.applyKnockback({ x: perpX * 0.34, z: perpZ * 0.34 }, 0.06);
      }
    } catch (e) {}
  }

  // Priority 1: Golden Apple escape-heal when hurt (< 45% HP)!
  const hpRatio = health && health.effectiveMax > 0 ? health.currentValue / health.effectiveMax : 1;
  if (hpRatio < 0.45 && st.gapsLeft > 0 && tick >= st.nextGap && st.parryUntil === 0) {
    if (doEatGoldenApple(survivor, targets)) {
      st.nextMove = tick + 42;
      return;
    }
  }

  // Priority 2: Anti-Gank 360° Sweeping Cleave when 2+ players crowd around him!
  if (closeCount >= 2 && tick >= st.nextSweep && st.parryUntil === 0) {
    st.nextSweep = tick + Math.round(78 * tempoScale);
    doWhirlwindCleave(survivor, targets);
    st.nextMove = tick + Math.round(28 * tempoScale);
    return;
  }

  // Priority 3: Reactive Shield Seal when crowded or hurt in melee
  if (tick >= st.nextParry && (closeCount >= 2 || dist <= 5.4) && st.parryUntil === 0) {
    st.parryUntil = tick + (closeCount >= 2 ? 36 : 42);
    st.parryHits = 0;
    st.nextParry = tick + Math.round(96 * tempoScale);
    try { survivor.setDynamicProperty("meridian:survivor_sealed", true); } catch (e) {}
    setMode(survivor, "meridian:set_parry");
    try {
      survivor.dimension.playSound("item.shield.block", survivor.location, { volume: 0.95, pitch: 0.85 });
    } catch (e) {}
    return;
  }

  if (tick < st.nextMove || st.parryUntil > 0) return;

  // Tactical reactive weapon read: Axe vs blocking players, Sword vs low-HP/trapped players!
  let targetBlocking = false;
  try { targetBlocking = target.isSneaking; } catch (e) {}
  let targetHpLow = false;
  try {
    const th = target.getComponent(EntityComponentTypes.Health);
    if (th && th.effectiveMax > 0) targetHpLow = th.currentValue / th.effectiveMax <= 0.45;
  } catch (e) {}
  if (targetBlocking) {
    equipSurvivorWeapon(survivor, "axe", target);
    st.nextSwitch = tick + 48;
  } else if (targetHpLow && dist <= 5.2) {
    equipSurvivorWeapon(survivor, "sword", target);
    st.nextSwitch = tick + 48;
  } else if (tick >= st.nextSwitch) {
    st.nextSwitch = tick + 84;
    equipSurvivorWeapon(survivor, st.weapon === "axe" ? "sword" : "axe", target);
  }

  // Choose an elite PvP tactic scaled to squad size, range & target state!
  const roll = Math.random();
  if (targets.length >= 2 && (closeCount >= 2 || roll < 0.28)) {
    doDivideAndConquer(survivor, target, targets);
    st.nextMove = tick + Math.round(48 * tempoScale);
  } else if (dist > 7.5 || roll < 0.14) {
    doPearlFlank(survivor, target, targets, false);
    equipSurvivorWeapon(survivor, targetBlocking ? "axe" : "sword", target);
    st.nextMove = tick + Math.round(44 * tempoScale);
  } else if (dist <= 4.8 && roll < 0.60) {
    if (st.weapon === "sword" && !targetBlocking) {
      doSwordCombo(survivor, target, targets.length);
      st.nextMove = tick + Math.round(30 * tempoScale);
    } else {
      doAxeCrit(survivor, target, targets.length);
      st.nextMove = tick + Math.round(38 * tempoScale);
    }
  } else if (roll < 0.78) {
    doSplashPotion(survivor, target, targets);
    st.nextMove = tick + Math.round(48 * tempoScale);
  } else if (roll < 0.90) {
    doCobwebTrap(survivor, target, targets);
    st.nextMove = tick + Math.round(64 * tempoScale);
  } else {
    doLavaDrop(survivor, target);
    st.nextMove = tick + Math.round(78 * tempoScale);
  }
}

function tickLoop() {
  tick += TICK_INTERVAL;
  const live = new Set();
  for (const id of DIMENSION_IDS) {
    let dim;
    try {
      dim = world.getDimension(id);
    } catch (e) {
      continue;
    }
    let list = [];
    try {
      list = dim.getEntities({ type: SURVIVOR_ID });
    } catch (e) {
      continue;
    }
    for (const s of list) {
      live.add(s.id);
      updateSurvivor(s);
    }
  }
  for (const k of stateMap.keys()) {
    if (!live.has(k)) stateMap.delete(k);
  }
}

let parryReentry = false;

export function initBrokenSurvivor() {
  world.afterEvents.worldLoad.subscribe(() => {
    world.beforeEvents.entityHurt.subscribe((event) => {
      if (parryReentry) return;
      const hurt = event.hurtEntity;
      if (hurt.typeId !== SURVIVOR_ID) return;

      const st = getState(hurt);
      const attacker = event.damageSource.damagingEntity;

      // If waiting passively at camp and player attacks first, immediately start the duel!
      if (hurt.getDynamicProperty("meridian:survivor_mode") === "waiting" && attacker?.typeId === "minecraft:player") {
        if (!st.wakingCombat) {
          st.wakingCombat = true;
          system.run(() => {
            st.wakingCombat = false;
            if (!hurt.isValid) return;
            try { hurt.setDynamicProperty("meridian:survivor_mode", "combat"); } catch (e) {}
            try { world.setDynamicProperty("meridian:survivor_waiting", false); } catch (e) {}
            setMode(hurt, "meridian:set_combat");
            try {
              if (attacker.isValid) {
                attacker.sendMessage(`${SURVIVOR_NAME}§r: §c"So you chose violence... raise your guard!"`);
              }
            } catch (e) {}
          });
        }
      }

      // Immune while surrendered/yielding (check persisted property too for chunk-reload safety!)
      if (st.yielding || isSurvivorYielded(hurt)) {
        st.yielding = true;
        event.cancel = true;
        return;
      }

      const health = hurt.getComponent(EntityComponentTypes.Health);
      const curHp = health ? health.currentValue : 100;
      const maxHp = health ? health.effectiveMax : 100;
      const cause = event.damageSource.cause;
      const isProjectile = cause === EntityDamageCause.projectile;
      let dmg = Math.max(1, Math.min(MAX_SURVIVOR_HIT, Math.round(event.damage)));

      // Record threat & detect rapid multi-player burst piling!
      if (attacker?.typeId === "minecraft:player") {
        st.threatMap.set(attacker.id, (st.threatMap.get(attacker.id) ?? 0) + dmg);
        if (isProjectile) {
          st.lastRangedAttackerId = attacker.id;
          st.lastRangedTick = tick;
        }
        if (tick - st.lastHitTick <= BURST_WINDOW_TICKS && st.lastAttackerId && st.lastAttackerId !== attacker.id) {
          dmg = Math.max(1, Math.round(dmg * 0.35)); // Anti-gank burst guard when 2+ players pile hits at once!
        }
        st.lastHitTick = tick;
        st.lastAttackerId = attacker.id;
      }

      // Shield seal blocks 85% of melee AND deflects projectiles + Counter-Riposte on 2nd hit!
      if (st.parryUntil > tick && (cause === EntityDamageCause.entityAttack || isProjectile)) {
        event.cancel = true;
        st.parryHits += 1;
        const reduced = isProjectile ? 1 : Math.max(1, Math.round(dmg * 0.15));
        const doRiposte = !isProjectile && st.parryHits >= 2;
        system.run(() => {
          if (!hurt.isValid) return;
          try {
            hurt.dimension.playSound("item.shield.block", hurt.location, { volume: 1.4, pitch: isProjectile ? 1.25 : 0.95 });
            if (attacker && attacker.isValid) {
              const dx = attacker.location.x - hurt.location.x;
              const dz = attacker.location.z - hurt.location.z;
              const n = Math.hypot(dx, dz) || 1;
              if (!isProjectile) attacker.applyKnockback({ x: (dx / n) * 0.65, z: (dz / n) * 0.65 }, 0.28);
              // Shield seal feedback is audio-visual only.
            }
            if (doRiposte) {
              st.parryUntil = 0;
              st.parryHits = 0;
              try { hurt.setDynamicProperty("meridian:survivor_sealed", false); } catch (e) {}
              const squad = getArenaTargets(hurt, SCAN_RADIUS);
              doWhirlwindCleave(hurt, squad.length > 0 ? squad : (attacker ? [attacker] : []));
            }
            parryReentry = true;
            hurt.applyDamage(reduced, { cause: EntityDamageCause.magic });
          } catch (e) {} finally {
            parryReentry = false;
          }
        });
        return;
      }

      // Check totem pop or final-life surrender (< 10% HP)
      // All entity/world mutations run inside system.run() (beforeEvents.entityHurt is read-only!).
      const projected = curHp - dmg;
      if (projected <= maxHp * YIELD_HP_RATIO) {
        const lives = getLives(hurt);
        if (lives > 0 && projected <= 0) {
          event.cancel = true;
          if (!st.poppingTotem) {
            st.poppingTotem = true;
            const nextLives = lives - 1;
            system.run(() => {
              st.poppingTotem = false;
              if (!hurt.isValid) return;
              try { hurt.setDynamicProperty(LIVES_PROP, nextLives); } catch (e) {}
              popTotem(hurt, nextLives);
            });
          }
          return;
        }
        if (lives === 0) {
          event.cancel = true;
          system.run(() => {
            if (hurt.isValid) enterYieldState(hurt, attacker);
          });
          return;
        }
      }

      // Enforce per-hit cap + smart dodge (or instant sniper punish blink if shot from range!)
      event.cancel = true;
      st.hitsTaken += 1;
      const shouldDodge = st.hitsTaken % DODGE_EVERY_HITS === 0 || (isProjectile && Math.random() < 0.5);
      system.run(() => {
        if (!hurt.isValid) return;
        try {
          parryReentry = true;
          hurt.applyDamage(dmg, { cause: EntityDamageCause.magic });
          if (shouldDodge && attacker?.isValid && attacker.typeId === "minecraft:player") {
            const squad = getArenaTargets(hurt, SCAN_RADIUS);
            doPearlFlank(hurt, attacker, squad.length > 0 ? squad : [attacker], false);
            // Blink flank feedback is audio-visual only.
          }
        } catch (e) {} finally {
          parryReentry = false;
        }
      });
    });

    world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
      if (event.target.typeId !== SURVIVOR_ID) return;
      const st = getState(event.target);
      const yielded = st.yielding || isSurvivorYielded(event.target);
      const waiting = !yielded && event.target.getDynamicProperty("meridian:survivor_mode") === "waiting";
      if (!yielded && !waiting) return;
      event.cancel = true;
      if (!event.isFirstEvent) return;
      const player = event.player;
      const survivor = event.target;
      system.run(() => {
        if (!player?.isValid || !survivor?.isValid) return;
        if (waiting) openPreFightMenu(player, survivor);
        else openSurrenderMenu(player, survivor);
      });
    });

    world.afterEvents.entityDie.subscribe((event) => {
      if (event.deadEntity?.typeId !== SURVIVOR_ID) return;
      world.setDynamicProperty("survivor_defeated", true);
      world.setDynamicProperty("meridian:survivor_waiting", false);
      grantSurvivorRewards(event.deadEntity);
      unsealHerobrineGate(event.deadEntity.dimension);
      try {
        const gate = { x: SURVIVOR_ARENA_CENTER.x + 0.5, y: SURVIVOR_ARENA_CENTER.y + 1, z: SURVIVOR_ARENA_CENTER.z - 29 };
        for (const p of event.deadEntity.dimension.getPlayers({ location: event.deadEntity.location, maxDistance: 56 })) {
          playGateUnsealCutscene(p, gate);
        }
      } catch (e) {}
      stateMap.delete(event.deadEntity.id);
    });

    world.afterEvents.entitySpawn.subscribe((event) => {
      if (event.entity?.typeId === SURVIVOR_ID) {
        ensureNameTag(event.entity);
        system.run(() => {
          if (!event.entity.isValid) return;
          ensureSurvivorLoadout(event.entity);
          const st = getState(event.entity);
          if (isSurvivorYielded(event.entity)) {
            st.yielding = true;
            setMode(event.entity, "meridian:set_yield");
          } else if (event.entity.getDynamicProperty("meridian:survivor_mode") === "waiting") {
            setMode(event.entity, "meridian:set_yield");
          }
        });
      }
    });

    world.afterEvents.playerLeave.subscribe((event) => {
      const suffix = ":" + event.playerId;
      for (const k of Array.from(greetedPlayers)) {
        if (k.endsWith(suffix)) greetedPlayers.delete(k);
      }
      for (const k of Array.from(introPlaying)) {
        if (k.endsWith(suffix)) introPlaying.delete(k);
      }
    });

    system.runInterval(tickLoop, TICK_INTERVAL);
  });
}
