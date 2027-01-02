#!/usr/bin/env node
// tools/validate_packs.mjs
// Static validator for Ancient Abyss (v3.2.0). Run from the repo root:
//   node tools/validate_packs.mjs
// Exits non-zero when a hard error is found. Never modifies files.

import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const BP = join(ROOT, "behavior_pack");
const RP = join(ROOT, "resource_pack");

const errors = [];
const warnings = [];
const err = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

function walk(dir, filter, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, filter, out);
    else if (filter(full)) out.push(full);
  }
  return out;
}

function loadJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    err(`Invalid JSON: ${relative(ROOT, file)} — ${e.message}`);
    return null;
  }
}

// 1. JSON parse every JSON file in both packs.
const jsonFiles = [
  ...walk(BP, (f) => f.endsWith(".json")),
  ...walk(RP, (f) => f.endsWith(".json")),
];
const parsed = new Map();
for (const f of jsonFiles) parsed.set(f, loadJson(f));

// 2. Particle identifiers + textures.
const particleIds = new Set();
for (const f of walk(join(RP, "particles"), (p) => p.endsWith(".json"))) {
  const d = parsed.get(f);
  if (!d) continue;
  const desc = d?.particle_effect?.description;
  if (!desc?.identifier) {
    err(`Particle missing identifier: ${relative(ROOT, f)}`);
    continue;
  }
  if (particleIds.has(desc.identifier)) err(`Duplicate particle identifier: ${desc.identifier}`);
  particleIds.add(desc.identifier);
  const tex = desc.basic_render_parameters?.texture;
  if (tex) {
    const base = join(RP, tex);
    const vanillaAtlas = tex === "textures/particle/particles";
    if (!vanillaAtlas && !existsSync(base + ".png") && !existsSync(base + ".tga") && !existsSync(base + ".jpg")) {
      err(`Particle ${desc.identifier} texture not found: ${tex}`);
    }
  } else {
    err(`Particle ${desc.identifier} missing texture`);
  }
}

// 3. Animation + animation controller registries.
const animationIds = new Set();
for (const f of walk(join(RP, "animations"), (p) => p.endsWith(".json"))) {
  const d = parsed.get(f);
  if (!d) continue;
  for (const key of Object.keys(d.animations ?? {})) animationIds.add(key);
}
const controllerIds = new Set();
const controllersByName = new Map();
for (const f of walk(join(RP, "animation_controllers"), (p) => p.endsWith(".json"))) {
  const d = parsed.get(f);
  if (!d) continue;
  for (const [key, value] of Object.entries(d.animation_controllers ?? {})) {
    controllerIds.add(key);
    controllersByName.set(key, value);
  }
}

// 4. Geometry bone locators + geometry identifiers.
const geometryIds = new Set();
const geometryLocators = new Map(); // geoId -> Set(locator names)
for (const f of walk(join(RP, "models"), (p) => p.endsWith(".geo.json"))) {
  const d = parsed.get(f);
  if (!d) continue;
  for (const geo of d["minecraft:geometry"] ?? []) {
    const id = geo.description?.identifier;
    if (!id) continue;
    geometryIds.add(id);
    const locs = new Set();
    for (const bone of geo.bones ?? []) {
      for (const loc of Object.keys(bone.locators ?? {})) {
        if (locs.has(loc)) err(`Duplicate locator ${loc} in ${id}`);
        locs.add(loc);
      }
    }
    geometryLocators.set(id, locs);
  }
}

// 5. Render controller identifiers.
const renderControllerIds = new Set();
for (const f of walk(join(RP, "render_controllers"), (p) => p.endsWith(".json"))) {
  const d = parsed.get(f);
  if (!d) continue;
  for (const key of Object.keys(d.render_controllers ?? {})) renderControllerIds.add(key);
}

