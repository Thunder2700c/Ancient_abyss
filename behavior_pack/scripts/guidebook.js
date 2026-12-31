// behavior_pack/scripts/guidebook.js
// v2.8.0 — Ancient Abyss Journal Codex (Bedrock Wiki Modifying Server Forms pattern):
// - Routed via main_screen_content -> server_form_factory -> codex_long_form using plain
//   ASCII "CODEX::" (zero § in JSON UI expressions!) so Echo Dweller trades and vanilla
//   ActionFormData menus stay completely untouched.
// - Left page: crisp pre-baked Minecraft GUI recipe PNGs & 7×7 portal blueprint PNG
//   from resource_pack/textures/ui/codex_recipes/ (zero [O][C][O] ASCII art!).
// - Right page: item/chapter navigation with real mod textures, lore & Prev/Next/Contents.
// - Keeps 10-tick Android touch debounce across itemUse + playerInteractWithBlock.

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
    shortTitle: "1. Build the Portal",
    subtitle: "7×7 blueprint & Egg rule",
    icon: "textures/blocks/abyssal_portal",
    imageId: "craftable_portal",
    pageTitle: "7×7 Spiral Abyss Ring",
    body:
      "Use the baked 7×7 blueprint on the left page! Build the ring in the Overworld:\n\n" +
      "• 16× Crying Obsidian (outer ring)\n" +
      "• 3× Chiseled Deepslate (top + corners)\n" +
      "• 1× Sculk Altar (bottom center)\n" +
      "• 4× Chiseled Deepslate pedestals within 12 blocks with 1× Null Core on each\n\n" +
      "First ring: place Dragon Egg on the Sculk Altar (returned safely!). Later rings ignite with NO Egg using 4 Null Cores or 1 Echo Shard.",
    gallery: [
      ["Sculk Altar Recipe", "textures/blocks/sculk_altar_top", () => BLOCK_RECIPES[0]],
      ["Null Core (End Ships)", "textures/items/null_core"],
      ["Portal Block (Interior)", "textures/blocks/abyssal_portal"],
      ["Dragon Egg (1st Ring)", "textures/blocks/sovereign_portal"],
    ],
  },
  {
    shortTitle: "2. Block & Utility Recipes",
    subtitle: "11 classic 3×3 recipe PNGs",
    icon: "textures/blocks/sculk_altar_top",
    pageTitle: "Block & Utility Recipes",
    body:
      "Tap any recipe on the right page to open its real Minecraft Crafting Table PNG card on the left!\n\n" +
      "Included:\n" +
      "• Sculk Altar, Resonance Cocoon, Ward\n" +
      "• Gloomstone & Void Lantern\n" +
      "• Gloom Planks, Door & Stick\n" +
      "• Fractured, Polished & Chiseled Slate\n" +
      "• Ancient Abyss Codex & Convergence Pearl",
    recipeList: BLOCK_RECIPES,
    recipeCategory: "blocks",
  },
  {
    shortTitle: "3. Abyssalite Forging",
    subtitle: "Furnace, Alloy & Smithing PNGs",
    icon: "textures/items/abyssalite_ingot",
    pageTitle: "Abyssalite Forging",
    body:
      "Post-Netherite gear progression:\n" +
      "1. Mine Raw Abyssal Silt in the Abyss.\n" +
      "2. Smelt in Blast Furnace → Abyssal Slag.\n" +
      "3. Craft: 1 Slag + 2 Gold + 2 Crying Obs → 1 Abyssalite Ingot.\n" +
      "4. Smithing Table: Template + Netherite + Abyssalite Ingot.\n\n" +
      "Tap any entry on the right to view its visual station PNG!",
    recipeList: FORGING_RECIPES,
    recipeCategory: "forging",
  },
  {
    shortTitle: "4. How to Survive & Go",
    subtitle: "Biomes, Cocoon & travel",
    icon: "textures/blocks/resonance_cocoon_active",
    pageTitle: "Survive & Travel",
    body:
      "First Steps Inside the Abyss:\n" +
      "• Beds & Nether Anchors EXPLODE — craft a Resonance Cocoon and charge with 4 Echo Shards!\n" +
      "• Cocoon cleanses Darkness, Blindness, Slowness & Wither and grants Regen II + Absorption.\n" +
      "• Elytra rocket thrust fails in the crushing pressure.\n" +
      "• Sneak while mining Sulfuric Basalt!\n\n" +
      "4 Calculated Biomes:\n" +
      "• Abyssal Garden — moss, glow-polyps, dirt with roots\n" +
      "• Shattered Shelf — glacial spires & amethyst\n" +
      "• Sulfuric Caldera — basalt & magma rivers\n" +
      "• Petrified Necropolis — slate ruins & vaults\n\n" +
      "Return Home: Step back through your Abyssal Portal, use a Threshold Return Seal, or sneak+use an Abyssal Anchor.",
    gallery: [
      ["Resonance Cocoon", "textures/blocks/resonance_cocoon_active"],
      ["Abyssal Anchor", "textures/items/abyssal_anchor"],
      ["Padded Treads", "textures/items/padded_treads"],
      ["Void Lantern", "textures/blocks/void_lantern"],
      ["Gloom Door", "textures/items/gloom_door"],
    ],
  },
  {
    shortTitle: "5. Dwellers & Wardens",
    subtitle: "Towns, trades & ally build",
    icon: "textures/items/abyssal_anchor",
    pageTitle: "Dwellers & Resonant Warden",
    body:
      "Echo Dwellers live in walled towns with 4 professions: Mason, Gearsmith, Apothecary, and Relic Keeper.\n" +
      "Donate Amethyst, Echo Shards, or Wool at a Harmonic Pylon to build trust.\n\n" +
      "Friendly Resonant Warden Build:\n" +
      "Place Sculk → Sculk Catalyst → Calibrated Sculk Sensor with 2 Sculk Sensors as arms, then tap with an Echo Shard.\n\n" +
      "Soul-Tether Abyssal Anchor:\n" +
      "Sold by the Relic Keeper. Sneak+Use binds your spot; tap Use recalls after 1.5s (60s cooldown; blocked in Herobrine combat).",
    gallery: [
      ["Harmonic Pylon", "textures/blocks/harmonic_pylon_side"],
      ["Abyssal Anchor", "textures/items/abyssal_anchor"],
      ["Resonant Core", "textures/items/resonant_core"],
      ["Resonance Ward", "textures/blocks/resonance_ward_side"],
    ],
  },
  {
    shortTitle: "6. Bosses & Loop Reset",
    subtitle: "Pearls, Survivor & Herobrine",
    icon: "textures/items/heart_of_herobrine",
    pageTitle: "Citadels, Bosses & Trophies",
    body:
      "Progression Route:\n" +
      "1. Defeat the 3 Citadel Mages (Earth, Cryo, Void) for their 3 Sigil Pearls.\n" +
      "2. Combine all 3 → reusable Convergence Pearl.\n" +
      "3. Use it to warp to the 60×60 unbreakable Iron Threshold (saves your return spot!).\n" +
      "4. Defeat The Broken Survivor [Kaelen] (3 Totems, 4 lives) to ignite the Golden Sovereign Portal.\n" +
      "5. Fight Herobrine (1,200 HP, 3 phases, 95% Barrier pierced ONLY by Abyssalite).\n" +
      "6. Use the Heart of Herobrine (or Nether Star) on the Hollow Receptacle to reset the loop.\n\n" +
      "Trophy Auras:\n" +
      "• Broken Aegis Trophy: 24m Resistance I\n" +
      "• Crown of the Null: 32m Haste I + Night Vision",
    gallery: [
      ["Convergence Pearl", "textures/items/convergence_pearl"],
      ["Threshold Return Seal", "textures/items/threshold_return_seal"],
      ["Tectonic Pearl", "textures/items/tectonic_pearl"],
      ["Cryo Pearl", "textures/items/frost_pearl"],
      ["Void Pearl", "textures/items/void_pearl"],
      ["Broken Aegis Trophy", "textures/blocks/broken_aegis_block"],
      ["Crown of the Null", "textures/blocks/herobrine_trophy"],
      ["Heart of Herobrine", "textures/items/heart_of_herobrine"],
    ],
  },
  {
    shortTitle: "7. Setup & Commands",
    subtitle: "Toggles & helper commands",
    icon: "textures/items/abyss_codex",
    pageTitle: "Setup & Commands",
    body:
      "Lost this Codex? Craft another anytime:\n  1× Book + 1× Lapis Lazuli → Ancient Abyss Codex\n\n" +
      "Required Settings:\n" +
      "• Minecraft Bedrock 1.26.50+\n" +
      "• Beta APIs: ON\n" +
      "• Upcoming Creator Features: OFF\n" +
      "• Vibrant Visuals ON for full PBR shaders\n\n" +
      "Commands:\n" +
      "• /meridian:guide — open this Codex\n" +
      "• /meridian:locate_structures — town & citadel coords\n" +
      "• /meridian:story_replay — optional story intro\n" +
      "• /meridian:portal_refresh — re-align a portal (cheats)",
    gallery: [
      ["Ancient Abyss Codex", "textures/items/abyss_codex"],
      ["Sovereign Sealstone", "textures/blocks/sovereign_frame"],
      ["Inverted Recall Sigil", "textures/items/inverted_recall_sigil"],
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
    .title(`${BOOK_MARKER}Ancient Abyss Codex v2.8.0`)
    .body(
      "Welcome, traveler!\n\n" +
      "Choose a chapter on the right page to view:\n" +
      "• Baked 7×7 Spiral Abyss Portal blueprint PNG\n" +
      "• Classic Crafting, Furnace & Smithing PNGs\n" +
      "• Real block & item textures\n" +
      "• Survival rules, towns, pearls & bosses\n\n" +
      "Re-craft: 1× Book + 1× Lapis Lazuli\n" +
      "Command: /meridian:guide"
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
    form.button(`← ${CHAPTERS[idx - 1].shortTitle}`, "textures/ui/codex_arrow_prev");
    actions.push(() => openChapterPage(player, idx - 1));
  }
  if (idx < CHAPTERS.length - 1) {
    form.button(`${CHAPTERS[idx + 1].shortTitle} →`, "textures/ui/codex_arrow_next");
    actions.push(() => openChapterPage(player, idx + 1));
  }
  form.button("Contents", "textures/items/abyss_codex");
  actions.push(() => openGuideMenu(player));

  if (ch.recipeList) {
    for (const rec of ch.recipeList) {
      form.button(`${rec.name}\n§8${rec.subtitle}`, rec.icon);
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
    .body(
      `${rec.station}\n\n` +
      `${rec.notes}`
    );

  const actions = [];
  form.button(`← Back to ${CHAPTERS[backIdx].shortTitle}`, "textures/ui/codex_arrow_prev");
  actions.push(() => openChapterPage(player, backIdx));
  form.button("Contents", "textures/items/abyss_codex");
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
      description: "Open the Ancient Abyss Codex illustrated guidebook.",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (!player || player.typeId !== "minecraft:player") {
        return { status: CustomCommandStatus.Failure, message: "Players only." };
      }
      queueCodexOpen(player);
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
