// behavior_pack/scripts/abyssal_anchor.js
// v2.5.0 — Soul-Tether Abyssal Anchor:
// - Sneak + Use: binds exact Overworld or Ancient Abyss coordinates to this player.
// - Tap Use: channels for 1.5s (30 ticks), then recalls the player back to the bound spot.
// - 60s recall cooldown; blocked inside The Sovereign Sanctum and during Herobrine combat.
// - Works on PC right-click, block interact, and Android "Place" button with debounce.

import { world, system } from "@minecraft/server";
import { SOVEREIGN_ID, isInSovereignRealm } from "./sovereign_realm.js";
import { ABYSS_ID } from "./dimension.js";
import { isPlayerInHerobrineCombat } from "./herobrine.js";
import { ensureTerrainAround } from "./strata.js";

const ANCHOR_ID = "meridian:abyssal_anchor";
const POS_PROP = "meridian:abyssal_anchor_pos";
const COOLDOWN_PROP = "meridian:abyssal_anchor_cd_until";

const CHANNEL_TICKS = 30; // 1.5s
const COOLDOWN_MS = 60 * 1000;
const MAX_CHANNEL_DRIFT = 3.5;
const ALLOWED_DIMENSIONS = new Set(["minecraft:overworld", "minecraft:nether", "minecraft:the_end", ABYSS_ID]);

const useDebounce = new Map();
const channeling = new Map();

function shouldDebounce(playerId, ms = 500) {
  const now = Date.now();
  if ((useDebounce.get(playerId) ?? 0) > now) return true;
  useDebounce.set(playerId, now + ms);
  return false;
}

function readAnchor(player) {
  try {
    const raw = player.getDynamicProperty(POS_PROP);
    if (typeof raw !== "string") return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.d === "string" &&
      ALLOWED_DIMENSIONS.has(parsed.d) &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y) &&
      Number.isFinite(parsed.z)
    ) {
      return parsed;
    }
  } catch (e) {}
  return null;
}

function formatDimName(dimId) {
  if (dimId === ABYSS_ID) return "Ancient Abyss";
  if (dimId === "minecraft:overworld") return "Overworld";
  if (dimId === "minecraft:nether") return "Nether";
  if (dimId === "minecraft:the_end") return "The End";
  return dimId;
}

