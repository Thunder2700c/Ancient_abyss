// behavior_pack/scripts/guidebook.js
// v2.7.0 — The Living Codex (Marketplace-style 2-page open leather & parchment book!).
// - Hidden title marker "§c§o§d§x§r" routes Codex forms through resource_pack/ui/server_form.json
//   into a full-screen 3D-shaded open book with real mod texture cards & dark sepia ink,
//   while all normal ActionFormData dialogs (Echo Dweller trades, Broken Survivor) stay untouched!
// - Craftable anytime via meridian:abyss_codex (1 Book + 1 Lapis Lazuli shapeless recipe).
// - Plays authentic page-turn audio when flipping across the 7 illustrated chapters.
// - Also supports legacy named "Ancient Abyss Codex" vanilla books and /meridian:guide.

import {
  world,
  system,
  ItemStack,
  EntityComponentTypes,
  CommandPermissionLevel,
  CustomCommandStatus,
} from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";

const CODEX_ITEM_ID = "meridian:abyss_codex";
const CODEX_GIVEN_PROP = "meridian:codex_given_v2";
const LEGACY_CODEX_NAME = "§5§lAncient Abyss Codex";
// Plain ASCII prefix recognized by resource_pack/ui/server_form.json (avoids § inside JSON UI expressions!)
const BOOK_MARKER = "CODEX::";
const OPEN_COOLDOWN_TICKS = 10;
const lastOpenTickByPlayer = new Map();

function queueCodexOpen(player) {
  if (!player?.isValid) return;
  const now = system.currentTick;
  const prev = lastOpenTickByPlayer.get(player.id) ?? -999;
  if (now - prev < OPEN_COOLDOWN_TICKS) return;
  lastOpenTickByPlayer.set(player.id, now);
  system.run(() => openGuideMenu(player));
}

