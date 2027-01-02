// behavior_pack/scripts/story_director.js
// Quiet, cinematic narrative director for The Ancient Abyss v3.0.0.
//
// Presentation rules:
// - No "ACT / PART" banners, no paragraph dumps, no bracketed [Story] chat prefixes.
// - Location arrivals and major milestones use a clean title card (title + subtitle).
// - Material discoveries use at most one short chat line so the HUD stays quiet.
// - All milestones stay per-player and once-only via the meridian:story_flags_v1 property.

import {
  world,
  system,
  EntityComponentTypes,
  CommandPermissionLevel,
  CustomCommandStatus,
} from "@minecraft/server";
import { ABYSS_ID } from "./dimension.js";
import { getCoreLandmarks } from "./structures/abyss_structures.js";

const STORY_PROP = "meridian:story_flags_v1";
const SCAN_TICKS = 40;

// Each beat shows an optional title card and one concise hint line.
const MATERIAL_BEATS = [
  {
    id: "mat_dragon_egg",
    item: "minecraft:dragon_egg",
    title: "THE CONDUIT",
    subtitle: "The Dragon Egg answers.",
    sound: "block.amethyst_block.chime",
    pitch: 0.7,
    hint: "§7The §5Dragon Egg§7 is the key to the Spiral Abyss Ring. The ritual never consumes it.",
  },
  {
    id: "mat_null_core_1",
    item: "meridian:null_core",
    minCount: 1,
    sound: "block.amethyst_block.chime",
    pitch: 1.1,
    hint: "§7A §bNull Core§7 recovered. Four of them open the way.",
  },
  {
    id: "mat_null_core_4",
    item: "meridian:null_core",
    minCount: 4,
    title: "THE KEY COMPLETE",
    subtitle: "Four Null Cores, one sealed door.",
    sound: "mob.warden.heartbeat",
    pitch: 0.85,
    hint: "§7Build the §fSpiral Abyss Ring§7 (§f/meridian:guide§7) and set the §5Dragon Egg§7 upon it once. Later rings will not need it.",
  },
  {
    id: "mat_echo_shard",
    item: "minecraft:echo_shard",
    minCount: 1,
    sound: "block.amethyst_block.chime",
    pitch: 0.9,
    hint: "§7§bEcho Shards§7 fuel Resonance Cocoons, heal Resonant Wardens, and earn an Echo Dweller's trust.",
  },
  {
    id: "mat_raw_silt",
    item: "meridian:raw_abyssal_silt",
    minCount: 1,
    sound: "block.amethyst_block.chime",
    pitch: 0.65,
    hint: "§7Smelt §fRaw Abyssal Silt§7 in a §eBlast Furnace§7 to refine §fAbyssal Slag§7.",
  },
  {
    id: "mat_slag",
    item: "meridian:abyssal_slag",
    minCount: 1,
    sound: "block.amethyst_block.chime",
    pitch: 0.8,
    hint: "§7Forge §fAbyssalite§7: one Abyssal Slag, two Gold Ingots, two Crying Obsidian.",
  },
  {
    id: "mat_ingot",
    item: "meridian:abyssalite_ingot",
    minCount: 1,
    title: "ABYSSALITE",
    subtitle: "The void remembers your steel.",
    sound: "random.anvil_use",
    pitch: 0.8,
    hint: "§7Upgrade Netherite gear with an §dAbyss Upgrade Template§7. Abyssalite pierces Herobrine's Glitch Barrier.",
  },
  {
    id: "mat_template",
    item: "meridian:abyss_upgrade_smithing_template",
    minCount: 1,
    sound: "block.amethyst_block.chime",
    pitch: 1.3,
    hint: "§7Smith the §dTemplate§7 with a Netherite piece and an §bAbyssalite Ingot§7 at a Smithing Table.",
  },
  {
    id: "mat_tectonic_pearl",
    item: "meridian:tectonic_pearl",
    minCount: 1,
    title: "TECTONIC SIGIL",
    subtitle: "First seal claimed.",
    sound: "block.amethyst_block.chime",
    pitch: 0.75,
    hint: "§7Primal Pearl — tap to pulse the Tectonic Citadel. Three Sigil Pearls forge a §dConvergence Pearl§7.",
  },
  {
    id: "mat_frost_pearl",
    item: "meridian:frost_pearl",
    minCount: 1,
    title: "CRYO SIGIL",
    subtitle: "Second seal claimed.",
    sound: "block.amethyst_block.chime",
    pitch: 1.25,
    hint: "§7Cryo Pearl — one of three keys to the §dConvergence Pearl§7.",
  },
  {
    id: "mat_void_pearl",
    item: "meridian:void_pearl",
    minCount: 1,
    title: "VOID SIGIL",
    subtitle: "Third seal claimed.",
    sound: "block.amethyst_block.chime",
    pitch: 0.95,
    hint: "§7Void Pearl — combine all three Sigil Pearls to forge the §dConvergence Pearl§7.",
  },
  {
    id: "mat_convergence_pearl",
    item: "meridian:convergence_pearl",
    minCount: 1,
    title: "CONVERGENCE",
    subtitle: "The Threshold answers.",
    sound: "mob.warden.heartbeat",
    pitch: 0.8,
    hint: "§7Tap to travel to the Iron Threshold. The Return Seal lets you step out and re-arm between waves.",
  },
  {
    id: "mat_sigil",
    item: "meridian:inverted_recall_sigil",
    minCount: 1,
    title: "INVERTED RECALL",
    subtitle: "The void remembers a door.",
    sound: "mob.endermen.portal",
    pitch: 0.6,
    hint: "§7Use to warp to the nearest Rift Arcanist threshold.",
  },
  {
    id: "mat_heart",
    item: "meridian:heart_of_herobrine",
    minCount: 1,
    title: "THE HEART OF HEROBRINE",
    subtitle: "It refuses to stay dead.",
    sound: "mob.warden.heartbeat",
    pitch: 0.5,
    hint: "§7Reinforced Deepslate now yields to an Abyssalite pickaxe. The Hollow Receptacle waits above the Throne.",
  },
];

