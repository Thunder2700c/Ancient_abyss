// behavior_pack/scripts/camera_system.js
// Third-person shoulder camera system for Ancient Abyss ("Camera Remote").
//
// Gameplay concepts (shoulder follow_orbit presets with view_offset, 3D reticle,
// bow zoom, mount camera, and the settings hub) were adapted from J's Better Camera 2.0
// by Jerry (user-supplied reference add-on) and reimplemented from scratch for the
// meridian namespace. See THIRD_PARTY_NOTICES.md.
//
// Design notes:
// - All presets live in behavior_pack/cameras/presets/meridian_shoulder_cam_2..7.json.
// - Use the Camera Remote item normally to cycle modes; sneak + use opens the settings form.
// - All player settings persist in "meridian:cam_*" dynamic properties.

import {
  world,
  system,
  ItemStack,
  MolangVariableMap,
  EntityComponentTypes,
  EquipmentSlot,
  Direction,
  EasingType,
} from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData } from "@minecraft/server-ui";
import { clampLocation } from "./vfx.js";

const CAMERA_ITEM_ID = "meridian:camera_view";
const PRESET_PREFIX = "meridian:shoulder_cam_";
const AIM_MARKER_ID = "meridian:camera_reticle";

const MODES = [
  { key: "clear", name: "Clear ('F5' unlocked)", tag: "meridian:cam_mode_clear" },
  { key: "third", name: "Third Person", tag: "meridian:cam_mode_third" },
  { key: "shoulder", name: "Shoulder View", tag: "meridian:cam_mode_shoulder" },
  { key: "mount", name: "Shoulder View (Mount)", tag: "meridian:cam_mode_mount" },
];
const MODE_CLEAR = 0;
const MODE_THIRD = 1;
const MODE_SHOULDER = 2;
const MODE_MOUNT = 3;

const SETTING_KEYS = {
  respawnItem: "meridian:cam_respawn",
  autoMount: "meridian:cam_automount",
  bowMode: "meridian:cam_bow",
  distance: "meridian:cam_distance",
  mountDistance: "meridian:cam_mount_distance",
  side: "meridian:cam_side",
  offsetX: "meridian:cam_offset_x",
  offsetY: "meridian:cam_offset_y",
  showMarker: "meridian:cam_marker",
  markerDistance: "meridian:cam_marker_dist",
};
const MOUNT_PREV_KEY = "meridian:cam_mount_prev";
const MOUNT_AUTO_TAG = "meridian:cam_auto_mount";
const MOUNT_HOLD_TAG = "meridian:cam_mount_hold";

const SHOULDER_SIDE_OPTIONS = [
  { label: "Right Shoulder", value: 1 },
  { label: "Left Shoulder", value: -1 },
  { label: "Center (Over Head)", value: 0 },
];

const BOW_MODE_OPTIONS = [
  { label: "Off" },
  { label: "First Person" },
  { label: "Aim Zoom (Shoulder)" },
];

const BOW_ITEMS = new Set(["minecraft:bow", "minecraft:crossbow"]);

const DEFAULT_SETTINGS = Object.freeze({
  respawnItem: false,
  autoMount: true,
  bowMode: 0,
  distance: 2,
  mountDistance: 6,
  side: 1,
  offsetX: 1.0,
  offsetY: 0.3,
  showMarker: true,
  markerDistance: 32,
});

const CAMERA_TRANSITION_TIME = 0.25;
const BOW_ZOOM_RADIUS_FACTOR = 0.6;
const BOW_ZOOM_MIN_PRESET = 2;
const BOW_ZOOM_OFFSET_X_FACTOR = 0.85;
const BOW_ZOOM_TRANSITION_TIME = 0.18;

const AIM_MAX_DISTANCE = 64;
const CAMERA_WALL_MARGIN = 0.3;
const IGNORED_AIM_ENTITIES = new Set(["minecraft:item", "minecraft:xp_orb", "minecraft:arrow"]);
const AIM_MARKER_BASE_SIZE = 0.15;
const AIM_MARKER_REF_DISTANCE = 6.0;
const AIM_MARKER_MIN_SIZE = 0.08;
const AIM_MARKER_MAX_SIZE = 1.6;
const AIM_MARKER_NORMAL_OFFSET = 0.03;
const AIM_MARKER_CAMERA_PULL_MAX = 0.25;
const AIM_MARKER_CAMERA_PULL_RATIO = 0.15;

const settingsCache = new Map();
const cooldowns = new Map();
const bowState = new Map();
const shoulderFallbackWarned = new Set();
let markerErrorLogged = false;
let molangSupported = true;
let initialized = false;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const roundTo = (v, decimals = 1) => {
  const p = 10 ** decimals;
  return Math.round(v * p) / p;
};

// ----------------------------------------------------------------------------
// Settings storage
// ----------------------------------------------------------------------------

function readBool(player, key, fallback) {
  try {
    const v = player.getDynamicProperty(key);
    return typeof v === "boolean" ? v : fallback;
  } catch (e) {
    return fallback;
  }
}

