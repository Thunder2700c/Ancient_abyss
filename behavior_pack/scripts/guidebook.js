// behavior_pack/scripts/guidebook.js
// Interactive in-game Ancient Abyss Codex (multi-page ActionFormData guidebook).
// - Gives each new player a named "Ancient Abyss Codex" book once on first join.
// - Right-clicking that book (or running /meridian:guide anytime) opens the visual guide.

import {
  world,
  system,
  ItemStack,
  EntityComponentTypes,
  CommandPermissionLevel,
  CustomCommandStatus,
} from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";

const CODEX_GIVEN_PROP = "meridian:codex_given_v1";
const CODEX_NAME = "§5§lAncient Abyss Codex";

function showPage(player, title, body, back = true) {
  const form = new ActionFormData().title(title).body(body);
  if (back) form.button("§7← Back to Contents");
  form.show(player).then((res) => {
    if (!res.canceled && back && player.isValid) openGuideMenu(player);
  }).catch(() => {});
}

export function openGuideMenu(player) {
  if (!player?.isValid) return;
  const form = new ActionFormData()
    .title("§5§lANCIENT ABYSS CODEX §8v2.6.1")
    .body("§7Your field guide to opening the gate, surviving the depths, and facing §4Him§7.")
    .button("§b1. Opening the Portal\n§87×7 Spiral Ring & pedestals", "textures/blocks/sculk_altar_top")
    .button("§d2. Keys & Abyssalite Gear\n§8Dragon Egg, Null Cores & forging", "textures/items/null_core")
    .button("§63. Bosses & Factions\n§8Echo Dwellers, Duos & Herobrine", "textures/items/heart_of_herobrine")
    .button("§a4. Visuals & Commands\n§8Vibrant Visuals & helper commands", "textures/items/inverted_recall_sigil");

  form.show(player).then((res) => {
    if (res.canceled) return;
    if (res.selection === 0) {
      showPage(
        player,
        "§b1. Opening the Portal",
        "§lBuild the 7×7 Spiral Abyss Ring§r\n" +
          "Genshin Spiral Abyss–inspired, buildable anywhere in the Overworld (safe alongside §eThe Sift§r!):\n\n" +
          "  §8      [§5O§8][§bC§8][§5O§8]§r      §5O§r = Crying Obsidian (16)\n" +
          "  §8   [§5O§8] .  .  . [§5O§8]§r   §bC§r = Chiseled Deepslate (3)\n" +
          "  §8[§5O§8] .  .  .  .  . [§5O§8]§r §3A§r = Sculk Altar (craftable)\n" +
          "  §8[§5O§8] .  .  .  .  . [§5O§8]§r §7.§r = 21-block mirror\n" +
          "  §8[§5O§8] .  .  .  .  . [§5O§8]§r\n" +
          "  §8   [§5O§8] .  .  . [§5O§8]§r\n" +
          "  §8[§bC§8][§5O§8][§5O§8][§3A§8][§5O§8][§5O§8][§bC§8]§r\n\n" +
          "§lFloating Constellation Pedestals§r\n" +
          "Place §f4 Chiseled Deepslate§r within §f12 blocks§r and tap each with a §bNull Core§r. On ignition, they §bfloat 1 block upward§r with starlight beams!\n\n" +
          "§lOne-Time Dragon Egg Attunement§r\n" +
          "1. Set the §5Dragon Egg§r on the Sculk Altar (first ring only — returned safely to your pack!).\n" +
          "2. §aFuture rings need NO Egg!§r Tap the Sculk Altar with 4 slotted Null Cores — or §b1 Echo Shard§r — to re-open."
      );
    } else if (res.selection === 1) {
      showPage(
        player,
        "§d2. Keys & Abyssalite Gear",
        "§lPortal Keys§r\n" +
          "• §5Dragon Egg:§r kill the Ender Dragon and keep the egg. Required on the §afirst ring only§r — it returns safely to your pack.\n" +
          "• §b4× Null Cores:§r looted from §eEnd City Ship§r treasure chests (and ruined vault chests in §3Inverted Cathedrals§r).\n" +
          "• §bEcho Shards:§r power Resonance Cocoons (spawn anchor), heal/trade with Echo Dwellers, and craft Void Lanterns.\n\n" +
          "§lAbyssalite Progression (Post-Netherite)§r\n" +
          "1. Mine/gather §fRaw Abyssal Silt§r in the Abyss.\n" +
          "2. Smelt in a §eBlast Furnace§r → §fAbyssal Slag§r.\n" +
          "3. Craft: §f1 Slag + 2 Gold Ingots + 2 Crying Obsidian§r → §b1 Abyssalite Ingot§r.\n" +
          "4. Upgrade §fNetherite gear§r at a §eSmithing Table§r with an §dAbyss Upgrade Template§r.\n\n" +
          "§lSoul-Tether Abyssal Anchor §8(New!)§r\n" +
          "Sold by the §5Relic Keeper§r Echo Dweller (§f1 Calibrated Sculk Sensor + 4 Echo Shards§7). §bSneak + Use§r binds your spot in the Overworld, Nether, End, or Ancient Abyss. §bTap Use§r channels §f1.5s§r to recall (§f60s§r cooldown; blocked in Herobrine combat & The Sovereign Sanctum).\n\n" +
          "§8Full Abyssalite armor activates the Void Tether below Y=-70."
      );
    } else if (res.selection === 2) {
      showPage(
        player,
        "§63. Bosses & Factions",
        "• §bEcho Dwellers:§r evolved descendants of trapped Overworld villagers! They roam the Abyss, live in medieval Overworld-and-Abyss towns, and offer §f4 professions§r (§6Mason§7, §bGearsmith§7, §dApothecary§7, §5Relic Keeper§7).\n" +
          "• §6Tectonic Weft Mage & Colossus§r — drops §6Tectonic Sigil Pearl§7.\n" +
          "• §bFrost Siphon Mage & Frostbitten Warden§r — drops §bCryo Sigil Pearl§7.\n" +
          "• §5Rift Arcanist Mage & Singularity Warden§r — drops §5Void Sigil Pearl§7.\n" +
          "• §d3-Pearl Key:§r combine all 3 Sigil Pearls to craft a 1-time §dConvergence Pearl§r — use it to teleport right to §cThe Shattered Threshold§7! Tap any single pearl first for a compass bearing.\n" +
          "• §cThe Broken Survivor §4[§kKaelen§r§4]§r — guards an unbreakable §6Sealstone Gate§7 beside a charged §bResonance Cocoon (4/4)§7. He won't strike first! Save your respawn, talk to him, and challenge him to ignite the §6Sovereign Portal§7.\n" +
          "• §4Herobrine§r — §6The Sovereign Sanctum§r. He conquered the Abyss and severed its gates from the Overworld and Nether to trap the corruption below. §cDO NOT strike first§r in Adventure/Spectator for Specter's Clarity. In combat, §bAbyssalite weapons§r pierce his Glitch Barrier. If you fall, you awaken right back beside the Broken Survivor!\n" +
          "• §3Resonant Warden (Ally):§r build Sculk → Catalyst → Calibrated Sensor with two Sculk Sensors as arms, then tap with an Echo Shard. Follows, teleports, heals with Sculk Veins/Echo Shards, and pulses nearby hostiles (deliberately ignores player footsteps, chests & chimes instead of vanilla vibration AI).\n" +
          "• §eHeart Recovery:§r if Herobrine is dead and the sole Heart of Herobrine is ever lost, offer a §fNether Star§7 to the Hollow Receptacle to reforge the loop.\n" +
          "• §6Boss Trophy Auras §8(New!)§r: place the §fBroken Aegis Trophy§r for §bGuardian's Resolve§7 (24m · Resistance I), or the §6Crown of the Null§r for §eConqueror's Boon§7 (32m · Haste I + Night Vision)."
      );
    } else if (res.selection === 3) {
      showPage(
        player,
        "§a4. Visuals & Commands",
        "§lRecommended World Settings§r\n" +
          "• §eBeta APIs:§r ON (required for scripts).\n" +
          "• §bMinimum Engine:§r Minecraft Bedrock §f1.26.50 / 26.50+§r (matches custom dimensions & item catalog).\n" +
          "• §bVideo → Graphics Mode:§r §lVibrant Visuals§r (enables 64×64 PBR normals, glowing ores, soft shadows, caustics, and colored lights).\n" +
          "• §8Content Log GUI:§r ON when testing betas.\n" +
          "• §3Calculated Depths:§r multi-noise climate & tectonic splines order biomes smoothly (no Caldera-next-to-Ice whiplash) with continuous valley-locked rivers!\n\n" +
          "§lHelper Commands§r\n" +
          "• §f/meridian:guide§r — reopen this Codex anytime.\n" +
          "• §f/meridian:locate_structures§r — coords for Abyss citadels, villages & shrines.\n" +
          "• §f/meridian:story_replay§r — replay the cold-open intro.\n" +
          "• §f/meridian:portal_refresh§r — re-align a sideways portal gate (cheats)."
      );
    }
  }).catch(() => {});
}

