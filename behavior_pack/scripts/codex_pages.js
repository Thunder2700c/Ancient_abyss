// behavior_pack/scripts/codex_pages.js
// Single source of truth for Codex recipe pages & square item/block icons.

export const BLOCK_RECIPES = [
  {
    id: "sculk_altar",
    name: "Sculk Altar",
    subtitle: "Portal bottom keystone",
    icon: "textures/blocks/sculk_altar_top",
    station: "§1Crafting Table (3×3)",
    notes:
      "§35× Chiseled Deepslate§r\n" +
      "§33× Sculk§r\n" +
      "§31× Echo Shard§r\n" +
      "§8Yields 1× Sculk Altar",
    items: [
      ["§3Sculk Altar", "textures/blocks/sculk_altar_side"],
      ["§5Abyssal Portal", "textures/ui/codex_icon_abyssal_portal"],
      ["§3Null Core (×4)", "textures/items/null_core"],
    ],
  },
  {
    id: "resonance_cocoon",
    name: "Resonance Cocoon",
    subtitle: "Abyss respawn anchor",
    icon: "textures/blocks/resonance_cocoon_active",
    station: "§1Crafting Table (3×3)",
    notes:
      "§33× Black Wool§r · §32× Crying Obsidian§r\n" +
      "§31× Calibrated Sculk Sensor§r\n" +
      "§32× Chiseled Deepslate§r · §31× Raw Silt§r\n" +
      "§2Fuel with 4× Echo Shards to bind.§r",
    items: [
      ["§3Lit Cocoon", "textures/blocks/resonance_cocoon_active"],
      ["§3Unlit Cocoon", "textures/blocks/resonance_cocoon_base"],
      ["§3Raw Abyssal Silt", "textures/items/raw_abyssal_silt"],
    ],
  },
  {
    id: "resonance_ward",
    name: "Resonance Ward",
    subtitle: "Quiets Warden vibrations",
    icon: "textures/blocks/resonance_ward_side",
    station: "§1Crafting Table (3×3)",
    notes:
      "§34× Amethyst Shard§r · §34× Black Wool§r\n" +
      "§31× Calibrated Sculk Sensor§r\n" +
      "§8Dampens nearby vibrations.§r",
    items: [
      ["§3Ward Side", "textures/blocks/resonance_ward_side"],
      ["§3Ward Top", "textures/blocks/resonance_ward_top"],
    ],
  },
  {
    id: "gloomstone",
    name: "Gloomstone",
    subtitle: "4× glowing Abyss stone",
    icon: "textures/blocks/gloomstone",
    station: "§1Crafting Table (3×3)",
    notes:
      "§34× Crying Obsidian§r · §34× Sculk§r\n" +
      "§31× Echo Shard§r\n" +
      "§8Yields 4× Gloomstone.§r",
    items: [
      ["§3Gloomstone ×4", "textures/blocks/gloomstone"],
    ],
  },
  {
    id: "void_lantern",
    name: "Void Lantern",
    subtitle: "Cold Abyss lantern",
    icon: "textures/blocks/void_lantern",
    station: "§1Crafting Table (Shapeless)",
    notes:
      "§31× Lantern§r + §31× Echo Shard§r\n" +
      "§8Steady teal light for deep camps.§r",
    items: [
      ["§3Void Lantern", "textures/blocks/void_lantern"],
    ],
  },
  {
    id: "gloom_planks",
    name: "Gloom Planks",
    subtitle: "4× planks per root",
    icon: "textures/blocks/gloom_planks",
    station: "§1Crafting Table (Shapeless)",
    notes:
      "§31× Petrified Gloom Roots§r → §34× Planks§r\n" +
      "§8Also crafts Slabs (3 across) & Stairs.§r",
    items: [
      ["§3Gloom Roots", "textures/blocks/petrified_gloom_roots_side"],
      ["§3Gloom Planks", "textures/blocks/gloom_planks"],
    ],
  },
  {
    id: "gloom_door",
    name: "Gloom Door",
    subtitle: "3× heavy timber doors",
    icon: "textures/items/gloom_door",
    station: "§1Crafting Table (3×2)",
    notes:
      "§36× Gloom Planks§r → §33× Gloom Doors§r\n" +
      "§8Tap either half to swing open or shut.§r",
    items: [
      ["§3Gloom Door", "textures/items/gloom_door"],
      ["§3Gloom Planks", "textures/blocks/gloom_planks"],
      ["§3Upper Panel", "textures/blocks/gloom_door_upper"],
      ["§3Lower Panel", "textures/blocks/gloom_door_lower"],
    ],
  },
  {
    id: "gloom_stick",
    name: "Gloom Stick",
    subtitle: "4× petrified wood rods",
    icon: "textures/items/gloom_stick",
    station: "§1Crafting Table (2×1)",
    notes:
      "§32× Gloom Planks§r → §34× Gloom Sticks§r",
    items: [
      ["§3Gloom Stick", "textures/items/gloom_stick"],
      ["§3Gloom Planks", "textures/blocks/gloom_planks"],
    ],
  },
  {
    id: "slate_blocks",
    name: "Slate & Bricks",
    subtitle: "Fractured, Polished, Chiseled",
    icon: "textures/blocks/chiseled_abyssal_bricks",
    station: "§1Crafting / Stonecutter",
    notes:
      "§3Fractured:§r 3× Cobbled Deepslate\n" +
      "§3Polished:§r 2×2 Fractured Slate\n" +
      "§3Chiseled:§r 2× Polished Slabs stacked",
    items: [
      ["§3Fractured Slate", "textures/blocks/fractured_slate"],
      ["§3Polished Slate", "textures/blocks/polished_slate"],
      ["§3Chiseled Bricks", "textures/blocks/chiseled_abyssal_bricks"],
    ],
  },
  {
    id: "abyss_codex",
    name: "Abyss Codex",
    subtitle: "Book + Lapis Lazuli",
    icon: "textures/items/abyss_codex",
    station: "§1Crafting Table (Shapeless)",
    notes:
      "§31× Book§r + §31× Lapis Lazuli§r\n" +
      "§8Lost yours? Craft another anytime.§r",
    items: [
      ["§5Abyss Codex", "textures/items/abyss_codex"],
      ["§3Book", "textures/items/book_normal"],
      ["§3Lapis Lazuli", "textures/items/dye_powder_blue"],
    ],
  },
  {
    id: "convergence_pearl",
    name: "Convergence Pearl",
    subtitle: "Key to Iron Threshold",
    icon: "textures/items/convergence_pearl",
    station: "§1Crafting Table (Shapeless)",
    notes:
      "§6Tectonic§r + §3Cryo§r + §5Void Pearl§r\n" +
      "§8Reusable key to the Broken Survivor. Grants a §3Return Seal§8 upon arrival.§r",
    items: [
      ["§6Tectonic Pearl", "textures/items/tectonic_pearl"],
      ["§3Cryo Pearl", "textures/items/frost_pearl"],
      ["§5Void Pearl", "textures/items/void_pearl"],
      ["§6Convergence Pearl", "textures/items/convergence_pearl"],
      ["§3Return Seal", "textures/items/threshold_return_seal"],
    ],
  },
];

