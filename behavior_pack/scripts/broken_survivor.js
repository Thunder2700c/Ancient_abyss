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
import { ActionFormData } from "@minecraft/server-ui";
import {
  getHollowThroneLocation,
  ensureHollowThroneBuilt,
  unsealHerobrineGate,
  SURVIVOR_ARENA_CENTER,
} from "./structures/abyss_structures.js";
import { playGateUnsealCutscene, playHerobrineDomainCutscene } from "./cutscenes.js";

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

const TICK_INTERVAL = 10;
const SCAN_RADIUS = 24;
const MAX_TOTEMS = 3;
const MAX_SURVIVOR_HIT = 16;
const DODGE_EVERY_HITS = 3;
const YIELD_HP_RATIO = 0.1;

// Always-visible red title above his censored/redacted name ("Kaelen" erased by Herobrine)
const SURVIVOR_TAG = "§c§lTHE BROKEN SURVIVOR\n§4[§kKaelen§r§4]";
const CENSORED_NAME = "§4[§kKaelen§r§4]";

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

function getLives(entity) {
  const v = entity.getDynamicProperty(LIVES_PROP);
  if (typeof v !== "number") {
    entity.setDynamicProperty(LIVES_PROP, MAX_TOTEMS);
    return MAX_TOTEMS;
  }
  return v;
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
    if (announcePlayer?.isValid) {
      announcePlayer.onScreenDisplay.setActionBar(
        weapon === "sword"
          ? `${CENSORED_NAME} §bdraws his Abyssalite Sword!`
          : `${CENSORED_NAME} §6switches to his Abyssalite Axe!`
      );
    }
  } catch (e) {}
}

function ensureSurvivorLoadout(survivor) {
  const st = getState(survivor);
  if (!st.equippedOnce) {
    st.equippedOnce = true;
    const saved = survivor.getDynamicProperty(WEAPON_PROP);
    st.weapon = saved === "sword" ? "sword" : "axe";
    try { survivor.setDynamicProperty(WEAPON_PROP, st.weapon); } catch (e) {}
    setHeldItem(survivor, "slot.weapon.mainhand", st.weapon === "sword" ? SWORD_ID : AXE_ID);
    setHeldItem(survivor, "slot.weapon.offhand", SHIELD_ID);
  }
}

function getState(entity) {
  let s = stateMap.get(entity.id);
  if (!s) {
    s = {
      nextMove: tick + 40,
      nextParry: tick + 80,
      nextSwitch: tick + 120,
      parryUntil: 0,
      yielding: false,
      weapon: "axe",
      equippedOnce: false,
      hitsTaken: 0,
      menuShownFor: new Set(),
      amnesiacLoopCount: 0,
    };
    stateMap.set(entity.id, s);
  }
  return s;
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
    // Immediately seal himself behind his guard after popping a Totem so he can't be burst twice!
    const st = getState(survivor);
    st.parryUntil = tick + 42;
    st.nextParry = tick + 110;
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
    dim.playSound("random.totem", loc, { volume: 1.6, pitch: 1.0 });
    survivor.addEffect("regeneration", 120, { amplifier: 1, showParticles: true });
    survivor.addEffect("resistance", 80, { amplifier: 1, showParticles: false });
    for (const p of dim.getPlayers({ location: loc, maxDistance: 28 })) {
      p.sendMessage(
        remaining > 0
          ? `${CENSORED_NAME}§r §7His Totem of Undying shatters in golden sparks! (${remaining} left)`
          : `${CENSORED_NAME}§r §cHis 3rd and final Totem breaks! No more second chances.`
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
      p.sendMessage("§b[Reward]§r §fDropped §bBroken Aegis Trophy§f, §cKaelen's Cracked Axe§f, and §7Survivor's Aegis Shield§f!");
    }
  } catch (e) {}
}

