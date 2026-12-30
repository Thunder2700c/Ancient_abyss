// behavior_pack/scripts/trade_handler.js
// Harmonic Barter v1.5.0 — 4 Villager-style Echo Dweller Professions!
// Echo Dwellers are evolved descendants of Overworld villagers who brought their
// trades, tools & building materials down before the connection was cut:
//   - Abyssal Mason: Overworld stone bricks, spruce, glass, slate, Void Lanterns
//   - Echo Gearsmith: Padded Treads, Echo Shards, Iron/Diamonds, Abyssal Slag
//   - Deep Apothecary: Golden Apples, Ender Pearls, Amethyst, Totem of Undying
//   - Relic Keeper: Abyssal Anchor, Resonant Core, Abyss Upgrade Smithing Template
import { EntityComponentTypes, GameMode, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import {
  registerDwellerInteractHandler,
  getTrust,
  getTrustTier,
  getDwellerRole,
  chime,
} from "./echo_dweller.js";

const ANY_WOOL = "minecraft:__any_wool__";

const PROFESSION_TRADES = {
  mason: {
    title: "§6§l⚒ Abyssal Mason",
    subtitle: "§7Trades salvaged Overworld masonry & Abyss slate",
    tiers: [
      {
        title: "16× Stone Bricks & Lanterns",
        buttonTitle: "§6Tier I — Overworld Masonry Bundle",
        icon: "textures/blocks/chiseled_abyssal_bricks",
        description: "4 Amethyst + 2 Wool → 16 Stone Bricks",
        costs: [
          { id: "minecraft:amethyst_shard", amount: 4, label: "Amethyst Shards" },
          { id: ANY_WOOL, amount: 2, label: "Wool (any colour)" },
        ],
        createReward: () => new ItemStack("minecraft:stone_bricks", 16),
      },
      {
        title: "4× Void Lanterns",
        buttonTitle: "§bTier II — 4× Void Lanterns",
        icon: "textures/blocks/void_lantern",
        description: "2 Echo Shards + 4 Polished Slate",
        costs: [
          { id: "minecraft:echo_shard", amount: 2, label: "Echo Shards" },
          { id: "meridian:polished_slate", amount: 4, label: "Polished Slate" },
        ],
        createReward: () => new ItemStack("meridian:void_lantern", 4),
      },
      {
        title: "16× Crying Obsidian",
        buttonTitle: "§5Tier III — 16× Crying Obsidian",
        icon: "textures/blocks/fractured_slate",
        description: "4 Echo Shards + 2 Abyssal Slag",
        costs: [
          { id: "minecraft:echo_shard", amount: 4, label: "Echo Shards" },
          { id: "meridian:abyssal_slag", amount: 2, label: "Abyssal Slag" },
        ],
        createReward: () => new ItemStack("minecraft:crying_obsidian", 16),
      },
    ],
  },
  gearsmith: {
    title: "§b§l⚔ Echo Gearsmith",
    subtitle: "§7Forges stealth boots, steel & Abyssal alloys",
    tiers: [
      {
        title: "Padded Treads",
        buttonTitle: "§bTier I — Padded Treads",
        icon: "textures/items/padded_treads",
        description: "4 Amethyst Shards + 2 Wool (any colour)",
        costs: [
          { id: "minecraft:amethyst_shard", amount: 4, label: "Amethyst Shards" },
          { id: ANY_WOOL, amount: 2, label: "Wool (any colour)" },
        ],
        createReward: () => {
          const boots = new ItemStack("meridian:padded_treads", 1);
          boots.nameTag = "§bPadded Treads";
          boots.setLore([
            "Scripted passive ability.",
            "Grants Speed I while sneaking.",
            "Ancient Abyss AI tag while worn.",
            "Does not suppress vanilla sculk sensors.",
          ]);
          return boots;
        },
      },
      {
        title: "4× Diamonds",
        buttonTitle: "§3Tier II — 4× Salvaged Diamonds",
        icon: "textures/items/abyssal_slag",
        description: "3 Echo Shards + 6 Gold Ingots",
        costs: [
          { id: "minecraft:echo_shard", amount: 3, label: "Echo Shards" },
          { id: "minecraft:gold_ingot", amount: 6, label: "Gold Ingots" },
        ],
        createReward: () => new ItemStack("minecraft:diamond", 4),
      },
      {
        title: "2× Abyssalite Ingots",
        buttonTitle: "§dTier III — 2× Abyssalite Ingots",
        icon: "textures/items/abyssalite_ingot",
        description: "6 Echo Shards + 2 Abyssal Slag + 4 Gold",
        costs: [
          { id: "minecraft:echo_shard", amount: 6, label: "Echo Shards" },
          { id: "meridian:abyssal_slag", amount: 2, label: "Abyssal Slag" },
          { id: "minecraft:gold_ingot", amount: 4, label: "Gold Ingots" },
        ],
        createReward: () => new ItemStack("meridian:abyssalite_ingot", 2),
      },
    ],
  },
  apothecary: {
    title: "§d§l✦ Deep Apothecary",
    subtitle: "§7Preserves Golden Apples, pearls & life wards",
    tiers: [
      {
        title: "4× Golden Apples",
        buttonTitle: "§eTier I — 4× Golden Apples",
        icon: "textures/items/raw_abyssal_silt",
        description: "4 Amethyst Shards + 2 Gold Ingots",
        costs: [
          { id: "minecraft:amethyst_shard", amount: 4, label: "Amethyst Shards" },
          { id: "minecraft:gold_ingot", amount: 2, label: "Gold Ingots" },
        ],
        createReward: () => new ItemStack("minecraft:golden_apple", 4),
      },
      {
        title: "6× Ender Pearls",
        buttonTitle: "§5Tier II — 6× Ender Pearls",
        icon: "textures/items/void_pearl",
        description: "3 Echo Shards + 4 Amethyst Shards",
        costs: [
          { id: "minecraft:echo_shard", amount: 3, label: "Echo Shards" },
          { id: "minecraft:amethyst_shard", amount: 4, label: "Amethyst Shards" },
        ],
        createReward: () => new ItemStack("minecraft:ender_pearl", 6),
      },
      {
        title: "Totem of Undying",
        buttonTitle: "§6Tier III — Totem of Undying",
        icon: "textures/items/resonant_core",
        description: "1 Resonant Core + 4 Gold Ingots",
        costs: [
          { id: "meridian:resonant_core", amount: 1, label: "Resonant Core" },
          { id: "minecraft:gold_ingot", amount: 4, label: "Gold Ingots" },
        ],
        createReward: () => new ItemStack("minecraft:totem_of_undying", 1),
      },
    ],
  },
  relic: {
    title: "§5§l✧ Relic Keeper",
    subtitle: "§7Guards ancient templates, anchors & echoes",
    tiers: [
      {
        title: "3× Echo Shards",
        buttonTitle: "§bTier I — 3× Echo Shards",
        icon: "textures/items/resonant_core",
        description: "6 Amethyst Shards + 2 Wool",
        costs: [
          { id: "minecraft:amethyst_shard", amount: 6, label: "Amethyst Shards" },
          { id: ANY_WOOL, amount: 2, label: "Wool (any colour)" },
        ],
        createReward: () => new ItemStack("minecraft:echo_shard", 3),
      },
      {
        title: "Abyssal Anchor",
        buttonTitle: "§3Tier II — Abyssal Anchor",
        icon: "textures/items/abyssal_anchor",
        description: "1 Calibrated Sculk Sensor + 4 Echo Shards",
        costs: [
          { id: "minecraft:calibrated_sculk_sensor", amount: 1, label: "Calibrated Sculk Sensor" },
          { id: "minecraft:echo_shard", amount: 4, label: "Echo Shards" },
        ],
        createReward: () => new ItemStack("meridian:abyssal_anchor", 1),
      },
      {
        title: "Abyss Upgrade Smithing Template",
        buttonTitle: "§dTier III — Abyss Upgrade Template",
        icon: "textures/items/abyss_upgrade_smithing_template",
        description: "1 Resonant Core + 16 Crying Obsidian",
        costs: [
          { id: "meridian:resonant_core", amount: 1, label: "Resonant Core" },
          { id: "minecraft:crying_obsidian", amount: 16, label: "Crying Obsidian" },
        ],
        createReward: () => new ItemStack("meridian:abyss_upgrade_smithing_template", 1),
      },
    ],
  },
};

function getInventory(player) { return player.getComponent(EntityComponentTypes.Inventory)?.container; }
function isCreative(player) { return player.getGameMode() === GameMode.Creative; }
function isWool(typeId) { return typeId.startsWith("minecraft:") && typeId.endsWith("_wool"); }
function matchesCost(typeId, costId) { return costId === ANY_WOOL ? isWool(typeId) : typeId === costId; }

function trustBar(trust) {
  const filled = Math.max(0, Math.min(10, Math.round(trust / 10)));
  return "§b" + "█".repeat(filled) + "§8" + "░".repeat(10 - filled);
}

function countCost(container, cost) {
  let total = 0;
  for (let slot = 0; slot < container.size; slot++) {
    const stack = container.getItem(slot);
    if (stack && matchesCost(stack.typeId, cost.id)) total += stack.amount;
  }
  return total;
}

function getMissingCosts(container, costs) {
  const missing = [];
  for (const cost of costs) {
    const amount = cost.amount - countCost(container, cost);
    if (amount > 0) missing.push(amount + " " + cost.label);
  }
  return missing;
}

function snapshotInventory(container) {
  const snapshot = [];
  for (let slot = 0; slot < container.size; slot++) {
    const stack = container.getItem(slot);
    snapshot.push(stack ? stack.clone() : undefined);
  }
  return snapshot;
}

function restoreInventory(container, snapshot) {
  for (let slot = 0; slot < snapshot.length; slot++) container.setItem(slot, snapshot[slot]);
}

function consumeCosts(container, costs) {
  const snapshot = snapshotInventory(container);
  try {
    for (const cost of costs) {
      let remaining = cost.amount;
      for (let slot = 0; slot < container.size && remaining > 0; slot++) {
        const stack = container.getItem(slot);
        if (!stack || !matchesCost(stack.typeId, cost.id)) continue;
        const take = Math.min(stack.amount, remaining);
        remaining -= take;
        if (take === stack.amount) container.setItem(slot, undefined);
        else {
          const updated = stack.clone();
          updated.amount -= take;
          container.setItem(slot, updated);
        }
      }
      if (remaining > 0) {
        restoreInventory(container, snapshot);
        return undefined;
      }
    }
    return snapshot;
  } catch (error) {
    try { restoreInventory(container, snapshot); } catch (restoreError) {}
    throw error;
  }
}

function showTradeResult(player, message, success) {
  const prefix = success ? "§b[Harmonic Barter]§r " : "§c[Harmonic Barter]§r ";
  try { player.sendMessage(prefix + message); } catch (e) {}
}

function requiredTrust(tierIndex) { return tierIndex === 0 ? 0 : tierIndex === 1 ? 10 : 25; }

function executeTrade(player, role, tierIndex) {
  if (!player?.isValid) return;
  const prof = PROFESSION_TRADES[role] ?? PROFESSION_TRADES.relic;
  const tier = prof.tiers[tierIndex];
  if (!tier) return;
  const trust = getTrust(player);
  const required = requiredTrust(tierIndex);
  if (trust < required) {
    showTradeResult(player, `Requires ${required} Echo Dweller trust (current: ${trust}).`, false);
    return;
  }
  const container = getInventory(player);
  if (!container) {
    showTradeResult(player, "Your inventory is unavailable.", false);
    return;
  }
  const creative = isCreative(player);
  const missing = creative ? [] : getMissingCosts(container, tier.costs);
  if (missing.length > 0) {
    showTradeResult(player, "Missing: " + missing.join(", ") + ".", false);
    return;
  }

  let reward;
  try { reward = tier.createReward(); } catch (error) {
    showTradeResult(player, "Could not create reward. No materials were consumed.", false);
    return;
  }

  let snapshot;
  if (!creative) {
    try { snapshot = consumeCosts(container, tier.costs); } catch (error) {
      showTradeResult(player, "Could not reserve materials. Trade cancelled.", false);
      return;
    }
    if (!snapshot) {
      showTradeResult(player, "Inventory changed before completion. Nothing consumed.", false);
      return;
    }
  }

  try {
    const remainder = container.addItem(reward);
    if (remainder) {
      if (snapshot) restoreInventory(container, snapshot);
      showTradeResult(player, "No inventory space. Materials restored.", false);
      return;
    }
  } catch (error) {
    if (snapshot) {
      try { restoreInventory(container, snapshot); } catch (restoreError) {}
    }
    showTradeResult(player, "Trade failed; inventory restored.", false);
    return;
  }

  try {
    chime(player.dimension, player.location, 1.5);
    player.dimension.spawnParticle("minecraft:totem_particle", {
      x: player.location.x,
      y: player.location.y + 1.2,
      z: player.location.z,
    });
  } catch (e) {}
  showTradeResult(player, "Trade complete: §f" + tier.title + "§b!", true);
}

function openTrustGuide(player, role) {
  if (!player?.isValid) return;
  const trust = getTrust(player);
  const form = new ActionFormData()
    .title("§b♪ Echo Dweller Trust & Lore")
    .body(
      `Trust: ${trustBar(trust)} §f${trust}/100 §7(Tier ${getTrustTier(player)})\n\n` +
      "§7The Echo Dwellers are descendants of Overworld villagers stranded here when the portal closed. Each carries one of 4 trades: §6Mason§7, §bGearsmith§7, §dApothecary§7, or §5Relic Keeper§7.\n\n" +
      "§fWays to raise Harmonic Trust:\n" +
      "§d• Amethyst Shard §7→ +1 trust (Pylon or Dweller)\n" +
      "§b• Echo Shard §7→ +2 trust (Pylon or Dweller)\n" +
      "§f• Any Wool §7→ +0.5 trust\n" +
      "§3• Sneak-break sculk in the Abyss §7→ +1 trust\n" +
      "§3• Heal a Resonant Warden §7→ +1 / +2 trust\n\n" +
      "§8Tip: Kill the 3 Mages (Tectonic, Frost, Void) for 3 Sigil Pearls → craft a §fConvergence Pearl§8 to reach the locked Threshold!"
    )
    .button("§7← Back to Barter");
  form.show(player).then(() => openTradeMenu(player, role)).catch(() => {});
}

function openTradeMenu(player, role) {
  if (!player?.isValid) return;
  const prof = PROFESSION_TRADES[role] ?? PROFESSION_TRADES.relic;
  const container = getInventory(player);
  const creative = isCreative(player);
  const trust = getTrust(player);
  const tierNum = getTrustTier(player);
  const form = new ActionFormData()
    .title(prof.title)
    .body(
      `${prof.subtitle}\n` +
      `§7Trust: ${trustBar(trust)} §f${trust}/100  §3[TIER ${tierNum}]\n` +
      "§8Tier II unlocks at 10 trust • Tier III at 25 trust"
    );

  for (let index = 0; index < prof.tiers.length; index++) {
    const tier = prof.tiers[index];
    const required = requiredTrust(index);
    let status = trust < required ? `§c🔒 Locked (${required} trust)` : "§cInventory unavailable";
    if (trust >= required && creative) status = "§a✓ Creative — free";
    else if (trust >= required && container) {
      const missing = getMissingCosts(container, tier.costs);
      status = missing.length === 0 ? "§a✓ Ready to trade" : `§cMissing ${missing.join(", ")}`;
    }
    form.button(`${tier.buttonTitle}\n§7${tier.description}  ${status}`, tier.icon);
  }
  form.button("§eTrust Guide & Lore\n§84 professions & 3-Pearl quest", "textures/items/convergence_pearl");

  form.show(player).then((response) => {
    if (response.canceled || response.selection === undefined) return;
    if (response.selection === prof.tiers.length) openTrustGuide(player, role);
    else executeTrade(player, role, response.selection);
  }).catch(() => {
    showTradeResult(player, "Could not open trade screen. Close other forms and retry.", false);
  });
}

registerDwellerInteractHandler((player, dweller, item) => {
  const donation = item?.typeId === "minecraft:amethyst_shard" ||
    item?.typeId === "minecraft:echo_shard" || isWool(item?.typeId ?? "");
  if (donation && !player.isSneaking) return false;
  const role = getDwellerRole(dweller);
  openTradeMenu(player, role);
  return true;
});
