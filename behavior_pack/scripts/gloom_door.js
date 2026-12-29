// behavior_pack/scripts/gloom_door.js
// Upgraded to Bedrock 1.26 Block Custom Component v2 (meridian:gloom_door_interact).
// Handles BOTH native block.getParts() AND a safe y+1 / y-1 sibling fallback so
// doors placed by scripts, older worlds, or multi-block edges always open & close cleanly.

import { system } from "@minecraft/server";

const DOOR_ID = "meridian:gloom_door";
const OPEN_STATE = "meridian:door_open";

function collectDoorParts(block) {
  try {
    const parts = block.getParts?.();
    if (Array.isArray(parts) && parts.length > 0) {
      return parts.filter((p) => p && p.typeId === DOOR_ID);
    }
  } catch (e) {}

  // Fallback for doors placed without multi_block link metadata
  const found = [block];
  const dim = block.dimension;
  const { x, y, z } = block.location;
  for (const dy of [1, -1]) {
    try {
      const nb = dim.getBlock({ x, y: y + dy, z });
      if (nb && nb.typeId === DOOR_ID) found.push(nb);
    } catch (e) {}
  }
  return found;
}

function toggleGloomDoor(block) {
  if (!block || block.typeId !== DOOR_ID) return;
  const parts = collectDoorParts(block);
  if (parts.length === 0) return;

  const nextOpen = block.permutation.getState(OPEN_STATE) !== true;
  let changed = 0;
  for (const part of parts) {
    try {
      part.setPermutation(part.permutation.withState(OPEN_STATE, nextOpen));
      changed += 1;
    } catch (e) {}
  }

  if (changed > 0) {
    try {
      block.dimension.playSound(
        nextOpen ? "open.wooden_door" : "close.wooden_door",
        block.location,
        { volume: 1.0, pitch: nextOpen ? 0.92 : 0.85 }
      );
    } catch (e) {}
  }
}

export function registerGloomDoorComponent(blockComponentRegistry) {
  blockComponentRegistry.registerCustomComponent("meridian:gloom_door_interact", {
    onPlayerInteract(event) {
      const { block } = event;
      if (!block || block.typeId !== DOOR_ID) return;
      system.run(() => toggleGloomDoor(block));
    },
  });
}