function readNum(player, key, fallback, min, max) {
  try {
    const v = player.getDynamicProperty(key);
    if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
    return clamp(v, min, max);
  } catch (e) {
    return fallback;
  }
}

function readSide(player) {
  try {
    const raw = player.getDynamicProperty(SETTING_KEYS.side);
    if (raw === 1 || raw === -1 || raw === 0) return raw;
  } catch (e) {}
  return DEFAULT_SETTINGS.side;
}

function loadSettings(player) {
  const s = {
    respawnItem: readBool(player, SETTING_KEYS.respawnItem, DEFAULT_SETTINGS.respawnItem),
    autoMount: readBool(player, SETTING_KEYS.autoMount, DEFAULT_SETTINGS.autoMount),
    bowMode: clamp(Math.round(readNum(player, SETTING_KEYS.bowMode, DEFAULT_SETTINGS.bowMode, 0, 2)), 0, 2),
    distance: Math.round(readNum(player, SETTING_KEYS.distance, DEFAULT_SETTINGS.distance, 2, 7)),
    mountDistance: Math.round(readNum(player, SETTING_KEYS.mountDistance, DEFAULT_SETTINGS.mountDistance, 3, 7)),
    side: readSide(player),
    offsetX: readNum(player, SETTING_KEYS.offsetX, DEFAULT_SETTINGS.offsetX, 0.5, 2.5),
    offsetY: readNum(player, SETTING_KEYS.offsetY, DEFAULT_SETTINGS.offsetY, -0.2, 1.0),
    showMarker: readBool(player, SETTING_KEYS.showMarker, DEFAULT_SETTINGS.showMarker),
    markerDistance: Math.round(readNum(player, SETTING_KEYS.markerDistance, DEFAULT_SETTINGS.markerDistance, 8, 64)),
  };
  settingsCache.set(player.id, s);
  return s;
}

function getSettings(player) {
  return settingsCache.get(player.id) ?? loadSettings(player);
}

function saveSettings(player, updates) {
  const current = getSettings(player);
  const next = { ...current };
  let changes = 0;
  for (const [prop, rawValue] of Object.entries(updates)) {
    const key = SETTING_KEYS[prop];
    if (!key) continue;
    let value = rawValue;
    if (prop === "respawnItem" || prop === "autoMount" || prop === "showMarker") value = !!value;
    if (prop === "bowMode") value = clamp(Math.round(Number(value) || 0), 0, 2);
    if (prop === "distance") value = clamp(Math.round(Number(value) || 2), 2, 7);
    if (prop === "mountDistance") value = clamp(Math.round(Number(value) || 3), 3, 7);
    if (prop === "side") value = value === -1 || value === 0 ? value : 1;
    if (prop === "offsetX") value = clamp(roundTo(Number(value) || 1, 2), 0.5, 2.5);
    if (prop === "offsetY") value = clamp(roundTo(Number(value) || 0, 2), -0.2, 1.0);
    if (prop === "markerDistance") value = clamp(Math.round(Number(value) || 8), 8, 64);
    if (current[prop] === value) continue;
    try {
      player.setDynamicProperty(key, value);
    } catch (e) {}
    next[prop] = value;
    changes++;
  }
  settingsCache.set(player.id, next);
  return changes;
}

function resetSettings(player) {
  try {
    for (const [prop, key] of Object.entries(SETTING_KEYS)) {
      player.setDynamicProperty(key, DEFAULT_SETTINGS[prop]);
    }
  } catch (e) {}
  settingsCache.set(player.id, { ...DEFAULT_SETTINGS });
}

// ----------------------------------------------------------------------------
// Mode + camera helpers
// ----------------------------------------------------------------------------

function getModeIndex(player) {
  for (let i = 0; i < MODES.length; i++) {
    if (player.hasTag(MODES[i].tag)) return i;
  }
  return 0;
}

function setModeIndex(player, index) {
  for (const mode of MODES) {
    try { player.removeTag(mode.tag); } catch (e) {}
  }
  try { player.addTag(MODES[Math.max(0, Math.min(MODES.length - 1, index))].tag); } catch (e) {}
}

function getMainhandItem(player) {
  try {
    const equip = player.getComponent(EntityComponentTypes.Equippable);
    if (!equip) return undefined;
    return equip.getEquipment(EquipmentSlot.Mainhand);
  } catch (e) {
    return undefined;
  }
}

function isRiding(player) {
  try {
    return !!player.getComponent(EntityComponentTypes.Riding)?.entityRidingOn;
  } catch (e) {
    return false;
  }
}

function isBowZoomActive(player, mode) {
  if (!mode || (mode.key !== "shoulder" && mode.key !== "mount")) return false;
  const st = bowState.get(player.id);
  return !!st && (st.kind === "zoom" || st.kind === "zoom_switched");
}

function getPresetRadius(presetDistance) {
  return presetDistance === 2 ? 2.5 : presetDistance;
}

