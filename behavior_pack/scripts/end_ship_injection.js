// Phase 7: End Ship Null Core cache and guardian setup.
// Bedrock item frames are blocks, not minecraft:item_frame entities. Scan a small
// area around each End player, inspect the documented BlockItemFrameComponent,
// and only inject into a chest next to a frame that actually displays an Elytra.

import { world, system, ItemStack, BlockVolume } from "@minecraft/server";

const END_ID = "minecraft:the_end";
const FRAME_BLOCK_ID = "minecraft:frame";
const FRAME_COMPONENT_ID = "minecraft:item_frame";
const CHEST_ID = "minecraft:chest";
const SHULKER_ID = "minecraft:shulker";
const ELYTRA_ID = "minecraft:elytra";
const CORE_ID = "meridian:null_core";

const SCAN_RADIUS_XZ = 16;
const SCAN_RADIUS_Y = 8;
const SCAN_INTERVAL_TICKS = 60;
const FALLBACK_RADIUS_XZ = 12;
const FALLBACK_RADIUS_Y = 6;
const CHEST_SEARCH_XZ = 6;
const CHEST_SEARCH_Y = 3;

function frameKey(location) {
  return "meridian:end_ship_frame_" +
    Math.floor(location.x) + "_" +
    Math.floor(location.y) + "_" +
    Math.floor(location.z);
}

function findAdjacentChest(dimension, location) {
  // Vanilla End Ship treasure chests sit ~2-4 blocks away along the side walls,
  // not 1 block adjacent to the Elytra item frame. Search outward closest-first.
  let bestChest;
  let bestDistSq = Infinity;
  for (let dx = -CHEST_SEARCH_XZ; dx <= CHEST_SEARCH_XZ; dx++) {
    for (let dy = -CHEST_SEARCH_Y; dy <= CHEST_SEARCH_Y; dy++) {
      for (let dz = -CHEST_SEARCH_XZ; dz <= CHEST_SEARCH_XZ; dz++) {
        if (dx === 0 && dy === 0 && dz === 0) continue;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq >= bestDistSq) continue;
        try {
          const block = dimension.getBlock({
            x: location.x + dx,
            y: location.y + dy,
            z: location.z + dz
          });
          if (block?.typeId === CHEST_ID) {
            bestChest = block;
            bestDistSq = distSq;
          }
        } catch (error) {
          // Unloaded frame neighbors are skipped.
        }
      }
    }
  }
  return bestChest;
}

function ensureGuardian(dimension, location) {
  const existing = dimension.getEntities({
    type: SHULKER_ID,
    location: location,
    maxDistance: 1.25
  });
  if (existing.length > 0) {
    return true;
  }
  try {
    dimension.spawnEntity(SHULKER_ID, location);
    return true;
  } catch (error) {
    return false;
  }
}

function processElytraFrame(dimension, frameBlock) {
  const loc = frameBlock.location;
  const baseKey = frameKey(loc);
  const completeKey = baseKey + "_complete";
  const coreKey = baseKey + "_core";

  if (world.getDynamicProperty(completeKey)) {
    return;
  }

  let framedItem;
  try {
    framedItem = frameBlock.getComponent(FRAME_COMPONENT_ID)?.getFramedItem();
  } catch (error) {
    return;
  }
  if (framedItem?.typeId !== ELYTRA_ID) {
    return;
  }

  const chest = findAdjacentChest(dimension, loc);
  if (!chest) {
    return;
  }

  if (!world.getDynamicProperty(coreKey)) {
    const container = chest.getComponent("minecraft:inventory")?.container;
    if (!container) {
      return;
    }
    const emptySlot = container.firstEmptySlot();
    if (emptySlot === undefined) {
      return;
    }
    try {
      container.setItem(emptySlot, new ItemStack(CORE_ID, 4));
      world.setDynamicProperty(coreKey, true);
      dimension.playSound("block.amethyst_block.chime", chest.location, { volume: 1.0, pitch: 0.9 });
    } catch (error) {
      console.warn("[meridian] Could not insert Null Cores into End Ship chest: " + error);
      return;
    }
  }

  // Spawn at most one guardian at each flank; retry missing guardians on later scans.
  const left = { x: loc.x + 0.5 - 1.5, y: loc.y + 0.5, z: loc.z + 0.5 };
  const right = { x: loc.x + 0.5 + 1.5, y: loc.y + 0.5, z: loc.z + 0.5 };
  const leftReady = ensureGuardian(dimension, left);
  const rightReady = ensureGuardian(dimension, right);

  if (leftReady && rightReady) {
    world.setDynamicProperty(completeKey, true);
  }
}

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    let endDim;
    try {
      endDim = world.getDimension(END_ID);
    } catch (error) {
      return;
    }

    for (const player of world.getAllPlayers()) {
      if (player.dimension.id !== END_ID) {
        continue;
      }

      const center = player.location;
      const cx = Math.floor(center.x);
      const cy = Math.floor(center.y);
      const cz = Math.floor(center.z);

      // Fast native C++ block filter (~100x faster than iterating 18,513 getBlock calls)
      let foundFrames = false;
      try {
        const vol = new BlockVolume(
          { x: cx - SCAN_RADIUS_XZ, y: cy - SCAN_RADIUS_Y, z: cz - SCAN_RADIUS_XZ },
          { x: cx + SCAN_RADIUS_XZ, y: cy + SCAN_RADIUS_Y, z: cz + SCAN_RADIUS_XZ }
        );
        const matches = endDim.getBlocks(vol, { includeTypes: [FRAME_BLOCK_ID] }, true);
        foundFrames = true;
        for (const pos of matches.getBlockLocationIterator()) {
          try {
            const block = endDim.getBlock(pos);
            if (block?.typeId === FRAME_BLOCK_ID) processElytraFrame(endDim, block);
          } catch (err) {}
        }
      } catch (error) {
        foundFrames = false;
      }

      if (!foundFrames) {
        for (let x = cx - FALLBACK_RADIUS_XZ; x <= cx + FALLBACK_RADIUS_XZ; x++) {
          for (let y = cy - FALLBACK_RADIUS_Y; y <= cy + FALLBACK_RADIUS_Y; y++) {
            for (let z = cz - FALLBACK_RADIUS_XZ; z <= cz + FALLBACK_RADIUS_XZ; z++) {
              let block;
              try {
                block = endDim.getBlock({ x, y, z });
              } catch (error) {
                continue;
              }
              if (block?.typeId === FRAME_BLOCK_ID) {
                processElytraFrame(endDim, block);
              }
            }
          }
        }
      }
    }
  }, SCAN_INTERVAL_TICKS);
});
