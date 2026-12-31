// behavior_pack/scripts/guidebook.js
// Ancient Abyss Codex — immersive 2-page journal routed through server_form.json
// using plain ASCII routing prefixes (CODEX::, [IMG], [R:<id>]) with zero § in
// titles or JSON UI binding expressions.

import {
  world,
  system,
  ItemStack,
  EntityComponentTypes,
  CommandPermissionLevel,
  CustomCommandStatus,
} from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { BLOCK_RECIPES, FORGING_RECIPES } from "./codex_pages.js";

const CODEX_ITEM_ID = "meridian:abyss_codex";
const CODEX_GIVEN_PROP = "meridian:codex_given_v2";
const LEGACY_CODEX_NAME = "§5§lAncient Abyss Codex";
// Plain ASCII routing prefixes matched inside resource_pack/ui/server_form.json
const BOOK_MARKER = "CODEX::";
const IMG_MARKER = "[IMG]";
const PORTAL_MARKER = "[R:craftable_portal]";
const OPEN_COOLDOWN_TICKS = 10;
const lastOpenTickByPlayer = new Map();

const CHAPTERS = [
  {
    shortTitle: "§51. The Abyss Portal",
    subtitle: "7×7 ring & Egg",
    navName: "1. The Abyss Portal",
    icon: "textures/items/null_core",
    imageId: "craftable_portal",
    pageTitle: "The Abyss Portal",
    body:
      "§1Build the 7×7 Abyss Ring§r in the Overworld using the diagram on the left.\n\n" +
      "§3Materials:§r\n" +
      "• §316× Crying Obsidian§r (ring)\n" +
      "• §33× Chiseled Deepslate§r\n" +
      "• §31× Sculk Altar§r (base)\n" +
      "• §34× Pedestals§r with §3Null Cores§r within 12 blocks\n\n" +
      "§6First Ignition:§r place the §6Dragon Egg§r on the Sculk Altar (returned safely). Later rings ignite with no Egg using 4 Null Cores or an Echo Shard.",
    gallery: [
      ["§3Sculk Altar", "textures/blocks/sculk_altar_top", () => BLOCK_RECIPES[0]],
      ["§3Null Core", "textures/items/null_core"],
      ["§5Abyssal Portal", "textures/ui/codex_icon_abyssal_portal"],
      ["§6Sovereign Gate", "textures/ui/codex_icon_sovereign_portal"],
    ],
  },
  {
    shortTitle: "§52. Blocks & Utilities",
    subtitle: "Altar, lamps & wood",
    navName: "2. Blocks & Utilities",
    icon: "textures/blocks/sculk_altar_top",
    pageTitle: "Blocks & Utilities",
    body:
      "§1Crafted Works of the Depths§r\n\n" +
      "Select any entry on the right to inspect its crafting pattern.\n\n" +
      "• §3Sculk Altar§r & §3Resonance Cocoon§r\n" +
      "• §3Resonance Ward§r & §3Gloomstone§r\n" +
      "• §3Void Lantern§r\n" +
      "• §3Gloom Planks§r, §3Door§r & §3Stick§r\n" +
      "• §3Abyssal Slate & Bricks§r\n" +
      "• §5Abyss Codex§r & §6Convergence Pearl§r",
    recipeList: BLOCK_RECIPES,
    recipeCategory: "blocks",
  },
  {
    shortTitle: "§53. Abyssalite Forging",
    subtitle: "Smelting & smithing",
    navName: "3. Abyssalite Forging",
    icon: "textures/items/abyssalite_ingot",
    pageTitle: "Abyssalite Forging",
    body:
      "§1Beyond Netherite§r\n\n" +
      "1. Mine §3Raw Abyssal Silt§r from deep veins.\n" +
      "2. Smelt in a §3Blast Furnace§r for §3Abyssal Slag§r.\n" +
      "3. Combine §31 Slag§r + §62 Gold§r + §52 Crying Obs.§r into an §3Abyssalite Ingot§r.\n" +
      "4. Upgrade Netherite gear at a §3Smithing Table§r.\n\n" +
      "§4Only Abyssalite blades pierce Herobrine's 95% barrier.§r",
    recipeList: FORGING_RECIPES,
    recipeCategory: "forging",
  },
  {
    shortTitle: "§54. Survival & Biomes",
    subtitle: "Beds, light & realms",
    navName: "4. Survival & Biomes",
    icon: "textures/blocks/resonance_cocoon_active",
    pageTitle: "Survival & Biomes",
    body:
      "§1Laws of the Abyss§r\n" +
      "• §4Beds & Nether Anchors explode!§r Bind your return at a §3Resonance Cocoon§r fueled with 4 Echo Shards.\n" +
      "• §2Cocoon Aura:§r clears Darkness, Slowness & Wither and grants Regen II + Absorption.\n" +
      "• §4Elytra rockets fail§r under crushing pressure.\n" +
      "• §6Sneak§r while mining Sulfuric Basalt.\n\n" +
      "§1Four Realms Below§r\n" +
      "• §2Abyssal Garden§r — moss & glow-polyps\n" +
      "• §3Shattered Shelf§r — glacial amethyst\n" +
      "• §6Sulfuric Caldera§r — basalt & magma\n" +
      "• §5Petrified Necropolis§r — slate ruins\n\n" +
      "§8Return via Portal, Return Seal, or Abyssal Anchor.§r",
    gallery: [
      ["§3Resonance Cocoon", "textures/blocks/resonance_cocoon_active"],
      ["§3Abyssal Anchor", "textures/items/abyssal_anchor"],
      ["§3Padded Treads", "textures/items/padded_treads"],
      ["§3Void Lantern", "textures/blocks/void_lantern"],
      ["§3Gloom Door", "textures/items/gloom_door"],
    ],
  },
  {
    shortTitle: "§55. Towns & Guardians",
    subtitle: "Dwellers & ally",
    navName: "5. Towns & Guardians",
    icon: "textures/items/abyssal_anchor",
    pageTitle: "Towns & Guardians",
    body:
      "§1Echo Dweller Towns§r\n" +
      "Walled sanctuaries guarded by §2Masons, Gearsmiths, Apothecaries, and Relic Keepers§r.\n" +
      "Offer Amethyst, Echo Shards, or Wool at a §3Harmonic Pylon§r to earn their trust.\n\n" +
      "§1Summon a Resonant Warden§r\n" +
      "Stack §3Sculk§r → §3Sculk Catalyst§r → §3Calibrated Sensor§r with 2 Sensors as arms, then touch it with an §3Echo Shard§r.\n\n" +
      "§1Abyssal Anchor§r\n" +
      "Sold by the Relic Keeper. Sneak + Use to bind a spot; tap Use to recall after 1.5s.",
    gallery: [
      ["§3Harmonic Pylon", "textures/blocks/harmonic_pylon_side"],
      ["§3Abyssal Anchor", "textures/items/abyssal_anchor"],
      ["§3Resonant Core", "textures/items/resonant_core"],
      ["§3Resonance Ward", "textures/blocks/resonance_ward_side"],
    ],
  },
  {
    shortTitle: "§56. Bosses & Trophies",
    subtitle: "Pearls & bosses",
    navName: "6. Bosses & Trophies",
    icon: "textures/items/heart_of_herobrine",
    pageTitle: "Bosses & Trophies",
    body:
      "§1The Descent§r\n" +
      "1. Claim all 3 §6Sigil Pearls§r from the Citadel Mages (Earth, Cryo, Void).\n" +
      "2. Merge them into a reusable §6Convergence Pearl§r.\n" +
      "3. Step into the Iron Threshold to face §4The Broken Survivor [Kaelen]§r (3 Totems).\n" +
      "4. Enter the Golden Gate to confront §4Herobrine§r (1,200 HP, 3 phases, 95% barrier).\n" +
      "5. Offer the §6Heart of Herobrine§r at the Hollow Receptacle to renew the cycle.\n\n" +
      "§1Trophy Auras§r\n" +
      "• §3Broken Aegis:§r Resistance I (24m)\n" +
      "• §6Crown of the Null:§r Haste I & Night Vision (32m)",
    gallery: [
      ["§6Convergence Pearl", "textures/items/convergence_pearl"],
      ["§3Return Seal", "textures/items/threshold_return_seal"],
      ["§6Tectonic Pearl", "textures/items/tectonic_pearl"],
      ["§3Cryo Pearl", "textures/items/frost_pearl"],
      ["§5Void Pearl", "textures/items/void_pearl"],
      ["§3Broken Aegis", "textures/blocks/broken_aegis_block"],
      ["§6Crown of the Null", "textures/blocks/herobrine_trophy"],
      ["§4Heart of Herobrine", "textures/items/heart_of_herobrine"],
    ],
  },
  {
    shortTitle: "§57. World & Commands",
    subtitle: "Settings & help",
    navName: "7. World & Commands",
    icon: "textures/items/abyss_codex",
    pageTitle: "World & Commands",
    body:
      "§1Craft Another Codex§r\n" +
      "§31× Book§r + §31× Lapis Lazuli§r\n\n" +
      "§1World Settings§r\n" +
      "• §2Beta APIs: ON§r\n" +
      "• §8Upcoming Creator Features: OFF§r\n" +
      "• §3Vibrant Visuals: ON§r for full lighting\n\n" +
      "§1Traveler Commands§r\n" +
      "• §3/meridian:guide§r — open this journal\n" +
      "• §3/meridian:locate_structures§r — find landmarks\n" +
      "• §3/meridian:story_replay§r — revisit the tale\n" +
      "• §3/meridian:portal_refresh§r — re-align a gate",
    gallery: [
      ["§5Abyss Codex", "textures/items/abyss_codex"],
      ["§6Sealstone", "textures/blocks/sovereign_frame"],
      ["§3Recall Sigil", "textures/items/inverted_recall_sigil"],
    ],
  },
];