function bindAnchor(player) {
  if (isInSovereignRealm(player)) {
    player.onScreenDisplay.setActionBar("§c✦ Cannot bind Soul-Tether inside The Sovereign Sanctum.");
    try { player.playSound("note.bass", { volume: 0.7, pitch: 0.6 }); } catch (e) {}
    return;
  }
  if (!ALLOWED_DIMENSIONS.has(player.dimension.id)) return;
  const loc = player.location;
  const data = {
    d: player.dimension.id,
    x: Math.round(loc.x * 10) / 10,
    y: Math.round(loc.y * 10) / 10,
    z: Math.round(loc.z * 10) / 10,
  };
  try {
    player.setDynamicProperty(POS_PROP, JSON.stringify(data));
    player.onScreenDisplay.setActionBar(
      `§b✦ Tether bound: §f${formatDimName(data.d)} §7(${Math.floor(data.x)}, ${Math.floor(data.y)}, ${Math.floor(data.z)})`
    );
    player.playSound("block.respawn_anchor.charge", { volume: 0.85, pitch: 1.15 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      player.dimension.spawnParticle("meridian:marine_snow", {
        x: loc.x + Math.cos(a) * 1.1,
        y: loc.y + 0.9,
        z: loc.z + Math.sin(a) * 1.1,
      });
    }
  } catch (e) {}
}

function cancelChannel(playerId, msg, player) {
  const active = channeling.get(playerId);
  if (!active) return;
  system.clearRun(active.intervalId);
  channeling.delete(playerId);
  if (msg && player?.isValid) {
    player.onScreenDisplay.setActionBar(msg);
    try { player.playSound("note.bass", { volume: 0.6, pitch: 0.7 }); } catch (e) {}
  }
}

function startRecall(player) {
  if (channeling.has(player.id)) return;
  if (isInSovereignRealm(player)) {
    player.onScreenDisplay.setActionBar("§c✦ The Sovereign Sanctum severs your Soul-Tether.");
    try { player.playSound("note.bass", { volume: 0.7, pitch: 0.55 }); } catch (e) {}
    return;
  }
  if (isPlayerInHerobrineCombat(player)) {
    player.onScreenDisplay.setActionBar("§c✦ You cannot recall while fighting Herobrine!");
    return;
  }
  const anchor = readAnchor(player);
  if (!anchor) {
    player.onScreenDisplay.setActionBar("§7✦ Unbound. §bSneak + Use §7to bind your current location.");
    try { player.playSound("block.amethyst_block.chime", { volume: 0.6, pitch: 0.7 }); } catch (e) {}
    return;
  }
  const now = Date.now();
  const readyAt = Number(player.getDynamicProperty(COOLDOWN_PROP) ?? 0);
  if (readyAt > now) {
    const secs = Math.ceil((readyAt - now) / 1000);
    player.onScreenDisplay.setActionBar(`§7✦ Abyssal Anchor recharging... §b${secs}s`);
    try { player.playSound("note.bass", { volume: 0.55, pitch: 0.9 }); } catch (e) {}
    return;
  }

  const startPos = { x: player.location.x, y: player.location.y, z: player.location.z };
  const startDim = player.dimension.id;
  let elapsed = 0;

  player.onScreenDisplay.setActionBar("§b✦ Channeling Soul-Tether... §7(Hold still)");
  try { player.playSound("block.amethyst_block.chime", { volume: 0.85, pitch: 0.9 }); } catch (e) {}

  const intervalId = system.runInterval(() => {
    if (!player?.isValid) {
      cancelChannel(player.id);
      return;
    }
    if (player.dimension.id !== startDim || isInSovereignRealm(player)) {
      cancelChannel(player.id, "§c✦ Recall interrupted.", player);
      return;
    }
    if (isPlayerInHerobrineCombat(player)) {
      cancelChannel(player.id, "§c✦ Recall disrupted by Herobrine!", player);
      return;
    }
    const loc = player.location;
    if (Math.hypot(loc.x - startPos.x, loc.y - startPos.y, loc.z - startPos.z) > MAX_CHANNEL_DRIFT) {
      cancelChannel(player.id, "§7✦ Recall canceled — you moved too far.", player);
      return;
    }

    elapsed += 5;
    try {
      const ratio = elapsed / CHANNEL_TICKS;
      const angle = ratio * Math.PI * 4;
      player.dimension.spawnParticle("minecraft:portal", {
        x: loc.x + Math.cos(angle) * 0.9,
        y: loc.y + 0.4 + ratio * 1.4,
        z: loc.z + Math.sin(angle) * 0.9,
      });
    } catch (e) {}

    if (elapsed < CHANNEL_TICKS) return;

    cancelChannel(player.id);
    let targetDim;
    try { targetDim = world.getDimension(anchor.d); } catch (e) {}
    if (!targetDim || anchor.d === SOVEREIGN_ID) {
      player.onScreenDisplay.setActionBar("§c✦ Bound destination is unreachable.");
      return;
    }
    try {
      player.setDynamicProperty(COOLDOWN_PROP, Date.now() + COOLDOWN_MS);
      player.addEffect("resistance", 80, { amplifier: 4, showParticles: false });
      player.clearVelocity();
      player.teleport({ x: anchor.x, y: anchor.y + 0.15, z: anchor.z }, { dimension: targetDim });
      player.playSound("mob.endermen.portal", { volume: 0.9, pitch: 1.0 });
      player.playSound("block.amethyst_block.chime", { volume: 0.9, pitch: 1.4 });
      player.onScreenDisplay.setActionBar(`§b✦ Recalled to ${formatDimName(anchor.d)} §8(60s cooldown)`);
      if (anchor.d === ABYSS_ID) {
        void ensureTerrainAround(targetDim, anchor.x, anchor.z, 1).catch(() => {});
      }
    } catch (e) {
      player.onScreenDisplay.setActionBar("§c✦ Recall failed — try again in a moment.");
    }
  }, 5);

  channeling.set(player.id, { intervalId });
}

function handleAnchorUse(player) {
  if (!player?.isValid) return;
  if (shouldDebounce(player.id)) return;
  if (player.isSneaking) {
    bindAnchor(player);
  } else {
    startRecall(player);
  }
}

export function initAbyssalAnchor() {
  world.afterEvents.worldLoad.subscribe(() => {
    world.beforeEvents.itemUse.subscribe((event) => {
      if (event.itemStack?.typeId !== ANCHOR_ID) return;
      event.cancel = true;
      const player = event.source;
      system.run(() => handleAnchorUse(player));
    });

    // Support Android "Place" / block right-click input identically to Convergence Pearl.
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      if (!event.isFirstEvent) return;
      if (event.itemStack?.typeId !== ANCHOR_ID) return;
      event.cancel = true;
      const player = event.player;
      system.run(() => handleAnchorUse(player));
    });

    world.afterEvents.playerLeave.subscribe((event) => {
      useDebounce.delete(event.playerId);
      cancelChannel(event.playerId);
    });
  });
}