function enterYieldState(survivor, attacker) {
  const st = getState(survivor);
  if (st.yielding) return;
  st.yielding = true;
  st.parryUntil = 0;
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
    survivor.dimension.playSound("item.shield.block", survivor.location, { volume: 1.0, pitch: 0.65 });
  } catch (e) {}

  for (const p of survivor.dimension.getPlayers({ location: survivor.location, maxDistance: 28 })) {
    try {
      p.onScreenDisplay.setTitle("§c§lHE YIELDS", {
        subtitle: `${CENSORED_NAME} §7drops his shield...`,
        fadeInDuration: 10,
        stayDuration: 60,
        fadeOutDuration: 15,
      });
    } catch (e) {}
    p.sendMessage(`${CENSORED_NAME} §c(THE BROKEN SURVIVOR)§r: §7"Enough... stop swinging. My fight ends here."`);
    system.runTimeout(() => {
      try {
        if (p.isValid) p.sendMessage(`${CENSORED_NAME}§r: §7"Four lives wasted trying to keep you quiet... and you still hit like the dawn. Come talk to me."`);
      } catch (e) {}
    }, 45);
  }

  if (attacker && attacker.typeId === "minecraft:player") {
    system.runTimeout(() => openSurrenderMenu(attacker, survivor), 75);
  }
}

function openPreFightMenu(player, survivor) {
  try {
    if (!player.isValid) return;
    const form = new ActionFormData()
      .title("§c§lTHE BROKEN SURVIVOR §r" + CENSORED_NAME)
      .body(
        "He kneels calmly beside the campfire, shield resting in the soot. Behind him, iron bars seal the glowing Void Tear to §4Herobrine§r.\n\n" +
        "\"I won't strike first. Use the §bResonance Cocoon (4/4)§r right there to anchor your soul before you decide.\""
      )
      .button("§e\"Who are you? What happened?\"\n§8Learn the First Expedition's story", "textures/items/heart_of_herobrine")
      .button("§b\"How do I survive Herobrine?\"\n§8Combat warnings & Void Seal tips", "textures/items/abyssalite_sword")
      .button("§aStep Back to Camp\n§8Save spawn at the Cocoon & gear up", "textures/items/padded_treads")
      .button("§cChallenge Him — Break the Seal\n§8Start the duel to unlock Herobrine's gate", "textures/items/convergence_pearl");

    form.show(player).then((res) => {
      if (res.canceled) return;
      if (res.selection === 0) showLoreBranch(player, survivor, "identity");
      else if (res.selection === 1) showLoreBranch(player, survivor, "herobrine");
      else if (res.selection === 2) {
        player.sendMessage(`${CENSORED_NAME}§r: §7"Take your time. Tap that §bResonance Cocoon§7 first... if you fall, it pulls you back right here."`);
      } else if (res.selection === 3) {
        world.setDynamicProperty("meridian:survivor_waiting", false);
        const st = getState(survivor);
        st.yielding = false;
        setMode(survivor, "meridian:set_combat");
        player.sendMessage(`${CENSORED_NAME}§r: §c"Forgive me... then raise your blade!"`);
        try {
          survivor.dimension.playSound("mob.warden.heartbeat", survivor.location, { volume: 1.4, pitch: 0.7 });
        } catch (e) {}
      }
    }).catch(() => {});
  } catch (e) {}
}

function showLoreBranch(player, survivor, topic) {
  let title = `${CENSORED_NAME} §c— The First Player`;
  let body = "";
  if (topic === "identity") {
    body =
      "He touches the jagged scar beneath his eye and stares at his own shaking hands.\n\n" +
      "\"I had a name before this place. I swore I'd never forget it. When §4Him§r looked straight through me, the letters burned off my tag, off our banners, off my mind.\n\n" +
      "Now all that renders is §4[§kKaelen§r§4]§r. Even when I die... when someone feeds the §5Hollow Receptacle§r... I wake up right back at this door, blade drawn, forgetting you ever spared me.\"";
  } else if (topic === "herobrine") {
    body =
      "He lowers his voice to a terrified whisper.\n\n" +
      "\"If you step through that archway, §lDO NOT STRIKE FIRST§r. Stand still in Adventure or Spectator and He may grant you §bSpecter's Clarity§r.\n\n" +
      "When you fight Him: normal blades bounce off His §8Glitch Barrier§r — only §bAbyssalite§r cuts clean through.\n\n" +
      "Watch for redstone torches summoning lightning, cobblestone cages, and §ffour floating phantoms§r below 30% HP. And §cNEVER§r challenge Him in Creative or try to cheat His hall.\"";
  }
  const form = new ActionFormData()
    .title(title)
    .body(body)
    .button("§7← Back to choices");
  form.show(player).then(() => {
    if (player.isValid && survivor?.isValid) openSurrenderMenu(player, survivor);
  }).catch(() => {});
}

