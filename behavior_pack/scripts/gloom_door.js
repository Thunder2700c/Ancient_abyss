// behavior_pack/scripts/gloom_door.js
// Bedrock 1.26 Block Custom Component v2 (meridian:gloom_door_interact).
// Handles BOTH native block.getParts() AND a safe y+1 / y-1 sibling fallback so
// doors placed by scripts, older worlds, or multi-block edges always open & close cleanly.

import { system } from "@minecraft/server";

const DOOR_ID = "meridian:gloom_door";
const OPEN_STATE = "meridian:door_open";

function collectDoorParts(block) {
  const seen = new Set();
  const out = [];
  const push = (b) => {
    if (!b || b.typeId !== DOOR_ID) return;
    const key = `${b.location.x},${b.location.y},${b.location.z}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(b);
  };

  try {
    const parts = block.getParts?.();
    if (Array.isArray(parts) && parts.length > 0) {
      for (const p of parts) push(p);
    }
  } catch (e) {}

  // Always check y+1 / y-1 fallback for doors placed without multi_block link metadata
  push(block);
  const dim = block.dimension;
  const { x, y, z } = block.location;
  for (const dy of [1, -1]) {
    try {
      push(dim.getBlock({ x, y: y + dy, z }));
    } catch (e) {}
  }
  return out;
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
    } catch (e) {
      console.warn("[meridian] Failed to toggle gloom_door at " +
        `${part.location.x},${part.location.y},${part.location.z}: ` + e);
    }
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
