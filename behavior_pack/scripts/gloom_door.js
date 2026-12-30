import { system, BlockPermutation } from "@minecraft/server";

const DOOR_ID = "meridian:gloom_door";
const UPPER_STATE = "meridian:upper_bit";
const OPEN_STATE = "meridian:door_open";
const DIR_STATE = "minecraft:cardinal_direction";

const REPLACEABLE = new Set([
  "minecraft:air",
  "minecraft:water",
  "minecraft:flowing_water",
  "minecraft:short_grass",
  "minecraft:tall_grass",
  "minecraft:fern",
  "minecraft:snow_layer",
  "minecraft:vine",
  "minecraft:glow_lichen"
]);

// Prevents Bedrock from firing onPlayerInteract twice in the same click (open -> instant close)
const lastToggleTick = new Map();

function canReplace(block) {
  if (!block) return false;
  return block.isAir || REPLACEABLE.has(block.typeId);
}

function doorKey(block) {
  const isUpper = block.permutation.getState(UPPER_STATE) === true;
  const baseY = isUpper ? block.location.y - 1 : block.location.y;
  return `${block.dimension.id}:${block.location.x},${baseY},${block.location.z}`;
}

function toggleGloomDoor(block) {
  if (!block || block.typeId !== DOOR_ID) return;

  const key = doorKey(block);
  const now = system.currentTick;
  const prev = lastToggleTick.get(key) ?? -999;
  if (now - prev < 4) return;
  lastToggleTick.set(key, now);

  const perm = block.permutation;
  const isUpper = perm.getState(UPPER_STATE) === true;
  const nextOpen = perm.getState(OPEN_STATE) !== true;

  let partner = null;
  try {
    partner = isUpper ? block.below(1) : block.above(1);
  } catch {}

  try {
    block.setPermutation(perm.withState(OPEN_STATE, nextOpen));
  } catch (e) {
    console.warn(`[meridian] gloom_door toggle failed: ${e}`);
    return;
  }

  if (partner && partner.typeId === DOOR_ID) {
    try {
      partner.setPermutation(partner.permutation.withState(OPEN_STATE, nextOpen));
    } catch {}
  }

  try {
    block.dimension.playSound(
      nextOpen ? "open.wooden_door" : "close.wooden_door",
      block.location,
      { volume: 1.0, pitch: nextOpen ? 0.92 : 0.85 }
    );
  } catch {}
}

export function registerGloomDoorComponent(blockComponentRegistry) {
  blockComponentRegistry.registerCustomComponent("meridian:gloom_door_interact", {
    beforeOnPlayerPlace(event) {
      try {
        const above = event.block.above(1);
        if (!canReplace(above)) {
          event.cancel = true;
        }
      } catch {
        event.cancel = true;
      }
    },

    onPlace(event) {
      const { block } = event;
      if (!block || block.typeId !== DOOR_ID) return;

      const perm = block.permutation;
      if (perm.getState(UPPER_STATE) === true) return;

      let above = null;
      try {
        above = block.above(1);
      } catch {
        return;
      }

      // Only spawn upper half when the space above is empty (never re-runs during open/close toggles)
      if (!canReplace(above)) return;

      const dir = perm.getState(DIR_STATE) ?? "south";
      const isOpen = perm.getState(OPEN_STATE) === true;

      try {
        above.setPermutation(
          BlockPermutation.resolve(DOOR_ID, {
            [DIR_STATE]: dir,
            [UPPER_STATE]: true,
            [OPEN_STATE]: isOpen
          })
        );
      } catch (e) {
        console.warn(`[meridian] Failed to place gloom_door upper half: ${e}`);
      }
    },

    onPlayerInteract(event) {
      const { block } = event;
      if (!block || block.typeId !== DOOR_ID) return;
      toggleGloomDoor(block);
    },

    onBreak(event) {
      const { block, dimension, brokenBlockPermutation } = event;
      if (!brokenBlockPermutation || brokenBlockPermutation.type.id !== DOOR_ID) return;

      const wasUpper = brokenBlockPermutation.getState(UPPER_STATE) === true;
      const partnerLoc = {
        x: block.location.x,
        y: block.location.y + (wasUpper ? -1 : 1),
        z: block.location.z
      };

      system.run(() => {
        try {
          const partner = dimension.getBlock(partnerLoc);
          if (partner && partner.typeId === DOOR_ID) {
            const partnerIsUpper = partner.permutation.getState(UPPER_STATE) === true;
            if (partnerIsUpper !== wasUpper) {
              partner.setType("minecraft:air");
            }
          }
        } catch {}
      });
    }
  });
}