function getEffectivePresetDist(player, mode, settings) {
  const base = mode.key === "mount" ? settings.mountDistance : settings.distance;
  const raw = isBowZoomActive(player, mode)
    ? Math.round(getPresetRadius(base) * BOW_ZOOM_RADIUS_FACTOR)
    : base;
  return clamp(Math.round(raw), BOW_ZOOM_MIN_PRESET, 7);
}

function getEffectiveOffsetX(player, mode, settings) {
  if (!isBowZoomActive(player, mode)) return settings.offsetX;
  return roundTo(settings.offsetX * BOW_ZOOM_OFFSET_X_FACTOR, 2);
}

function safeCommand(player, command) {
  try {
    const result = player.runCommand(command);
    return !result || typeof result.successCount !== "number" || result.successCount > 0;
  } catch (e) {
    return false;
  }
}

function clearCamera(player) {
  try { player.camera.clear(); } catch (e) {}
  safeCommand(player, "camera @s clear");
}

function applyClassicPresetCamera(player, mode, settings, transitionTime = CAMERA_TRANSITION_TIME) {
  const presetDist = getEffectivePresetDist(player, mode, settings);
  const presetId = `${PRESET_PREFIX}${presetDist}`;
  const offsetX = settings.side * getEffectiveOffsetX(player, mode, settings);
  const offsetY = settings.offsetY;
  const viewX = offsetX.toFixed(2);
  const viewY = offsetY.toFixed(2);

  // 1) Custom follow_orbit preset via command with easing + view offset.
  if (
    safeCommand(
      player,
      `camera @s set ${presetId} ease ${transitionTime} in_out_quad view_offset ${viewX} ${viewY}`
    )
  ) {
    return;
  }
  if (safeCommand(player, `camera @s set ${presetId} view_offset ${viewX} ${viewY}`)) return;
  if (safeCommand(player, `camera @s set ${presetId}`)) return;

  // 2) Custom preset through the Script API (no command permissions required).
  try {
    player.camera.setCamera(presetId, { viewOffset: { x: offsetX, y: offsetY } });
    return;
  } catch (e) {}
  try {
    player.camera.setCamera(presetId);
    return;
  } catch (e) {}

  // 3) Stable fallback: standard third-person camera. The custom shoulder presets
  // inherit from minecraft:follow_orbit, which Microsoft Learn still documents as
  // an experimental third-person preset; this keeps the remote usable when that
  // experiment (or command permissions) is unavailable, while applying what offset
  // support the stable camera accepts.
  if (
    safeCommand(
      player,
      `camera @s set minecraft:third_person ease ${transitionTime} in_out_quad view_offset ${viewX} ${viewY}`
    )
  ) {
    warnShoulderFallback(player);
    return;
  }
  try {
    player.camera.setCamera("minecraft:third_person", {
      viewOffset: { x: offsetX, y: offsetY },
    });
    warnShoulderFallback(player);
    return;
  } catch (e) {}
  if (safeCommand(player, `camera @s set minecraft:third_person ease ${transitionTime} in_out_quad`)) {
    warnShoulderFallback(player);
    return;
  }
  try {
    player.camera.setCamera("minecraft:third_person", {
      easeOptions: { easeTime: transitionTime, easeType: EasingType.InOutQuad },
    });
    warnShoulderFallback(player);
    return;
  } catch (e) {}
  try {
    player.camera.setCamera("minecraft:third_person");
    warnShoulderFallback(player);
  } catch (e) {}
}

function warnShoulderFallback(player) {
  if (shoulderFallbackWarned.has(player.id)) return;
  shoulderFallbackWarned.add(player.id);
  try {
    player.sendMessage(
      "§7[Camera] Shoulder presets are unavailable in this world; using the standard third-person camera."
    );
  } catch (e) {}
}

function applyMode(player, modeIndex, transitionTime = CAMERA_TRANSITION_TIME) {
  const mode = MODES[modeIndex] ?? MODES[0];
  const settings = getSettings(player);

  if (mode.key === "clear") {
    try {
      const head = player.getHeadLocation();
      const dir = player.getViewDirection();
      const ticks = Math.max(1, Math.round(transitionTime * 20));
      player.camera.setCamera("minecraft:free", {
        location: head,
        facingLocation: {
          x: head.x + dir.x * 8,
          y: head.y + dir.y * 8,
          z: head.z + dir.z * 8,
        },
        easeOptions: { easeTime: transitionTime, easeType: EasingType.InOutQuad },
      });
      system.runTimeout(() => {
        try {
          if (!player.isValid) return;
          if (getModeIndex(player) !== MODE_CLEAR) return;
          clearCamera(player);
        } catch (e) {}
      }, ticks);
    } catch (e) {
      clearCamera(player);
    }
    return;
  }

  if (mode.key === "third") {
    try {
      player.camera.setCamera("minecraft:third_person", {
        easeOptions: { easeTime: transitionTime, easeType: EasingType.InOutQuad },
      });
      return;
    } catch (e) {
      if (!safeCommand(player, `camera @s set minecraft:third_person ease ${transitionTime} in_out_quad`)) {
        safeCommand(player, "camera @s set minecraft:third_person");
      }
    }
    return;
  }

  applyClassicPresetCamera(player, mode, settings, transitionTime);
}