function getFlags(player) {
  const raw = player.getDynamicProperty(STORY_PROP);
  if (typeof raw !== "string") return new Set();
  try {
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (e) {
    return new Set();
  }
}

function saveFlags(player, flags) {
  try {
    const raw = JSON.stringify(Array.from(flags));
    if (raw.length <= 28000) player.setDynamicProperty(STORY_PROP, raw);
  } catch (e) {}
}

function hasFlag(player, flag) {
  return getFlags(player).has(flag);
}

function markFlag(player, flag) {
  const flags = getFlags(player);
  if (flags.has(flag)) return false;
  flags.add(flag);
  saveFlags(player, flags);
  return true;
}

function showTitle(player, title, subtitle, { fadeIn = 14, stay = 64, fadeOut = 22 } = {}) {
  if (!title) return;
  try {
    if (!player?.isValid) return;
    player.onScreenDisplay.setTitle(title, {
      subtitle: subtitle ?? "",
      fadeInDuration: fadeIn,
      stayDuration: stay,
      fadeOutDuration: fadeOut,
    });
  } catch (e) {}
}

function playBeat(player, beat) {
  try {
    if (!player?.isValid) return;
    if (beat.sound) player.playSound(beat.sound, { volume: 0.9, pitch: beat.pitch ?? 1.0 });
    if (beat.title) showTitle(player, "§b§l" + beat.title, beat.subtitle ? "§7" + beat.subtitle : "", { stay: 60 });
    if (beat.hint) player.sendMessage(beat.hint);
  } catch (e) {}
}

function triggerColdOpen(player, force = false) {
  if (!force && !markFlag(player, "intro_spawn")) return;
  if (force) markFlag(player, "intro_spawn");
  try {
    if (!player?.isValid) return;
    player.playSound("ambient.cave", { volume: 0.8, pitch: 0.65 });
    showTitle(player, "§3§lTHE ANCIENT ABYSS", "§7Beneath the world, silence remembers.", { stay: 85 });
    player.sendMessage("§7Slay the Dragon. Claim its Egg. Gather four Null Cores from the End Ships.");
  } catch (e) {}
}

function countInventory(player) {
  const counts = new Map();
  try {
    const container = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if (!container) return counts;
    for (let i = 0; i < container.size; i++) {
      const item = container.getItem(i);
      if (!item) continue;
      counts.set(item.typeId, (counts.get(item.typeId) ?? 0) + item.amount);
    }
  } catch (e) {}
  return counts;
}

const LANDMARK_CARDS = {
  village: {
    title: "ECHO SANCTUARY",
    subtitle: "Speak softly. They listen in chimes.",
    sound: "block.amethyst_block.chime",
    pitch: 1.0,
    hint: "§7Offer Amethyst, Echo Shards, or Wool at the Harmonic Pylon to earn an Echo Dweller's trust.",
  },
  earth: {
    title: "TECTONIC CRAG",
    subtitle: "Citadel of Earth",
    sound: "mob.ravager.roar",
    pitch: 0.7,
    hint: "§7Break the Tectonic Weft Mage and the Colossus Warden. Claim the first Sigil Pearl.",
  },
  cryo: {
    title: "GLACIAL TRENCH",
    subtitle: "Citadel of Frost",
    sound: "mob.warden.sonic_boom",
    pitch: 1.5,
    hint: "§7Break the Frost Siphon Mage and the Frostbitten Warden. Claim the second Sigil Pearl.",
  },
  void: {
    title: "SINGULARITY SPIRE",
    subtitle: "Citadel of Void",
    sound: "mob.endermen.stare",
    pitch: 0.55,
    hint: "§7Silence the Rift Arcanist and the Singularity Warden. Claim the third Sigil Pearl.",
  },
  herobrine: {
    title: "THE SOVEREIGN SANCTUM",
    subtitle: "\"He conquered the Abyss to keep the surface safe.\"",
    sound: "ambient.cave",
    pitch: 0.25,
    hint: "§7Walk softly. With Abyssalite in hand, the Glitch Barrier will break.",
    stay: 84,
  },
};

function scanStoryProgress() {
  let coreLandmarks = [];
  try {
    coreLandmarks = getCoreLandmarks();
  } catch (e) {}

  for (const player of world.getAllPlayers()) {
    try {
      if (!player.isValid) continue;

      // Mark intro as read silently; /meridian:story_replay is available for a refresher.
      if (!hasFlag(player, "intro_spawn")) markFlag(player, "intro_spawn");

      // Material milestones
      const counts = countInventory(player);
      for (const beat of MATERIAL_BEATS) {
        if (hasFlag(player, beat.id)) continue;
        const need = beat.minCount ?? 1;
        if ((counts.get(beat.item) ?? 0) >= need) {
          markFlag(player, beat.id);
          playBeat(player, beat);
        }
      }

      // Landmark discovery cards inside the Abyss
      if (player.dimension.id === ABYSS_ID) {
        const px = player.location.x;
        const pz = player.location.z;
        for (const lm of coreLandmarks) {
          const flag = "seen_" + lm.id;
          if (hasFlag(player, flag)) continue;
          if (Math.hypot(lm.x - px, lm.z - pz) > 48) continue;
          markFlag(player, flag);
          const card = LANDMARK_CARDS[lm.kind];
          if (!card) continue;
          playBeat(player, { ...card, subtitle: card.subtitle });
        }
      }
    } catch (e) {}
  }
}

export function registerStoryCommands(customCommandRegistry) {
  customCommandRegistry.registerCommand(
    {
      name: "meridian:story_replay",
      description: "Replay the Ancient Abyss intro card and list unlocked story chapters.",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
    },
    (origin) => {
      const p = origin.sourceEntity;
      if (p?.typeId === "minecraft:player") {
        system.run(() => {
          triggerColdOpen(p, true);
          const count = getFlags(p).size;
          p.sendMessage(`§7Memories recovered: §b${count}§7.`);
        });
      }
      return { status: CustomCommandStatus.Success, message: "Replaying story intro..." };
    }
  );
}

export function initStoryDirector() {
  world.afterEvents.worldLoad.subscribe(() => {
    // Silently mark the intro as seen on first join.
    world.afterEvents.playerSpawn.subscribe((event) => {
      if (!event.initialSpawn) return;
      const p = event.player;
      system.runTimeout(() => {
        if (p.isValid) markFlag(p, "intro_spawn");
      }, 40);
    });

    // Dimension entry title cards (the Abyss arrival is presented by transit.js / cutscenes.js).
    world.afterEvents.playerDimensionChange.subscribe((event) => {
      const p = event.player;
      const to = event.toDimension.id;
      if (to === "minecraft:the_end" && markFlag(p, "dim_end")) {
        system.runTimeout(() => {
          if (!p.isValid) return;
          try {
            p.playSound("mob.enderdragon.growl", { volume: 0.7, pitch: 0.75 });
          } catch (e) {}
          showTitle(p, "§5§lTHE END", "§7Slay the Dragon. Claim her Egg.", { stay: 70 });
          p.sendMessage("§7Then raid the End Ships for §b4 Null Cores§7.");
        }, 30);
      }
    });

    // Ender Dragon defeat milestone
    world.afterEvents.entityDie.subscribe((event) => {
      if (event.deadEntity?.typeId !== "minecraft:ender_dragon") return;
      const dim = event.deadEntity.dimension;
      for (const p of dim.getPlayers()) {
        if (!markFlag(p, "dragon_slain")) continue;
        system.runTimeout(() => {
          if (!p.isValid) return;
          playBeat(p, {
            title: "THE DRAGON FALLS",
            subtitle: "Do not leave without the Egg.",
            sound: "mob.warden.heartbeat",
            pitch: 0.8,
            hint: "§7Take the §5Dragon Egg§7, then claim §b4 Null Cores§7 from the End Ships.",
          });
        }, 40);
      }
    });

    system.runInterval(scanStoryProgress, SCAN_TICKS);
  });
}