function playPageTurn(player) {
  try {
    player.playSound("item.book.page_turn", { volume: 0.9, pitch: 0.95 + Math.random() * 0.12 });
  } catch (e) {}
}

function queueCodexOpen(player) {
  if (!player?.isValid) return;
  const now = system.currentTick;
  const prev = lastOpenTickByPlayer.get(player.id) ?? -999;
  if (now - prev < OPEN_COOLDOWN_TICKS) return;
  lastOpenTickByPlayer.set(player.id, now);
  system.run(() => openGuideMenu(player));
}

export function openGuideMenu(player) {
  if (!player?.isValid) return;
  playPageTurn(player);
  const form = new ActionFormData()
    .title(`${BOOK_MARKER}The Ancient Abyss`)
    .body(
      "§5Step into the Abyss.§r\n\n" +
      "Turn to any chapter on the right to learn the §3Portal ritual§r, §3Abyssalite forging§r, §2survival laws§r, §3Echo Dweller towns§r, and the §4bosses waiting below§r.\n\n" +
      "§8Lost this book? Craft:§r §3Book + Lapis Lazuli§r\n" +
      "§8Or speak:§r §3/meridian:guide§r"
    );

  for (const ch of CHAPTERS) {
    form.button(`${ch.shortTitle}\n§8${ch.subtitle}`, ch.icon);
  }

  form.show(player).then((res) => {
    if (res.canceled || res.selection === undefined) return;
    if (player.isValid && res.selection >= 0 && res.selection < CHAPTERS.length) {
      openChapterPage(player, res.selection);
    }
  }).catch(() => {});
}