function openSurrenderMenu(player, survivor) {
  try {
    if (!player.isValid) return;
    const isAmnesiac = world.getDynamicProperty("survivor_amnesiac_seen") === true;
    const opening = isAmnesiac
      ? "\"Wait... have we fought before? My shield broke in the exact same place...\""
      : "\"Turn back while you still remember your own name. Beyond that void tear waits the thing that broke us all.\"";
    const form = new ActionFormData()
      .title("§c§lTHE BROKEN SURVIVOR §r" + CENSORED_NAME)
      .body("He kneels among the soot, shield lowered, chest heaving.\n\n" + opening)
      .button("§e\"Who are you? What happened to your name?\"\n§8Learn the First Expedition's story", "textures/items/heart_of_herobrine")
      .button("§b\"How do I survive Herobrine?\"\n§8Hear his combat warnings", "textures/items/abyssalite_sword")
      .button("§aWalk Away Alive\n§8Spare him & leave the threshold", "textures/items/padded_treads")
      .button("§5Enter the Archway\n§8Cross the void tear to face Herobrine", "textures/items/inverted_recall_sigil");

    form.show(player).then((res) => {
      if (res.canceled) return;
      if (res.selection === 0) {
        showLoreBranch(player, survivor, "identity");
      } else if (res.selection === 1) {
        showLoreBranch(player, survivor, "herobrine");
      } else if (res.selection === 2) {
        player.sendMessage(`${CENSORED_NAME}§r: §7"Wise... stay quiet, and maybe He will forget your face too."`);
        try {
          player.addEffect("regeneration", 200, { amplifier: 0, showParticles: false });
          player.addEffect("resistance", 200, { amplifier: 0, showParticles: false });
        } catch (e) {}
      } else if (res.selection === 3) {
        world.setDynamicProperty("survivor_amnesiac_seen", true);
        player.sendMessage(`${CENSORED_NAME}§r: §8"Then remember what I tried to forget."`);
        crossArchwayToHerobrine(player, survivor);
      }
    }).catch(() => {});
  } catch (e) {}
}