const CHAPTERS = [
  {
    shortTitle: "1. The Spiral Portal",
    subtitle: "7×7 ring & floating pedestals",
    icon: "textures/blocks/sculk_altar_top",
    pageTitle: "I. Opening the Portal",
    body:
      "Build the 7×7 Spiral Abyss Ring anywhere in the Overworld (safe alongside The Sift!):\n\n" +
      "      [O][C][O]      O = Crying Obsidian (16)\n" +
      "   [O] .  .  . [O]   C = Chiseled Deepslate (3)\n" +
      "[O] .  .  .  .  . [O] A = Sculk Altar (craftable)\n" +
      "[O] .  .  .  .  . [O] . = 21-block mirror\n" +
      "[O] .  .  .  .  . [O]\n" +
      "   [O] .  .  . [O]\n" +
      "[C][O][O][A][O][O][C]\n\n" +
      "• Constellation Pedestals: Place 4 Chiseled Deepslate within 12 blocks and slot a Null Core on each. They float 1 block upward with beams on ignition!\n\n" +
      "• Dragon Egg Attunement: Set the Dragon Egg on the Sculk Altar for your first ring only (returned safely!). Later rings ignite with NO Egg using 4 Null Cores or 1 Echo Shard.",
    gallery: [
      ["Sculk Altar\n§8Bottom-center keystone", "textures/blocks/sculk_altar_top"],
      ["Null Core (×4)\n§8End Ship treasure chests", "textures/items/null_core"],
    ],
  },
  {
    shortTitle: "2. Keys & Abyssalite",
    subtitle: "Forging post-Netherite gear",
    icon: "textures/items/abyss_upgrade_smithing_template",
    pageTitle: "II. Keys & Abyssalite",
    body:
      "Portal Keys:\n" +
      "• Dragon Egg — from the Ender Dragon (kept safely after first ring!).\n" +
      "• 4× Null Cores — inside End City Ship treasure chests & Inverted Cathedral vaults.\n" +
      "• Echo Shards — power Cocoons, heal Resonant Wardens, and trade with Dwellers.\n\n" +
      "Abyssalite Progression (Post-Netherite):\n" +
      "1. Mine Raw Abyssal Silt in the Abyss.\n" +
      "2. Smelt in a Blast Furnace → Abyssal Slag.\n" +
      "3. Craft: 1 Slag + 2 Gold + 2 Crying Obsidian → 1 Abyssalite Ingot.\n" +
      "4. Upgrade Netherite gear at a Smithing Table with an Abyss Upgrade Template.\n\n" +
      "Full Abyssalite armor activates the Void Tether rescue below Y = -70.",
    gallery: [
      ["Upgrade Template\n§8Smithing Table key", "textures/items/abyss_upgrade_smithing_template"],
      ["Abyssalite Ingot\n§8Pierces 95% Barrier", "textures/items/abyssalite_ingot"],
      ["Abyssal Slag\n§8Blast Furnace melt", "textures/items/abyssal_slag"],
      ["Raw Abyssal Silt\n§8Mined in the depths", "textures/items/raw_abyssal_silt"],
    ],
  },
  {
    shortTitle: "3. Biomes & Survival",
    subtitle: "Calculated Depths & Cocoon",
    icon: "textures/items/gloom_door",
    pageTitle: "III. Surviving the Depths",
    body:
      "Calculated Multi-Noise Worldgen:\n" +
      "• Abyssal Garden — bioluminescent moss canopy & lush glow-polyps.\n" +
      "• Shattered Shelf — glacial ice spires & amethyst outcrops.\n" +
      "• Sulfuric Caldera — volcanic basalt & molten lava rivers (sneak when mining Sulfuric Basalt!).\n" +
      "• Petrified Necropolis — sunken slate ruins & Inverted Cathedrals.\n\n" +
      "Climate belts order biomes smoothly so Ice never slams into Lava, and rivers wind continuously through valley floors.\n\n" +
      "Survival Rules:\n" +
      "• Beds & Nether Anchors EXPLODE inside the Abyss!\n" +
      "• Craft a Resonance Cocoon (4/4 Echo Shards) to anchor spawn, cleanse Darkness/Blindness/Slowness/Wither, and gain Regen II + Absorption.\n" +
      "• Elytra rocket thrust fails in the crushing pressure.",
    gallery: [
      ["Gloom Door\n§8Craftable shelter door", "textures/items/gloom_door"],
      ["Gloom Stick\n§8Petrified root rod", "textures/items/gloom_stick"],
    ],
  },
  {
    shortTitle: "4. Dwellers & Anchor",
    subtitle: "Towns, Warden ally & recall",
    icon: "textures/items/abyssal_anchor",
    pageTitle: "IV. Dwellers & Gear",
    body:
      "Echo Dwellers:\n" +
      "Evolved descendants of trapped Overworld villagers living in walled towns with 4 professions: Mason, Gearsmith, Apothecary, and Relic Keeper.\n" +
      "Donate Amethyst, Echo Shards, or Wool at a Harmonic Pylon to build trust.\n\n" +
      "Resonant Warden (Ally):\n" +
      "Build Sculk → Catalyst → Calibrated Sensor with 2 Sculk Sensors as arms, then tap with an Echo Shard. Follows, heals with Sculk Veins/Echo Shards, and pulses nearby hostiles.\n\n" +
      "Soul-Tether Abyssal Anchor:\n" +
      "Sold by the Relic Keeper (1 Calibrated Sensor + 4 Echo Shards). Sneak+Use binds your spot; tap Use recalls after 1.5s (60s cooldown; blocked in Herobrine combat & Sovereign Sanctum).",
    gallery: [
      ["Abyssal Anchor\n§8Sneak+Use bind / Use recall", "textures/items/abyssal_anchor"],
      ["Resonant Core\n§8Vault & boss catalyst", "textures/items/resonant_core"],
      ["Padded Treads\n§8Stealth dampening boots", "textures/items/padded_treads"],
    ],
  },
  {
    shortTitle: "5. Citadels & Pearls",
    subtitle: "Tri-Duos & Convergence Key",
    icon: "textures/items/convergence_pearl",
    pageTitle: "V. Tri-Citadels & Pearls",
    body:
      "Three Hostile Duos guard separate Citadels inside the Abyss:\n" +
      "• Earth Citadel — Tectonic Weft Mage & Colossus Warden → Tectonic Sigil Pearl.\n" +
      "• Cryo Citadel — Frost Siphon Mage & Frostbitten Warden → Cryo Sigil Pearl.\n" +
      "• Void Citadel — Rift Arcanist Mage & Singularity Warden → Void Sigil Pearl (and Inverted Recall Sigil).\n\n" +
      "Compass Pulse:\n" +
      "Tap any single Sigil Pearl to send a particle bearing toward the nearest matching Mage or Citadel.\n\n" +
      "Convergence Pearl:\n" +
      "Combine all 3 Sigil Pearls at a Crafting Table to forge a reusable Convergence Pearl — warps you to The Iron Threshold (60×60 unbreakable-shelled arena) and saves your return spot!\n\n" +
      "Threshold Return Seal:\n" +
      "Granted upon arriving at the Iron Threshold (plus a south-wall Lodestone Return Pedestal). Use it anytime to return to your saved position to re-gear between boss waves. Both seals drop on death if keepInventory is off, and dissolve when the Heart of Herobrine resets the Abyss.",
    gallery: [
      ["Convergence Pearl\n§8Reusable Threshold key", "textures/items/convergence_pearl"],
      ["Threshold Return Seal\n§8Return to saved spot", "textures/items/threshold_return_seal"],
      ["Tectonic Pearl\n§8Earth Citadel drop", "textures/items/tectonic_pearl"],
      ["Cryo Pearl\n§8Cryo Citadel drop", "textures/items/frost_pearl"],
      ["Void Pearl\n§8Void Citadel drop", "textures/items/void_pearl"],
    ],
  },
  {
    shortTitle: "6. Bosses & Trophies",
    subtitle: "Survivor, Herobrine & Auras",
    icon: "textures/items/heart_of_herobrine",
    pageTitle: "VI. Bosses & Trophies",
    body:
      "The Broken Survivor [Kaelen]:\n" +
      "Guards the Sealstone Gate beside a 4/4 Resonance Cocoon. He won't strike first! Talk to save your spawn, then duel his 3 Totems (4 lives), axe/sword swaps & shield parries to ignite the Golden Sovereign Portal.\n\n" +
      "Herobrine — Sovereign Sanctum:\n" +
      "1,200 HP, 3 phases (flights + 4 clones + one-time +60-heart seal), 95% Glitch Barrier pierced ONLY by Abyssalite. Never strike in Creative!\n\n" +
      "Placed Boss Trophy Auras:\n" +
      "• Broken Aegis Trophy — 24m Resistance I.\n" +
      "• Crown of the Null — 32m Haste I + Night Vision.\n\n" +
      "Heart Recovery: Lost the Heart after victory? Offer a Nether Star to the Hollow Receptacle to reforge the loop.",
    gallery: [
      ["Broken Aegis Trophy\n§824m Resistance I aura", "textures/blocks/broken_aegis_block"],
      ["Crown of the Null\n§832m Haste + Night Vision", "textures/blocks/herobrine_trophy"],
      ["Heart of Herobrine\n§8Resets the eternal loop", "textures/items/heart_of_herobrine"],
      ["Inverted Recall Sigil\n§8Void Citadel relic", "textures/items/inverted_recall_sigil"],
    ],
  },
  {
    shortTitle: "7. Setup & Commands",
    subtitle: "Version, crafting & tools",
    icon: "textures/items/abyss_codex",
    pageTitle: "VII. Setup & Commands",
    body:
      "Crafting This Codex:\n" +
      "Lost your copy? Craft a new Ancient Abyss Codex anytime at a Crafting Table:\n" +
      "  1× Book + 1× Lapis Lazuli → 1× Ancient Abyss Codex\n\n" +
      "Recommended Settings:\n" +
      "• Minecraft Bedrock 1.26.50 / 26.50+ (latest official supported)\n" +
      "• Beta APIs: ON\n" +
      "• Video → Graphics Mode: Vibrant Visuals\n" +
      "• Content Log GUI: ON while testing\n\n" +
      "Helper Commands:\n" +
      "• /meridian:guide — open this Codex\n" +
      "• /meridian:locate_structures — Abyss landmark coords\n" +
      "• /meridian:story_replay — watch the optional intro\n" +
      "• /meridian:portal_refresh — re-align a portal (cheats)",
    gallery: [
      ["Ancient Abyss Codex\n§8Book + Lapis Lazuli", "textures/items/abyss_codex"],
      ["Sovereign Sealstone\n§8Unbreakable gate frame", "textures/blocks/sovereign_frame"],
    ],
  },
];