function refreshActiveCamera(player, transitionTime = CAMERA_TRANSITION_TIME) {
  applyMode(player, getModeIndex(player), transitionTime);
}

// ----------------------------------------------------------------------------
// 3D aim reticle
// ----------------------------------------------------------------------------

const vAdd = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const vScale = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const vLen = (a) => Math.hypot(a.x, a.y, a.z);
const vDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const vCross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

const FACE_NORMALS = {
  [Direction.Up]: { x: 0, y: 1, z: 0 },
  [Direction.Down]: { x: 0, y: -1, z: 0 },
  [Direction.North]: { x: 0, y: 0, z: -1 },
  [Direction.South]: { x: 0, y: 0, z: 1 },
  [Direction.East]: { x: 1, y: 0, z: 0 },
  [Direction.West]: { x: -1, y: 0, z: 0 },
};

const inUnit = (v) => Number.isFinite(v) && v >= -0.05 && v <= 1.05;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function resolveBlockHitPoint(hit) {
  const b = hit.block;
  const fl = hit.faceLocation;
  const face = hit.face;
  let lx = 0.5;
  let ly = 0.5;
  let lz = 0.5;
  let validCoords = false;

  if (fl && Number.isFinite(fl.x) && Number.isFinite(fl.y) && Number.isFinite(fl.z)) {
    if (inUnit(fl.x) && inUnit(fl.y) && inUnit(fl.z)) {
      lx = clamp01(fl.x);
      ly = clamp01(fl.y);
      lz = clamp01(fl.z);
      validCoords = true;
    } else if (inUnit(fl.x - b.x) && inUnit(fl.y - b.y) && inUnit(fl.z - b.z)) {
      lx = clamp01(fl.x - b.x);
      ly = clamp01(fl.y - b.y);
      lz = clamp01(fl.z - b.z);
      validCoords = true;
    }
  }

  let x = b.x + lx;
  let y = b.y + ly;
  let z = b.z + lz;

  if (face === Direction.Up && (!validCoords || ly <= 0.02)) y = b.y + 1;
  else if (face === Direction.Down && (!validCoords || ly >= 0.98)) y = b.y;
  else if (face === Direction.North && (!validCoords || lz >= 0.98)) z = b.z;
  else if (face === Direction.South && (!validCoords || lz <= 0.02)) z = b.z + 1;
  else if (face === Direction.East && (!validCoords || lx <= 0.02)) x = b.x + 1;
  else if (face === Direction.West && (!validCoords || lx >= 0.98)) x = b.x;

  return { x, y, z };
}

function blockHitDistance(origin, hit) {
  const b = hit.block;
  const point = resolveBlockHitPoint(hit);
  const centerDist = vDist(origin, { x: b.x + 0.5, y: b.y + 0.5, z: b.z + 0.5 });
  const d = vDist(origin, point);
  return Math.abs(d - centerDist) > 1.8 ? centerDist : d;
}

function pullTowardCamera(point, cameraPos) {
  const dx = cameraPos.x - point.x;
  const dy = cameraPos.y - point.y;
  const dz = cameraPos.z - point.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.001) return point;
  const pull = Math.min(AIM_MARKER_CAMERA_PULL_MAX, dist * AIM_MARKER_CAMERA_PULL_RATIO);
  return {
    x: point.x + (dx / dist) * pull,
    y: point.y + (dy / dist) * pull,
    z: point.z + (dz / dist) * pull,
  };
}

function getMarkerSpawnPos(hit, cameraPos) {
  const base = resolveBlockHitPoint(hit);
  const n = FACE_NORMALS[hit.face] ?? { x: 0, y: 1, z: 0 };
  const surface = {
    x: base.x + n.x * AIM_MARKER_NORMAL_OFFSET,
    y: base.y + n.y * AIM_MARKER_NORMAL_OFFSET,
    z: base.z + n.z * AIM_MARKER_NORMAL_OFFSET,
  };
  return pullTowardCamera(surface, cameraPos);
}