// 6. Client entity cross-reference checks.
const animHasLocator = new Map(); // animId -> [locators]
function collectAnimationLocators(animId, animDef) {
  const locs = [];
  const pe = animDef.particle_effects;
  if (pe && typeof pe === "object") {
    for (const entry of Object.values(pe)) {
      const list = Array.isArray(entry) ? entry : [entry];
      for (const item of list) if (item?.locator) locs.push(item.locator);
    }
  }
  return locs;
}
const animationsById = new Map();
for (const f of walk(join(RP, "animations"), (p) => p.endsWith(".json"))) {
  const d = parsed.get(f);
  if (!d) continue;
  for (const [id, def] of Object.entries(d.animations ?? {})) animationsById.set(id, def);
}
for (const [id, def] of animationsById) animHasLocator.set(id, collectAnimationLocators(id, def));

for (const f of walk(join(RP, "entity"), (p) => p.endsWith(".entity.json"))) {
  const d = parsed.get(f);
  if (!d) continue;
  const rel = relative(ROOT, f);
  const desc = d?.["minecraft:client_entity"]?.description;
  if (!desc) {
    err(`Client entity missing description: ${rel}`);
    continue;
  }
  const particleAliases = desc.particle_effects ?? {};
  const soundAliases = desc.sound_effects ?? {};
  for (const [alias, pid] of Object.entries(particleAliases)) {
    if (!particleIds.has(pid)) err(`${rel}: particle_effects alias '${alias}' -> unknown particle '${pid}'`);
  }
  for (const [alias, sid] of Object.entries(soundAliases)) {
    if (typeof sid !== "string" || !sid) err(`${rel}: sound_effects alias '${alias}' has invalid value`);
  }
  const animAliases = desc.animations ?? {};
  for (const [alias, aid] of Object.entries(animAliases)) {
    if (aid.startsWith("controller.animation.")) {
      if (!controllerIds.has(aid)) err(`${rel}: animation alias '${alias}' -> unknown controller '${aid}'`);
    } else if (!animationIds.has(aid)) {
      err(`${rel}: animation alias '${alias}' -> unknown animation '${aid}'`);
    }
  }
  for (const entry of desc.scripts?.animate ?? []) {
    if (typeof entry === "string") {
      if (!(entry in animAliases)) err(`${rel}: scripts.animate references unknown alias '${entry}'`);
    } else if (entry && typeof entry === "object") {
      for (const alias of Object.keys(entry)) {
        if (!(alias in animAliases)) err(`${rel}: conditional scripts.animate references unknown alias '${alias}'`);
      }
    }
  }
  for (const geoKey of Object.keys(desc.geometry ?? {})) {
    const geoId = desc.geometry[geoKey];
    if (!geometryIds.has(geoId)) err(`${rel}: geometry '${geoKey}' -> unknown geometry '${geoId}'`);
  }
  for (const rc of desc.render_controllers ?? []) {
    const key = typeof rc === "string" ? rc : Object.keys(rc)[0];
    if (!renderControllerIds.has(key)) err(`${rel}: unknown render controller '${key}'`);
  }
  // Geometry locator set for this entity (union over all geometries it uses).
  const entityLocators = new Set();
  for (const geoId of Object.values(desc.geometry ?? {})) {
    for (const loc of geometryLocators.get(geoId) ?? []) entityLocators.add(loc);
  }
  const checkLocator = (loc, source) => {
    if (loc && !entityLocators.has(loc)) err(`${rel}: ${source} references missing locator '${loc}'`);
  };
  const checkEffectAlias = (alias, source) => {
    if (alias && !(alias in particleAliases)) err(`${rel}: ${source} references missing particle alias '${alias}'`);
  };
  const checkSoundAlias = (alias, source) => {
    if (alias && !(alias in soundAliases)) err(`${rel}: ${source} references missing sound alias '${alias}'`);
  };

  // Controllers and animations actually used by this entity.
  for (const aid of Object.values(animAliases)) {
    if (aid.startsWith("controller.animation.")) {
      const ctrl = controllersByName.get(aid);
      if (!ctrl) continue;
      for (const [stateName, state] of Object.entries(ctrl.states ?? {})) {
        for (const entry of state.animations ?? []) {
          const name = typeof entry === "string" ? entry : Object.keys(entry)[0];
          if (!(name in animAliases)) {
            err(`${rel}: controller ${aid} state '${stateName}' animates unknown alias '${name}'`);
          }
        }
        for (const entry of state.particle_effects ?? []) {
          checkEffectAlias(entry.effect, `controller ${aid} state '${stateName}'`);
          checkLocator(entry.locator, `controller ${aid} state '${stateName}'`);
        }
        for (const entry of state.sound_effects ?? []) {
          checkSoundAlias(entry.effect, `controller ${aid} state '${stateName}'`);
        }
      }
    }
  }
  for (const aid of Object.values(animAliases)) {
    if (aid.startsWith("controller.animation.")) continue;
    const def = animationsById.get(aid);
    if (!def) continue;
    const checkTimed = (block, kind) => {
      if (!block || typeof block !== "object") return;
      for (const [time, entry] of Object.entries(block)) {
        const list = Array.isArray(entry) ? entry : [entry];
        for (const item of list) {
          if (kind === "particle") {
            checkEffectAlias(item.effect, `animation ${aid} @${time}`);
            checkLocator(item.locator, `animation ${aid} @${time}`);
          } else {
            checkSoundAlias(item.effect, `animation ${aid} @${time}`);
          }
        }
      }
    };
    checkTimed(def.particle_effects, "particle");
    checkTimed(def.sound_effects, "sound");
  }
}