function giveCodexOnce(player) {
  try {
    player.sendMessage(`§8[Ancient Abyss v2.6.1 active] §7Codex: §f/meridian:guide`);
    if (player.getDynamicProperty(CODEX_GIVEN_PROP) === true) return;
    player.setDynamicProperty(CODEX_GIVEN_PROP, true);
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if (inv) {
      const book = new ItemStack("minecraft:book", 1);
      book.nameTag = CODEX_NAME;
      book.setLore(["§7Right-click / use to open", "§8Or run /meridian:guide"]);
      const leftover = inv.addItem(book);
      if (leftover) {
        try { player.dimension.spawnItem(leftover, player.location); } catch (e) {}
      }
    }
    player.sendMessage(`§5[Guide]§r §7Added ${CODEX_NAME}§7 to your pack. Use it (or run §f/meridian:guide§7) for the ritual & boss guide.`);
  } catch (e) {}
}

export function registerGuideCommands(customCommandRegistry) {
  customCommandRegistry.registerCommand(
    {
      name: "meridian:guide",
      description: "Open the Ancient Abyss Codex ritual and progression guidebook.",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (!player || player.typeId !== "minecraft:player") {
        return { status: CustomCommandStatus.Failure, message: "Players only." };
      }
      system.run(() => openGuideMenu(player));
      return { status: CustomCommandStatus.Success, message: "Opening Ancient Abyss Codex..." };
    }
  );
}

export function initGuidebook() {
  world.afterEvents.worldLoad.subscribe(() => {
    world.afterEvents.playerSpawn.subscribe((event) => {
      if (!event.initialSpawn) return;
      system.runTimeout(() => {
        if (event.player?.isValid) giveCodexOnce(event.player);
      }, 60);
    });

    // Catch players joining an existing world before codex existed
    system.runTimeout(() => {
      for (const p of world.getAllPlayers()) {
        if (p?.isValid) giveCodexOnce(p);
      }
    }, 100);

    world.beforeEvents.itemUse.subscribe((event) => {
      const item = event.itemStack;
      if (item?.typeId === "minecraft:book" && item.nameTag === CODEX_NAME) {
        event.cancel = true;
        const player = event.source;
        system.run(() => openGuideMenu(player));
      }
    });
  });
}
