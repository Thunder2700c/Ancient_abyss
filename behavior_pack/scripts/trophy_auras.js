// behavior_pack/scripts/trophy_auras.js
// v2.5.0 — Placed Boss Trophy Auras (cached registry, 28 KB cap, unloaded-chunk safe).
//
// - meridian:broken_aegis_block  (Broken Aegis Trophy) : 24m Guardian's Resolve (Resistance I)
// - meridian:herobrine_trophy    (Crown of the Null)   : 32m Conqueror's Boon (Haste I + Night Vision)

import { world, system } from "@minecraft/server";

const AEGIS_ID = "meridian:broken_aegis_block";
const CROWN_ID = "meridian:herobrine_trophy";
const REGISTRY_PROP = "meridian:registered_trophies_v1";

const AEGIS_RADIUS = 24;
const CROWN_RADIUS = 32;
const SCAN_INTERVAL_TICKS = 40;

const TROPHY_IDS = new Set([AEGIS_ID, CROWN_ID]);

let trophyCache = null;
const activeAegis = new Set();
const activeCrown = new Set();

function readTrophies() {
  if (trophyCache !== null) return trophyCache;
  trophyCache = [];
  try {
    const raw = world.getDynamicProperty(REGISTRY_PROP);
    if (typeof raw !== "string" || raw.length === 0) return trophyCache;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      trophyCache = parsed.filter((t) =>
        t &&
        TROPHY_IDS.has(t.id) &&
        typeof t.dimensionId === "string" &&
        Number.isFinite(t.x) &&
        Number.isFinite(t.y) &&
        Number.isFinite(t.z)
      );
    }
  } catch (error) {
    console.warn("[meridian] Trophy aura registry was unreadable: " + error);
  }
  return trophyCache;
}

function saveTrophies(list) {
  trophyCache = list;
  try {
    const raw = JSON.stringify(list);
    if (raw.length <= 28000) {
      world.setDynamicProperty(REGISTRY_PROP, raw);
    }
  } catch (e) {}
}

function sameEntry(a, b) {
  return a.dimensionId === b.dimensionId && a.x === b.x && a.y === b.y && a.z === b.z;
}

function registerTrophy(id, dimensionId, location) {
  const entry = {
    id,
    dimensionId,
    x: Math.floor(location.x),
    y: Math.floor(location.y),
    z: Math.floor(location.z),
  };
  const list = readTrophies();
  const idx = list.findIndex((t) => sameEntry(t, entry));
  if (idx >= 0) {
    if (list[idx].id !== id) {
      list[idx] = entry;
      saveTrophies(list);
    }
    return;
  }
  list.push(entry);
  saveTrophies(list);
}

function unregisterTrophy(dimensionId, location) {
  const entry = {
    dimensionId,
    x: Math.floor(location.x),
    y: Math.floor(location.y),
    z: Math.floor(location.z),
  };
  const list = readTrophies();
  const next = list.filter((t) => !sameEntry(t, entry));
  if (next.length !== list.length) saveTrophies(next);
}

function pulseAuras() {
  const list = readTrophies();
  if (list.length === 0) {
    activeAegis.clear();
    activeCrown.clear();
    return;
  }

  const nextAegis = new Set();
  const nextCrown = new Set();
  const keep = [];
  let changed = false;

  for (const t of list) {
    try {
      const dim = world.getDimension(t.dimensionId);
      const b = dim.getBlock({ x: t.x, y: t.y, z: t.z });
      if (!b) {
        // Chunk not currently loaded — preserve entry safely!
        keep.push(t);
        continue;
      }
      if (b.typeId !== t.id) {
        changed = true;
        continue;
      }
      keep.push(t);

      const center = { x: t.x + 0.5, y: t.y + 0.85, z: t.z + 0.5 };
      const radius = t.id === CROWN_ID ? CROWN_RADIUS : AEGIS_RADIUS;
      const players = dim.getPlayers({ location: center, maxDistance: radius });
      if (players.length > 0) {
        try {
          dim.spawnParticle(
            t.id === CROWN_ID ? "meridian:marine_snow" : "minecraft:totem_particle",
            { x: center.x, y: center.y + 0.55, z: center.z }
          );
        } catch (e) {}
      }

      for (const p of players) {
        if (!p?.isValid) continue;
        try {
          if (t.id === AEGIS_ID) {
            p.addEffect("resistance", 120, { amplifier: 0, showParticles: false });
            nextAegis.add(p.id);
            if (!activeAegis.has(p.id)) {
              p.onScreenDisplay.setActionBar("§7✦ §fGuardian's Resolve §8(Broken Aegis · Resistance I)");
            }
          } else {
            p.addEffect("haste", 120, { amplifier: 0, showParticles: false });
            // >= 260 ticks avoids Bedrock's low-duration Night Vision flicker strobe!
            p.addEffect("night_vision", 260, { amplifier: 0, showParticles: false });
            nextCrown.add(p.id);
            if (!activeCrown.has(p.id)) {
              p.onScreenDisplay.setActionBar("§6✦ §eConqueror's Boon §8(Crown of the Null · Haste I + Night Vision)");
            }
          }
        } catch (e) {}
      }
    } catch (e) {
      keep.push(t);
    }
  }

  activeAegis.clear();
  for (const id of nextAegis) activeAegis.add(id);
  activeCrown.clear();
  for (const id of nextCrown) activeCrown.add(id);

  if (changed) saveTrophies(keep);
}

export function initTrophyAuras() {
  world.afterEvents.worldLoad.subscribe(() => {
    readTrophies();

    world.afterEvents.playerPlaceBlock.subscribe((event) => {
      const id = event.block.typeId;
      if (!TROPHY_IDS.has(id)) return;
      const dimId = event.block.dimension?.id ?? event.dimension?.id;
      if (dimId) registerTrophy(id, dimId, event.block.location);
    });

    world.beforeEvents.playerBreakBlock.subscribe((event) => {
      if (!TROPHY_IDS.has(event.block.typeId)) return;
      const dimId = event.block.dimension?.id ?? event.dimension?.id;
      const loc = { x: event.block.location.x, y: event.block.location.y, z: event.block.location.z };
      if (dimId) system.run(() => unregisterTrophy(dimId, loc));
    });

    world.afterEvents.playerLeave.subscribe((event) => {
      activeAegis.delete(event.playerId);
      activeCrown.delete(event.playerId);
    });

    system.runInterval(pulseAuras, SCAN_INTERVAL_TICKS);
  });
}