// 7. Custom particles referenced from scripts must exist.
const scriptFiles = walk(join(BP, "scripts"), (p) => p.endsWith(".js"));
const spawnRe = /spawnParticle\(\s*"(meridian:[a-z0-9_]+)"/g;
const emitRe = /emit\(\s*[^,]+,\s*"(meridian:[a-z0-9_]+)"/g;
for (const f of scriptFiles) {
  const src = readFileSync(f, "utf8");
  for (const re of [spawnRe, emitRe]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src))) {
      if (!particleIds.has(m[1])) err(`${relative(ROOT, f)} references unknown particle '${m[1]}'`);
    }
  }
  if (/\.onScreenDisplay\.setActionBar\s*\(/.test(src)) {
    warn(`${relative(ROOT, f)} still calls setActionBar`);
  }
}

// 8. Protected assets must stay byte-identical to main (v2.10.2 baseline).
const PROTECTED = {
  "resource_pack/textures/blocks/abyssal_portal.png": "3936a9a8e3fb36ff6ee770891b3bbaf3bc6622b03f0e4ea37a0a6d4a30fb1f89",
  "resource_pack/textures/entity/ancient_abyss/herobrine.png": "19f4abb5902e15022641b7bb4d993481867de94cac95b6406ba67a4ba7be4444",
  "resource_pack/textures/entity/echo_dweller/echo_dweller.png": "2b291ae2e16ef715bd3dcebbc03f5eb83b1cc84c76f588c4005db51055d603fd",
  "resource_pack/models/entity/echo_dweller.geo.json": "a2710da75181b325febd52b4b410b04c93fc52faa8e679e9fd4dc1d413088178",
};
for (const [rel, expected] of Object.entries(PROTECTED)) {
  const full = join(ROOT, rel);
  if (!existsSync(full)) {
    err(`Protected asset missing: ${rel}`);
    continue;
  }
  const actual = createHash("sha256").update(readFileSync(full)).digest("hex");
  if (actual !== expected) err(`Protected asset modified: ${rel}`);
}

// 9. Manifest version consistency.
const bpManifest = parsed.get(join(BP, "manifest.json"));
const rpManifest = parsed.get(join(RP, "manifest.json"));
for (const [label, manifest] of [["BP", bpManifest], ["RP", rpManifest]]) {
  if (!manifest) continue;
  const hv = (manifest.header?.version ?? []).join(".");
  for (const mod of manifest.modules ?? []) {
    if ((mod.version ?? []).join(".") !== hv) err(`${label} manifest: module version differs from header (${hv})`);
  }
  const deps = manifest.dependencies ?? [];
  for (const dep of deps) {
    if (typeof dep.module_name === "string") {
      // Script module dependency versions MUST be strings ("beta" or "2.4.0"), never
      // pack-version arrays like [3,1,0] — the game rejects the whole script context.
      if (typeof dep.version !== "string" || !dep.version.length) {
        err(`${label} manifest: ${dep.module_name} dependency version must be a string (got ${JSON.stringify(dep.version)})`);
      }
    }
    if (dep.uuid === rpManifest?.header?.uuid || dep.uuid === bpManifest?.header?.uuid) {
      const other = dep.uuid === rpManifest?.header?.uuid ? rpManifest : bpManifest;
      if (other && (dep.version ?? []).join(".") !== (other.header?.version ?? []).join(".")) {
        err(`${label} manifest dependency version mismatch for ${dep.uuid}`);
      }
    }
  }
}
if (bpManifest && rpManifest) {
  const bv = (bpManifest.header?.version ?? []).join(".");
  const rv = (rpManifest.header?.version ?? []).join(".");
  if (bv !== rv) warn(`BP version ${bv} differs from RP version ${rv}`);
}