function playPageTurn(player) {
  try {
    player.playSound("item.book.page_turn", { volume: 0.9, pitch: 0.95 + Math.random() * 0.12 });
  } catch (e) {}
}

export function openGuideMenu(player) {
  if (!player?.isValid) return;
  playPageTurn(player);
  const form = new ActionFormData()
    .title(`${BOOK_MARKER}Ancient Abyss Codex §8v2.7.4`)
    .body(
      "Welcome, traveler.\n\n" +
      "This field tome covers the Spiral Abyss Ring, Abyssalite forging, calculated multi-noise biomes, Echo Dwellers, the Tri-Citadels, Boss Trophy Auras, and Herobrine.\n\n" +
      "Select any chapter on the right page to open it — or craft another Codex anytime with:\n  1× Book + 1× Lapis Lazuli\n\n" +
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

  const form = new ActionFormData()
    .title(`${BOOK_MARKER}${ch.pageTitle} (${idx + 1}/${CHAPTERS.length})`)
    .body(ch.body);

  const actions = [];
  if (idx > 0) {
    form.button(`← Prev: ${CHAPTERS[idx - 1].pageTitle}`, "textures/ui/codex_arrow_prev");
    actions.push(() => openChapterPage(player, idx - 1));
  }
  if (idx < CHAPTERS.length - 1) {
    form.button(`Next: ${CHAPTERS[idx + 1].pageTitle} →`, "textures/ui/codex_arrow_next");
    actions.push(() => openChapterPage(player, idx + 1));
  }
  form.button("Contents\n§8Return to cover spread", "textures/items/abyss_codex");
  actions.push(() => openGuideMenu(player));

  // Illustrated mod texture entries on the right parchment page (tapping re-opens cleanly)
  for (const [label, icon] of ch.gallery) {
    form.button(label, icon);
    actions.push(() => openChapterPage(player, idx));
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

    // Support Android "Place" / block right-click input with the Codex item too!
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
      if (!event.isFirstEvent) return;
      if (!isCodexItem(event.itemStack)) return;
      event.cancel = true;
      queueCodexOpen(event.player);
    });
  });
}
