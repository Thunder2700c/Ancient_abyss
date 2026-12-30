// behavior_pack/scripts/story_director.js
// Cinematic Movie-Addon Narrative Director for The Ancient Abyss.
//
// Triggers per-player, once-only story title cards, timed multi-beat narrator lines,
// atmospheric audio cues, and material/boss discovery guidance — persisted via player
// dynamic property "meridian:story_flags" so reloads never replay already-seen scenes.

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

const MATERIAL_BEATS = [
  {
    id: "mat_dragon_egg",
    item: "minecraft:dragon_egg",
    title: "§5§lCONDUIT CLAIMED",
    subtitle: "§7The Dragon Egg is the key.",
    sound: "block.amethyst_block.chime",
    pitch: 0.7,
    lines: [
      [0, "§5[Story]§r §7The §5Dragon Egg§7 hums coldly in your pack. Keep it safe — the ritual §fnever consumes it§7."],
      [60, "§5[Story]§r §7Now find §b4 Null Cores§7 hidden behind the Elytra frames in End Ships."],
    ],
  },
  {
    id: "mat_null_core_1",
    item: "meridian:null_core",
    minCount: 1,
    title: null,
    sound: "block.amethyst_block.chime",
    pitch: 1.1,
    lines: [
      [0, "§b[Artifact Found]§r §7You recovered a §bNull Core§7! Gather §f4 total§7 from End Ship treasure rooms."],
    ],
  },
  {
    id: "mat_null_core_4",
    item: "meridian:null_core",
    minCount: 4,
    title: "§b§lKEYS ASSEMBLED",
    subtitle: "§7Build the Spiral Ring.",
    sound: "mob.warden.heartbeat",
    pitch: 0.85,
    lines: [
      [0, "§b[Story]§r §7All §f4 Null Cores§7 pulse in unison."],
      [60, "§b[Story]§r §7Build the §f7×7 Octagonal Spiral Abyss Ring§7 of Crying Obsidian + Chiseled Deepslate + §bSculk Altar§7 (2 left & right), slot §f4 Null Cores§7 on pedestals, and set the §5Dragon Egg§7 once! (§f/meridian:guide§7)"],
      [130, "§8(Once attuned, future Spiral Rings ignite WITHOUT the Dragon Egg!)"],
    ],
  },
  {
    id: "mat_echo_shard",
    item: "minecraft:echo_shard",
    minCount: 1,
    title: null,
    sound: "block.amethyst_block.chime",
    pitch: 0.9,
    lines: [
      [0, "§3[Resonance]§r §7§bEcho Shards§7 fuel Resonance Cocoons, heal Resonant Wardens, earn Echo Dweller trust, and craft Void Lanterns."],
    ],
  },
  {
    id: "mat_raw_silt",
    item: "meridian:raw_abyssal_silt",
    minCount: 1,
    title: null,
    sound: "block.amethyst_block.chime",
    pitch: 0.65,
    lines: [
      [0, "§8[Material]§r §7Smelt §fRaw Abyssal Silt§7 inside a §eBlast Furnace§7 to refine §fAbyssal Slag§7."],
    ],
  },
  {
    id: "mat_slag",
    item: "meridian:abyssal_slag",
    minCount: 1,
    title: null,
    sound: "block.amethyst_block.chime",
    pitch: 0.8,
    lines: [
      [0, "§8[Alloy Recipe]§r §7Craft §f1 Abyssal Slag + 2 Gold Ingots + 2 Crying Obsidian§7 → §b1 Abyssalite Ingot§7."],
    ],
  },
  {
    id: "mat_ingot",
    item: "meridian:abyssalite_ingot",
    minCount: 1,
    title: "§b§lABYSSALITE FORGED",
    subtitle: "§7The void remembers your steel.",
    sound: "random.anvil_use",
    pitch: 0.8,
    lines: [
      [0, "§b[Post-Netherite Tier]§r §7Upgrade Netherite gear at a §fSmithing Table§7 with an §dAbyss Upgrade Template§7."],
      [65, "§b[Lore]§r §7Full Abyssalite armor activates the §3Void Tether§7 below Y=-70 — and Abyssalite weapons pierce §4Herobrine's Glitch Barrier§7."],
    ],
  },
  {
    id: "mat_template",
    item: "meridian:abyss_upgrade_smithing_template",
    minCount: 1,
    title: null,
    sound: "block.amethyst_block.chime",
    pitch: 1.3,
    lines: [
      [0, "§d[Template]§r §7Combine this with a §fNetherite piece§7 and an §bAbyssalite Ingot§7 at a Smithing Table."],
    ],
  },
  {
    id: "mat_tectonic_pearl",
    item: "meridian:tectonic_pearl",
    minCount: 1,
    title: "§6§lSIGIL PEARL I",
    subtitle: "§7Tectonic seal claimed.",
    sound: "block.amethyst_block.chime",
    pitch: 0.75,
    lines: [
      [0, "§6[Quest]§r §7You claimed the §6Tectonic Sigil Pearl§7! Tap it anytime for a Citadel pulse, or combine all 3 Pearls to craft a §dConvergence Pearl§7."],
    ],
  },
  {
    id: "mat_frost_pearl",
    item: "meridian:frost_pearl",
    minCount: 1,
    title: "§b§lSIGIL PEARL II",
    subtitle: "§7Cryo seal claimed.",
    sound: "block.amethyst_block.chime",
    pitch: 1.25,
    lines: [
      [0, "§b[Quest]§r §7You claimed the §bCryo Sigil Pearl§7! Combine Tectonic, Cryo & Void Pearls into a reusable §dConvergence Pearl§7."],
    ],
  },
  {
    id: "mat_void_pearl",
    item: "meridian:void_pearl",
    minCount: 1,
    title: "§5§lSIGIL PEARL III",
    subtitle: "§7Void seal claimed.",
    sound: "block.amethyst_block.chime",
    pitch: 0.95,
    lines: [
      [0, "§5[Quest]§r §7You claimed the §5Void Sigil Pearl§7! Combine all 3 Sigil Pearls at a Crafting Table to forge the §dConvergence Pearl§7."],
    ],
  },
  {
    id: "mat_convergence_pearl",
    item: "meridian:convergence_pearl",
    minCount: 1,
    title: "§d§lCONVERGENCE PEARL",
    subtitle: "§7Reusable multi-wave Threshold key.",
    sound: "mob.warden.heartbeat",
    pitch: 0.8,
    lines: [
      [0, "§d[Raid Key]§r §7Tap your §dConvergence Pearl§7 to warp to §cThe Iron Threshold§7 (saves your return spot!). Use the §bReturn Seal§7 or south-wall §eLodestone Pedestal§7 anytime to re-gear between waves."],
    ],
  },
  {
    id: "mat_sigil",
    item: "meridian:inverted_recall_sigil",
    minCount: 1,
    title: "§5§lRECALL SIGIL",
    subtitle: "§7The void tether binds to you.",
    sound: "mob.endermen.portal",
    pitch: 0.6,
    lines: [
      [0, "§5[Artifact]§r §7Use the §dInverted Recall Sigil§7 to warp toward the nearest loaded Rift Arcanist threshold."],
    ],
  },
  {
    id: "mat_heart",
    item: "meridian:heart_of_herobrine",
    minCount: 1,
    title: "§4§lTHE HEART PULSES",
    subtitle: "§7It refuses to stay dead.",
    sound: "mob.warden.heartbeat",
    pitch: 0.5,
    lines: [
      [0, "§4[Endgame Loop]§r §7You carry §4The Heart of Herobrine§7. Reinforced Deepslate now yields to an Abyssalite Pickaxe."],
      [75, "§4[Warning]§r §7If you insert the Heart into §5The Hollow Receptacle§7 above the Throne, reality snaps shut and He rises again."],
    ],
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

function playStorySequence(player, { title, subtitle, sound, pitch = 1.0, fadeIn = 15, stay = 70, fadeOut = 20, lines = [] }) {
  try {
    if (!player.isValid) return;
    if (sound) {
      player.playSound(sound, { volume: 1.0, pitch });
    }
    if (title) {
      player.onScreenDisplay.setTitle(title, {
        subtitle: subtitle ?? "",
        fadeInDuration: fadeIn,
        stayDuration: stay,
        fadeOutDuration: fadeOut,
      });
    }
    for (const [delayTicks, text] of lines) {
      if (delayTicks <= 0) {
        player.sendMessage(text);
      } else {
        system.runTimeout(() => {
          try {
            if (player.isValid) player.sendMessage(text);
          } catch (e) {}
        }, delayTicks);
      }
    }
  } catch (e) {}
}

function triggerColdOpen(player, force = false) {
  if (!force && !markFlag(player, "intro_spawn")) return;
  if (force) markFlag(player, "intro_spawn");
  playStorySequence(player, {
    title: "§3§lTHE ANCIENT ABYSS",
    subtitle: "§7\"The Dragon Egg was never the end.\"",
    sound: "ambient.cave",
    pitch: 0.65,
    stay: 85,
    lines: [
      [0, "§3§l━━━━━━━━━━ ACT I: THE SEALED CHASM ━━━━━━━━━━"],
      [35, "§7Deep below the bedrock lies a sealed inverted world — no sky, no wind, only cold silence and drowning gloom."],
      [105, "§7Your road begins beyond the §5End Portal§7: slay the §dEnder Dragon§7, claim the §5Dragon Egg§7, and steal §b4 Null Cores§7 from End Ships."],
      [180, "§8\"Beware the quiet survivor guarding the tear... and whatever waits past him.\""],
    ],
  });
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

function scanStoryProgress() {
  let coreLandmarks = [];
  try {
    coreLandmarks = getCoreLandmarks();
  } catch (e) {}

  for (const player of world.getAllPlayers()) {
    try {
      if (!player.isValid) continue;

      // Silently mark intro_spawn seen — cold-open popup removed on world create/join!
      // Players can still run /meridian:story_replay manually or open their craftable Codex.
      if (!hasFlag(player, "intro_spawn")) {
        markFlag(player, "intro_spawn");
      }

      // Material milestones
      const counts = countInventory(player);
      for (const beat of MATERIAL_BEATS) {
        if (hasFlag(player, beat.id)) continue;
        const need = beat.minCount ?? 1;
        if ((counts.get(beat.item) ?? 0) >= need) {
          markFlag(player, beat.id);
          playStorySequence(player, beat);
        }
      }

      // Landmark discovery story cards inside the Abyss
      if (player.dimension.id === ABYSS_ID) {
        const px = player.location.x;
        const pz = player.location.z;
        for (const lm of coreLandmarks) {
          const flag = "seen_" + lm.id;
          if (hasFlag(player, flag)) continue;
          if (Math.hypot(lm.x - px, lm.z - pz) > 48) continue;
          markFlag(player, flag);

          if (lm.kind === "village") {
            playStorySequence(player, {
              title: "§b§lECHO SANCTUARY",
              subtitle: "§7\"Speak softly. They listen in chimes.\"",
              sound: "block.amethyst_block.chime",
              pitch: 1.0,
              lines: [
                [0, "§b[Echo Dwellers]§r §7Donate §dAmethyst§7, §bEcho Shards§7, or §fWool§7 at the Harmonic Pylon to earn trust and unlock barters."],
                [70, "§b[Tip]§r §7Look for the incomplete Sculk plinth — crown it with a §bCalibrated Sculk Sensor§7 and an §bEcho Shard§7 to awaken a §3Resonant Warden§7."],
              ],
            });
          } else if (lm.kind === "earth") {
            playStorySequence(player, {
              title: "§6§lTECTONIC CRAG",
              subtitle: "§7Earth Citadel — First Seal",
              sound: "mob.ravager.roar",
              pitch: 0.7,
              lines: [
                [0, "§6[Citadel I]§r §7The §6Tectonic Weft Mage§7 binds the §6Colossus Warden§7 in obsidian chains. Dodge the falling stalactites and charge!"],
              ],
            });
          } else if (lm.kind === "cryo") {
            playStorySequence(player, {
              title: "§b§lGLACIAL TRENCH",
              subtitle: "§7Cryo Citadel — Second Seal",
              sound: "mob.warden.sonic_boom",
              pitch: 1.5,
              lines: [
                [0, "§b[Citadel II]§r §7The §bFrost Siphon Mage§7 blinds you in snow while the §bFrostbitten Warden§7 fires freezing beams."],
              ],
            });
          } else if (lm.kind === "void") {
            playStorySequence(player, {
              title: "§5§lSINGULARITY SPIRE",
              subtitle: "§7Void Citadel — Third Seal",
              sound: "mob.endermen.stare",
              pitch: 0.55,
              lines: [
                [0, "§5[Citadel III]§r §7Defeat the §5Singularity Warden§7 to seize the §dInverted Recall Sigil§7 and reach the Threshold."],
              ],
            });
          } else if (lm.kind === "herobrine") {
            playStorySequence(player, {
              title: "§6§lTHE SOVEREIGN SANCTUM",
              subtitle: "§8\"He conquered the Abyss to keep the surface safe.\"",
              sound: "ambient.cave",
              pitch: 0.25,
              stay: 90,
              lines: [
                [0, "§6§l━━━━━━━━━━ FINAL ACT: THE SOVEREIGN SANCTUM ━━━━━━━━━━"],
                [45, "§7He conquered the Abyss, sealed its gates from the Overworld & Nether, and now rests ahead."],
                [115, "§7Observe quietly in Adventure/Spectator for §bSpecter's Clarity§7. Strike in Survival only with §bAbyssalite§7 in hand."],
              ],
            });
          }
        }
      }
    } catch (e) {}
  }
}

export function registerStoryCommands(customCommandRegistry) {
  customCommandRegistry.registerCommand(
    {
      name: "meridian:story_replay",
      description: "Replay the Ancient Abyss cinematic intro and list unlocked story chapters.",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
    },
    (origin) => {
      const p = origin.sourceEntity;
      if (p?.typeId === "minecraft:player") {
        system.run(() => {
          triggerColdOpen(p, true);
          const flags = getFlags(p);
          p.sendMessage("§3[Story Progress]§r §7Unlocked scenes: §f" + flags.size);
        });
      }
      return { status: CustomCommandStatus.Success, message: "Replaying story intro..." };
    }
  );
}

export function initStoryDirector() {
  world.afterEvents.worldLoad.subscribe(() => {
    // Silently suppress the cold-open title/chat popup on first join (use /meridian:story_replay manually)
    world.afterEvents.playerSpawn.subscribe((event) => {
      if (!event.initialSpawn) return;
      const p = event.player;
      system.runTimeout(() => {
        if (p.isValid) markFlag(p, "intro_spawn");
      }, 40);
    });

    // Dimension entry cinematics
    world.afterEvents.playerDimensionChange.subscribe((event) => {
      const p = event.player;
      const to = event.toDimension.id;
      if (to === "minecraft:the_end" && markFlag(p, "dim_end")) {
        system.runTimeout(() => {
          if (!p.isValid) return;
          playStorySequence(p, {
            title: "§5§lACT II: THE END",
            subtitle: "§7\"Slay the Dragon. Claim her Egg.\"",
            sound: "mob.enderdragon.growl",
            pitch: 0.75,
            lines: [
              [0, "§5[Story]§r §7After the Dragon falls, take the §5Dragon Egg§7 — then raid End Ships behind the Elytra frames for §b4 Null Cores§7."],
            ],
          });
        }, 30);
      } else if (to === ABYSS_ID && markFlag(p, "dim_abyss")) {
        system.runTimeout(() => {
          if (!p.isValid) return;
          playStorySequence(p, {
            title: "§3§lACT III: THE ABYSS",
            subtitle: "§7\"No wind. No sky. No mercy.\"",
            sound: "mob.warden.emerge",
            pitch: 0.7,
            stay: 90,
            lines: [
              [0, "§3§l━━━━━━━━━━ THE ANCIENT ABYSS ━━━━━━━━━━"],
              [40, "§7Crushing atmosphere shreds Elytra rockets. Explore the winding rivers, glowing caves, and ruins on foot."],
              [105, "§7Find an §bEcho Dweller Village§7 to trade, forge §bAbyssalite§7 from Sulfuric Basalt & Silt, and breach all three Citadels."],
              [170, "§8Hint: use §f/meridian:locate_structures§8 if you need a bearing."],
            ],
          });
        }, 25);
      }
    });

    // Ender Dragon kill trigger!
    world.afterEvents.entityDie.subscribe((event) => {
      if (event.deadEntity?.typeId !== "minecraft:ender_dragon") return;
      const dim = event.deadEntity.dimension;
      for (const p of dim.getPlayers()) {
        if (!markFlag(p, "dragon_slain")) continue;
        system.runTimeout(() => {
          playStorySequence(p, {
            title: "§d§lTHE DRAGON FALLS",
            subtitle: "§7\"Do not leave without the Egg.\"",
            sound: "mob.warden.heartbeat",
            pitch: 0.8,
            stay: 95,
            lines: [
              [0, "§d§l━━━━━━━━━━ ACT II COMPLETE ━━━━━━━━━━"],
              [35, "§7The silence beneath the bedrock just noticed you. §5Take the Dragon Egg§7 atop the exit fountain — it is your permanent conduit!"],
              [110, "§7Next, cross the End gateway to the §fEnd Ships§7 and claim §b4 Null Cores§7 behind the Elytra frames (guarded by Shulkers)."],
              [185, "§7Build the §f7×7 Spiral Abyss Ring§7 anywhere to tear open §3The Ancient Abyss§7! (§f/meridian:guide§7)"],
            ],
          });
        }, 40);
      }
    });

    system.runInterval(scanStoryProgress, SCAN_TICKS);
  });
}
