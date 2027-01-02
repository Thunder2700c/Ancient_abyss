// behavior_pack/scripts/cutscenes.js
// In-engine camera vignettes using Bedrock's Script API camera system.
// Always schedules a hard safety clear() timer and guards every camera call in try/catch
// so players without Creator Cameras enabled (or who disconnect mid-scene) never get stuck.
//
// v3.0.0 presentation notes:
// - Clean title cards only (location name + one atmospheric line). No "ACT/PART" banners,
//   no technical captions, no chat paragraphs.
// - Each scene fades back to the player and clears the camera on a guaranteed timeout.

import { world, system, EasingType } from "@minecraft/server";

const activeCutscenes = new Map();

function cancelSequence(playerId) {
  const pending = activeCutscenes.get(playerId);
  if (!pending) return;
  for (const tid of pending) {
    try { system.clearRun(tid); } catch (e) {}
  }
  activeCutscenes.delete(playerId);
}

function safeClearCamera(player) {
  if (player?.id) cancelSequence(player.id);
  try {
    if (player?.isValid) player.camera.clear();
  } catch (e) {}
}

function playSequence(player, shots, totalTicks) {
  if (!player?.isValid) return;
  cancelSequence(player.id);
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
            fadeInDuration: shot.fadeIn ?? 12,
            stayDuration: shot.stay ?? 52,
            fadeOutDuration: shot.fadeOut ?? 16,
          });
        }
        if (shot.sound) {
          player.playSound(shot.sound, { volume: shot.volume ?? 1.0, pitch: shot.pitch ?? 0.8 });
        }
      } catch (e) {
        // If Creator Camera isn't available, titles/audio still play.
      }
    }, shot.delay ?? 0);
    timers.push(t);
  }

  // Guaranteed safety camera release so nobody can EVER be stuck in free-cam.
  timers.push(system.runTimeout(() => {
    // Only release if this sequence is still the active one for the player.
    if (activeCutscenes.get(player.id) !== timers) return;
    try {
      if (player.isValid) player.camera.clear();
    } catch (e) {}
    activeCutscenes.delete(player.id);
  }, totalTicks));
}

/**
 * Arrival in the Ancient Abyss. The camera settles behind the player while a single
 * clean title card fades in, then returns control.
 */
export function playAbyssArrivalCutscene(player, center) {
  const { x, y, z } = center;
  playSequence(player, [
    {
      delay: 0,
      fade: { fadeInTime: 0.35, holdTime: 0.25, fadeOutTime: 0.7 },
      location: { x: x - 12, y: y + 12, z: z + 14 },
      facingLocation: { x, y: y + 2, z: z - 2 },
      easeTime: 0.2,
      title: "§3§lTHE ANCIENT ABYSS",
      subtitle: "§7Beneath the world, silence remembers.",
      stay: 58,
      sound: "ambient.cave",
      volume: 0.8,
      pitch: 0.55,
    },
    {
      delay: 40,
      location: { x: x + 10, y: y + 5, z: z + 8 },
      facingLocation: { x, y: y + 2, z: z - 4 },
      easeTime: 2.2,
    },
  ], 96);
}

export function playSurvivorArenaCutscene(player, center) {
  const { x, y, z } = center;
  playSequence(player, [
    {
      delay: 0,
      fade: { fadeInTime: 0.25, holdTime: 0.2, fadeOutTime: 0.55 },
      location: { x: x - 18, y: y + 14, z: z + 22 },
      facingLocation: { x, y: y + 2, z: z - 6 },
      easeTime: 0.2,
      title: "§c§lTHE IRON THRESHOLD",
      subtitle: "§7A gate kept by a broken man.",
      stay: 52,
      sound: "mob.warden.heartbeat",
      volume: 0.9,
      pitch: 0.72,
    },
    {
      delay: 44,
      location: { x: x + 8, y: y + 4, z: z + 10 },
      facingLocation: { x, y: y + 1.5, z },
      easeTime: 2.0,
    },
  ], 98);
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
      subtitle: "§7The Golden Gate awakens.",
      stay: 40,
      sound: "mob.warden.sonic_boom",
      volume: 0.75,
      pitch: 0.6,
    },
    {
      delay: 34,
      location: { x, y: y + 3, z: z + 5 },
      facingLocation: { x, y: y + 2.5, z: z - 2 },
      easeTime: 1.4,
    },
  ], 74);
}

export function playHerobrineDomainCutscene(player, throne) {
  const { x, y, z } = throne;
  playSequence(player, [
    {
      delay: 0,
      fade: { fadeInTime: 0.35, holdTime: 0.3, fadeOutTime: 0.7 },
      location: { x: x - 12, y: y + 12, z: z + 30 },
      facingLocation: { x, y: y + 3, z },
      easeTime: 0.2,
      title: "§6§lTHE SOVEREIGN SANCTUM",
      subtitle: "§7The Conqueror's resting ground.",
      stay: 58,
      sound: "ambient.cave",
      volume: 0.8,
      pitch: 0.3,
    },
    {
      delay: 50,
      location: { x: x + 4, y: y + 5, z: z + 14 },
      facingLocation: { x, y: y + 2.5, z },
      easeTime: 2.4,
    },
  ], 114);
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
      stay: 36,
      sound: "mob.warden.sonic_boom",
      volume: 0.75,
      pitch: 0.42,
    },
  ], 50);
}

export function skipCutscene(player) {
  safeClearCamera(player);
}

export function initCutscenes() {
  world.afterEvents.worldLoad.subscribe(() => {
    world.afterEvents.playerLeave.subscribe((event) => cancelSequence(event.playerId));
    world.afterEvents.entityDie.subscribe((event) => {
      if (event.deadEntity?.typeId === "minecraft:player") safeClearCamera(event.deadEntity);
    });
  });
}