// 10. Fog schema guard (fields rejected by the 1.21.90+ fog validator in-game).
const FOG_MEDIA_KEYS = new Set(["air", "water", "cloud"]);
const FOG_DENSITY_KEYS = new Set(["air", "water", "weather"]);
const FOG_HG_KEYS = new Set(["air", "water"]);
for (const f of walk(join(RP, "fogs"), (p) => p.endsWith(".json"))) {
  const d = parsed.get(f);
  if (!d) continue;
  const fog = d["minecraft:fog_settings"];
  if (!fog) {
    err(`${relative(ROOT, f)}: missing minecraft:fog_settings`);
    continue;
  }
  const vol = fog.volumetric;
  if (!vol) continue;
  for (const key of Object.keys(vol.media_coefficients ?? {})) {
    if (!FOG_MEDIA_KEYS.has(key)) err(`${relative(ROOT, f)}: media_coefficients.${key} is not a valid fog medium (allowed: air, water, cloud)`);
  }
  for (const key of Object.keys(vol.density ?? {})) {
    if (!FOG_DENSITY_KEYS.has(key)) err(`${relative(ROOT, f)}: density.${key} is not a valid fog density medium (allowed: air, water, weather)`);
  }
  for (const key of Object.keys(vol.henyey_greenstein_g ?? {})) {
    if (!FOG_HG_KEYS.has(key)) err(`${relative(ROOT, f)}: henyey_greenstein_g.${key} is not a valid fog medium (allowed: air, water)`);
  }
}

// 11. Animation controller variables must be assigned somewhere (e.g. on_entry) before use.
for (const f of walk(join(RP, "animation_controllers"), (p) => p.endsWith(".json"))) {
  const src = readFileSync(f, "utf8");
  const referenced = new Set();
  const assigned = new Set();
  let m;
  const refRe = /variable\.([A-Za-z0-9_]+)/g;
  while ((m = refRe.exec(src))) referenced.add(m[1]);
  const assignRe = /variable\.([A-Za-z0-9_]+)\s*=(?!=)/g;
  while ((m = assignRe.exec(src))) assigned.add(m[1]);
  for (const v of referenced) {
    if (!assigned.has(v)) err(`${relative(ROOT, f)}: variable.${v} is referenced but never assigned`);
  }
}

// 12. Camera preset schema + identifier checks.
const cameraPresetIds = new Set();
const cameraPresetFiles = walk(join(BP, "cameras"), (p) => p.endsWith(".json"));
for (const f of cameraPresetFiles) {
  const d = parsed.get(f);
  if (!d) continue;
  const rel = relative(ROOT, f);
  const preset = d["minecraft:camera_preset"];
  if (!preset || typeof preset !== "object") {
    err(`${rel}: missing minecraft:camera_preset`);
    continue;
  }
  const id = preset.identifier;
  if (typeof id !== "string" || !/^[a-z0-9_]+:[a-z0-9_]+$/.test(id)) {
    err(`${rel}: invalid camera preset identifier '${id}'`);
  } else {
    if (cameraPresetIds.has(id)) err(`Duplicate camera preset identifier: ${id}`);
    cameraPresetIds.add(id);
  }
  const inherit = preset.inherit_from;
  if (typeof inherit === "string" && !/^minecraft:(free|follow_orbit|fixed_boom|third_person|third_person_front)$/.test(inherit)) {
    err(`${rel}: unsupported inherit_from '${inherit}'`);
  }
  if (preset.radius !== undefined && (typeof preset.radius !== "number" || preset.radius < 0.1 || preset.radius > 100)) {
    err(`${rel}: radius must be a number between 0.1 and 100`);
  }
  for (const key of ["view_offset", "entity_offset"]) {
    if (preset[key] === undefined) continue;
    const expected = key === "view_offset" ? 2 : 3;
    if (!Array.isArray(preset[key]) || preset[key].length !== expected || preset[key].some((v) => typeof v !== "number" || !Number.isFinite(v))) {
      err(`${rel}: ${key} must be an array of ${expected} numbers`);
    }
  }
  if (preset.player_effects !== undefined && typeof preset.player_effects !== "boolean") {
    err(`${rel}: player_effects must be boolean`);
  }
}
for (const f of scriptFiles) {
  const src = readFileSync(f, "utf8");
  const presetRe = /"(meridian:shoulder_cam_\d+)"/g;
  let m;
  while ((m = presetRe.exec(src))) {
    if (!cameraPresetIds.has(m[1])) err(`${relative(ROOT, f)} references unknown camera preset '${m[1]}'`);
  }
}

