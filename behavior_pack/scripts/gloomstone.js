// behavior_pack/scripts/gloomstone.js
// Soft subterranean bioluminescence — replaces old Darkness blackout aura that made
// riverbanks, wayshrines & the Earth Citadel completely unreadable without torches.
// Gloomstone now emits calm ambient blue spores (plus light_emission: 9 in block JSON).

import { world, system } from "@minecraft/server";

const GLOOMSTONE_ID = "meridian:gloomstone";

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      try {
        const loc = player.location;
        const dim = player.dimension;
        const px = Math.floor(loc.x);
        const py = Math.floor(loc.y);
        const pz = Math.floor(loc.z);
        let emitted = 0;

        for (let dx = -3; dx <= 3 && emitted < 2; dx += 2) {
          for (let dy = -2; dy <= 2 && emitted < 2; dy += 2) {
            for (let dz = -3; dz <= 3 && emitted < 2; dz += 2) {
              const block = dim.getBlock({ x: px + dx, y: py + dy, z: pz + dz });
              if (block?.typeId === GLOOMSTONE_ID) {
                dim.spawnParticle("meridian:marine_snow", {
                  x: px + dx + 0.5,
                  y: py + dy + 1.1,
                  z: pz + dz + 0.5,
                });
                emitted += 1;
              }
            }
          }
        }
      } catch (error) {}
    }
  }, 40);
});