function openChapterPage(player, idx) {
  if (!player?.isValid) return;
  const ch = CHAPTERS[idx];
  if (!ch) return;
  playPageTurn(player);

  const marker = ch.imageId ? `${BOOK_MARKER}${IMG_MARKER}${PORTAL_MARKER}` : BOOK_MARKER;
  const form = new ActionFormData()
    .title(`${marker}${ch.pageTitle} (${idx + 1}/${CHAPTERS.length})`)
    .body(ch.body);

  const actions = [];
  if (idx > 0) {
    form.button("§8← Prev", "textures/ui/codex_arrow_prev");
    actions.push(() => openChapterPage(player, idx - 1));
  }
  if (idx < CHAPTERS.length - 1) {
    form.button("§8Next →", "textures/ui/codex_arrow_next");
    actions.push(() => openChapterPage(player, idx + 1));
  }
  form.button("§5Contents", "textures/items/abyss_codex");
  actions.push(() => openGuideMenu(player));

  if (ch.recipeList) {
    for (const rec of ch.recipeList) {
      form.button(`§3${rec.name}\n§8${rec.subtitle}`, rec.icon);
      actions.push(() => openRecipeDetail(player, rec, ch.recipeCategory, idx));
    }
  } else if (ch.gallery) {
    for (const entry of ch.gallery) {
      const [label, icon, getRec] = entry;
      form.button(label, icon);
      actions.push(() => {
        if (typeof getRec === "function") {
          openRecipeDetail(player, getRec(), "blocks", 1);
        } else {
          openChapterPage(player, idx);
        }
      });
    }
  }

  form.show(player).then((res) => {
    if (res.canceled || res.selection === undefined) return;
    const fn = actions[res.selection];
    if (fn && player.isValid) fn();
  }).catch(() => {});
}