// 13. Sound definitions + sound files + item icons.
const soundIds = new Set();
const soundDefPath = join(RP, "sounds", "sound_definitions.json");
if (existsSync(soundDefPath)) {
  const d = parsed.get(soundDefPath);
  for (const [id, def] of Object.entries(d?.sound_definitions ?? {})) {
    soundIds.add(id);
    if (!Array.isArray(def?.sounds) || def.sounds.length === 0) {
      err(`sounds/sound_definitions.json: ${id} has no sounds entries`);
      continue;
    }
    for (const entry of def.sounds) {
      const name = typeof entry === "string" ? entry : entry?.name;
      if (typeof name !== "string" || !name) {
        err(`sounds/sound_definitions.json: ${id} has an entry without a name`);
        continue;
      }
      const base = join(RP, name);
      if (!["", ".ogg", ".fsb", ".wav", ".mp3"].some((ext) => existsSync(base + ext))) {
        err(`sounds/sound_definitions.json: ${id} references missing audio file '${name}'`);
      }
    }
  }
}
for (const f of scriptFiles) {
  const src = readFileSync(f, "utf8");
  const re = /(?:const|let|var)\s+SOUND_[A-Z0-9_]+\s*=\s*"(meridian:[a-z0-9_]+)"/g;
  let m;
  while ((m = re.exec(src))) {
    if (!soundIds.has(m[1])) err(`${relative(ROOT, f)} references undefined sound event '${m[1]}'`);
  }
}
const itemTexturePath = join(RP, "textures", "item_texture.json");
const itemTextureData = parsed.get(itemTexturePath)?.texture_data ?? {};
for (const f of walk(join(BP, "items"), (p) => p.endsWith(".json"))) {
  const d = parsed.get(f);
  const item = d?.["minecraft:item"];
  if (!item) continue;
  const icon = item.components?.["minecraft:icon"];
  const iconKey = typeof icon === "string" ? icon : icon?.textures?.default ?? icon?.textures;
  if (typeof iconKey !== "string") {
    err(`${relative(ROOT, f)}: item is missing a string minecraft:icon key`);
    continue;
  }
  const texEntry = itemTextureData[iconKey];
  const texPath = typeof texEntry === "string" ? texEntry : texEntry?.textures;
  if (typeof texPath !== "string") {
    err(`${relative(ROOT, f)}: icon '${iconKey}' is not defined in textures/item_texture.json`);
    continue;
  }
  if (!existsSync(join(RP, texPath + ".png"))) {
    err(`${relative(ROOT, f)}: icon texture missing at '${texPath}.png'`);
  }
}

// Report
for (const w of warnings) console.log("WARN  " + w);
for (const e of errors) console.log("ERROR " + e);
console.log(
  `Validated ${jsonFiles.length} JSON files, ${scriptFiles.length} scripts, ${particleIds.size} particles, ` +
    `${animationIds.size} animations, ${controllerIds.size} controllers.`
);
console.log(`Result: ${errors.length} error(s), ${warnings.length} warning(s).`);
process.exit(errors.length ? 1 : 0);
