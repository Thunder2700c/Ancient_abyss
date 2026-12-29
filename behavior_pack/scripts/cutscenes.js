// behavior_pack/scripts/cutscenes.js
// Real in-engine flying-camera movie cutscenes using Bedrock's Script API camera system.
// Always schedules a hard safety clear() timer and guards every camera call in try/catch
// so players without Creator Cameras enabled (or mid-combat disconnects) never get stuck!

import { world, system, EasingType } from "@minecraft/server";

const activeCutscenes = new Map();

function safeClearCamera(player) {
  try {
    if (player?.isValid) player.camera.clear();
  } catch (e) {}
  if (player?.id) activeCutscenes.delete(player.id);
}

function playSequence(player, shots, totalTicks) {
  if (!player?.isValid) return;
  // Cancel any prior cutscene timer for this player
  const prev = activeCutscenes.get(player.id);
  if (prev) {
    for (const tid of prev) {
      try { system.clearRun(tid); } catch (e) {}
    }
  }
  const timers = [];
  activeCutscenes.set(player.id, timers);

  for (const shot of shots) {
    const t = system.runTimeout(() => {
      if (!player.isValid) return;
      try {
        if (shot.fade) {
          player.camera.fade({
            fadeTime: shot.fade,
            fadeColor: shot.fadeColor ?? { red: 0, green: 0, blue: 0 },
          });
        }
        if (shot.location && shot.facingLocation) {
          player.camera.setCamera("minecraft:free", {
            location: shot.location,
            facingLocation: shot.facingLocation,
            easeOptions: shot.ease ?? { easeTime: shot.easeTime ?? 1.8, easeType: EasingType.InOutSine },
          });
        }
        if (shot.title) {
          player.onScreenDisplay.setTitle(shot.title, {
            subtitle: shot.subtitle ?? "",
            fadeInDuration: 10,
            stayDuration: 55,
            fadeOutDuration: 14,
          });
        }
        if (shot.sound) {
          player.playSound(shot.sound, { volume: shot.volume ?? 1.1, pitch: shot.pitch ?? 0.8 });
        }
      } catch (e) {
        // If Creator Camera isn't toggled on, fail silently & keep titles/audio working
      }
    }, shot.delay ?? 0);
    timers.push(t);
  }

  // Guaranteed safety camera release so nobody can EVER be stuck in free-cam
  timers.push(system.runTimeout(() => safeClearCamera(player), totalTicks));
}

export function playAbyssArrivalCutscene(player, center) {
  const { x, y, z } = center;
  playSequence(player, [
    {
      delay: 0,
      fade: { fadeInTime: 0.35, holdTime: 0.25, fadeOutTime: 0.6 },
      location: { x: x - 12, y: y + 12, z: z + 14 },
      facingLocation: { x, y: y + 2, z: z - 2 },
      easeTime: 0.2,
      title: "§3§lTHE ANCIENT ABYSS",
      subtitle: "§7Beneath the world, silence remembers.",
      sound: "mob.warden.emerge",
      pitch: 0.65,
    },
    {
      delay: 38,
      location: { x: x + 10, y: y + 5, z: z + 8 },
      facingLocation: { x, y: y + 2, z: z - 4 },
      easeTime: 2.0,
    },
  ], 92);
}

export function playSurvivorArenaCutscene(player, center) {
  const { x, y, z } = center;
  playSequence(player, [
    {
      delay: 0,
      fade: { fadeInTime: 0.25, holdTime: 0.2, fadeOutTime: 0.5 },
      location: { x: x - 18, y: y + 14, z: z + 22 },
      facingLocation: { x, y: y + 2, z: z - 6 },
      easeTime: 0.2,
      title: "§c§lTHE IRON THRESHOLD",
      subtitle: "§760×60 Sanctuary — Save your spawn at the Cocoon.",
      sound: "mob.warden.heartbeat",
      pitch: 0.72,
    },
    {
      delay: 42,
      location: { x: x + 8, y: y + 4, z: z + 10 },
      facingLocation: { x, y: y + 1.5, z },
      easeTime: 2.0,
    },
  ], 96);
}

export function playGateUnsealCutscene(player, gateCenter) {
  const { x, y, z } = gateCenter;
  playSequence(player, [
    {
      delay: 0,
      location: { x: x + 6, y: y + 4, z: z + 11 },
      facingLocation: { x, y: y + 2.5, z },
      easeTime: 0.6,
      title: "§6§lTHE SEAL BREAKS",
      subtitle: "§eThe Golden Fold opens inside the Abyss.",
      sound: "mob.warden.sonic_boom",
      pitch: 0.6,
    },
    {
      delay: 32,
      location: { x, y: y + 3, z: z + 5 },
      facingLocation: { x, y: y + 2.5, z: z - 2 },
      easeTime: 1.4,
    },
  ], 72);
}

export function playHerobrineDomainCutscene(player, throne) {
  const { x, y, z } = throne;
  playSequence(player, [
    {
      delay: 0,
      fade: { fadeInTime: 0.35, holdTime: 0.3, fadeOutTime: 0.65 },
      location: { x: x - 12, y: y + 12, z: z + 30 },
      facingLocation: { x, y: y + 3, z },
      easeTime: 0.2,
      title: "§6§lTHE SOVEREIGN SANCTUM",
      subtitle: "§7Same Abyss — Folded behind gold.",
      sound: "ambient.cave",
      pitch: 0.3,
    },
    {
      delay: 48,
      location: { x: x + 4, y: y + 5, z: z + 14 },
      facingLocation: { x, y: y + 2.5, z },
      easeTime: 2.4,
    },
  ], 112);
}

export function playHerobrinePhaseCutscene(player, bossLoc, title, subtitle) {
  const { x, y, z } = bossLoc;
  playSequence(player, [
    {
      delay: 0,
      location: { x: x + 6, y: y + 1.5, z: z + 8 },
      facingLocation: { x, y: y + 4.0, z },
      easeTime: 0.9,
      title,
      subtitle,
      sound: "mob.warden.sonic_boom",
      pitch: 0.42,
    },
  ], 48);
}

export function skipCutscene(player) {
  safeClearCamera(player);
}

export function initCutscenes() {
  world.afterEvents.worldLoad.subscribe(() => {
    world.afterEvents.playerLeave.subscribe((event) => activeCutscenes.delete(event.playerId));
    world.afterEvents.entityDie.subscribe((event) => {
      if (event.deadEntity?.typeId === "minecraft:player") safeClearCamera(event.deadEntity);
    });
  });
}