async function crossArchwayToHerobrine(player, survivor) {
  const dim = player.dimension;
  const base = survivor?.isValid ? survivor.location : player.location;
  let dest;
  let bossPos;
  if (dim.id === "meridian:ancient_abyss") {
    try {
      await ensureHollowThroneBuilt(dim);
    } catch (e) {}
    const throne = getHollowThroneLocation();
    dest = { x: throne.x, y: throne.y, z: throne.z + 56 };
    bossPos = { x: throne.x, y: throne.y, z: throne.z - 2 };
    system.runTimeout(() => {
      try { if (player.isValid) playHerobrineDomainCutscene(player, throne); } catch (e) {}
    }, 10);
  } else {
    const yaw = survivor?.isValid ? (survivor.getRotation().y * Math.PI) / 180 : 0;
    dest = { x: base.x + Math.sin(-yaw) * 14, y: base.y, z: base.z + Math.cos(-yaw) * 14 };
    bossPos = { x: dest.x + Math.sin(-yaw) * 10, y: dest.y, z: dest.z + Math.cos(-yaw) * 10 };
  }

  try {
    dim.spawnParticle("minecraft:portal", { x: player.location.x, y: player.location.y + 1, z: player.location.z });
    dim.playSound("mob.endermen.portal", dest, { volume: 1.5, pitch: 0.55 });
    player.addEffect("darkness", 60, { amplifier: 0, showParticles: false });
    player.teleport(dest, { dimension: dim, checkForBlocks: true });
    player.sendMessage("§5[The Shattered Threshold]§r §7Silence swallows the footsteps behind you. He is watching.");
  } catch (e) {}

  try {
    const existing = dim.getEntities({ type: HEROBRINE_ID, location: bossPos, maxDistance: 64 });
    if (existing.length === 0) {
      world.setDynamicProperty("herobrine_alive", true);
      world.setDynamicProperty("herobrine_in_combat", false);
      const hb = dim.spawnEntity(HEROBRINE_ID, bossPos);
      hb.triggerEvent("meridian:set_neutral");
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

function doAxeCrit(survivor, target) {
  equipSurvivorWeapon(survivor, "axe", target);
  flashAnim(survivor, "meridian:set_axe_slam", 10);
  const a = survivor.location;
  const b = target.location;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz) || 1;
  try {
    survivor.applyImpulse({ x: (dx / dist) * 0.85, y: 0.34, z: (dz / dist) * 0.85 });
    survivor.dimension.playSound("game.player.attack.strong", b, { volume: 1.4, pitch: 0.82 });
    if (dist <= 4.4 && Math.abs(b.y - a.y) <= 2.5) {
      target.applyDamage(9, { cause: EntityDamageCause.entityAttack, damagingEntity: survivor });
      target.applyKnockback({ x: (dx / dist) * 0.95, z: (dz / dist) * 0.95 }, 0.45);
      target.onScreenDisplay.setActionBar("§6Abyssalite Axe cleave! Heavy shield-break hit!");
    }
  } catch (e) {}
}

function doSwordCombo(survivor, target) {
  equipSurvivorWeapon(survivor, "sword", target);
  flashAnim(survivor, "meridian:set_sword_slash", 8);
  const a = survivor.location;
  const b = target.location;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz) || 1;
  try {
    survivor.applyImpulse({ x: (dx / dist) * 0.58, y: 0.14, z: (dz / dist) * 0.58 });
    survivor.dimension.playSound("game.player.attack.strong", b, { volume: 1.15, pitch: 1.32 });
    if (dist <= 4.0 && Math.abs(b.y - a.y) <= 2.2) {
      target.applyDamage(5, { cause: EntityDamageCause.entityAttack, damagingEntity: survivor });
      target.applyKnockback({ x: (dx / dist) * 0.35, z: (dz / dist) * 0.35 }, 0.16);
      target.onScreenDisplay.setActionBar("§bAbyssalite Sword combo slash!");
    }
    system.runTimeout(() => {
      try {
        if (!survivor.isValid || !target.isValid || getState(survivor).yielding) return;
        const d2 = Math.hypot(target.location.x - survivor.location.x, target.location.z - survivor.location.z);
        if (d2 <= 4.2) {
          flashAnim(survivor, "meridian:set_sword_slash", 8);
          survivor.dimension.playSound("game.player.attack.strong", target.location, { volume: 1.0, pitch: 1.48 });
          target.applyDamage(4, { cause: EntityDamageCause.entityAttack, damagingEntity: survivor });
        }
      } catch (e) {}
    }, 9);
  } catch (e) {}
}

function doPearlFlank(survivor, target) {
  const b = target.location;
  const yaw = (target.getRotation().y * Math.PI) / 180;
  // Teleport behind the player's facing direction
  const behind = {
    x: b.x + Math.sin(yaw) * 4.0,
    y: b.y,
    z: b.z - Math.cos(yaw) * 4.0,
  };
  try {
    survivor.dimension.spawnParticle("minecraft:portal", { x: survivor.location.x, y: survivor.location.y + 1, z: survivor.location.z });
    survivor.teleport(behind, { dimension: survivor.dimension, checkForBlocks: true });
    survivor.dimension.spawnParticle("minecraft:portal", { x: behind.x, y: behind.y + 1, z: behind.z });
    survivor.dimension.playSound("mob.endermen.portal", behind, { volume: 1.3, pitch: 1.1 });
  } catch (e) {}
}

function doSplashPotion(survivor, target) {
  const dim = survivor.dimension;
  const loc = target.location;
  const isSlowness = Math.random() < 0.5;
  try {
    dim.playSound("random.glass", loc, { volume: 1.3, pitch: 0.9 });
    dim.spawnParticle("minecraft:dragon_breath_trail", { x: loc.x, y: loc.y + 1, z: loc.z });
    if (isSlowness) {
      target.addEffect("slowness", 80, { amplifier: 1, showParticles: true });
      target.onScreenDisplay.setActionBar("§6Splash Potion of Slowness!");
    } else {
      target.applyDamage(5, { cause: EntityDamageCause.magic, damagingEntity: survivor });
      target.onScreenDisplay.setActionBar("§6Splash Potion of Harming!");
    }
  } catch (e) {}
}

function doCobwebTrap(survivor, target) {
  if (temporaryBlock(survivor.dimension, target.location, "minecraft:web", 120)) {
    try {
      survivor.dimension.playSound("dig.cloth", target.location, { volume: 1.0, pitch: 0.6 });
      target.onScreenDisplay.setActionBar("§6The Survivor traps you in cobwebs!");
    } catch (e) {}
  }
}

function doLavaDrop(survivor, target) {
  const loc = { x: target.location.x + 1, y: target.location.y, z: target.location.z };
  if (temporaryBlock(survivor.dimension, loc, "minecraft:lava", 50)) {
    try {
      survivor.dimension.playSound("random.fizz", loc, { volume: 1.2, pitch: 1.0 });
      target.onScreenDisplay.setActionBar("§cThe Survivor drops molten lava!");
    } catch (e) {}
  }
}

function playPreFightMonologue(survivor, target, greetKey) {
  if (introPlaying.has(greetKey)) return;
  introPlaying.add(greetKey);
  const amnesiac = world.getDynamicProperty("survivor_amnesiac_seen") === true;
  const beats = amnesiac
    ? [
        [0, `${CENSORED_NAME} §c(THE BROKEN SURVIVOR)§r: §7"Turn back. Please... just turn around."`],
        [65, `${CENSORED_NAME}§r: §7"Why do I feel like I've begged you before? My hands remember the weight of your blade..."`],
        [135, `${CENSORED_NAME}§r: §c"It doesn't matter. Your noise will wake Him again. Raise your weapon!"`],
      ]
    : [
        [0, `${CENSORED_NAME} §c(THE BROKEN SURVIVOR)§r: §7"Stop. Don't take another step. Do you know what you just woke up?"`],
        [65, `${CENSORED_NAME}§r: §7"I came down here first. Before the villages went silent. Before the sky turned black."`],
        [135, `${CENSORED_NAME}§r: §7"My friends screamed when He found us. I lay under their armor holding my breath for three days."`],
        [205, `${CENSORED_NAME}§r: §7"I had a name once... He peeled it straight out of the world. §4[§kKaelen§r§4]§7 is all that's left."`],
        [275, `${CENSORED_NAME}§r: §c"I can't let your footsteps reach the Throne. Forgive me — I have to silence you."`],
      ];

  for (const [delay, line] of beats) {
    system.runTimeout(() => {
      try {
        if (!target.isValid || !survivor.isValid) return;
        target.sendMessage(line);
        if (delay === 0) {
          target.playSound("mob.warden.heartbeat", { volume: 0.9, pitch: 0.7 });
        }
        if (delay === beats[beats.length - 1][0]) {
          target.onScreenDisplay.setTitle("§c§lTHE BROKEN SURVIVOR", {
            subtitle: `${CENSORED_NAME} §7— Gatekeeper`,
            fadeInDuration: 10,
            stayDuration: 60,
            fadeOutDuration: 15,
          });
          introPlaying.delete(greetKey);
        }
      } catch (e) {}
    }, delay);
  }
}

function updateSurvivor(survivor) {
  ensureNameTag(survivor);
  ensureSurvivorLoadout(survivor);
  const st = getState(survivor);
  const health = survivor.getComponent(EntityComponentTypes.Health);

  // Passive-first camp guard mode: he waits peacefully by the campfire & charged Resonance Cocoon!
  const waitingForChallenge = world.getDynamicProperty("meridian:survivor_waiting") === true && !st.yielding;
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
          target.sendMessage(`${CENSORED_NAME} §c(THE BROKEN SURVIVOR)§r: §7"Wait. I won't attack you — not yet. Save your soul at the §bResonance Cocoon (4/4)§7 by the fire, then speak to me when you're ready."`);
          target.onScreenDisplay.setActionBar(`${CENSORED_NAME} §7awaits your decision — interact to talk or challenge!`);
        } catch (e) {}
      }
    }
    return;
  }

  // Sync amnesiac loop reset from Hollow Receptacle
  const globalYielded = world.getDynamicProperty("survivor_yielded") === true;
  if (!globalYielded && st.yielding) {
    st.yielding = false;
    survivor.setDynamicProperty(LIVES_PROP, MAX_TOTEMS);
    if (health) health.setCurrentValue(health.effectiveMax);
    setMode(survivor, "meridian:set_combat");
    greetedPlayers.clear();
  }

  if (st.yielding) {
    setMode(survivor, "meridian:set_yield");
    return;
  }

  // Handle parry/seal window expiration
  if (st.parryUntil > 0 && tick >= st.parryUntil) {
    st.parryUntil = 0;
    try { survivor.setDynamicProperty("meridian:survivor_sealed", false); } catch (e) {}
    setMode(survivor, "meridian:set_combat");
  }

  const target = nearestTarget(survivor, SCAN_RADIUS);
  if (!target) return;

  // Full movie-style pre-fight monologue on first approach (replays with déjà-vu after memory wipe!)
  const greetKey = survivor.id + ":" + target.id;
  if (!greetedPlayers.has(greetKey) && dist2(survivor.location, target.location) <= 256) {
    greetedPlayers.add(greetKey);
    playPreFightMonologue(survivor, target, greetKey);
  }

  const dist = Math.sqrt(dist2(survivor.location, target.location));

  // Turn to face target
  const dx = target.location.x - survivor.location.x;
  const dz = target.location.z - survivor.location.z;
  try {
    const yawDeg = (-Math.atan2(dx, dz) * 180) / Math.PI;
    survivor.setRotation({ x: 0, y: yawDeg });
  } catch (e) {}

  // Gentle pursuit when outside melee range and not parrying
  if (st.parryUntil === 0 && dist > 3.2 && dist < 20) {
    const n = Math.hypot(dx, dz) || 1;
    try {
      survivor.applyKnockback({ x: (dx / n) * 0.45, z: (dz / n) * 0.45 }, 0.08);
    } catch (e) {}
  }

  // Toggle aggressive shield seal in close range
  if (tick >= st.nextParry && dist <= 6.0 && st.parryUntil === 0) {
    st.parryUntil = tick + 48;
    st.nextParry = tick + 100;
    try { survivor.setDynamicProperty("meridian:survivor_sealed", true); } catch (e) {}
    setMode(survivor, "meridian:set_parry");
    try {
      survivor.dimension.playSound("item.shield.block", survivor.location, { volume: 0.9, pitch: 0.85 });
    } catch (e) {}
    return;
  }

  if (tick < st.nextMove || st.parryUntil > 0) return;

  // Tactical weapon swap every ~6s or by distance
  if (tick >= st.nextSwitch) {
    st.nextSwitch = tick + 120;
    const nextWep = dist <= 4.2 ? (st.weapon === "axe" ? "sword" : "axe") : "sword";
    equipSurvivorWeapon(survivor, nextWep, target);
  }

  // Choose an elite PvP tactic based on range & active weapon
  const roll = Math.random();
  if (dist > 7.5 || roll < 0.16) {
    doPearlFlank(survivor, target);
    equipSurvivorWeapon(survivor, "sword", target);
    st.nextMove = tick + 65;
  } else if (dist <= 4.8 && roll < 0.56) {
    if (st.weapon === "sword") {
      doSwordCombo(survivor, target);
      st.nextMove = tick + 34;
    } else {
      doAxeCrit(survivor, target);
      st.nextMove = tick + 48;
    }
  } else if (roll < 0.74) {
    doSplashPotion(survivor, target);
    st.nextMove = tick + 65;
  } else if (roll < 0.88) {
    doCobwebTrap(survivor, target);
    st.nextMove = tick + 90;
  } else {
    doLavaDrop(survivor, target);
    st.nextMove = tick + 100;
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
      if (world.getDynamicProperty("meridian:survivor_waiting") === true && attacker?.typeId === "minecraft:player") {
        world.setDynamicProperty("meridian:survivor_waiting", false);
        setMode(hurt, "meridian:set_combat");
        try {
          attacker.sendMessage(`${CENSORED_NAME}§r: §c"So you chose violence... raise your guard!"`);
        } catch (e) {}
      }

      // Immune while surrendered/yielding (only talk to him!)
      if (st.yielding) {
        event.cancel = true;
        return;
      }

      const health = hurt.getComponent(EntityComponentTypes.Health);
      const curHp = health ? health.currentValue : 100;
      const maxHp = health ? health.effectiveMax : 100;
      let dmg = Math.max(1, Math.min(MAX_SURVIVOR_HIT, Math.round(event.damage)));

      // Shield seal absorbs 85% of incoming melee hits & kicks attacker back!
      if (st.parryUntil > tick && event.damageSource.cause === EntityDamageCause.entityAttack) {
        event.cancel = true;
        const reduced = Math.max(1, Math.round(dmg * 0.15));
        system.run(() => {
          if (!hurt.isValid) return;
          try {
            hurt.dimension.playSound("item.shield.block", hurt.location, { volume: 1.4, pitch: 0.95 });
            if (attacker && attacker.isValid) {
              const dx = attacker.location.x - hurt.location.x;
              const dz = attacker.location.z - hurt.location.z;
              const n = Math.hypot(dx, dz) || 1;
              attacker.applyKnockback({ x: dx / n, z: dz / n }, 0.7);
              if (attacker.typeId === "minecraft:player") {
                attacker.onScreenDisplay.setActionBar("§e[SEALED] §6Shield absorbs 85% damage!");
              }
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
      const projected = curHp - dmg;
      if (projected <= maxHp * YIELD_HP_RATIO) {
        const lives = getLives(hurt);
        if (lives > 0 && projected <= 0) {
          event.cancel = true;
          hurt.setDynamicProperty(LIVES_PROP, lives - 1);
          system.run(() => {
            if (hurt.isValid) popTotem(hurt, lives - 1);
          });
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

      // Enforce per-hit cap & pearl dodge every 3 direct hits!
      event.cancel = true;
      st.hitsTaken += 1;
      const shouldDodge = st.hitsTaken % DODGE_EVERY_HITS === 0;
      system.run(() => {
        if (!hurt.isValid) return;
        try {
          parryReentry = true;
          hurt.applyDamage(dmg, { cause: EntityDamageCause.magic });
          if (shouldDodge && attacker?.isValid && attacker.typeId === "minecraft:player") {
            doPearlFlank(hurt, attacker);
          }
        } catch (e) {} finally {
          parryReentry = false;
        }
      });
    });

    world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
      if (event.target.typeId !== SURVIVOR_ID) return;
      const st = getState(event.target);
      const waiting = world.getDynamicProperty("meridian:survivor_waiting") === true;
      if (!st.yielding && !waiting) return;
      event.cancel = true;
      const player = event.player;
      const survivor = event.target;
      system.run(() => (waiting ? openPreFightMenu(player, survivor) : openSurrenderMenu(player, survivor)));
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
          if (event.entity.isValid) ensureSurvivorLoadout(event.entity);
        });
      }
    });

    system.runInterval(tickLoop, TICK_INTERVAL);
  });
}