function estimateClassicCameraPos(player, mode, settings, head, dir) {
  const yaw = (player.getRotation().y * Math.PI) / 180;
  const right = { x: -Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  const up = vCross(right, dir);
  const radius = getPresetRadius(getEffectivePresetDist(player, mode, settings));
  const offsetX = getEffectiveOffsetX(player, mode, settings);
  const offset = vAdd(
    vAdd(vScale(dir, -radius), vScale(right, settings.side * offsetX)),
    vScale(up, settings.offsetY)
  );

  let offsetScale = 1;
  const offsetLen = vLen(offset);
  if (offsetLen > 0.001) {
    try {
      const hit = player.dimension.getBlockFromRay(head, vScale(offset, 1 / offsetLen), {
        maxDistance: offsetLen,
        includeLiquidBlocks: false,
        includePassableBlocks: false,
      });
      if (hit) {
        const free = blockHitDistance(head, hit) - CAMERA_WALL_MARGIN;
        offsetScale = Math.min(1, Math.max(0.15, free / offsetLen));
      }
    } catch (e) {}
  }
  return vAdd(head, vScale(offset, offsetScale));
}

function measureAim(player, head, dir, maxDistance) {
  const dim = player.dimension;
  let best = maxDistance;
  let type = "none";
  let blockHit = null;

  try {
    const hit = dim.getBlockFromRay(head, dir, {
      maxDistance,
      includeLiquidBlocks: false,
      includePassableBlocks: false,
    });
    if (hit) {
      const d = blockHitDistance(head, hit);
      if (d <= best) {
        best = d;
        type = "block";
        blockHit = hit;
      }
    }
  } catch (e) {}

  try {
    const hits = dim.getEntitiesFromRay(head, dir, { maxDistance: best });
    for (const h of hits) {
      const e = h.entity;
      if (!e || e.id === player.id) continue;
      if (IGNORED_AIM_ENTITIES.has(e.typeId)) continue;
      if (h.distance < best) {
        best = h.distance;
        type = "entity";
        blockHit = null;
      }
    }
  } catch (e) {}

  return {
    distance: best,
    type,
    blockHit,
    point: vAdd(head, vScale(dir, best)),
  };
}

function getScaledMarkerSize(cameraPos, markerPos) {
  const distFromCam = vDist(cameraPos, markerPos);
  const rawSize = AIM_MARKER_BASE_SIZE * (distFromCam / AIM_MARKER_REF_DISTANCE);
  return clamp(rawSize, AIM_MARKER_MIN_SIZE, AIM_MARKER_MAX_SIZE);
}

function updateAimMarker(player, settings) {
  if (!player.isValid || !settings.showMarker) return;
  try {
    const health = player.getComponent(EntityComponentTypes.Health);
    if (health && health.currentValue <= 0) return;

    const head = player.getHeadLocation();
    const dir = player.getViewDirection();
    const maxDist = clamp(settings.markerDistance, 8, AIM_MAX_DISTANCE);
    const aim = measureAim(player, head, dir, maxDist);
    if (aim.distance > maxDist) return;

    const mode = MODES[getModeIndex(player)] ?? MODES[0];
    const cameraPos = estimateClassicCameraPos(player, mode, settings, head, dir);
    const markerPos = aim.type === "block" && aim.blockHit
      ? getMarkerSpawnPos(aim.blockHit, cameraPos)
      : aim.type === "entity"
        ? pullTowardCamera(aim.point, cameraPos)
        : aim.point;

    const markerSize = getScaledMarkerSize(cameraPos, markerPos);
    const dim = player.dimension;
    const pos = clampLocation(dim, markerPos);

    try {
      if (molangSupported && typeof MolangVariableMap === "function") {
        const molang = new MolangVariableMap();
        molang.setFloat("variable.size", markerSize);
        dim.spawnParticle("meridian:camera_reticle", pos, molang);
      } else {
        dim.spawnParticle("meridian:camera_reticle", pos);
      }
    } catch (e) {
      if (molangSupported) {
        molangSupported = false;
        try { dim.spawnParticle("meridian:camera_reticle", pos); } catch (e2) {}
      } else if (!markerErrorLogged) {
        markerErrorLogged = true;
        try { console.warn("[meridian:camera] Aim reticle particle unavailable: " + e); } catch (e3) {}
      }
    }
  } catch (e) {}
}

// ----------------------------------------------------------------------------
// Bow zoom + mount automation
// ----------------------------------------------------------------------------

function restoreBowState(player) {
  const saved = bowState.get(player.id);
  if (!saved) return;
  bowState.delete(player.id);
  if (!player.isValid) return;
  if (saved.kind === "suppressed") return;
  if (saved.kind === "first" || saved.kind === "zoom_switched") {
    const prev = typeof saved.prevMode === "number" && MODES[saved.prevMode] ? saved.prevMode : 0;
    setModeIndex(player, prev);
    applyMode(player, prev, BOW_ZOOM_TRANSITION_TIME);
  } else if (saved.kind === "zoom") {
    const current = getModeIndex(player);
    if (MODES[current]) applyMode(player, current, BOW_ZOOM_TRANSITION_TIME);
  }
}

function restoreMountMode(player) {
  try { player.removeTag(MOUNT_AUTO_TAG); } catch (e) {}
  let prev = 0;
  try {
    const stored = player.getDynamicProperty(MOUNT_PREV_KEY);
    if (typeof stored === "number" && Number.isFinite(stored)) prev = Math.round(stored);
  } catch (e) {}
  if (prev < 0 || prev >= MODES.length || prev === MODE_MOUNT) prev = MODE_SHOULDER;
  setModeIndex(player, prev);
  applyMode(player, prev);
}

function cycleCameraMode(player) {
  const s = getSettings(player);
  if (isRiding(player)) {
    try { player.removeTag(MOUNT_AUTO_TAG); } catch (e) {}
    try { player.addTag(MOUNT_HOLD_TAG); } catch (e) {}
  }
  if (bowState.has(player.id)) bowState.set(player.id, { kind: "suppressed" });
  const current = getModeIndex(player);
  const next = (current + 1) % MODES.length;
  setModeIndex(player, next);
  applyMode(player, next);
  try { player.playSound("random.click", { volume: 0.6, pitch: 1.1 }); } catch (e) {}
  try { player.sendMessage(`§aCamera mode: §f${MODES[next].name}`); } catch (e) {}
  void s;
}

// ----------------------------------------------------------------------------
// Settings UI
// ----------------------------------------------------------------------------

function getControlValues(response) {
  return (response.formValues ?? []).filter((value) => value !== undefined);
}

function sideLabel(value) {
  return SHOULDER_SIDE_OPTIONS.find((o) => o.value === value)?.label ?? "Right Shoulder";
}

function bowLabel(value) {
  return BOW_MODE_OPTIONS[value]?.label ?? "Off";
}

function showHub(player) {
  if (!player.isValid) return;
  try {
    const s = getSettings(player);
    const distDisplay = s.distance === 2 ? "2 (2.5 blocks)" : `${s.distance}`;
    const summary = [
      `§7Mode: §f${MODES[getModeIndex(player)].name}`,
      `§7Side: §f${sideLabel(s.side)} §8| §7Distance: §f${distDisplay} §8| §7Mount: §f${s.mountDistance}`,
      `§7Offset: §fX ${s.offsetX.toFixed(1)} §8| §fY ${s.offsetY.toFixed(1)}`,
      `§73D Reticle: ${s.showMarker ? "§aON" : "§cOFF"} §f(${s.markerDistance} blocks)`,
      `§7Bow Camera: §f${bowLabel(s.bowMode)} §8| §7Auto Mount: ${s.autoMount ? "§aON" : "§cOFF"}`,
    ].join("\n");

    const form = new ActionFormData();
    form.title("§lCamera Remote");
    form.body(summary);
    form.button("§lCamera & Offset\n§r§7Side, offsets and distances");
    form.button("§l3D Reticle\n§r§7Reticle toggle and range");
    form.button("§lAutomation\n§r§7Respawn, mount and bow camera");
    form.button("§l§cReset to Defaults\n§r§7Restore default camera setup");

    form.show(player).then((response) => {
      if (response.canceled) return;
      system.runTimeout(() => {
        if (!player.isValid) return;
        switch (response.selection) {
          case 0: showCameraMenu(player); break;
          case 1: showReticleMenu(player); break;
          case 2: showAutomationMenu(player); break;
          case 3: showResetConfirm(player); break;
        }
      }, 2);
    }).catch(() => {});
  } catch (e) {}
}

function showCameraMenu(player) {
  if (!player.isValid) return;
  try {
    const s = getSettings(player);
    const sideIndex = Math.max(0, SHOULDER_SIDE_OPTIONS.findIndex((o) => o.value === s.side));
    const offsetXInt = clamp(Math.round(s.offsetX * 10), 5, 25);
    const offsetYInt = clamp(Math.round(s.offsetY * 10), -2, 10);

    const form = new ModalFormData();
    form.title("§lCamera & Offset");
    form.header("§bShoulder Alignment");
    form.dropdown(
      "§fShoulder Side",
      SHOULDER_SIDE_OPTIONS.map((o) => o.label),
      { defaultValueIndex: sideIndex, tooltip: "Choose Right, Left, or Center (over head)." }
    );
    form.slider(
      "§fHorizontal Offset (x0.1 blocks)",
      5,
      25,
      { valueStep: 1, defaultValue: offsetXInt, tooltip: "Side shift in tenths of a block (10 = 1.0)." }
    );
    form.slider(
      "§fVertical Offset (x0.1 blocks)",
      -2,
      10,
      { valueStep: 1, defaultValue: offsetYInt, tooltip: "Height shift in tenths of a block (3 = +0.3)." }
    );
    form.divider();
    form.header("§bPreset Distance");
    form.slider(
      "§fCamera Distance",
      2,
      7,
      { valueStep: 1, defaultValue: clamp(s.distance, 2, 7), tooltip: "Distance 2 uses radius 2.5 blocks." }
    );
    form.slider(
      "§fMount Camera Distance",
      3,
      7,
      { valueStep: 1, defaultValue: clamp(s.mountDistance, 3, 7), tooltip: "Distance while riding a mount." }
    );
    form.submitButton("Save Camera");

    form.show(player).then((response) => {
      if (response.canceled) return;
      system.run(() => {
        if (!player.isValid) return;
        const [sideIdx, xInt, yInt, dist, mountDist] = getControlValues(response);
        const changes = saveSettings(player, {
          side: SHOULDER_SIDE_OPTIONS[Number(sideIdx)]?.value ?? 1,
          offsetX: clamp(roundTo(Number(xInt) / 10, 1), 0.5, 2.5),
          offsetY: clamp(roundTo(Number(yInt) / 10, 1), -0.2, 1.0),
          distance: clamp(Math.round(Number(dist)), 2, 7),
          mountDistance: clamp(Math.round(Number(mountDist)), 3, 7),
        });
        if (changes > 0) {
          refreshActiveCamera(player);
          try { player.sendMessage("§b[Camera & Offset] Saved."); } catch (e) {}
        } else {
          try { player.sendMessage("§6No changes were made."); } catch (e) {}
        }
      });
    }).catch(() => {});
  } catch (e) {}
}

function showReticleMenu(player) {
  if (!player.isValid) return;
  try {
    const s = getSettings(player);
    const roundedDist = clamp(Math.round(s.markerDistance / 4) * 4, 8, 64);

    const form = new ModalFormData();
    form.title("§l3D Reticle");
    form.toggle(
      "§fShow 3D Reticle",
      { defaultValue: s.showMarker, tooltip: "Shows a 3D hit marker in Shoulder View modes." }
    );
    form.slider(
      "§fReticle Max Distance (blocks)",
      8,
      64,
      { valueStep: 4, defaultValue: roundedDist, tooltip: "Maximum raycast distance for the reticle." }
    );
    form.submitButton("Save Reticle");

    form.show(player).then((response) => {
      if (response.canceled) return;
      system.run(() => {
        if (!player.isValid) return;
        const [showMarker, markerDist] = getControlValues(response);
        const changes = saveSettings(player, {
          showMarker: !!showMarker,
          markerDistance: clamp(Math.round(Number(markerDist)), 8, 64),
        });
        if (changes > 0) {
          if (getSettings(player).showMarker) refreshActiveCamera(player);
          try { player.sendMessage("§b[3D Reticle] Saved."); } catch (e) {}
        } else {
          try { player.sendMessage("§6No changes were made."); } catch (e) {}
        }
      });
    }).catch(() => {});
  } catch (e) {}
}

function showAutomationMenu(player) {
  if (!player.isValid) return;
  try {
    const s = getSettings(player);
    const form = new ModalFormData();
    form.title("§lAutomation");
    form.header("§bAutomatic Behaviour");
    form.toggle(
      "§fReturn Remote on Respawn",
      { defaultValue: s.respawnItem, tooltip: "Gives you a Camera Remote after respawning." }
    );
    form.toggle(
      "§fAuto Mount Camera",
      { defaultValue: s.autoMount, tooltip: "Switches to Shoulder View (Mount) while riding." }
    );
    form.dropdown(
      "§fAuto Bow / Ranged Camera",
      BOW_MODE_OPTIONS.map((o) => o.label),
      { defaultValueIndex: clamp(s.bowMode, 0, BOW_MODE_OPTIONS.length - 1), tooltip: "Camera behaviour while holding a bow or crossbow." }
    );
    form.submitButton("Save Automation");

    form.show(player).then((response) => {
      if (response.canceled) return;
      system.run(() => {
        if (!player.isValid) return;
        const [respawnItem, autoMount, bowMode] = getControlValues(response);
        const prev = getSettings(player);
        const changes = saveSettings(player, {
          respawnItem: !!respawnItem,
          autoMount: !!autoMount,
          bowMode: clamp(Math.round(Number(bowMode) || 0), 0, BOW_MODE_OPTIONS.length - 1),
        });
        if (changes > 0) {
          if (!getSettings(player).autoMount && player.hasTag(MOUNT_AUTO_TAG)) {
            restoreMountMode(player);
          }
          if (prev.bowMode !== getSettings(player).bowMode && bowState.has(player.id)) {
            restoreBowState(player);
          }
          try { player.sendMessage("§b[Automation] Saved."); } catch (e) {}
        } else {
          try { player.sendMessage("§6No changes were made."); } catch (e) {}
        }
      });
    }).catch(() => {});
  } catch (e) {}
}

function showResetConfirm(player) {
  if (!player.isValid) return;
  try {
    const form = new MessageFormData();
    form.title("§lReset Camera Settings");
    form.body("Restore all camera, reticle, and automation settings to their defaults?");
    form.button1("Cancel");
    form.button2("§cReset All");

    form.show(player).then((response) => {
      if (response.canceled) return;
      system.runTimeout(() => {
        if (!player.isValid) return;
        if (response.selection === 1) {
          if (bowState.has(player.id)) bowState.delete(player.id);
          try { player.removeTag(MOUNT_AUTO_TAG); } catch (e) {}
          try { player.removeTag(MOUNT_HOLD_TAG); } catch (e) {}
          resetSettings(player);
          setModeIndex(player, MODE_CLEAR);
          applyMode(player, MODE_CLEAR);
          try { player.sendMessage("§a[Camera Settings] Restored to defaults."); } catch (e) {}
        } else {
          showHub(player);
        }
      }, 2);
    }).catch(() => {});
  } catch (e) {}
}

// ----------------------------------------------------------------------------
// Item + lifecycle events
// ----------------------------------------------------------------------------

function handleItemUse(player) {
  const now = Date.now();
  const last = cooldowns.get(player.id) ?? 0;
  if (now - last < 500) return;
  cooldowns.set(player.id, now);

  if (player.isSneaking) {
    system.runTimeout(() => {
      if (player.isValid) showHub(player);
    }, 5);
  } else {
    system.run(() => {
      if (player.isValid) cycleCameraMode(player);
    });
  }
}

export function initCameraSystem() {
  if (initialized) return;
  initialized = true;

  world.beforeEvents.itemUse.subscribe((event) => {
    const player = event.source;
    if (!player || player.typeId !== "minecraft:player") return;
    if (event.itemStack?.typeId !== CAMERA_ITEM_ID) return;
    event.cancel = true;
    system.run(() => handleItemUse(player));
  });

  // Android/touch right-click on a block ("Place" style input) mirrors item use.
  world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    if (!event.isFirstEvent) return;
    if (event.itemStack?.typeId !== CAMERA_ITEM_ID) return;
    event.cancel = true;
    system.run(() => handleItemUse(event.player));
  });

  // Bow / crossbow automatic camera
  system.runInterval(() => {
    for (const player of world.getPlayers()) {
      try {
        if (!player.isValid) continue;
        const s = getSettings(player);
        const saved = bowState.get(player.id);
        if (s.bowMode === 0) {
          if (saved) restoreBowState(player);
          continue;
        }
        const main = getMainhandItem(player);
        const holding = !!main?.typeId && BOW_ITEMS.has(main.typeId);
        if (holding && !saved) {
          const current = getModeIndex(player);
          const mode = MODES[current];
          if (s.bowMode === 1) {
            if (current !== MODE_CLEAR) {
              bowState.set(player.id, { kind: "first", prevMode: current });
              setModeIndex(player, MODE_CLEAR);
              applyMode(player, MODE_CLEAR, BOW_ZOOM_TRANSITION_TIME);
            }
          } else if (s.bowMode === 2) {
            if (mode.key === "shoulder" || mode.key === "mount") {
              bowState.set(player.id, { kind: "zoom", prevMode: current });
              applyMode(player, current, BOW_ZOOM_TRANSITION_TIME);
            } else if (mode.key === "third") {
              bowState.set(player.id, { kind: "zoom_switched", prevMode: current });
              setModeIndex(player, MODE_SHOULDER);
              applyMode(player, MODE_SHOULDER, BOW_ZOOM_TRANSITION_TIME);
            }
          }
        } else if (!holding && saved) {
          restoreBowState(player);
        }
      } catch (e) {}
    }
  }, 2);

  // Automatic mount camera
  system.runInterval(() => {
    for (const player of world.getPlayers()) {
      try {
        if (!player.isValid) continue;
        const s = getSettings(player);
        const riding = isRiding(player);
        if (!riding) {
          if (player.hasTag(MOUNT_HOLD_TAG)) player.removeTag(MOUNT_HOLD_TAG);
          if (player.hasTag(MOUNT_AUTO_TAG)) {
            const current = getModeIndex(player);
            if (current === MODE_MOUNT) restoreMountMode(player);
            else {
              try { player.removeTag(MOUNT_AUTO_TAG); } catch (e) {}
            }
          }
          continue;
        }
        if (!s.autoMount) {
          if (player.hasTag(MOUNT_AUTO_TAG)) restoreMountMode(player);
          continue;
        }
        if (player.hasTag(MOUNT_HOLD_TAG) || player.hasTag(MOUNT_AUTO_TAG)) continue;
        if (getModeIndex(player) === MODE_MOUNT) continue;
        const prev = getModeIndex(player);
        try { player.setDynamicProperty(MOUNT_PREV_KEY, prev); } catch (e) {}
        try { player.addTag(MOUNT_AUTO_TAG); } catch (e) {}
        setModeIndex(player, MODE_MOUNT);
        bowState.delete(player.id);
        applyMode(player, MODE_MOUNT);
      } catch (e) {}
    }
  }, 2);

  // 3D reticle
  system.runInterval(() => {
    for (const player of world.getPlayers()) {
      try {
        if (!player.isValid) continue;
        const index = getModeIndex(player);
        if (index !== MODE_SHOULDER && index !== MODE_MOUNT) continue;
        const s = getSettings(player);
        if (!s.showMarker) continue;
        updateAimMarker(player, s);
      } catch (e) {}
    }
  }, 2);

  world.afterEvents.playerLeave.subscribe((event) => {
    cooldowns.delete(event.playerId);
    settingsCache.delete(event.playerId);
    bowState.delete(event.playerId);
    shoulderFallbackWarned.delete(event.playerId);
  });

  world.afterEvents.playerSpawn.subscribe((event) => {
    const player = event.player;
    if (!player || event.initialSpawn) return;
    try {
      const s = getSettings(player);
      if (!s.respawnItem) return;
      const inv = player.getComponent(EntityComponentTypes.Inventory)?.container;
      if (!inv) return;
      const stack = new ItemStack(CAMERA_ITEM_ID, 1);
      if (!inv.contains(stack)) inv.addItem(stack);
    } catch (e) {}
  });
}