function openRecipeDetail(player, rec, category, backChapterIdx) {
  if (!player?.isValid || !rec) return;
  playPageTurn(player);
  const backIdx = backChapterIdx ?? (category === "forging" ? 2 : 1);

  const form = new ActionFormData()
    .title(`${BOOK_MARKER}${IMG_MARKER}[R:${rec.id}]${rec.name}`)
    .body(`${rec.station}\n\n${rec.notes}`);

  const actions = [];
  form.button("§8← Back", "textures/ui/codex_arrow_prev");
  actions.push(() => openChapterPage(player, backIdx));
  form.button("§5Contents", "textures/items/abyss_codex");
  actions.push(() => openGuideMenu(player));

  for (const [label, icon] of rec.items) {
    form.button(label, icon);
    actions.push(() => openRecipeDetail(player, rec, category, backIdx));
  }

  form.show(player).then((res) => {
    if (res.canceled || res.selection === undefined) return;
    const fn = actions[res.selection];
    if (fn && player.isValid) fn();
  }).catch(() => {});
}

function giveCodexOnce(player) {
  try {
    if (player.getDynamicProperty(CODEX_GIVEN_PROP) === true) return;
    player.setDynamicProperty(CODEX_GIVEN_PROP, true);
    const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
    if (inv) {
      const book = new ItemStack(CODEX_ITEM_ID, 1);
      const leftover = inv.addItem(book);
      if (leftover) {
        try { player.dimension.spawnItem(leftover, player.location); } catch (e) {}
      }
    }
  } catch (e) {}
}

function isCodexItem(item) {
  if (!item) return false;
  if (item.typeId === CODEX_ITEM_ID) return true;
  return item.typeId === "minecraft:book" && item.nameTag === LEGACY_CODEX_NAME;
}

export function registerGuideCommands(customCommandRegistry) {
  customCommandRegistry.registerCommand(
    {
      name: "meridian:guide",
      description: "Open the Ancient Abyss Codex journal.",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (!player || player.typeId !== "minecraft:player") {
        return { status: CustomCommandStatus.Failure, message: "Players only." };
      }
      queueCodexOpen(player);
      return { status: CustomCommandStatus.Success, message: "Opening The Ancient Abyss..." };
    }
  );
}

export function initGuidebook() {
  world.afterEvents.worldLoad.subscribe(() => {
    world.afterEvents.playerSpawn.subscribe((event) => {
      if (!event.initialSpawn) return;
      system.runTimeout(() => {
        if (event.player?.isValid) giveCodexOnce(event.player);
      }, 40);
    });

    system.runTimeout(() => {
      for (const p of world.getAllPlayers()) {
        if (p?.isValid) giveCodexOnce(p);
      }
    }, 80);

    world.afterEvents.playerLeave.subscribe((event) => {
      if (event.playerId) lastOpenTickByPlayer.delete(event.playerId);
    });

    world.beforeEvents.itemUse.subscribe((event) => {
      if (!isCodexItem(event.itemStack)) return;
      event.cancel = true;
      queueCodexOpen(event.source);
    });

    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      if (!event.isFirstEvent) return;
      if (!isCodexItem(event.itemStack)) return;
      event.cancel = true;
      queueCodexOpen(event.player);
    });
  });
}