export const FORGING_RECIPES = [
  {
    id: "abyssal_slag",
    name: "Abyssal Slag",
    subtitle: "Smelt Raw Abyssal Silt",
    icon: "textures/items/abyssal_slag",
    station: "§1Blast Furnace / Furnace",
    notes:
      "Mine §3Raw Abyssal Silt§r from deep ores in any Abyss biome, then smelt it into §3Abyssal Slag§r.",
    items: [
      ["§3Raw Abyssal Silt", "textures/items/raw_abyssal_silt"],
      ["§3Abyssal Slag", "textures/items/abyssal_slag"],
      ["§3Garden Ore", "textures/blocks/abyssalite_ore_garden"],
      ["§3Caldera Ore", "textures/blocks/abyssalite_ore_caldera"],
    ],
  },
  {
    id: "abyssalite_ingot",
    name: "Abyssalite Ingot",
    subtitle: "Slag + Gold + Crying Obs.",
    icon: "textures/items/abyssalite_ingot",
    station: "§1Crafting Table (Shapeless)",
    notes:
      "§31× Abyssal Slag§r + §62× Gold Ingot§r\n" +
      "+ §52× Crying Obsidian§r\n" +
      "§8Forges 1× Abyssalite Ingot.§r",
    items: [
      ["§3Abyssal Slag", "textures/items/abyssal_slag"],
      ["§3Abyssalite Ingot", "textures/items/abyssalite_ingot"],
    ],
  },
  {
    id: "template_dup",
    name: "Smithing Template",
    subtitle: "Clone Abyss Template",
    icon: "textures/items/abyss_upgrade_smithing_template",
    station: "§1Crafting Table (3×3)",
    notes:
      "§37× Fractured Slate§r + §31× Template§r\n" +
      "+ §51× Crying Obsidian§r\n" +
      "§8Yields 2× Abyss Templates.§r",
    items: [
      ["§3Abyss Template", "textures/items/abyss_upgrade_smithing_template"],
      ["§3Fractured Slate", "textures/blocks/fractured_slate"],
    ],
  },
  {
    id: "smithing_weapons",
    name: "Weapons & Tools",
    subtitle: "Upgrade Netherite gear",
    icon: "textures/items/abyssalite_sword",
    station: "§1Smithing Table",
    notes:
      "§3Template§r + §8Netherite§r + §3Ingot§r\n" +
      "§4Pierces Herobrine's 95% Barrier!§r",
    items: [
      ["§3Abyss Sword", "textures/items/abyssalite_sword"],
      ["§3Abyss Pickaxe", "textures/items/abyssalite_pickaxe"],
      ["§3Abyss Axe", "textures/items/abyssalite_axe"],
      ["§3Abyss Shovel", "textures/items/abyssalite_shovel"],
      ["§3Abyss Hoe", "textures/items/abyssalite_hoe"],
      ["§8Netherite Base", "textures/items/netherite_sword"],
    ],
  },
  {
    id: "smithing_armor",
    name: "Abyssalite Armor",
    subtitle: "Full set saves from void",
    icon: "textures/items/abyssalite_chestplate",
    station: "§1Smithing Table",
    notes:
      "§3Template§r + §8Netherite§r + §3Ingot§r\n" +
      "§2Full set triggers Void Tether below Y = -70.§r",
    items: [
      ["§3Abyss Helmet", "textures/items/abyssalite_helmet"],
      ["§3Abyss Chest", "textures/items/abyssalite_chestplate"],
      ["§3Abyss Legs", "textures/items/abyssalite_leggings"],
      ["§3Abyss Boots", "textures/items/abyssalite_boots"],
      ["§3Abyss Ingot", "textures/items/abyssalite_ingot"],
    ],
  },
];
